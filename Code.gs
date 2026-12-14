var HEADERS = ["Date", "Time", "Species", "Count", "Behavior", "Feeding On", "Latitude", "Longitude", "Location Name", "Media Link", "Notes", "Timestamp", "Featured"];

function doGet(e) {
  try {
    var action = (e.parameter && e.parameter.action) || 'projects';
    switch (action) {
      case 'projects':
        return respond(getProjects());
      case 'read':
        return respond(readProject(e.parameter.project));
      case 'fields':
        return respond(getFields(e.parameter.project));
      case 'config':
        return respond(getConfig(e.parameter.project, e.parameter.key));
      default:
        return respond({status: 'error', message: 'Unknown action'});
    }
  } catch (err) {
    return respond({status: 'error', message: err.toString()});
  }
}

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var action = d.action || 'add';
    switch (action) {
      case 'add':
        return respond(addEntry(d));
      case 'createProject':
        return respond(createProject(d.name));
      case 'addField':
        return respond(addField(d.project, d.fieldName));
      case 'removeField':
        return respond(removeField(d.project, d.fieldName));
      case 'saveConfig':
        return respond(saveConfig(d.project, d.key, d.value));
      case 'uploadVideo':
        return respond(uploadVideo(d));
      case 'initUpload':
        return respond(initUpload(d));
      case 'finalizeUpload':
        return respond(finalizeUpload(d));
      case 'deleteEntry':
        return respond(deleteEntry(d));
      case 'editEntry':
        return respond(editEntry(d));
      case 'sendReport':
        return respond(sendReportEmail(d));
      case 'setupSchedule':
        return respond(setupSchedule(d));
      case 'removeSchedule':
        return respond(removeSchedule(d));
      case 'getSchedule':
        return respond(getSchedule(d));
      case 'saveAutoEmails':
        return respond(saveAutoEmails(d));
      default:
        return respond({status: 'error', message: 'Unknown action'});
    }
  } catch (err) {
    return respond({status: 'error', message: err.toString()});
  }
}

function respond(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function getProjectsSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('_PROJECTS');
  if (!sheet) {
    sheet = ss.insertSheet('_PROJECTS', 0);
    sheet.appendRow(['Project Name', 'Created Date', 'Status']);
    sheet.getRange(1, 1, 1, 3).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function syncProjectsList(projects) {
  var sheet = getProjectsSheet();
  var last = sheet.getLastRow();
  var existing = {};
  if (last > 1) {
    var data = sheet.getRange(2, 1, last - 1, 1).getValues();
    for (var i = 0; i < data.length; i++) {
      if (data[i][0]) existing[data[i][0]] = true;
    }
  }
  for (var i = 0; i < projects.length; i++) {
    if (!existing[projects[i].name]) {
      sheet.appendRow([projects[i].name, new Date().toISOString().split('T')[0], 'Active']);
    }
  }
}

var SYSTEM_SHEETS = ['AUTO EMAILS', 'Projects'];

function getProjects() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var projects = [];
  for (var i = 0; i < sheets.length; i++) {
    var name = sheets[i].getName();
    if (name.charAt(0) === '_') continue;
    if (SYSTEM_SHEETS.indexOf(name) > -1) continue;
    var rows = Math.max(0, sheets[i].getLastRow() - 1);
    projects.push({name: name, entries: rows});
  }
  syncProjectsList(projects);
  return {status: 'success', projects: projects};
}

function createProject(name) {
  if (!name || !name.trim()) return {status: 'error', message: 'Project name is required'};
  name = name.trim();
  if (/['\*\?\/\\\[\]]/.test(name)) return {status: 'error', message: 'Name cannot contain \' * ? / \\ [ ]'};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName(name)) return {status: 'error', message: 'Project already exists'};

  var sheet = ss.insertSheet(name);
  sheet.appendRow(HEADERS);
  sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
  sheet.setFrozenRows(1);

  var projSheet = getProjectsSheet();
  projSheet.appendRow([name, new Date().toISOString().split('T')[0], 'Active']);

  return {status: 'success', message: 'Project created'};
}

function getFields(project) {
  if (!project) return {status: 'error', message: 'Project name is required'};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(project);
  if (!sheet) return {status: 'error', message: 'Project not found'};

  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) return {status: 'success', customFields: []};

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var custom = [];
  for (var i = 0; i < headers.length; i++) {
    if (HEADERS.indexOf(headers[i]) === -1 && headers[i] !== '') {
      custom.push(headers[i]);
    }
  }
  return {status: 'success', customFields: custom};
}

