var HEADERS = ["Date", "Time", "Species", "Count", "Behavior", "Feeding On", "Media Link", "Notes", "Timestamp"];

function doGet(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Sheet1");
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(HEADERS);
      sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
      return respond({ status: "success", data: [] });
    }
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
    return respond({ status: "success", data: rows });
  } catch (err) {
    return respond({ status: "error", message: err.toString() });
  }
}

function doPost(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Sheet1");
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(HEADERS);
      sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
    }
    var d = JSON.parse(e.postData.contents);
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
    return respond({ status: "success", message: "Entry added" });
  } catch (err) {
    return respond({ status: "error", message: err.toString() });
  }
}

function respond(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
