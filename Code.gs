var HEADERS = ["Date", "Time", "Species", "Count", "Behavior", "Feeding On", "Media Link", "Notes", "Timestamp"];

function doGet(e) {
  try {
    var action = (e.parameter && e.parameter.action) || 'projects';

    switch (action) {
      case 'projects':
        return respond(getProjects());
      case 'read':
        return respond(readProject(e.parameter.project));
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

  return {status: 'success', message: 'Project created'};
}

function readProject(project) {
  if (!project) return {status: 'error', message: 'Project name is required'};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(project);
  if (!sheet) return {status: 'error', message: 'Project not found'};

  if (sheet.getLastRow() <= 1) return {status: 'success', data: []};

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
  return {status: 'success', data: rows};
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

  sheet.appendRow([
    d.date || "",
    d.time || "",
    d.species || "",
    parseInt(d.count) || 1,
    d.behavior || "",
    d.feedingOn || "",
    d.mediaLink || "",
    d.notes || "",
    new Date().toISOString()
  ]);

  return {status: 'success', message: 'Entry added'};
}