function addField(project, fieldName) {
  if (!project) return {status: 'error', message: 'Project is required'};
  if (!fieldName || !fieldName.trim()) return {status: 'error', message: 'Field name is required'};
  fieldName = fieldName.trim();

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(project);
  if (!sheet) return {status: 'error', message: 'Project not found'};

  var lastCol = sheet.getLastColumn();
  var headers = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];

  for (var i = 0; i < headers.length; i++) {
    if (headers[i].toString().toLowerCase() === fieldName.toLowerCase()) {
      return {status: 'error', message: 'Field "' + fieldName + '" already exists'};
    }
  }

  var newCol = lastCol + 1;
  sheet.getRange(1, newCol).setValue(fieldName).setFontWeight("bold");
  return {status: 'success', message: 'Field added'};
}

function removeField(project, fieldName) {
  if (!project) return {status: 'error', message: 'Project is required'};
  if (!fieldName) return {status: 'error', message: 'Field name is required'};

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(project);
  if (!sheet) return {status: 'error', message: 'Project not found'};

  if (HEADERS.indexOf(fieldName) !== -1) {
    return {status: 'error', message: 'Cannot remove a standard field'};
  }

  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  for (var i = 0; i < headers.length; i++) {
    if (headers[i] === fieldName) {
      sheet.deleteColumn(i + 1);
      return {status: 'success', message: 'Field removed'};
    }
  }
  return {status: 'error', message: 'Field not found'};
}

function readProject(project) {
  if (!project) return {status: 'error', message: 'Project name is required'};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(project);
  if (!sheet) return {status: 'error', message: 'Project not found'};

  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) return {status: 'success', data: [], customFields: []};

  var allHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var custom = [];
  for (var i = 0; i < allHeaders.length; i++) {
    if (HEADERS.indexOf(allHeaders[i]) === -1 && allHeaders[i] !== '') {
      custom.push(allHeaders[i]);
    }
  }

  if (sheet.getLastRow() <= 1) return {status: 'success', data: [], customFields: custom};

  var data = sheet.getDataRange().getValues();
  var headers = data[0];
  var rows = [];
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0] && !data[i][2]) continue;
    var row = {};
    for (var j = 0; j < headers.length; j++) {
      var val = data[i][j];
      if (val instanceof Date) {
        row[headers[j]] = Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss");
      } else {
        row[headers[j]] = val;
      }
    }
    rows.push(row);
  }
  return {status: 'success', data: rows, customFields: custom};
}

