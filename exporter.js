// CSV, detection history and Camtrap DP exports.
var SnapExport = (function () {
  'use strict';

  function cell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function csv(rows) { return rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n'; }

  function crc32(bytes) {
    var c = ~0;
    for (var i = 0; i < bytes.length; i++) { c ^= bytes[i]; for (var k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); }
    return ~c >>> 0;
  }

  // Uncompressed ZIP, enough for small text files.
  function zip(files) {
    var enc = new TextEncoder(), parts = [], dir = [], at = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      var head = function (sig, extra) {
        var b = new DataView(new ArrayBuffer(extra ? 46 : 30)), o = extra ? 2 : 0;
        b.setUint32(0, sig, true);
        if (extra) b.setUint16(4, 20, true);
        b.setUint16(4 + o, 20, true); b.setUint16(6 + o, 0x800, true); b.setUint16(12 + o, 0x21, true);
        b.setUint32(14 + o, crc, true); b.setUint32(18 + o, data.length, true); b.setUint32(22 + o, data.length, true); b.setUint16(26 + o, name.length, true);
        if (extra) b.setUint32(42, at, true);
        return new Uint8Array(b.buffer);
      };
      dir.push(head(0x02014b50, true), name);
      parts.push(head(0x04034b50, false), name, data);
      at += 30 + name.length + data.length;
    });
    var size = dir.reduce(function (s, p) { return s + p.length; }, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
    return new Blob(parts.concat(dir, [new Uint8Array(end.buffer)]), { type: 'application/zip' });
  }

  function iso(date, time, offsetMin) {
    var a = Math.abs(offsetMin), p = function (n) { return String(n).padStart(2, '0'); };
    return date + 'T' + (time.length === 5 ? time + ':00' : time) + (offsetMin < 0 ? '-' : '+') + p(Math.floor(a / 60)) + ':' + p(a % 60);
  }

  // Camtrap DP 1.0.1. Only finished deployments with coordinates can be described by the standard.
  function camtrapDp(rows, deployments, species, project, offsetMin) {
    var B = 'https://raw.githubusercontent.com/tdwg/camtrap-dp/1.0.1/';
    var deps = deployments.filter(function (d) { return d.latitude !== '' && d.longitude !== '' && d.start && d.end; });
    var ok = {}, sci = {}, left = 0;
    deps.forEach(function (d) { ok[d.id] = true; });
    species.forEach(function (s) { sci[s.common] = s.scientific; });
    var D = [['deploymentID', 'locationID', 'locationName', 'latitude', 'longitude', 'deploymentStart', 'deploymentEnd', 'cameraID', 'habitat', 'deploymentTags', 'deploymentComments']];
    deps.forEach(function (d) { D.push([d.id, d.station, d.station, d.latitude, d.longitude, iso(d.start, '00:00', offsetMin), iso(d.end, '23:59:59', offsetMin), d.camera, d.habitat, d.treatment ? 'treatment:' + d.treatment : '', d.notes]); });
    var M = [['mediaID', 'deploymentID', 'captureMethod', 'timestamp', 'filePath', 'filePublic', 'fileName', 'fileMediatype']];
    var O = [['observationID', 'deploymentID', 'mediaID', 'eventID', 'eventStart', 'eventEnd', 'observationLevel', 'observationType', 'scientificName', 'count', 'behavior', 'classificationMethod', 'observationComments']];
    var types = { animal: 'animal', human: 'human', empty: 'blank', unidentified: 'unknown' }, used = {}, dates = [];
    var spans = {};
    rows.forEach(function (o) {
      if (!o.date || !o.time) return;
      var k = o.eventId || o.id, t = iso(o.date, o.time, offsetMin), s = spans[k] = spans[k] || [t, t];
      if (t < s[0]) s[0] = t; if (t > s[1]) s[1] = t;
    });
    rows.forEach(function (o) {
      if (!o.deployment || !ok[o.deployment.id] || !o.date || !o.time) { left++; return; }
      var ext = (o.fileName.match(/\.(\w+)$/) || ['', ''])[1].toLowerCase(), mime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', avi: 'video/x-msvideo', mov: 'video/quicktime' }[ext] || '';
      var k = o.eventId || o.id, hasMedia = !!(o.mediaLink && mime), ts = iso(o.date, o.time, offsetMin), name = o.cls === 'animal' ? sci[o.species] || '' : '';
      if (hasMedia) M.push([o.id, o.deployment.id, 'activityDetection', ts, o.mediaLink, 'false', o.fileName, mime]);
      O.push([o.id + '-obs', o.deployment.id, hasMedia ? o.id : '', k, hasMedia ? ts : spans[k][0], hasMedia ? ts : spans[k][1], hasMedia ? 'media' : 'event', types[o.cls], name, o.cls === 'animal' ? o.count : '', o.cls === 'animal' ? o.behavior : '', /AI/.test(o.timeSource + o.notes) ? 'machine' : 'human', (o.cls === 'animal' && !name ? 'Species: ' + o.species + '. ' : '') + o.notes]);
      if (name) used[name] = o.species;
      dates.push(o.date);
    });
    if (!deps.length) return null;
    var lat = deps.map(function (d) { return +d.latitude; }), lng = deps.map(function (d) { return +d.longitude; });
    var x0 = Math.min.apply(null, lng), x1 = Math.max.apply(null, lng), y0 = Math.min.apply(null, lat), y1 = Math.max.apply(null, lat);
    var res = function (n) { return { name: n, path: n + '.csv', profile: 'tabular-data-resource', format: 'csv', mediatype: 'text/csv', encoding: 'utf-8', schema: B + n + '-table-schema.json' }; };
    var pkg = {
      resources: ['deployments', 'media', 'observations'].map(res), profile: B + 'camtrap-dp-profile.json', name: project.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title: project,
      created: new Date().toISOString(), contributors: [{ title: 'The Liana Trust', role: 'rightsHolder' }],
      project: { title: project, samplingDesign: 'targeted', captureMethod: ['activityDetection'], individualAnimals: false, observationLevel: ['media', 'event'] },
      spatial: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]], bbox: [x0, y0, x1, y1] },
      temporal: { start: deps.map(function (d) { return d.start; }).sort()[0], end: deps.map(function (d) { return d.end; }).sort().pop() },
      taxonomic: Object.keys(used).map(function (n) { return { scientificName: n, vernacularNames: { eng: used[n] } }; })
    };
    return { files: [{ name: 'datapackage.json', text: JSON.stringify(pkg, null, 2) }, { name: 'deployments.csv', text: csv(D) }, { name: 'media.csv', text: csv(M) }, { name: 'observations.csv', text: csv(O) }], left: left, skippedDeployments: deployments.length - deps.length };
  }

  return { csv: csv, zip: zip, camtrapDp: camtrapDp };
})();
