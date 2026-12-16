(function () {
  'use strict';

  var _k = ['AKfycbwO424NU47YFYuHJXguz_3vnHRxLHGv-', 'cI24XpSeHBSrjGYsJhaY03zrFCu90u1MzflAQ'];
  var _ENDPOINT = 'https://script.google.com/macros/s/' + _k.join('') + '/exec';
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

  var CHART_JS_URLS = [
    '/vendor/chart.umd.min.js',
    'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js',
    'https://unpkg.com/chart.js@4.4.7/dist/chart.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.7/chart.umd.min.js'
  ];

  // Chart.js source text, inlined into downloaded reports so they work offline.
  // A failed fetch is not cached, so the next download retries.
  var _chartJsSrcPromise = null;
  function getChartJsSource() {
    if (_chartJsSrcPromise) return _chartJsSrcPromise;
    function tryUrl(idx) {
      if (idx >= CHART_JS_URLS.length) return Promise.resolve(null);
      return fetch(CHART_JS_URLS[idx])
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        })
        .then(function (t) {
          // Error pages can come back as 200; require something that is actually Chart.js
          if (t.length < 50000 || t.indexOf('Chart') === -1) throw new Error('Invalid Chart.js body');
          return t;
        })
        .catch(function () { return tryUrl(idx + 1); });
    }
    _chartJsSrcPromise = tryUrl(0).then(function (src) {
      if (!src) _chartJsSrcPromise = null;
      return src;
    });
    return _chartJsSrcPromise;
  }
  getChartJsSource();
  var tableSortCol = null;
  var tableSortAsc = true;
  var tableSearchQuery = '';
  var tablePage = 0;
  var TABLE_PAGE_SIZE = 50;
  var THEME_KEY = 'snapwild_color_theme';
  var emailList = [];
  var indepThreshold = 30; // minutes; 0 = disabled

  // ===== Init =====
  document.addEventListener('DOMContentLoaded', init);

  function init() {
    state.scriptUrl = _ENDPOINT;
    try { state.currentProject = localStorage.getItem(PROJECT_KEY) || ''; } catch (e) {}

    setupNavigation();
    setupForm();
    setupSettings();
    setupProjectPicker();
    setupLocation();
    setupCustomFields();
    setDefaultDateTime();
    setupProjectHome();
    setupVideoReview();
    setupGallery();
    setupGalleryFilters();
    setupReportActions();
    setupRippleEffect();
    initColorTheme();

    showView('projects');
    document.getElementById('project-grid').innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading projects...</p></div>';
    fetchProjects()
      .catch(function () { toast('Could not connect to server', 'error'); })
      .finally(function () { dismissSplash(); });

    // Dismiss after max 2.2s regardless
    setTimeout(dismissSplash, 2200);
  }

  function dismissSplash() {
    var splash = document.getElementById('splash-screen');
    if (splash && !splash.classList.contains('hidden')) {
      splash.classList.add('hidden');
      setTimeout(function () { if (splash.parentNode) splash.parentNode.removeChild(splash); }, 600);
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

  function cleanupReviewBlobs() {
    var video = document.getElementById('review-video');
    var img = document.getElementById('review-image');
    if (video && video.src && video.src.startsWith('blob:')) { URL.revokeObjectURL(video.src); video.removeAttribute('src'); }
    if (img && img.src && img.src.startsWith('blob:')) { URL.revokeObjectURL(img.src); img.removeAttribute('src'); }
    cleanupMJPEG();
  }

  function showView(view) {
    if (state.currentView === 'review' && view !== 'review') cleanupReviewBlobs();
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

    if (view === 'project-home') {
      document.getElementById('project-home-title').textContent = state.currentProject;
    }
    if (view === 'reports') renderReports();
    if (view === 'gallery') renderGalleryView();
  }

  // ===== Project Picker =====
  function setupProjectPicker() {
    document.getElementById('switch-project-btn').addEventListener('click', function () {
      if (!confirm('Switch project? Any unsaved review progress will be lost.')) return;
      state.currentProject = '';
      try { localStorage.removeItem(PROJECT_KEY); } catch (e) {}
      state.observations = [];
      state.dataFetched = false;
      cleanupReviewBlobs();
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

  // ===== Location Registry =====
  var LOCATIONS_KEY = 'snapwild_locations';

  function loadLocations() {
    try { return JSON.parse(localStorage.getItem(LOCATIONS_KEY) || '{}'); } catch (e) { return {}; }
  }

  function saveLocations(locs) {
    try { localStorage.setItem(LOCATIONS_KEY, JSON.stringify(locs)); } catch (e) {}
  }

  function saveLocationEntry(name, lat, lng) {
    if (!name || !lat || !lng) return;
    var locs = loadLocations();
    locs[name] = { lat: parseFloat(lat), lng: parseFloat(lng) };
    saveLocations(locs);
    updateLocationDatalist();
  }

  function updateLocationDatalist() {
    var locs = loadLocations();
    var names = Object.keys(locs);
    ['location-list', 'location-list-gps', 'review-location-list'].forEach(function (id) {
      var dl = document.getElementById(id);
      if (dl) dl.innerHTML = names.map(function (n) { return '<option value="' + escapeHtml(n) + '">'; }).join('');
    });
  }

  function showLocationGpsHint(hintEl, lat, lng) {
    if (!hintEl) return;
    if (lat && lng) {
      hintEl.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>' +
        'GPS: ' + parseFloat(lat).toFixed(5) + ', ' + parseFloat(lng).toFixed(5);
      hintEl.hidden = false;
    } else {
      hintEl.hidden = true;
    }
  }

  function lookupLocationGps(name) {
    if (!name) return null;
    var locs = loadLocations();
    return locs[name] || null;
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

    // Save location button in GPS mode
    document.getElementById('save-location-btn').addEventListener('click', function () {
      var name = document.getElementById('obs-gps-name').value.trim();
      var lat = document.getElementById('obs-lat').value;
      var lng = document.getElementById('obs-lng').value;
      if (!name) { toast('Enter a name for this location', 'error'); return; }
      if (!lat || !lng) { toast('Enter GPS coordinates first', 'error'); return; }
      saveLocationEntry(name, lat, lng);
      toast('Location "' + name + '" saved', 'success');
    });

    // Auto-fill GPS when location name is typed/selected
    var nameInput = document.getElementById('obs-location-name');
    var hintEl = document.getElementById('obs-location-gps-hint');
    nameInput.addEventListener('input', function () {
      var gps = lookupLocationGps(this.value.trim());
      showLocationGpsHint(hintEl, gps ? gps.lat : null, gps ? gps.lng : null);
    });
    nameInput.addEventListener('change', function () {
      var gps = lookupLocationGps(this.value.trim());
      showLocationGpsHint(hintEl, gps ? gps.lat : null, gps ? gps.lng : null);
    });

    // Review form location auto-fill
    var reviewLocInput = document.getElementById('review-location');
    var reviewHintEl = document.getElementById('review-location-gps-hint');
    if (reviewLocInput) {
      reviewLocInput.addEventListener('input', function () {
        var gps = lookupLocationGps(this.value.trim());
        showLocationGpsHint(reviewHintEl, gps ? gps.lat : null, gps ? gps.lng : null);
      });
      reviewLocInput.addEventListener('change', function () {
        var gps = lookupLocationGps(this.value.trim());
        showLocationGpsHint(reviewHintEl, gps ? gps.lat : null, gps ? gps.lng : null);
      });
    }

    updateLocationDatalist();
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
    var containers = [
      document.getElementById('custom-fields-container'),
      document.getElementById('review-custom-fields-container')
    ];
    var html = '';
    if (state.customFields.length) {
      html = state.customFields.map(function (f, i) {
        var id = 'custom-' + f.replace(/[^a-zA-Z0-9]/g, '_');
        return '<div class="form-group">' +
          '<label for="' + id + '">' + escapeHtml(f) + ' <span class="label-hint">(custom)</span></label>' +
          '<input type="text" id="' + id + '" data-custom-field="' + escapeHtml(f) + '">' +
        '</div>';
      }).join('');
    }
    containers.forEach(function (c) {
      if (c) {
        c.innerHTML = html.replace(/id="custom-/g, function (m) {
          return c.id === 'review-custom-fields-container' ? 'id="rev-custom-' : m;
        }).replace(/for="custom-/g, function (m) {
          return c.id === 'review-custom-fields-container' ? 'for="rev-custom-' : m;
        });
      }
    });
  }

  function selectProject(name) {
    state.currentProject = name;
    try { localStorage.setItem(PROJECT_KEY, name); } catch (e) {}
    state.observations = [];
    state.customFields = [];
    state.dataFetched = false;
    showView('project-home');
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
        '<div class="project-card-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></div>' +
        '<div class="project-card-body">' +
          '<div class="project-card-name">' + escapeHtml(p.name) + '</div>' +
          '<div class="project-card-meta"><span class="project-card-entries">' + p.entries + '</span> observation' + (p.entries !== 1 ? 's' : '') + '</div>' +
        '</div>' +
      '</button>';
    }).join('');

    grid.innerHTML = html;
    staggerAnimate(grid.querySelectorAll('.project-card'));
  }

  function staggerAnimate(elements, baseDelay) {
    baseDelay = baseDelay || 0.06;
    Array.from(elements).forEach(function (el, i) {
      el.classList.add('stagger-animate');
      el.style.animationDelay = (i * baseDelay) + 's';
    });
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
    var locationName = gpsActive ? '' : document.getElementById('obs-location-name').value.trim();
    var savedGps = !gpsActive ? lookupLocationGps(locationName) : null;
    var data = {
      action: 'add',
      project: state.currentProject,
      date: document.getElementById('obs-date').value,
      time: document.getElementById('obs-time').value,
      species: document.getElementById('obs-species').value.trim(),
      count: document.getElementById('obs-count').value,
      behavior: behaviorVal,
      feedingOn: behaviorVal === 'Feeding' ? feedingOnVal : '',
      latitude: gpsActive ? document.getElementById('obs-lat').value : (savedGps ? savedGps.lat.toString() : ''),
      longitude: gpsActive ? document.getElementById('obs-lng').value : (savedGps ? savedGps.lng.toString() : ''),
      locationName: locationName,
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
      tablePage = 0;
      renderDataTable();
    }, 200));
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

  function deleteObservation(idx) {
    fetch(state.scriptUrl, {
      method: 'POST',
      body: JSON.stringify({
        action: 'deleteEntry',
        project: state.currentProject,
        rowIndex: idx
      })
    })
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (result.status === 'error') throw new Error(result.message);
        toast('Observation deleted', 'success');
        state.observations.splice(idx, 1);
        updateRecentEntries();
        if (state.currentView === 'reports') renderReports();
        renderDataTable();
      })
      .catch(function (err) { toast('Delete failed: ' + err.message, 'error'); });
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
      featured: (row['Featured'] || '').toString().trim().toLowerCase() === 'yes',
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
    staggerAnimate(container.querySelectorAll('.entry-card'));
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

    function tryLoad(urls, idx) {
      if (idx >= urls.length) {
        chartJsLoading = false;
        toast('Failed to load charts library', 'error');
        return;
      }
      var script = document.createElement('script');
      script.src = urls[idx];
      script.onload = function () {
        chartJsLoaded = true; chartJsLoading = false;
        Chart.defaults.animation.duration = 800;
        Chart.defaults.animation.easing = 'easeOutQuart';
        callback();
      };
      script.onerror = function () { tryLoad(urls, idx + 1); };
      document.head.appendChild(script);
    }

    tryLoad(CHART_JS_URLS, 0);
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
    loadingEl.style.display = 'none';

    if (!state.observations.length) {
      emptyEl.hidden = false;
      contentEl.hidden = true;
      return;
    }

    emptyEl.hidden = true;
    contentEl.hidden = false;

    renderKPIs();
    renderIndependentEventsSummary();
    renderFeaturedMedia();
    renderDataTable();
    renderGallery();
    loadChartJs(function () {
      renderSpeciesChart();
      renderActivityChart();
      renderTimelineChart();
      renderSpeciesActivityChart();
      renderKDEActivityChart();
      renderAccumulationChart();
      renderOverlapMatrix();
    });
  }

  function renderKPIs() {
    var obs = getFilteredObservations();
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
    staggerAnimate(grid.querySelectorAll('.kpi-card'));
  }

  var KPI_ICONS = {
    'Observations': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
    'Species': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>',
    'Individuals': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    'Survey Days': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>'
  };

  function kpiCard(label, value, sub) {
    var icon = KPI_ICONS[label] || '';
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
    getFilteredObservations().forEach(function (o) {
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
            backgroundColor: '#111A16',
            titleColor: '#ffffff',
            bodyColor: '#A8C4B0',
            borderColor: '#1E3528',
            borderWidth: 1,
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
    getFilteredObservations().forEach(function (o) {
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
            backgroundColor: '#111A16',
            titleColor: '#ffffff',
            bodyColor: '#A8C4B0',
            borderColor: '#1E3528',
            borderWidth: 1,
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
    getFilteredObservations().forEach(function (o) {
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
            backgroundColor: '#111A16',
            titleColor: '#ffffff',
            bodyColor: '#A8C4B0',
            borderColor: '#1E3528',
            borderWidth: 1,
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

  function renderSpeciesActivityChart() {
    var obs = getFilteredObservations();
    var speciesHours = {};
    obs.forEach(function (o) {
      if (!o.species || !o.time) return;
      var hour = parseInt(o.time.split(':')[0]);
      if (isNaN(hour) || hour < 0 || hour >= 24) return;
      if (!speciesHours[o.species]) speciesHours[o.species] = new Array(24).fill(0);
      speciesHours[o.species][hour] += o.count;
    });

    var speciesNames = Object.keys(speciesHours);
    if (!speciesNames.length) return;

    speciesNames.sort(function (a, b) {
      var sa = speciesHours[a].reduce(function (s, v) { return s + v; }, 0);
      var sb = speciesHours[b].reduce(function (s, v) { return s + v; }, 0);
      return sb - sa;
    });

    var top = speciesNames.slice(0, 8);
    var c = getChartColors();
    var labels = [];
    for (var h = 0; h < 24; h++) labels.push(String(h).padStart(2, '0') + ':00');

    var spColors = [
      '#00E5A0', '#4FC3F7', '#FFB347', '#FF6B9D',
      '#B39DDB', '#FF8A65', '#F9E04B', '#80DEEA'
    ];

    var datasets = top.map(function (sp, i) {
      var col = spColors[i % spColors.length];
      return {
        label: sp,
        data: speciesHours[sp],
        borderColor: col,
        backgroundColor: col + '28',
        borderWidth: 2.5,
        fill: false,
        tension: 0.3,
        pointRadius: 3,
        pointHoverRadius: 7,
        pointHoverBorderWidth: 2
      };
    });

    if (charts.speciesActivity) charts.speciesActivity.destroy();

    charts.speciesActivity = new Chart(document.getElementById('chart-species-activity'), {
      type: 'line',
      data: { labels: labels, datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'nearest', intersect: true },
        plugins: {
          legend: {
            display: true,
            position: 'top',
            labels: {
              color: c.textSecondary,
              font: { family: "'Inter', sans-serif", size: 11 },
              boxWidth: 12, padding: 12
            }
          },
          tooltip: {
            backgroundColor: '#111A16',
            titleColor: '#ffffff',
            bodyColor: '#A8C4B0',
            borderColor: '#1E3528',
            borderWidth: 1,
            displayColors: false,
            titleFont: { family: "'Inter', sans-serif", size: 13, weight: '600' },
            bodyFont: { family: "'Inter', sans-serif", size: 12 },
            cornerRadius: 6, padding: 10,
            callbacks: {
              title: function (items) { return items[0].dataset.label; },
              label: function (ctx) { return ctx.parsed.y + ' detections at ' + ctx.label; }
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
            ticks: { color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 11 }, stepSize: 1 },
            beginAtZero: true,
            border: { display: false },
            title: { display: true, text: 'Detections', color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 11 } }
          }
        }
      }
    });

    document.getElementById('chart-species-activity').parentElement.style.height = '300px';
  }

  // ===== Statistical Analytics =====

  function parseObsTimeFrac(o) {
    if (!o.time) return null;
    var parts = o.time.split(':');
    var h = parseInt(parts[0]);
    var m = parseInt(parts[1] || '0');
    if (isNaN(h) || isNaN(m)) return null;
    return (h * 60 + m) / 1440;
  }

  function parseObsMs(o) {
    if (!o.date) return null;
    var t = o.time || '00:00';
    var ts = new Date(o.date + 'T' + t + ':00').getTime();
    return isNaN(ts) ? null : ts;
  }

  function getIndependentEvents(obs, thresholdMin) {
    if (!thresholdMin || thresholdMin <= 0) return obs.slice();
    var byKey = {};
    obs.forEach(function (o) {
      var loc = (o.locationName || (o.latitude + '|' + o.longitude) || '').trim();
      var key = (o.species || '') + '|||' + loc;
      if (!byKey[key]) byKey[key] = [];
      byKey[key].push(o);
    });
    var result = [];
    Object.keys(byKey).forEach(function (key) {
      var group = byKey[key].slice().sort(function (a, b) {
        var ta = parseObsMs(a), tb = parseObsMs(b);
        if (ta === null) return 1;
        if (tb === null) return -1;
        return ta - tb;
      });
      var lastMs = -Infinity;
      group.forEach(function (o) {
        var t = parseObsMs(o);
        var diff = (t !== null && lastMs !== -Infinity) ? (t - lastMs) / 60000 : Infinity;
        if (diff >= thresholdMin) {
          result.push(o);
          if (t !== null) lastMs = t;
        }
      });
    });
    return result;
  }

  function besselI0(kappa) {
    var sum = 1, term = 1;
    for (var k = 1; k <= 20; k++) {
      term *= (kappa * kappa) / (4 * k * k);
      sum += term;
      if (term < 1e-12) break;
    }
    return sum;
  }

  function vonMisesKDEAt(timeFracs, kappa, evalFrac) {
    var n = timeFracs.length;
    if (!n) return 0;
    var theta = evalFrac * 2 * Math.PI;
    var I0 = besselI0(kappa);
    var sum = 0;
    for (var j = 0; j < n; j++) sum += Math.exp(kappa * Math.cos(theta - timeFracs[j] * 2 * Math.PI));
    return sum / (n * 2 * Math.PI * I0);
  }

  function computeKDE24(timeFracs, kappa) {
    var result = [];
    for (var h = 0; h < 24; h++) result.push(vonMisesKDEAt(timeFracs, kappa, h / 24));
    return result;
  }

  function chooseKappa(n) {
    if (n < 15) return 1.5;
    if (n < 30) return 2.5;
    if (n < 60) return 3.5;
    return 4.5;
  }

  function getDielClass(timeFracs) {
    if (!timeFracs.length) return { label: '—', css: 'diel-unknown', pct: 0 };
    var night = 0, day = 0;
    timeFracs.forEach(function (t) {
      // Night: 19:00-06:00 (frac 0.792-1 and 0-0.25); Day: 07:00-18:00 (frac 0.292-0.75)
      if (t >= 0.792 || t < 0.25) night++;
      else if (t >= 0.292 && t < 0.75) day++;
    });
    var n = timeFracs.length;
    var pNight = night / n, pDay = day / n, pTwi = 1 - pNight - pDay;
    if (pNight >= 0.60) return { label: 'Nocturnal', css: 'diel-nocturnal', pct: Math.round(pNight * 100) };
    if (pDay >= 0.60) return { label: 'Diurnal', css: 'diel-diurnal', pct: Math.round(pDay * 100) };
    if (pTwi >= 0.35) return { label: 'Crepuscular', css: 'diel-crepuscular', pct: Math.round(pTwi * 100) };
    return { label: 'Cathemeral', css: 'diel-cathemeral', pct: 100 };
  }

  function sampleEvenly(arr, maxN) {
    if (arr.length <= maxN) return arr;
    var result = [], step = arr.length / maxN;
    for (var i = 0; i < maxN; i++) result.push(arr[Math.floor(i * step)]);
    return result;
  }

  function computeDelta4(timeFracsA, timeFracsB) {
    var nA = timeFracsA.length, nB = timeFracsB.length;
    if (nA < 10 || nB < 10) return null;
    // Sample to max 150 for performance; keep actual n for bandwidth
    var sA = sampleEvenly(timeFracsA, 150), sB = sampleEvenly(timeFracsB, 150);
    var kappaA = chooseKappa(nA), kappaB = chooseKappa(nB);
    var I0A = besselI0(kappaA), I0B = besselI0(kappaB);
    var angA = sA.map(function (t) { return t * 2 * Math.PI; });
    var angB = sB.map(function (t) { return t * 2 * Math.PI; });

    function evalKDE(angles, kappa, I0, theta) {
      var s = 0;
      for (var i = 0; i < angles.length; i++) s += Math.exp(kappa * Math.cos(theta - angles[i]));
      return s / (angles.length * 2 * Math.PI * I0);
    }

    var sum1 = 0;
    for (var i = 0; i < angA.length; i++) {
      var fA = evalKDE(angA, kappaA, I0A, angA[i]);
      var gB = evalKDE(angB, kappaB, I0B, angA[i]);
      sum1 += fA > 1e-15 ? Math.min(1, gB / fA) : 0;
    }
    var sum2 = 0;
    for (var i = 0; i < angB.length; i++) {
      var fA2 = evalKDE(angA, kappaA, I0A, angB[i]);
      var gB2 = evalKDE(angB, kappaB, I0B, angB[i]);
      sum2 += gB2 > 1e-15 ? Math.min(1, fA2 / gB2) : 0;
    }
    return Math.min(1, (sum1 / angA.length + sum2 / angB.length) / 2);
  }

  function renderIndependentEventsSummary() {
    var obs = getFilteredObservations();
    var el = document.getElementById('indep-events-summary');
    if (!el || !obs.length) return;
    var threshold = indepThreshold;
    if (!threshold) {
      el.innerHTML = '<p class="chart-subtitle" style="padding:8px 0">Filter off — all ' + obs.length + ' observations used in the charts above.</p>';
      return;
    }
    var indepObs = getIndependentEvents(obs, threshold);
    var pct = Math.round((1 - indepObs.length / obs.length) * 100);

    var speciesCounts = {}, speciesIndep = {};
    obs.forEach(function (o) { if (o.species) speciesCounts[o.species] = (speciesCounts[o.species] || 0) + 1; });
    indepObs.forEach(function (o) { if (o.species) speciesIndep[o.species] = (speciesIndep[o.species] || 0) + 1; });

    var html = '<div class="indep-summary">' +
      '<div class="indep-stat"><span class="indep-num">' + obs.length + '</span><span class="indep-lbl">Total observations</span></div>' +
      '<div class="indep-arrow">→</div>' +
      '<div class="indep-stat"><span class="indep-num">' + indepObs.length + '</span><span class="indep-lbl">Independent events</span></div>' +
      '<div class="indep-reduction"><b>' + pct + '%</b> redundant detections filtered at ' + threshold + '-min threshold</div>' +
      '</div>';

    var top = Object.keys(speciesCounts).sort(function (a, b) { return speciesCounts[b] - speciesCounts[a]; }).slice(0, 10);
    if (top.length > 1) {
      html += '<div style="overflow-x:auto"><table class="indep-table"><thead><tr><th>Species</th><th>All obs</th><th>Independent</th><th>Retained %</th></tr></thead><tbody>';
      top.forEach(function (sp) {
        var total = speciesCounts[sp], indep = speciesIndep[sp] || 0;
        var keep = total ? Math.round((indep / total) * 100) : 0;
        html += '<tr><td>' + escapeHtml(sp) + '</td><td>' + total + '</td><td>' + indep + '</td>' +
          '<td><div class="indep-bar-wrap"><div class="indep-bar" style="width:' + keep + '%"></div><span>' + keep + '%</span></div></td></tr>';
      });
      html += '</tbody></table></div>';
    }
    el.innerHTML = html;
  }

  function renderKDEActivityChart() {
    var obs = getFilteredObservations();
    var speciesTimeFracs = {};
    obs.forEach(function (o) {
      var t = parseObsTimeFrac(o);
      if (t === null || !o.species) return;
      if (!speciesTimeFracs[o.species]) speciesTimeFracs[o.species] = [];
      speciesTimeFracs[o.species].push(t);
    });

    var speciesNames = Object.keys(speciesTimeFracs)
      .filter(function (sp) { return speciesTimeFracs[sp].length >= 5; })
      .sort(function (a, b) { return speciesTimeFracs[b].length - speciesTimeFracs[a].length; })
      .slice(0, 6);

    var dielEl = document.getElementById('diel-classification');
    if (dielEl) {
      if (speciesNames.length) {
        var badges = speciesNames.map(function (sp) {
          var d = getDielClass(speciesTimeFracs[sp]);
          var n = speciesTimeFracs[sp].length;
          return '<span class="diel-badge ' + d.css + '">' +
            '<span class="diel-sp">' + escapeHtml(sp) + '</span>' +
            '<span class="diel-label">' + d.label + '</span>' +
            (n >= 10 ? '<span class="diel-pct">' + d.pct + '%</span>' : '<span class="diel-pct low-n">n=' + n + '</span>') +
            '</span>';
        }).join('');
        dielEl.innerHTML = '<div class="diel-row">' + badges + '</div>';
      } else {
        dielEl.innerHTML = '';
      }
    }

    var canvas = document.getElementById('chart-kde-activity');
    if (!speciesNames.length) {
      if (canvas) canvas.closest('.chart-wrap').innerHTML = '<p class="chart-subtitle" style="padding:16px 0">Need ≥5 events per species for activity curves.</p>';
      return;
    }

    var labels = [];
    for (var h = 0; h < 24; h++) labels.push(String(h).padStart(2, '0') + ':00');

    var spColors = ['#00E5A0', '#4FC3F7', '#FFB347', '#FF6B9D', '#B39DDB', '#FF8A65'];
    var c = getChartColors();

    var datasets = speciesNames.map(function (sp, i) {
      var fracs = speciesTimeFracs[sp];
      var kde = computeKDE24(fracs, chooseKappa(fracs.length));
      var col = spColors[i % spColors.length];
      return {
        label: sp + ' (n=' + fracs.length + ')',
        data: kde,
        borderColor: col,
        backgroundColor: col + '12',
        borderWidth: 2.5,
        fill: false,
        tension: 0.5,
        pointRadius: 0,
        pointHoverRadius: 5
      };
    });

    var nightShadePlugin = {
      id: 'nightShadeKDE',
      beforeDraw: function (chart) {
        var xScale = chart.scales.x, yScale = chart.scales.y;
        if (!xScale || !yScale) return;
        var ctx = chart.ctx;
        ctx.save();
        ctx.fillStyle = 'rgba(10, 20, 15, 0.20)';
        // Before 06:00 (index 0–5)
        ctx.fillRect(xScale.getPixelForValue(0), yScale.top,
          xScale.getPixelForValue(6) - xScale.getPixelForValue(0), yScale.height);
        // After 19:00 (index 19–23) - extend to right edge
        ctx.fillRect(xScale.getPixelForValue(19), yScale.top,
          xScale.right - xScale.getPixelForValue(19), yScale.height);
        ctx.restore();
      }
    };

    if (charts.kdeActivity) charts.kdeActivity.destroy();
    if (canvas) canvas.closest('.chart-wrap').style.height = '260px';

    charts.kdeActivity = new Chart(canvas, {
      type: 'line',
      data: { labels: labels, datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: true, position: 'top',
            labels: { color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 11 }, boxWidth: 12, padding: 12 }
          },
          tooltip: {
            backgroundColor: '#111A16', titleColor: '#fff', bodyColor: '#A8C4B0',
            borderColor: '#1E3528', borderWidth: 1,
            titleFont: { family: "'Inter', sans-serif", size: 12, weight: '600' },
            bodyFont: { family: "'Inter', sans-serif", size: 11 },
            cornerRadius: 6, padding: 8,
            callbacks: { label: function (ctx) { return ctx.dataset.label + ': ' + ctx.parsed.y.toFixed(4); } }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 10 }, maxRotation: 0, callback: function (v, i) { return i % 2 === 0 ? labels[i] : ''; } },
            border: { display: false }
          },
          y: {
            grid: { color: c.grid },
            ticks: { color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 10 }, callback: function (v) { return v.toFixed(3); } },
            beginAtZero: true, border: { display: false },
            title: { display: true, text: 'Detection density (KDE)', color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 10 } }
          }
        }
      },
      plugins: [nightShadePlugin]
    });
  }

  function renderAccumulationChart() {
    var obs = getFilteredObservations();
    if (!obs.length) return;

    var byDate = {};
    obs.forEach(function (o) {
      if (!o.date || !o.species) return;
      if (!byDate[o.date]) byDate[o.date] = {};
      byDate[o.date][o.species] = true;
    });
    var dates = Object.keys(byDate).sort();
    if (dates.length < 2) return;

    var seen = {}, labels = [], data = [];
    dates.forEach(function (d) {
      Object.keys(byDate[d]).forEach(function (sp) { seen[sp] = true; });
      labels.push(formatDate(d));
      data.push(Object.keys(seen).length);
    });

    var S_obs = data[data.length - 1];
    var T = dates.length;
    var speciesDateCount = {};
    dates.forEach(function (d) {
      Object.keys(byDate[d]).forEach(function (sp) { speciesDateCount[sp] = (speciesDateCount[sp] || 0) + 1; });
    });
    var Q1 = 0, Q2 = 0;
    Object.values(speciesDateCount).forEach(function (cnt) { if (cnt === 1) Q1++; else if (cnt === 2) Q2++; });
    var chao2 = Q2 > 0
      ? S_obs + ((T - 1) / T) * (Q1 * Q1) / (2 * Q2)
      : (Q1 > 0 ? S_obs + ((T - 1) / T) * Q1 * (Q1 - 1) / 2 : S_obs);
    chao2 = Math.round(chao2);
    var Ĉ = (Q1 > 0 && (Q1 + 2 * Q2) > 0)
      ? (1 - (Q1 / T) * ((T - 1) * Q1 / ((T - 1) * Q1 + 2 * Q2))).toFixed(3)
      : '1.000';

    var statsEl = document.getElementById('accumulation-stats');
    if (statsEl) {
      statsEl.innerHTML = '<div class="accum-stats">' +
        '<span><b>' + S_obs + '</b> species observed</span>' +
        '<span class="accum-sep">·</span>' +
        '<span>Chao2 est: <b>~' + chao2 + '</b></span>' +
        '<span class="accum-sep">·</span>' +
        '<span>Coverage Ĉ: <b>' + Ĉ + '</b></span>' +
        (Q1 > 0 ? '<span class="accum-sep">·</span><span class="accum-note">Q1=' + Q1 + ' rare, Q2=' + Q2 + ' species</span>' : '') +
        '</div>';
    }

    var c = getChartColors();
    if (charts.accumulation) charts.accumulation.destroy();
    var canvas = document.getElementById('chart-accumulation');
    if (!canvas) return;

    charts.accumulation = new Chart(canvas, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          label: 'Species detected',
          data: data,
          borderColor: c.primary,
          backgroundColor: c.primary + '20',
          borderWidth: 2.5,
          fill: true,
          stepped: 'before',
          pointRadius: data.length > 30 ? 0 : 4,
          pointHoverRadius: 6,
          pointBackgroundColor: c.surface,
          pointBorderColor: c.primary,
          pointBorderWidth: 2
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#111A16', titleColor: '#fff', bodyColor: '#A8C4B0',
            borderColor: '#1E3528', borderWidth: 1,
            titleFont: { family: "'Inter', sans-serif", size: 12, weight: '600' },
            bodyFont: { family: "'Inter', sans-serif", size: 11 },
            cornerRadius: 6, padding: 8,
            callbacks: { label: function (ctx) { return ctx.parsed.y + ' species detected'; } }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 11 }, maxRotation: 0, maxTicksLimit: 10 },
            border: { display: false }
          },
          y: {
            grid: { color: c.grid },
            ticks: { color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 11 }, stepSize: 1 },
            beginAtZero: true, border: { display: false },
            title: { display: true, text: 'Cumulative species', color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 10 } }
          }
        }
      }
    });
  }

  function renderOverlapMatrix() {
    var obs = getFilteredObservations();
    var speciesTimeFracs = {};
    obs.forEach(function (o) {
      var t = parseObsTimeFrac(o);
      if (t === null || !o.species) return;
      if (!speciesTimeFracs[o.species]) speciesTimeFracs[o.species] = [];
      speciesTimeFracs[o.species].push(t);
    });

    var speciesNames = Object.keys(speciesTimeFracs)
      .filter(function (sp) { return speciesTimeFracs[sp].length >= 10; })
      .sort(function (a, b) { return speciesTimeFracs[b].length - speciesTimeFracs[a].length; })
      .slice(0, 8);

    var el = document.getElementById('overlap-matrix');
    if (!el) return;

    if (speciesNames.length < 2) {
      var total = Object.keys(speciesTimeFracs).length;
      el.innerHTML = '<p class="chart-subtitle" style="padding:8px 0">Need ≥2 species with ≥10 events each. ' +
        'Currently ' + total + ' species in this period' +
        (total > 0 ? ' (max n=' + Math.max.apply(null, Object.values(speciesTimeFracs).map(function (a) { return a.length; })) + ')' : '') + '.</p>';
      return;
    }

    var matrix = [];
    for (var i = 0; i < speciesNames.length; i++) {
      matrix[i] = [];
      for (var j = 0; j < speciesNames.length; j++) {
        if (i === j) matrix[i][j] = 1.0;
        else if (j < i) matrix[i][j] = matrix[j][i];
        else matrix[i][j] = computeDelta4(speciesTimeFracs[speciesNames[i]], speciesTimeFracs[speciesNames[j]]);
      }
    }

    function cellStyle(val, diag) {
      if (diag) return 'background:var(--border-subtle);color:var(--text-muted)';
      if (val === null) return 'background:transparent;color:var(--text-muted)';
      if (val >= 0.75) return 'background:rgba(0,180,100,0.28);color:var(--text)';
      if (val >= 0.50) return 'background:rgba(80,180,80,0.18);color:var(--text)';
      if (val >= 0.25) return 'background:rgba(200,160,40,0.14);color:var(--text)';
      return 'background:transparent;color:var(--text-muted)';
    }

    var html = '<div style="overflow-x:auto"><table class="overlap-table"><thead><tr><th></th>';
    speciesNames.forEach(function (sp) {
      html += '<th title="' + escapeHtml(sp) + '">' + escapeHtml(sp.length > 14 ? sp.slice(0, 12) + '…' : sp) + '</th>';
    });
    html += '</tr></thead><tbody>';
    for (var i = 0; i < speciesNames.length; i++) {
      html += '<tr><th>' + escapeHtml(speciesNames[i].length > 14 ? speciesNames[i].slice(0, 12) + '…' : speciesNames[i]) + ' <span class="overlap-n">(n=' + speciesTimeFracs[speciesNames[i]].length + ')</span></th>';
      for (var j = 0; j < speciesNames.length; j++) {
        var val = matrix[i][j];
        html += '<td style="' + cellStyle(val, i === j) + '">' + (val !== null ? val.toFixed(2) : '—') + '</td>';
      }
      html += '</tr>';
    }
    html += '</tbody></table></div>';
    html += '<div class="overlap-legend">' +
      '<span class="overlap-leg high">≥0.75 High</span>' +
      '<span class="overlap-leg mod">0.50–0.75 Moderate</span>' +
      '<span class="overlap-leg low">0.25–0.50 Low</span>' +
      '<span class="overlap-leg min">&lt;0.25 Minimal</span>' +
      '</div>';
    el.innerHTML = html;
  }

  function renderGallery() {
    var section = document.getElementById('gallery-section');
    var grid = document.getElementById('gallery-grid');
    var speciesFilter = document.getElementById('gallery-species-filter');
    var typeFilter = document.getElementById('gallery-type-filter');

    var allWithMedia = getFilteredObservations().filter(function (o) {
      return o.mediaLink && getThumbnailUrl(o.mediaLink);
    }).slice().reverse();

    if (!allWithMedia.length) {
      section.hidden = true;
      return;
    }

    // Populate species filter
    var speciesSet = {};
    allWithMedia.forEach(function (o) { if (o.species) speciesSet[o.species] = true; });
    var speciesNames = Object.keys(speciesSet).sort();
    var currentSpecies = speciesFilter ? speciesFilter.value : '';
    if (speciesFilter) {
      speciesFilter.innerHTML = '<option value="">All Species</option>' +
        speciesNames.map(function (s) {
          return '<option value="' + escapeHtml(s) + '"' + (s === currentSpecies ? ' selected' : '') + '>' + escapeHtml(s) + '</option>';
        }).join('');
    }

    // Apply filters
    var selectedSpecies = speciesFilter ? speciesFilter.value : '';
    var selectedType = typeFilter ? typeFilter.value : '';

    var filtered = allWithMedia.filter(function (o) {
      if (selectedSpecies && o.species !== selectedSpecies) return false;
      if (selectedType) {
        var isVideo = isVideoUrl(o.mediaLink);
        if (selectedType === 'image' && isVideo) return false;
        if (selectedType === 'video' && !isVideo) return false;
      }
      return true;
    });

    section.hidden = false;
    if (!filtered.length) {
      grid.innerHTML = '<p style="color:var(--text-secondary);padding:16px">No media matches the current filters.</p>';
      return;
    }

    grid.innerHTML = filtered.map(function (obs) {
      var thumb = getThumbnailUrl(obs.mediaLink);
      var isVideo = isVideoUrl(obs.mediaLink);
      return '<a class="gallery-item" href="' + escapeHtml(obs.mediaLink) + '" target="_blank" rel="noopener">' +
        '<div class="gallery-species-badge">' + escapeHtml(obs.species) + '</div>' +
        (isVideo ? '<div class="gallery-video-badge">Video</div>' : '') +
        '<img class="gallery-img" src="' + escapeHtml(thumb) + '" alt="' + escapeHtml(obs.species) + '" onerror="this.style.display=\'none\'" loading="lazy">' +
        '<div class="gallery-caption"><strong>' + escapeHtml(obs.species) + '</strong><span>' + escapeHtml(formatDate(obs.date)) + ' &middot; ' + obs.count + ' ind.</span></div>' +
      '</a>';
    }).join('');
  }

  function setupGalleryFilters() {
    var sf = document.getElementById('gallery-species-filter');
    var tf = document.getElementById('gallery-type-filter');
    if (sf) sf.addEventListener('change', renderGallery);
    if (tf) tf.addEventListener('change', renderGallery);
  }

  function renderFeaturedMedia() {
    var section = document.getElementById('featured-section');
    var grid = document.getElementById('featured-grid');
    if (!section || !grid) return;

    var featured = getFilteredObservations().filter(function (o) {
      return o.featured && o.mediaLink;
    }).slice().reverse();

    if (!featured.length) {
      section.hidden = true;
      return;
    }

    section.hidden = false;
    grid.innerHTML = featured.map(function (obs) {
      var thumb = getThumbnailUrl(obs.mediaLink);
      var isVideo = isVideoUrl(obs.mediaLink);
      var mediaEl = thumb
        ? '<img src="' + escapeHtml(thumb) + '" alt="' + escapeHtml(obs.species) + '" onerror="this.style.display=\'none\'" loading="lazy">'
        : '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-secondary)">' + (isVideo ? 'Video' : 'Media') + '</div>';

      return '<a class="featured-card" href="' + escapeHtml(obs.mediaLink) + '" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">' +
        '<div class="featured-card-media">' + mediaEl +
        '<div class="featured-card-star"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></div>' +
        '</div>' +
        '<div class="featured-card-info">' +
        '<div class="featured-card-species">' + escapeHtml(obs.species) + '</div>' +
        '<div class="featured-card-meta">' +
        '<span>' + escapeHtml(formatDate(obs.date)) + '</span>' +
        '<span>' + obs.count + ' ind.</span>' +
        (obs.locationName ? '<span>' + escapeHtml(obs.locationName) + '</span>' : '') +
        (obs.behavior ? '<span>' + escapeHtml(obs.behavior) + '</span>' : '') +
        '</div>' +
        (obs.notes ? '<div style="font-size:12px;color:var(--text-secondary);margin-top:4px">' + escapeHtml(obs.notes) + '</div>' : '') +
        '</div></a>';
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

    var rows = getFilteredObservations().slice().reverse();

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
    columns.push('');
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

    var totalFiltered = rows.length;
    var totalPages = Math.max(1, Math.ceil(totalFiltered / TABLE_PAGE_SIZE));
    if (tablePage >= totalPages) tablePage = totalPages - 1;
    if (tablePage < 0) tablePage = 0;
    var startIdx = tablePage * TABLE_PAGE_SIZE;
    rows = rows.slice(startIdx, startIdx + TABLE_PAGE_SIZE);

    if (rowCountEl) {
      var total = state.observations.length;
      rowCountEl.textContent = tableSearchQuery
        ? totalFiltered + ' of ' + total + ' rows'
        : total + ' row' + (total !== 1 ? 's' : '');
      if (totalPages > 1) rowCountEl.textContent += ' (page ' + (tablePage + 1) + '/' + totalPages + ')';
    }

    if (!totalFiltered) {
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
      var origIdx = state.observations.indexOf(obs);
      var row = '<tr>' +
        '<td>' + escapeHtml(formatDate(obs.date)) + '</td>' +
        '<td>' + escapeHtml(obs.time) + '</td>' +
        '<td><div class="species-cell"><span class="species-dot"></span><strong>' + escapeHtml(obs.species) + '</strong></div></td>' +
        '<td>' + obs.count + '</td>' +
        '<td>' + escapeHtml(behaviorCell) + '</td>' +
        '<td>' + escapeHtml(locCell) + '</td>' +
        '<td>' + mediaCell + '</td>' +
        '<td title="' + escapeHtml(obs.notes) + '">' + escapeHtml(obs.notes || '—') + '</td>';
      state.customFields.forEach(function (f) {
        row += '<td>' + escapeHtml(obs.custom[f] || '—') + '</td>';
      });
      row += '<td><button class="btn-delete-row" data-idx="' + origIdx + '" title="Delete">&#10005;</button></td>';
      row += '</tr>';
      return row;
    }).join('');

    tbody.querySelectorAll('.btn-delete-row').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = parseInt(btn.getAttribute('data-idx'));
        var obs = state.observations[idx];
        if (!obs) return;
        if (!confirm('Delete observation: ' + obs.species + ' on ' + obs.date + '?')) return;
        deleteObservation(idx);
      });
    });

    var paginationWrap = document.getElementById('table-pagination');
    if (!paginationWrap) {
      paginationWrap = document.createElement('div');
      paginationWrap.id = 'table-pagination';
      paginationWrap.className = 'table-pagination';
      var tableWrap = document.querySelector('.table-wrap');
      if (tableWrap) tableWrap.parentNode.insertBefore(paginationWrap, tableWrap.nextSibling);
    }
    if (totalPages > 1) {
      paginationWrap.innerHTML =
        '<button class="btn-secondary btn-sm" id="table-prev-page"' + (tablePage === 0 ? ' disabled' : '') + '>&larr; Prev</button>' +
        '<span class="pagination-info">Page ' + (tablePage + 1) + ' of ' + totalPages + '</span>' +
        '<button class="btn-secondary btn-sm" id="table-next-page"' + (tablePage >= totalPages - 1 ? ' disabled' : '') + '>Next &rarr;</button>';
      document.getElementById('table-prev-page').addEventListener('click', function () { tablePage--; renderDataTable(); });
      document.getElementById('table-next-page').addEventListener('click', function () { tablePage++; renderDataTable(); });
      paginationWrap.hidden = false;
    } else {
      paginationWrap.hidden = true;
    }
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
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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

  // ===== Color Theme =====
  function initColorTheme() {
    var saved = 'forest';
    try { saved = localStorage.getItem(THEME_KEY) || 'forest'; } catch (e) {}
    applyColorTheme(saved);
  }

  function updateDarkModeSvg() {
    var primary = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
    var hex = encodeURIComponent(primary);
    var svg = "url(\"data:image/svg+xml,%3Csvg width='400' height='400' xmlns='http://www.w3.org/2000/svg'%3E" +
      "%3Cpath d='M0 200 Q100 180 200 200 T400 200' fill='none' stroke='" + hex + "' stroke-width='0.5' opacity='0.06'/%3E" +
      "%3Cpath d='M0 160 Q120 140 200 160 T400 160' fill='none' stroke='" + hex + "' stroke-width='0.5' opacity='0.04'/%3E" +
      "%3Cpath d='M0 240 Q80 260 200 240 T400 240' fill='none' stroke='" + hex + "' stroke-width='0.5' opacity='0.05'/%3E" +
      "%3Cpath d='M0 120 Q150 100 200 120 T400 120' fill='none' stroke='" + hex + "' stroke-width='0.5' opacity='0.03'/%3E" +
      "%3Cpath d='M0 280 Q100 300 200 280 T400 280' fill='none' stroke='" + hex + "' stroke-width='0.5' opacity='0.04'/%3E" +
      "%3Cpath d='M0 80 Q130 60 200 80 T400 80' fill='none' stroke='" + hex + "' stroke-width='0.5' opacity='0.03'/%3E" +
      "%3Cpath d='M0 320 Q110 340 200 320 T400 320' fill='none' stroke='" + hex + "' stroke-width='0.5' opacity='0.03'/%3E%3C/svg%3E\")";
    document.body.style.backgroundImage = svg;
  }

  function applyColorTheme(theme) {
    document.documentElement.setAttribute('data-color-theme', theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    var swatches = document.querySelectorAll('.theme-swatch');
    swatches.forEach(function (s) {
      s.classList.toggle('active', s.getAttribute('data-color-theme') === theme);
    });
    requestAnimationFrame(updateDarkModeSvg);
  }

  function setupThemePicker() {
    var btn = document.getElementById('theme-btn');
    var dropdown = document.getElementById('theme-dropdown');
    if (!btn || !dropdown) return;

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      dropdown.hidden = !dropdown.hidden;
    });

    dropdown.addEventListener('click', function (e) {
      e.stopPropagation();
      var swatch = e.target.closest('.theme-swatch');
      if (!swatch) return;
      applyColorTheme(swatch.getAttribute('data-color-theme'));
      dropdown.hidden = true;
    });

    document.addEventListener('click', function () {
      dropdown.hidden = true;
    });
  }

  // ===== Project Home =====
  function setupProjectHome() {
    var addBtn = document.getElementById('action-add-entries');
    var reportsBtn = document.getElementById('action-view-reports');
    var reviewBtn = document.getElementById('action-review-videos');
    if (addBtn) addBtn.addEventListener('click', function () { showView('entry'); });
    if (reportsBtn) reportsBtn.addEventListener('click', function () { showView('reports'); });
    if (reviewBtn) reviewBtn.addEventListener('click', function () { showView('review'); });
  }

  // ===== Report Actions =====
  var reportPeriod = 'all';
  var reportCustomMonth = '';

  function getFilteredObservations() {
    var obs = state.observations;
    if (reportPeriod === 'all') return obs;
    var now = new Date();
    var year = now.getFullYear();
    var month = String(now.getMonth() + 1).padStart(2, '0');
    if (reportPeriod === 'year') {
      return obs.filter(function (o) { return o.date && o.date.substring(0, 4) === String(year); });
    }
    if (reportPeriod === 'month') {
      var prefix = year + '-' + month;
      return obs.filter(function (o) { return o.date && o.date.substring(0, 7) === prefix; });
    }
    if (reportPeriod === 'custom' && reportCustomMonth) {
      return obs.filter(function (o) { return o.date && o.date.substring(0, 7) === reportCustomMonth; });
    }
    return obs;
  }

  function getReportPeriodLabel() {
    if (reportPeriod === 'all') return 'All Time';
    if (reportPeriod === 'year') return 'Year ' + new Date().getFullYear();
    if (reportPeriod === 'month') {
      var now = new Date();
      return now.toLocaleString('default', { month: 'long', year: 'numeric' });
    }
    if (reportPeriod === 'custom' && reportCustomMonth) {
      var parts = reportCustomMonth.split('-');
      var d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1);
      return d.toLocaleString('default', { month: 'long', year: 'numeric' });
    }
    return '';
  }

  function setupReportActions() {
    var dlBtn = document.getElementById('download-report-btn');
    var emailBtn = document.getElementById('email-report-btn');
    if (dlBtn) dlBtn.addEventListener('click', generateHTMLReport);
    if (emailBtn) emailBtn.addEventListener('click', openEmailModal);

    var tabs = document.querySelectorAll('.period-tab');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) { t.classList.remove('active'); });
        tab.classList.add('active');
        reportPeriod = tab.getAttribute('data-period');
        var customRange = document.getElementById('report-custom-range');
        customRange.hidden = reportPeriod !== 'custom';
        if (reportPeriod !== 'custom') renderReports();
      });
    });

    var applyBtn = document.getElementById('report-apply-range');
    if (applyBtn) {
      applyBtn.addEventListener('click', function () {
        reportCustomMonth = document.getElementById('report-month-picker').value;
        if (reportCustomMonth) renderReports();
      });
    }

    document.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'indep-threshold') {
        indepThreshold = parseInt(e.target.value) || 0;
        renderIndependentEventsSummary();
      }
    });
  }

  function buildReportHtml(obs, project, periodLabel, chartJsSrc) {
    var speciesCounts = {};
    var totalIndiv = 0;
    var hourCounts = new Array(24).fill(0);
    var dateSet = {};
    var locationCounts = {};
    var behaviorCounts = {};

    obs.forEach(function (o) {
      if (o.species) speciesCounts[o.species] = (speciesCounts[o.species] || 0) + o.count;
      totalIndiv += o.count;
      if (o.date) dateSet[o.date] = true;
      if (o.time) {
        var h = parseInt(o.time.split(':')[0]);
        if (!isNaN(h) && h >= 0 && h < 24) hourCounts[h]++;
      }
      if (o.locationName) locationCounts[o.locationName] = (locationCounts[o.locationName] || 0) + 1;
      if (o.behavior) behaviorCounts[o.behavior] = (behaviorCounts[o.behavior] || 0) + 1;
    });

    var speciesEntries = Object.entries(speciesCounts).sort(function (a, b) { return b[1] - a[1]; });
    var uniqueSpecies = speciesEntries.length;
    var surveyDays = Object.keys(dateSet).length;
    var dates = Object.keys(dateSet).sort();
    var dateRange = dates.length ? dates[0] + ' to ' + dates[dates.length - 1] : 'N/A';

    var dateCounts = {};
    obs.forEach(function (o) { if (o.date) dateCounts[o.date] = (dateCounts[o.date] || 0) + 1; });
    var timelineDates = Object.keys(dateCounts).sort();
    var timelineCounts = timelineDates.map(function (d) { return dateCounts[d]; });

    var featuredObs = obs.filter(function (o) { return o.featured && o.mediaLink; }).slice().reverse();
    var featuredHtml = '';
    if (featuredObs.length) {
      featuredHtml = '<h2 style="color:#D97706;border-color:#F59E0B">' +
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="#F59E0B" style="vertical-align:middle;margin-right:6px"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' +
        'Featured Media</h2><div class="featured">';
      featuredObs.forEach(function (o) {
        var thumb = getThumbnailUrl(o.mediaLink);
        featuredHtml += '<div class="feat-card">' +
          (thumb ? '<a href="' + escapeHtml(o.mediaLink) + '" target="_blank"><img src="' + escapeHtml(thumb) + '" alt="' + escapeHtml(o.species) + '" onerror="this.style.display=\'none\'"></a>' : '') +
          '<div class="feat-info"><strong>' + escapeHtml(o.species) + '</strong>' +
          '<span>' + escapeHtml(o.date) + ' &middot; ' + o.count + ' ind.' +
          (o.locationName ? ' &middot; ' + escapeHtml(o.locationName) : '') +
          (o.behavior ? ' &middot; ' + escapeHtml(o.behavior) : '') + '</span>' +
          (o.notes ? '<span style="font-style:italic">' + escapeHtml(o.notes) + '</span>' : '') +
          '</div></div>';
      });
      featuredHtml += '</div>';
    }

    var locationEntries = Object.entries(locationCounts).sort(function (a, b) { return b[1] - a[1]; });
    var locTableHtml = '';
    if (locationEntries.length > 1) {
      locTableHtml = '<h2>Observations by Location</h2><div style="overflow-x:auto"><table><thead><tr><th>Location</th><th>Observations</th><th>% of Total</th></tr></thead><tbody>';
      locationEntries.forEach(function (e) {
        locTableHtml += '<tr><td>' + escapeHtml(e[0]) + '</td><td>' + e[1] + '</td><td>' + (e[1] / obs.length * 100).toFixed(1) + '%</td></tr>';
      });
      locTableHtml += '</tbody></table></div>';
    }

    var speciesTableHtml = '<h2>Species Summary</h2><div style="overflow-x:auto"><table><thead><tr><th>Species</th><th>Individuals</th><th>Observations</th><th>% of Total</th></tr></thead><tbody>';
    var speciesObsCounts = {};
    obs.forEach(function (o) { if (o.species) speciesObsCounts[o.species] = (speciesObsCounts[o.species] || 0) + 1; });
    speciesEntries.forEach(function (e) {
      speciesTableHtml += '<tr><td>' + escapeHtml(e[0]) + '</td><td>' + e[1] + '</td><td>' + (speciesObsCounts[e[0]] || 0) + '</td><td>' + (e[1] / totalIndiv * 100).toFixed(1) + '%</td></tr>';
    });
    speciesTableHtml += '</tbody></table></div>';

    var tableRows = obs.slice().reverse().slice(0, 200).map(function (o) {
      return '<tr><td>' + escapeHtml(o.date) + '</td><td>' + escapeHtml(o.time) +
        '</td><td>' + escapeHtml(o.species) + '</td><td>' + o.count +
        '</td><td>' + escapeHtml(o.behavior) + '</td><td>' + escapeHtml(o.locationName) +
        '</td><td>' + escapeHtml(o.notes) + '</td></tr>';
    }).join('');

    var speciesLabels = JSON.stringify(speciesEntries.slice(0, 12).map(function (e) { return e[0]; }));
    var speciesData = JSON.stringify(speciesEntries.slice(0, 12).map(function (e) { return e[1]; }));
    var hourLabels = JSON.stringify(hourCounts.map(function (_, i) { return String(i).padStart(2, '0') + ':00'; }));
    var hourData = JSON.stringify(hourCounts);
    var tlLabels = JSON.stringify(timelineDates);
    var tlData = JSON.stringify(timelineCounts);
    var behaviorLabels = JSON.stringify(Object.keys(behaviorCounts));
    var behaviorData = JSON.stringify(Object.values(behaviorCounts));

    var spActData = {};
    obs.forEach(function (o) {
      if (!o.species || !o.time) return;
      var h = parseInt(o.time.split(':')[0]);
      if (isNaN(h) || h < 0 || h >= 24) return;
      if (!spActData[o.species]) spActData[o.species] = new Array(24).fill(0);
      spActData[o.species][h] += o.count;
    });
    var spActNames = Object.keys(spActData).sort(function (a, b) {
      return spActData[b].reduce(function (s, v) { return s + v; }, 0) -
             spActData[a].reduce(function (s, v) { return s + v; }, 0);
    }).slice(0, 8);

    var chartColors = ['#00E5A0','#4FC3F7','#FFB347','#FF6B9D','#B39DDB','#FF8A65','#F9E04B','#80DEEA'];

    // ── Statistical analytics pre-computation (runs in app, results embedded as data) ─────────

    // 1. Independent events (30-min threshold)
    var indepObs30 = getIndependentEvents(obs, 30);
    var iRaw = obs.length, iCount = indepObs30.length;
    var spRawCnt = {}, spIndepCnt = {};
    obs.forEach(function (o) { if (o.species) spRawCnt[o.species] = (spRawCnt[o.species] || 0) + 1; });
    indepObs30.forEach(function (o) { if (o.species) spIndepCnt[o.species] = (spIndepCnt[o.species] || 0) + 1; });
    var spForIndep = Object.keys(spRawCnt).sort(function (a, b) { return spRawCnt[b] - spRawCnt[a]; }).slice(0, 10);
    var indepTableRows = '';
    spForIndep.forEach(function (sp) {
      var r = spRawCnt[sp], ie = spIndepCnt[sp] || 0, pct = r ? Math.round(ie / r * 100) : 0;
      indepTableRows += '<tr><td>' + escapeHtml(sp) + '</td><td>' + r + '</td><td>' + ie + '</td>' +
        '<td><div style="display:flex;align-items:center;gap:5px">' +
        '<div style="width:' + pct + '%;height:7px;background:#1B7A5A;border-radius:4px;min-width:2px;max-width:100px;flex-shrink:0"></div>' +
        '<span>' + pct + '%</span></div></td></tr>';
    });

    // 2. KDE per species (uses all obs for time fracs, consistent with in-app rendering)
    var spFracs = {};
    obs.forEach(function (o) {
      var t = parseObsTimeFrac(o); if (t === null || !o.species) return;
      if (!spFracs[o.species]) spFracs[o.species] = [];
      spFracs[o.species].push(t);
    });
    var kdeSpp = Object.keys(spFracs)
      .filter(function (sp) { return spFracs[sp].length >= 5; })
      .sort(function (a, b) { return spFracs[b].length - spFracs[a].length; })
      .slice(0, 6);
    var DIEL_PAL = {
      'diel-nocturnal': ['#6B46C1', '#EDE9FE'],
      'diel-diurnal': ['#92400E', '#FEF3C7'],
      'diel-crepuscular': ['#9A3412', '#FEE2E2'],
      'diel-cathemeral': ['#166534', '#DCFCE7']
    };
    var kdeSeriesForReport = kdeSpp.map(function (sp, i) {
      var fracs = spFracs[sp];
      return {
        label: sp + ' (n=' + fracs.length + ')',
        data: computeKDE24(fracs, chooseKappa(fracs.length)),
        borderColor: chartColors[i % chartColors.length],
        backgroundColor: 'transparent',
        borderWidth: 2.5, fill: false, tension: 0.5, pointRadius: 0, pointHoverRadius: 5
      };
    });
    var dielBadgesHtml = '';
    if (kdeSpp.length) {
      dielBadgesHtml = '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">';
      kdeSpp.forEach(function (sp) {
        var d = getDielClass(spFracs[sp]), n = spFracs[sp].length;
        var pal = DIEL_PAL[d.css] || ['#555', '#f0f0f0'];
        dielBadgesHtml += '<span style="display:inline-flex;align-items:center;gap:5px;padding:4px 11px;border-radius:20px;font-size:12px;background:' + pal[1] + ';color:' + pal[0] + '">' +
          '<b>' + escapeHtml(sp) + '</b>&ensp;' + escapeHtml(d.label) +
          (n >= 10 ? '&ensp;<small>' + d.pct + '%</small>' : '&ensp;<small>(n=' + n + ')</small>') + '</span>';
      });
      dielBadgesHtml += '</div>';
    }

    // 3. Accumulation & Chao2 richness estimator
    var aByDate = {};
    obs.forEach(function (o) {
      if (!o.date || !o.species) return;
      if (!aByDate[o.date]) aByDate[o.date] = {};
      aByDate[o.date][o.species] = true;
    });
    var aDates = Object.keys(aByDate).sort();
    var aSeen = {}, aLabels = [], aPts = [];
    aDates.forEach(function (d) {
      Object.keys(aByDate[d]).forEach(function (sp) { aSeen[sp] = true; });
      aLabels.push(d); aPts.push(Object.keys(aSeen).length);
    });
    var aS = aPts.length ? aPts[aPts.length - 1] : 0, aT = aDates.length;
    var spDayC = {};
    aDates.forEach(function (d) { Object.keys(aByDate[d]).forEach(function (sp) { spDayC[sp] = (spDayC[sp] || 0) + 1; }); });
    var aQ1 = 0, aQ2 = 0;
    Object.keys(spDayC).forEach(function (sp) { if (spDayC[sp] === 1) aQ1++; else if (spDayC[sp] === 2) aQ2++; });
    var aChao2 = aQ2 > 0 ? Math.round(aS + ((aT - 1) / aT) * (aQ1 * aQ1) / (2 * aQ2)) :
      (aQ1 > 0 ? Math.round(aS + ((aT - 1) / aT) * aQ1 * (aQ1 - 1) / 2) : aS);
    var aCov = (aQ1 > 0 && (aQ1 + 2 * aQ2) > 0) ?
      (1 - (aQ1 / aT) * ((aT - 1) * aQ1 / ((aT - 1) * aQ1 + 2 * aQ2))).toFixed(3) : '1.000';
    var accumStatsStr = aS + ' species &middot; Chao2 ~' + aChao2 + ' &middot; Coverage Ĉ: ' + aCov +
      (aQ1 > 0 ? ' &middot; <small style="color:#aaa">Q1=' + aQ1 + ', Q2=' + aQ2 + '</small>' : '');

    // 4. Temporal overlap matrix (Δ̂4 — Ridout & Linkie 2009)
    var ovSpp = Object.keys(spFracs)
      .filter(function (sp) { return spFracs[sp].length >= 10; })
      .sort(function (a, b) { return spFracs[b].length - spFracs[a].length; })
      .slice(0, 8);
    var ovHtml = '';
    if (ovSpp.length < 2) {
      var ovMaxN = 0;
      Object.keys(spFracs).forEach(function (sp) { if (spFracs[sp].length > ovMaxN) ovMaxN = spFracs[sp].length; });
      ovHtml = '<p style="font-size:13px;color:#888;padding:8px 0">Need ≥2 species with ≥10 observations each.' +
        (Object.keys(spFracs).length > 0 ? ' Currently max n=' + ovMaxN + '. More data needed to enable this analysis.' : '') + '</p>';
    } else {
      var ovM = [], oi, oj;
      for (oi = 0; oi < ovSpp.length; oi++) {
        ovM[oi] = [];
        for (oj = 0; oj < ovSpp.length; oj++) {
          if (oi === oj) ovM[oi][oj] = 1.0;
          else if (oj < oi) ovM[oi][oj] = ovM[oj][oi];
          else ovM[oi][oj] = computeDelta4(spFracs[ovSpp[oi]], spFracs[ovSpp[oj]]);
        }
      }
      var ovCS = function (v, d) {
        if (d) return 'background:#f0f9f5;color:#999';
        if (v === null) return 'color:#ccc';
        if (v >= 0.75) return 'background:rgba(0,180,100,0.28);color:#065F46';
        if (v >= 0.50) return 'background:rgba(80,180,80,0.18);color:#15803D';
        if (v >= 0.25) return 'background:rgba(200,160,40,0.14);color:#92400E';
        return 'color:#aaa';
      };
      ovHtml = '<div style="overflow-x:auto"><table style="width:auto;min-width:100%;border-collapse:collapse;font-size:12px"><thead><tr><th style="background:#f0f9f5;padding:5px 8px"></th>';
      ovSpp.forEach(function (sp) {
        ovHtml += '<th style="background:#f0f9f5;padding:5px 8px;color:#1B7A5A;font-size:11px;white-space:nowrap" title="' + escapeHtml(sp) + '">' +
          escapeHtml(sp.length > 14 ? sp.slice(0, 12) + '…' : sp) + '</th>';
      });
      ovHtml += '</tr></thead><tbody>';
      for (oi = 0; oi < ovSpp.length; oi++) {
        ovHtml += '<tr><th style="background:#f0f9f5;padding:5px 8px;text-align:left;color:#1B7A5A;font-size:11px;white-space:nowrap">' +
          escapeHtml(ovSpp[oi].length > 14 ? ovSpp[oi].slice(0, 12) + '…' : ovSpp[oi]) +
          ' <span style="font-weight:400;color:#999">(n=' + spFracs[ovSpp[oi]].length + ')</span></th>';
        for (oj = 0; oj < ovSpp.length; oj++) {
          var v = ovM[oi][oj];
          ovHtml += '<td style="padding:5px 8px;text-align:center;' + ovCS(v, oi === oj) + '">' +
            (v !== null ? v.toFixed(2) : '&mdash;') + '</td>';
        }
        ovHtml += '</tr>';
      }
      ovHtml += '</tbody></table></div>' +
        '<div style="display:flex;gap:8px;font-size:11px;margin-top:8px;flex-wrap:wrap">' +
        '<span style="padding:2px 8px;border-radius:4px;background:rgba(0,180,100,0.28);color:#065F46">≥0.75 High</span>' +
        '<span style="padding:2px 8px;border-radius:4px;background:rgba(80,180,80,0.18);color:#15803D">0.50–0.75 Moderate</span>' +
        '<span style="padding:2px 8px;border-radius:4px;background:rgba(200,160,40,0.14);color:#92400E">0.25–0.50 Low</span>' +
        '<span style="color:#aaa">&lt;0.25 Minimal</span></div>';
    }

    // 5. Analytics HTML section (pre-computed server-side, no extra client JS needed except charts)
    var analyticsHtml =
      '<h2>Statistical Analytics</h2>' +
      '<p style="font-size:12px;color:#888;margin:-10px 0 20px">Independent events filter (30 min) · von Mises KDE · Chao2 richness estimator · Δ̂4 pairwise temporal overlap (Ridout &amp; Linkie 2009)</p>' +
      '<div class="chart-wrap" style="margin-bottom:20px">' +
      '<h3>Independent Events <span style="font-weight:400;color:#888;font-size:12px">(30-min filter)</span></h3>' +
      '<div style="display:flex;gap:24px;flex-wrap:wrap;padding:14px;background:#f0f9f5;border-radius:8px;margin-bottom:14px;align-items:center">' +
      '<div style="text-align:center"><div style="font-size:28px;font-weight:700;color:#1B7A5A">' + iRaw + '</div><div style="font-size:13px;color:#555">Raw observations</div></div>' +
      '<div style="font-size:22px;color:#ccc">→</div>' +
      '<div style="text-align:center"><div style="font-size:28px;font-weight:700;color:#1B7A5A">' + iCount + '</div><div style="font-size:13px;color:#555">Independent events</div></div>' +
      (iRaw > iCount ? '<div style="font-size:12px;color:#888">' + Math.round((1 - iCount / iRaw) * 100) + '% redundant detections removed</div>' : '') +
      '</div>' +
      (spForIndep.length > 1 ? '<div style="overflow-x:auto"><table><thead><tr><th>Species</th><th>All obs</th><th>Independent</th><th>Retained</th></tr></thead><tbody>' + indepTableRows + '</tbody></table></div>' : '') +
      '</div>' +
      '<div class="charts">' +
      (kdeSeriesForReport.length ?
        '<div class="chart-wrap chart-full"><h3>Diel Activity Patterns (von Mises KDE)</h3>' + dielBadgesHtml +
        '<div style="height:220px;position:relative"><canvas id="c-kde"></canvas></div></div>' : '') +
      (aDates.length >= 2 ?
        '<div class="chart-wrap"><h3>Species Accumulation</h3>' +
        '<p style="font-size:12px;color:#555;margin-bottom:8px">' + accumStatsStr + '</p>' +
        '<div style="height:200px;position:relative"><canvas id="c-accum"></canvas></div></div>' : '') +
      '<div class="chart-wrap' + (aDates.length >= 2 ? '' : ' chart-full') + '">' +
      '<h3>Temporal Overlap (Δ̂4)</h3>' + ovHtml + '</div>' +
      '</div>';

    // 6. Analytics chart JS (runs client-side inside the report's else-Chart block)
    var analyticsChartJs = '';
    if (kdeSeriesForReport.length) {
      analyticsChartJs +=
        '(function(){var kc=document.getElementById("c-kde");if(!kc)return;' +
        'var np={id:"ns",beforeDraw:function(c){var x=c.scales.x,y=c.scales.y;if(!x||!y)return;' +
        'var ctx=c.ctx;ctx.save();ctx.fillStyle="rgba(0,0,0,0.1)";' +
        'var x0=x.getPixelForValue(0),x6=x.getPixelForValue(6),x19=x.getPixelForValue(19);' +
        'ctx.fillRect(x0,y.top,x6-x0,y.height);ctx.fillRect(x19,y.top,x.right-x19,y.height);ctx.restore();}};' +
        'new Chart(kc,{type:"line",data:{labels:' + hourLabels + ',datasets:' + JSON.stringify(kdeSeriesForReport) + '},' +
        'options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},' +
        'plugins:{legend:{display:true,position:"top",labels:{boxWidth:12,padding:8,font:{size:11}}},' +
        'tooltip:{displayColors:false,callbacks:{label:function(ctx){return ctx.dataset.label+": "+ctx.parsed.y.toFixed(4);}}}},' +
        'scales:{x:{grid:{display:false},ticks:{maxRotation:0,callback:function(v,i){return i%2===0?this.getLabelForValue(i):""}},border:{display:false}},' +
        'y:{grid:{color:"rgba(0,0,0,0.05)"},beginAtZero:true,border:{display:false},' +
        'ticks:{callback:function(v){return v.toFixed(3)}},title:{display:true,text:"Detection density (KDE)"}}}},' +
        'plugins:[np]});})();';
    }
    if (aDates.length >= 2) {
      analyticsChartJs +=
        '(function(){var ac=document.getElementById("c-accum");if(!ac)return;' +
        'new Chart(ac,{type:"line",data:{labels:' + JSON.stringify(aLabels) + ',datasets:[{' +
        'data:' + JSON.stringify(aPts) + ',borderColor:"#1B7A5A",backgroundColor:"rgba(27,122,90,0.1)",' +
        'borderWidth:2.5,fill:true,stepped:"before",pointRadius:' + (aPts.length > 30 ? 0 : 4) + ',pointHoverRadius:6}]},' +
        'options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},' +
        'plugins:{legend:{display:false},tooltip:{displayColors:false,callbacks:{label:function(ctx){return ctx.parsed.y+" species detected";}}}},' +
        'scales:{x:{grid:{display:false},ticks:{maxRotation:0,maxTicksLimit:8},border:{display:false}},' +
        'y:{grid:{color:"rgba(0,0,0,0.05)"},beginAtZero:true,border:{display:false},ticks:{stepSize:1},' +
        'title:{display:true,text:"Cumulative species"}}}}});})();';
    }

    // Inline Chart.js when we have it; otherwise load from CDNs in turn (needs internet when opened)
    var chartScriptTag = chartJsSrc
      ? '<script>' + chartJsSrc.replace(/<\/script/gi, '<\\/script') + '<\/script>'
      : CHART_JS_URLS.map(function (u, i) {
          var tag = '<script src="' + u + '"><\\/script>';
          return i === 0
            ? '<script src="' + u + '"><\/script>'
            : '<script>window.Chart||document.write(\'' + tag + '\')<\/script>';
        }).join('');

    return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>SnapWild Report — ' + escapeHtml(project) + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">' +
      chartScriptTag +
      '<style>' +
      '*{margin:0;padding:0;box-sizing:border-box}' +
      'body{font-family:"Inter",-apple-system,system-ui,sans-serif;color:#1a1a2e;background:#fff;padding:0;line-height:1.5}' +
      '.header{background:linear-gradient(135deg,#1B7A5A 0%,#145D44 100%);color:#fff;padding:32px 40px;margin-bottom:32px}' +
      '.header h1{font-size:28px;margin-bottom:4px;font-weight:700;letter-spacing:-0.5px}' +
      '.header .meta{color:rgba(255,255,255,0.85);font-size:14px;margin:0}' +
      '.header .period-badge{display:inline-block;background:rgba(255,255,255,0.2);padding:4px 14px;border-radius:20px;font-size:13px;font-weight:500;margin-top:8px}' +
      '.content{max-width:960px;margin:0 auto;padding:0 24px 40px}' +
      'h2{font-size:18px;margin:32px 0 14px;border-bottom:2px solid #1B7A5A;padding-bottom:6px;color:#1B7A5A}' +
      '.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:28px}' +
      '.kpi{background:#f0f9f5;border-radius:12px;padding:20px;text-align:center;border:1px solid #d4ede3}' +
      '.kpi-val{font-size:32px;font-weight:700;color:#1B7A5A}.kpi-lbl{font-size:13px;color:#555;margin-top:4px;font-weight:500}' +
      '.charts{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px}' +
      '.chart-wrap{background:#fafafa;border-radius:12px;padding:20px;border:1px solid #e5e7eb}' +
      '.chart-wrap h3{font-size:14px;color:#555;margin-bottom:12px;font-weight:600}' +
      '.chart-wrap canvas{max-height:280px}' +
      '.chart-full{grid-column:1/-1}' +
      '.featured{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;margin-bottom:28px}' +
      '.feat-card{border-radius:12px;overflow:hidden;border:2px solid #FDE68A;background:#FFFBEB}' +
      '.feat-card img{width:100%;height:180px;object-fit:cover;display:block}' +
      '.feat-info{padding:12px 14px;font-size:13px;line-height:1.6}' +
      '.feat-info strong{font-size:15px;display:block;color:#1a1a2e}' +
      '.feat-info span{display:block;color:#666}' +
      'table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:28px}' +
      'th,td{padding:8px 12px;text-align:left;border-bottom:1px solid #e5e7eb}' +
      'th{background:#f0f9f5;font-weight:600;color:#1B7A5A;position:sticky;top:0}' +
      'tr:nth-child(even){background:#fafafa}tr:hover{background:#f0f9f5}' +
      '.footer{margin-top:40px;padding:20px;border-top:2px solid #e5e7eb;font-size:12px;color:#888;text-align:center}' +
      '.pdf-btn{position:fixed;bottom:24px;right:24px;background:#1B7A5A;color:#fff;border:none;padding:12px 22px;border-radius:10px;cursor:pointer;font-size:14px;font-weight:600;z-index:1000;box-shadow:0 4px 12px rgba(27,122,90,0.4);transition:background 0.2s,transform 0.1s}.pdf-btn:hover{background:#145D44;transform:translateY(-1px)}.pdf-btn:active{transform:translateY(0)}' +
      '.p-img{display:none;max-width:100%;height:auto}' +
      '@media print{.header{margin-bottom:16px;padding:20px}body{font-size:12px}.charts{grid-template-columns:1fr}.chart-wrap,.feat-card{break-inside:avoid}.pdf-btn{display:none}canvas{display:none!important}.p-img{display:block!important;max-width:100%;height:auto}}' +
      '@media (max-width:640px){.kpis{grid-template-columns:1fr 1fr}.charts{grid-template-columns:1fr}.featured{grid-template-columns:1fr}}' +
      '</style></head><body>' +
      '<button class="pdf-btn" onclick="window.print()">Save as PDF</button>' +
      '<div class="header">' +
      '<h1>SnapWild — ' + escapeHtml(project) + '</h1>' +
      '<p class="meta">Wildlife Camera Trap Survey Report</p>' +
      '<span class="period-badge">' + escapeHtml(periodLabel) + ' &nbsp;|&nbsp; ' + escapeHtml(dateRange) + '</span>' +
      '<p class="meta" style="margin-top:8px">Generated: ' + new Date().toLocaleDateString('en-US', {year:'numeric',month:'long',day:'numeric'}) + '</p>' +
      '</div>' +
      '<div class="content">' +
      '<div class="kpis">' +
      '<div class="kpi"><div class="kpi-val">' + obs.length + '</div><div class="kpi-lbl">Observations</div></div>' +
      '<div class="kpi"><div class="kpi-val">' + uniqueSpecies + '</div><div class="kpi-lbl">Species</div></div>' +
      '<div class="kpi"><div class="kpi-val">' + totalIndiv + '</div><div class="kpi-lbl">Individuals</div></div>' +
      '<div class="kpi"><div class="kpi-val">' + surveyDays + '</div><div class="kpi-lbl">Survey Days</div></div>' +
      '</div>' +
      featuredHtml +
      '<div class="charts">' +
      '<div class="chart-wrap"><h3>Species Distribution</h3><canvas id="c-species"></canvas></div>' +
      '<div class="chart-wrap"><h3>Behavior Breakdown</h3><canvas id="c-behavior"></canvas></div>' +
      '<div class="chart-wrap"><h3>Activity Pattern (Hour of Day)</h3><canvas id="c-activity"></canvas></div>' +
      '<div class="chart-wrap chart-full"><h3>Observation Timeline</h3><canvas id="c-timeline"></canvas></div>' +
      (spActNames.length ? '<div class="chart-wrap chart-full"><h3>Species Activity Timeframe</h3><canvas id="c-sp-activity"></canvas></div>' : '') +
      '</div>' +
      analyticsHtml +
      speciesTableHtml +
      locTableHtml +
      '<h2>Observation Log</h2><div style="overflow-x:auto"><table><thead><tr><th>Date</th><th>Time</th><th>Species</th><th>Count</th><th>Behavior</th><th>Location</th><th>Notes</th></tr></thead><tbody>' + tableRows + '</tbody></table></div>' +
      '<div class="footer">Generated by SnapWild &middot; Camera Trap Data Management &middot; The Liana Trust</div>' +
      '</div>' +
      '<script>' +
      'if(typeof Chart==="undefined"){document.querySelectorAll(".chart-wrap canvas").forEach(function(c){var p=document.createElement("p");p.style.cssText="padding:40px 12px;text-align:center;color:#888;font-size:13px";p.textContent="Chart unavailable: the charting library could not be loaded. Connect to the internet and reopen this file.";c.replaceWith(p);});}else{' +
      'Chart.defaults.animation.duration=800;Chart.defaults.animation.easing="easeOutQuart";' +
      'var cc=' + JSON.stringify(chartColors) + ';' +
      'new Chart(document.getElementById("c-species"),{type:"bar",data:{labels:' + speciesLabels + ',datasets:[{data:' + speciesData + ',backgroundColor:cc.slice(0,' + speciesEntries.slice(0, 12).length + '),borderRadius:4,borderSkipped:false}]},options:{indexAxis:"y",responsive:true,plugins:{legend:{display:false},tooltip:{displayColors:false,callbacks:{label:function(ctx){return ctx.parsed.x+" individuals";}}}},scales:{x:{grid:{display:false},border:{display:false}},y:{grid:{display:false},border:{display:false}}}}});' +
      'new Chart(document.getElementById("c-behavior"),{type:"doughnut",data:{labels:' + behaviorLabels + ',datasets:[{data:' + behaviorData + ',backgroundColor:cc,borderWidth:2,borderColor:"#fff"}]},options:{responsive:true,plugins:{legend:{position:"right",labels:{boxWidth:12,padding:8,font:{size:11}}}}}});' +
      'new Chart(document.getElementById("c-activity"),{type:"bar",data:{labels:' + hourLabels + ',datasets:[{data:' + hourData + ',backgroundColor:"rgba(27,122,90,0.5)",borderRadius:{topLeft:3,topRight:3},borderSkipped:"bottom"}]},options:{responsive:true,plugins:{legend:{display:false},tooltip:{displayColors:false,callbacks:{label:function(ctx){return ctx.parsed.y+" obs";},title:function(i){return "Hour: "+i[0].label;}}}},scales:{x:{grid:{display:false},ticks:{maxRotation:0,callback:function(v,i){return i%3===0?this.getLabelForValue(i):""}},border:{display:false}},y:{grid:{drawBorder:false},beginAtZero:true,border:{display:false}}}}});' +
      'new Chart(document.getElementById("c-timeline"),{type:"line",data:{labels:' + tlLabels + ',datasets:[{data:' + tlData + ',borderColor:"#1B7A5A",backgroundColor:"rgba(27,122,90,0.1)",borderWidth:2,fill:true,tension:0.3,pointRadius:' + (timelineDates.length > 30 ? 0 : 4) + ',pointHoverRadius:7,pointHoverBorderWidth:2}]},options:{responsive:true,interaction:{mode:"nearest",intersect:true},plugins:{legend:{display:false},tooltip:{displayColors:false,callbacks:{title:function(items){return items[0].label},label:function(ctx){return ctx.parsed.y+" observations";}}}},scales:{x:{grid:{display:false},ticks:{maxRotation:0,maxTicksLimit:10},border:{display:false}},y:{grid:{drawBorder:false},beginAtZero:true,border:{display:false}}}}});' +
      (spActNames.length ? 'new Chart(document.getElementById("c-sp-activity"),{type:"line",data:{labels:' + hourLabels + ',datasets:' + JSON.stringify(spActNames.map(function (sp, i) { return { label: sp, data: spActData[sp], borderColor: chartColors[i % chartColors.length], backgroundColor: 'transparent', borderWidth: 2.5, fill: false, tension: 0.3, pointRadius: 3, pointHoverRadius: 7, pointHoverBorderWidth: 2 }; })) + '},options:{responsive:true,interaction:{mode:"nearest",intersect:true},plugins:{legend:{display:true,position:"top",labels:{boxWidth:12,padding:8,font:{size:11}}},tooltip:{displayColors:false,callbacks:{title:function(items){return items[0].dataset.label},label:function(ctx){return ctx.parsed.y+" detections at "+ctx.label;}}}},scales:{x:{grid:{display:false},ticks:{maxRotation:0,callback:function(v,i){return i%3===0?this.getLabelForValue(i):""}},border:{display:false}},y:{grid:{drawBorder:false},beginAtZero:true,border:{display:false},title:{display:true,text:"Detections"}}}}});' : '') +
      analyticsChartJs +
      '}' +
      'window.addEventListener("load",function(){setTimeout(function(){document.querySelectorAll(".chart-wrap canvas").forEach(function(c){try{var i=new Image();i.className="p-img";i.src=c.toDataURL();c.parentNode.insertBefore(i,c.nextSibling);}catch(e){}});},1500);});' +
      '<\/script></body></html>';
  }

  function validateReport(html) {
    if (html.length < 50000) return 'Report unexpectedly small — data may be missing';
    if (html.indexOf('resource not found') !== -1) return 'Chart library not properly inlined';
    if (html.indexOf('new Chart(') === -1) return 'Chart initialization code missing';
    return null;
  }

  function generateHTMLReport() {
    var obs = getFilteredObservations();
    if (!obs.length) {
      toast('No data for the selected period', 'error');
      return;
    }
    var periodLabel = getReportPeriodLabel();
    var suffix = reportPeriod === 'all' ? '' : '_' + periodLabel.replace(/\s+/g, '_');
    var filename = 'SnapWild_Report_' + state.currentProject.replace(/[^a-zA-Z0-9]/g, '_') + suffix + '.html';

    var dlBtn = document.getElementById('download-report-btn');
    var dlLabel = dlBtn ? dlBtn.innerHTML : '';
    if (dlBtn) { dlBtn.disabled = true; dlBtn.textContent = 'Preparing report…'; }

    getChartJsSource().then(function (chartJsSrc) {
      if (dlBtn) { dlBtn.disabled = false; dlBtn.innerHTML = dlLabel; }
      if (!chartJsSrc) toast('Chart library unavailable offline — charts in this report will need internet to display', 'error');
      var html = buildReportHtml(obs, state.currentProject, periodLabel, chartJsSrc);
      var reportWarn = validateReport(html);
      if (reportWarn) toast('⚠️ Report issue: ' + reportWarn, 'error');
      var blob = new Blob([html], { type: 'text/html' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast('Report downloaded!', 'success');
    });
  }

  // ===== Email Modal =====
  function openEmailModal() {
    if (!state.observations.length) {
      toast('No data to send', 'error');
      return;
    }
    var modal = document.getElementById('email-modal');
    modal.hidden = false;
    fetchEmailList();
    loadScheduleConfig();

    document.getElementById('close-email-modal').onclick = function () { modal.hidden = true; };
    document.getElementById('cancel-email-btn').onclick = function () { modal.hidden = true; };
    document.getElementById('add-email-btn').onclick = addEmailToList;
    document.getElementById('new-email-input').onkeydown = function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addEmailToList(); }
    };
    document.getElementById('send-report-btn').onclick = sendReport;
    document.getElementById('save-schedule-btn').onclick = saveScheduleConfig;

    // Populate day dropdowns correctly
    populateScheduleDays('monthly', null);
    populateScheduleDays('yearly', parseInt(document.getElementById('sched-yearly-month').value));
    document.getElementById('sched-yearly-month').onchange = function () {
      var currentDay = parseInt(document.getElementById('sched-yearly-day').value) || 1;
      populateScheduleDays('yearly', parseInt(this.value), currentDay);
    };

    // Wire checkbox toggles for schedule fields
    ['weekly', 'monthly', 'yearly'].forEach(function (type) {
      var chk = document.getElementById('sched-' + type + '-check');
      var fields = document.getElementById('sched-' + type + '-fields');
      chk.onchange = function () {
        fields.classList.toggle('active', chk.checked);
      };
    });
  }

  function daysInMonth(month, year) {
    // month: 1-12. Use year 2000 (a leap year) so Feb shows 29 for monthly picker.
    return new Date(year || 2000, month, 0).getDate();
  }

  function populateScheduleDays(type, month, keepDay) {
    var sel = document.getElementById('sched-' + type + '-day');
    if (!sel) return;
    var maxDay = type === 'monthly'
      ? 28  // monthly: cap at 28 so the schedule fires every month without skipping
      : daysInMonth(month || 1, new Date().getFullYear());
    var prev = keepDay || parseInt(sel.value) || 1;
    sel.innerHTML = '';
    for (var d = 1; d <= maxDay; d++) {
      var opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      sel.appendChild(opt);
    }
    sel.value = Math.min(prev, maxDay);
  }

  function loadScheduleConfig() {
    if (!state.scriptUrl || !state.currentProject) return;
    fetch(state.scriptUrl + '?action=getSchedule&project=' + encodeURIComponent(state.currentProject))
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (result.status !== 'success') return;
        var schedules = result.schedules || {};
        ['weekly', 'monthly', 'yearly'].forEach(function (type) {
          var sched = schedules[type];
          var chk = document.getElementById('sched-' + type + '-check');
          var fields = document.getElementById('sched-' + type + '-fields');
          if (sched) {
            chk.checked = true;
            fields.classList.add('active');
            var hh = String(sched.hour || 8).padStart(2, '0');
            var mm = String(sched.minute || 0).padStart(2, '0');
            document.getElementById('sched-' + type + '-time').value = hh + ':' + mm;
            if (type === 'weekly') {
              var wdEl = document.getElementById('sched-weekly-day');
              if (wdEl) wdEl.value = sched.dayOfWeek !== undefined ? sched.dayOfWeek : 1;
            } else {
              var dayEl = document.getElementById('sched-' + type + '-day');
              if (dayEl) dayEl.value = sched.dayOfMonth || 1;
            }
            if (type === 'yearly') {
              var monEl = document.getElementById('sched-yearly-month');
              if (monEl) {
                monEl.value = sched.month || 1;
                populateScheduleDays('yearly', parseInt(monEl.value), sched.dayOfMonth || 1);
              }
            }
          } else {
            chk.checked = false;
            fields.classList.remove('active');
          }
        });
      })
      .catch(function () {});
  }

  function saveScheduleConfig() {
    var btn = document.getElementById('save-schedule-btn');
    btn.querySelector('.btn-text').hidden = true;
    btn.querySelector('.btn-loading').hidden = false;
    btn.disabled = true;

    var tasks = [];
    var emailsCsv = emailList.join(', ');

    ['weekly', 'monthly', 'yearly'].forEach(function (type) {
      var chk = document.getElementById('sched-' + type + '-check');
      var timeVal = document.getElementById('sched-' + type + '-time').value || '08:00';
      var parts = timeVal.split(':');
      var hour = parseInt(parts[0]) || 8;
      var minute = parseInt(parts[1]) || 0;

      if (chk.checked) {
        var payload = {
          action: 'setupSchedule',
          project: state.currentProject,
          type: type,
          hour: hour,
          minute: minute,
          emails: emailsCsv
        };
        if (type === 'weekly') {
          payload.dayOfWeek = parseInt(document.getElementById('sched-weekly-day').value);
        } else {
          payload.dayOfMonth = parseInt((document.getElementById('sched-' + type + '-day') || {}).value) || 1;
        }
        if (type === 'yearly') {
          payload.month = parseInt(document.getElementById('sched-yearly-month').value) || 1;
        }
        tasks.push(fetch(state.scriptUrl, { method: 'POST', body: JSON.stringify(payload) }).then(function (r) { return r.json(); }));
      } else {
        tasks.push(fetch(state.scriptUrl, {
          method: 'POST',
          body: JSON.stringify({ action: 'removeSchedule', project: state.currentProject, type: type })
        }).then(function (r) { return r.json(); }));
      }
    });

    Promise.all(tasks)
      .then(function (results) {
        var errors = results.filter(function (r) { return r.status === 'error'; });
        if (errors.length) {
          toast('Schedule save failed: ' + errors[0].message, 'error');
        } else {
          toast('Schedule saved — reports will be sent automatically', 'success');
        }
      })
      .catch(function (err) { toast('Save failed: ' + err.message, 'error'); })
      .finally(function () {
        btn.querySelector('.btn-text').hidden = false;
        btn.querySelector('.btn-loading').hidden = true;
        btn.disabled = false;
      });
  }

  function fetchEmailList() {
    if (!state.scriptUrl || !state.currentProject) return;
    fetch(state.scriptUrl + '?action=config&project=' + encodeURIComponent(state.currentProject) + '&key=emailList')
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (result.status === 'success' && result.value) {
          emailList = result.value.split(',').map(function (e) { return e.trim(); }).filter(Boolean);
        } else {
          emailList = [];
        }
        renderEmailList();
      })
      .catch(function () { emailList = []; renderEmailList(); });
  }

  function renderEmailList() {
    var container = document.getElementById('email-list');
    if (!emailList.length) {
      container.innerHTML = '<p style="color:var(--text-secondary);font-size:13px">No recipients added yet.</p>';
      return;
    }
    container.innerHTML = emailList.map(function (email, i) {
      return '<span class="badge" style="display:inline-flex;align-items:center;gap:4px;margin:4px;padding:4px 10px;background:var(--primary-light);border-radius:16px;font-size:13px">' +
        escapeHtml(email) +
        '<button type="button" data-index="' + i + '" style="background:none;border:none;cursor:pointer;color:var(--text-secondary);font-size:16px;line-height:1;padding:0 2px">&times;</button>' +
        '</span>';
    }).join('');

    container.querySelectorAll('button[data-index]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        emailList.splice(parseInt(btn.getAttribute('data-index')), 1);
        renderEmailList();
        saveEmailList();
      });
    });
  }

  function addEmailToList() {
    var input = document.getElementById('new-email-input');
    var email = input.value.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast('Enter a valid email address', 'error');
      return;
    }
    if (emailList.indexOf(email) !== -1) {
      toast('Email already in list', 'error');
      return;
    }
    emailList.push(email);
    input.value = '';
    renderEmailList();
    saveEmailList();
  }

  function saveEmailList() {
    if (!state.scriptUrl || !state.currentProject) return;
    var csv = emailList.join(',');
    // Save to _config for manual sends
    fetch(state.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'saveConfig', project: state.currentProject, key: 'emailList', value: csv })
    }).catch(function () {});
    // Sync to AUTO EMAILS sheet so scheduled sends stay up to date
    fetch(state.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'saveAutoEmails', project: state.currentProject, emails: csv })
    }).catch(function () {});
  }

  // ===== Ripple Effect =====
  function setupRippleEffect() {
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('.btn-primary, .btn-secondary, .action-card');
      if (!btn) return;
      var rect = btn.getBoundingClientRect();
      var size = Math.max(rect.width, rect.height);
      var ripple = document.createElement('span');
      ripple.className = 'btn-ripple';
      ripple.style.width = ripple.style.height = size + 'px';
      ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
      ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
      btn.appendChild(ripple);
      setTimeout(function () { ripple.remove(); }, 500);
    });
  }

  // ===== Media Gallery =====
  var galleryFilter = { species: '', date: '', sort: 'newest', search: '' };

  function setupGallery() {
    document.getElementById('gallery-filter-species').addEventListener('change', function (e) {
      galleryFilter.species = e.target.value;
      renderMediaGrid();
    });
    document.getElementById('gallery-filter-date').addEventListener('change', function (e) {
      galleryFilter.date = e.target.value;
      renderMediaGrid();
    });
    document.getElementById('gallery-sort').addEventListener('change', function (e) {
      galleryFilter.sort = e.target.value;
      renderMediaGrid();
    });
    document.getElementById('gallery-search').addEventListener('input', debounce(function (e) {
      galleryFilter.search = e.target.value.trim().toLowerCase();
      renderMediaGrid();
    }, 200));
  }

  function renderGalleryView() {
    if (!state.dataFetched) {
      fetchData().then(function () { renderGalleryView(); });
      return;
    }

    var mediaObs = state.observations.filter(function (o) { return o.mediaLink; });

    if (!mediaObs.length) {
      document.getElementById('gallery-empty').hidden = false;
      document.getElementById('gallery-toolbar').hidden = true;
      document.getElementById('media-grid').innerHTML = '';
      return;
    }

    document.getElementById('gallery-empty').hidden = true;
    document.getElementById('gallery-toolbar').hidden = false;

    var speciesSet = {};
    var dateSet = {};
    mediaObs.forEach(function (o) {
      if (o.species) speciesSet[o.species] = true;
      if (o.date) dateSet[o.date] = true;
    });

    var speciesSelect = document.getElementById('gallery-filter-species');
    var curSpecies = speciesSelect.value;
    speciesSelect.innerHTML = '<option value="">All Species</option>' +
      Object.keys(speciesSet).sort().map(function (s) {
        return '<option value="' + escapeHtml(s) + '">' + escapeHtml(s) + '</option>';
      }).join('');
    speciesSelect.value = curSpecies;

    var dateSelect = document.getElementById('gallery-filter-date');
    var curDate = dateSelect.value;
    dateSelect.innerHTML = '<option value="">All Dates</option>' +
      Object.keys(dateSet).sort().reverse().map(function (d) {
        return '<option value="' + escapeHtml(d) + '">' + escapeHtml(formatDate(d)) + '</option>';
      }).join('');
    dateSelect.value = curDate;

    renderMediaGrid();
  }

  function renderMediaGrid() {
    var mediaObs = state.observations.filter(function (o) {
      if (!o.mediaLink) return false;
      if (galleryFilter.species && o.species !== galleryFilter.species) return false;
      if (galleryFilter.date && o.date !== galleryFilter.date) return false;
      if (galleryFilter.search) {
        var text = (o.species + ' ' + o.notes + ' ' + o.locationName + ' ' + o.behavior).toLowerCase();
        if (text.indexOf(galleryFilter.search) === -1) return false;
      }
      return true;
    });

    if (galleryFilter.sort === 'newest') {
      mediaObs.sort(function (a, b) { return (b.date + b.time).localeCompare(a.date + a.time); });
    } else if (galleryFilter.sort === 'oldest') {
      mediaObs.sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
    } else if (galleryFilter.sort === 'species') {
      mediaObs.sort(function (a, b) { return a.species.localeCompare(b.species); });
    }

    document.getElementById('gallery-count').textContent = mediaObs.length + ' item' + (mediaObs.length !== 1 ? 's' : '');

    var grid = document.getElementById('media-grid');
    if (!mediaObs.length) {
      grid.innerHTML = '<p style="color:var(--text-muted);font-size:14px;padding:24px 0;text-align:center">No items match your filters.</p>';
      return;
    }

    var html = mediaObs.map(function (o, i) {
      var url = o.mediaLink;
      var thumb = getThumbnailUrl(url);
      var isVideo = isVideoUrl(url);
      var imgSrc = thumb || 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90"><rect width="120" height="90" fill="%23e5e5e5"/><text x="60" y="50" text-anchor="middle" fill="%23999" font-size="12">No preview</text></svg>');

      return '<div class="media-tile" data-gallery-index="' + i + '">' +
        '<img class="media-tile-thumb" src="' + escapeHtml(imgSrc) + '" alt="' + escapeHtml(o.species) + '" loading="lazy" onerror="this.src=\'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90"><rect width="120" height="90" fill="%23e5e5e5"/><text x="60" y="50" text-anchor="middle" fill="%23999" font-size="12">No preview</text></svg>') + '\'">' +
        '<div class="media-tile-badge">' + escapeHtml(o.species) + '</div>' +
        (isVideo ? '<div class="media-tile-video-icon"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21"/></svg></div>' : '') +
        '<div class="media-tile-info">' +
          '<div class="media-tile-species">' + o.count + ' individual' + (o.count !== 1 ? 's' : '') + '</div>' +
          '<div class="media-tile-meta">' + escapeHtml(formatDate(o.date)) + ' &middot; ' + escapeHtml(o.time) + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    grid.innerHTML = html;
    staggerAnimate(grid.querySelectorAll('.media-tile'), 0.04);

    grid.onclick = function (e) {
      var tile = e.target.closest('.media-tile');
      if (!tile) return;
      var idx = parseInt(tile.getAttribute('data-gallery-index'));
      openLightbox(mediaObs, idx);
    };
  }

  function openLightbox(items, index) {
    var overlay = document.createElement('div');
    overlay.className = 'lightbox-overlay';

    function render(i) {
      var o = items[i];
      var url = o.mediaLink;
      var isVideo = isVideoUrl(url);
      var mediaHtml;

      if (isVideo) {
        mediaHtml = '<video class="lightbox-content" src="' + escapeHtml(url) + '" controls autoplay></video>';
      } else {
        var imgUrl = getThumbnailUrl(url) || url;
        mediaHtml = '<img class="lightbox-content" src="' + escapeHtml(imgUrl) + '" alt="' + escapeHtml(o.species) + '">';
      }

      overlay.innerHTML =
        '<button class="lightbox-close">&times;</button>' +
        (i > 0 ? '<button class="lightbox-nav lightbox-nav--prev"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg></button>' : '') +
        (i < items.length - 1 ? '<button class="lightbox-nav lightbox-nav--next"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg></button>' : '') +
        mediaHtml +
        '<div class="lightbox-info"><strong>' + escapeHtml(o.species) + '</strong><br><span>' + escapeHtml(formatDate(o.date)) + ' ' + escapeHtml(o.time) + ' &middot; ' + o.count + ' individual' + (o.count !== 1 ? 's' : '') + (o.behavior ? ' &middot; ' + escapeHtml(o.behavior) : '') + '</span></div>';

      overlay.querySelector('.lightbox-close').onclick = function () { overlay.remove(); };
      var prev = overlay.querySelector('.lightbox-nav--prev');
      var next = overlay.querySelector('.lightbox-nav--next');
      if (prev) prev.onclick = function () { render(i - 1); };
      if (next) next.onclick = function () { render(i + 1); };
    }

    render(index);
    document.body.appendChild(overlay);

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) overlay.remove();
    });

    var keyHandler = function (e) {
      if (e.key === 'Escape') { overlay.remove(); document.removeEventListener('keydown', keyHandler); }
      if (e.key === 'ArrowLeft' && index > 0) { index--; render(index); }
      if (e.key === 'ArrowRight' && index < items.length - 1) { index++; render(index); }
    };
    document.addEventListener('keydown', keyHandler);
  }

  // ===== Video Review =====
  var reviewState = {
    files: [],
    currentIndex: 0,
    processed: 0,
    skipped: 0,
    ocrWorker: null
  };

  var mjpegState = {
    frames: [],
    frameUrls: [],
    currentFrame: 0,
    interval: null,
    playing: false,
    totalFrames: 0
  };

  function cleanupMJPEG() {
    if (mjpegState.interval) clearInterval(mjpegState.interval);
    mjpegState.frameUrls.forEach(function (url) { URL.revokeObjectURL(url); });
    mjpegState.frames = [];
    mjpegState.frameUrls = [];
    mjpegState.currentFrame = 0;
    mjpegState.playing = false;
    mjpegState.interval = null;
    mjpegState.totalFrames = 0;
    var ctrl = document.getElementById('mjpeg-controls');
    if (ctrl) ctrl.style.display = 'none';
  }

  function extractMJPEGFrames(file, callback) {
    var sliceSize = Math.min(file.size, 15 * 1024 * 1024);
    var slice = file.slice(0, sliceSize);
    var reader = new FileReader();
    reader.onload = function () {
      var data = new Uint8Array(reader.result);
      var frames = [];
      var MAX_FRAMES = 500;
      var i = 0;
      while (i < data.length - 1 && frames.length < MAX_FRAMES) {
        if (data[i] === 0xFF && data[i + 1] === 0xD8) {
          var start = i;
          i += 2;
          while (i < data.length - 1) {
            if (data[i] === 0xFF && data[i + 1] === 0xD9) {
              var frameData = data.slice(start, i + 2);
              if (frameData.length > 500) frames.push(frameData);
              i += 2;
              break;
            }
            i++;
          }
        } else {
          i++;
        }
      }
      callback(frames);
    };
    reader.onerror = function () { callback([]); };
    reader.readAsArrayBuffer(slice);
  }

  function showMJPEGPreview(frames) {
    var img = document.getElementById('review-image');
    var video = document.getElementById('review-video');
    video.hidden = true;
    img.hidden = false;

    mjpegState.frames = frames;
    mjpegState.totalFrames = frames.length;
    mjpegState.frameUrls = frames.map(function (f) {
      return URL.createObjectURL(new Blob([f], { type: 'image/jpeg' }));
    });
    mjpegState.currentFrame = 0;
    img.src = mjpegState.frameUrls[0];

    var ctrl = document.getElementById('mjpeg-controls');
    if (!ctrl) {
      ctrl = document.createElement('div');
      ctrl.id = 'mjpeg-controls';
      ctrl.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 12px;background:var(--surface-alt,rgba(0,0,0,0.85));border-radius:0 0 10px 10px;color:var(--text,#fff);font-size:13px;margin-top:-4px;';
      ctrl.innerHTML =
        '<button id="mjpeg-play-btn" type="button" style="background:none;border:none;color:inherit;cursor:pointer;font-size:18px;padding:2px 4px" title="Play / Pause">&#9654;</button>' +
        '<input type="range" id="mjpeg-scrubber" min="0" max="' + (frames.length - 1) + '" value="0" style="flex:1;accent-color:var(--primary,#2E7D61)">' +
        '<span id="mjpeg-frame-info" style="min-width:70px;text-align:right;font-variant-numeric:tabular-nums">1 / ' + frames.length + '</span>';
      var wrap = document.querySelector('.review-video-wrap');
      if (wrap) wrap.appendChild(ctrl);
    } else {
      ctrl.style.display = 'flex';
      var scrubber = document.getElementById('mjpeg-scrubber');
      scrubber.max = frames.length - 1;
      scrubber.value = 0;
      document.getElementById('mjpeg-frame-info').textContent = '1 / ' + frames.length;
      document.getElementById('mjpeg-play-btn').innerHTML = '&#9654;';
    }

    document.getElementById('mjpeg-play-btn').onclick = toggleMJPEGPlay;
    document.getElementById('mjpeg-scrubber').oninput = function (e) {
      mjpegState.currentFrame = parseInt(e.target.value);
      img.src = mjpegState.frameUrls[mjpegState.currentFrame];
      document.getElementById('mjpeg-frame-info').textContent = (mjpegState.currentFrame + 1) + ' / ' + mjpegState.totalFrames;
    };

    startMJPEGPlay();
  }

  function toggleMJPEGPlay() {
    if (mjpegState.playing) stopMJPEGPlay(); else startMJPEGPlay();
  }

  function startMJPEGPlay() {
    if (mjpegState.playing || !mjpegState.frameUrls.length) return;
    mjpegState.playing = true;
    document.getElementById('mjpeg-play-btn').innerHTML = '&#9646;&#9646;';
    var img = document.getElementById('review-image');
    mjpegState.interval = setInterval(function () {
      mjpegState.currentFrame = (mjpegState.currentFrame + 1) % mjpegState.totalFrames;
      img.src = mjpegState.frameUrls[mjpegState.currentFrame];
      document.getElementById('mjpeg-frame-info').textContent = (mjpegState.currentFrame + 1) + ' / ' + mjpegState.totalFrames;
      document.getElementById('mjpeg-scrubber').value = mjpegState.currentFrame;
    }, 100);
  }

  function stopMJPEGPlay() {
    mjpegState.playing = false;
    if (mjpegState.interval) clearInterval(mjpegState.interval);
    mjpegState.interval = null;
    var btn = document.getElementById('mjpeg-play-btn');
    if (btn) btn.innerHTML = '&#9654;';
  }

  function handleMediaFiles(fileList) {
    var allFiles = Array.from(fileList);
    console.log('Total files selected:', allFiles.length, allFiles.slice(0, 5).map(function(f) { return f.name + ' (' + f.type + ')'; }));
    reviewState.files = allFiles.filter(function (f) {
      return VIDEO_EXT_RE.test(f.name) || IMAGE_EXT_RE.test(f.name) || /^(image|video)\//i.test(f.type);
    }).sort(function (a, b) {
      return a.name.localeCompare(b.name);
    });
    console.log('Matched media files:', reviewState.files.length);

    if (!reviewState.files.length) {
      toast('No media files found (' + allFiles.length + ' total files scanned)', 'error');
      return;
    }

    reviewState.currentIndex = 0;
    reviewState.processed = 0;
    reviewState.skipped = 0;
    reviewState.serialNumber = state.observations.length || 0;
    document.getElementById('review-pick').hidden = true;
    document.getElementById('review-player').hidden = false;
    document.getElementById('review-summary').hidden = true;
    document.getElementById('review-total').textContent = reviewState.files.length;
    loadReviewVideo(0);
    toast(reviewState.files.length + ' media file(s) found', 'success');
  }

  function setupVideoReview() {
    document.getElementById('review-folder-input').addEventListener('change', function (e) {
      handleMediaFiles(e.target.files);
    });

    var filesInput = document.getElementById('review-files-input');
    if (filesInput) {
      filesInput.addEventListener('change', function (e) {
        handleMediaFiles(e.target.files);
      });
    }

    document.getElementById('review-prev-btn').addEventListener('click', function () {
      if (reviewState.currentIndex > 0) loadReviewVideo(reviewState.currentIndex - 1);
    });

    document.getElementById('review-next-btn').addEventListener('click', function () {
      if (reviewState.currentIndex < reviewState.files.length - 1) loadReviewVideo(reviewState.currentIndex + 1);
    });

    document.getElementById('review-skip-btn').addEventListener('click', function () {
      if (!confirm('Skip this file without saving?')) return;
      reviewState.skipped++;
      advanceReview();
    });

    document.getElementById('review-star-btn').addEventListener('click', function () {
      this.classList.toggle('starred');
    });

    document.getElementById('review-save-btn').addEventListener('click', handleReviewSave);

    document.getElementById('review-ocr-btn').addEventListener('click', function () {
      extractTimestampFromVideo();
    });

    document.getElementById('review-done-btn').addEventListener('click', function () {
      document.getElementById('review-pick').hidden = false;
      document.getElementById('review-player').hidden = true;
      document.getElementById('review-summary').hidden = true;
      state.dataFetched = false;
      showView('reports');
    });
  }

  var VIDEO_EXT_RE = /\.(mp4|avi|mov|mkv|webm|wmv|flv|m4v|3gp|ogv|mts|m2ts|ts|vob|mxf|rm|rmvb|asf|divx|xvid)$/i;
  var IMAGE_EXT_RE = /\.(jpg|jpeg|png|gif|bmp|tiff|tif|webp|heic|heif|raw|cr2|nef|arw|dng|sr2|orf|rw2|pef|x3f|3fr|iiq|fff|rwl|dcr|k25|kdc|mef|mos|mrw|nrw|ptx|raf|rwz|srf|srw)$/i;

  function isVideoUrl(url) {
    if (!url) return false;
    var u = url.toLowerCase();
    return VIDEO_EXT_RE.test(u) || u.indexOf('mimeType=video') > -1 || u.indexOf('video%2F') > -1;
  }

  function isImageFile(file) {
    return IMAGE_EXT_RE.test(file.name)
      || (file.type && /^image\//i.test(file.type));
  }

  function loadReviewVideo(index) {
    reviewState.currentIndex = index;
    var file = reviewState.files[index];
    var video = document.getElementById('review-video');
    var img = document.getElementById('review-image');
    var isImg = isImageFile(file);

    if (video.src && video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
    if (img.src && img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    cleanupMJPEG();
    video.onerror = null;

    var unsupportedEl = document.getElementById('review-unsupported');
    if (!unsupportedEl) {
      unsupportedEl = document.createElement('div');
      unsupportedEl.id = 'review-unsupported';
      unsupportedEl.style.cssText = 'display:none;background:var(--surface-alt,#1a2a24);border-radius:10px;padding:32px 24px;text-align:center;color:var(--text-secondary);';
      unsupportedEl.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="margin-bottom:12px;opacity:0.5"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/></svg>' +
        '<p style="font-size:14px;margin:0 0 4px"><strong id="review-unsupported-name"></strong></p>' +
        '<p id="review-unsupported-msg" style="font-size:13px;margin:0;opacity:0.7"></p>';
      var wrap = document.querySelector('.review-video-wrap');
      if (wrap) wrap.appendChild(unsupportedEl);
    }
    unsupportedEl.style.display = 'none';

    document.getElementById('review-media-type').textContent = isImg ? 'Image' : 'Video';

    if (isImg) {
      video.hidden = true;
      img.hidden = false;
      img.src = URL.createObjectURL(file);
    } else {
      img.hidden = true;
      video.hidden = false;

      var blobUrl = URL.createObjectURL(file);
      video.src = blobUrl;

      video.onerror = function () {
        video.hidden = true;
        URL.revokeObjectURL(blobUrl);
        unsupportedEl.style.display = 'block';
        document.getElementById('review-unsupported-name').textContent = 'Extracting frames from ' + file.name + '...';
        document.getElementById('review-unsupported-msg').textContent = 'Please wait';

        extractMJPEGFrames(file, function (frames) {
          if (frames.length > 2) {
            unsupportedEl.style.display = 'none';
            showMJPEGPreview(frames);
          } else {
            document.getElementById('review-unsupported-name').textContent = file.name;
            document.getElementById('review-unsupported-msg').innerHTML =
              'This format cannot be previewed in the browser.<br>You can still tag and upload it.';
          }
        });
      };

      video.load();
    }

    document.getElementById('review-index').textContent = index + 1;
    document.getElementById('review-filename').textContent = file.name;
    var pct = ((index + 1) / reviewState.files.length * 100).toFixed(0);
    document.getElementById('review-progress-fill').style.width = pct + '%';

    document.getElementById('review-prev-btn').disabled = (index === 0);
    document.getElementById('review-next-btn').disabled = (index === reviewState.files.length - 1);

    document.getElementById('review-species').value = '';
    document.getElementById('review-count').value = '1';
    document.getElementById('review-behavior').value = '';
    document.getElementById('review-notes').value = '';
    document.getElementById('review-star-btn').classList.remove('starred');
    var revCustom = document.getElementById('review-custom-fields-container');
    if (revCustom) revCustom.querySelectorAll('input').forEach(function (i) { i.value = ''; });

    var fileMod = new Date(file.lastModified);
    document.getElementById('review-date').value = fileMod.getFullYear() + '-' +
      String(fileMod.getMonth() + 1).padStart(2, '0') + '-' +
      String(fileMod.getDate()).padStart(2, '0');
    document.getElementById('review-time').value = String(fileMod.getHours()).padStart(2, '0') + ':' +
      String(fileMod.getMinutes()).padStart(2, '0');

    if (!isImg) {
      video.addEventListener('loadeddata', function onLoaded() {
        video.removeEventListener('loadeddata', onLoaded);
        extractTimestampFromVideo();
      });
    }
  }

  function extractTimestampFromVideo() {
    var video = document.getElementById('review-video');
    if (video.readyState < 2) return;

    var statusEl = document.getElementById('review-ocr-status');
    statusEl.hidden = false;

    var canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);

    var bottomH = Math.floor(video.videoHeight * 0.15);
    var cropCanvas = document.createElement('canvas');
    cropCanvas.width = video.videoWidth;
    cropCanvas.height = bottomH;
    var cropCtx = cropCanvas.getContext('2d');
    cropCtx.drawImage(canvas, 0, video.videoHeight - bottomH, video.videoWidth, bottomH, 0, 0, video.videoWidth, bottomH);

    cropCtx.filter = 'contrast(2) brightness(1.5)';
    cropCtx.drawImage(cropCanvas, 0, 0);

    if (typeof Tesseract === 'undefined') {
      var script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      script.onload = function () {
        Tesseract.recognize(cropCanvas.toDataURL(), 'eng', {
          logger: function () {}
        }).then(function (result) {
          statusEl.hidden = true;
          var text = result.data.text || '';
          parseTimestampFromOCR(text);
        }).catch(function () {
          statusEl.hidden = true;
        });
      };
      script.onerror = function () { statusEl.hidden = true; };
      document.head.appendChild(script);
      return;
    }

    Tesseract.recognize(cropCanvas.toDataURL(), 'eng', {
      logger: function () {}
    }).then(function (result) {
      statusEl.hidden = true;
      var text = result.data.text || '';
      parseTimestampFromOCR(text);
    }).catch(function () {
      statusEl.hidden = true;
    });
  }

  function parseTimestampFromOCR(text) {
    text = text.replace(/[|lI]/g, '1').replace(/[oO]/g, '0').replace(/\n/g, ' ');

    var datePatterns = [
      /(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/,
      /(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})/,
      /(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2})/
    ];

    var timePattern = /(\d{1,2}):(\d{2})(?::(\d{2}))?/;

    for (var i = 0; i < datePatterns.length; i++) {
      var dm = text.match(datePatterns[i]);
      if (dm) {
        var y, m, d;
        if (i === 0) { y = dm[1]; m = dm[2]; d = dm[3]; }
        else { d = dm[1]; m = dm[2]; y = dm[3]; }
        if (y.length === 2) y = '20' + y;
        y = parseInt(y); m = parseInt(m); d = parseInt(d);
        if (y >= 2020 && y <= 2030 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          document.getElementById('review-date').value = y + '-' +
            String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
          break;
        }
      }
    }

    var tm = text.match(timePattern);
    if (tm) {
      var h = parseInt(tm[1]);
      var min = parseInt(tm[2]);
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
        document.getElementById('review-time').value =
          String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0');
      }
    }
  }

  function buildRenamedFileName(date, location, serial, originalName) {
    var ext = originalName.lastIndexOf('.') > -1
      ? originalName.substring(originalName.lastIndexOf('.')).toLowerCase()
      : '';
    var safeName = function (s) {
      return s.replace(/[^a-zA-Z0-9.]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    };
    var dateClean = date.replace(/-/g, '');
    var locClean = safeName(location || 'Unknown');
    var serialStr = String(serial).padStart(4, '0');
    return dateClean + '_' + locClean + '_' + serialStr + ext;
  }

  var uploadQueue = { pending: 0, done: 0, failed: 0 };

  function updateUploadStatus() {
    var el = document.getElementById('upload-queue-status');
    if (!el) {
      el = document.createElement('div');
      el.id = 'upload-queue-status';
      el.style.cssText = 'position:fixed;bottom:16px;right:16px;background:var(--surface,#1a2a24);border:1px solid var(--border-subtle,#2a3a34);border-radius:10px;padding:10px 16px;font-size:13px;color:var(--text-secondary,#aaa);z-index:999;display:none;box-shadow:0 4px 12px rgba(0,0,0,0.3)';
      document.body.appendChild(el);
    }
    if (uploadQueue.pending > 0) {
      el.style.display = 'block';
      el.innerHTML = '<span class="spinner-sm" style="margin-right:6px"></span>Uploading ' + uploadQueue.pending + ' file' + (uploadQueue.pending > 1 ? 's' : '') + '...' +
        (uploadQueue.done ? ' <span style="color:var(--accent,#4a7)">✓ ' + uploadQueue.done + ' done</span>' : '') +
        (uploadQueue.failed ? ' <span style="color:#e55">✗ ' + uploadQueue.failed + ' failed</span>' : '');
    } else if (uploadQueue.done > 0 || uploadQueue.failed > 0) {
      el.style.display = 'block';
      el.innerHTML = (uploadQueue.done ? '<span style="color:var(--accent,#4a7)">✓ ' + uploadQueue.done + ' uploaded</span>' : '') +
        (uploadQueue.failed ? ' <span style="color:#e55">✗ ' + uploadQueue.failed + ' failed</span>' : '');
      setTimeout(function () { el.style.display = 'none'; uploadQueue.done = 0; uploadQueue.failed = 0; }, 5000);
    } else {
      el.style.display = 'none';
    }
  }

  var LARGE_FILE_THRESHOLD = 45 * 1024 * 1024; // 45MB: use direct Drive upload above this
  var CHUNK_SIZE = 5 * 1024 * 1024; // 5MB chunks (must be multiple of 256KB)

  function backgroundUpload(file, payload, renamedFileName) {
    uploadQueue.pending++;
    updateUploadStatus();

    if (file.size > LARGE_FILE_THRESHOLD) {
      backgroundUploadLarge(file, payload, renamedFileName);
    } else {
      backgroundUploadSmall(file, payload, renamedFileName);
    }
  }

  function backgroundUploadSmall(file, payload, renamedFileName) {
    var reader = new FileReader();
    reader.onload = function () {
      payload.fileData = reader.result.split(',')[1];
      fetch(state.scriptUrl, { method: 'POST', body: JSON.stringify(payload) })
        .then(function (res) { return res.json(); })
        .then(function (result) {
          if (result.status === 'error') throw new Error(result.message);
          toast('Uploaded ' + renamedFileName, 'success');
          uploadQueue.done++;
          state.dataFetched = false;
        })
        .catch(function (err) {
          toast('Upload failed: ' + renamedFileName + ' — ' + err.message, 'error');
          uploadQueue.failed++;
        })
        .finally(function () { uploadQueue.pending--; updateUploadStatus(); });
    };
    reader.onerror = function () {
      toast('Could not read ' + file.name, 'error');
      uploadQueue.pending--;
      uploadQueue.failed++;
      updateUploadStatus();
    };
    reader.readAsDataURL(file);
  }

  function backgroundUploadLarge(file, payload, renamedFileName) {
    var initPayload = {
      action: 'initUpload',
      project: payload.project,
      date: payload.date,
      species: payload.species,
      mimeType: payload.mimeType
    };

    fetch(state.scriptUrl, { method: 'POST', body: JSON.stringify(initPayload) })
      .then(function (res) { return res.json(); })
      .then(function (init) {
        if (init.status === 'error') throw new Error(init.message);
        return startResumableUpload(file, renamedFileName, payload.mimeType, init.folderId, init.token);
      })
      .then(function (fileId) {
        var finalPayload = {
          action: 'finalizeUpload',
          fileId: fileId,
          project: payload.project,
          date: payload.date,
          time: payload.time,
          species: payload.species,
          count: payload.count,
          behavior: payload.behavior,
          locationName: payload.locationName,
          latitude: payload.latitude || '',
          longitude: payload.longitude || '',
          notes: payload.notes,
          featured: payload.featured,
          customFields: payload.customFields
        };
        return fetch(state.scriptUrl, { method: 'POST', body: JSON.stringify(finalPayload) });
      })
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (result.status === 'error') throw new Error(result.message);
        toast('Uploaded ' + renamedFileName, 'success');
        uploadQueue.done++;
        state.dataFetched = false;
      })
      .catch(function (err) {
        toast('Upload failed: ' + renamedFileName + ' — ' + err.message, 'error');
        uploadQueue.failed++;
      })
      .finally(function () { uploadQueue.pending--; updateUploadStatus(); });
  }

  function startResumableUpload(file, fileName, mimeType, folderId, token) {
    var metadata = { name: fileName, parents: [folderId] };
    return fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': file.size
      },
      body: JSON.stringify(metadata)
    }).then(function (res) {
      if (!res.ok) throw new Error('Could not start upload session');
      var uploadUrl = res.headers.get('Location');
      if (!uploadUrl) throw new Error('No upload URL returned');
      return uploadChunks(file, uploadUrl, mimeType, 0);
    });
  }

  function uploadChunks(file, uploadUrl, mimeType, start) {
    var end = Math.min(start + CHUNK_SIZE, file.size) - 1;
    var chunk = file.slice(start, end + 1);

    return fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Range': 'bytes ' + start + '-' + end + '/' + file.size,
        'Content-Type': mimeType
      },
      body: chunk
    }).then(function (res) {
      if (res.status === 308) {
        return uploadChunks(file, uploadUrl, mimeType, end + 1);
      } else if (res.ok) {
        return res.json().then(function (data) { return data.id; });
      } else {
        return res.text().then(function (t) { throw new Error('Chunk upload failed: ' + t); });
      }
    });
  }

  function handleReviewSave() {
    var species = document.getElementById('review-species').value.trim();
    var dateVal = document.getElementById('review-date').value;
    var timeVal = document.getElementById('review-time').value;
    var locationVal = document.getElementById('review-location').value.trim();

    if (!species) { toast('Please enter a species name', 'error'); return; }
    if (!dateVal) { toast('Please enter a date', 'error'); return; }
    if (!locationVal) { toast('Please enter a location', 'error'); return; }
    if (!state.currentProject) { toast('No project selected', 'error'); return; }

    var file = reviewState.files[reviewState.currentIndex];

    reviewState.serialNumber = (reviewState.serialNumber || 0) + 1;
    var renamedFileName = buildRenamedFileName(dateVal, locationVal, reviewState.serialNumber, file.name);

    var customFieldData = {};
    var reviewContainer = document.getElementById('review-custom-fields-container');
    if (reviewContainer) {
      reviewContainer.querySelectorAll('[data-custom-field]').forEach(function (input) {
        customFieldData[input.getAttribute('data-custom-field')] = input.value.trim();
      });
    }

    var isStarred = document.getElementById('review-star-btn').classList.contains('starred');
    var reviewGps = lookupLocationGps(locationVal);

    var payload = {
      action: 'uploadVideo',
      project: state.currentProject,
      fileName: renamedFileName,
      mimeType: file.type || (isImageFile(file) ? 'image/jpeg' : 'video/mp4'),
      date: dateVal,
      time: timeVal,
      species: species,
      count: parseInt(document.getElementById('review-count').value) || 1,
      behavior: document.getElementById('review-behavior').value,
      locationName: locationVal,
      latitude: reviewGps ? reviewGps.lat.toString() : '',
      longitude: reviewGps ? reviewGps.lng.toString() : '',
      notes: document.getElementById('review-notes').value.trim(),
      featured: isStarred,
      customFields: Object.keys(customFieldData).length ? customFieldData : undefined
    };

    backgroundUpload(file, payload, renamedFileName);
    reviewState.processed++;
    advanceReview();
  }

  function advanceReview() {
    if (reviewState.currentIndex < reviewState.files.length - 1) {
      loadReviewVideo(reviewState.currentIndex + 1);
    } else {
      document.getElementById('review-player').querySelector('.review-layout').hidden = true;
      var summary = document.getElementById('review-summary');
      summary.hidden = false;
      var pLabel = reviewState.processed === 1 ? 'file' : 'files';
      var sLabel = reviewState.skipped === 1 ? 'file' : 'files';
      document.getElementById('review-summary-text').textContent =
        'Processed ' + reviewState.processed + ' ' + pLabel + ', skipped ' + reviewState.skipped + ' ' + sLabel + '.';
    }
  }

  function buildSpeciesBarSvgEmail(entries) {
    var top = entries.slice(0, 10);
    if (!top.length) return '';
    var maxVal = top[0][1];
    var rowH = 30, padL = 155, barAreaW = 290, padR = 45, padTop = 8;
    var svgH = padTop + top.length * rowH + 8;
    var svgW = padL + barAreaW + padR;
    var bars = top.map(function(e, i) {
      var bw = maxVal > 0 ? Math.round((e[1] / maxVal) * barAreaW) : 0;
      var y = padTop + i * rowH;
      var label = e[0].length > 22 ? e[0].slice(0, 21) + '…' : e[0];
      return '<text x="' + (padL - 8) + '" y="' + (y + 20) + '" text-anchor="end" font-size="12" fill="#444" font-family="Arial,sans-serif">' + label + '</text>' +
        '<rect x="' + padL + '" y="' + (y + 7) + '" width="' + bw + '" height="16" rx="3" fill="#1B7A5A"/>' +
        '<text x="' + (padL + bw + 5) + '" y="' + (y + 20) + '" font-size="11" fill="#555" font-family="Arial,sans-serif">' + e[1] + '</text>';
    }).join('');
    return '<h2 style="font-size:16px;margin:20px 0 8px;color:#1a1a2e">Species Breakdown</h2>' +
      '<div style="background:white;border:1px solid #e5e7eb;border-radius:8px;padding:12px 8px;">' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + svgW + '" height="' + svgH + '" style="max-width:100%">' + bars + '</svg></div>';
  }

  function buildDailyChartSvgEmail(obs) {
    var dateCounts = {};
    obs.forEach(function(o) { if (o.date) dateCounts[o.date] = (dateCounts[o.date] || 0) + 1; });
    var dates = Object.keys(dateCounts).sort();
    if (dates.length < 2) return '';
    var maxV = 0;
    dates.forEach(function(d) { if (dateCounts[d] > maxV) maxV = dateCounts[d]; });
    var W = 520, H = 130, pL = 32, pR = 10, pT = 10, pB = 28;
    var cW = W - pL - pR, cH = H - pT - pB;
    var n = dates.length;
    var slotW = cW / n;
    var bw = Math.max(3, Math.floor(slotW * 0.7));
    var bars = dates.map(function(d, i) {
      var bh = maxV > 0 ? Math.round((dateCounts[d] / maxV) * cH) : 0;
      var x = Math.round(pL + i * slotW + (slotW - bw) / 2);
      var y = pT + cH - bh;
      var lbl = n <= 14 ? d.slice(5) : (i % Math.ceil(n / 10) === 0 ? d.slice(5) : '');
      return '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="2" fill="#1B7A5A"/>' +
        (lbl ? '<text x="' + (x + bw / 2) + '" y="' + (pT + cH + 16) + '" text-anchor="middle" font-size="9" fill="#888" font-family="Arial,sans-serif">' + lbl + '</text>' : '');
    }).join('');
    var yLabels = '';
    for (var t = 0; t <= 4; t++) {
      var yv = Math.round(maxV * t / 4);
      var ypos = pT + cH - Math.round((yv / maxV) * cH);
      yLabels += '<line x1="' + pL + '" y1="' + ypos + '" x2="' + (pL + cW) + '" y2="' + ypos + '" stroke="#f0f0f0" stroke-width="1"/>' +
        '<text x="' + (pL - 4) + '" y="' + (ypos + 4) + '" text-anchor="end" font-size="9" fill="#aaa" font-family="Arial,sans-serif">' + yv + '</text>';
    }
    return '<h2 style="font-size:16px;margin:20px 0 8px;color:#1a1a2e">Daily Observations</h2>' +
      '<div style="background:white;border:1px solid #e5e7eb;border-radius:8px;padding:12px 8px;">' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" style="max-width:100%">' +
      yLabels +
      '<line x1="' + pL + '" y1="' + pT + '" x2="' + pL + '" y2="' + (pT + cH) + '" stroke="#ddd" stroke-width="1"/>' +
      '<line x1="' + pL + '" y1="' + (pT + cH) + '" x2="' + (pL + cW) + '" y2="' + (pT + cH) + '" stroke="#ddd" stroke-width="1"/>' +
      bars + '</svg></div>';
  }

  function sendReport() {
    if (!emailList.length) {
      toast('Add at least one recipient', 'error');
      return;
    }

    var sendBtn = document.getElementById('send-report-btn');
    sendBtn.querySelector('.btn-text').hidden = true;
    sendBtn.querySelector('.btn-loading').hidden = false;
    sendBtn.disabled = true;

    var obs = state.observations;
    var speciesCounts = {};
    var totalIndiv = 0;
    obs.forEach(function (o) {
      if (o.species) speciesCounts[o.species] = (speciesCounts[o.species] || 0) + o.count;
      totalIndiv += o.count;
    });
    var speciesEntries = Object.entries(speciesCounts).sort(function (a, b) { return b[1] - a[1]; });
    var dateSet = {};
    obs.forEach(function (o) { if (o.date) dateSet[o.date] = true; });
    var dates = Object.keys(dateSet).sort();
    var dateRange = dates.length ? dates[0] + ' to ' + dates[dates.length - 1] : 'N/A';

    var topSpeciesRows = speciesEntries.slice(0, 10).map(function (e) {
      return '<tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb">' + escapeHtml(e[0]) +
        '</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right">' + e[1] + '</td></tr>';
    }).join('');

    var emailBody = '<div style="max-width:600px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:#1a1a2e">' +
      '<div style="background:#1B7A5A;color:white;padding:20px 24px;border-radius:10px 10px 0 0">' +
      '<h1 style="margin:0;font-size:22px">SnapWild Report</h1>' +
      '<p style="margin:4px 0 0;opacity:0.85;font-size:14px">' + escapeHtml(state.currentProject) + ' &middot; ' + new Date().toLocaleDateString() + '</p></div>' +
      '<div style="padding:24px;background:#f9fafb;border:1px solid #e5e7eb;border-top:none">' +
      '<table style="width:100%;border-collapse:collapse;margin-bottom:20px"><tr>' +
      '<td style="padding:12px;text-align:center;background:white;border-radius:8px;border:1px solid #e5e7eb;width:25%"><div style="font-size:24px;font-weight:700;color:#1B7A5A">' + obs.length + '</div><div style="font-size:12px;color:#666">Observations</div></td>' +
      '<td style="padding:12px;text-align:center;background:white;border-radius:8px;border:1px solid #e5e7eb;width:25%"><div style="font-size:24px;font-weight:700;color:#1B7A5A">' + speciesEntries.length + '</div><div style="font-size:12px;color:#666">Species</div></td>' +
      '<td style="padding:12px;text-align:center;background:white;border-radius:8px;border:1px solid #e5e7eb;width:25%"><div style="font-size:24px;font-weight:700;color:#1B7A5A">' + totalIndiv + '</div><div style="font-size:12px;color:#666">Individuals</div></td>' +
      '<td style="padding:12px;text-align:center;background:white;border-radius:8px;border:1px solid #e5e7eb;width:25%"><div style="font-size:24px;font-weight:700;color:#1B7A5A">' + Object.keys(dateSet).length + '</div><div style="font-size:12px;color:#666">Survey Days</div></td>' +
      '</tr></table>' +
      '<p style="font-size:13px;color:#666;margin-bottom:16px">Date range: ' + escapeHtml(dateRange) + '</p>' +
      buildSpeciesBarSvgEmail(speciesEntries) +
      buildDailyChartSvgEmail(obs) +
      '<h2 style="font-size:16px;margin:20px 0 8px;color:#1a1a2e">Top Species</h2>' +
      '<table style="width:100%;border-collapse:collapse;background:white;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb">' +
      '<tr><th style="padding:8px 12px;text-align:left;background:#f4f9f7;font-size:13px;border-bottom:1px solid #e5e7eb">Species</th><th style="padding:8px 12px;text-align:right;background:#f4f9f7;font-size:13px;border-bottom:1px solid #e5e7eb">Count</th></tr>' +
      topSpeciesRows + '</table>' +
      '</div>' +
      '<div style="padding:16px 24px;text-align:center;font-size:12px;color:#888;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 10px 10px">Generated by SnapWild &middot; Camera Trap Data Management</div></div>';

    // Build the interactive HTML report with inline Chart.js so it works offline
    getChartJsSource().then(function (chartJsSrc) {
      var attachmentHtml = buildReportHtml(obs, state.currentProject, 'All Time', chartJsSrc);
      var attachmentName = 'SnapWild_Report_' + state.currentProject.replace(/[^a-zA-Z0-9]/g, '_') + '.html';

      return fetch(state.scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'sendReport',
          emails: emailList,
          subject: 'SnapWild Report: ' + state.currentProject + ' (' + new Date().toLocaleDateString() + ')',
          htmlBody: emailBody,
          attachmentHtml: attachmentHtml,
          attachmentName: attachmentName
        })
      });
    }).then(function (res) { return res.json(); })
      .then(function (result) {
        if (result.status === 'success') {
          toast('Report sent to ' + emailList.length + ' recipient(s)!', 'success');
          document.getElementById('email-modal').hidden = true;
        } else {
          toast('Send failed: ' + (result.message || 'Unknown error'), 'error');
        }
      })
      .catch(function (err) {
        toast('Send failed: ' + err.message, 'error');
      })
      .finally(function () {
        sendBtn.querySelector('.btn-text').hidden = false;
        sendBtn.querySelector('.btn-loading').hidden = true;
        sendBtn.disabled = false;
      });
  }

})();