function addEntry(d) {
  if (!d.project) return {status: 'error', message: 'Project is required'};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(d.project);
  if (!sheet) return {status: 'error', message: 'Project not found'};

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
  }

  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];

  // Add new columns for any custom fields not yet in the sheet
  if (d.customFields) {
    var headerSet = {};
    for (var j = 0; j < headers.length; j++) headerSet[headers[j]] = true;
    var newHeaders = [];
    for (var key in d.customFields) {
      if (d.customFields.hasOwnProperty(key) && !headerSet[key]) {
        newHeaders.push(key);
      }
    }
    if (newHeaders.length) {
      var startCol = lastCol + 1;
      sheet.getRange(1, startCol, 1, newHeaders.length).setValues([newHeaders]);
      sheet.getRange(1, startCol, 1, newHeaders.length).setFontWeight("bold");
      headers = headers.concat(newHeaders);
    }
  }

  var rowData = [];
  for (var i = 0; i < headers.length; i++) {
    var h = headers[i];
    if (h === 'Date') rowData.push(sanitizeInput(d.date));
    else if (h === 'Time') rowData.push(sanitizeInput(d.time));
    else if (h === 'Species') rowData.push(sanitizeInput(d.species));
    else if (h === 'Count') rowData.push(parseInt(d.count) || 1);
    else if (h === 'Behavior') rowData.push(sanitizeInput(d.behavior));
    else if (h === 'Feeding On') rowData.push(sanitizeInput(d.feedingOn));
    else if (h === 'Latitude') rowData.push(sanitizeInput(d.latitude));
    else if (h === 'Longitude') rowData.push(sanitizeInput(d.longitude));
    else if (h === 'Location Name') rowData.push(sanitizeInput(d.locationName));
    else if (h === 'Media Link') rowData.push(d.mediaLink || '');
    else if (h === 'Notes') rowData.push(sanitizeInput(d.notes));
    else if (h === 'Timestamp') rowData.push(new Date().toISOString());
    else if (h === 'Featured') rowData.push(d.featured ? 'Yes' : '');
    else {
      var val = (d.customFields && d.customFields[h]) || '';
      rowData.push(sanitizeInput(val));
    }
  }

  sheet.appendRow(rowData);
  return {status: 'success', message: 'Entry added'};
}

function sanitizeInput(val) {
  if (val === null || val === undefined) return '';
  var s = String(val).trim();
  s = s.replace(/[<>]/g, '');
  if (s.length > 1000) s = s.substring(0, 1000);
  return s;
}

function deleteEntry(d) {
  if (!d.project) return {status: 'error', message: 'Project is required'};
  if (!d.rowIndex && d.rowIndex !== 0) return {status: 'error', message: 'Row index is required'};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(d.project);
  if (!sheet) return {status: 'error', message: 'Project not found'};
  var sheetRow = parseInt(d.rowIndex) + 2;
  if (sheetRow < 2 || sheetRow > sheet.getLastRow()) return {status: 'error', message: 'Invalid row'};
  sheet.deleteRow(sheetRow);
  return {status: 'success', message: 'Entry deleted'};
}

function editEntry(d) {
  if (!d.project) return {status: 'error', message: 'Project is required'};
  if (!d.rowIndex && d.rowIndex !== 0) return {status: 'error', message: 'Row index is required'};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(d.project);
  if (!sheet) return {status: 'error', message: 'Project not found'};
  var sheetRow = parseInt(d.rowIndex) + 2;
  if (sheetRow < 2 || sheetRow > sheet.getLastRow()) return {status: 'error', message: 'Invalid row'};
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  for (var i = 0; i < headers.length; i++) {
    var h = headers[i];
    if (h === 'Date' && d.date !== undefined) sheet.getRange(sheetRow, i + 1).setValue(sanitizeInput(d.date));
    else if (h === 'Time' && d.time !== undefined) sheet.getRange(sheetRow, i + 1).setValue(sanitizeInput(d.time));
    else if (h === 'Species' && d.species !== undefined) sheet.getRange(sheetRow, i + 1).setValue(sanitizeInput(d.species));
    else if (h === 'Count' && d.count !== undefined) sheet.getRange(sheetRow, i + 1).setValue(parseInt(d.count) || 1);
    else if (h === 'Behavior' && d.behavior !== undefined) sheet.getRange(sheetRow, i + 1).setValue(sanitizeInput(d.behavior));
    else if (h === 'Notes' && d.notes !== undefined) sheet.getRange(sheetRow, i + 1).setValue(sanitizeInput(d.notes));
  }
  return {status: 'success', message: 'Entry updated'};
}

// ===== Config (stored in _config sheet) =====

function getConfigSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('_config');
  if (!sheet) {
    sheet = ss.insertSheet('_config');
    sheet.appendRow(['Project', 'Key', 'Value']);
    sheet.getRange(1, 1, 1, 3).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getConfig(project, key) {
  if (!project || !key) return {status: 'error', message: 'Project and key are required'};
  var sheet = getConfigSheet();
  var last = sheet.getLastRow();
  if (last <= 1) return {status: 'success', value: ''};
  var data = sheet.getRange(1, 1, last, 3).getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === project && data[i][1] === key) {
      return {status: 'success', value: data[i][2] || ''};
    }
  }
  return {status: 'success', value: ''};
}

