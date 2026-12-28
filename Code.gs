// SnapWild backend. Do not paste this file on its own: run `node tools/build-backend.js`
// and paste backend/SnapWild-backend.gs, which also contains the shared statistics and report code.

var HEADERS = ['Date', 'Time', 'Species', 'Count', 'Behavior', 'Feeding On', 'Latitude', 'Longitude', 'Location Name', 'Media Link', 'Notes', 'Timestamp', 'Featured'];
var SYSTEM_HEADERS = ['Record ID', 'Deployment ID', 'Event ID', 'File Name', 'File Key', 'Time Source', 'Class'];
var ALL_HEADERS = HEADERS.concat(SYSTEM_HEADERS);
var ENTRY_KEYS = {
  'Date': 'date', 'Time': 'time', 'Species': 'species', 'Behavior': 'behavior', 'Feeding On': 'feedingOn',
  'Latitude': 'latitude', 'Longitude': 'longitude', 'Location Name': 'locationName', 'Media Link': 'mediaLink', 'Notes': 'notes',
  'Record ID': 'recordId', 'Deployment ID': 'deploymentId', 'Event ID': 'eventId', 'File Name': 'fileName', 'File Key': 'fileKey',
  'Time Source': 'timeSource', 'Class': 'cls'
};
var CLASSES = ['animal', 'empty', 'human', 'unidentified'];
var SYSTEM_SHEETS = ['AUTO EMAILS', 'Projects'];
var DRIVE_ROOT_ID = '1tmK2SCehuJj2resEe3HJlXT4PL9Qm71V';
var MAX_RECIPIENTS = 10;
var CHART_JS = {
  url: 'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js',
  sha256: '206b6e8bb00fc7bba2c7ee80ca41db3e9e05ba7be0aa35abeba9cfd5357f5d0e'
};

// ===== Run these from the Apps Script editor =====

// Run once after pasting a new version. Creates the team passcode, adds record IDs and starts the email timer.
function setupSnapWild() {
  var props = PropertiesService.getScriptProperties();
  var code = props.getProperty('TEAM_PASSCODE');
  if (!code) {
    code = Utilities.getUuid().replace(/-/g, '').slice(0, 16).replace(/(.{4})(?=.)/g, '$1-');
    props.setProperty('TEAM_PASSCODE', code);
  }
  projectSheets_().forEach(function (s) { ensureColumns_(s); });
  ensureTrigger_();
  Logger.log('Team passcode: ' + code);
}

// Run when uploads fail with a permission error. Tick every box Google shows. Uploads nothing.
function allowAccess() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  need_(res.getResponseCode() === 200, 'Google Drive refused: ' + driveReason_(res));
  Logger.log('All permissions are working. Uploads can start.');
}

function driveReason_(res) {
  var text = res.getContentText();
  try { text = JSON.parse(text).error.message; } catch (e) { /* not JSON */ }
  return res.getResponseCode() + ' ' + String(text).slice(0, 200);
}

// Run to replace a passcode that has been shared too widely. Everyone must then enter the new one.
function changePasscode() {
  PropertiesService.getScriptProperties().deleteProperty('TEAM_PASSCODE');
  setupSnapWild();
}

// Counts media files that anyone with the link can still open. Changes nothing.
function countSharedMedia() {
  Logger.log(eachSharedFile_(function () {}) + ' media file(s) are open to anyone with the link.');
}

// Makes those files private. Links already sent to people outside the Drive folder stop working.
function makeSharedMediaPrivate() {
  var n = eachSharedFile_(function (file) { file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW); });
  Logger.log(n + ' media file(s) made private. Run again if the script timed out.');
}

function eachSharedFile_(fn) {
  var n = 0;
  projectSheets_().forEach(function (sheet) {
    mediaIds_(sheet).forEach(function (id) {
      try {
        var file = DriveApp.getFileById(id);
        var access = file.getSharingAccess();
        if (access === DriveApp.Access.ANYONE_WITH_LINK || access === DriveApp.Access.ANYONE) { fn(file); n++; }
      } catch (e) { Logger.log('Skipped ' + id + ': ' + e); }
    });
  });
  return n;
}

// ===== Web entry points =====

function doGet() {
  return respond_({ status: 'error', code: 'POST_ONLY', message: 'This SnapWild backend only answers the SnapWild app.' });
}

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var code = PropertiesService.getScriptProperties().getProperty('TEAM_PASSCODE');
    if (!code) return respond_({ status: 'error', code: 'SETUP', message: 'Run setupSnapWild in the Apps Script editor first.' });
    if (typeof d.key !== 'string' || d.key.trim().toLowerCase() !== code.toLowerCase()) {
      return respond_({ status: 'error', code: 'AUTH', message: 'The team passcode is missing or wrong.' });
    }
    var handler = Object.prototype.hasOwnProperty.call(ACTIONS, d.action) ? ACTIONS[d.action] : null;
    if (!handler) return respond_({ status: 'error', message: 'Unknown action' });
    var result = handler(d) || {};
    result.status = 'success';
    return respond_(result);
  } catch (err) {
    return respond_({ status: 'error', message: err.message || String(err) });
  }
}

var ACTIONS = {
  projects: function () { return { projects: getProjects_() }; },
  createProject: createProject_,
  read: readProject_,
  addField: addField_,
  removeField: removeField_,
  addEntries: function (d) { return addEntries_(d.project, d.entries); },
  editEntry: editEntry_,
  deleteEntry: deleteEntry_,
  uploadSmall: uploadSmall_,
  startUpload: startUpload_,
  uploadChunk: uploadChunk_,
  finishUpload: finishUpload_,
  thumbs: thumbs_,
  saveDeployment: saveDeployment_,
  deleteDeployment: deleteDeployment_,
  saveSpecies: saveSpecies_,
  deleteSpecies: deleteSpecies_,
  getEmailSettings: getEmailSettings_,
  saveEmailSettings: saveEmailSettings_,
  saveEmailList: saveEmailSettings_,
  saveSchedules: saveEmailSettings_,
  previewReport: previewReport_,
  sendReport: sendReportNow_
};

