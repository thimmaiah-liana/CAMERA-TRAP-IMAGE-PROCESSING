(function () {
  'use strict';

  var STORAGE_KEY = 'snapwild_script_url';
  var PROJECT_KEY = 'snapwild_project';

  // ===== State =====
  var state = {
    scriptUrl: '',
    currentProject: '',
    projects: [],
    observations: [],
    customFields: [],
    currentView: 'projects',
    loading: false,
    dataFetched: false
  };

  var charts = {};
  var tableSortCol = null;
  var tableSortAsc = true;
  var tableSearchQuery = '';

  // ===== Init =====
  document.addEventListener('DOMContentLoaded', init);

  function init() {
    try { state.scriptUrl = localStorage.getItem(STORAGE_KEY) || ''; } catch (e) {}
    try { state.currentProject = localStorage.getItem(PROJECT_KEY) || ''; } catch (e) {}

    setupNavigation();
    setupForm();
    setupSettings();
    setupProjectPicker();
    setupLocation();
    setupCustomFields();
    setDefaultDateTime();

    if (!state.scriptUrl) {
      showView('settings');
    } else {
      showView('projects');
      document.getElementById('project-grid').innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading projects...</p></div>';
      fetchProjects().then(function () {
        if (state.currentProject && state.projects.some(function (p) { return p.name === state.currentProject; })) {
          selectProject(state.currentProject);
        } else {
          showView('projects');
        }
      }).catch(function () {
        showView('settings');
      });
    }
  }

  // ===== Navigation =====
  function setupNavigation() {
    var nav = document.getElementById('main-nav');
    nav.addEventListener('click', function (e) {
      var btn = e.target.closest('.nav-btn');
      if (!btn) return;
      var view = btn.getAttribute('data-view');
      showView(view);
    });
  }

  function showView(view) {
    state.currentView = view;

    document.querySelectorAll('.view').forEach(function (el) { el.classList.remove('active'); });
    document.querySelectorAll('.nav-btn').forEach(function (el) { el.classList.remove('active'); });

    var viewEl = document.getElementById('view-' + view);
    if (viewEl) viewEl.classList.add('active');

    var btn = document.querySelector('.nav-btn[data-view="' + view + '"]');
    if (btn) btn.classList.add('active');

    var nav = document.getElementById('main-nav');
    var projectBar = document.getElementById('project-bar');
    var isProjectView = (view === 'projects');

    if (isProjectView) {
      nav.hidden = true;
      projectBar.hidden = true;
    } else if (view === 'settings' && !state.currentProject) {
      nav.hidden = true;
      projectBar.hidden = true;
    } else {
      nav.hidden = false;
      projectBar.hidden = !state.currentProject;
      if (state.currentProject) {
        document.getElementById('project-bar-name').textContent = state.currentProject;
      }
    }

    if (view === 'reports') renderReports();
    if (view === 'settings') updateConnectionStatus();
  }

  // ===== Project Picker =====
  function setupProjectPicker() {
    document.getElementById('switch-project-btn').addEventListener('click', function () {
      state.currentProject = '';
      try { localStorage.removeItem(PROJECT_KEY); } catch (e) {}
      state.observations = [];
      state.dataFetched = false;
      fetchProjects()
        .then(function () { showView('projects'); })
        .catch(function (err) { toast('Failed to load projects: ' + err.message, 'error'); });
    });

    document.getElementById('create-project-btn').addEventListener('click', function () {
      var input = document.getElementById('new-project-name');
      var name = input.value.trim();
      if (!name) { toast('Please enter a project name', 'error'); return; }
      if (/['\*\?\/\\\[\]]/.test(name)) { toast('Name cannot contain \' * ? / \\ [ ]', 'error'); return; }

      var btn = document.getElementById('create-project-btn');
      btn.disabled = true;
      btn.textContent = 'Creating...';

      fetch(state.scriptUrl, {
        method: 'POST',
        body: JSON.stringify({ action: 'createProject', name: name })
      })
        .then(function (res) { return res.json(); })
        .then(function (result) {
          if (result.status === 'error') throw new Error(result.message);
          toast('Project "' + name + '" created', 'success');
          input.value = '';
          document.getElementById('new-project-row').hidden = true;
          return fetchProjects();
        })
        .then(function () {
          selectProject(name);
        })
        .catch(function (err) {
          toast('Failed: ' + err.message, 'error');
        })
        .finally(function () {
          btn.disabled = false;
          btn.textContent = 'Create';
        });
    });

    document.getElementById('show-new-project-btn').addEventListener('click', function () {
      var row = document.getElementById('new-project-row');
      row.hidden = false;
      document.getElementById('new-project-name').focus();
    });

    document.getElementById('cancel-new-project-btn').addEventListener('click', function () {
      document.getElementById('new-project-row').hidden = true;
      document.getElementById('new-project-name').value = '';
    });

    document.getElementById('new-project-name').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('create-project-btn').click();
      }
    });

    document.getElementById('project-grid').addEventListener('click', function (e) {
      var card = e.target.closest('.project-card');
      if (!card) return;
      var name = card.getAttribute('data-project');
      if (name) selectProject(name);
    });
  }

  // ===== Location Toggle =====
  function setupLocation() {
    var gpsBtn = document.getElementById('loc-toggle-gps');
    var nameBtn = document.getElementById('loc-toggle-name');
    var gpsFields = document.getElementById('loc-gps-fields');
    var nameField = document.getElementById('loc-name-field');

    gpsBtn.addEventListener('click', function () {
      gpsBtn.classList.add('active');
      nameBtn.classList.remove('active');
      gpsFields.hidden = false;
      nameField.hidden = true;
    });

    nameBtn.addEventListener('click', function () {
      nameBtn.classList.add('active');
      gpsBtn.classList.remove('active');
      nameField.hidden = false;
      gpsFields.hidden = true;
    });

    document.getElementById('get-gps-btn').addEventListener('click', function () {
      if (!navigator.geolocation) { toast('GPS not available', 'error'); return; }
      toast('Getting location...');
      navigator.geolocation.getCurrentPosition(function (pos) {
        document.getElementById('obs-lat').value = pos.coords.latitude.toFixed(6);
        document.getElementById('obs-lng').value = pos.coords.longitude.toFixed(6);
        toast('Location set', 'success');
      }, function () {
        toast('Could not get location', 'error');
      }, { enableHighAccuracy: true, timeout: 10000 });
    });
  }

  // ===== Custom Fields =====
  function setupCustomFields() {
    document.getElementById('manage-fields-btn').addEventListener('click', function () {
      var panel = document.getElementById('fields-panel');
      panel.hidden = !panel.hidden;
      if (!panel.hidden) renderFieldsList();
    });

    document.getElementById('close-fields-btn').addEventListener('click', function () {
      document.getElementById('fields-panel').hidden = true;
    });

    document.getElementById('add-field-btn').addEventListener('click', function () {
      var input = document.getElementById('new-field-name');
      var name = input.value.trim();
      if (!name) { toast('Please enter a field name', 'error'); return; }

      var btn = document.getElementById('add-field-btn');
      btn.disabled = true;

      fetch(state.scriptUrl, {
        method: 'POST',
        body: JSON.stringify({ action: 'addField', project: state.currentProject, fieldName: name })
      })
        .then(function (res) { return res.json(); })
        .then(function (result) {
          if (result.status === 'error') throw new Error(result.message);
          toast('Field "' + name + '" added', 'success');
          input.value = '';
          state.customFields.push(name);
          renderFieldsList();
          renderCustomFieldInputs();
        })
        .catch(function (err) { toast('Failed: ' + err.message, 'error'); })
        .finally(function () { btn.disabled = false; });
    });

    document.getElementById('new-field-name').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('add-field-btn').click();
      }
    });
  }

  function renderFieldsList() {
    var list = document.getElementById('fields-list');
    if (!state.customFields.length) {
      list.innerHTML = '<p class="fields-empty">No custom fields yet</p>';
      return;
    }
    list.innerHTML = state.customFields.map(function (f) {
      return '<div class="field-item">' +
        '<span>' + escapeHtml(f) + '</span>' +
        '<button type="button" class="btn-remove-field" data-field="' + escapeHtml(f) + '" title="Remove field">&times;</button>' +
      '</div>';
    }).join('');

    list.querySelectorAll('.btn-remove-field').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var fieldName = btn.getAttribute('data-field');
        if (!confirm('Remove field "' + fieldName + '"? This will delete the column and its data from the sheet.')) return;
        btn.disabled = true;
        fetch(state.scriptUrl, {
          method: 'POST',
          body: JSON.stringify({ action: 'removeField', project: state.currentProject, fieldName: fieldName })
        })
          .then(function (res) { return res.json(); })
          .then(function (result) {
            if (result.status === 'error') throw new Error(result.message);
            toast('Field removed', 'success');
            state.customFields = state.customFields.filter(function (f) { return f !== fieldName; });
            renderFieldsList();
            renderCustomFieldInputs();
          })
          .catch(function (err) { toast('Failed: ' + err.message, 'error'); })
          .finally(function () { btn.disabled = false; });
      });
    });
  }

  function renderCustomFieldInputs() {
    var container = document.getElementById('custom-fields-container');
    if (!state.customFields.length) {
      container.innerHTML = '';
      return;
    }
    container.innerHTML = state.customFields.map(function (f) {
      var id = 'custom-' + f.replace(/[^a-zA-Z0-9]/g, '_');
      return '<div class="form-group">' +
        '<label for="' + id + '">' + escapeHtml(f) + ' <span class="label-hint">(custom)</span></label>' +
        '<input type="text" id="' + id + '" data-custom-field="' + escapeHtml(f) + '">' +
      '</div>';
    }).join('');
  }

  function selectProject(name) {
    state.currentProject = name;
    try { localStorage.setItem(PROJECT_KEY, name); } catch (e) {}
    state.observations = [];
    state.customFields = [];
    state.dataFetched = false;
    showView('entry');
    fetchData().then(function () {
      renderCustomFieldInputs();
    }).catch(function (err) {
      toast('Failed to load data: ' + err.message, 'error');
    });
  }

  function renderProjectGrid() {
    var grid = document.getElementById('project-grid');
    if (!state.projects.length) {
      grid.innerHTML = '<div class="empty-state"><p>No projects yet. Create your first one below.</p></div>';
      document.getElementById('new-project-row').hidden = false;
      document.getElementById('new-project-name').focus();
      return;
    }

    var html = state.projects.map(function (p) {
      return '<button type="button" class="project-card" data-project="' + escapeHtml(p.name) + '">' +
        '<div class="project-card-name">' + escapeHtml(p.name) + '</div>' +
        '<div class="project-card-meta">' + p.entries + ' observation' + (p.entries !== 1 ? 's' : '') + '</div>' +
      '</button>';
    }).join('');

    grid.innerHTML = html;
  }

  // ===== Form =====
  function setDefaultDateTime() {
    var now = new Date();
    var dateStr = now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
    var timeStr = String(now.getHours()).padStart(2, '0') + ':' +
      String(now.getMinutes()).padStart(2, '0');

    document.getElementById('obs-date').value = dateStr;
    document.getElementById('obs-time').value = timeStr;
  }

  function setupForm() {
    var form = document.getElementById('entry-form');
    form.addEventListener('submit', handleSubmit);

    var behaviorSelect = document.getElementById('obs-behavior');
    var feedingGroup = document.getElementById('feeding-on-group');
    behaviorSelect.addEventListener('change', function () {
      feedingGroup.hidden = behaviorSelect.value !== 'Feeding';
      if (feedingGroup.hidden) document.getElementById('obs-feeding-on').value = '';
    });

    var mediaInput = document.getElementById('obs-media');
    mediaInput.addEventListener('input', debounce(function () {
      var url = getThumbnailUrl(mediaInput.value.trim());
      var preview = document.getElementById('media-preview');
      if (url) {
        preview.innerHTML = '<img src="' + escapeHtml(url) + '" alt="Preview" onerror="this.parentElement.hidden=true">';
        preview.hidden = false;
      } else {
        preview.hidden = true;
        preview.innerHTML = '';
      }
    }, 400));
  }

  function handleSubmit(e) {
    e.preventDefault();

    if (!state.scriptUrl) {
      toast('Please configure your Google Apps Script URL first', 'error');
      showView('settings');
      return;
    }

    if (!state.currentProject) {
      toast('Please select a project first', 'error');
      showView('projects');
      return;
    }

    var behaviorVal = document.getElementById('obs-behavior').value;
    var feedingOnVal = document.getElementById('obs-feeding-on').value.trim();
    var gpsActive = document.getElementById('loc-toggle-gps').classList.contains('active');
    var data = {
      action: 'add',
      project: state.currentProject,
      date: document.getElementById('obs-date').value,
      time: document.getElementById('obs-time').value,
      species: document.getElementById('obs-species').value.trim(),
      count: document.getElementById('obs-count').value,
      behavior: behaviorVal,
      feedingOn: behaviorVal === 'Feeding' ? feedingOnVal : '',
      latitude: gpsActive ? document.getElementById('obs-lat').value : '',
      longitude: gpsActive ? document.getElementById('obs-lng').value : '',
      locationName: gpsActive ? '' : document.getElementById('obs-location-name').value.trim(),
      mediaLink: document.getElementById('obs-media').value.trim(),
      notes: document.getElementById('obs-notes').value.trim()
    };

    var customFieldData = {};
    document.querySelectorAll('[data-custom-field]').forEach(function (input) {
      var fieldName = input.getAttribute('data-custom-field');
      customFieldData[fieldName] = input.value.trim();
    });
    if (Object.keys(customFieldData).length) data.customFields = customFieldData;

    if (!data.date || !data.time || !data.species) {
      toast('Please fill in date, time, and species', 'error');
      return;
    }

    if (gpsActive && data.latitude) {
      var lat = parseFloat(data.latitude);
      var lng = parseFloat(data.longitude);
      if (isNaN(lat) || lat < -90 || lat > 90) {
        toast('Latitude must be between -90 and 90', 'error');
        return;
      }
      if (isNaN(lng) || lng < -180 || lng > 180) {
        toast('Longitude must be between -180 and 180', 'error');
        return;
      }
    }

    var btn = document.getElementById('submit-btn');
    btn.disabled = true;
    btn.querySelector('.btn-text').hidden = true;
    btn.querySelector('.btn-loading').hidden = false;

    addEntry(data)
      .then(function () {
        toast('Observation added successfully', 'success');
        var form = document.getElementById('entry-form');
        form.classList.add('form-success');
        setTimeout(function () { form.classList.remove('form-success'); }, 700);
        document.getElementById('obs-species').value = '';
        document.getElementById('obs-count').value = '1';
        document.getElementById('obs-behavior').value = '';
        document.getElementById('obs-feeding-on').value = '';
        document.getElementById('feeding-on-group').hidden = true;
        var retainLoc = document.getElementById('retain-location-cb').checked;
        if (!retainLoc) {
          document.getElementById('obs-lat').value = '';
          document.getElementById('obs-lng').value = '';
          document.getElementById('obs-location-name').value = '';
        }
        document.getElementById('obs-media').value = '';
        document.getElementById('obs-notes').value = '';
        document.getElementById('media-preview').hidden = true;
        document.querySelectorAll('[data-custom-field]').forEach(function (input) { input.value = ''; });
        setDefaultDateTime();
        document.getElementById('obs-species').focus();
        state.dataFetched = false;
        return fetchData();
      })
      .catch(function (err) {
        toast('Failed to save: ' + err.message, 'error');
      })
      .finally(function () {
        btn.disabled = false;
        btn.querySelector('.btn-text').hidden = false;
        btn.querySelector('.btn-loading').hidden = true;
      });
  }

  // ===== Settings =====
  function setupSettings() {
    var urlInput = document.getElementById('script-url-input');
    if (state.scriptUrl) urlInput.value = state.scriptUrl;

    document.getElementById('save-url-btn').addEventListener('click', function () {
      var url = urlInput.value.trim();
      if (!url || !url.startsWith('https://script.google.com/')) {
        showUrlHint('Please enter a valid Google Apps Script URL', 'error');
        return;
      }

      state.scriptUrl = url;
      try { localStorage.setItem(STORAGE_KEY, url); } catch (e) {}

      showUrlHint('Connecting...', '');

      fetchProjects()
        .then(function () {
          showUrlHint('Connected successfully!', 'success');
          updateConnectionStatus();
          toast('Connected to Google Sheets', 'success');
          setTimeout(function () { showView('projects'); }, 800);
        })
        .catch(function () {
          showUrlHint('Could not connect. Check the URL and deployment settings.', 'error');
        });
    });

    document.getElementById('refresh-btn').addEventListener('click', function () {
      state.dataFetched = false;
      fetchData().then(function () {
        renderReports();
        toast('Data refreshed');
      }).catch(function (err) {
        toast('Failed to refresh: ' + err.message, 'error');
      });
    });

    document.getElementById('export-csv-btn').addEventListener('click', exportCSV);

    document.getElementById('table-search').addEventListener('input', debounce(function (e) {
      tableSearchQuery = e.target.value.trim().toLowerCase();
      renderDataTable();
    }, 200));
  }

  function showUrlHint(msg, type) {
    var hint = document.getElementById('url-hint');
    hint.textContent = msg;
    hint.className = 'url-hint' + (type ? ' ' + type : '');
  }

  function updateConnectionStatus() {
    var banner = document.getElementById('connection-banner');
    if (banner) banner.hidden = !state.scriptUrl;
  }

  // ===== API =====
  function fetchProjects() {
    if (!state.scriptUrl) return Promise.resolve();

    return fetch(state.scriptUrl + '?action=projects')
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (result.status === 'success') {
          state.projects = result.projects || [];
          if (state.currentView === 'projects') renderProjectGrid();
        } else {
          throw new Error(result.message || 'Unknown error');
        }
      });
  }

  function fetchData() {
    if (!state.scriptUrl || !state.currentProject) return Promise.resolve();

    state.loading = true;
    if (state.currentView === 'reports') renderReports();

    return fetch(state.scriptUrl + '?action=read&project=' + encodeURIComponent(state.currentProject))
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (result.status === 'success') {
          state.customFields = result.customFields || [];
          state.observations = (result.data || []).map(normalizeRow);
          state.dataFetched = true;
          updateRecentEntries();
          updateSpeciesDatalist();
          if (state.currentView === 'reports') renderReports();
        } else {
          throw new Error(result.message || 'Unknown error');
        }
      })
      .finally(function () { state.loading = false; });
  }

  function addEntry(data) {
    return fetch(state.scriptUrl, {
      method: 'POST',
      body: JSON.stringify(data)
    })
      .then(function (res) {
        return res.json().catch(function () { return { status: 'success' }; });
      })
      .then(function (result) {
        if (result.status === 'error') throw new Error(result.message);
        return result;
      });
  }

  function normalizeRow(row) {
    var dateVal = row['Date'] || '';
    var timeVal = row['Time'] || '';

    if (dateVal && typeof dateVal === 'string' && dateVal.indexOf('T') > -1) {
      var d = new Date(dateVal);
      if (!isNaN(d)) {
        dateVal = d.getFullYear() + '-' +
          String(d.getMonth() + 1).padStart(2, '0') + '-' +
          String(d.getDate()).padStart(2, '0');
      }
    }

    if (timeVal && typeof timeVal === 'string' && timeVal.indexOf('T') > -1) {
      var t = new Date(timeVal);
      if (!isNaN(t)) {
        timeVal = String(t.getHours()).padStart(2, '0') + ':' +
          String(t.getMinutes()).padStart(2, '0');
      }
    }

    var normalized = {
      date: dateVal,
      time: timeVal,
      species: (row['Species'] || '').toString().trim(),
      count: parseInt(row['Count']) || 1,
      behavior: (row['Behavior'] || '').toString().trim(),
      feedingOn: (row['Feeding On'] || '').toString().trim(),
      latitude: (row['Latitude'] || '').toString().trim(),
      longitude: (row['Longitude'] || '').toString().trim(),
      locationName: (row['Location Name'] || '').toString().trim(),
      mediaLink: (row['Media Link'] || '').toString().trim(),
      notes: (row['Notes'] || '').toString().trim(),
      timestamp: row['Timestamp'] || '',
      custom: {}
    };

    state.customFields.forEach(function (f) {
      normalized.custom[f] = (row[f] || '').toString().trim();
    });

    return normalized;
  }

  // ===== Recent Entries =====
  function updateRecentEntries() {
    var container = document.getElementById('recent-entries');
    var countEl = document.getElementById('entry-count');

    if (!state.observations.length) {
      container.innerHTML = '<div class="empty-state"><p>No observations recorded yet</p></div>';
      if (countEl) countEl.textContent = '';
      return;
    }

    if (countEl) countEl.textContent = state.observations.length + ' total';

    var recent = state.observations.slice().reverse().slice(0, 15);
    var html = recent.map(function (obs) {
      var thumb = getThumbnailUrl(obs.mediaLink);
      var thumbHtml = thumb
        ? '<img class="entry-thumb" src="' + escapeHtml(thumb) + '" alt="" onerror="this.style.display=\'none\'">'
        : '';
      var behaviorText = obs.behavior || '';
      if (obs.behavior === 'Feeding' && obs.feedingOn) behaviorText += ' on ' + obs.feedingOn;
      var locText = obs.locationName || (obs.latitude && obs.longitude ? obs.latitude + ', ' + obs.longitude : '');
      return '<div class="entry-card">' +
        '<div class="entry-date">' + escapeHtml(formatDate(obs.date)) + '<br>' + escapeHtml(obs.time) + '</div>' +
        '<div class="entry-info">' +
          '<div class="entry-species">' + escapeHtml(obs.species) + '</div>' +
          (behaviorText ? '<div class="entry-behavior">' + escapeHtml(behaviorText) + '</div>' : '') +
          (locText ? '<div class="entry-location">' + escapeHtml(locText) + '</div>' : '') +
          (obs.notes ? '<div class="entry-notes">' + escapeHtml(obs.notes) + '</div>' : '') +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px">' +
          thumbHtml +
          '<span class="entry-count-badge">' + obs.count + '</span>' +
        '</div>' +
      '</div>';
    }).join('');

    container.innerHTML = html;
  }

  function updateSpeciesDatalist() {
    var speciesSet = {};
    var feedingSet = {};
    var locationSet = {};
    state.observations.forEach(function (obs) {
      if (obs.species) speciesSet[obs.species] = true;
      if (obs.feedingOn) feedingSet[obs.feedingOn] = true;
      if (obs.locationName) locationSet[obs.locationName] = true;
    });
    var list = document.getElementById('species-list');
    list.innerHTML = Object.keys(speciesSet).sort().map(function (s) {
      return '<option value="' + escapeHtml(s) + '">';
    }).join('');
    var feedList = document.getElementById('feeding-list');
    feedList.innerHTML = Object.keys(feedingSet).sort().map(function (s) {
      return '<option value="' + escapeHtml(s) + '">';
    }).join('');
    var locList = document.getElementById('location-list');
    locList.innerHTML = Object.keys(locationSet).sort().map(function (s) {
      return '<option value="' + escapeHtml(s) + '">';
    }).join('');
  }

  // ===== Lazy Chart.js Loading =====
  var chartJsLoaded = typeof Chart !== 'undefined';
  var chartJsLoading = false;
  function loadChartJs(callback) {
    if (chartJsLoaded) { callback(); return; }
    if (chartJsLoading) { setTimeout(function () { loadChartJs(callback); }, 100); return; }
    chartJsLoading = true;
    var script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';
    script.onload = function () { chartJsLoaded = true; chartJsLoading = false; callback(); };
    script.onerror = function () { chartJsLoading = false; toast('Failed to load charts library', 'error'); };
    document.head.appendChild(script);
  }

  // ===== Reports =====
  function renderReports() {
    var loadingEl = document.getElementById('reports-loading');
    var emptyEl = document.getElementById('reports-empty');
    var contentEl = document.getElementById('reports-content');

    if (state.loading) {
      loadingEl.hidden = false;
      emptyEl.hidden = true;
      contentEl.hidden = true;
      return;
    }

    loadingEl.hidden = true;

    if (!state.observations.length) {
      emptyEl.hidden = false;
      contentEl.hidden = true;
      return;
    }

    emptyEl.hidden = true;
    contentEl.hidden = false;

    renderKPIs();
    renderDataTable();
    renderGallery();
    loadChartJs(function () {
      renderSpeciesChart();
      renderActivityChart();
      renderTimelineChart();
    });
  }

  function renderKPIs() {
    var obs = state.observations;
    var totalObs = obs.length;
    var speciesSet = {};
    var totalIndiv = 0;
    var dateSet = {};

    obs.forEach(function (o) {
      if (o.species) speciesSet[o.species] = true;
      totalIndiv += o.count;
      if (o.date) dateSet[o.date] = true;
    });

    var uniqueSpecies = Object.keys(speciesSet).length;
    var surveyDays = Object.keys(dateSet).length;

    var dates = Object.keys(dateSet).sort();
    var dateRange = dates.length
      ? formatDate(dates[0]) + ' – ' + formatDate(dates[dates.length - 1])
      : '—';

    var grid = document.getElementById('kpi-grid');
    grid.innerHTML = [
      kpiCard('Observations', totalObs, ''),
      kpiCard('Species', uniqueSpecies, ''),
      kpiCard('Individuals', totalIndiv, ''),
      kpiCard('Survey Days', surveyDays, dateRange)
    ].join('');
  }

  function kpiCard(label, value, sub) {
    return '<div class="kpi-card">' +
      '<div class="kpi-label">' + label + '</div>' +
      '<div class="kpi-value">' + value + '</div>' +
      (sub ? '<div class="kpi-sub">' + sub + '</div>' : '') +
    '</div>';
  }

  // ===== Charts =====
  function getChartColors() {
    var s = getComputedStyle(document.documentElement);
    return {
      categorical: [
        s.getPropertyValue('--chart-1').trim(),
        s.getPropertyValue('--chart-2').trim(),
        s.getPropertyValue('--chart-3').trim(),
        s.getPropertyValue('--chart-4').trim(),
        s.getPropertyValue('--chart-5').trim(),
        s.getPropertyValue('--chart-6').trim(),
        s.getPropertyValue('--chart-7').trim(),
        s.getPropertyValue('--chart-8').trim()
      ],
      primary: s.getPropertyValue('--primary').trim(),
      text: s.getPropertyValue('--text').trim(),
      textSecondary: s.getPropertyValue('--chart-text').trim(),
      grid: s.getPropertyValue('--chart-grid').trim(),
      surface: s.getPropertyValue('--chart-surface').trim()
    };
  }

  function renderSpeciesChart() {
    var speciesCounts = {};
    state.observations.forEach(function (o) {
      if (o.species) speciesCounts[o.species] = (speciesCounts[o.species] || 0) + o.count;
    });

    var entries = Object.entries(speciesCounts)
      .sort(function (a, b) { return b[1] - a[1]; })
      .slice(0, 12);

    var labels = entries.map(function (e) { return e[0]; });
    var data = entries.map(function (e) { return e[1]; });
    var c = getChartColors();

    if (charts.species) charts.species.destroy();

    charts.species = new Chart(document.getElementById('chart-species'), {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          data: data,
          backgroundColor: c.categorical.slice(0, labels.length),
          borderRadius: 4,
          borderSkipped: false,
          barThickness: 18
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: c.text,
            titleFont: { family: "'Inter', sans-serif", size: 13, weight: '600' },
            bodyFont: { family: "'Inter', sans-serif", size: 12 },
            cornerRadius: 6,
            padding: 10,
            callbacks: {
              label: function (ctx) { return ctx.parsed.x + ' individuals'; }
            }
          }
        },
        scales: {
          x: {
            grid: { color: c.grid, drawBorder: false },
            ticks: { color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 11 } },
            border: { display: false }
          },
          y: {
            grid: { display: false },
            ticks: { color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 12 } },
            border: { display: false }
          }
        }
      }
    });

    var canvas = document.getElementById('chart-species');
    canvas.parentElement.style.height = Math.max(200, labels.length * 32 + 40) + 'px';
  }

  function renderActivityChart() {
    var hourCounts = new Array(24).fill(0);
    state.observations.forEach(function (o) {
      if (o.time) {
        var hour = parseInt(o.time.split(':')[0]);
        if (!isNaN(hour) && hour >= 0 && hour < 24) hourCounts[hour]++;
      }
    });

    var labels = hourCounts.map(function (_, i) {
      return String(i).padStart(2, '0') + ':00';
    });
    var c = getChartColors();

    if (charts.activity) charts.activity.destroy();

    charts.activity = new Chart(document.getElementById('chart-activity'), {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          data: hourCounts,
          backgroundColor: c.primary + '99',
          hoverBackgroundColor: c.primary,
          borderRadius: { topLeft: 3, topRight: 3 },
          borderSkipped: 'bottom'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: c.text,
            titleFont: { family: "'Inter', sans-serif", size: 13, weight: '600' },
            bodyFont: { family: "'Inter', sans-serif", size: 12 },
            cornerRadius: 6,
            padding: 10,
            callbacks: {
              label: function (ctx) { return ctx.parsed.y + ' observations'; }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: c.textSecondary,
              font: { family: "'Inter', sans-serif", size: 10 },
              maxRotation: 0,
              callback: function (val, i) { return i % 3 === 0 ? labels[i] : ''; }
            },
            border: { display: false }
          },
          y: {
            grid: { color: c.grid, drawBorder: false },
            ticks: {
              color: c.textSecondary,
              font: { family: "'Inter', sans-serif", size: 11 },
              stepSize: 1
            },
            beginAtZero: true,
            border: { display: false }
          }
        }
      }
    });

    document.getElementById('chart-activity').parentElement.style.height = '220px';
  }

  function renderTimelineChart() {
    var dateCounts = {};
    state.observations.forEach(function (o) {
      if (o.date) dateCounts[o.date] = (dateCounts[o.date] || 0) + 1;
    });

    var dates = Object.keys(dateCounts).sort();
    var counts = dates.map(function (d) { return dateCounts[d]; });
    var c = getChartColors();

    if (charts.timeline) charts.timeline.destroy();

    charts.timeline = new Chart(document.getElementById('chart-timeline'), {
      type: 'line',
      data: {
        labels: dates.map(function (d) { return formatDate(d); }),
        datasets: [{
          data: counts,
          borderColor: c.primary,
          backgroundColor: c.primary + '18',
          borderWidth: 2,
          fill: true,
          tension: 0.3,
          pointRadius: dates.length > 30 ? 0 : 4,
          pointHoverRadius: 6,
          pointBackgroundColor: c.surface,
          pointBorderColor: c.primary,
          pointBorderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: c.text,
            titleFont: { family: "'Inter', sans-serif", size: 13, weight: '600' },
            bodyFont: { family: "'Inter', sans-serif", size: 12 },
            cornerRadius: 6,
            padding: 10,
            callbacks: {
              label: function (ctx) { return ctx.parsed.y + ' observations'; }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: c.textSecondary,
              font: { family: "'Inter', sans-serif", size: 11 },
              maxRotation: 0,
              maxTicksLimit: 10
            },
            border: { display: false }
          },
          y: {
            grid: { color: c.grid, drawBorder: false },
            ticks: {
              color: c.textSecondary,
              font: { family: "'Inter', sans-serif", size: 11 },
              stepSize: 1
            },
            beginAtZero: true,
            border: { display: false }
          }
        }
      }
    });
  }

  function renderGallery() {
    var section = document.getElementById('gallery-section');
    var grid = document.getElementById('gallery-grid');

    var withMedia = state.observations.filter(function (o) {
      return o.mediaLink && getThumbnailUrl(o.mediaLink);
    }).slice().reverse().slice(0, 8);

    if (!withMedia.length) {
      section.hidden = true;
      return;
    }

    section.hidden = false;
    grid.innerHTML = withMedia.map(function (obs) {
      var thumb = getThumbnailUrl(obs.mediaLink);
      return '<a class="gallery-item" href="' + escapeHtml(obs.mediaLink) + '" target="_blank" rel="noopener">' +
        '<img class="gallery-img" src="' + escapeHtml(thumb) + '" alt="' + escapeHtml(obs.species) + '" onerror="this.style.display=\'none\'" loading="lazy">' +
        '<div class="gallery-caption"><strong>' + escapeHtml(obs.species) + '</strong><span>' + escapeHtml(formatDate(obs.date)) + ' &middot; ' + obs.count + ' ind.</span></div>' +
      '</a>';
    }).join('');
  }

  function getObsText(obs) {
    var parts = [obs.date, obs.time, obs.species, obs.behavior, obs.feedingOn, obs.locationName, obs.notes];
    if (obs.latitude && obs.longitude) parts.push(obs.latitude + ', ' + obs.longitude);
    state.customFields.forEach(function (f) { parts.push(obs.custom[f] || ''); });
    return parts.join(' ').toLowerCase();
  }

  function getObsSortValue(obs, col) {
    switch (col) {
      case 'Date': return obs.date || '';
      case 'Time': return obs.time || '';
      case 'Species': return obs.species.toLowerCase();
      case 'Count': return obs.count;
      case 'Behavior': return (obs.behavior || '').toLowerCase();
      case 'Location': return (obs.locationName || obs.latitude || '').toLowerCase();
      case 'Notes': return (obs.notes || '').toLowerCase();
      default: return (obs.custom[col] || '').toLowerCase();
    }
  }

  function renderDataTable() {
    var thead = document.getElementById('data-thead');
    var tbody = document.getElementById('data-tbody');
    var rowCountEl = document.getElementById('table-row-count');

    var rows = state.observations.slice().reverse();

    if (tableSearchQuery) {
      rows = rows.filter(function (obs) { return getObsText(obs).indexOf(tableSearchQuery) > -1; });
    }

    if (tableSortCol) {
      var asc = tableSortAsc;
      rows.sort(function (a, b) {
        var va = getObsSortValue(a, tableSortCol);
        var vb = getObsSortValue(b, tableSortCol);
        if (typeof va === 'number' && typeof vb === 'number') return asc ? va - vb : vb - va;
        va = String(va); vb = String(vb);
        return asc ? va.localeCompare(vb) : vb.localeCompare(va);
      });
    }

    var columns = ['Date', 'Time', 'Species', 'Count', 'Behavior', 'Location', 'Media', 'Notes'];
    state.customFields.forEach(function (f) { columns.push(f); });
    var colCount = columns.length;

    thead.innerHTML = '<tr>' + columns.map(function (c) {
      var isSorted = tableSortCol === c;
      var arrow = isSorted ? (tableSortAsc ? ' ▲' : ' ▼') : ' ▴';
      var cls = isSorted ? ' class="sorted"' : '';
      return '<th' + cls + ' data-col="' + escapeHtml(c) + '">' + escapeHtml(c) +
        (c !== 'Media' ? '<span class="sort-arrow">' + arrow + '</span>' : '') + '</th>';
    }).join('') + '</tr>';

    thead.querySelectorAll('th[data-col]').forEach(function (th) {
      th.addEventListener('click', function () {
        var col = th.getAttribute('data-col');
        if (col === 'Media') return;
        if (tableSortCol === col) { tableSortAsc = !tableSortAsc; }
        else { tableSortCol = col; tableSortAsc = true; }
        renderDataTable();
      });
    });

    if (rowCountEl) {
      var total = state.observations.length;
      var showing = rows.length;
      rowCountEl.textContent = tableSearchQuery
        ? showing + ' of ' + total + ' rows'
        : total + ' row' + (total !== 1 ? 's' : '');
    }

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="' + colCount + '" class="table-empty">' +
        (tableSearchQuery ? 'No matching observations' : 'No observations recorded') + '</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (obs) {
      var mediaCell = obs.mediaLink
        ? '<a href="' + escapeHtml(obs.mediaLink) + '" target="_blank" rel="noopener">View</a>'
        : '—';
      var behaviorCell = obs.behavior || '—';
      if (obs.behavior === 'Feeding' && obs.feedingOn) behaviorCell += ' on ' + obs.feedingOn;
      var locCell = obs.locationName || (obs.latitude && obs.longitude ? obs.latitude + ', ' + obs.longitude : '—');
      var row = '<tr>' +
        '<td>' + escapeHtml(formatDate(obs.date)) + '</td>' +
        '<td>' + escapeHtml(obs.time) + '</td>' +
        '<td><strong>' + escapeHtml(obs.species) + '</strong></td>' +
        '<td>' + obs.count + '</td>' +
        '<td>' + escapeHtml(behaviorCell) + '</td>' +
        '<td>' + escapeHtml(locCell) + '</td>' +
        '<td>' + mediaCell + '</td>' +
        '<td title="' + escapeHtml(obs.notes) + '">' + escapeHtml(obs.notes || '—') + '</td>';
      state.customFields.forEach(function (f) {
        row += '<td>' + escapeHtml(obs.custom[f] || '—') + '</td>';
      });
      row += '</tr>';
      return row;
    }).join('');
  }

  function exportCSV() {
    if (!state.observations.length) { toast('No data to export', 'error'); return; }

    var headers = ['Date', 'Time', 'Species', 'Count', 'Behavior', 'Feeding On', 'Latitude', 'Longitude', 'Location Name', 'Media Link', 'Notes'];
    state.customFields.forEach(function (f) { headers.push(f); });

    var rows = [headers.join(',')];
    state.observations.forEach(function (obs) {
      var row = [
        csvCell(obs.date), csvCell(obs.time), csvCell(obs.species),
        obs.count, csvCell(obs.behavior), csvCell(obs.feedingOn),
        csvCell(obs.latitude), csvCell(obs.longitude), csvCell(obs.locationName),
        csvCell(obs.mediaLink), csvCell(obs.notes)
      ];
      state.customFields.forEach(function (f) { row.push(csvCell(obs.custom[f] || '')); });
      rows.push(row.join(','));
    });

    var blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = (state.currentProject || 'snapwild') + '_export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('CSV exported', 'success');
  }

  function csvCell(val) {
    if (!val) return '';
    var s = String(val);
    if (s.indexOf(',') > -1 || s.indexOf('"') > -1 || s.indexOf('\n') > -1) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  // ===== Utilities =====
  function getThumbnailUrl(link) {
    if (!link) return null;

    var driveMatch = link.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (driveMatch) return 'https://drive.google.com/thumbnail?id=' + driveMatch[1] + '&sz=w400';

    var driveOpen = link.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (driveOpen) return 'https://drive.google.com/thumbnail?id=' + driveOpen[1] + '&sz=w400';

    var ytMatch = link.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]+)/);
    if (ytMatch) return 'https://img.youtube.com/vi/' + ytMatch[1] + '/mqdefault.jpg';

    if (/\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(link)) return link;

    return null;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '—';
    var parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var m = parseInt(parts[1]) - 1;
    return (months[m] || parts[1]) + ' ' + parseInt(parts[2]) + ', ' + parts[0];
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function debounce(fn, ms) {
    var timer;
    return function () {
      var args = arguments;
      var ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
  }

  var toastTimer = null;
  function toast(msg, type) {
    var el = document.getElementById('toast');
    if (toastTimer) clearTimeout(toastTimer);
    el.textContent = msg;
    el.className = 'toast' + (type ? ' toast-' + type : '');
    el.hidden = false;

    requestAnimationFrame(function () {
      el.classList.add('show');
    });

    toastTimer = setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.hidden = true; }, 200);
      toastTimer = null;
    }, 3000);
  }

  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
      if (state.currentView === 'reports' && state.observations.length) {
        renderReports();
      }
    });
  }
})();