function saveConfig(project, key, value) {
  if (!project || !key) return {status: 'error', message: 'Project and key are required'};
  var sheet = getConfigSheet();
  var last = sheet.getLastRow();
  if (last > 1) {
    var data = sheet.getRange(1, 1, last, 3).getValues();
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] === project && data[i][1] === key) {
        sheet.getRange(i + 1, 3).setValue(value || '');
        return {status: 'success', message: 'Config updated'};
      }
    }
  }
  sheet.appendRow([project, key, value || '']);
  return {status: 'success', message: 'Config saved'};
}

// ===== Video Upload =====

function getOrCreateFolder(parent, name) {
  var folders = parent.getFoldersByName(name);
  if (folders.hasNext()) return folders.next();
  return parent.createFolder(name);
}

var DRIVE_ROOT_ID = '1tmK2SCehuJj2resEe3HJlXT4PL9Qm71V';

function getProjectRootFolder(projectName) {
  var rootFolder = DriveApp.getFolderById(DRIVE_ROOT_ID);
  return getOrCreateFolder(rootFolder, projectName);
}

// Prepare a large-file upload: create folders, return OAuth token + folder ID
function initUpload(d) {
  if (!d.project) return {status: 'error', message: 'Project is required'};
  if (!d.species) return {status: 'error', message: 'Species is required'};
  if (!d.date) return {status: 'error', message: 'Date is required'};
  try {
    var projectFolder = getProjectRootFolder(d.project);
    var dateFolder = getOrCreateFolder(projectFolder, d.date);
    var speciesFolder = getOrCreateFolder(dateFolder, d.species);
    var mimeType = d.mimeType || 'video/mp4';
    var isImage = mimeType.indexOf('image/') === 0;
    var mediaSubfolder = getOrCreateFolder(speciesFolder, isImage ? 'Images' : 'Videos');
    return {
      status: 'success',
      folderId: mediaSubfolder.getId(),
      token: ScriptApp.getOAuthToken()
    };
  } catch (err) {
    return {status: 'error', message: err.toString()};
  }
}

// Log an entry after a direct-to-Drive upload completed
function finalizeUpload(d) {
  if (!d.fileId) return {status: 'error', message: 'fileId is required'};
  try {
    var file = DriveApp.getFileById(d.fileId);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    var driveLink = file.getUrl();
    addEntry({
      action: 'add',
      project: d.project,
      date: d.date,
      time: d.time || '',
      species: d.species,
      count: d.count || 1,
      behavior: d.behavior || '',
      feedingOn: '',
      latitude: d.latitude || '',
      longitude: d.longitude || '',
      locationName: d.locationName || '',
      mediaLink: driveLink,
      notes: d.notes || '',
      customFields: d.customFields || {},
      featured: d.featured || false
    });
    return {status: 'success', driveLink: driveLink};
  } catch (err) {
    return {status: 'error', message: err.toString()};
  }
}

function uploadVideo(d) {
  if (!d.project) return {status: 'error', message: 'Project is required'};
  if (!d.species) return {status: 'error', message: 'Species is required'};
  if (!d.fileData) return {status: 'error', message: 'No file data'};
  if (!d.date) return {status: 'error', message: 'Date is required'};

  try {
    var projectFolder = getProjectRootFolder(d.project);
    var dateFolder = getOrCreateFolder(projectFolder, d.date);
    var speciesFolder = getOrCreateFolder(dateFolder, d.species);

    var mimeType = d.mimeType || 'video/mp4';
    var isImage = mimeType.indexOf('image/') === 0;
    var mediaSubfolder = getOrCreateFolder(speciesFolder, isImage ? 'Images' : 'Videos');

    var blob = Utilities.newBlob(Utilities.base64Decode(d.fileData), mimeType, d.fileName || (isImage ? 'image.jpg' : 'video.mp4'));
    var file = mediaSubfolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    var driveLink = file.getUrl();

    var entryResult = addEntry({
      action: 'add',
      project: d.project,
      date: d.date,
      time: d.time || '',
      species: d.species,
      count: d.count || 1,
      behavior: d.behavior || '',
      feedingOn: '',
      latitude: d.latitude || '',
      longitude: d.longitude || '',
      locationName: d.locationName || '',
      mediaLink: driveLink,
      notes: d.notes || '',
      customFields: d.customFields || {},
      featured: d.featured || false
    });

    return {status: 'success', message: 'Uploaded to Drive', driveLink: driveLink, folder: d.date + '/' + d.species + '/' + (isImage ? 'Images' : 'Videos')};
  } catch (err) {
    return {status: 'error', message: 'Upload failed: ' + err.toString()};
  }
}

