// Memory card reading (times, duplicates, bursts) and the on-device upload queue.
var SnapImport = (function () {
  'use strict';

  var SMALL_FILE = 8 * 1024 * 1024;
  var CHUNK = 4 * 1024 * 1024; // Drive needs multiples of 256 KB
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

  var TEMP_FOLDER = 'SnapWild temporary files';

  function createQueue(api, onChange) {
    var dbp = null, running = false, again = false, timer = null, live = {}, sending = {}, copyJobs = {}, copying = false;
    var folder = null, dir = null, copyError = '', bytesPerSecond = 0;
    var streak = 0, pausedUntil = 0, pausedWhy = '';
    var saved = 0, duplicates = 0, doneFiles = 0, doneWeight = 0;

    function db() { return dbp || (dbp = openDb()); }
    function tx(mode, fn) {
      return db().then(function (d) {
        return new Promise(function (ok, no) {
          var t = d.transaction(['queue', 'files'], mode), out = fn(t.objectStore('queue'), t.objectStore('files'));
          t.oncomplete = function () { ok(out && out.result); };
          t.onerror = t.onabort = function () { no(t.error || new Error('This device could not store the tags')); };
        });
      });
    }
    function all() { return tx('readonly', function (q) { return q.getAll(); }); }

    // Reads and writes in one step, so an item that finished meanwhile is never put back.
    function change(ids, fn) {
      var found = 0;
      return tx('readwrite', function (q) {
        ids.forEach(function (id) {
          q.get(id).onsuccess = function (e) { var i = e.target.result; if (i) { found++; fn(i); q.put(i); } };
        });
      }).then(function () { return found; });
    }

    function drop(ids) {
      return tx('readwrite', function (q, f) { ids.forEach(function (id) { q.delete(id); f.delete(id); }); }).then(function () { ids.forEach(function (id) { delete live[id]; }); });
    }

    // ----- What each item is waiting for -----
    function isDone(i) { return i.status === 'done'; }
    function needsCard(i) { return !isDone(i) && !!i.direct && !live[i.id] && !i.copied; }
    function needsFolder(i) { return !isDone(i) && !!i.copied && !live[i.id] && !dir; }
    function weight(i) { return Math.max(i.size, 5000); }

    function notify() {
      return all().then(function (items) {
        var card = items.filter(needsCard), locked = items.filter(needsFolder), left = items.filter(isDone);
        var rest = items.filter(function (i) { return !isDone(i) && !needsCard(i) && !needsFolder(i); });
        var bad = rest.filter(function (i) { return i.status === 'failed'; }), pending = rest.filter(function (i) { return i.status !== 'failed'; });
        pending.sort(function (a, b) { return (sending[b.id] ? 1 : 0) - (sending[a.id] ? 1 : 0) || a.created - b.created; });
        if (!rest.some(function (i) { return i.temp && !i.copied && live[i.id]; })) copyError = '';
        onChange({ offline: pending.some(function (i) { return i.error && !i.tries && i.nextAt > Date.now(); }), pending: pending, failed: bad, card: card, locked: locked, leftover: left, onCard: Object.keys(live).length, saved: saved, duplicates: duplicates, doneFiles: doneFiles,
          paused: pausedUntil > Date.now() ? pausedWhy : '', copyError: copyError, folder: folder ? folder.name : '' });
        if (!pending.length) { doneFiles = 0; doneWeight = 0; }
      });
    }

    // Google only confirms whole parts, so progress inside a part is estimated from the measured speed.
    function percent(id) {
      var s = sending[id];
      if (!s || !s.size) return 0;
      var guess = s.part ? Math.min(s.part * 0.95, (Date.now() - s.at) / 1000 * (bytesPerSecond || 60000)) : 0;
      return Math.min(99, Math.floor((s.sent + guess) / s.size * 100));
    }

    function overall(pending) {
      var total = doneWeight, now = doneWeight;
      pending.forEach(function (i) { total += weight(i); now += weight(i) * percent(i.id) / 100; });
      return total ? Math.min(pending.length ? 99 : 100, Math.floor(now / total * 100)) : 100;
    }

    // Resolves once the tags are stored on this device. Files are copied only when a folder was chosen.
    function add(list, copy) {
      return tx('readwrite', function (q) {
        list.forEach(function (x) {
          var id = x.entry.recordId, ext = x.file ? (x.file.name.match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase() : '';
          q.put({ id: id, project: x.project, entry: x.entry, name: x.file ? x.file.name : '', hasFile: !!x.file, direct: !!x.file, temp: x.file && copy && dir ? id + ext : '', copied: false,
            size: x.file ? x.file.size : 0, mime: x.mime || '', status: 'pending', tries: 0, nextAt: 0, error: '', created: Date.now() });
          if (x.file) live[id] = x.file;
        });
      }).then(function () { notify(); run(); copyAll(); }, function (e) {
        list.forEach(function (x) { delete live[x.entry.recordId]; });
        throw e;
      });
    }

    // ----- Temporary copies -----
    function openFolder(handle) {
      return handle.getDirectoryHandle(TEMP_FOLDER, { create: true }).then(function (d) { folder = handle; dir = d; copyError = ''; });
    }

    function setFolder(handle) {
      return handle.getDirectoryHandle('DCIM').then(function () { return true; }, function () { return false; }).then(function (isCard) {
        if (isCard) throw new Error('That looks like the memory card. Choose a folder on this computer.');
        return Promise.all([all(), folder ? folder.isSameEntry(handle) : true]);
      }).then(function (r) {
        if (!r[1] && r[0].some(function (i) { return i.copied; })) throw new Error('Files are still waiting in "' + folder.name + '". Let them finish before changing the folder.');
        return openFolder(handle);
      }).then(function () {
        return tx('readwrite', function (q, f) { f.put(handle, 'folder'); });
      }).then(afterFolder);
    }

    function restoreFolder() {
      return tx('readonly', function (q, f) { return f.get('folder'); }).then(function (handle) {
        if (!handle || !handle.queryPermission) return null;
        folder = handle;
        return handle.queryPermission({ mode: 'readwrite' }).then(function (p) { return p === 'granted' ? openFolder(handle) : null; });
      }).catch(function () { dir = null; }).then(afterFolder);
    }

    // Must be called from a click, because the browser asks the person.
    function allowFolder() {
      if (!folder) return Promise.reject(new Error('Choose a folder first'));
      return folder.requestPermission({ mode: 'readwrite' }).then(function (p) {
        if (p !== 'granted') throw new Error('Access to "' + folder.name + '" was not allowed');
        return openFolder(folder);
      }).then(afterFolder);
    }

    function afterFolder() {
      return (dir ? all().then(function (items) { return finish(items.filter(isDone)); }) : Promise.resolve()).then(function () { notify(); run(); copyAll(); });
    }

    function deleteCopy(name) {
      if (!dir) return Promise.resolve(false);
      return dir.removeEntry(name).then(function () { return true; }, function (e) { return e.name === 'NotFoundError'; });
    }

    function copyAll() {
      if (copying || !dir || copyError) return;
      copying = true;
      all().then(function next(items) {
        var i = items.filter(function (x) { return x.temp && !x.copied && !isDone(x) && live[x.id]; })[0];
        if (!i || !dir || copyError) return null;
        copyJobs[i.id] = copyOne(i);
        return copyJobs[i.id].then(function () { delete copyJobs[i.id]; notify(); return all().then(next); });
      }).catch(function (e) { copyError = e.message; }).then(function () { copying = false; });
    }

    function copyOne(i) {
      var file = live[i.id], handle;
      return dir.getFileHandle(i.temp, { create: true }).then(function (h) { handle = h; return h.createWritable(); })
        .then(function (w) { return file.stream().pipeTo(w); })
        .then(function () { return handle.getFile(); })
        .then(function (f) { if (f.size !== i.size) throw new Error('the copy is incomplete'); return change([i.id], function (x) { x.copied = true; }); })
        .then(function (kept) { if (kept) { delete live[i.id]; run(); } else return deleteCopy(i.temp); })
        .catch(function (err) {
          return deleteCopy(i.temp).then(function () { return file.slice(0, 1).arrayBuffer(); }).then(function () { copyError = err.message || String(err); }, function () { delete live[i.id]; });
        });
    }

    // Removes finished items, deleting their temporary copy first.
    function finish(items) {
      var plain = items.filter(function (i) { return !i.temp; }).map(function (i) { return i.id; }), copies = items.filter(function (i) { return i.temp; });
      return drop(plain).then(function () {
        return change(copies.map(function (i) { return i.id; }), function (i) { i.status = 'done'; });
      }).then(function () {
        return Promise.all(copies.map(function (i) {
          delete live[i.id];
          return Promise.resolve(copyJobs[i.id]).then(function () { return all(); }).then(function (now) {
            var x = now.filter(function (n) { return n.id === i.id; })[0];
            if (!x) return null;
            return (x.copied || dir ? deleteCopy(i.temp) : Promise.resolve(true)).then(function (gone) { return gone ? drop([i.id]) : null; });
          });
        }));
      });
    }

    // ----- Sending -----
    function toBase64(blob) {
      return new Promise(function (ok, no) {
        var r = new FileReader();
        r.onload = function () { ok(r.result.slice(r.result.indexOf(',') + 1)); };
        r.onerror = function () { no(r.error); };
        r.readAsDataURL(blob);
      });
    }

    function fileOf(item) {
      if (live[item.id]) return Promise.resolve(live[item.id]);
      if (item.copied) return dir.getFileHandle(item.temp).then(function (h) { return h.getFile(); });
      return tx('readonly', function (q, f) { return f.get(item.id); });
    }

    function sendPart(item, part, call) {
      var s = sending[item.id];
      s.part = part; s.at = Date.now();
      return call().then(function (r) {
        var seconds = (Date.now() - s.at) / 1000, speed = part / Math.max(0.2, seconds);
        bytesPerSecond = bytesPerSecond ? bytesPerSecond * 0.6 + speed * 0.4 : speed;
        s.part = 0;
        return r;
      });
    }

    function sendFile(item) {
      sending[item.id] = { size: item.size, sent: 0, part: 0, at: 0 };
      return fileOf(item).then(function (file) {
        if (!file) throw new Error('The stored file is missing. Import it again from the card.');
        if (item.size <= SMALL_FILE) {
          return toBase64(file).then(function (data) {
            return sendPart(item, item.size, function () { return api('uploadSmall', { project: item.project, entry: item.entry, mimeType: item.mime, fileData: data }); });
          });
        }
        var step = function (r) {
          if (r.saved) return r;
          if (r.complete) return api('finishUpload', { project: item.project, entry: item.entry });
          var from = r.offset, blob = file.slice(from, from + CHUNK);
          sending[item.id].sent = from;
          return toBase64(blob).then(function (data) {
            return sendPart(item, blob.size, function () { return api('uploadChunk', { recordId: item.id, offset: from, data: data }); });
          }).then(function (n) {
            if (!n.complete && !(n.offset > from)) throw new Error('The upload is not advancing');
            return step(n);
          });
        };
        return api('startUpload', { project: item.project, entry: item.entry, size: item.size, mimeType: item.mime }).then(step);
      });
    }

    function sent(items, r) {
      streak = 0;
      saved += items.length;
      duplicates += (r && r.duplicates) || 0;
      items.forEach(function (i) { doneWeight += weight(i); if (i.hasFile) doneFiles++; });
      return finish(items);
    }

    function failed(items, err) {
      // The card or the folder went away: wait for it instead of counting a failure.
      if (items[0].direct && /^Not(Readable|Found|Allowed)Error$/.test(err.name)) {
        var i = items[0];
        if (live[i.id]) { delete live[i.id]; return Promise.resolve(); }
        if (err.name === 'NotAllowedError') { dir = null; return Promise.resolve(); }
        return change([i.id], function (x) { x.copied = false; });
      }
      if (!err.offline && ++streak >= 4) { pausedUntil = Date.now() + 300000; pausedWhy = err.message; }
      return change(items.map(function (x) { return x.id; }), function (x) {
        x.error = err.message;
        if (err.offline) { x.nextAt = Date.now() + 15000; return; }
        x.tries++;
        x.nextAt = Date.now() + Math.min(300000, 5000 * Math.pow(3, x.tries - 1));
        if (x.tries >= MAX_SERVER_TRIES) x.status = 'failed';
      });
    }

    function work() {
      return all().then(function (items) {
        items = items.filter(function (i) { return i.status === 'pending' && !needsCard(i) && !needsFolder(i); });
        var now = Date.now(), ready = pausedUntil > now ? [] : items.filter(function (i) { return i.nextAt <= now; }).sort(function (a, b) { return a.created - b.created; });
        if (!ready.length) {
          clearTimeout(timer);
          var at = Math.max(pausedUntil, Math.min.apply(null, items.map(function (i) { return i.nextAt; })));
          if (items.length) timer = setTimeout(run, Math.max(1000, at - now));
          return;
        }
        var project = ready[0].project, jobs = [];
        var plain = ready.filter(function (i) { return !i.hasFile && i.project === project; }).slice(0, 50);
        if (plain.length) jobs.push({ items: plain, go: function () { return api('addEntries', { project: project, entries: plain.map(function (i) { return i.entry; }) }); } });
        ready.filter(function (i) { return i.hasFile; }).slice(0, 2).forEach(function (i) { jobs.push({ items: [i], go: function () { return sendFile(i); } }); });
        var stop = false;
        var going = Promise.all(jobs.map(function (j) {
          return j.go().then(function (r) { return sent(j.items, r); }, function (err) {
            if (err.code === 'AUTH' || err.code === 'SETUP') { stop = true; return null; }
            // One bad record must not hold back the rest of its batch.
            if (!err.offline && j.items.length > 1) {
              return j.items.reduce(function (p, i) {
                return p.then(function () { return api('addEntries', { project: i.project, entries: [i.entry] }).then(function (r) { return sent([i], r); }, function (e) { return failed([i], e); }); });
              }, Promise.resolve());
            }
            return failed(j.items, err);
          }).then(function () { j.items.forEach(function (i) { delete sending[i.id]; }); return notify(); });
        }));
        notify();
        return going.then(function () { if (!stop) return work(); });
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
        items.forEach(function (i) { if (i.project === project && (needsCard(i) || needsFolder(i)) && byKey[i.entry.fileKey]) { live[i.id] = byKey[i.entry.fileKey]; found++; } });
        return found ? retry().then(function () { return found; }) : 0;
      });
    }

    function retry() {
      streak = 0; pausedUntil = 0; copyError = '';
      return all().then(function (items) {
        return change(items.filter(function (i) { return !isDone(i); }).map(function (i) { return i.id; }), function (i) { if (!isDone(i)) { i.status = 'pending'; i.tries = 0; i.nextAt = 0; } });
      }).then(function () { notify(); run(); copyAll(); });
    }

    window.addEventListener('online', retry);
    return {
      add: add, all: all, run: run, retry: retry, attach: attach, notify: notify, percent: percent, overall: overall,
      setFolder: setFolder, restoreFolder: restoreFolder, allowFolder: allowFolder, folderName: function () { return folder ? folder.name : ''; }, folderReady: function () { return !!dir; },
      discard: function (items) { return finish(items).then(notify); }, forget: function (items) { return drop(items.map(function (i) { return i.id; })).then(notify); }
    };
  }

  return { readExif: readExif, readAviDate: readAviDate, parseOverlay: parseOverlay, shiftStamp: shiftStamp, fileKey: fileKey, scanFiles: scanFiles, groupBursts: groupBursts, readAiResults: readAiResults, createQueue: createQueue };
})();
