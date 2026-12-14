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

function getProjects() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var projects = [];
  for (var i = 0; i < sheets.length; i++) {
    var name = sheets[i].getName();
    if (name.charAt(0) === '_') continue;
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
  var errors = [];
  for (var i = 0; i < d.emails.length; i++) {
    try {
      MailApp.sendEmail({
        to: d.emails[i],
        subject: d.subject,
        htmlBody: body
      });
    } catch (err) {
      errors.push(d.emails[i] + ': ' + err.toString());
    }
  }
  if (errors.length) return {status: 'error', message: 'Failed for: ' + errors.join('; ')};
  return {status: 'success', message: 'Sent to ' + d.emails.length + ' recipient(s)'};
}