// ===== Email Report =====

function sendReportEmail(d) {
  if (!d.emails || !d.emails.length) return {status: 'error', message: 'No recipients specified'};
  if (!d.subject) return {status: 'error', message: 'Subject is required'};
  var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (var e = 0; e < d.emails.length; e++) {
    if (!emailRegex.test(d.emails[e])) return {status: 'error', message: 'Invalid email: ' + d.emails[e]};
  }
  if (d.emails.length > 10) return {status: 'error', message: 'Maximum 10 recipients allowed'};
  var body = d.htmlBody || '<p>No report content available.</p>';
  var attachment = null;
  if (d.attachmentHtml) {
    try {
      attachment = Utilities.newBlob(d.attachmentHtml, 'text/html', d.attachmentName || 'SnapWild_Report.html');
    } catch (e) {
      // attachment creation failed — send without it
    }
  }
  var errors = [];
  for (var i = 0; i < d.emails.length; i++) {
    try {
      var opts = { to: d.emails[i], subject: d.subject, htmlBody: body };
      if (attachment) opts.attachments = [attachment];
      MailApp.sendEmail(opts);
    } catch (err) {
      errors.push(d.emails[i] + ': ' + err.toString());
    }
  }
  if (errors.length) return {status: 'error', message: 'Failed for: ' + errors.join('; ')};
  return {status: 'success', message: 'Sent to ' + d.emails.length + ' recipient(s)'};
}

// ===== Scheduled Reports =====

// ===== AUTO EMAILS sheet helpers =====

var AUTO_EMAIL_HEADERS = [
  'Project', 'Schedule Type', 'Email Recipients',
  'Weekday', 'Day of Month', 'Month', 'Send Time', 'Last Sent'
];

function getAutoEmailSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('AUTO EMAILS');
  if (!sheet) {
    sheet = ss.insertSheet('AUTO EMAILS');
    sheet.appendRow(AUTO_EMAIL_HEADERS);
    var hdr = sheet.getRange(1, 1, 1, AUTO_EMAIL_HEADERS.length);
    hdr.setFontWeight('bold');
    hdr.setBackground('#1B7A5A');
    hdr.setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(3, 280);  // Email Recipients
    sheet.setColumnWidth(1, 160);  // Project
  }
  return sheet;
}

var WEEKDAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
var MONTH_NAMES = ['January','February','March','April','May','June',
                   'July','August','September','October','November','December'];

function autoEmailRowForProject_(sheet, project, type) {
  var last = sheet.getLastRow();
  if (last <= 1) return -1;
  var data = sheet.getRange(2, 1, last - 1, 2).getValues();
  for (var i = 0; i < data.length; i++) {
    if (data[i][0] === project && data[i][1] === type) return i + 2;
  }
  return -1;
}

function readAutoEmailRow_(row) {
  var sheet = getAutoEmailSheet();
  var vals = sheet.getRange(row, 1, 1, AUTO_EMAIL_HEADERS.length).getValues()[0];
  return {
    project:    vals[0],
    type:       vals[1].toLowerCase(),
    emails:     vals[2],
    weekday:    vals[3],
    dayOfMonth: parseInt(vals[4]) || 1,
    month:      vals[5],
    sendTime:   vals[6],
    lastSent:   vals[7]
  };
}