function respond_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function need_(ok, message) { if (!ok) throw new Error(message); }

function locked_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var out = fn();
    SpreadsheetApp.flush();
    return out;
  } finally { lock.releaseLock(); }
}

function book_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function zone_() { return book_().getSpreadsheetTimeZone(); }

// Text starting with = + - @ would run as a formula; a leading apostrophe stores it as text.
function cell_(val, max) {
  if (val === null || val === undefined) return '';
  var s = String(val).trim().slice(0, max || 1000);
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) return "'" + s;
  return s;
}

// ===== Projects =====

function isProject_(name) { return !!name && name.charAt(0) !== '_' && SYSTEM_SHEETS.indexOf(name) === -1; }
function projectSheets_() { return book_().getSheets().filter(function (s) { return isProject_(s.getName()); }); }

function projectSheet_(name) {
  var sheet = isProject_(name) ? book_().getSheetByName(name) : null;
  need_(sheet, 'Project not found');
  return sheet;
}

function systemSheet_(name, headers) {
  var sheet = book_().getSheetByName(name);
  if (!sheet) {
    sheet = book_().insertSheet(name);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function rows_(sheet, width) {
  var last = sheet.getLastRow();
  return last > 1 ? sheet.getRange(2, 1, last - 1, width).getValues() : [];
}

function getProjects_() {
  return projectSheets_().map(function (s) { return { name: s.getName(), entries: Math.max(0, s.getLastRow() - 1) }; });
}

function createProject_(d) {
  var name = String(d.name || '').trim();
  need_(name && name.length <= 80, 'Project name is required');
  need_(!/['*?\/\\\[\]:]/.test(name), "Name cannot contain ' * ? / \\ [ ] :");
  need_(isProject_(name), 'That name is reserved');
  return locked_(function () {
    need_(!book_().getSheetByName(name), 'Project already exists');
    var sheet = systemSheet_(name, ALL_HEADERS);
    systemSheet_('_PROJECTS', ['Project Name', 'Created Date', 'Status'])
      .appendRow([cell_(name), Utilities.formatDate(new Date(), zone_(), 'yyyy-MM-dd'), 'Active']);
    return { name: sheet.getName() };
  });
}

function headers_(sheet) {
  var n = sheet.getLastColumn();
  return n ? sheet.getRange(1, 1, 1, n).getValues()[0].map(String) : [];
}

// Adds missing columns, and gives every row a unique ID including rows typed straight into the sheet.
function ensureColumns_(sheet) {
  var headers = headers_(sheet);
  var missing = ALL_HEADERS.filter(function (h) { return headers.indexOf(h) === -1; });
  if (missing.length) {
    if (sheet.getMaxColumns() < headers.length + missing.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length + missing.length - sheet.getMaxColumns());
    }
    sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    headers = headers.concat(missing);
  }
  var last = sheet.getLastRow();
  if (last < 2) return headers;
  var range = sheet.getRange(2, headers.indexOf('Record ID') + 1, last - 1, 1);
  var ids = range.getValues(), seen = {}, changed = false;
  ids.forEach(function (r) {
    if (!r[0] || seen[r[0]]) { r[0] = Utilities.getUuid(); changed = true; }
    seen[r[0]] = true;
  });
  if (changed) range.setValues(ids);
  return headers;
}

function customFields_(headers) {
  return headers.filter(function (h) { return h && ALL_HEADERS.indexOf(h) === -1; });
}

function readRows_(sheet) {
  var headers = locked_(function () { return ensureColumns_(sheet); });
  var tz = zone_(), out = [];
  rows_(sheet, headers.length).forEach(function (r) {
    if (!r[0] && !r[2] && !r[headers.indexOf('Class')]) return;
    var row = {};
    headers.forEach(function (h, j) {
      if (h) row[h] = r[j] instanceof Date ? Utilities.formatDate(r[j], tz, "yyyy-MM-dd'T'HH:mm:ss") : r[j];
    });
    out.push(row);
  });
  return { headers: headers, rows: out };
}

function readProject_(d) {
  var r = readRows_(projectSheet_(d.project));
  return { data: r.rows, customFields: customFields_(r.headers), deployments: deployments_(d.project), species: species_() };
}

function addField_(d) {
  var name = String(d.fieldName || '').trim().replace(/^[=+\-@]+/, '').slice(0, 40);
  need_(name, 'Field name is required');
  return locked_(function () {
    var sheet = projectSheet_(d.project), headers = ensureColumns_(sheet);
    need_(!headers.some(function (h) { return h.toLowerCase() === name.toLowerCase(); }), 'Field "' + name + '" already exists');
    if (sheet.getMaxColumns() <= headers.length) sheet.insertColumnAfter(sheet.getMaxColumns());
    sheet.getRange(1, headers.length + 1).setValue(name).setFontWeight('bold');
    return { name: name };
  });
}

function removeField_(d) {
  need_(ALL_HEADERS.indexOf(d.fieldName) === -1, 'Cannot remove a standard field');
  return locked_(function () {
    var sheet = projectSheet_(d.project), i = headers_(sheet).indexOf(d.fieldName);
    need_(i >= 0, 'Field not found');
    sheet.deleteColumn(i + 1);
  });
}

// ===== Records =====

function checkEntry_(e) {
  need_(e && /^[\w-]{8,64}$/.test(e.recordId || ''), 'Record ID is missing');
  need_(!e.date || SnapStats.normalizeDate(e.date), 'Date is not valid');
  need_(!e.time || SnapStats.normalizeTime(e.time), 'Time is not valid');
  need_(CLASSES.indexOf(e.cls || 'animal') >= 0, 'Class is not valid');
  need_((e.cls || 'animal') !== 'animal' || (e.species && e.date), 'Species and date are required');
  need_(!e.mediaLink || SnapReport.safeUrl(e.mediaLink), 'Media link must start with http:// or https://');
}

function entryRow_(headers, e) {
  return headers.map(function (h) {
    if (h === 'Count') { var n = parseInt(e.count, 10); return isNaN(n) ? ((e.cls || 'animal') === 'animal' ? 1 : 0) : n; }
    if (h === 'Timestamp') return new Date().toISOString();
    if (h === 'Featured') return e.featured ? 'Yes' : '';
    if (h === 'Class') return e.cls || 'animal';
    if (h === 'Date') return SnapStats.normalizeDate(e.date);
    if (h === 'Time') return SnapStats.normalizeTime(e.time);
    if (ENTRY_KEYS[h]) return cell_(e[ENTRY_KEYS[h]]);
    return cell_((e.customFields || {})[h]);
  });
}

// Safe to repeat: an entry whose record ID is already stored is reported as saved, not written twice.
function addEntries_(project, entries) {
  need_(entries && entries.length && entries.length <= 200, 'Between 1 and 200 entries are required');
  entries.forEach(checkEntry_);
  return locked_(function () {
    var sheet = projectSheet_(project), headers = ensureColumns_(sheet);
    var last = sheet.getLastRow(), have = known_(sheet, headers), rows = [], duplicates = 0;
    entries.forEach(function (e) {
      if (have.ids[e.recordId]) return;
      have.ids[e.recordId] = true;
      // Two people can import the same card at the same time.
      if (e.fileKey && have.files[e.fileKey]) { duplicates++; return; }
      have.files[e.fileKey] = true;
      rows.push(entryRow_(headers, e));
    });
    if (rows.length) {
      if (sheet.getMaxRows() < last + rows.length) sheet.insertRowsAfter(sheet.getMaxRows(), last + rows.length - sheet.getMaxRows());
      sheet.getRange(last + 1, 1, rows.length, headers.length).setValues(rows);
    }
    return { saved: entries.map(function (e) { return e.recordId; }), duplicates: duplicates };
  });
}

function findRow_(sheet, headers, id) {
  need_(id, 'Record ID is missing');
  var last = sheet.getLastRow();
  var ids = last > 1 ? sheet.getRange(2, headers.indexOf('Record ID') + 1, last - 1, 1).getValues() : [];
  for (var i = 0; i < ids.length; i++) if (ids[i][0] === id) return i + 2;
  throw new Error('That record no longer exists. Refresh and try again.');
}

function deleteEntry_(d) {
  return locked_(function () {
    var sheet = projectSheet_(d.project), headers = headers_(sheet), row = findRow_(sheet, headers, d.recordId);
    var values = sheet.getRange(row, 1, 1, headers.length).getDisplayValues()[0], kept = {};
    headers.forEach(function (h, i) { if (values[i]) kept[h] = values[i]; });
    systemSheet_('_deleted', ['Deleted At', 'Project', 'Record']).appendRow([new Date().toISOString(), cell_(d.project), JSON.stringify(kept)]);
    sheet.deleteRow(row);
  });
}

function editEntry_(d) {
  return locked_(function () {
    var sheet = projectSheet_(d.project), headers = headers_(sheet), row = findRow_(sheet, headers, d.recordId), e = d.changes || {};
    need_(e.date === undefined || SnapStats.normalizeDate(e.date), 'Date is not valid');
    need_(!e.time || SnapStats.normalizeTime(e.time), 'Time is not valid');
    need_(e.species === undefined || String(e.species).trim(), 'Species is required');
    need_(e.cls === undefined || CLASSES.indexOf(e.cls) >= 0, 'Class is not valid');
    var rows = [row], eventCol = headers.indexOf('Event ID'), event = sheet.getRange(row, eventCol + 1).getValue();
    if (d.wholeEvent && event) {
      rows_(sheet, headers.length).forEach(function (r, i) { if (r[eventCol] === event && i + 2 !== row) rows.push(i + 2); });
    }
    var isFalse = e.cls === 'empty' || e.cls === 'human';
    if (isFalse) e = Object.assign({}, e, { species: '', count: 0, behavior: '' });
    ['date', 'time', 'timeSource', 'species', 'count', 'behavior', 'locationName', 'notes', 'cls'].forEach(function (k, i) {
      if (e[k] === undefined) return;
      var h = k === 'count' ? 'Count' : Object.keys(ENTRY_KEYS).filter(function (x) { return ENTRY_KEYS[x] === k; })[0];
      var value = k === 'count' ? (isFalse ? 0 : Math.max(1, parseInt(e[k], 10) || 1)) : cell_(e[k]);
      (i < 3 ? [row] : rows).forEach(function (n) {
        // A record moved to another place must not keep the old camera or its coordinates.
        if (k === 'locationName' && String(sheet.getRange(n, headers.indexOf(h) + 1).getValue()) !== String(e[k]).trim()) {
          ['Deployment ID', 'Latitude', 'Longitude'].forEach(function (x) { sheet.getRange(n, headers.indexOf(x) + 1).setValue(''); });
        }
        sheet.getRange(n, headers.indexOf(h) + 1).setValue(value);
      });
    });
  });
}

// ===== Media =====

function folder_(parent, name) {
  name = String(name).replace(/[\/\\]/g, '-').trim() || 'Unsorted';
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function mediaFolder_(project, e, mime) {
  projectSheet_(project);
  return locked_(function () {
    var root = folder_(DriveApp.getFolderById(DRIVE_ROOT_ID), project);
    var label = (e.cls || 'animal') === 'animal' ? e.species : e.cls;
    return folder_(folder_(folder_(root, e.date), label), mime.indexOf('image/') === 0 ? 'Images' : 'Videos');
  });
}

function mime_(m) { return /^(image|video)\/[\w.+-]+$/.test(m || '') ? m : 'application/octet-stream'; }

function known_(sheet, headers) {
  var last = sheet.getLastRow(), out = { ids: {}, files: {} };
  if (last < 2) return out;
  [['Record ID', out.ids], ['File Key', out.files]].forEach(function (c) {
    var i = headers.indexOf(c[0]);
    if (i >= 0) sheet.getRange(2, i + 1, last - 1, 1).getValues().forEach(function (r) { if (r[0]) c[1][r[0]] = true; });
  });
  return out;
}

// Returns an answer when nothing needs uploading, because the record or the same file is already stored.
function already_(project, e) {
  var sheet = projectSheet_(project), have = known_(sheet, headers_(sheet));
  if (have.ids[e.recordId]) return { saved: [e.recordId], duplicates: 0 };
  return e.fileKey && have.files[e.fileKey] ? { saved: [e.recordId], duplicates: 1 } : null;
}

function uploadSmall_(d) {
  var e = d.entry;
  checkEntry_(e);
  var done = already_(d.project, e);
  if (done) return done;
  var mime = mime_(d.mimeType), folder = mediaFolder_(d.project, e, mime);
  // The name contains the record ID, so a retry finds the file from the first attempt.
  var existing = folder.getFilesByName(e.fileName);
  var file = existing.hasNext() ? existing.next() : folder.createFile(Utilities.newBlob(Utilities.base64Decode(d.fileData), mime, e.fileName));
  e.mediaLink = file.getUrl();
  return addEntries_(d.project, [e]);
}

function upload_(id, value) {
  var props = PropertiesService.getScriptProperties(), key = 'up_' + id;
  if (value === null) { props.deleteProperty(key); return null; }
  if (value) { props.setProperty(key, JSON.stringify(value)); return value; }
  var v = props.getProperty(key);
  return v ? JSON.parse(v) : null;
}

function drivePut_(up, headers, bytes) {
  var opts = { method: 'put', headers: headers, muteHttpExceptions: true, followRedirects: false };
  if (bytes) { opts.payload = bytes; opts.contentType = up.mime; }
  var res = UrlFetchApp.fetch(up.uri, opts), code = res.getResponseCode();
  if (code === 200 || code === 201) return { fileId: JSON.parse(res.getContentText()).id };
  if (code === 308) {
    var h = res.getHeaders(), m = String(h.Range || h.range || '').match(/-(\d+)$/);
    return { offset: m ? +m[1] + 1 : 0 };
  }
  return { gone: code === 404 || code === 410, error: 'Drive refused the upload: ' + driveReason_(res) };
}

// The Drive upload address stays on the server; the app only ever sees how many bytes have arrived.
function startUpload_(d) {
  var e = d.entry;
  checkEntry_(e);
  need_(d.size > 0, 'File is empty');
  var done = already_(d.project, e);
  if (done) return done;
  purgeUploads_();
  var up = upload_(e.recordId);
  if (up && up.fileId) return { complete: true };
  if (up && up.size === d.size) {
    var state = drivePut_(up, { 'Content-Range': 'bytes */' + up.size });
    if (state.fileId) { up.fileId = state.fileId; upload_(e.recordId, up); return { complete: true }; }
    if (state.offset !== undefined) return { offset: state.offset };
  }
  var mime = mime_(d.mimeType), folder = mediaFolder_(d.project, e, mime);
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(d.size) },
    payload: JSON.stringify({ name: e.fileName, parents: [folder.getId()] })
  });
  need_(res.getResponseCode() === 200, 'Could not start the Drive upload: ' + driveReason_(res));
  var h = res.getHeaders();
  upload_(e.recordId, { uri: h.Location || h.location, size: d.size, mime: mime, at: Date.now() });
  return { offset: 0 };
}

function uploadChunk_(d) {
  var up = upload_(d.recordId);
  need_(up, 'Upload session not found');
  if (up.fileId) return { complete: true };
  var bytes = Utilities.base64Decode(d.data);
  var r = drivePut_(up, { 'Content-Range': 'bytes ' + d.offset + '-' + (d.offset + bytes.length - 1) + '/' + up.size }, bytes);
  if (r.fileId) { up.fileId = r.fileId; upload_(d.recordId, up); return { complete: true }; }
  if (r.gone) upload_(d.recordId, null);
  need_(!r.error, r.error);
  return { offset: r.offset };
}

function finishUpload_(d) {
  var e = d.entry;
  checkEntry_(e);
  var done = already_(d.project, e);
  if (done) { upload_(e.recordId, null); return done; }
  var up = upload_(e.recordId);
  need_(up && up.fileId, 'The file has not finished uploading');
  e.mediaLink = DriveApp.getFileById(up.fileId).getUrl();
  var out = addEntries_(d.project, [e]);
  upload_(e.recordId, null);
  return out;
}

// Drive drops unfinished uploads after a week.
function purgeUploads_() {
  var props = PropertiesService.getScriptProperties(), all = props.getProperties();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('up_') === 0 && Date.now() - (JSON.parse(all[k]).at || 0) > 7 * 86400000) props.deleteProperty(k);
  });
}

