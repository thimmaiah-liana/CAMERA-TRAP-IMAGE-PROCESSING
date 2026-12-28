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
    deployments: [],
    species: [],
    rawRows: [],
    currentView: 'projects',
    loading: false,
    dataFetched: false
  };

  var charts = {};

  var CHART_JS_URLS = [
    'vendor/chart.umd.min.js',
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

  // ===== Backend calls =====
  var KEY_STORE = 'snapwild_key';
  function teamKey() { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } }

  // Every call is a POST so the passcode never appears in a web address.
  function api(action, data) {
    // A dropped connection can hang for ever. Big parts get longer, for slow field connections.
    var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, /^upload/.test(action) ? 1200000 : 390000);
    return fetch(state.scriptUrl, { method: 'POST', signal: stop.signal, body: JSON.stringify(Object.assign({}, data, { action: action, key: teamKey() })) })
      .then(function (res) {
        return res.json().catch(function () { throw new Error('The server gave an unreadable answer (' + res.status + ')'); });
      }, function () {
        var e = new Error('No connection to the server');
        e.offline = true;
        throw e;
      })
      .then(function (r) {
        if (r.status === 'success') return r;
        var err = new Error(r.message || 'Unknown error');
        err.code = r.code || '';
        if (err.code === 'AUTH') showPasscode(teamKey() ? 'That passcode was not accepted.' : '');
        if (err.code === 'SETUP') showPasscode(err.message);
        if (!err.code && err.message === 'Unknown action') err.message = 'The backend is out of date. Paste the new version into Apps Script and deploy it.';
        throw err;
      }).finally(function () { clearTimeout(timer); });
  }

  function showPasscode(message) {
    document.getElementById('passcode-error').textContent = message || '';
    var modal = document.getElementById('passcode-modal');
    if (!modal.hidden) return;
    modal.hidden = false;
    document.getElementById('passcode-input').focus();
  }

  function setupPasscode() {
    document.getElementById('passcode-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = document.getElementById('passcode-input'), v = input.value.trim();
      if (!v) return;
      try { localStorage.setItem(KEY_STORE, v); } catch (err) { toast('This browser is blocking storage, so SnapWild cannot stay signed in', 'error'); }
      input.value = '';
      document.getElementById('passcode-modal').hidden = true;
      loadProjects().then(queue.run);
    });
  }

  // ===== Upload panel =====
  var queue = SnapImport.createQueue(api, showQueue);
  var lastSaved = 0, lastDuplicates = 0, panelTimer = null, hideTimer = null, panelRows = '';
  var uploads = { pending: [], failed: [], card: [], locked: [], leftover: [], onCard: 0 };
  var MAX_ROWS = 200;

  function setupUploads() {
    var act = {
      retry: queue.retry,
      allow: function () { return queue.allowFolder(); },
      discard: function () {
        var stuck = uploads.failed.concat(uploads.card);
        if (confirm('Discard ' + stuck.length + ' item(s) that are not uploading? Their tags will be lost. The files on your card are not touched.')) return queue.discard(stuck);
      },
      forget: function () {
        if (confirm('Stop trying to delete ' + uploads.leftover.length + ' temporary file(s)? They are already uploaded. You can delete them yourself from the folder.')) return queue.forget(uploads.leftover);
      }
    };
    document.getElementById('upload-notes').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b) Promise.resolve().then(act[b.dataset.act]).catch(function (err) { toast(err.message, 'error'); });
    });
    document.getElementById('upload-toggle').addEventListener('click', function () {
      var list = document.getElementById('upload-list'), hide = !list.classList.contains('collapsed');
      list.classList.toggle('collapsed', hide);
      this.textContent = hide ? 'Show files' : 'Hide files';
      this.setAttribute('aria-expanded', String(!hide));
    });
    window.addEventListener('offline', queue.notify);
  }

  function showQueue(c) {
    uploads = c;
    if (c.saved > lastSaved) { state.dataFetched = false; lastSaved = c.saved; }
    if (c.duplicates > lastDuplicates) { toast((c.duplicates - lastDuplicates) + ' file(s) were already in this project, so they were not added again'); lastDuplicates = c.duplicates; }
    var el = document.getElementById('upload-panel'), notes = [], btn = function (act, text) { return ' <button type="button" class="btn-secondary btn-sm" data-act="' + act + '">' + text + '</button>'; };
    var bad = function (html) { return '<p class="queue-failed">' + html + '</p>'; };
    if (c.pending.length && (c.offline || !navigator.onLine)) notes.push('<p>No connection. Uploads continue when it returns.</p>');
    if (c.paused) notes.push(bad('Paused for a few minutes after repeated errors: ' + escapeHtml(c.paused) + btn('retry', 'Try now')));
    if (c.copyError) notes.push(bad('Temporary copies stopped: ' + escapeHtml(c.copyError) + '. Files upload straight from the card instead.' + btn('retry', 'Try copying again')));
    if (c.onCard) notes.push('<p><strong>Keep the card in and this page open.</strong></p>');
    if (c.locked.length) notes.push(bad(c.locked.length + ' file(s) are waiting in the folder "' + escapeHtml(c.folder) + '".' + btn('allow', 'Allow access')));
    if (c.card.length) notes.push(bad(c.card.length + ' tagged but not uploaded. Choose the same card again to finish.'));
    if (c.failed.length) notes.push(bad(c.failed.length + ' failed: ' + escapeHtml(c.failed[0].error) + btn('retry', 'Try again')));
    if (c.failed.length || c.card.length) notes.push('<button type="button" class="btn-ghost btn-sm" data-act="discard">Discard these</button>');
    if (c.leftover.length) notes.push('<p>' + c.leftover.length + ' uploaded, but the temporary copy is not deleted yet.' + (queue.folderReady() ? '' : btn('allow', 'Allow access')) + btn('forget', 'Ignore') + '</p>');
    document.getElementById('upload-notes').innerHTML = notes.join('');

    var files = c.pending.filter(function (i) { return i.hasFile; }), records = c.pending.length - files.length;
    var shown = files.slice(0, MAX_ROWS), key = shown.map(function (i) { return i.id; }).join() + files.length;
    if (key !== panelRows) {
      panelRows = key;
      document.getElementById('upload-list').innerHTML = shown.map(function (i) {
        var name = escapeHtml(i.name || i.entry.fileName);
        return '<li data-id="' + escapeHtml(i.id) + '"><span class="upload-name" title="' + name + '">' + name + '</span><span class="upload-pct">0%</span></li>';
      }).join('') + (files.length > shown.length ? '<li class="upload-more">and ' + (files.length - shown.length) + ' more</li>' : '');
    }
    document.getElementById('upload-list').hidden = !files.length;
    document.getElementById('upload-toggle').hidden = !files.length;
    document.getElementById('upload-bar').hidden = !c.pending.length;
    var title = files.length ? 'Uploading ' + (c.doneFiles + 1) + ' of ' + (c.doneFiles + files.length) + ' files' : records ? 'Saving ' + records + ' record(s)' : 'Uploads';
    var open = !!(c.pending.length || notes.length);
    clearInterval(panelTimer);
    clearTimeout(hideTimer);
    if (open) {
      el.hidden = false;
      setTitle(title);
      showProgress();
      if (c.pending.length) panelTimer = setInterval(showProgress, 500);
    } else if (!el.hidden) {
      setTitle('All uploads finished');
      document.getElementById('upload-pct').textContent = '100%';
      hideTimer = setTimeout(function () { el.hidden = true; document.body.classList.remove('has-uploads'); }, 4000);
    }
    if (open) document.body.classList.add('has-uploads');
  }

  // Set only when it changes, so screen readers do not repeat it.
  function setTitle(text) {
    var t = document.getElementById('upload-title');
    if (t.textContent !== text) t.textContent = text;
  }

  function showProgress() {
    var all = queue.overall(uploads.pending), bar = document.getElementById('upload-bar');
    document.getElementById('upload-pct').textContent = uploads.pending.length ? all + '%' : '';
    bar.firstElementChild.style.width = all + '%';
    bar.setAttribute('aria-valuenow', all);
    document.getElementById('upload-list').querySelectorAll('li[data-id]').forEach(function (li) { li.lastElementChild.textContent = queue.percent(li.dataset.id) + '%'; });
  }

  // ===== Init =====
  document.addEventListener('DOMContentLoaded', init);

  function init() {
    state.scriptUrl = _ENDPOINT;
    try { state.currentProject = localStorage.getItem(PROJECT_KEY) || ''; } catch (e) {}

    setupPasscode();
    setupCameras();
    setupEmail();
    setupNavigation();
    setupForm();
    setupSettings();
    setupProjectPicker();
    setupLocation();
    setupCustomFields();
    setDefaultDateTime();
    setupProjectHome();
    setupVideoReview();
    setupUploads();
    setupCopyChoice();
    setupGallery();
    setupReportActions();
    setupRippleEffect();
    initColorTheme();

    showView('projects');
    document.getElementById('project-grid').innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading projects...</p></div>';
    if (!teamKey()) showPasscode('');
    queue.notify();
    queue.run();
    (teamKey() ? loadProjects() : Promise.resolve()).then(dismissSplash);
    window.addEventListener('online', function () { if (teamKey() && !state.projects.length) loadProjects(); });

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
    if (view === 'reports') { if (state.dataFetched || !state.currentProject) renderReports(); else reload(renderReports); }
    if (view === 'cameras') { renderCameras(); if (!state.dataFetched) reload(renderCameras); }
    if (view === 'gallery') renderGalleryView();
    if (view === 'observations') openObservations();
  }

  // ===== Project Picker =====
  function setupProjectPicker() {
    document.getElementById('switch-project-btn').addEventListener('click', function () {
      if (review && review.started && !confirm('Leave this card? Tags already saved are safe. Untagged files will appear again next time.')) return;
      review = null;
      showReviewStep('pick');
      state.currentProject = '';
      try { localStorage.removeItem(PROJECT_KEY); } catch (e) {}
      clearProjectData();
      cleanupReviewBlobs();
      showView('projects');
      loadProjects();
    });

    document.getElementById('create-project-btn').addEventListener('click', function () {
      var input = document.getElementById('new-project-name');
      var name = input.value.trim();
      if (!name) { toast('Please enter a project name', 'error'); return; }
      if (/['\*\?\/\\\[\]]/.test(name)) { toast('Name cannot contain \' * ? / \\ [ ]', 'error'); return; }

      var btn = document.getElementById('create-project-btn');
      btn.disabled = true;
      btn.textContent = 'Creating...';

      api('createProject', { name: name })
        .then(function () {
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
    state.deployments.forEach(function (d) { locs[d.station] = true; });
    state.observations.forEach(function (o) { if (o.locationName) locs[o.locationName] = true; });
    var names = Object.keys(locs).sort();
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
    var d = state.deployments.filter(function (x) { return x.station.toLowerCase() === name.toLowerCase() && x.latitude !== ''; })[0];
    if (d) return { lat: d.latitude, lng: d.longitude };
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

      api('addField', { project: state.currentProject, fieldName: name })
        .then(function () {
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
        api('removeField', { project: state.currentProject, fieldName: fieldName })
          .then(function () {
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
    clearProjectData();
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
          '<div class="project-card-meta"><span class="project-card-entries">' + p.entries + '</span> record' + (p.entries !== 1 ? 's' : '') + '</div>' +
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
      el.style.animationDelay = (Math.min(i, 12) * baseDelay) + 's';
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
      recordId: crypto.randomUUID(),
      cls: 'animal',
      timeSource: 'entered by hand',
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
    document.querySelectorAll('#custom-fields-container [data-custom-field]').forEach(function (input) {
      var fieldName = input.getAttribute('data-custom-field');
      customFieldData[fieldName] = input.value.trim();
    });
    if (Object.keys(customFieldData).length) data.customFields = customFieldData;

    var falseCls = SnapStats.falseType(data.species);
    if (falseCls) Object.assign(data, { cls: falseCls, species: '', count: 0, behavior: '', feedingOn: '', notes: SnapStats.falseRemark(falseCls, data.notes) });

    if (!data.date || !data.time || !(data.species || falseCls)) {
      toast('Please fill in date, time, and species', 'error');
      return;
    }

    if (gpsActive && (data.latitude || data.longitude)) {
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
      .then(function (saved) {
        toast(saved.queued ? 'No connection. Saved on this device and will upload later.' : 'Observation added successfully', saved.queued ? undefined : 'success');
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
        document.querySelectorAll('#custom-fields-container [data-custom-field]').forEach(function (input) { input.value = ''; });
        setDefaultDateTime();
        document.getElementById('obs-species').focus();
        if (!saved.queued) reload(function () {});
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
    ['refresh-btn', 'observations-refresh-btn'].forEach(function (id) {
      document.getElementById(id).addEventListener('click', function () {
        state.dataFetched = false;
        fetchData().then(function () { toast('Data refreshed'); }).catch(function (err) {
          refreshView();
          toast('Failed to refresh: ' + err.message, 'error');
        });
      });
    });

    document.getElementById('export-csv-btn').addEventListener('click', exportCSV);

    ['table-type', 'table-from', 'table-to'].forEach(function (id) { document.getElementById(id).addEventListener('change', function () { tablePage = 0; renderDataTable(); }); });
    document.getElementById('table-search').addEventListener('input', debounce(function (e) {
      tableSearchQuery = e.target.value.trim().toLowerCase();
      tablePage = 0;
      renderDataTable();
    }, 200));
  }

  // ===== API =====
  function loadProjects() {
    return fetchProjects().catch(function (err) {
      if (state.projects.length) { toast('The project list could not be refreshed: ' + err.message, 'error'); return; }
      var grid = document.getElementById('project-grid');
      grid.innerHTML = '<div class="empty-state"><p>' + escapeHtml(err.message) + '</p><button type="button" class="btn-secondary">Try again</button></div>';
      grid.querySelector('button').onclick = function () { loadProjects().then(queue.run); };
    });
  }

  function fetchProjects() {
    return api('projects').then(function (r) {
      state.projects = r.projects;
      if (state.currentView === 'projects') renderProjectGrid();
    });
  }

  function clearProjectData() {
    state.rawRows = [];
    state.observations = [];
    state.customFields = [];
    state.deployments = [];
    state.dataFetched = false;
  }

  function refreshView() {
    if (state.currentView === 'reports') renderReports();
    if (state.currentView === 'observations') renderDataTable();
  }

  function reload(then) {
    fetchData().then(then).catch(function (err) { toast('Failed to load data: ' + err.message, 'error'); });
  }

  function fetchData() {
    var project = state.currentProject;
    if (!project) return Promise.resolve();
    state.loading = true;
    refreshView();
    return api('read', { project: project }).then(function (r) {
      if (state.currentProject !== project) return;
      state.customFields = r.customFields;
      state.deployments = r.deployments;
      state.species = r.species;
      state.rawRows = r.data;
      state.loading = false;
      state.dataFetched = true;
      rebuildRows();
      updateRecentEntries();
      updateSpeciesDatalist();
      updateLocationDatalist();
      renderCustomFieldInputs();
      refreshView();
    }).finally(function () {
      if (state.currentProject === project) state.loading = false;
    });
  }

  function rebuildRows() {
    var rows = state.rawRows.map(function (r) { return SnapStats.normalizeRow(r, state.customFields); });
    SnapStats.canonicalizeSpecies(rows, state.species);
    state.observations = SnapStats.linkDeployments(rows, state.deployments);
  }

  // Kept on this device and retried when there is no connection.
  function addEntry(entry) {
    return api('addEntries', { project: state.currentProject, entries: [entry] }).catch(function (err) {
      if (!err.offline) throw err;
      return queue.add([{ project: state.currentProject, entry: entry }]).then(function () { return { queued: true }; });
    });
  }

  function deleteObservation(obs) {
    api('deleteEntry', { project: state.currentProject, recordId: obs.id }).then(function () {
      state.rawRows = state.rawRows.filter(function (r) { return r['Record ID'] !== obs.id; });
      rebuildRows();
      updateRecentEntries();
      refreshView();
      toast('Observation deleted', 'success');
    }).catch(function (err) { toast('Delete failed: ' + err.message, 'error'); });
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function animalRows() { return state.observations.filter(function (o) { return o.cls === 'animal'; }); }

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

    var recent = animalRows().reverse().slice(0, 15);
    var html = recent.map(function (obs) {
      var thumbHtml = thumbImg(obs.mediaLink, 'entry-thumb', obs.species);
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
    watchThumbs(container);
    staggerAnimate(container.querySelectorAll('.entry-card'));
  }

  function updateSpeciesDatalist() {
    var speciesSet = {};
    var feedingSet = {};
    state.observations.forEach(function (obs) {
      if (obs.cls === 'animal' && obs.species) speciesSet[obs.species] = true;
      if (obs.feedingOn) feedingSet[obs.feedingOn] = true;
    });
    state.species.forEach(function (s) { speciesSet[s.common] = true; });
    var list = document.getElementById('species-list');
    list.innerHTML = Object.keys(speciesSet).sort().concat('Empty', 'Human').map(function (s) {
      return '<option value="' + escapeHtml(s) + '">';
    }).join('');
    var feedList = document.getElementById('feeding-list');
    feedList.innerHTML = Object.keys(feedingSet).sort().map(function (s) {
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
      loadingEl.style.display = '';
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
    renderFeaturedMedia();
    loadChartJs(function () {
      if (state.currentView !== 'reports' || !state.observations.length) return;
      renderSpeciesChart();
      renderActivityChart();
      renderTimelineChart();
      renderSpeciesActivityChart();
      renderAnalysis();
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
    var cameraDays = currentAnalysis().effort.cameraDays, ft = currentAnalysis().falseTriggers;

    var dates = Object.keys(dateSet).sort();
    var dateRange = dates.length
      ? formatDate(dates[0]) + ' – ' + formatDate(dates[dates.length - 1])
      : '—';

    var grid = document.getElementById('kpi-grid');
    grid.innerHTML = [
      kpiCard('Observations', totalObs, ''),
      kpiCard('Species', uniqueSpecies, ''),
      kpiCard('Individuals', totalIndiv, ''),
      cameraDays ? kpiCard('Camera-days', cameraDays, dateRange) : kpiCard('Days with detections', surveyDays, dateRange),
      ft.total ? kpiCard('False triggers', ft.total, ft.empty + ' empty, ' + ft.human + ' human') : ''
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
    document.getElementById('chart-species').parentElement.style.height = Math.max(200, labels.length * 32 + 40) + 'px';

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
            ticks: { color: c.textSecondary, font: { family: "'Inter', sans-serif", size: 12 }, autoSkip: false },
            border: { display: false }
          }
        }
      }
    });
  }

  // ----- Time span of the hourly chart -----
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var hourQuery = { span: 'report', year: '', month: null, week: null, project: '', rows: [] };

  function setupHourQuery() {
    document.getElementById('hour-tabs').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      hourQuery.span = b.dataset.span;
      renderActivityChart();
    });
    document.getElementById('hour-year').addEventListener('change', function () {
      hourQuery.year = this.value;
      hourQuery.week = null;
      renderActivityChart();
    });
    document.getElementById('hour-slider').addEventListener('input', function () {
      hourQuery[hourQuery.span] = +this.value;
      drawHours();
    });
  }

  // Weeks run Monday to Sunday, so the first and last can reach into the next year.
  function firstMonday(year) {
    var jan1 = SnapStats.dayNumber(year + '-01-01');
    return jan1 - (new Date(jan1 * 86400000).getUTCDay() + 6) % 7;
  }

  function hourSpan() {
    var q = hourQuery, y = q.year;
    if (q.span === 'year') return { from: y + '-01-01', to: y + '-12-31', label: y };
    if (q.span === 'month') {
      var m = y + '-' + String(q.month + 1).padStart(2, '0');
      return { from: m + '-01', to: m + '-' + daysInMonth(q.month + 1, +y), label: MONTHS[q.month] + ' ' + y };
    }
    var start = firstMonday(y) + q.week * 7, from = SnapStats.dayString(start), to = SnapStats.dayString(start + 6);
    return { from: from, to: to, label: formatDate(from) + ' – ' + formatDate(to) };
  }

  function prepareHourQuery() {
    var q = hourQuery, span = q.span;
    if (q.project !== state.currentProject) { q.project = state.currentProject; q.year = ''; q.month = q.week = null; }
    q.rows = SnapStats.collapseEvents(animalRows()).filter(function (o) { return o.date; });
    var dates = q.rows.map(function (o) { return o.date; }).sort(), years = [];
    dates.forEach(function (d) { if (years[0] !== d.slice(0, 4)) years.unshift(d.slice(0, 4)); });
    if (!years.length) years = [today().slice(0, 4)];
    if (years.indexOf(q.year) < 0) { q.year = years[0]; q.month = q.week = null; }

    // Open on the latest month or week that has records.
    var last = dates.filter(function (d) { return d.slice(0, 4) === q.year; }).pop() || q.year + '-01-01';
    if (q.month === null) q.month = +last.slice(5, 7) - 1;
    if (q.week === null) q.week = Math.floor((SnapStats.dayNumber(last) - firstMonday(q.year)) / 7);

    document.querySelectorAll('#hour-tabs button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.span === span);
      b.setAttribute('aria-pressed', String(b.dataset.span === span));
    });
    var select = document.getElementById('hour-year'), slider = document.getElementById('hour-slider');
    select.hidden = span === 'report' || years.length < 2;
    select.innerHTML = years.map(function (y) { return '<option>' + y + '</option>'; }).join('');
    select.value = q.year;
    document.getElementById('hour-slider-wrap').hidden = span !== 'month' && span !== 'week';
    document.getElementById('hour-months').hidden = span !== 'month';
    slider.max = span === 'month' ? 11 : Math.floor((SnapStats.dayNumber(q.year + '-12-31') - firstMonday(q.year)) / 7);
    slider.value = span === 'month' ? q.month : q.week;
    slider.setAttribute('aria-label', span === 'month' ? 'Month' : 'Week');
  }

  function countHours() {
    var span = hourQuery.span === 'report' ? null : hourSpan(), counts = new Array(24).fill(0), n = 0;
    var rows = span ? hourQuery.rows.filter(function (o) { return o.date >= span.from && o.date <= span.to; }) : getFilteredObservations();
    rows.forEach(function (o) {
      var hour = parseInt(o.time, 10);
      if (hour >= 0 && hour < 24) { counts[hour]++; n++; }
    });
    var label = span ? span.label : getReportPeriodLabel();
    document.getElementById('hour-label').textContent = label + ': ' + (n ? n + ' observation' + (n === 1 ? '' : 's') : 'no observations');
    document.getElementById('hour-slider').setAttribute('aria-valuetext', label);
    return counts;
  }

  function drawHours() {
    if (!charts.activity) return;
    charts.activity.data.datasets[0].data = countHours();
    charts.activity.update('none');
  }

  function renderActivityChart() {
    prepareHourQuery();
    var hourCounts = countHours();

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
              precision: 0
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

  // ===== Statistical analysis =====
  var analysisCache = {};
  var sectionCharts = [];

  function currentAnalysis() {
    var p = getPeriod();
    var k = [p.from, p.to, indepThreshold].join('|');
    if (analysisCache.rows !== state.observations || analysisCache.key !== k) {
      analysisCache = { rows: state.observations, key: k, value: SnapStats.analyse(getPeriodRows(), state.deployments, { threshold: indepThreshold, from: p.from, to: p.to, today: today() }) };
    }
    return analysisCache.value;
  }

  function renderAnalysis() {
    var el = document.getElementById('analysis-sections');
    sectionCharts.forEach(function (c) { c.destroy(); });
    sectionCharts = [];
    var sec = SnapReport.sections(currentAnalysis(), 'dark', 'live-');
    el.innerHTML = sec.html;
    SnapReport.registerNight(Chart);
    sec.charts.forEach(function (c) { sectionCharts.push(new Chart(document.getElementById(c.id), SnapReport.withNight(c))); });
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
      var isVideo = isVideoObs(obs);
      var mediaEl = thumbImg(obs.mediaLink, '', obs.species) || '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-secondary)">' + (isVideo ? 'Video' : 'Media') + '</div>';

      return '<a class="featured-card" href="' + escapeHtml(SnapReport.safeUrl(obs.mediaLink)) + '" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">' +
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
    watchThumbs(grid);
  }

  function recordName(o) { return o.species || (SnapStats.isFalse(o) ? 'False trigger: ' + o.cls : 'Unidentified'); }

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
      case 'Species': return recordName(obs).toLowerCase();
      case 'Count': return obs.count;
      case 'Behavior': return (obs.behavior || '').toLowerCase();
      case 'Location': return (obs.locationName || obs.latitude || '').toLowerCase();
      case 'Notes': return (obs.notes || '').toLowerCase();
      default: return (obs.custom[col] || '').toLowerCase();
    }
  }

  function byId(id) { return state.observations.filter(function (o) { return o.id === id; })[0]; }

  function openObservations() {
    renderDataTable();
    if (!state.dataFetched && state.currentProject) {
      fetchData().catch(function (err) {
        refreshView();
        toast('Failed to load data: ' + err.message, 'error');
      });
    }
  }

  function tableDates() { return { from: document.getElementById('table-from').value, to: document.getElementById('table-to').value }; }
  function rowsBetween(p) { return state.observations.filter(function (o) { return (!p.from || o.date >= p.from) && (!p.to || o.date <= p.to); }); }

  function renderDataTable() {
    var thead = document.getElementById('data-thead');
    var tbody = document.getElementById('data-tbody');
    var rowCountEl = document.getElementById('table-row-count');

    var type = document.getElementById('table-type').value;
    var rows = rowsBetween(tableDates()).filter(function (o) { return type === 'all' || SnapStats.isFalse(o) === (type === 'false'); }).reverse();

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
      var total = totalFiltered;
      rowCountEl.textContent = tableSearchQuery
        ? totalFiltered + ' matching rows'
        : total + ' row' + (total !== 1 ? 's' : '');
      if (totalPages > 1) rowCountEl.textContent += ' (page ' + (tablePage + 1) + '/' + totalPages + ')';
    }

    if (!totalFiltered) {
      tbody.innerHTML = '<tr><td colspan="' + colCount + '" class="table-empty">' +
        (state.loading ? 'Loading…' : !state.dataFetched ? 'The records could not be loaded. Press Refresh to try again.' : state.observations.length ? 'No matching observations' : 'No observations recorded') + '</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (obs) {
      var mediaCell = obs.mediaLink
        ? '<a href="' + escapeHtml(SnapReport.safeUrl(obs.mediaLink)) + '" target="_blank" rel="noopener">View</a>'
        : '—';
      var behaviorCell = obs.behavior || '—';
      if (obs.behavior === 'Feeding' && obs.feedingOn) behaviorCell += ' on ' + obs.feedingOn;
      var locCell = obs.locationName || (obs.latitude && obs.longitude ? obs.latitude + ', ' + obs.longitude : '—');
      var row = '<tr>' +
        '<td>' + escapeHtml(formatDate(obs.date)) + '</td>' +
        '<td>' + escapeHtml(obs.time) + '</td>' +
        '<td><div class="species-cell"><span class="species-dot"></span><strong>' + escapeHtml(recordName(obs)) + '</strong></div></td>' +
        '<td>' + obs.count + '</td>' +
        '<td>' + escapeHtml(behaviorCell) + '</td>' +
        '<td>' + escapeHtml(locCell) + '</td>' +
        '<td>' + mediaCell + '</td>' +
        '<td title="' + escapeHtml(obs.notes) + '">' + escapeHtml(obs.notes || '—') + '</td>';
      state.customFields.forEach(function (f) {
        row += '<td>' + escapeHtml(obs.custom[f] || '—') + '</td>';
      });
      row += '<td class="row-actions"><button class="btn-ghost btn-edit-row" data-id="' + escapeHtml(obs.id) + '">Edit</button><button class="btn-delete-row" data-id="' + escapeHtml(obs.id) + '" title="Delete">&#10005;</button></td>';
      row += '</tr>';
      return row;
    }).join('');

    tbody.querySelectorAll('.btn-delete-row').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var obs = byId(btn.dataset.id);
        if (!obs) return;
        if (!confirm('Delete observation: ' + recordName(obs) + ' on ' + obs.date + '?')) return;
        deleteObservation(obs);
      });
    });

    tbody.querySelectorAll('.btn-edit-row').forEach(function (btn) {
      btn.addEventListener('click', function () { openEdit(byId(btn.dataset.id)); });
    });

    var paginationWrap = document.getElementById('table-pagination');
    if (!paginationWrap) {
      paginationWrap = document.createElement('div');
      paginationWrap.id = 'table-pagination';
      paginationWrap.className = 'table-pagination';
      var tableWrap = document.querySelector('#view-observations .table-wrap');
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
    var chosen = rowsBetween(tableDates());
    if (!chosen.length) { toast('No data to export', 'error'); return; }
    var head = ['Record ID', 'Event ID', 'Class', 'Date', 'Time', 'Time Source', 'Species', 'Species As Entered', 'Count', 'Behavior', 'Feeding On', 'Station', 'Latitude', 'Longitude', 'Deployment ID', 'File Name', 'Media Link', 'Notes'];
    var rows = chosen.map(function (o) {
      return [o.id, o.eventId, o.cls, o.date, o.time, o.timeSource, o.species, o.speciesRaw, o.count, o.behavior, o.feedingOn, o.station, o.latitude, o.longitude, o.deployment ? o.deployment.id : '', o.fileName, o.mediaLink, o.notes]
        .concat(state.customFields.map(function (f) { return o.custom[f]; }));
    });
    saveBlob(new Blob(['\ufeff' + SnapExport.csv([head.concat(state.customFields)].concat(rows))], { type: 'text/csv;charset=utf-8' }), fileBase() + '.csv');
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

  function daysInMonth(month, year) { return new Date(year, month, 0).getDate(); }

  function getPeriod() {
    var now = today(), m = reportPeriod === 'month' ? now.slice(0, 7) : reportCustomMonth;
    if (reportPeriod === 'year') return { from: now.slice(0, 4) + '-01-01', to: now.slice(0, 4) + '-12-31' };
    if ((reportPeriod === 'month' || reportPeriod === 'custom') && m) return { from: m + '-01', to: m + '-' + String(daysInMonth(+m.slice(5), +m.slice(0, 4))).padStart(2, '0') };
    return { from: '', to: '' };
  }

  // One row per file, all classes.
  function getPeriodRows() {
    return rowsBetween(getPeriod());
  }

  // One row per event, animals only.
  function getFilteredObservations() {
    return SnapStats.collapseEvents(getPeriodRows().filter(function (o) { return o.cls === 'animal'; }));
  }

  function getReportPeriodLabel() {
    if (reportPeriod === 'all') return 'All Time';
    if (reportPeriod === 'year') return 'Year ' + new Date().getFullYear();
    if (reportPeriod === 'month') {
      var now = new Date();
      return now.toLocaleString('default', { month: 'long', year: 'numeric' });
    }
    if (reportPeriod === 'custom' && !reportCustomMonth) return 'All Time';
    if (reportPeriod === 'custom') {
      var parts = reportCustomMonth.split('-');
      var d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1);
      return d.toLocaleString('default', { month: 'long', year: 'numeric' });
    }
    return '';
  }

  function setupReportActions() {
    setupHourQuery();
    var dlBtn = document.getElementById('download-report-btn');
    var emailBtn = document.getElementById('email-report-btn');
    if (dlBtn) dlBtn.addEventListener('click', generateHTMLReport);
    if (emailBtn) emailBtn.addEventListener('click', openEmailModal);
    document.getElementById('export-history-btn').addEventListener('click', exportHistory);
    document.getElementById('export-camtrap-btn').addEventListener('click', exportCamtrapDp);

    var tabs = document.querySelectorAll('#report-period-tabs .period-tab');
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
        renderAnalysis();
      }
    });
  }

  function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  function fileBase() { return 'SnapWild_' + state.currentProject.replace(/[^a-zA-Z0-9]+/g, '_'); }

  function generateHTMLReport() {
    var rows = getPeriodRows();
    if (!rows.length) { toast('No data for the selected period', 'error'); return; }
    var label = getReportPeriodLabel(), btn = document.getElementById('download-report-btn'), html0 = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Preparing report…';
    var ids = rows.filter(function (o) { return o.featured && o.mediaLink; }).slice(-12).map(function (o) { return SnapReport.driveId(o.mediaLink); }).filter(Boolean);
    Promise.all([getChartJsSource(), getThumbs(ids).catch(function () { return {}; })]).then(function (r) {
      if (!r[0]) toast('Charts in this report will need internet to display', 'error');
      var html = SnapReport.build(rows, state.currentProject, currentAnalysis(), {
        periodLabel: label, generated: today(), chartJs: r[0], chartUrls: CHART_JS_URLS.slice(1), thumbs: r[1]
      });
      saveBlob(new Blob([html], { type: 'text/html' }), fileBase() + (reportPeriod === 'all' ? '' : '_' + label.replace(/\s+/g, '_')) + '.html');
      toast('Report downloaded', 'success');
    }).catch(function (e) { toast('Report failed: ' + e.message, 'error'); })
      .finally(function () { btn.disabled = false; btn.innerHTML = html0; });
  }

  function exportHistory() {
    var p = tableDates();
    var h = SnapStats.detectionHistory(rowsBetween(p), state.deployments, { from: p.from, to: p.to, today: today(), occasionDays: 7 });
    if (!h) { toast('Add camera deployments first: a detection history needs to know when each camera was running', 'error'); return; }
    saveBlob(SnapExport.zip([{ name: 'detection_history_7day.csv', text: SnapExport.csv(h.history) }, { name: 'effort_days.csv', text: SnapExport.csv(h.effort) }]), fileBase() + '_detection_history.zip');
  }

  function exportCamtrapDp() {
    var out = SnapExport.camtrapDp(rowsBetween(tableDates()), state.deployments, state.species, state.currentProject, -new Date().getTimezoneOffset());
    if (!out) { toast('Camtrap DP needs at least one deployment with coordinates, a start date and an end date', 'error'); return; }
    if (!confirm('This file contains exact camera coordinates. Do not publish it if it covers sensitive species.\n\n' + (out.left ? out.left + ' record(s) are left out because their camera has no coordinates, has no end date, or they have no time.\n\n' : '') + 'Continue?')) return;
    saveBlob(SnapExport.zip(out.files), fileBase() + '_camtrap-dp.zip');
  }

  // ===== Email reports =====
  var SCHEDULE_TYPES = ['weekly', 'monthly', 'yearly'];
  var emailProject = '', emailTimer = null, emailSaves = Promise.resolve(), emailVersion = 0;

  function setupEmail() {
    var modal = $('email-modal');
    $('close-email-modal').onclick = closeEmailModal;
    modal.addEventListener('mousedown', function (e) { if (e.target === modal) closeEmailModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) closeEmailModal(); });
    $('add-email-btn').onclick = addEmails;
    $('new-email-input').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); addEmails(); } };
    $('email-list').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      emailList.splice(+b.dataset.index, 1);
      renderEmailList();
      queueEmailSave();
    });
    SCHEDULE_TYPES.forEach(function (type) {
      $('sched-' + type + '-time').innerHTML = Array.from({ length: 24 }, function (_, h) { return hourOption(h, 0); }).join('');
      $('sched-' + type + '-check').addEventListener('change', function () { $('sched-' + type + '-fields').classList.toggle('active', this.checked); });
      $('sched-' + type + '-check').closest('.sched').addEventListener('change', function () { $('sched-' + type + '-next').textContent = ''; queueEmailSave(); });
    });
    $('sched-yearly-month').addEventListener('change', function () { fillDays('yearly', +this.value, +$('sched-yearly-day').value); });
    ['email-covers', 'email-skip-empty'].forEach(function (id) { $(id).addEventListener('change', queueEmailSave); });
    $('email-period').addEventListener('change', function () { $('email-preview').hidden = true; });
    $('preview-report-btn').onclick = previewReport;
    $('send-report-btn').onclick = sendReport;
    $('email-status').addEventListener('click', function (e) { if (e.target.closest('button')) saveEmailSettings(); });
  }

  function hourOption(h, m) {
    var at = function (n) { return String(n % 24).padStart(2, '0') + ':' + String(m).padStart(2, '0'); };
    return '<option value="' + at(h) + '">between ' + at(h) + ' and ' + at(h + 1) + '</option>';
  }

  function ordinal(n) { return n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); }

  function fillDays(type, month, keep) {
    var max = type === 'monthly' ? 31 : daysInMonth(month, 2000);
    $('sched-' + type + '-day').innerHTML = Array.from({ length: max }, function (_, i) {
      return '<option value="' + (i + 1) + '">' + (type === 'monthly' ? 'on the ' + ordinal(i + 1) + (i > 27 ? ' (or last day)' : '') : i + 1) + '</option>';
    }).join('');
    $('sched-' + type + '-day').value = Math.min(keep || 1, max);
  }

  function openEmailModal() {
    var project = emailProject = state.currentProject, now = today();
    emailVersion++;
    $('email-modal').hidden = false;
    $('email-fields').disabled = true;
    $('email-preview').hidden = true;
    $('email-status').textContent = 'Loading…';
    $('new-email-input').value = '';
    var month = now.slice(0, 7), first = month + '-01', end = SnapStats.dayString(SnapStats.dayNumber(first) - 1), shown = getPeriod();
    var name = function (d) { return new Date(d + 'T12:00').toLocaleString('default', { month: 'long', year: 'numeric' }); };
    var weekAgo = SnapStats.dayString(SnapStats.dayNumber(now) - 6);
    var choices = [
      { from: end.slice(0, 7) + '-01', to: end, label: name(end), text: 'Last month (' + name(end) + ')' },
      { from: weekAgo, to: now, label: formatDate(weekAgo) + ' to ' + formatDate(now), text: 'Last 7 days' },
      { from: first, to: now, label: name(now) + ' so far', text: 'This month so far' },
      { from: '', to: '', label: 'All records', text: 'All records' }
    ];
    // Whatever Reports is showing comes first, so what you see is what you send.
    if (shown.from) choices.unshift({ from: shown.from, to: shown.to, label: getReportPeriodLabel(), text: 'As shown in Reports (' + getReportPeriodLabel() + ')' });
    else choices.unshift(choices.pop());
    $('email-period').innerHTML = choices.map(function (c, i) { return '<option value="' + i + '">' + escapeHtml(c.text) + '</option>'; }).join('');
    $('email-period').choices = choices;

    emailSaves.then(function () { return api('getEmailSettings', { project: project }); }).then(function (r) {
      if (emailProject !== project || $('email-modal').hidden) return;
      if (!r.options) throw new Error('The backend is out of date. Paste the new version into Apps Script and deploy it.');
      emailList = r.emails;
      SCHEDULE_TYPES.forEach(function (type) {
        var s = r.schedules[type], time = $('sched-' + type + '-time');
        $('sched-' + type + '-check').checked = !!s;
        $('sched-' + type + '-fields').classList.toggle('active', !!s);
        if (type !== 'weekly') fillDays(type, s ? s.month : 1, s ? s.dayOfMonth : 1);
        else $('sched-weekly-day').value = s ? s.dayOfWeek : 1;
        if (type === 'yearly') $('sched-yearly-month').value = s ? s.month : 1;
        var at = s ? String(s.hour).padStart(2, '0') + ':' + String(s.minute).padStart(2, '0') : '08:00';
        if (s && s.minute) time.insertAdjacentHTML('afterbegin', hourOption(s.hour, s.minute));
        time.value = at;
      });
      $('email-covers').value = r.options.covers;
      $('email-skip-empty').checked = r.options.skipEmpty;
      renderEmailList();
      showEmailState(r);
      $('email-status').textContent = '';
      $('email-fields').disabled = false;
    }).catch(function (e) {
      if (emailProject === project) $('email-status').textContent = 'Could not load: ' + e.message;
    });
  }

  function closeEmailModal() {
    if (/@/.test($('new-email-input').value) && !addEmails()) return;
    if (emailTimer) saveEmailSettings();
    $('email-modal').hidden = true;
    $('email-report-btn').focus();
  }

  function renderEmailList() {
    $('email-list').innerHTML = emailList.length ? emailList.map(function (email, i) {
      return '<span class="email-chip">' + escapeHtml(email) + '<button type="button" data-index="' + i + '" aria-label="Remove ' + escapeHtml(email) + '">&times;</button></span>';
    }).join('') : '<p class="email-hint">Nobody yet.</p>';
    var n = emailList.length;
    $('send-report-btn').disabled = !n;
    $('send-report-btn').textContent = n ? 'Send now to ' + n + (n === 1 ? ' person' : ' people') : 'Send now';
    warnNoRecipients();
  }

  function warnNoRecipients() {
    $('email-no-recipients').hidden = !!emailList.length || !SCHEDULE_TYPES.some(function (t) { return $('sched-' + t + '-check').checked; });
  }

  // Returns false when something typed is not a valid address.
  function addEmails() {
    var input = $('new-email-input');
    var found = input.value.split(/[\s,;]+/).map(function (s) { return s.replace(/^<|>$/g, ''); }).filter(Boolean), bad = [], before = emailList.length;
    found.forEach(function (e) {
      if (!/^[^\s@,;=]+@[^\s@,;]+\.[^\s@,;]+$/.test(e)) { bad.push(e); return; }
      if (!emailList.some(function (x) { return x.toLowerCase() === e.toLowerCase(); })) emailList.push(e);
    });
    if (emailList.length > 10) { emailList.length = 10; toast('At most 10 recipients are allowed', 'error'); }
    input.value = bad.join(' ');
    if (bad.length) toast('Not a valid address: ' + bad.join(', '), 'error');
    if (emailList.length !== before) { renderEmailList(); queueEmailSave(); }
    return !bad.length;
  }

  function queueEmailSave() {
    warnNoRecipients();
    $('email-status').textContent = 'Saving…';
    clearTimeout(emailTimer);
    emailTimer = setTimeout(saveEmailSettings, 700);
  }

  function saveEmailSettings() {
    clearTimeout(emailTimer);
    emailTimer = null;
    var project = emailProject, version = ++emailVersion, schedules = {};
    SCHEDULE_TYPES.forEach(function (type) {
      if (!$('sched-' + type + '-check').checked) return;
      var t = $('sched-' + type + '-time').value.split(':');
      schedules[type] = { hour: +t[0], minute: +t[1] };
      if (type === 'weekly') schedules[type].dayOfWeek = +$('sched-weekly-day').value;
      else schedules[type].dayOfMonth = +$('sched-' + type + '-day').value;
      if (type === 'yearly') schedules[type].month = +$('sched-yearly-month').value;
    });
    var data = { project: project, emails: emailList.slice(), schedules: schedules, options: { covers: $('email-covers').value, skipEmpty: $('email-skip-empty').checked } };
    $('email-status').textContent = 'Saving…';
    emailSaves = emailSaves.then(function () { return api('saveEmailSettings', data); }).then(function (r) {
      if (version !== emailVersion || emailTimer) return true;
      showEmailState(r);
      $('email-status').textContent = 'All changes saved';
      return true;
    }, function (e) {
      if (version === emailVersion) $('email-status').innerHTML = '<span class="queue-failed">Not saved: ' + escapeHtml(e.message) + '</span> <button type="button" class="btn-secondary btn-sm">Try again</button>';
      toast('Email settings not saved: ' + e.message, 'error');
      return false;
    });
    return emailSaves;
  }

  function showEmailState(r) {
    SCHEDULE_TYPES.forEach(function (type) {
      var s = r.schedules[type];
      $('sched-' + type + '-next').textContent = s && s.next ? 'Next: ' + new Date(s.next + 'T12:00').toLocaleDateString('default', { weekday: 'long' }) + ' ' + formatDate(s.next) + ', covering ' + s.nextPeriod + '.' : '';
    });
    $('email-log').innerHTML = r.log.length ? r.log.map(function (l) {
      var ok = l.status === 'Sent' || l.status === 'Skipped';
      return '<li><span class="' + (ok ? 'email-ok' : 'queue-failed') + '">' + escapeHtml(l.status) + '</span> ' + escapeHtml(l.report) + ', ' + escapeHtml(l.period) + '<span class="email-hint">' + escapeHtml(new Date(l.time).toLocaleString('default', { dateStyle: 'medium', timeStyle: 'short' })) +
        (l.recipients ? ', to ' + l.recipients + (l.recipients === 1 ? ' person' : ' people') : '') + (l.detail ? '. ' + escapeHtml(l.detail) : '') + '</span></li>';
    }).join('') : '<li class="email-hint">None yet.</li>';
  }

  function chosenReport() {
    var c = $('email-period').choices[+$('email-period').value];
    return { project: emailProject, period: { from: c.from, to: c.to, label: c.label }, threshold: indepThreshold };
  }

  function busy(btn, text, work) {
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = text;
    return work().catch(function (e) { toast(e.message, 'error'); }).then(function () { btn.disabled = false; btn.textContent = label; });
  }

  function previewReport() {
    var data = chosenReport(), pick = $('email-period').value;
    busy($('preview-report-btn'), 'Preparing…', function () {
      return api('previewReport', data).then(function (r) {
        if ($('email-period').value !== pick || emailProject !== data.project) return;
        $('email-preview-subject').textContent = r.subject;
        $('email-preview-frame').srcdoc = r.html;
        $('email-preview').hidden = false;
        $('email-preview').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    });
  }

  function sendReport() {
    if ($('new-email-input').value.trim() && !addEmails()) return;
    var data = chosenReport();
    busy($('send-report-btn'), 'Sending…', function () {
      // The list on screen must be stored before anything goes out.
      return (emailTimer ? saveEmailSettings() : emailSaves).then(function (saved) {
        if (saved === false) throw new Error('Not sent, because the recipients could not be saved');
        return api('sendReport', data);
      }).then(function (r) {
        if (r.failed && r.failed.length) toast('Sent to ' + r.sent + ', but not to ' + r.failed.join(', '), 'error');
        else toast('Report sent to ' + r.sent + (r.sent === 1 ? ' person' : ' people'), 'success');
        return api('getEmailSettings', { project: data.project }).then(function (s) { if (emailProject === data.project && !emailTimer) showEmailState(s); }, function () {});
      });
    }).then(renderEmailList);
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
  var galleryFilter = { species: '', type: '', date: '', sort: 'newest', search: '' };
  var GALLERY_PAGE = 120, galleryShown = GALLERY_PAGE;

  function setupGallery() {
    document.getElementById('gallery-filter-species').addEventListener('change', function (e) {
      galleryFilter.species = e.target.value;
      galleryShown = GALLERY_PAGE;
      renderMediaGrid();
    });
    document.getElementById('gallery-filter-type').addEventListener('change', function (e) {
      galleryFilter.type = e.target.value;
      galleryShown = GALLERY_PAGE;
      renderMediaGrid();
    });
    document.getElementById('gallery-filter-date').addEventListener('change', function (e) {
      galleryFilter.date = e.target.value;
      galleryShown = GALLERY_PAGE;
      renderMediaGrid();
    });
    document.getElementById('gallery-sort').addEventListener('change', function (e) {
      galleryFilter.sort = e.target.value;
      galleryShown = GALLERY_PAGE;
      renderMediaGrid();
    });
    document.getElementById('gallery-search').addEventListener('input', debounce(function (e) {
      galleryFilter.search = e.target.value.trim().toLowerCase();
      galleryShown = GALLERY_PAGE;
      renderMediaGrid();
    }, 200));
  }

  function renderGalleryView() {
    if (!state.dataFetched) {
      reload(function () { if (state.dataFetched) renderGalleryView(); });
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
      if (galleryFilter.type && isVideoObs(o) !== (galleryFilter.type === 'video')) return false;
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

    var html = mediaObs.slice(0, galleryShown).map(function (o, i) {
      var isVideo = isVideoObs(o);

      return '<div class="media-tile" data-gallery-index="' + i + '">' +
        (thumbImg(o.mediaLink, 'media-tile-thumb', o.species) || '<div class="media-tile-thumb no-preview"></div>') +
        '<div class="media-tile-badge">' + (escapeHtml(o.species) || 'Unidentified') + '</div>' +
        (isVideo ? '<div class="media-tile-video-icon"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21"/></svg></div>' : '') +
        '<div class="media-tile-info">' +
          '<div class="media-tile-species">' + o.count + ' individual' + (o.count !== 1 ? 's' : '') + '</div>' +
          '<div class="media-tile-meta">' + escapeHtml(formatDate(o.date)) + ' &middot; ' + escapeHtml(o.time) + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    if (mediaObs.length > galleryShown) html += '<button type="button" class="btn-secondary gallery-more">Show more (' + (mediaObs.length - galleryShown) + ' left)</button>';
    grid.innerHTML = html;
    watchThumbs(grid);
    if (galleryShown === GALLERY_PAGE) staggerAnimate(grid.querySelectorAll('.media-tile'), 0.04);

    grid.onclick = function (e) {
      if (e.target.closest('.gallery-more')) { galleryShown += GALLERY_PAGE; renderMediaGrid(); return; }
      var tile = e.target.closest('.media-tile');
      if (!tile) return;
      var idx = parseInt(tile.getAttribute('data-gallery-index'));
      openLightbox(mediaObs, idx);
    };
  }

  function openLightbox(items, index) {
    var overlay = document.createElement('div');
    overlay.className = 'lightbox-overlay';
    function close() { overlay.remove(); document.removeEventListener('keydown', keyHandler); }

    function render(i) {
      var o = items[i];
      var mediaHtml = thumbImg(o.mediaLink, 'lightbox-content', o.species);

      overlay.innerHTML =
        '<button class="lightbox-close">&times;</button>' +
        (i > 0 ? '<button class="lightbox-nav lightbox-nav--prev"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg></button>' : '') +
        (i < items.length - 1 ? '<button class="lightbox-nav lightbox-nav--next"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg></button>' : '') +
        mediaHtml +
        '<div class="lightbox-info"><strong>' + escapeHtml(o.species) + '</strong><br><span>' + escapeHtml(formatDate(o.date)) + ' ' + escapeHtml(o.time) + ' &middot; ' + o.count + ' individual' + (o.count !== 1 ? 's' : '') + (o.behavior ? ' &middot; ' + escapeHtml(o.behavior) : '') + '</span><br><a href="' + escapeHtml(SnapReport.safeUrl(o.mediaLink)) + '" target="_blank" rel="noopener">Open the full file in Drive</a></div>';
      watchThumbs(overlay);

      overlay.querySelector('.lightbox-close').onclick = close;
      var prev = overlay.querySelector('.lightbox-nav--prev');
      var next = overlay.querySelector('.lightbox-nav--next');
      if (prev) prev.onclick = function () { index = i - 1; render(index); };
      if (next) next.onclick = function () { index = i + 1; render(index); };
    }

    render(index);
    document.body.appendChild(overlay);

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });

    var keyHandler = function (e) {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft' && index > 0) { index--; render(index); }
      if (e.key === 'ArrowRight' && index < items.length - 1) { index++; render(index); }
    };
    document.addEventListener('keydown', keyHandler);
  }

  var VIDEO_EXT_RE = /\.(mp4|avi|mov|mkv|webm|wmv|flv|m4v|3gp|ogv|mts|m2ts|ts|vob|mxf|rm|rmvb|asf|divx|xvid)$/i;
  var IMAGE_EXT_RE = /\.(jpg|jpeg|png|gif|bmp|tiff|tif|webp|heic|heif|raw|cr2|nef|arw|dng|sr2|orf|rw2|pef|x3f|3fr|iiq|fff|rwl|dcr|k25|kdc|mef|mos|mrw|nrw|ptx|raf|rwz|srf|srw)$/i;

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

  function isVideoUrl(url) {
    if (!url) return false;
    var u = url.toLowerCase();
    return VIDEO_EXT_RE.test(u) || u.indexOf('mimeType=video') > -1 || u.indexOf('video%2F') > -1;
  }

  function isImageFile(file) {
    return IMAGE_EXT_RE.test(file.name)
      || (file.type && /^image\//i.test(file.type));
  }

  // ===== Memory card review =====
  var review = null;
  var lastTag = null;
  var AI_EMPTY_BELOW = 0.2;

  function $(id) { return document.getElementById(id); }

  function showReviewStep(step) {
    ['pick', 'setup', 'player', 'summary'].forEach(function (s) { $('review-' + s).hidden = s !== step; });
  }

  function setupVideoReview() {
    ['review-folder-input', 'review-files-input'].forEach(function (id) {
      $(id).addEventListener('change', function (e) {
        var files = Array.from(e.target.files);
        e.target.value = '';
        openCard(files);
      });
    });
    ['review-gap', 'clock-camera', 'clock-actual', 'review-station', 'review-date-order'].forEach(function (id) { $(id).addEventListener('change', describeCard); });
    $('review-station').addEventListener('change', function () {
      var d = chosenDeployment();
      if (d) $('review-date-order').value = d.dateFormat || 'auto';
      $('review-other-station').hidden = !!d;
    });
    $('review-ai-input').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f) return;
      f.text().then(function (t) {
        var match = SnapImport.readAiResults(JSON.parse(t));
        var n = 0;
        review.items.forEach(function (it) { it.ai = match(it.file); if (it.ai) n++; });
        toast('AI results matched to ' + n + ' of ' + review.items.length + ' files', n ? 'success' : 'error');
        describeCard();
      }).catch(function (err) { toast('Could not read the AI file: ' + err.message, 'error'); });
    });
    $('review-start').addEventListener('click', startReview);
    $('review-cancel').addEventListener('click', function () { review = null; showReviewStep('pick'); });
    $('review-prev-btn').addEventListener('click', function () { showEvent(review.index - 1); });
    $('review-next-btn').addEventListener('click', function () { showEvent(review.index + 1); });
    $('review-save-btn').addEventListener('click', function () { saveEvent('animal'); });
    $('review-empty-btn').addEventListener('click', function () { saveEvent('empty'); });
    $('review-human-btn').addEventListener('click', function () { saveEvent('human'); });
    $('review-unknown-btn').addEventListener('click', function () { saveEvent('unidentified'); });
    $('review-same-btn').addEventListener('click', repeatLast);
    $('review-ai-empty-btn').addEventListener('click', acceptAiEmpty);
    $('review-finish-btn').addEventListener('click', finishReview);
    $('review-star-btn').addEventListener('click', function () { this.classList.toggle('starred'); });
    $('review-ocr-btn').addEventListener('click', function () { readOverlay(true); });
    $('review-behavior').addEventListener('change', function () { $('review-feeding-group').hidden = this.value !== 'Feeding'; });
    ['review-date', 'review-time'].forEach(function (id) { $(id).addEventListener('input', function () { review.timeEdited = true; showTimeSource('entered by hand'); }); });
    $('review-strip').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b) showFile(+b.dataset.i);
    });
    $('review-quick').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b) { $('review-species').value = b.dataset.species; }
    });
    $('review-done-btn').addEventListener('click', function () { showReviewStep('pick'); showView('reports'); });
    $('review-again-btn').addEventListener('click', function () { showReviewStep('pick'); });
    document.addEventListener('keydown', reviewKeys);
    window.addEventListener('beforeunload', function (e) { if (uploads.onCard || (review && review.started && remainingEvents().length)) e.preventDefault(); });
  }

  function togglePlay() {
    var video = $('review-video');
    if (mjpegState.frames.length) toggleMJPEGPlay();
    else if (!video.hidden && !video.paused) video.pause();
    else if (!video.hidden) video.play().catch(function () {});
  }

  function reviewKeys(e) {
    if (state.currentView !== 'review' || $('review-player').hidden || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal-overlay:not([hidden])')) return;
    var tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      if ((e.key === 'Enter' && tag === 'INPUT') || e.key === 'Escape') { e.preventDefault(); e.target.blur(); }
      return;
    }
    if (e.repeat) return;
    var k = e.key.toLowerCase(), quick = $('review-quick').querySelectorAll('button');
    var run = {
      enter: function () { saveEvent('animal'); }, e: function () { saveEvent('empty'); }, h: function () { saveEvent('human'); }, u: function () { saveEvent('unidentified'); },
      s: repeatLast, arrowleft: function () { showEvent(review.index - 1); }, arrowright: function () { showEvent(review.index + 1); }, t: function () { $('review-species').focus(); }
    }[k] || (/^[1-9]$/.test(k) && quick[+k - 1] ? function () { $('review-species').value = quick[+k - 1].dataset.species; } : null);
    if (k === ' ' || k === 'k') run = togglePlay;
    if (!run) return;
    e.preventDefault();
    // Firefox would still click a focused button when Space is released.
    if (tag === 'BUTTON') e.target.blur();
    run();
  }

  // ----- Temporary copies on this computer -----
  var COPY_KEY = 'snapwild_copy';

  function setupCopyChoice() {
    var saved = '';
    try { saved = localStorage.getItem(COPY_KEY) || ''; } catch (e) {}
    if (!window.showDirectoryPicker) {
      $('copy-choice').hidden = true;
      $('copy-unsupported').hidden = false;
      return;
    }
    if (saved) $('copy-' + saved).checked = true;
    ['copy-yes', 'copy-no'].forEach(function (id) { $(id).addEventListener('change', function () {
      try { localStorage.setItem(COPY_KEY, $('copy-yes').checked ? 'yes' : 'no'); } catch (e) {}
      showCopyFolder();
    }); });
    $('copy-folder-btn').addEventListener('click', function () { pickFolder().catch(function (e) { toast(e.message, 'error'); }); });
    queue.restoreFolder().then(showCopyFolder);
  }

  function showCopyFolder() {
    var name = queue.folderName();
    $('copy-folder').hidden = !$('copy-yes').checked;
    $('copy-folder-name').textContent = name ? 'Folder: ' + name : 'No folder chosen yet.';
    $('copy-folder-btn').textContent = name ? 'Change folder' : 'Choose folder';
  }

  function pickFolder() {
    return window.showDirectoryPicker({ id: 'snapwild', mode: 'readwrite' }).then(queue.setFolder, function (e) {
      throw e.name === 'AbortError' ? new Error('No folder was chosen') : e;
    }).then(showCopyFolder);
  }

  // Resolves to true when files should be copied first. Runs from the Start click, which the browser requires.
  function readyToCopy() {
    if (!window.showDirectoryPicker || $('copy-no').checked) return Promise.resolve(false);
    if (!$('copy-yes').checked) return Promise.reject(new Error('Choose whether to save files temporarily on this computer'));
    if (queue.folderReady()) return Promise.resolve(true);
    return (queue.folderName() ? queue.allowFolder() : pickFolder()).then(function () { showCopyFolder(); return true; });
  }

  // ----- Card set-up -----
  function openCard(all) {
    if (!state.currentProject) { toast('Choose a project first', 'error'); return; }
    var files = all.filter(function (f) { return VIDEO_EXT_RE.test(f.name) || IMAGE_EXT_RE.test(f.name) || /^(image|video)\//i.test(f.type); });
    if (!files.length) { toast('No photos or videos found among ' + all.length + ' file(s)', 'error'); return; }
    review = { items: [], started: false };
    var mine = review;
    showReviewStep('setup');
    $('review-start').disabled = true;
    $('review-ai-input').value = '';
    $('clock-camera').value = ''; $('clock-actual').value = '';
    fillStations();
    var ready = state.dataFetched ? Promise.resolve() : fetchData();
    // Without the project's records, files already imported could not be recognised.
    Promise.all([ready, queue.all(), SnapImport.scanFiles(files, function (n, total) { if (review === mine) $('review-setup-info').textContent = 'Reading file ' + n + ' of ' + total + '…'; })]).then(function (r) {
      if (review !== mine) return;
      var have = {}, twice = 0;
      state.observations.forEach(function (o) { if (o.fileKey) have[o.fileKey] = true; });
      r[1].forEach(function (q) { if (q.project === state.currentProject) have[q.entry.fileKey] = true; });
      queue.attach(state.currentProject, r[2].items).then(function (n) { if (n) toast('Found ' + n + ' file(s) still waiting. Uploading them now.', 'success'); }).catch(function (err) { toast(err.message, 'error'); });
      review.items = r[2].items.filter(function (it) {
        if (have[it.key]) { twice++; return false; }
        return (have[it.key] = true);
      });
      review.duplicates = twice;
      review.unreadable = r[2].failed;
      describeCard();
    }).catch(function (err) {
      if (review !== mine) return;
      $('review-setup-info').textContent = 'The card could not be checked against this project: ' + err.message + '. Connect to the internet and choose the card again.';
    });
  }

  function fillStations() {
    var sel = $('review-station'), list = state.deployments.slice().sort(function (a, b) { return a.station.localeCompare(b.station) || b.start.localeCompare(a.start); });
    sel.innerHTML = '<option value="">Other location (no camera record)</option>' + list.map(function (d) {
      return '<option value="' + escapeHtml(d.id) + '">' + escapeHtml(d.station + ', from ' + formatDate(d.start) + (d.end ? ' to ' + formatDate(d.end) : '')) + '</option>';
    }).join('');
    if (list.length) sel.value = list[0].id;
    $('review-other-station').hidden = !!list.length;
    $('review-date-order').value = list.length ? list[0].dateFormat || 'auto' : 'auto';
  }

  function chosenDeployment() { return state.deployments.filter(function (d) { return d.id === $('review-station').value; })[0] || null; }

  function clockShift() {
    var a = $('clock-camera').value, b = $('clock-actual').value;
    return a && b ? new Date(b + 'Z') - new Date(a + 'Z') : 0;
  }

  function applyClock(it) {
    var st = SnapImport.shiftStamp(it.original, clockShift());
    it.date = st.date;
    it.time = st.time;
  }

  function odd(it) {
    var d = chosenDeployment();
    if (!it.date) return 'no date';
    if (it.date > today()) return 'in the future';
    if (it.date < '2005-01-01') return 'camera clock was probably reset';
    if (d && (it.date < d.start || (d.end && it.date > d.end))) return 'outside the deployment dates';
    return '';
  }

  function describeCard() {
    if (!review || review.started) return;
    review.items.forEach(applyClock);
    var n = review.items.length, guess = review.items.filter(function (i) { return i.source === 'file date'; }).length, strange = review.items.filter(odd).length;
    var ai = review.items.filter(function (i) { return i.ai; }).length;
    review.events = SnapImport.groupBursts(review.items, +$('review-gap').value);
    var lines = ['<strong>' + n + ' new file(s)</strong> in ' + review.events.length + ' event(s).'];
    if (review.duplicates) lines.push(review.duplicates + ' already imported or repeated, so left out.');
    if (review.unreadable && review.unreadable.length) lines.push(review.unreadable.length + ' could not be read: ' + escapeHtml(review.unreadable.slice(0, 3).join(', ')) + '.');
    if (guess) lines.push(guess + ' have no camera time inside the file. Their time comes from the file date, so check it while reviewing.');
    if (strange) lines.push('<span class="queue-failed">' + strange + ' have a doubtful date (for example ' + escapeHtml(odd(review.items.filter(odd)[0])) + '). Check the camera clock and the chosen camera.</span>');
    if (ai) lines.push('AI results loaded for ' + ai + ' file(s).');
    $('review-setup-info').innerHTML = lines.join('<br>');
    $('review-start').disabled = !n;
  }

  function startReview() {
    var d = chosenDeployment(), other = $('review-location').value.trim();
    if (!d && !other) { toast('Enter a location', 'error'); return; }
    var mine = review;
    $('review-start').disabled = true;
    readyToCopy().then(function (copy) { if (review === mine && !mine.started) beginReview(d, other, copy); }).catch(function (err) {
      $('review-start').disabled = false;
      toast(err.message, 'error');
    });
  }

  function beginReview(d, other, copy) {
    describeCard();
    review.copy = copy;
    review.deployment = d;
    review.location = d ? d.station : other;
    review.order = $('review-date-order').value;
    review.shift = clockShift();
    review.counts = { animal: 0, empty: 0, human: 0, unidentified: 0 };
    review.ai = { files: 0, agreed: 0, missedAnimals: 0, falseAlarms: 0 };
    review.startedAt = Date.now();
    review.started = true;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    showReviewStep('player');
    var hasAi = review.items.some(isAiEmpty);
    $('review-ai-empty-btn').hidden = !hasAi;
    showEvent(0);
  }

  // ----- Player -----
  function remainingEvents() { return review.events.filter(function (e) { return !e.done; }); }

  function showEvent(i) {
    if (!review || i < 0 || i >= review.events.length) return;
    review.index = i;
    var ev = review.events[i];
    $('review-index').textContent = i + 1;
    $('review-total').textContent = review.events.length;
    $('review-progress-fill').style.width = (review.events.length - remainingEvents().length) / review.events.length * 100 + '%';
    $('review-prev-btn').disabled = i === 0;
    $('review-next-btn').disabled = i === review.events.length - 1;
    $('review-strip').innerHTML = ev.items.length > 1 ? ev.items.map(function (it, n) { return '<button type="button" data-i="' + n + '"' + (it.saved ? ' class="saved"' : '') + '>' + (n + 1) + '</button>'; }).join('') : '';
    $('review-one-file').checked = false;
    $('review-one-file-row').hidden = ev.items.length < 2;
    ['review-species', 'review-behavior', 'review-notes', 'review-feeding'].forEach(function (id) { $(id).value = ''; });
    $('review-count').value = '1';
    $('review-feeding-group').hidden = true;
    $('review-star-btn').classList.remove('starred');
    $('review-custom-fields-container').querySelectorAll('input').forEach(function (x) { x.value = ''; });
    var tally = {};
    state.observations.forEach(function (o) { if (o.cls === 'animal' && o.species) tally[o.species] = (tally[o.species] || 0) + 1; });
    Object.assign(tally, review.recent || {});
    $('review-quick').innerHTML = Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; }).slice(0, 9).map(function (s, n) {
      return '<button type="button" class="btn-secondary btn-sm" data-species="' + escapeHtml(s) + '"><kbd>' + (n + 1) + '</kbd> ' + escapeHtml(s) + '</button>';
    }).join('');
    ['review-save-btn', 'review-empty-btn', 'review-human-btn', 'review-unknown-btn', 'review-same-btn'].forEach(function (id) { $(id).disabled = !!ev.done; });
    $('review-done-note').hidden = !ev.done;
    var first = ev.items.findIndex(function (it) { return !it.saved; });
    showFile(Math.max(0, first));
  }

  function showTimeSource(src) {
    var it = review.item, why = src === 'entered by hand' ? '' : odd(it);
    $('review-time-source').textContent = 'Time from: ' + src + (why ? ' (' + why + ')' : '');
    $('review-time-source').classList.toggle('queue-failed', src === 'file date' || !!why);
  }

  function showFile(n) {
    var ev = review.events[review.index], it = ev.items[n], file = it.file;
    var video = $('review-video'), img = $('review-image'), none = $('review-unsupported');
    cleanupReviewBlobs();
    review.item = it;
    review.timeEdited = false;
    $('review-strip').querySelectorAll('button').forEach(function (b, i) { b.classList.toggle('active', i === n); });
    $('review-filename').textContent = file.name;
    $('review-date').value = it.date;
    $('review-time').value = it.time.slice(0, 5);
    showTimeSource(it.source);
    $('review-ocr-status').hidden = true;
    $('review-ai-note').textContent = it.ai ? 'AI: ' + (isAiEmpty(it) ? 'probably empty' : it.ai.cat + (it.ai.label ? ', maybe ' + it.ai.label : '')) + (it.ai.conf ? ' (' + Math.round(it.ai.conf * 100) + '%)' : '') : '';
    none.hidden = true;
    video.onerror = null;
    var isImg = isImageFile(file), url = URL.createObjectURL(file);
    video.hidden = isImg;
    img.hidden = !isImg;
    img.onerror = img.onload = null;
    if (isImg) {
      img.onload = function () { if (review && review.item === it && it.source === 'file date') readOverlay(false); };
      img.onerror = function () { if (review && review.item === it) { img.hidden = true; none.hidden = false; none.textContent = 'This photo format cannot be shown in the browser. You can still tag and upload it.'; } };
      img.src = url;
      return;
    }
    video.onerror = function () {
      if (!review || review.item !== it) return;
      video.hidden = true;
      none.hidden = false;
      none.textContent = 'Preparing a preview…';
      extractMJPEGFrames(file, function (frames) {
        if (!review || review.item !== it) return;
        if (frames.length > 2) { none.hidden = true; showMJPEGPreview(frames); if (it.source === 'file date') readOverlay(false); }
        else none.textContent = 'This video format cannot be shown in the browser. You can still tag and upload it.';
      });
    };
    video.onloadeddata = function () { if (review && review.item === it && it.source === 'file date') readOverlay(false); };
    video.src = url;
    video.load();
  }

  // ----- Reading the date printed on the picture -----
  var ocrWorker = null;
  function getOcr() {
    if (ocrWorker) return ocrWorker;
    ocrWorker = new Promise(function (ok, no) {
      if (window.Tesseract) { ok(); return; }
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      s.onload = ok;
      s.onerror = function () { no(new Error('The text reader needs internet the first time')); };
      document.head.appendChild(s);
    }).then(function () { return Tesseract.createWorker('eng'); });
    ocrWorker.catch(function () { ocrWorker = null; });
    return ocrWorker;
  }

  function readOverlay(asked) {
    var it = review.item, video = $('review-video'), img = $('review-image');
    var src = !img.hidden ? img : video, w = src.naturalWidth || src.videoWidth, h = src.naturalHeight || src.videoHeight;
    if (!w || (it.ocrTried && !asked)) return;
    it.ocrTried = true;
    var strip = Math.round(h * 0.15), c = document.createElement('canvas');
    c.width = w; c.height = strip;
    var ctx = c.getContext('2d');
    ctx.filter = 'grayscale(1) contrast(2)';
    ctx.drawImage(src, 0, h - strip, w, strip, 0, 0, w, strip);
    $('review-ocr-status').hidden = false;
    getOcr().then(function (worker) { return worker.recognize(c); }).then(function (r) {
      var fileDate = it.original.date, got = SnapImport.parseOverlay(r.data.text, review.order, fileDate);
      var showing = review && review.item === it;
      if (got.ambiguous && showing) toast('The date could be read two ways. Choose the date order for this camera when you set up the card.', 'error');
      // Only a complete reading replaces the file date; half a timestamp would mix two sources.
      if (got.date && got.time) {
        it.original = { date: got.date, time: got.time };
        it.source = 'text on picture';
        var st = SnapImport.shiftStamp(it.original, review.shift);
        it.date = st.date; it.time = st.time;
        if (showing && !review.timeEdited) { $('review-date').value = it.date; $('review-time').value = it.time.slice(0, 5); showTimeSource(it.source); }
      } else if (asked && showing && !got.ambiguous) toast('No complete date and time could be read from this picture', 'error');
    }).catch(function (err) { if (asked) toast(err.message || 'Could not read the picture', 'error'); })
      .finally(function () { if (review && review.item === it) $('review-ocr-status').hidden = true; });
  }

  // ----- Saving -----
  var MIME = { avi: 'video/x-msvideo', mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };

  function buildEntry(it, ev, cls, tag) {
    var id = crypto.randomUUID(), d = review.deployment, gps = !d ? lookupLocationGps(review.location) : d.latitude !== '' ? { lat: d.latitude, lng: d.longitude } : null;
    var ext = (it.file.name.match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase();
    return {
      recordId: id, eventId: ev.id, deploymentId: d ? d.id : '', cls: cls, fileKey: it.key, timeSource: it.source,
      fileName: it.date.replace(/-/g, '') + '_' + it.time.replace(/:/g, '').slice(0, 4) + '_' + review.location.replace(/[^a-zA-Z0-9]+/g, '-') + '_' + id.slice(0, 8) + ext,
      date: it.date, time: it.time, species: cls === 'animal' ? tag.species : '', count: cls === 'animal' ? tag.count : 0,
      behavior: cls === 'animal' ? tag.behavior : '', feedingOn: cls === 'animal' ? tag.feedingOn : '',
      latitude: gps ? String(gps.lat) : '', longitude: gps ? String(gps.lng) : '', locationName: review.location,
      notes: cls === 'empty' || cls === 'human' ? SnapStats.falseRemark(cls, tag.notes) : tag.notes, featured: tag.featured, customFields: tag.customFields
    };
  }

  function readTag() {
    var custom = {};
    $('review-custom-fields-container').querySelectorAll('[data-custom-field]').forEach(function (x) { custom[x.getAttribute('data-custom-field')] = x.value.trim(); });
    return {
      species: $('review-species').value.trim(), count: Math.max(1, parseInt($('review-count').value, 10) || 1), behavior: $('review-behavior').value,
      feedingOn: $('review-behavior').value === 'Feeding' ? $('review-feeding').value.trim() : '', notes: $('review-notes').value.trim(),
      featured: $('review-star-btn').classList.contains('starred'), customFields: custom
    };
  }

  function repeatLast() {
    if (!lastTag) { toast('Nothing to repeat yet', 'error'); return; }
    saveEvent(lastTag.cls, Object.assign({}, lastTag.tag, { featured: false, notes: '' }));
  }

  // Empty and human pictures are recorded but not uploaded: they matter for effort, not for viewing.
  function queueItems(items, ev, cls, tag) {
    var keepFile = cls === 'animal' || cls === 'unidentified';
    return queue.add(items.map(function (it) {
      var ext = (it.file.name.match(/([a-z0-9]+)$/i) || [''])[0].toLowerCase();
      return { project: state.currentProject, entry: buildEntry(it, ev, cls, tag), file: keepFile ? it.file : null, mime: it.file.type || MIME[ext] || '' };
    }), review.copy);
  }

  function saveEvent(cls, givenTag) {
    if (!review || review.saving) return;
    var mine = review, ev = review.events[review.index], tag = givenTag || readTag();
    if (ev.done) return;
    if (cls === 'animal') cls = SnapStats.falseType(tag.species) || cls;
    if (cls === 'animal' && !tag.species) { toast('Enter a species, or press E for empty', 'error'); $('review-species').focus(); return; }
    var items = $('review-one-file').checked ? [review.item] : ev.items;
    items = items.filter(function (it) { return !it.saved; });
    if (!items.length) return;
    if (review.timeEdited) {
      var typed = { date: $('review-date').value, time: $('review-time').value };
      if (SnapStats.wallMs(typed) === null) { toast('Enter a valid date and time', 'error'); return; }
      var shift = SnapStats.wallMs(typed) - SnapStats.wallMs({ date: review.item.date, time: review.item.time.slice(0, 5) });
      items.forEach(function (it) { var st = SnapImport.shiftStamp(it, shift); it.date = st.date; it.time = st.time; it.source = 'entered by hand'; });
    }
    if (items.some(function (it) { return !it.date || !it.time; })) { toast('Enter a valid date and time', 'error'); return; }
    review.saving = true;
    queueItems(items, ev, cls, tag).then(function () {
      if (review !== mine) return;
      items.forEach(function (it) { it.saved = true; review.counts[cls]++; scoreAi(it, cls); });
      lastTag = { cls: cls, tag: tag };
      if (cls === 'animal') { review.recent = review.recent || {}; review.recent[tag.species] = Date.now(); }
      ev.done = ev.items.every(function (it) { return it.saved; });
      review.saving = false;
      if (!ev.done) { showEvent(review.index); return; }
      nextOpenEvent();
    }).catch(function (err) {
      mine.saving = false;
      toast('Not saved: this computer could not store the tags. Its disk may be full: free some space and try again. (' + err.message + ')', 'error');
    });
  }

  function nextOpenEvent() {
    var n = review.events.length;
    for (var k = 1; k <= n; k++) {
      var i = (review.index + k) % n;
      if (!review.events[i].done) { showEvent(i); return; }
    }
    finishReview();
  }

  // ----- AI trial -----
  function isAiEmpty(it) { return !!it.ai && it.ai.conf < AI_EMPTY_BELOW; }

  function scoreAi(it, cls) {
    if (!it.ai || cls === 'unidentified') return;
    var saidEmpty = isAiEmpty(it);
    review.ai.files++;
    if (saidEmpty === (cls === 'empty')) review.ai.agreed++;
    else if (saidEmpty) review.ai.missedAnimals++;
    else review.ai.falseAlarms++;
  }

  // Offered only after enough hand-checked files, so the AI is measured before it is trusted.
  function acceptAiEmpty() {
    if (review.saving) return;
    if (review.ai.files < 50) { toast('Check at least 50 files yourself first (' + review.ai.files + ' so far), so the AI can be measured on this card', 'error'); return; }
    var evs = remainingEvents().filter(function (e) { return e.items.every(function (it) { return it.saved || isAiEmpty(it); }); });
    var n = evs.reduce(function (s, e) { return s + e.items.filter(function (it) { return !it.saved; }).length; }, 0);
    if (!n) { toast('No remaining events are marked empty by the AI', 'error'); return; }
    if (!confirm('So far the AI called ' + review.ai.missedAnimals + ' of your ' + review.ai.files + ' checked files empty when they were not.\n\nMark ' + n + ' remaining file(s) as empty without looking at them?')) return;
    var mine = review;
    review.saving = true;
    evs.reduce(function (p, ev) {
      return p.then(function () {
        var items = ev.items.filter(function (it) { return !it.saved; });
        return queueItems(items, ev, 'empty', { notes: 'Marked empty by AI', featured: false, customFields: {} }).then(function () {
          items.forEach(function (it) { it.saved = true; mine.counts.empty++; });
          ev.done = true;
        });
      });
    }, Promise.resolve()).catch(function (e) { toast('Stopped: ' + e.message, 'error'); }).then(function () {
      mine.saving = false;
      if (review === mine) nextOpenEvent();
    });
  }

  function finishReview() {
    var left = remainingEvents().reduce(function (s, e) { return s + e.items.filter(function (i) { return !i.saved; }).length; }, 0);
    if (left && !confirm(left + ' file(s) are not tagged yet. Stop here? You can choose the same card again later and only these will appear.')) return;
    var c = review.counts, done = c.animal + c.empty + c.human + c.unidentified, a = review.ai, sec = (Date.now() - review.startedAt) / 1000;
    cleanupReviewBlobs();
    $('review-summary-text').innerHTML = done + ' file(s) tagged: ' + c.animal + ' with animals, ' + c.unidentified + ' unidentified, ' + (c.empty + c.human) + ' false triggers (' + c.empty + ' empty, ' + c.human + ' human).' + (left ? ' ' + left + ' left for later.' : '') +
      (done ? '<br>Average ' + (sec / done).toFixed(1) + ' seconds per file.' : '') +
      (a.files ? '<br>AI check on ' + a.files + ' files: agreed on ' + a.agreed + ', called ' + a.missedAnimals + ' empty that were not, and flagged ' + a.falseAlarms + ' that were empty.' : '') +
      (uploads.pending.length ? '<br>' + (review.copy ? 'You can take the card out once the upload panel stops asking you to keep it in.' : '<strong>Keep the card in and this page open</strong> until uploads finish. If they are interrupted, choose the same card again to continue.') : '');
    review = null;
    showReviewStep('summary');
  }

  // ===== Cameras and species =====
  function renderCameras() {
    var body = document.getElementById('deployment-rows');
    var linked = {};
    state.observations.forEach(function (o) { if (o.deployment) linked[o.deployment.id] = (linked[o.deployment.id] || 0) + 1; });
    body.innerHTML = state.deployments.length ? state.deployments.map(function (d) {
      return '<tr><td><strong>' + escapeHtml(d.station) + '</strong><br><span class="chart-subtitle">' + escapeHtml(d.camera) + '</span></td><td>' + escapeHtml(formatDate(d.start)) + ' to ' + (d.end ? escapeHtml(formatDate(d.end)) : 'still running') + '</td><td>' +
        SnapStats.activeDays(d, { today: today() }).length + '</td><td>' + (d.latitude !== '' ? escapeHtml(d.latitude + ', ' + d.longitude) : 'Missing') + '</td><td>' + escapeHtml(d.treatment || '—') + '</td><td>' + (linked[d.id] || 0) +
        '</td><td><button type="button" class="btn-secondary btn-sm" data-edit="' + escapeHtml(d.id) + '">Edit</button> <button type="button" class="btn-ghost" data-remove="' + escapeHtml(d.id) + '" title="Delete">&times;</button></td></tr>';
    }).join('') : '<tr><td colspan="7" class="table-empty">No cameras recorded yet. Add one so SnapWild can calculate detection rates.</td></tr>';
    renderSpeciesTable();
  }

  function field(id) { return document.getElementById(id); }
  var DEP_FIELDS = ['station', 'camera', 'latitude', 'longitude', 'start', 'end', 'faults', 'habitat', 'treatment', 'dateFormat', 'notes'];

  function editDeployment(d) {
    field('dep-form').dataset.id = d ? d.id : '';
    DEP_FIELDS.forEach(function (f) { field('dep-' + f).value = d ? d[f] : (f === 'dateFormat' ? 'auto' : ''); });
    field('dep-form').hidden = false;
    field('dep-station').focus();
  }

  function setupCameras() {
    field('add-deployment-btn').onclick = function () { editDeployment(null); };
    field('dep-cancel').onclick = function () { field('dep-form').hidden = true; };
    field('dep-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var d = { id: this.dataset.id }, btn = field('dep-save');
      DEP_FIELDS.forEach(function (f) { d[f] = field('dep-' + f).value.trim(); });
      if (!d.station || !d.start) { toast('Station and start date are required', 'error'); return; }
      if (d.faults && SnapStats.parseFaults(d.faults).length !== d.faults.split(';').filter(function (s) { return s.trim(); }).length) { toast('Write faults as 2026-12-05 to 2026-12-08, separated by semicolons', 'error'); return; }
      btn.disabled = true;
      api('saveDeployment', { project: state.currentProject, deployment: d }).then(function (r) {
        field('dep-form').hidden = true;
        setDeployments(r.deployments);
        toast('Camera saved', 'success');
      }).catch(function (err) { toast('Not saved: ' + err.message, 'error'); }).finally(function () { btn.disabled = false; });
    });
    field('deployment-rows').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var d = state.deployments.filter(function (x) { return x.id === (b.dataset.edit || b.dataset.remove); })[0];
      if (b.dataset.edit) { editDeployment(d); return; }
      if (!confirm('Delete the deployment at ' + d.station + '? Its observations stay, but its camera-days no longer count.')) return;
      api('deleteDeployment', { project: state.currentProject, id: d.id }).then(function (r) { setDeployments(r.deployments); }).catch(function (err) { toast('Not deleted: ' + err.message, 'error'); });
    });
    field('species-rows').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, el = f.elements;
      api('saveSpecies', { previous: f.dataset.name, species: { common: el.common.value.trim(), scientific: el.scientific.value.trim(), aliases: el.aliases.value.split(';').map(function (s) { return s.trim(); }).filter(Boolean) } })
        .then(function (r) { state.species = r.species; rebuildRows(); renderCameras(); toast('Species saved', 'success'); })
        .catch(function (err) { toast('Not saved: ' + err.message, 'error'); });
    });
  }

  function setDeployments(list) {
    state.deployments = list;
    rebuildRows();
    updateLocationDatalist();
    renderCameras();
  }

  function renderSpeciesTable() {
    var used = {}, known = {};
    state.observations.forEach(function (o) { if (o.cls === 'animal' && o.species) { used[o.species] = used[o.species] || {}; used[o.species][o.speciesRaw] = true; } });
    state.species.forEach(function (s) { known[s.common] = s; });
    var names = Object.keys(Object.assign({}, used, known)).sort();
    field('species-rows').innerHTML = names.map(function (n) {
      var s = known[n] || { scientific: '', aliases: [] };
      var merged = Object.keys(used[n] || {}).filter(function (x) { return x !== n; });
      return '<form class="species-form" data-name="' + (known[n] ? escapeHtml(n) : '') + '"><input name="common" type="text" aria-label="Common name" value="' + escapeHtml(n) + '"><input name="scientific" type="text" aria-label="Scientific name" placeholder="Scientific name" value="' + escapeHtml(s.scientific) + '">' +
        '<input name="aliases" type="text" aria-label="Also written as" placeholder="Also written as (separate with ;)" value="' + escapeHtml(s.aliases.join('; ')) + '"><button class="btn-secondary btn-sm">Save</button>' + (merged.length ? '<span class="chart-subtitle">Counted together with: ' + escapeHtml(merged.join(', ')) + '</span>' : '') + '</form>';
    }).join('') || '<p class="chart-subtitle">Species appear here once observations are recorded.</p>';
  }

  // ===== Edit a record =====
  function openEdit(o) {
    var modal = field('edit-modal');
    field('edit-date').value = o.date;
    field('edit-time').value = o.time.slice(0, 5);
    field('edit-species').value = SnapStats.isFalse(o) ? (o.cls === 'human' ? 'Human' : 'Empty') : o.speciesRaw;
    field('edit-count').value = o.count || 1;
    field('edit-behavior').innerHTML = field('obs-behavior').innerHTML;
    field('edit-behavior').value = o.behavior;
    field('edit-location').value = o.locationName;
    field('edit-notes').value = SnapStats.isFalse(o) ? SnapStats.plainNotes(o.notes) : o.notes;
    var mates = o.eventId ? state.observations.filter(function (x) { return x.eventId === o.eventId; }).length : 1;
    field('edit-event-row').hidden = mates < 2;
    field('edit-event').checked = true;
    field('edit-event-label').textContent = 'Apply to all ' + mates + ' files of this event (date and time change only for this file)';
    modal.hidden = false;
    field('edit-cancel').onclick = function () { modal.hidden = true; };
    field('edit-form').onsubmit = function (e) {
      e.preventDefault();
      var c = { species: field('edit-species').value.trim(), count: field('edit-count').value, behavior: field('edit-behavior').value, notes: field('edit-notes').value.trim() };
      if (!c.species) { toast('Species is required', 'error'); return; }
      var falseCls = SnapStats.falseType(c.species);
      if (falseCls) c = { cls: falseCls, notes: SnapStats.falseRemark(falseCls, c.notes) };
      else if (o.cls !== 'animal') c.cls = 'animal';
      if (field('edit-location').value.trim() !== o.locationName) c.locationName = field('edit-location').value.trim();
      if (field('edit-date').value !== o.date || field('edit-time').value !== o.time.slice(0, 5)) { c.date = field('edit-date').value; c.time = field('edit-time').value; c.timeSource = 'entered by hand'; }
      api('editEntry', { project: state.currentProject, recordId: o.id, wholeEvent: mates > 1 && field('edit-event').checked, changes: c }).then(function () {
        modal.hidden = true;
        state.dataFetched = false;
        return fetchData();
      }).then(function () { toast('Record updated', 'success'); }).catch(function (err) { toast('Not saved: ' + err.message, 'error'); });
    };
  }

  // ===== Private media previews =====
  var thumbCache = {};

  function getThumbs(ids) {
    var need = ids.filter(function (id, i) { return thumbCache[id] === undefined && ids.indexOf(id) === i; }), jobs = [];
    for (var i = 0; i < need.length; i += 12) jobs.push(need.slice(i, i + 12));
    return jobs.reduce(function (p, batch) {
      return p.then(function () {
        return api('thumbs', { project: state.currentProject, ids: batch }).then(function (r) { batch.forEach(function (id) { thumbCache[id] = r.thumbs[id] || ''; }); });
      });
    }, Promise.resolve()).then(function () {
      var out = {};
      ids.forEach(function (id) { if (thumbCache[id]) out[id] = thumbCache[id]; });
      return out;
    });
  }

  // Drive files are private, so their previews come through the backend as they scroll into view.
  function thumbImg(link, cls, alt) {
    var id = SnapReport.driveId(link), url = id ? '' : getThumbnailUrl(link);
    if (!id && !url) return '';
    return '<img class="' + cls + '" alt="' + escapeHtml(alt) + '" loading="lazy" ' + (id ? 'data-drive="' + escapeHtml(id) + '" src="' + BLANK_IMG + '"' : 'src="' + escapeHtml(url) + '"') + '>';
  }

  var BLANK_IMG = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var wanted = [], wantTimer = null;
  var thumbObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { thumbObserver.unobserve(e.target); wanted.push(e.target); } });
    clearTimeout(wantTimer);
    wantTimer = setTimeout(function () {
      var imgs = wanted.splice(0);
      if (!imgs.length) return;
      getThumbs(imgs.map(function (i) { return i.dataset.drive; })).then(function (t) {
        imgs.forEach(function (i) { if (t[i.dataset.drive]) i.src = t[i.dataset.drive]; else i.classList.add('no-preview'); });
      }).catch(function () { imgs.forEach(function (i) { i.classList.add('no-preview'); }); });
    }, 120);
  }, { rootMargin: '200px' });

  function watchThumbs(container) {
    container.querySelectorAll('img[data-drive]').forEach(function (i) { thumbObserver.observe(i); });
  }

  function isVideoObs(o) { return VIDEO_EXT_RE.test(o.fileName) || isVideoUrl(o.mediaLink); }

})();