function allAutoEmailRows_() {
  var sheet = getAutoEmailSheet();
  var last = sheet.getLastRow();
  if (last <= 1) return [];
  var data = sheet.getRange(2, 1, last - 1, AUTO_EMAIL_HEADERS.length).getValues();
  return data.map(function(r) {
    return {
      project:    r[0],
      type:       String(r[1]).toLowerCase(),
      emails:     r[2],
      weekday:    r[3],
      dayOfMonth: parseInt(r[4]) || 1,
      month:      r[5],
      sendTime:   r[6]
    };
  }).filter(function(r) { return r.project && r.type; });
}

function setupSchedule(d) {
  if (!d.project) return {status: 'error', message: 'Project is required'};
  if (!d.type || (d.type !== 'weekly' && d.type !== 'monthly' && d.type !== 'yearly')) {
    return {status: 'error', message: 'type must be weekly, monthly or yearly'};
  }
  try {
    var sheet = getAutoEmailSheet();
    var typeLabel = d.type.charAt(0).toUpperCase() + d.type.slice(1);
    var hour = parseInt(d.hour) || 8;
    var minute = parseInt(d.minute) || 0;
    var sendTime = String(hour).padStart(2,'0') + ':' + String(minute).padStart(2,'0');

    var weekday = '';
    if (d.type === 'weekly') {
      weekday = WEEKDAY_NAMES[parseInt(d.dayOfWeek) || 1];
    }
    var dayOfMonth = (d.type !== 'weekly') ? (parseInt(d.dayOfMonth) || 1) : '';
    var monthName = (d.type === 'yearly') ? (MONTH_NAMES[(parseInt(d.month) || 1) - 1]) : '';

    // Read existing emails for this row (preserve them if not updating)
    var emails = d.emails || '';
    var existingRow = autoEmailRowForProject_(sheet, d.project, typeLabel);
    if (!emails && existingRow > 0) {
      emails = sheet.getRange(existingRow, 3).getValue();
    }

    var newRow = [d.project, typeLabel, emails, weekday, dayOfMonth, monthName, sendTime, ''];

    if (existingRow > 0) {
      sheet.getRange(existingRow, 1, 1, AUTO_EMAIL_HEADERS.length).setValues([newRow]);
    } else {
      sheet.appendRow(newRow);
    }

    ensureDailyTrigger_();
    return {status: 'success', message: 'Schedule saved to AUTO EMAILS sheet'};
  } catch (err) {
    return {status: 'error', message: err.toString()};
  }
}

function removeSchedule(d) {
  if (!d.project || !d.type) return {status: 'error', message: 'project and type required'};
  try {
    var sheet = getAutoEmailSheet();
    var typeLabel = d.type.charAt(0).toUpperCase() + d.type.slice(1);
    var rowIdx = autoEmailRowForProject_(sheet, d.project, typeLabel);
    if (rowIdx > 0) sheet.deleteRow(rowIdx);
    return {status: 'success', message: 'Schedule removed'};
  } catch (err) {
    return {status: 'error', message: err.toString()};
  }
}

function getSchedule(d) {
  if (!d.project) return {status: 'error', message: 'Project is required'};
  try {
    var sheet = getAutoEmailSheet();
    var last = sheet.getLastRow();
    var result = {};
    if (last > 1) {
      var data = sheet.getRange(2, 1, last - 1, AUTO_EMAIL_HEADERS.length).getValues();
      data.forEach(function(r) {
        if (r[0] !== d.project) return;
        var type = String(r[1]).toLowerCase();
        var timeParts = String(r[6] || '08:00').split(':');
        var dow = WEEKDAY_NAMES.indexOf(r[3]);
        result[type] = {
          project:    r[0],
          type:       type,
          emails:     r[2],
          dayOfWeek:  dow >= 0 ? dow : 1,
          dayOfMonth: parseInt(r[4]) || 1,
          month:      MONTH_NAMES.indexOf(r[5]) + 1 || 1,
          hour:       parseInt(timeParts[0]) || 8,
          minute:     parseInt(timeParts[1]) || 0
        };
      });
    }
    return {status: 'success', schedules: result};
  } catch (err) {
    return {status: 'error', message: err.toString()};
  }
}