function mediaIds_(sheet) {
  var headers = headers_(sheet), col = headers.indexOf('Media Link') + 1, last = sheet.getLastRow();
  if (!col || last < 2) return [];
  return sheet.getRange(2, col, last - 1, 1).getValues().map(function (r) { return SnapReport.driveId(r[0]); }).filter(Boolean);
}

function thumbnail_(id) {
  var cache = CacheService.getScriptCache(), hit = cache.get('th_' + id);
  if (hit) return hit;
  try {
    var blob = DriveApp.getFileById(id).getThumbnail();
    if (!blob) return '';
    var uri = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
    if (uri.length < 95000) cache.put('th_' + id, uri, 21600);
    return uri;
  } catch (e) { return ''; }
}

// Only files recorded in the project can be previewed.
function thumbs_(d) {
  var allowed = {}, out = {};
  mediaIds_(projectSheet_(d.project)).forEach(function (id) { allowed[id] = true; });
  (d.ids || []).slice(0, 12).forEach(function (id) { if (allowed[id]) out[id] = thumbnail_(id); });
  return { thumbs: out };
}

// ===== Camera deployments and species =====

var DEPLOYMENT_HEADERS = ['Deployment ID', 'Project', 'Station', 'Latitude', 'Longitude', 'Camera', 'Start', 'End', 'Faults', 'Habitat', 'Treatment', 'Date Format', 'Notes'];
var DEPLOYMENT_KEYS = ['id', 'project', 'station', 'latitude', 'longitude', 'camera', 'start', 'end', 'faults', 'habitat', 'treatment', 'dateFormat', 'notes'];
function deploymentSheet_() { return systemSheet_('_deployments', DEPLOYMENT_HEADERS); }

