// Memory card reading (times, duplicates, bursts) and the on-device upload queue.
var SnapImport = (function () {
  'use strict';

  var SMALL_FILE = 8 * 1024 * 1024;
  var CHUNK = 8 * 1024 * 1024; // Drive needs multiples of 256 KB
  var MAX_SERVER_TRIES = 5;

  // ===== Camera times =====
  function stamp(y, mo, d, h, mi, s) {
    var date = SnapStats.normalizeDate(y + '-' + mo + '-' + d);
    var time = SnapStats.normalizeTime(h + ':' + mi + (s ? ':' + s : ''));
    return date && time && +y >= 2000 ? { date: date, time: time } : null;
  }

  function readExif(buffer) {
    var v = new DataView(buffer), len = v.byteLength;
    if (len < 12 || v.getUint16(0) !== 0xFFD8) return null;
    var p = 2;
    while (p + 4 < len && v.getUint8(p) === 0xFF) {
      var marker = v.getUint8(p + 1), size = v.getUint16(p + 2);
      if (marker === 0xE1 && p + 10 < len && v.getUint32(p + 4) === 0x45786966) {
        try { return readTiff(v, p + 10); } catch (e) { return null; }
      }
      if (marker === 0xDA || size < 2) break;
      p += 2 + size;
    }
    return null;
  }

  function readTiff(v, base) {
    var le = v.getUint16(base) === 0x4949, tags = {};
    function readIfd(off) {
      var n = v.getUint16(base + off, le);
      for (var i = 0; i < n; i++) {
        var e = base + off + 2 + i * 12, tag = v.getUint16(e, le), type = v.getUint16(e + 2, le), count = v.getUint32(e + 4, le);
        if (type === 2 && count < 200) {
          var at = count > 4 ? base + v.getUint32(e + 8, le) : e + 8, s = '';
          for (var j = 0; j < count; j++) { var c = v.getUint8(at + j); if (!c) break; s += String.fromCharCode(c); }
          tags[tag] = s.trim();
        } else if (tag === 0x8769) tags[tag] = v.getUint32(e + 8, le);
      }
    }
    readIfd(v.getUint32(base + 4, le));
    if (tags[0x8769]) { try { readIfd(tags[0x8769]); } catch (e) { /* keep what was read */ } }
    var m = (tags[0x9003] || tags[0x9004] || tags[0x0132] || '').match(/^(\d{4})\D(\d{2})\D(\d{2})\D(\d{2}):(\d{2}):(\d{2})/);
    return { stamp: m ? stamp(m[1], m[2], m[3], m[4], m[5], m[6]) : null, camera: [tags[0x010F], tags[0x0110]].filter(Boolean).join(' ') };
  }

  // AVI files from many trail cameras hold a text date in an IDIT block.
  function readAviDate(buffer) {
    var bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 65536)), s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    var at = s.indexOf('IDIT');
    if (s.slice(0, 4) !== 'RIFF' || at < 0) return null;
    var m = s.slice(at + 8, at + 60).match(/([A-Za-z]{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\d{4})/);
    var mo = m ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[1].toLowerCase()) : -1;
    return mo >= 0 ? stamp(m[6], mo / 3 + 1, m[2], m[3], m[4], m[5]) : null;
  }

  // order: 'dmy', 'mdy' or 'auto'. In auto mode an ambiguous date is only used when the file date settles it.
  function parseOverlay(textIn, order, fileDate) {
    var t = String(textIn || '').replace(/\n/g, ' ').replace(/(\d)[oO]|[oO](?=\d)/g, function (m, d) { return d ? d + '0' : '0'; }).replace(/[|lI](?=[\d:\/.-])/g, '1');
    var out = { date: '', time: '', ambiguous: false }, m, y, a, b;
    if ((m = t.match(/(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/))) out.date = SnapStats.normalizeDate(m[1] + '-' + m[2] + '-' + m[3]);
    else if ((m = t.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?!\d)/))) {
      y = m[3].length === 2 ? '20' + m[3] : m[3]; a = +m[1]; b = +m[2];
      var dmy = SnapStats.normalizeDate(y + '-' + b + '-' + a), mdy = SnapStats.normalizeDate(y + '-' + a + '-' + b);
      if (order === 'dmy') out.date = dmy;
      else if (order === 'mdy') out.date = mdy;
      else if (!dmy || !mdy || dmy === mdy) out.date = dmy || mdy;
      else {
        var near = [dmy, mdy].filter(function (d) { return fileDate && Math.abs(SnapStats.dayNumber(d) - SnapStats.dayNumber(fileDate)) <= 1; });
        if (near.length === 1) out.date = near[0]; else out.ambiguous = true;
      }
    }
    if (out.date && +out.date.slice(0, 4) < 2000) out.date = '';
    m = t.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp])?\.?\s?[Mm]?/);
    if (m) out.time = SnapStats.normalizeTime(m[1] + ':' + m[2] + (m[3] ? ':' + m[3] : '') + (m[4] ? m[4] + 'm' : ''));
    return out;
  }

  function shiftStamp(st, ms) {
    var w = SnapStats.wallMs(st);
    if (!ms || w === null) return st;
    var iso = new Date(w + ms).toISOString();
    return { date: iso.slice(0, 10), time: SnapStats.normalizeTime(iso.slice(11, 19)) };
  }

  function localStamp(ms) {
    var d = new Date(ms);
    return stamp(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), String(d.getMinutes()).padStart(2, '0'), String(d.getSeconds()).padStart(2, '0')) || { date: '', time: '' };
  }

  // Identifies a file by size plus its first and last 128 KB, which is fast even for long videos.
  function fileKey(file) {
    var part = 131072;
    return new Blob([file.slice(0, part), file.slice(Math.max(0, file.size - part))]).arrayBuffer().then(function (buf) {
      return crypto.subtle.digest('SHA-256', buf);
    }).then(function (h) {
      return file.size + '-' + Array.from(new Uint8Array(h)).slice(0, 12).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
  }

  function scanFile(file) {
    return Promise.all([file.slice(0, 262144).arrayBuffer(), fileKey(file)]).then(function (r) {
      var exif = readExif(r[0]), st = exif && exif.stamp, source = 'camera';
      if (!st) st = readAviDate(r[0]);
      if (!st) { st = localStamp(file.lastModified); source = 'file date'; }
      return { file: file, key: r[1], original: st, date: st.date, time: st.time, source: source, camera: exif ? exif.camera : '' };
    });
  }

  function scanFiles(files, onProgress) {
    var out = [], next = 0, done = 0, failed = [];
    function run() {
      if (next >= files.length) return Promise.resolve();
      var f = files[next++];
      return scanFile(f).then(function (x) { out.push(x); }, function () { failed.push(f.name); }).then(function () { onProgress(++done, files.length); return run(); });
    }
    return Promise.all([run(), run(), run(), run(), run(), run()]).then(function () { return { items: out, failed: failed }; });
  }

  function groupBursts(items, gapSeconds) {
    var sorted = items.slice().sort(function (a, b) {
      return (a.date + a.time.padEnd(8, ':00')).localeCompare(b.date + b.time.padEnd(8, ':00')) || a.file.name.localeCompare(b.file.name, undefined, { numeric: true });
    });
    var events = [], last = null;
    sorted.forEach(function (it) {
      var w = SnapStats.wallMs(it);
      if (!last || w === null || last.w === null || w - last.w > gapSeconds * 1000 || !gapSeconds) events.push({ id: crypto.randomUUID(), items: [] });
      events[events.length - 1].items.push(it);
      last = { w: w };
    });
    return events;
  }

  // Standard MegaDetector / SpeciesNet batch output, matched by file name.
  function readAiResults(json) {
    var cats = json.detection_categories || { 1: 'animal', 2: 'person', 3: 'vehicle' }, labels = json.classification_categories || {}, byPath = {}, byName = {};
    if (!Array.isArray(json.images)) throw new Error('This is not a MegaDetector results file');
    json.images.forEach(function (im) {
      if (!im.file || im.failure || !Array.isArray(im.detections)) return;
      var best = { conf: 0, cat: 'empty', label: '' };
      im.detections.forEach(function (d) {
        if (d.conf <= best.conf) return;
        var c = (d.classifications || [])[0];
        best = { conf: d.conf, cat: cats[d.category] === 'animal' ? 'animal' : 'human', label: c ? labels[c[0]] || '' : '' };
      });
      var path = im.file.replace(/\\/g, '/').toLowerCase(), name = path.split('/').pop();
      byPath[path] = best;
      byName[name] = byName[name] === undefined ? best : null; // the same name in two folders cannot be matched safely
    });
    return function (file) {
      var rel = (file.webkitRelativePath || file.name).toLowerCase(), hit = byPath[rel] || byPath[rel.split('/').slice(1).join('/')];
      return hit || byName[file.name.toLowerCase()] || null;
    };
  }

  // ===== Upload queue =====
  function openDb() {
    return new Promise(function (ok, no) {
      var r = indexedDB.open('snapwild', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('queue', { keyPath: 'id' }); r.result.createObjectStore('files'); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { no(r.error); };
    });
  }

  function createQueue(api, onChange) {
    var dbp = null, running = false, again = false, timer = null, saved = 0, live = {};
    function db() { return dbp || (dbp = openDb()); }
    function tx(mode, fn) {
      return db().then(function (d) {
        return new Promise(function (ok, no) {
          var t = d.transaction(['queue', 'files'], mode), out = fn(t.objectStore('queue'), t.objectStore('files'));
          t.oncomplete = function () { ok(out && out.result); };
          t.onerror = t.onabort = function () { no(t.error || new Error('This device could not store the file')); };
        });
      });
    }
    function all() { return tx('readonly', function (q) { return q.getAll(); }); }
    function put(item) { return tx('readwrite', function (q) { q.put(item); }); }
    function remove(ids) { return tx('readwrite', function (q, f) { ids.forEach(function (id) { q.delete(id); f.delete(id); }); }).then(function () { ids.forEach(function (id) { delete live[id]; }); }); }
    // Files are read from the card as they upload, so after a reload the card must be chosen again.
    function needsCard(i) { return !!i.direct && !live[i.id]; }

    function notify() {
      return all().then(function (items) {
        var failed = items.filter(function (i) { return i.status === 'failed' && !needsCard(i); }), card = items.filter(needsCard);
        onChange({ pending: items.length - failed.length - card.length, reading: Object.keys(live).length, card: card, failed: failed, saved: saved });
      });
    }

    // Resolves once the tags are stored on this device. The files themselves are not copied.
    function add(list) {
      return tx('readwrite', function (q) {
        list.forEach(function (x) {
          q.put({ id: x.entry.recordId, project: x.project, entry: x.entry, hasFile: !!x.file, direct: !!x.file, size: x.file ? x.file.size : 0, mime: x.mime || '', status: 'pending', tries: 0, nextAt: 0, error: '', created: Date.now() });
        });
      }).then(function () {
        list.forEach(function (x) { if (x.file) live[x.entry.recordId] = x.file; });
        notify();
        run();
      });
    }

    function toBase64(blob) {
      return new Promise(function (ok, no) {
        var r = new FileReader();
        r.onload = function () { ok(r.result.slice(r.result.indexOf(',') + 1)); };
        r.onerror = function () { no(r.error); };
        r.readAsDataURL(blob);
      });
    }

    function sendFile(item) {
      return (item.direct ? Promise.resolve(live[item.id]) : tx('readonly', function (q, f) { return f.get(item.id); })).then(function (file) {
        if (!file) throw new Error('The stored file is missing. Import it again from the card.');
        if (item.size <= SMALL_FILE) {
          return toBase64(file).then(function (data) { return api('uploadSmall', { project: item.project, entry: item.entry, mimeType: item.mime, fileData: data }); });
        }
        var finish = function () { return api('finishUpload', { project: item.project, entry: item.entry }); };
        var step = function (r) {
          if (r.saved) return r;
          if (r.complete) return finish();
          var from = r.offset;
          return toBase64(file.slice(from, from + CHUNK)).then(function (data) {
            return api('uploadChunk', { recordId: item.id, offset: from, data: data });
          }).then(function (n) {
            if (!n.complete && !(n.offset > from)) throw new Error('The upload is not advancing');
            return step(n);
          });
        };
        return api('startUpload', { project: item.project, entry: item.entry, size: item.size, mimeType: item.mime }).then(step);
      });
    }

    function failed(items, err) {
      return Promise.all(items.map(function (item) {
        // The card was taken out: wait for it instead of counting a failure.
        if (item.direct && /^Not(Readable|Found)Error$/.test(err.name)) { delete live[item.id]; return null; }
        item.error = err.message;
        if (err.offline) item.nextAt = Date.now() + 15000;
        else {
          item.tries++;
          item.nextAt = Date.now() + Math.min(300000, 5000 * Math.pow(3, item.tries - 1));
          if (item.tries >= MAX_SERVER_TRIES) item.status = 'failed';
        }
        return put(item);
      }));
    }

    function work() {
      return all().then(function (items) {
        items = items.filter(function (i) { return !needsCard(i); });
        var ready = items.filter(function (i) { return i.status === 'pending' && i.nextAt <= Date.now(); }).sort(function (a, b) { return a.created - b.created; });
        if (!ready.length) {
          var waiting = items.filter(function (i) { return i.status === 'pending'; });
          clearTimeout(timer);
          if (waiting.length) timer = setTimeout(run, Math.max(1000, Math.min.apply(null, waiting.map(function (i) { return i.nextAt; })) - Date.now()));
          return;
        }
        var project = ready[0].project, jobs = [];
        var plain = ready.filter(function (i) { return !i.hasFile && i.project === project; }).slice(0, 50);
        if (plain.length) jobs.push({ items: plain, go: function () { return api('addEntries', { project: project, entries: plain.map(function (i) { return i.entry; }) }); } });
        ready.filter(function (i) { return i.hasFile; }).slice(0, 2).forEach(function (i) { jobs.push({ items: [i], go: function () { return sendFile(i); } }); });
        var stop = false;
        return Promise.all(jobs.map(function (j) {
          return j.go().then(function () {
            saved += j.items.length;
            return remove(j.items.map(function (i) { return i.id; }));
          }, function (err) {
            if (err.code === 'AUTH' || err.code === 'SETUP') { stop = true; return; }
            // One bad record must not hold back the rest of its batch.
            if (!err.offline && j.items.length > 1) {
              return j.items.reduce(function (p, i) {
                return p.then(function () {
                  return api('addEntries', { project: i.project, entries: [i.entry] }).then(function () { saved++; return remove([i.id]); }, function (e) { return failed([i], e); });
                });
              }, Promise.resolve());
            }
            return failed(j.items, err);
          });
        })).then(notify).then(function () { if (!stop) return work(); });
      });
    }

    function run() {
      if (running) { again = true; return; }
      running = true;
      var go = navigator.locks ? navigator.locks.request('snapwild-uploads', work) : work();
      Promise.resolve(go).catch(function (e) { console.error('Upload queue:', e); }).then(function () {
        running = false;
        if (again) { again = false; run(); }
      });
    }

    // Gives waiting uploads their files back when the same card is chosen again.
    function attach(project, scanned) {
      var byKey = {}, found = 0;
      scanned.forEach(function (s) { byKey[s.key] = s.file; });
      return all().then(function (items) {
        items.forEach(function (i) { if (i.project === project && needsCard(i) && byKey[i.entry.fileKey]) { live[i.id] = byKey[i.entry.fileKey]; found++; } });
        if (found) retry();
        return found;
      });
    }

    function retry() {
      return all().then(function (items) {
        return Promise.all(items.map(function (i) { i.status = 'pending'; i.tries = 0; i.nextAt = 0; return put(i); }));
      }).then(function () { notify(); run(); });
    }

    window.addEventListener('online', retry);
    return { add: add, all: all, run: run, retry: retry, attach: attach, notify: notify, remove: function (ids) { return remove(ids).then(notify); } };
  }

  return { readExif: readExif, readAviDate: readAviDate, parseOverlay: parseOverlay, shiftStamp: shiftStamp, fileKey: fileKey, scanFiles: scanFiles, groupBursts: groupBursts, readAiResults: readAiResults, createQueue: createQueue };
})();