function saveAutoEmails(d) {
  if (!d.project || !d.emails) return {status: 'error', message: 'project and emails required'};
  try {
    var sheet = getAutoEmailSheet();
    var last = sheet.getLastRow();
    var updated = false;
    if (last > 1) {
      var data = sheet.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < data.length; i++) {
        if (data[i][0] === d.project) {
          sheet.getRange(i + 2, 3).setValue(d.emails);
          updated = true;
        }
      }
    }
    return {status: 'success', updated: updated};
  } catch (err) {
    return {status: 'error', message: err.toString()};
  }
}

// Called by time-based trigger every hour
function runScheduledReport() {
  var now = new Date();
  var today = now.getDate();
  var currentMonth = now.getMonth() + 1;
  var currentDayOfWeek = now.getDay();
  var currentHour = now.getHours();

  var rows = allAutoEmailRows_();
  rows.forEach(function(sched) {
    var timeParts = String(sched.sendTime || '08:00').split(':');
    var schedHour = parseInt(timeParts[0]) || 8;
    if (Math.abs(currentHour - schedHour) > 1) return;

    var shouldRun = false;
    var dow = WEEKDAY_NAMES.indexOf(sched.weekday);
    var mon = MONTH_NAMES.indexOf(sched.month) + 1;

    if (sched.type === 'weekly' && dow === currentDayOfWeek) {
      shouldRun = true;
    } else if (sched.type === 'monthly' && sched.dayOfMonth === today) {
      shouldRun = true;
    } else if (sched.type === 'yearly' && sched.dayOfMonth === today && mon === currentMonth) {
      shouldRun = true;
    }
    if (shouldRun) {
      try { sendScheduledReport_(sched); } catch (e) {}
    }
  });
}