function deployments_(project) {
  var tz = zone_();
  return rows_(deploymentSheet_(), DEPLOYMENT_HEADERS.length).filter(function (r) { return r[1] === project; }).map(function (r) {
    var o = {};
    DEPLOYMENT_KEYS.forEach(function (k, i) { o[k] = r[i] instanceof Date ? Utilities.formatDate(r[i], tz, 'yyyy-MM-dd') : (typeof r[i] === 'number' ? r[i] : String(r[i])); });
    return o;
  });
}

function upsert_(sheet, id, row) {
  var i = rows_(sheet, 1).map(function (r) { return r[0]; }).indexOf(id);
  if (i >= 0) sheet.getRange(i + 2, 1, 1, row.length).setValues([row]);
  else sheet.appendRow(row);
}

function removeRow_(sheet, id) {
  var i = rows_(sheet, 1).map(function (r) { return r[0]; }).indexOf(id);
  if (i >= 0) sheet.deleteRow(i + 2);
}

function saveDeployment_(d) {
  projectSheet_(d.project);
  var x = d.deployment || {};
  need_(String(x.station || '').trim(), 'Station name is required');
  need_(SnapStats.normalizeDate(x.start), 'Start date is required');
  need_(!x.end || SnapStats.normalizeDate(x.end) >= SnapStats.normalizeDate(x.start), 'End date is before the start date');
  var lat = x.latitude === '' || x.latitude === undefined ? '' : Number(x.latitude), lng = x.longitude === '' || x.longitude === undefined ? '' : Number(x.longitude);
  need_((lat === '') === (lng === ''), 'Enter both latitude and longitude, or neither');
  need_(lat === '' || (Math.abs(lat) <= 90 && Math.abs(lng) <= 180), 'Coordinates are not valid');
  x.id = x.id || Utilities.getUuid(); x.project = d.project; x.latitude = lat; x.longitude = lng;
  return locked_(function () {
    upsert_(deploymentSheet_(), x.id, DEPLOYMENT_KEYS.map(function (k) { return typeof x[k] === 'number' ? x[k] : cell_(x[k]); }));
    return { deployments: deployments_(d.project) };
  });
}

