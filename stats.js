// Shared by the web app and the Apps Script backend: pure functions, no DOM or network.
var SnapStats = (function () {
  'use strict';

  var DAY_MS = 86400000;
  var MIN_CURVE = 10;
  var MIN_RELIABLE = 30;

  // ===== Dates and times =====
  function pad(n) { return String(n).padStart(2, '0'); }

  function normalizeDate(v) {
    var m = String(v === null || v === undefined ? '' : v).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) return '';
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    var d = new Date(t);
    if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return '';
    return m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
  }

  function normalizeTime(v) {
    var s = String(v === null || v === undefined ? '' : v).trim();
    var iso = s.match(/T(\d{2}:\d{2}(?::\d{2})?)/);
    if (iso) s = iso[1];
    var m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?m?\.?$/i);
    if (!m) return '';
    var h = +m[1], min = +m[2];
    if (m[4]) {
      if (h < 1 || h > 12) return '';
      h = (h % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0);
    }
    if (h > 23 || min > 59) return '';
    return pad(h) + ':' + pad(min) + (m[3] && m[3] !== '00' ? ':' + m[3] : '');
  }

  function dayNumber(date) {
    var p = date.split('-');
    return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY_MS);
  }

  function dayString(n) { return new Date(n * DAY_MS).toISOString().slice(0, 10); }

  function timeFrac(o) {
    if (!o.time) return null;
    var p = o.time.split(':');
    return (+p[0] * 3600 + +p[1] * 60 + (+p[2] || 0)) / 86400;
  }

  // Wall-clock milliseconds: camera clocks carry no time zone, so none is applied.
  function wallMs(o) {
    if (!o.date) return null;
    var f = timeFrac(o);
    return f === null ? null : dayNumber(o.date) * DAY_MS + Math.round(f * DAY_MS);
  }

  // ===== Records =====
  function text(v) { return (v === null || v === undefined ? '' : v).toString().trim(); }

  // Empty and human pictures are false triggers. Returns 'empty', 'human' or '' for a typed species name.
  function falseType(name) {
    var n = text(name).toLowerCase();
    return /^(empty|blank|false trigger)$/.test(n) ? 'empty' : /^(humans?|persons?|people)$/.test(n) ? 'human' : '';
  }
  function isFalse(o) { return o.cls === 'empty' || o.cls === 'human'; }
  function falseRemark(cls, notes) { return 'False trigger: ' + cls + (notes ? '. ' + notes : ''); }
  function plainNotes(notes) { return text(notes).replace(/^False trigger: (empty|human)(\. )?/, ''); }

  function normalizeRow(row, customFields) {
    var species = text(row['Species']);
    var cls = text(row['Class']).toLowerCase() || (species ? 'animal' : 'unidentified');
    if (cls === 'animal') cls = falseType(species) || cls;
    var isFalseRow = cls === 'empty' || cls === 'human', notes = text(row['Notes']);
    if (isFalseRow) { species = ''; notes = falseRemark(cls, plainNotes(notes)); }
    var count = parseInt(row['Count'], 10);
    var o = {
      id: text(row['Record ID']),
      date: normalizeDate(row['Date']),
      time: normalizeTime(row['Time']),
      species: species,
      speciesRaw: species,
      count: isNaN(count) ? (cls === 'animal' ? 1 : 0) : count,
      behavior: text(row['Behavior']),
      feedingOn: text(row['Feeding On']),
      latitude: text(row['Latitude']),
      longitude: text(row['Longitude']),
      locationName: text(row['Location Name']),
      mediaLink: text(row['Media Link']),
      notes: notes,
      timestamp: row['Timestamp'] || '',
      featured: text(row['Featured']).toLowerCase() === 'yes',
      deploymentId: text(row['Deployment ID']),
      eventId: text(row['Event ID']),
      fileName: text(row['File Name']),
      fileKey: text(row['File Key']),
      timeSource: text(row['Time Source']),
      cls: cls,
      custom: {}
    };
    (customFields || []).forEach(function (f) { o.custom[f] = text(row[f]); });
    return o;
  }

  function speciesKey(name) {
    return String(name || '').toLowerCase().replace(/[-_]+/g, ' ').replace(/[^\p{L}\p{N} ]/gu, '')
      .replace(/\bgrey\b/g, 'gray').replace(/\s+/g, ' ').trim();
  }

  // Merges case, hyphen and spacing variants, then applies the species list and its aliases.
  function canonicalizeSpecies(obs, speciesList) {
    var known = {}, counts = {};
    (speciesList || []).forEach(function (s) {
      [s.common].concat(s.aliases || []).forEach(function (n) {
        var k = speciesKey(n);
        if (k && !known[k]) known[k] = s.common;
      });
    });
    obs.forEach(function (o) {
      var k = speciesKey(o.speciesRaw);
      if (!k) return;
      counts[k] = counts[k] || {};
      counts[k][o.speciesRaw] = (counts[k][o.speciesRaw] || 0) + 1;
    });
    var best = {};
    Object.keys(counts).forEach(function (k) {
      best[k] = known[k] || Object.keys(counts[k]).sort(function (a, b) {
        return counts[k][b] - counts[k][a] || (a < b ? -1 : 1);
      })[0];
    });
    obs.forEach(function (o) { if (o.speciesRaw) o.species = best[speciesKey(o.speciesRaw)] || o.speciesRaw; });
    return obs;
  }

  function linkDeployments(obs, deployments) {
    var byId = {};
    (deployments || []).forEach(function (d) { byId[d.id] = d; });
    obs.forEach(function (o) {
      var d = byId[o.deploymentId];
      if (!d && o.locationName) {
        var loc = o.locationName.toLowerCase();
        d = (deployments || []).filter(function (x) {
          return x.station.toLowerCase() === loc && o.date && x.start && o.date >= x.start && (!x.end || o.date <= x.end);
        })[0];
      }
      o.deployment = d || null;
      o.station = d ? d.station : (o.locationName || (o.latitude && o.longitude ? o.latitude + ', ' + o.longitude : ''));
      if (d) {
        if (!o.locationName) o.locationName = d.station;
        if (!o.latitude && d.latitude !== '') { o.latitude = String(d.latitude); o.longitude = String(d.longitude); }
      }
    });
    return obs;
  }

  // A burst is stored as one row per file; analyses must see it once.
  function collapseEvents(obs) {
    var byKey = {}, out = [];
    obs.forEach(function (o) {
      if (!o.eventId) { out.push(o); return; }
      var k = o.eventId + '|' + o.cls + '|' + o.species;
      var e = byKey[k];
      if (!e) {
        e = byKey[k] = Object.assign({}, o, { files: 1 });
        out.push(e);
        return;
      }
      e.files++;
      e.count = Math.max(e.count, o.count);
      e.featured = e.featured || o.featured;
      if (!e.mediaLink) e.mediaLink = o.mediaLink;
      if (wallMs(o) !== null && (wallMs(e) === null || wallMs(o) < wallMs(e))) { e.date = o.date; e.time = o.time; }
    });
    return out;
  }

  function independentEvents(obs, thresholdMin) {
    if (!thresholdMin) return obs.slice();
    var groups = {};
    obs.forEach(function (o) {
      var k = o.species + '|' + (o.station || '').toLowerCase();
      (groups[k] = groups[k] || []).push(o);
    });
    var out = [];
    Object.keys(groups).forEach(function (k) {
      var timed = groups[k].filter(function (o) { return wallMs(o) !== null; })
        .sort(function (a, b) { return wallMs(a) - wallMs(b); });
      var last = -Infinity, days = {};
      timed.forEach(function (o) {
        days[o.date] = true;
        if (wallMs(o) - last >= thresholdMin * 60000) { out.push(o); last = wallMs(o); }
      });
      // Without a time, independence cannot be judged: count at most one event per day.
      groups[k].forEach(function (o) {
        if (wallMs(o) === null && !days[o.date]) { days[o.date] = true; out.push(o); }
      });
    });
    return out;
  }

  // ===== Numerical helpers =====
  function rng(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sum(a) { return a.reduce(function (s, v) { return s + v; }, 0); }
  function mean(a) { return sum(a) / a.length; }
  function sd(a) { var m = mean(a); return Math.sqrt(sum(a.map(function (v) { return (v - m) * (v - m); })) / (a.length - 1)); }

  function quantile(values, p) {
    var a = values.slice().sort(function (x, y) { return x - y; });
    var h = (a.length - 1) * p, i = Math.floor(h);
    return a[i] + (h - i) * ((a[i + 1] === undefined ? a[i] : a[i + 1]) - a[i]);
  }

  // Exponentially scaled modified Bessel function, exp(-x) I_k(x).
  function besselScaled(k, x) {
    var n = 256, s = 0;
    for (var i = 0; i <= n; i++) {
      var th = Math.PI * i / n;
      s += (i === 0 || i === n ? 0.5 : 1) * Math.exp(x * (Math.cos(th) - 1)) * Math.cos(k * th);
    }
    return s / n;
  }

  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, t = x + 5.5, s = 1.000000000190015;
    t -= (x + 0.5) * Math.log(t);
    for (var j = 0; j < 6; j++) s += c[j] / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }

  function incBeta(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    if (x > (a + 1) / (a + b + 2)) return 1 - incBeta(b, a, 1 - x);
    var tiny = 1e-300, c = 1, d = 1 - (a + b) * x / (a + 1);
    d = 1 / (Math.abs(d) < tiny ? tiny : d);
    var h = d;
    for (var m = 1; m < 300; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
      d = 1 + aa * d; d = 1 / (Math.abs(d) < tiny ? tiny : d);
      c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
      h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
      d = 1 + aa * d; d = 1 / (Math.abs(d) < tiny ? tiny : d);
      c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
      h *= d * c;
      if (Math.abs(d * c - 1) < 1e-12) break;
    }
    return Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x)) * h / a;
  }

  function bisect(f, lo, hi) {
    for (var i = 0; i < 100; i++) { var m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }

  function tTwoSidedP(t, df) { return incBeta(df / 2, 0.5, df / (df + t * t)); }
  function tQuantile975(df) { return bisect(function (t) { return 0.05 - tTwoSidedP(t, df); }, 0, 1000); }

  function poissonCdf(k, mu) {
    if (k < 0) return 0;
    if (mu <= 0) return 1;
    var s = 0;
    for (var i = 0; i <= k; i++) s += Math.exp(i * Math.log(mu) - mu - lgamma(i + 1));
    return Math.min(1, s);
  }

  // Garwood exact interval for a Poisson count.
  function poissonCI(n) {
    var hi = n + 10 * Math.sqrt(n + 1) + 10;
    return [
      n === 0 ? 0 : bisect(function (m) { return 0.975 - poissonCdf(n - 1, m); }, 0, hi),
      bisect(function (m) { return 0.025 - poissonCdf(n, m); }, 0, hi)
    ];
  }

  function solveInverse(A) {
    var n = A.length;
    var M = A.map(function (r, i) { return r.concat(r.map(function (_, j) { return i === j ? 1 : 0; })); });
    for (var i = 0; i < n; i++) {
      var p = i;
      for (var r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
      if (Math.abs(M[p][i]) < 1e-12) return null;
      var tmp = M[i]; M[i] = M[p]; M[p] = tmp;
      var piv = M[i][i];
      M[i] = M[i].map(function (v) { return v / piv; });
      for (r = 0; r < n; r++) {
        if (r === i) continue;
        var f = M[r][i];
        M[r] = M[r].map(function (v, j) { return v - f * M[i][j]; });
      }
    }
    return M.map(function (r) { return r.slice(n); });
  }

  // Quasi-Poisson regression with a log(exposure) offset; dispersion is never taken below 1.
  function countModel(y, x, exposure) {
    var n = y.length, df = n - 2;
    if (df < 1 || !sum(y)) return null;
    var b = [Math.log(sum(y) / sum(exposure)), 0], inv = null, mu = [];
    for (var it = 0; it < 60; it++) {
      mu = y.map(function (_, i) { return exposure[i] * Math.exp(b[0] + b[1] * x[i]); });
      var a00 = sum(mu), a01 = sum(mu.map(function (m, i) { return m * x[i]; })), a11 = sum(mu.map(function (m, i) { return m * x[i] * x[i]; }));
      inv = solveInverse([[a00, a01], [a01, a11]]);
      if (!inv) return null;
      var g0 = sum(y.map(function (v, i) { return v - mu[i]; })), g1 = sum(y.map(function (v, i) { return (v - mu[i]) * x[i]; }));
      var s0 = inv[0][0] * g0 + inv[0][1] * g1, s1 = inv[1][0] * g0 + inv[1][1] * g1;
      b = [b[0] + s0, b[1] + s1];
      if (Math.abs(s0) + Math.abs(s1) < 1e-10) break;
    }
    if (!isFinite(b[1]) || Math.abs(b[1]) > 12) return null;
    var phi = sum(y.map(function (v, i) { return (v - mu[i]) * (v - mu[i]) / mu[i]; })) / df;
    var se = Math.sqrt(inv[1][1] * Math.max(1, phi)), q = tQuantile975(df);
    return {
      ratio: Math.exp(b[1]), low: Math.exp(b[1] - q * se), high: Math.exp(b[1] + q * se),
      p: tTwoSidedP(b[1] / se, df), dispersion: phi, se: se, df: df
    };
  }

  // ===== Activity curves and overlap =====
  var ratioTable = null;
  function kappaFromMoment(k, r) {
    if (!ratioTable) {
      ratioTable = { kappa: [], 1: [], 2: [], 3: [] };
      for (var i = 0; i <= 1200; i++) {
        var kap = i === 0 ? 0 : 0.01 * Math.pow(50000, i / 1200);
        var b0 = besselScaled(0, kap);
        ratioTable.kappa.push(kap);
        for (var m = 1; m <= 3; m++) ratioTable[m].push(besselScaled(m, kap) / b0);
      }
    }
    var a = ratioTable[k], lo = 0, hi = a.length - 1;
    if (r >= a[hi]) return ratioTable.kappa[hi];
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (a[mid] > r) hi = mid; else lo = mid; }
    var w = (r - a[lo]) / (a[hi] - a[lo]);
    return ratioTable.kappa[lo] + w * (ratioTable.kappa[hi] - ratioTable.kappa[lo]);
  }

  // Taylor (2008) plug-in bandwidth, as used by the R package 'overlap'.
  function bandwidth(fracs) {
    var n = fracs.length, best = 0;
    for (var k = 1; k <= 3; k++) {
      var c = 0, s = 0;
      for (var i = 0; i < n; i++) { var a = 2 * Math.PI * k * fracs[i]; c += Math.cos(a); s += Math.sin(a); }
      best = Math.max(best, kappaFromMoment(k, Math.min(1, Math.sqrt(c * c + s * s) / n)));
    }
    var b0 = besselScaled(0, best);
    var bw = Math.pow(3 * n * best * best * besselScaled(2, 2 * best) / (4 * Math.sqrt(Math.PI) * b0 * b0), 0.4);
    return Math.max(bw, 0.05);
  }

  // Density per radian at each evaluation point.
  function density(fracs, at, kappa) {
    var norm = fracs.length * 2 * Math.PI * besselScaled(0, kappa);
    return at.map(function (x) {
      var s = 0;
      for (var i = 0; i < fracs.length; i++) s += Math.exp(kappa * (Math.cos(2 * Math.PI * (x - fracs[i])) - 1));
      return s / norm;
    });
  }

  var GRID = [];
  for (var gi = 0; gi < 144; gi++) GRID.push(gi / 144);

  // Dhat1 for small samples and Dhat4 from 75 upwards (Meredith & Ridout).
  function overlapEstimate(a, b) {
    if (Math.min(a.length, b.length) < 75) {
      var ka = bandwidth(a) / 0.8, kb = bandwidth(b) / 0.8;
      var fa = density(a, GRID, ka), fb = density(b, GRID, kb);
      return Math.min(1, sum(fa.map(function (v, i) { return Math.min(v, fb[i]); })) * 2 * Math.PI / GRID.length);
    }
    var k1 = bandwidth(a), k2 = bandwidth(b);
    var aa = density(a, a, k1), ba = density(b, a, k2), ab = density(a, b, k1), bb = density(b, b, k2);
    return (mean(aa.map(function (v, i) { return Math.min(1, ba[i] / v); })) +
            mean(bb.map(function (v, i) { return Math.min(1, ab[i] / v); }))) / 2;
  }

  function resample(a, rand) { return a.map(function () { return a[Math.floor(rand() * a.length)]; }); }

  // Smoothed bootstrap: each draw is jittered by the fitted kernel, then results are centred on the estimate.
  function overlapWithCI(a, b, rand, reps) {
    var est = overlapEstimate(a, b);
    var cap = function (x) { return x.length > 150 ? 150 : x.length; };
    var sa = 1 / Math.sqrt(bandwidth(a)) / (2 * Math.PI), sb = 1 / Math.sqrt(bandwidth(b)) / (2 * Math.PI);
    var normal = function () { return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()); };
    var draw = function (x, s) {
      var out = [];
      for (var i = 0; i < cap(x); i++) { var v = x[Math.floor(rand() * x.length)] + s * normal(); out.push(v - Math.floor(v)); }
      return out;
    };
    var boots = [];
    for (var r = 0; r < reps; r++) boots.push(gridOverlap(draw(a, sa), draw(b, sb)));
    var shift = est - mean(boots);
    return {
      value: est,
      low: Math.max(0, quantile(boots, 0.025) + shift),
      high: Math.min(1, quantile(boots, 0.975) + shift)
    };
  }

  function gridOverlap(a, b) {
    var f = [a, b].map(function (x) {
      var kappa = bandwidth(x) / 0.8, bins = {}, kern = [];
      x.forEach(function (v) { var i = Math.floor(v * 288) % 288; bins[i] = (bins[i] || 0) + 1; });
      var norm = x.length * 2 * Math.PI * besselScaled(0, kappa);
      for (var d = 0; d < 576; d++) kern.push(Math.exp(kappa * (Math.cos(2 * Math.PI * d / 576) - 1)) / norm);
      var idx = Object.keys(bins), out = [];
      for (var g = 0; g < 72; g++) {
        var s = 0;
        for (var j = 0; j < idx.length; j++) s += bins[idx[j]] * kern[Math.abs(g * 8 - (2 * idx[j] + 1))];
        out.push(s);
      }
      return out;
    });
    var t = 0;
    for (var i = 0; i < 72; i++) t += Math.min(f[0][i], f[1][i]);
    return Math.min(1, t * 2 * Math.PI / 72);
  }

  function dielClass(fracs) {
    var night = 0, day = 0;
    fracs.forEach(function (t) {
      var h = t * 24;
      if (h >= 19 || h < 5.5) night++;
      else if (h >= 7 && h < 17.5) day++;
    });
    var n = fracs.length, pn = night / n, pd = day / n, pt = 1 - pn - pd;
    if (pn >= 0.6) return { label: 'Mostly night', key: 'night', pct: Math.round(pn * 100) };
    if (pd >= 0.6) return { label: 'Mostly day', key: 'day', pct: Math.round(pd * 100) };
    if (pt >= 0.35) return { label: 'Dawn and dusk', key: 'twilight', pct: Math.round(pt * 100) };
    return { label: 'Day and night', key: 'mixed', pct: null };
  }

  // ===== Richness and diversity =====
  function richness(units, T) {
    var freq = {}, U = 0;
    units.forEach(function (u) { Object.keys(u).forEach(function (sp) { freq[sp] = (freq[sp] || 0) + 1; U++; }); });
    var S = Object.keys(freq).length, Q1 = 0, Q2 = 0;
    Object.keys(freq).forEach(function (sp) { if (freq[sp] === 1) Q1++; else if (freq[sp] === 2) Q2++; });
    if (!S || !T) return null;
    var A = (T - 1) / T, est, v;
    if (Q2 > 0) {
      var r = Q1 / Q2;
      est = S + A * Q1 * Q1 / (2 * Q2);
      v = Q2 * (A / 2 * r * r + A * A * r * r * r + A * A / 4 * r * r * r * r);
    } else {
      est = S + A * Q1 * (Q1 - 1) / 2;
      v = A * Q1 * (Q1 - 1) / 2 + A * A * Q1 * Math.pow(2 * Q1 - 1, 2) / 4 - A * A * Math.pow(Q1, 4) / (4 * est);
    }
    var low = S, high = est;
    if (est > S) {
      var d = est - S, K = Math.exp(1.96 * Math.sqrt(Math.log(1 + Math.max(0, v) / (d * d))));
      low = S + d / K; high = S + d * K;
    }
    var f0 = Q2 > 0 ? (T - 1) * Q1 / ((T - 1) * Q1 + 2 * Q2) : (Q1 > 0 ? (T - 1) * (Q1 - 1) / ((T - 1) * (Q1 - 1) + 2) : 0);
    return {
      observed: S, chao2: est, low: low, high: high, Q1: Q1, Q2: Q2, units: T, incidences: U,
      coverage: Math.max(0, Math.min(1, 1 - Q1 / U * f0))
    };
  }

  function hill(counts) {
    var n = sum(counts);
    if (!n) return null;
    var p = counts.filter(Boolean).map(function (c) { return c / n; });
    return {
      n: n, q0: p.length,
      q1: Math.exp(-sum(p.map(function (v) { return v * Math.log(v); }))),
      q2: 1 / sum(p.map(function (v) { return v * v; }))
    };
  }

  function hillWithCI(counts, rand) {
    var h = hill(counts);
    if (!h) return null;
    if (h.n < MIN_CURVE) return h;
    var pool = [];
    counts.forEach(function (c, i) { for (var j = 0; j < c; j++) pool.push(i); });
    var q1 = [], q2 = [];
    for (var r = 0; r < 200; r++) {
      var c = counts.map(function () { return 0; });
      resample(pool, rand).forEach(function (i) { c[i]++; });
      var b = hill(c); q1.push(b.q1); q2.push(b.q2);
    }
    h.q1ci = [Math.max(1, h.q1 - 1.96 * sd(q1)), h.q1 + 1.96 * sd(q1)];
    h.q2ci = [Math.max(1, h.q2 - 1.96 * sd(q2)), h.q2 + 1.96 * sd(q2)];
    return h;
  }

  // ===== Camera effort =====
  function parseFaults(s) {
    return String(s || '').split(';').map(function (p) {
      var m = p.match(/(\d{4}-\d{2}-\d{2})\s*(?:to|\.\.|\/)\s*(\d{4}-\d{2}-\d{2})/);
      return m ? [m[1], m[2]] : null;
    }).filter(Boolean);
  }

  // Set-up and retrieval days are each partial, so the end date is not counted as a full day.
  function activeDays(dep, opts) {
    if (!dep.start) return [];
    var a = dayNumber(dep.start), b = dep.end ? dayNumber(dep.end) : dayNumber(opts.today);
    if (b === a) b = a + 1;
    var faults = parseFaults(dep.faults), out = [];
    for (var d = a; d < b; d++) {
      var s = dayString(d);
      if (opts.from && s < opts.from) continue;
      if (opts.to && s > opts.to) continue;
      if (faults.some(function (f) { return s >= f[0] && s <= f[1]; })) continue;
      out.push(s);
    }
    return out;
  }

  function stationEffort(deployments, opts) {
    var by = {};
    deployments.forEach(function (d) {
      var k = d.station;
      var s = by[k] = by[k] || { station: k, days: 0, dates: [], treatments: {}, months: {} };
      activeDays(d, opts).forEach(function (day) {
        s.days++; s.dates.push(day);
        s.months[day.slice(0, 7)] = (s.months[day.slice(0, 7)] || 0) + 1;
      });
      if (d.treatment) s.treatments[d.treatment.toLowerCase()] = true;
    });
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (s) { return s.days > 0; });
  }

  function rateWithCI(perStation, effort, rand) {
    var n = sum(perStation), days = sum(effort), ci, method;
    if (perStation.length >= 5 && n > 0) {
      var idx = perStation.map(function (_, i) { return i; }), boots = [];
      for (var r = 0; r < 1000; r++) {
        var s = resample(idx, rand);
        boots.push(sum(s.map(function (i) { return perStation[i]; })) / sum(s.map(function (i) { return effort[i]; })));
      }
      ci = [quantile(boots, 0.025), quantile(boots, 0.975)]; method = 'station bootstrap';
    } else {
      ci = poissonCI(n).map(function (v) { return v / days; }); method = 'exact Poisson';
    }
    return { events: n, rate: n / days * 100, low: ci[0] * 100, high: ci[1] * 100, method: method,
      stationsUsed: perStation.filter(Boolean).length, stations: perStation.length };
  }

  // Rates use card imports only, because hand-entered records leave out the pictures nobody typed in.
  function falseTriggers(input) {
    var out = { total: 0, empty: 0, human: 0, files: 0, onCards: 0, stations: [], hours: { empty: new Array(24).fill(0), human: new Array(24).fill(0) } }, by = {};
    input.forEach(function (o) {
      var bad = isFalse(o);
      if (bad) {
        out.total++;
        out[o.cls]++;
        if (o.time) out.hours[o.cls][parseInt(o.time, 10)]++;
      }
      if (!o.fileKey) return;
      var k = o.station || 'No location', s = by[k] = by[k] || { station: k, files: 0, empty: 0, human: 0 };
      out.files++;
      s.files++;
      if (bad) { out.onCards++; s[o.cls]++; }
    });
    out.stations = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) {
      return (b.empty + b.human) / b.files - (a.empty + a.human) / a.files || b.files - a.files;
    });
    return out;
  }

  // ===== Full analysis =====
  function analyse(input, deployments, opts) {
    opts = Object.assign({ threshold: 30, from: '', to: '', today: new Date().toISOString().slice(0, 10) }, opts || {});
    deployments = deployments || [];
    var rand = rng(20261226);
    var files = input.length;
    var all = collapseEvents(input);
    var animals = all.filter(function (o) { return o.cls === 'animal' && o.species; });
    var events = independentEvents(animals, opts.threshold);
    var warnings = [];
    var bySpecies = {};
    events.forEach(function (o) { (bySpecies[o.species] = bySpecies[o.species] || []).push(o); });
    var species = Object.keys(bySpecies).sort(function (a, b) { return bySpecies[b].length - bySpecies[a].length || (a < b ? -1 : 1); });
    var rawCounts = {};
    animals.forEach(function (o) { rawCounts[o.species] = (rawCounts[o.species] || 0) + 1; });

    var out = {
      threshold: opts.threshold, files: files, observations: animals.length, events: events.length, species: species.length,
      classes: { empty: 0, human: 0, unidentified: 0 },
      independence: species.map(function (sp) { return { species: sp, all: rawCounts[sp], events: bySpecies[sp].length }; }),
      falseTriggers: falseTriggers(input),
      warnings: warnings
    };
    input.forEach(function (o) { if (out.classes[o.cls] !== undefined) out.classes[o.cls]++; });

    // Effort
    var stations = stationEffort(deployments, opts);
    var cameraDays = sum(stations.map(function (s) { return s.days; }));
    var linked = events.filter(function (o) { return o.deployment; });
    out.effort = { cameraDays: cameraDays, stations: stations, linkedEvents: linked.length };
    if (!cameraDays) warnings.push(deployments.length ? 'No recorded camera was running in this period, so detection rates cannot be calculated.' : 'No camera deployments are recorded, so detection rates cannot be calculated. Add them under Cameras.');
    else if (linked.length < events.length) warnings.push((events.length - linked.length) + ' of ' + events.length + ' events do not match a camera deployment and are left out of detection rates.');
    var lastSeen = {};
    input.forEach(function (o) { if (o.deployment && o.date > (lastSeen[o.deployment.station] || '')) lastSeen[o.deployment.station] = o.date; });
    var quiet = stations.filter(function (s) {
      var end = s.dates.reduce(function (m, d) { return d > m ? d : m; }, '');
      return !lastSeen[s.station] || dayNumber(end) - dayNumber(lastSeen[s.station]) > 7;
    });
    if (quiet.length) warnings.push('Cards may be missing: ' + quiet.map(function (s) { return s.station + (lastSeen[s.station] ? ' (last record ' + lastSeen[s.station] + ')' : ' (no records)'); }).join(', ') + '. These cameras count as running, so detection rates are too low if a card has not been imported.');
    var untimed = animals.filter(function (o) { return !o.time; }).length;
    if (untimed) warnings.push(untimed + ' observation(s) have no valid time and are left out of activity analysis.');
    var guessed = animals.filter(function (o) { return o.timeSource === 'file date'; }).length;
    if (guessed) warnings.push(guessed + ' observation(s) take their time from the file date, not the camera. Check them before using activity results.');

    // Activity
    var fr = {};
    species.forEach(function (sp) { fr[sp] = bySpecies[sp].map(timeFrac).filter(function (t) { return t !== null; }); });
    out.activity = species.filter(function (sp) { return fr[sp].length >= MIN_CURVE; }).slice(0, 6).map(function (sp) {
      var at = [];
      for (var i = 0; i <= 48; i++) at.push(i / 48);
      return {
        species: sp, n: fr[sp].length, reliable: fr[sp].length >= MIN_RELIABLE, diel: dielClass(fr[sp]),
        curve: density(fr[sp], at, bandwidth(fr[sp])).map(function (v) { return v * 2 * Math.PI / 24; })
      };
    });
    out.activityMax = species.reduce(function (m, sp) { return Math.max(m, fr[sp].length); }, 0);

    out.overlap = [];
    for (var i = 0; i < out.activity.length; i++) {
      for (var j = i + 1; j < out.activity.length; j++) {
        var A = out.activity[i], B = out.activity[j];
        var ov = overlapWithCI(fr[A.species], fr[B.species], rand, 200);
        out.overlap.push({ a: A.species, b: B.species, value: ov.value, low: ov.low, high: ov.high, reliable: A.reliable && B.reliable });
      }
    }

    // Richness: one sampling unit is one station-day
    var units = {}, dates = {};
    animals.forEach(function (o) {
      if (!o.date) return;
      var k = o.date + '|' + o.station;
      (units[k] = units[k] || {})[o.species] = true;
      (dates[o.date] = dates[o.date] || {})[o.species] = true;
    });
    var unitList = Object.keys(units).map(function (k) { return units[k]; });
    var useEffort = cameraDays >= unitList.length && linked.length === events.length;
    out.richness = richness(unitList, useEffort ? cameraDays : unitList.length);
    if (out.richness) out.richness.basis = useEffort ? 'camera-days' : 'station-days with detections';
    var seen = {};
    out.accumulation = Object.keys(dates).sort().map(function (d) {
      Object.keys(dates[d]).forEach(function (sp) { seen[sp] = true; });
      return { date: d, species: Object.keys(seen).length };
    });

    // Diversity
    var diversity = function (list) {
      return hillWithCI(species.map(function (sp) { return list.filter(function (o) { return o.species === sp; }).length; }), rand);
    };
    var sites = {};
    events.forEach(function (o) { (sites[o.station || 'No location'] = sites[o.station || 'No location'] || []).push(o); });
    out.diversity = Object.keys(sites).sort().map(function (s) { return Object.assign({ site: s }, diversity(sites[s])); });
    if (out.diversity.length > 1) out.diversity.unshift(Object.assign({ site: 'All sites' }, diversity(events)));

    // Rates
    out.rates = [];
    out.trend = null;
    out.perch = null;
    if (cameraDays) {
      var days = stations.map(function (s) { return s.days; });
      var perStation = function (sp) {
        return stations.map(function (s) {
          return linked.filter(function (o) { return o.station === s.station && (!sp || o.species === sp); }).length;
        });
      };
      out.rates = species.map(function (sp) { return Object.assign({ species: sp }, rateWithCI(perStation(sp), days, rand)); }).filter(function (r) { return r.events; });
      if (out.rates.length) out.rates.unshift(Object.assign({ species: 'All species' }, rateWithCI(perStation(null), days, rand)));

      var months = {};
      stations.forEach(function (s) { Object.keys(s.months).forEach(function (m) { months[m] = (months[m] || 0) + s.months[m]; }); });
      var ms = Object.keys(months).sort();
      if (ms.length >= 2) {
        var points = ms.map(function (m) {
          var n = linked.filter(function (o) { return o.date.slice(0, 7) === m; }).length;
          var ci = poissonCI(n);
          return { month: m, events: n, days: months[m], rate: n / months[m] * 100, low: ci[0] / months[m] * 100, high: ci[1] / months[m] * 100 };
        });
        var first = ms[0].split('-');
        var monthIndex = ms.map(function (m) { var p = m.split('-'); return (p[0] - first[0]) * 12 + (p[1] - first[1]); });
        out.trend = { points: points, model: ms.length >= 6 ? countModel(points.map(function (p) { return p.events; }), monthIndex, points.map(function (p) { return p.days; })) : null };
      }

      var group = function (t) { return stations.map(function (s, i) { return s.treatments[t] && Object.keys(s.treatments).length === 1 ? i : -1; }).filter(function (i) { return i >= 0; }); };
      var P = group('perch'), C = group('control');
      if (P.length || C.length) {
        out.perch = { perchStations: P.length, controlStations: C.length, rows: [] };
        if (P.length && C.length) {
          var testable = P.length >= 3 && C.length >= 3;
          [null].concat(species).forEach(function (sp) {
            var y = perStation(sp), idx = P.concat(C);
            var yp = sum(P.map(function (i) { return y[i]; })), yc = sum(C.map(function (i) { return y[i]; }));
            if (sp && !yp && !yc) return;
            out.perch.rows.push({
              species: sp || 'All species', perchEvents: yp, controlEvents: yc,
              perchRate: yp / sum(P.map(function (i) { return days[i]; })) * 100,
              controlRate: yc / sum(C.map(function (i) { return days[i]; })) * 100,
              model: testable && yp && yc ? countModel(idx.map(function (i) { return y[i]; }), idx.map(function (i) { return P.indexOf(i) >= 0 ? 1 : 0; }), idx.map(function (i) { return days[i]; })) : null
            });
          });
          if (!testable) warnings.push('The perch comparison is descriptive only: at least 3 perch and 3 control stations are needed for an interval.');
        }
      }
    }

    // Behaviour and numeric custom fields such as perch height
    var beh = {}, behSpecies = {};
    animals.forEach(function (o) {
      if (!o.behavior) return;
      beh[o.behavior] = (beh[o.behavior] || 0) + 1;
      (behSpecies[o.species] = behSpecies[o.species] || {})[o.behavior] = (behSpecies[o.species][o.behavior] || 0) + 1;
    });
    out.behavior = { names: Object.keys(beh).sort(function (a, b) { return beh[b] - beh[a]; }).slice(0, 8), bySpecies: behSpecies, missing: animals.filter(function (o) { return !o.behavior; }).length };

    out.numericFields = [];
    var fields = {};
    animals.forEach(function (o) { Object.keys(o.custom || {}).forEach(function (f) { fields[f] = true; }); });
    Object.keys(fields).forEach(function (f) {
      var filled = animals.filter(function (o) { return o.custom[f]; });
      var numeric = filled.filter(function (o) { return /^-?\d+(\.\d+)?\s*(m|cm|ft|feet|metres|meters)?$/i.test(o.custom[f]); });
      if (!numeric.length || numeric.length < filled.length * 0.8) return;
      var units = {}, g = {};
      numeric.forEach(function (o) {
        units[(o.custom[f].match(/[a-z]+$/i) || [''])[0].toLowerCase()] = true;
        (g[o.species] = g[o.species] || []).push(parseFloat(o.custom[f]));
      });
      out.numericFields.push({
        field: f, mixedUnits: Object.keys(units).length > 1, unit: Object.keys(units)[0],
        rows: Object.keys(g).sort().map(function (sp) { return { species: sp, n: g[sp].length, median: quantile(g[sp], 0.5), min: Math.min.apply(null, g[sp]), max: Math.max.apply(null, g[sp]) }; })
      });
    });
    return out;
  }

  // Station-by-occasion matrix for occupancy software: 1 seen, 0 not seen, NA camera not running.
  function detectionHistory(input, deployments, opts) {
    var len = opts.occasionDays || 7;
    var stations = stationEffort(deployments, opts);
    if (!stations.length) return null;
    var animals = collapseEvents(input).filter(function (o) { return o.cls === 'animal' && o.species && o.deployment && o.date; });
    var start = Math.min.apply(null, stations.map(function (s) { return dayNumber(s.dates.slice().sort()[0]); }));
    var last = Math.max.apply(null, stations.map(function (s) { return dayNumber(s.dates.slice().sort().pop()); }));
    var occ = Math.floor((last - start) / len) + 1;
    var species = Object.keys(animals.reduce(function (m, o) { m[o.species] = 1; return m; }, {})).sort();
    var head = [], i;
    for (i = 1; i <= occ; i++) head.push('o' + i);
    var rows = [['species', 'station'].concat(head)];
    var effortRows = [['station'].concat(head)];
    var at = function (d) { return Math.min(occ - 1, Math.max(0, Math.floor((dayNumber(d) - start) / len))); };
    var eff = {};
    stations.forEach(function (s) {
      var e = head.map(function () { return 0; });
      s.dates.forEach(function (d) { e[at(d)]++; });
      eff[s.station] = e; effortRows.push([s.station].concat(e));
    });
    species.forEach(function (sp) {
      stations.forEach(function (s) {
        var h = eff[s.station].map(function (d) { return d ? 0 : 'NA'; });
        animals.forEach(function (o) { if (o.species === sp && o.station === s.station) h[at(o.date)] = 1; });
        rows.push([sp, s.station].concat(h));
      });
    });
    return { history: rows, effort: effortRows };
  }

  return {
    normalizeDate: normalizeDate, normalizeTime: normalizeTime, normalizeRow: normalizeRow, speciesKey: speciesKey,
    canonicalizeSpecies: canonicalizeSpecies, linkDeployments: linkDeployments, collapseEvents: collapseEvents,
    independentEvents: independentEvents, bandwidth: bandwidth, density: density, overlapEstimate: overlapEstimate,
    overlapWithCI: overlapWithCI, richness: richness, hill: hill, countModel: countModel, poissonCI: poissonCI,
    activeDays: activeDays, parseFaults: parseFaults, analyse: analyse, detectionHistory: detectionHistory,
    falseType: falseType, isFalse: isFalse, falseRemark: falseRemark, plainNotes: plainNotes,
    wallMs: wallMs, dayNumber: dayNumber, dayString: dayString, rng: rng, MIN_CURVE: MIN_CURVE, MIN_RELIABLE: MIN_RELIABLE
  };
})();