function buildSpeciesBarSvgGs_(entries) {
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

function buildDailyChartSvgGs_(obs, dateIdx) {
  var dateCounts = {};
  obs.forEach(function(row) {
    var d = String(row[dateIdx] || '').slice(0, 10);
    if (d) dateCounts[d] = (dateCounts[d] || 0) + 1;
  });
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

function sendScheduledReport_(sched) {
  var emails = String(sched.emails || '').split(',').map(function(e) { return e.trim(); }).filter(Boolean);
  if (!emails.length) return;

  var now = new Date();
  var periodLabel, startDate, endDate;
  if (sched.type === 'weekly') {
    endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    startDate = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - 6);
    periodLabel = startDate.toLocaleDateString('en-GB') + ' – ' + endDate.toLocaleDateString('en-GB');
  } else if (sched.type === 'monthly') {
    var dm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    startDate = new Date(dm.getFullYear(), dm.getMonth(), 1);
    endDate = new Date(dm.getFullYear(), dm.getMonth() + 1, 0);
    periodLabel = MONTH_NAMES[dm.getMonth()] + ' ' + dm.getFullYear();
  } else {
    var yr = now.getFullYear() - 1;
    startDate = new Date(yr, 0, 1);
    endDate = new Date(yr, 11, 31);
    periodLabel = String(yr);
  }

  // Read observations for the period
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sched.project);
  if (!sheet) return;
  var last = sheet.getLastRow();
  if (last <= 1) return;
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var dateIdx = headers.indexOf('Date');
  var speciesIdx = headers.indexOf('Species');
  var countIdx = headers.indexOf('Count');
  if (dateIdx < 0 || speciesIdx < 0) return;

  var data = sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  var obs = data.filter(function(row) {
    var d = new Date(row[dateIdx]);
    return d >= startDate && d <= endDate;
  });

  var speciesCounts = {};
  var totalIndiv = 0;
  obs.forEach(function(row) {
    var sp = row[speciesIdx];
    var cnt = countIdx >= 0 ? (parseInt(row[countIdx]) || 1) : 1;
    if (sp) speciesCounts[sp] = (speciesCounts[sp] || 0) + cnt;
    totalIndiv += cnt;
  });

  var speciesEntries = Object.keys(speciesCounts).map(function(k) { return [k, speciesCounts[k]]; })
    .sort(function(a, b) { return b[1] - a[1]; });

  var topRows = speciesEntries.slice(0, 10).map(function(e) {
    return '<tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb">' + e[0] +
      '</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right">' + e[1] + '</td></tr>';
  }).join('');

  var reportType = sched.type === 'weekly' ? 'Weekly' : (sched.type === 'monthly' ? 'Monthly' : 'Annual');
  var body = '<div style="max-width:600px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:#1a1a2e">' +
    '<div style="background:#1B7A5A;color:white;padding:20px 24px;border-radius:10px 10px 0 0">' +
    '<h1 style="margin:0;font-size:22px">SnapWild ' + reportType + ' Report</h1>' +
    '<p style="margin:4px 0 0;opacity:0.85;font-size:14px">' + sched.project + ' &middot; ' + periodLabel + '</p></div>' +
    '<div style="padding:24px;background:#f9fafb;border:1px solid #e5e7eb;border-top:none">' +
    '<table style="width:100%;border-collapse:collapse;margin-bottom:20px"><tr>' +
    '<td style="padding:12px;text-align:center;background:white;border-radius:8px;border:1px solid #e5e7eb;width:33%"><div style="font-size:24px;font-weight:700;color:#1B7A5A">' + obs.length + '</div><div style="font-size:12px;color:#666">Observations</div></td>' +
    '<td style="width:12px"></td>' +
    '<td style="padding:12px;text-align:center;background:white;border-radius:8px;border:1px solid #e5e7eb;width:33%"><div style="font-size:24px;font-weight:700;color:#1B7A5A">' + speciesEntries.length + '</div><div style="font-size:12px;color:#666">Species</div></td>' +
    '<td style="width:12px"></td>' +
    '<td style="padding:12px;text-align:center;background:white;border-radius:8px;border:1px solid #e5e7eb;width:33%"><div style="font-size:24px;font-weight:700;color:#1B7A5A">' + totalIndiv + '</div><div style="font-size:12px;color:#666">Individuals</div></td>' +
    '</tr></table>' +
    buildSpeciesBarSvgGs_(speciesEntries) +
    buildDailyChartSvgGs_(obs, dateIdx) +
    '<h2 style="font-size:16px;margin:20px 0 8px;color:#1a1a2e">Top Species</h2>' +
    '<table style="width:100%;border-collapse:collapse;background:white;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb">' +
    '<tr><th style="padding:8px 12px;text-align:left;background:#f4f9f7;font-size:13px;border-bottom:1px solid #e5e7eb">Species</th><th style="padding:8px 12px;text-align:right;background:#f4f9f7;font-size:13px;border-bottom:1px solid #e5e7eb">Count</th></tr>' +
    topRows + '</table>' +
    '</div>' +
    '<div style="padding:16px 24px;text-align:center;font-size:12px;color:#888;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 10px 10px">Auto-generated by SnapWild &middot; ' + sched.type + ' schedule</div></div>';

  emails.forEach(function(email) {
    try {
      MailApp.sendEmail({
        to: email,
        subject: 'SnapWild ' + reportType + ' Report: ' + sched.project + ' (' + periodLabel + ')',
        htmlBody: body
      });
    } catch (e) {}
  });
}

function ensureDailyTrigger_() {
  var props = PropertiesService.getScriptProperties();
  var existingId = props.getProperty('daily_trigger_id');
  if (existingId) {
    // Check if trigger still exists
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getUniqueId() === existingId) return; // Already exists
    }
  }
  // Create new daily trigger at midnight; runScheduledReport checks hour proximity
  var trigger = ScriptApp.newTrigger('runScheduledReport')
    .timeBased()
    .everyHours(1)
    .create();
  props.setProperty('daily_trigger_id', trigger.getUniqueId());
}