function deleteDeployment_(d) {
  return locked_(function () {
    need_(deployments_(d.project).some(function (x) { return x.id === d.id; }), 'Deployment not found');
    removeRow_(deploymentSheet_(), d.id);
    return { deployments: deployments_(d.project) };
  });
}

function speciesSheet_() { return systemSheet_('_species', ['Common Name', 'Scientific Name', 'Also Written As']); }
function species_() {
  return rows_(speciesSheet_(), 3).filter(function (r) { return r[0]; }).map(function (r) {
    return { common: String(r[0]), scientific: String(r[1]), aliases: String(r[2]).split(';').map(function (s) { return s.trim(); }).filter(Boolean) };
  });
}

function saveSpecies_(d) {
  var s = d.species || {}, name = String(s.common || '').trim();
  need_(name, 'Common name is required');
  return locked_(function () {
    if (d.previous && d.previous !== name) removeRow_(speciesSheet_(), d.previous);
    upsert_(speciesSheet_(), name, [cell_(name), cell_(s.scientific), cell_((s.aliases || []).join('; '))]);
    return { species: species_() };
  });
}

function deleteSpecies_(d) {
  return locked_(function () { removeRow_(speciesSheet_(), d.common); return { species: species_() }; });
}

// ===== Email =====

var AUTO_HEADERS = ['Project', 'Schedule Type', 'Email Recipients', 'Weekday', 'Day of Month', 'Month', 'Send Time', 'Last Sent'];
var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var TYPES = ['weekly', 'monthly', 'yearly'];
var CATCH_UP_DAYS = 3;
var MAX_TRIES = 12;
var SITE_URL = 'https://thimmaiah-liana.github.io/CAMERA-TRAP-IMAGE-PROCESSING/';
function autoSheet_() { return systemSheet_('AUTO EMAILS', AUTO_HEADERS); }
function title_(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function schedules_() {
  var sheet = autoSheet_(), last = sheet.getLastRow();
  if (last < 2) return [];
  // Display values: Sheets turns a typed "08:00" into a date object.
  return sheet.getRange(2, 1, last - 1, AUTO_HEADERS.length).getDisplayValues().map(function (r, i) {
    var t = SnapStats.normalizeTime(r[6]) || '08:00';
    return { row: i + 2, project: r[0], type: r[1].toLowerCase(), emails: parseEmails_(r[2]), dayOfWeek: Math.max(0, WEEKDAYS.indexOf(r[3])),
      dayOfMonth: parseInt(r[4], 10) || 1, month: Math.max(0, MONTHS.indexOf(r[5])) + 1, hour: +t.slice(0, 2), minute: +t.slice(3, 5), lastSent: r[7] };
  });
}

function parseEmails_(v) {
  return (Array.isArray(v) ? v : String(v || '').split(/[,;]/)).map(function (s) { return String(s).trim(); }).filter(Boolean);
}

function configSheet_() { return systemSheet_('_config', ['Project', 'Key', 'Value']); }
function getConfig_(project, key) {
  var hit = rows_(configSheet_(), 3).filter(function (r) { return r[0] === project && r[1] === key; })[0];
  return hit ? String(hit[2]) : '';
}

function setConfig_(project, key, value) {
  var sheet = configSheet_(), i = -1;
  rows_(sheet, 2).forEach(function (r, n) { if (r[0] === project && r[1] === key) i = n + 2; });
  if (i > 0) sheet.getRange(i, 3).setValue(value); else sheet.appendRow([project, key, value]);
}

function emailList_(project) { return parseEmails_(getConfig_(project, 'emailList')); }

function emailOptions_(project) {
  var o = {};
  try { o = JSON.parse(getConfig_(project, 'emailOptions') || '{}'); } catch (e) { /* use the defaults */ }
  return { covers: o.covers === 'all' ? 'all' : 'period', skipEmpty: o.skipEmpty === true };
}

var LOG_HEADERS = ['Time', 'Project', 'Report', 'Period', 'Recipients', 'Status', 'Detail'];
function logSheet_() { return systemSheet_('_email_log', LOG_HEADERS); }

function logEmail_(project, report, period, count, status, detail) {
  locked_(function () {
    var sheet = logSheet_();
    sheet.appendRow(["'" + new Date().toISOString(), project, report, cell_(period), count, status, cell_(detail, 300)]);
    if (sheet.getLastRow() > 501) sheet.deleteRow(2);
  });
}

function emailLog_(project) {
  return rows_(logSheet_(), LOG_HEADERS.length).filter(function (r) { return r[1] === project; }).map(function (r) {
    return { time: String(r[0]), report: r[2], period: String(r[3]), recipients: r[4], status: r[5], detail: String(r[6]) };
  }).reverse();
}

function getEmailSettings_(d) {
  projectSheet_(d.project);
  var out = {}, now = clock_(), options = emailOptions_(d.project);
  schedules_().forEach(function (s) {
    if (s.project !== d.project || TYPES.indexOf(s.type) < 0) return;
    s.next = nextDue_(s, now);
    s.nextPeriod = s.next ? reportPeriod_(s.type, s.next, options).label : '';
    out[s.type] = s;
  });
  return { emails: emailList_(d.project), options: options, schedules: out, log: emailLog_(d.project).slice(0, 5), zone: zone_() };
}

// Saves whichever of emails, schedules and options were sent.
function saveEmailSettings_(d) {
  projectSheet_(d.project);
  var emails = d.emails === undefined ? null : parseEmails_(d.emails);
  if (emails) {
    need_(emails.length <= MAX_RECIPIENTS, 'At most ' + MAX_RECIPIENTS + ' recipients are allowed');
    emails.forEach(function (e) { need_(/^[^\s@,;=]+@[^\s@,;]+\.[^\s@,;]+$/.test(e), 'Invalid email: ' + e); });
  }
  var schedules = d.schedules ? TYPES.map(function (t) { return checkSchedule_(t, d.schedules[t]); }) : null;
  locked_(function () {
    if (emails) {
      setConfig_(d.project, 'emailList', emails.join(', '));
      schedules_().forEach(function (s) { if (s.project === d.project) autoSheet_().getRange(s.row, 3).setValue(emails.join(', ')); });
    }
    if (d.options) setConfig_(d.project, 'emailOptions', JSON.stringify({ covers: d.options.covers === 'all' ? 'all' : 'period', skipEmpty: d.options.skipEmpty === true }));
    if (schedules) {
      writeSchedules_(d.project, schedules);
      ensureTrigger_();
    }
  });
  return getEmailSettings_(d);
}

function checkSchedule_(type, s) {
  if (!s) return null;
  s = { type: type, dayOfWeek: +s.dayOfWeek || 0, dayOfMonth: +s.dayOfMonth || 1, month: +s.month || 1, hour: +s.hour || 0, minute: +s.minute || 0 };
  need_(s.dayOfWeek >= 0 && s.dayOfWeek < 7 && s.dayOfMonth >= 1 && s.dayOfMonth <= 31 && s.month >= 1 && s.month <= 12 && s.hour >= 0 && s.hour < 24 && s.minute >= 0 && s.minute < 60, 'Schedule is not valid');
  return s;
}

function writeSchedules_(project, wanted) {
  var sheet = autoSheet_(), now = clock_(), emails = emailList_(project).join(', '), old = {};
  schedules_().filter(function (s) { return s.project === project; }).reverse().forEach(function (s) { old[s.type] = s; sheet.deleteRow(s.row); });
  TYPES.forEach(function (type) {
    var s = wanted[TYPES.indexOf(type)], was = old[type];
    if (!s) return;
    var same = was && was.hour === s.hour && was.minute === s.minute && (type === 'weekly' ? was.dayOfWeek === s.dayOfWeek : was.dayOfMonth === s.dayOfMonth) && (type !== 'yearly' || was.month === s.month);
    // A new or changed schedule starts from its next date; an unchanged one keeps any report still owed.
    var handled = same ? was.lastSent : lastDue_(s, now) || shiftDate_(now.date, -1);
    sheet.appendRow([project, title_(type), emails, type === 'weekly' ? WEEKDAYS[s.dayOfWeek] : '',
      type === 'weekly' ? '' : s.dayOfMonth, type === 'yearly' ? MONTHS[s.month - 1] : '',
      "'" + ('0' + s.hour).slice(-2) + ':' + ('0' + s.minute).slice(-2), handled ? "'" + handled : '']);
  });
}

function clock_() {
  var p = Utilities.formatDate(new Date(), zone_(), 'yyyy-MM-dd|H|m').split('|');
  return { date: p[0], minutes: +p[1] * 60 + +p[2] };
}

function shiftDate_(date, days) { return SnapStats.dayString(SnapStats.dayNumber(date) + days); }
function niceDate_(date) { return +date.slice(8) + ' ' + MONTHS[+date.slice(5, 7) - 1].slice(0, 3) + ' ' + date.slice(0, 4); }

function dueOn_(s, date) {
  var y = +date.slice(0, 4), m = +date.slice(5, 7), day = +date.slice(8);
  if (s.type === 'weekly') return new Date(Date.UTC(y, m - 1, day)).getUTCDay() === s.dayOfWeek;
  // Shorter months send on their last day.
  if (Math.min(s.dayOfMonth, new Date(Date.UTC(y, m, 0)).getUTCDate()) !== day) return false;
  return s.type === 'monthly' || (s.type === 'yearly' && s.month === m);
}

// The most recent date this report should have gone out, looking back a few days for missed ones.
function lastDue_(s, now) {
  for (var k = 0; k <= CATCH_UP_DAYS; k++) {
    var date = shiftDate_(now.date, -k);
    if (dueOn_(s, date) && (k || now.minutes >= s.hour * 60 + s.minute)) return date;
  }
  return '';
}

function owed_(s, now) {
  var due = lastDue_(s, now);
  return due && (s.lastSent ? s.lastSent < due : due === now.date) ? due : '';
}

function nextDue_(s, now) {
  if (owed_(s, now)) return now.date;
  for (var k = 0; k <= 366; k++) {
    var date = shiftDate_(now.date, k);
    if (dueOn_(s, date) && (k || now.minutes < s.hour * 60 + s.minute)) return date;
  }
  return '';
}

// Always worked out from the date the report was due, so a late email still covers the right days.
function period_(type, due) {
  if (type === 'weekly') { var a = shiftDate_(due, -7), b = shiftDate_(due, -1); return { from: a, to: b, label: niceDate_(a) + ' to ' + niceDate_(b) }; }
  if (type === 'monthly') {
    var end = shiftDate_(due.slice(0, 8) + '01', -1);
    return { from: end.slice(0, 8) + '01', to: end, label: MONTHS[+end.slice(5, 7) - 1] + ' ' + end.slice(0, 4) };
  }
  var y = +due.slice(0, 4) - 1;
  return { from: y + '-01-01', to: y + '-12-31', label: String(y) };
}

function reportPeriod_(type, due, options) {
  if (options.covers !== 'all') return period_(type, due);
  var to = shiftDate_(due, -1);
  return { from: '', to: to, label: 'All records to ' + niceDate_(to) };
}

// Timer entry point, every hour.
function runScheduledReport() {
  var lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return;
  var failures = [];
  try {
    var now = clock_();
    schedules_().forEach(function (s) {
      if (TYPES.indexOf(s.type) < 0 || !s.emails.length || !isProject_(s.project) || !book_().getSheetByName(s.project)) return;
      var due = owed_(s, now);
      if (!due) return;
      try { sendScheduled_(s, due); } catch (e) { failures.push(s.project + ' (' + s.type + '): ' + (e.message || e)); }
    });
  } finally { lock.releaseLock(); }
  // Failing here makes Google email the account that owns the script.
  if (failures.length) throw new Error('SnapWild reports not sent. ' + failures.join('; '));
}

function sendScheduled_(s, due) {
  var props = PropertiesService.getScriptProperties(), key = 'mail_' + s.type + '_' + s.project;
  var state = JSON.parse(props.getProperty(key) || '{}');
  if (state.due !== due) state = { due: due, done: [], tries: 0 };
  state.tries++;
  var save = function () { props.setProperty(key, JSON.stringify(state)); };
  save();
  var options = emailOptions_(s.project), period = reportPeriod_(s.type, due, options), report = title_(s.type);
  try {
    var previous = options.covers === 'all' ? null : period_(s.type, period.from);
    var c = composeReport_(s.project, period, { previous: previous, since: lastSentTime_(s.project, report) });
    if (c.empty && options.skipEmpty) {
      finishDue_(s, due);
      logEmail_(s.project, report, period.label, 0, 'Skipped', 'No records in this period');
    } else {
      var bad = deliver_(c.mail, s.emails.filter(function (e) { return state.done.indexOf(e) < 0; }), function (e) { state.done.push(e); save(); });
      if (bad.length) throw new Error('Not sent to ' + bad.join(', '));
      finishDue_(s, due);
      logEmail_(s.project, report, period.label, state.done.length, 'Sent', due === clock_().date ? '' : 'Late: it was due on ' + niceDate_(due));
    }
    props.deleteProperty(key);
  } catch (e) {
    var last = state.tries >= MAX_TRIES;
    if (last) { finishDue_(s, due); props.deleteProperty(key); }
    if (last || state.tries === 1) logEmail_(s.project, report, period.label, state.done.length, last ? 'Failed' : 'Retrying', e.message || String(e));
    throw e;
  }
}

// Looks the row up again, because the schedule may have been edited while the report was being built.
function finishDue_(s, due) {
  locked_(function () {
    schedules_().forEach(function (x) {
      if (x.project === s.project && x.type === s.type && !(x.lastSent > due)) autoSheet_().getRange(x.row, 8).setValue("'" + due);
    });
  });
}

function lastSentTime_(project, report) {
  var hit = emailLog_(project).filter(function (l) { return l.report === report && l.status === 'Sent'; })[0];
  return hit ? hit.time : '';
}

// Each person gets their own copy, so recipients do not see each other's addresses. One bad address does not stop the rest.
function deliver_(mail, emails, onSent) {
  need_(MailApp.getRemainingDailyQuota() >= emails.length, "Google's daily email limit has been reached");
  var bad = [];
  emails.forEach(function (to) {
    try { MailApp.sendEmail(Object.assign({ to: to }, mail)); } catch (e) { bad.push(to + ' (' + (e.message || e) + ')'); return; }
    onSent(to);
  });
  return bad;
}

function requestedReport_(d, preview) {
  projectSheet_(d.project);
  var p = d.period || {};
  var from = p.from ? SnapStats.normalizeDate(p.from) : '', to = p.to ? SnapStats.normalizeDate(p.to) : '';
  need_((!p.from || from) && (!p.to || to), 'Period is not valid');
  var period = { from: from, to: to, label: String(p.label || 'All records').slice(0, 60) };
  return { period: period, report: composeReport_(d.project, period, { threshold: d.threshold, preview: preview }) };
}

function previewReport_(d) {
  var r = requestedReport_(d, true).report;
  return { subject: r.mail.subject, html: r.mail.htmlBody, empty: r.empty };
}

function sendReportNow_(d) {
  var emails = emailList_(d.project), sent = 0;
  need_(emails.length, 'Add at least one recipient first');
  var r = requestedReport_(d, false);
  var bad = deliver_(r.report.mail, emails, function () { sent++; });
  logEmail_(d.project, 'By hand', r.period.label, sent, bad.length ? 'Failed' : 'Sent', bad.join(', '));
  need_(sent, 'Not sent to ' + bad.join(', '));
  return { sent: sent, failed: bad };
}

function chartJs_() {
  try {
    var res = UrlFetchApp.fetch(CHART_JS.url, { muteHttpExceptions: true });
    var sum = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, res.getContent())
      .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
    return sum === CHART_JS.sha256 ? res.getContentText('UTF-8') : '';
  } catch (e) { return ''; }
}

function composeReport_(project, period, how) {
  var r = readRows_(projectSheet_(project)), custom = customFields_(r.headers), deps = deployments_(project);
  var all = r.rows.map(function (x) { return SnapStats.normalizeRow(x, custom); });
  SnapStats.canonicalizeSpecies(all, species_());
  SnapStats.linkDeployments(all, deps);
  var today = clock_().date, threshold = [0, 30, 60, 1440].indexOf(how.threshold) >= 0 ? how.threshold : 30;
  var within = function (p) { return all.filter(function (o) { return (!p.from || o.date >= p.from) && (!p.to || o.date <= p.to); }); };
  var analyse = function (rows, p) { return SnapStats.analyse(rows, deps, { threshold: threshold, from: p.from, to: p.to, today: today }); };
  var obs = within(period), an = analyse(obs, period);

  var thumbs = {}, images = {}, inline = {};
  obs.filter(function (o) { return o.featured && o.mediaLink; }).slice(-12).reverse().forEach(function (o) {
    var id = SnapReport.driveId(o.mediaLink), uri = id && (!how.preview || Object.keys(images).length < 3) ? thumbnail_(id) : '';
    if (!uri) return;
    thumbs[id] = uri;
    if (Object.keys(images).length >= 3 || images[id]) return;
    var m = uri.match(/^data:([^;]+);base64,(.*)$/), name = 'photo' + (Object.keys(images).length + 1);
    // Mail apps block embedded data, so real emails carry the photos as inline attachments.
    images[id] = how.preview ? uri : 'cid:' + name;
    inline[name] = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], name);
  });

  var late = how.since && period.from ? all.filter(function (o) { return o.date && o.date < period.from && Date.parse(o.timestamp) > Date.parse(how.since); }) : [];
  var opts = { periodLabel: period.label, generated: niceDate_(today), thumbs: thumbs, images: images, siteUrl: SITE_URL, late: late,
    previous: how.previous ? { label: how.previous.label, an: analyse(within(how.previous), how.previous) } : null };
  var mail = { name: 'SnapWild', subject: SnapReport.emailSubject(project, an, opts), htmlBody: SnapReport.emailBody(obs, project, an, opts), body: SnapReport.emailText(obs, project, an, opts) };
  if (!how.preview) {
    if (Object.keys(inline).length) mail.inlineImages = inline;
    if (obs.length) {
      opts.chartJs = chartJs_();
      opts.chartUrls = [CHART_JS.url];
      mail.attachments = [Utilities.newBlob(SnapReport.build(obs, project, an, opts), 'text/html', 'SnapWild_' + (project + ' ' + period.label).replace(/[^a-zA-Z0-9]+/g, '_') + '.html')];
    }
  }
  return { empty: !obs.length && !late.length, mail: mail };
}

function ensureTrigger_() {
  var mine = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'runScheduledReport'; });
  mine.slice(1).forEach(function (t) { ScriptApp.deleteTrigger(t); });
  if (!mine.length) ScriptApp.newTrigger('runScheduledReport').timeBased().everyHours(1).create();
}
