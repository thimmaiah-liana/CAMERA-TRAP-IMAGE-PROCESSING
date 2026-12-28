// Shared by the web app and the Apps Script backend: builds report HTML from an analysis.
var SnapReport = (function () {
  'use strict';

  var PALETTES = {
    light: { series: ['#1B7A5A', '#2F6FBF', '#B8561B', '#A8336E', '#6B4FC4', '#8A6D00'], ink: '#4b5563', grid: 'rgba(0,0,0,0.07)', main: '#1B7A5A', band: 'rgba(27,122,90,0.15)', night: 'rgba(0,0,0,0.07)' },
    dark: { series: ['#00B884', '#4A93E5', '#E8993C', '#E05891', '#9888EC', '#C9A227'], ink: '#A8C4B0', grid: 'rgba(255,255,255,0.08)', main: '#1DB87A', band: 'rgba(29,184,122,0.18)', night: 'rgba(120,150,255,0.10)' }
  };

  function esc(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }
  function json(v) { return JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029'); }
  function f1(v) { return v === null || v === undefined || !isFinite(v) ? '–' : v.toFixed(1); }
  function f2(v) { return v === null || v === undefined || !isFinite(v) ? '–' : v.toFixed(2); }
  function range(lo, hi, f) { return f(lo) + ' to ' + f(hi); }

  function driveId(link) {
    var m = String(link || '').match(/\/d\/([a-zA-Z0-9_-]+)/) || String(link || '').match(/[?&]id=([a-zA-Z0-9_-]+)/);
    return m ? m[1] : '';
  }

  function table(head, rows, numericFrom) {
    return '<div class="an-scroll"><table class="an-table"><thead><tr>' + head.map(function (h, i) {
      return '<th' + (i >= numericFrom ? ' class="num"' : '') + '>' + h + '</th>';
    }).join('') + '</tr></thead><tbody>' + rows.map(function (r) {
      return '<tr>' + r.map(function (c, i) { return '<td' + (i >= numericFrom ? ' class="num"' : '') + '>' + c + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
  }

  function card(title, sub, body) {
    return '<section class="an-card"><h3>' + title + '</h3>' + (sub ? '<p class="an-sub">' + sub + '</p>' : '') + body + '</section>';
  }

  function chartBox(id, h) { return '<div class="an-chart" style="height:' + h + 'px"><canvas id="' + id + '"></canvas></div>'; }

  function axes(pal, xTitle, yTitle) {
    var ax = function (title, grid) {
      return { title: { display: !!title, text: title, color: pal.ink }, ticks: { color: pal.ink, maxRotation: 0, autoSkip: true, maxTicksLimit: 13 }, grid: grid ? { color: pal.grid } : { display: false }, border: { display: false } };
    };
    var y = ax(yTitle, true);
    y.beginAtZero = true;
    return { x: ax(xTitle, false), y: y };
  }

  // Returns { html, charts } where every chart config is plain JSON so it can be embedded in a file.
  function sections(an, mode, prefix) {
    var pal = PALETTES[mode], charts = [], html = '';
    var p = prefix || 'an-';

    if (an.warnings.length) {
      html += '<div class="an-warn"><strong>Read this first</strong><ul>' + an.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div>';
    }

    var removed = an.observations - an.events;
    html += card('Independent events', an.threshold
      ? 'Detections of one species at one location less than ' + (an.threshold >= 1440 ? '24 hours' : an.threshold + ' minutes') + ' apart count once. Every analysis below uses these events.'
      : 'The filter is off, so repeat triggers count as separate events in every analysis below.',
      '<p class="an-line"><b>' + an.observations + '</b> observations, <b>' + an.events + '</b> independent events' + (removed ? ' (' + removed + ' repeats removed)' : '') + '</p>' +
      table(['Species', 'Observations', 'Events'], an.independence.slice(0, 20).map(function (r) { return [esc(r.species), r.all, r.events]; }), 1));

    if (an.rates.length) {
      html += card('Detection rate', 'Independent events per 100 camera-days, from ' + an.effort.cameraDays + ' camera-days at ' + an.effort.stations.length + ' station(s). This shows how often a species is recorded, not how many animals there are, so do not compare it between species.',
        table(['Species', 'Events', 'Rate', '95% interval', 'Stations used'], an.rates.slice(0, 21).map(function (r) {
          return [esc(r.species), r.events, f1(r.rate), range(r.low, r.high, f1), r.stationsUsed + ' of ' + r.stations];
        }), 1) + '<p class="an-sub">Interval method: ' + an.rates[0].method + '.</p>');
    }

    if (an.trend) {
      var pts = an.trend.points;
      charts.push({ id: p + 'trend', config: { type: 'line', data: { labels: pts.map(function (x) { return x.month; }), datasets: [
        { label: '95% interval, upper', data: pts.map(function (x) { return +x.high.toFixed(2); }), borderWidth: 0, pointRadius: 0, backgroundColor: pal.band, fill: '+1' },
        { label: '95% interval, lower', data: pts.map(function (x) { return +x.low.toFixed(2); }), borderWidth: 0, pointRadius: 0, fill: false },
        { label: 'Events per 100 camera-days', data: pts.map(function (x) { return +x.rate.toFixed(2); }), borderColor: pal.main, backgroundColor: pal.main, borderWidth: 2, pointRadius: 4, fill: false }
      ] }, options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false } }, scales: axes(pal, '', 'Events per 100 camera-days') } } });
      var tm = an.trend.model;
      html += card('Detection rate by month', 'All species together, corrected for the number of camera-days each month. The band is the 95% interval.',
        chartBox(p + 'trend', 230) + '<p class="an-line">' + (tm
          ? 'Average change per month: ' + (tm.ratio >= 1 ? '+' : '') + f1((tm.ratio - 1) * 100) + '% (95% interval ' + range((tm.low - 1) * 100, (tm.high - 1) * 100, f1) + '%, p = ' + f2(tm.p) + ').'
          : 'A trend test needs at least 6 months of camera effort.') + '</p>');
    }

    if (an.perch) {
      html += card('Perch and control stations', an.perch.perchStations + ' perch and ' + an.perch.controlStations + ' control station(s). A ratio above 1 means more events at perches.',
        an.perch.rows.length ? table(['Species', 'Perch rate', 'Control rate', 'Ratio', '95% interval', 'p'], an.perch.rows.slice(0, 16).map(function (r) {
          var m = r.model;
          return [esc(r.species), f1(r.perchRate) + ' (' + r.perchEvents + ')', f1(r.controlRate) + ' (' + r.controlEvents + ')',
            m ? f2(m.ratio) : (r.controlRate ? f2(r.perchRate / r.controlRate) : '–'), m ? range(m.low, m.high, f2) : 'not testable', m ? (m.p < 0.01 ? '&lt;0.01' : f2(m.p)) : '–'];
        }), 1) + '<p class="an-sub">Rates are per 100 camera-days, with events in brackets. Many species are tested at once, so treat a single low p-value with caution.</p>'
          : '<p class="an-line">Both perch and control stations are needed for a comparison.</p>');
    }

    if (an.activity.length) {
      var labels = [];
      for (var i = 0; i <= 48; i++) labels.push((i >> 1 < 10 ? '0' : '') + (i >> 1) + (i % 2 ? ':30' : ':00'));
      charts.push({ id: p + 'activity', night: pal.night, config: { type: 'line', data: { labels: labels, datasets: an.activity.map(function (a, k) {
        return { label: a.species + ' (n=' + a.n + ')', data: a.curve.map(function (v) { return +v.toFixed(5); }), borderColor: pal.series[k], backgroundColor: pal.series[k], borderWidth: 2, borderDash: a.reliable ? [] : [5, 4], pointRadius: 0, pointHoverRadius: 4, fill: false };
      }) }, options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: true, position: 'top', labels: { color: pal.ink, usePointStyle: true, pointStyle: 'line' } } }, scales: axes(pal, 'Time of day', 'Share of activity per hour') } } });
      html += card('Daily activity', 'Smoothed from independent events. Shading marks approximate night (19:00 to 05:30). Dashed lines have fewer than 30 events and may change a lot with more data.',
        '<p class="an-tags">' + an.activity.map(function (a) { return '<span class="an-tag">' + esc(a.species) + ': ' + a.diel.label + (a.diel.pct ? ' (' + a.diel.pct + '%)' : '') + '</span>'; }).join('') + '</p>' + chartBox(p + 'activity', 280));
    } else {
      html += card('Daily activity', '', '<p class="an-line">Activity curves need at least 10 independent events for a species, and about 30 to be dependable. The most so far is ' + an.activityMax + '.</p>');
    }

    if (an.overlap.length) {
      html += card('Activity overlap', '0 means two species are never active at the same time; 1 means identical timing. The estimate reads low when two species keep nearly identical hours. Overlap does not show that species interact.',
        table(['Species pair', 'Overlap', '95% interval', 'Sample'], an.overlap.map(function (o) {
          return [esc(o.a) + ' and ' + esc(o.b), f2(o.value), range(o.low, o.high, f2), o.reliable ? '30+ each' : 'small, provisional'];
        }), 1));
    }

    var ft = an.falseTriggers;
    if (ft.total) {
      var share = function (n, of) { return of ? Math.round(n / of * 100) + '%' : '–'; };
      var stack = axes(pal, 'Hour of day', 'Files');
      stack.x.stacked = stack.y.stacked = true;
      stack.y.ticks.precision = 0;
      charts.push({ id: p + 'false', config: { type: 'bar', data: { labels: ft.hours.empty.map(function (_, i) { return (i < 10 ? '0' : '') + i; }), datasets: [
        { label: 'Empty', data: ft.hours.empty, backgroundColor: pal.series[1] }, { label: 'Human', data: ft.hours.human, backgroundColor: pal.series[2] }
      ] }, options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: true, position: 'top', labels: { color: pal.ink } } }, scales: stack } } });
      html += card('False triggers', 'Files with no animal: empty pictures, and people. They are left out of every animal figure. Many empty files at one camera often mean moving plants or sun on the sensor.',
        '<p class="an-line"><b>' + ft.total + '</b> false trigger' + (ft.total === 1 ? '' : 's') + ': <b>' + ft.empty + '</b> empty, <b>' + ft.human + '</b> human.' +
        (ft.files ? ' On imported cards, <b>' + share(ft.onCards, ft.files) + '</b> of ' + ft.files + ' files were false triggers.' : '') + '</p>' + chartBox(p + 'false', 230) +
        (ft.stations.length ? table(['Station', 'Files', 'Empty', 'Human', 'False triggers'], ft.stations.slice(0, 20).map(function (s) { return [esc(s.station), s.files, s.empty, s.human, share(s.empty + s.human, s.files)]; }), 1) +
          (ft.stations.length > 20 ? '<p class="an-sub">The 20 stations with the highest share, of ' + ft.stations.length + '.</p>' : '') : ''));
    }

    var r = an.richness;
    if (r) {
      if (an.accumulation.length > 1) {
        charts.push({ id: p + 'accum', config: { type: 'line', data: { labels: an.accumulation.map(function (a) { return a.date; }), datasets: [{ label: 'Species recorded', data: an.accumulation.map(function (a) { return a.species; }), borderColor: pal.main, backgroundColor: pal.band, borderWidth: 2, stepped: 'before', fill: true, pointRadius: an.accumulation.length > 30 ? 0 : 3 }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: axes(pal, '', 'Species recorded') } } });
      }
      html += card('Species list completeness', 'Based on ' + r.units + ' ' + r.basis + '.',
        '<p class="an-line"><b>' + r.observed + '</b> species recorded. Estimated total at least <b>' + f1(r.chao2) + '</b> (95% interval ' + range(r.low, r.high, f1) + '). Sample coverage <b>' + Math.round(r.coverage * 100) + '%</b>.</p>' +
        (an.accumulation.length > 1 ? chartBox(p + 'accum', 220) : ''));
    }

    if (an.diversity.length) {
      html += card('Diversity', 'Effective number of species, from independent events. Shannon counts typical species; Simpson counts the dominant ones. Sites with more events tend to score higher.',
        table(['Site', 'Events', 'Species', 'Shannon', 'Simpson'], an.diversity.map(function (d) {
          return [esc(d.site), d.n, d.q0, f1(d.q1) + (d.q1ci ? ' (' + range(d.q1ci[0], d.q1ci[1], f1) + ')' : ''), f1(d.q2) + (d.q2ci ? ' (' + range(d.q2ci[0], d.q2ci[1], f1) + ')' : '')];
        }), 1));
    }

    var b = an.behavior;
    if (b.names.length) {
      html += card('Behaviour by species', 'Number of observations.' + (b.missing ? ' ' + b.missing + ' have no behaviour recorded.' : ''),
        table(['Species'].concat(b.names.map(esc)), Object.keys(b.bySpecies).sort().map(function (sp) {
          return [esc(sp)].concat(b.names.map(function (n) { return b.bySpecies[sp][n] || '·'; }));
        }), 1));
    }

    an.numericFields.forEach(function (n) {
      html += card(esc(n.field) + ' by species', n.mixedUnits ? 'Units are mixed in this field, so these figures cannot be compared. Use one unit.' : (n.unit ? 'In ' + esc(n.unit) + '.' : ''),
        table(['Species', 'Records', 'Median', 'Range'], n.rows.map(function (x) { return [esc(x.species), x.n, f1(x.median), range(x.min, x.max, f1)]; }), 1));
    });

    html += card('Methods', '', '<p class="an-sub">Events: ' + (an.threshold ? an.threshold + '-minute independence threshold per species and station' : 'no independence filter') +
      '. Activity: von Mises kernel density with the Taylor (2008) bandwidth. Overlap: Ridout and Linkie (2009), Dhat1 below 75 events and Dhat4 above, with a smoothed bootstrap interval. ' +
      'Richness: Chao2 with a log-normal interval, and Chao and Jost sample coverage. Trend and perch comparison: quasi-Poisson models with camera-days as exposure.</p>');
    return { html: html, charts: charts };
  }

  function registerNight(ChartLib) {
    if (ChartLib.registry.plugins.items && ChartLib.registry.plugins.items.snapNight) return;
    ChartLib.register({
      id: 'snapNight',
      beforeDraw: function (chart, args, opts) {
        if (!opts.color || !chart.scales.x) return;
        var x = chart.scales.x, a = chart.chartArea, c = chart.ctx;
        var at = function (h) { return x.getPixelForValue(h * 2); };
        c.save(); c.fillStyle = opts.color;
        c.fillRect(at(0), a.top, at(5.5) - at(0), a.height);
        c.fillRect(at(19), a.top, at(24) - at(19), a.height);
        c.restore();
      }
    });
  }

  function withNight(ch) {
    if (ch.night) ch.config.options.plugins.snapNight = { color: ch.night };
    return ch.config;
  }

  // Copied into the report file as text, so it cannot use anything outside itself.
  function hourControls(chart, days, wholeLabel) {
    var DAY = 86400000, box = document.getElementById('hour-query'), whole = chart.data.datasets[0].data.slice();
    var names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var dates = Object.keys(days).filter(Boolean).sort(), years = [], span = 'all', year, pos = {};
    var num = function (d) { return Date.parse(d + 'T00:00:00Z') / DAY; }, str = function (n) { return new Date(n * DAY).toISOString().slice(0, 10); };
    var monday = function (n) { return n - (new Date(n * DAY).getUTCDay() + 6) % 7; };
    var make = function (tag, parent) { return parent.appendChild(document.createElement(tag)); };
    if (!dates.length) return;
    dates.forEach(function (d) { if (years[0] !== d.slice(0, 4)) years.unshift(d.slice(0, 4)); });

    // A choice that could only show one thing is left out.
    var last = dates[dates.length - 1], kinds = [['all', 'Whole report']];
    if (monday(num(dates[0])) !== monday(num(last))) kinds.push(['week', 'Week']);
    if (dates[0].slice(0, 7) !== last.slice(0, 7)) kinds.push(['month', 'Month']);
    if (years.length > 1) kinds.push(['year', 'Year']);
    if (kinds.length < 2) return;
    var row = make('div', box), slider, label, select, buttons = kinds.map(function (k) {
      var b = make('button', row);
      b.type = 'button';
      b.textContent = k[1];
      b.onclick = function () { span = k[0]; show(); };
      return b;
    });
    select = make('select', row);
    select.setAttribute('aria-label', 'Year');
    years.forEach(function (y) { make('option', select).textContent = y; });
    select.onchange = function () { setYear(select.value); show(); };
    slider = make('input', box);
    slider.type = 'range';
    slider.min = 0;
    slider.oninput = function () { pos[span] = +slider.value; show(); };
    label = make('p', box);

    function setYear(y) {
      var end = dates.filter(function (d) { return d.slice(0, 4) === y; }).pop();
      year = y;
      pos.week = Math.floor((num(end) - monday(num(y + '-01-01'))) / 7);
      if (pos.month === undefined) pos.month = +end.slice(5, 7) - 1;
    }

    function show() {
      var from = '', to = '9', text = wholeLabel, counts = whole, first = monday(num(year + '-01-01'));
      if (span === 'week') { from = str(first + pos.week * 7); to = str(first + pos.week * 7 + 6); text = from + ' to ' + to; }
      if (span === 'month') { from = year + '-' + (pos.month < 9 ? '0' : '') + (pos.month + 1); to = from + '-31'; text = names[pos.month] + ' ' + year; }
      if (span === 'year') { from = year; to = year + '-12-31'; text = year; }
      if (span !== 'all') {
        counts = whole.map(function () { return 0; });
        dates.forEach(function (d) { if (d >= from && d <= to) Object.keys(days[d]).forEach(function (h) { counts[h] += days[d][h]; }); });
      }
      var n = counts.reduce(function (a, b) { return a + b; }, 0);
      buttons.forEach(function (b, i) { b.setAttribute('aria-pressed', String(kinds[i][0] === span)); });
      select.style.display = span === 'all' || years.length < 2 ? 'none' : '';
      slider.style.display = span === 'week' || span === 'month' ? '' : 'none';
      slider.max = span === 'month' ? 11 : Math.floor((num(year + '-12-31') - first) / 7);
      slider.value = pos[span] || 0;
      slider.setAttribute('aria-label', span === 'month' ? 'Month' : 'Week');
      slider.setAttribute('aria-valuetext', text);
      label.textContent = text + ': ' + (n ? n + ' observation' + (n === 1 ? '' : 's') : 'no observations');
      chart.data.datasets[0].data = counts;
      chart.update('none');
      var img = chart.canvas.parentNode.querySelector('.p-img');
      if (img) img.src = chart.canvas.toDataURL();
    }
    setYear(years[0]);
    show();
  }

  function bar(labels, data, color, horizontal, pal) {
    var s = axes(pal, '', '');
    s.y.ticks.precision = 0;
    if (horizontal) { s = { x: s.y, y: s.x }; s.y.ticks.autoSkip = false; }
    return { type: 'bar', data: { labels: labels, datasets: [{ data: data, backgroundColor: color, borderRadius: 4 }] }, options: { indexAxis: horizontal ? 'y' : 'x', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: s } };
  }

  var CSS = '*{margin:0;padding:0;box-sizing:border-box}body{font-family:Inter,-apple-system,system-ui,sans-serif;color:#1a1a2e;background:#fff;line-height:1.5}' +
    '.header{background:#145D44;color:#fff;padding:32px 40px;margin-bottom:28px}.header h1{font-size:28px}.header p{opacity:.9;font-size:14px}' +
    '.content{max-width:960px;margin:0 auto;padding:0 24px 40px}h2{font-size:18px;margin:32px 0 14px;border-bottom:2px solid #1B7A5A;padding-bottom:6px;color:#1B7A5A}' +
    '.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin-bottom:24px}.kpi{background:#f0f9f5;border:1px solid #d4ede3;border-radius:12px;padding:18px;text-align:center}.kpi b{display:block;font-size:30px;color:#1B7A5A}.kpi span{font-size:13px;color:#555}' +
    '.charts{display:grid;grid-template-columns:1fr 1fr;gap:18px}.charts .wide{grid-column:1/-1}' +
    '.an-card{background:#fafafa;border:1px solid #e5e7eb;border-radius:12px;padding:18px;margin-bottom:18px;min-width:0}.an-card h3{font-size:15px;margin-bottom:4px}.an-sub{font-size:12px;color:#5b6472;margin:4px 0 10px}.an-line{font-size:14px;margin:8px 0}' +
    '.an-warn{background:#FFF7E0;border:1px solid #E5C35A;border-radius:12px;padding:14px 18px;margin-bottom:18px;font-size:13px}.an-warn ul{padding-left:18px;margin-top:4px}' +
    '.an-tag{display:inline-block;background:#e6f2ec;color:#145D44;border-radius:12px;padding:3px 10px;margin:0 6px 6px 0;font-size:12px}.an-chart{position:relative}.an-scroll{overflow-x:auto}' +
    'table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:7px 10px;text-align:left;border-bottom:1px solid #e5e7eb}th{background:#f0f9f5;color:#145D44}.num{text-align:right;font-variant-numeric:tabular-nums}' +
    '.featured{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px}.feat{border:1px solid #E5C35A;border-radius:12px;overflow:hidden;background:#FFFBEB}.feat img{width:100%;height:180px;object-fit:cover;display:block}.feat div{padding:10px 14px;font-size:13px}.feat strong{display:block;font-size:15px}' +
    '.footer{margin-top:40px;padding:20px;border-top:2px solid #e5e7eb;font-size:12px;color:#666;text-align:center}.pdf-btn{position:fixed;bottom:24px;right:24px;background:#1B7A5A;color:#fff;border:0;padding:12px 22px;border-radius:10px;cursor:pointer;font-size:14px;font-weight:600}' +
    '.hq button,.hq select{font:inherit;font-size:12px;padding:4px 10px;margin:4px 6px 4px 0;border:1px solid #1B7A5A;border-radius:6px;background:#fff;color:#145D44;cursor:pointer}.hq button[aria-pressed=true]{background:#1B7A5A;color:#fff}.hq input{display:block;width:100%;accent-color:#1B7A5A}.hq p{font-size:12px;color:#5b6472;margin:4px 0}' +
    '.p-img{display:none;max-width:100%}@media print{.pdf-btn,canvas,.hq div,.hq input{display:none!important}.p-img{display:block!important}.an-chart{height:auto!important}.charts{grid-template-columns:1fr}.an-card,.feat{break-inside:avoid}}' +
    '@media(max-width:640px){.kpis{grid-template-columns:1fr 1fr}.charts{grid-template-columns:1fr}.header{padding:24px}}';

  // opts: periodLabel, chartJs (source text), chartUrls (fallback), thumbs {driveId: dataUri}, customFields, generated
  function build(input, project, an, opts) {
    var pal = PALETTES.light, charts = [];
    var obs = SnapStats.collapseEvents(input).filter(function (o) { return o.cls === 'animal' && o.species; });
    var individuals = 0, sp = {}, spObs = {}, hours = new Array(24).fill(0), dayHours = {}, dates = {}, locs = {}, beh = {};
    obs.forEach(function (o) {
      individuals += o.count;
      sp[o.species] = (sp[o.species] || 0) + o.count; spObs[o.species] = (spObs[o.species] || 0) + 1;
      if (o.time) {
        var h = parseInt(o.time, 10), day = dayHours[o.date] = dayHours[o.date] || {};
        hours[h]++;
        day[h] = (day[h] || 0) + 1;
      }
      if (o.date) dates[o.date] = (dates[o.date] || 0) + 1;
      if (o.locationName) locs[o.locationName] = (locs[o.locationName] || 0) + 1;
      if (o.behavior) beh[o.behavior] = (beh[o.behavior] || 0) + 1;
    });
    var byValue = function (m) { return Object.keys(m).sort(function (a, b) { return m[b] - m[a] || (a < b ? -1 : 1); }); };
    var spNames = byValue(sp), days = Object.keys(dates).sort(), behNames = byValue(beh);
    var add = function (id, title, wide, h, config, extra) {
      charts.push({ id: id, config: config });
      return '<section class="an-card' + (wide ? ' wide' : '') + '"><h3>' + title + '</h3>' + (extra || '') + chartBox(id, h) + '</section>';
    };
    var top = spNames.slice(0, 12);
    var overview = '<div class="charts">' +
      add('c-species', 'Individuals by species', false, Math.max(200, top.length * 28 + 40), bar(top, top.map(function (s) { return sp[s]; }), pal.main, true, pal)) +
      (behNames.length ? add('c-behavior', 'Observations by behaviour', false, Math.max(200, behNames.length * 28 + 40), bar(behNames, behNames.map(function (s) { return beh[s]; }), pal.series[1], true, pal)) : '') +
      add('c-hours', 'Observations by hour', false, 220, bar(hours.map(function (_, i) { return (i < 10 ? '0' : '') + i; }), hours, pal.main, false, pal), '<div id="hour-query" class="hq"></div>') +
      add('c-days', 'Observations by date', !behNames.length, 220, bar(days, days.map(function (d) { return dates[d]; }), pal.main, false, pal)) + '</div>';

    var featured = obs.filter(function (o) { return o.featured && safeUrl(o.mediaLink); }).slice(-12).reverse();
    var featHtml = featured.length ? '<h2>Featured media</h2><div class="featured">' + featured.map(function (o) {
      var img = (opts.thumbs || {})[driveId(o.mediaLink)];
      return '<div class="feat">' + (img ? '<img src="' + esc(img) + '" alt="' + esc(o.species) + '">' : '') + '<div><strong>' + esc(o.species) + '</strong>' +
        esc(o.date) + ' ' + esc(o.time) + (o.locationName ? ', ' + esc(o.locationName) : '') + '<br><a href="' + esc(o.mediaLink) + '">Open in Drive</a></div></div>';
    }).join('') + '</div>' : '';

    var sec = sections(an, 'light', 'an-');
    charts = charts.concat(sec.charts.map(function (c) { return { id: c.id, config: withNight(c) }; }));
    var lib = opts.chartJs ? '<script>' + opts.chartJs.replace(/<\/script/gi, '<\\/script') + '</' + 'script>'
      : (opts.chartUrls || []).map(function (u, i) {
          return i === 0 ? '<script src="' + u + '"></' + 'script>' : '<script>window.Chart||document.write(\'<script src="' + u + '"><\\/script>\')</' + 'script>';
        }).join('');

    return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SnapWild Report: ' + esc(project) + '</title>' + lib + '<style>' + CSS + '</style></head><body>' +
      '<button class="pdf-btn" onclick="window.print()">Save as PDF</button>' +
      '<div class="header"><h1>' + esc(project) + '</h1><p>SnapWild camera trap report, ' + esc(opts.periodLabel) + (days.length ? ' (' + days[0] + ' to ' + days[days.length - 1] + ')' : '') + '</p><p>Generated ' + esc(opts.generated) + '</p></div><div class="content">' +
      '<div class="kpis"><div class="kpi"><b>' + obs.length + '</b><span>Observations</span></div><div class="kpi"><b>' + spNames.length + '</b><span>Species</span></div><div class="kpi"><b>' + individuals + '</b><span>Individuals counted</span></div>' +
      '<div class="kpi"><b>' + (an.effort.cameraDays || days.length) + '</b><span>' + (an.effort.cameraDays ? 'Camera-days' : 'Days with detections') + '</span></div>' + (an.falseTriggers.total ? '<div class="kpi"><b>' + an.falseTriggers.total + '</b><span>False triggers</span></div>' : '') + '</div>' +
      featHtml + '<h2>Overview</h2>' + overview + '<h2>Statistical analysis</h2>' + sec.html +
      '<h2>Species</h2>' + table(['Species', 'Individuals', 'Observations'], spNames.map(function (s) { return [esc(s), sp[s], spObs[s]]; }), 1) +
      '<h2>Locations</h2>' + table(['Location', 'Observations'], byValue(locs).map(function (l) { return [esc(l), locs[l]]; }), 1) +
      '<div class="footer">Generated by SnapWild, The Liana Trust. Single records are in SnapWild, under Observations.</div></div><script>(function(){var charts=' + json(charts) + ';' +
      'if(typeof Chart==="undefined"){charts.forEach(function(c){var e=document.getElementById(c.id);var p=document.createElement("p");p.textContent="Chart unavailable. Connect to the internet and reopen this file.";e.replaceWith(p);});return;}' +
      registerNight.toString() + hourControls.toString() + 'var made={};registerNight(Chart);Chart.defaults.animation=false;charts.forEach(function(c){var e=document.getElementById(c.id);made[c.id]=new Chart(e,c.config);' +
      'try{var i=new Image();i.className="p-img";i.src=e.toDataURL();e.parentNode.appendChild(i);}catch(x){}});hourControls(made["c-hours"],' + json(dayHours) + ',' + json(opts.periodLabel) + ');})();</' + 'script></body></html>';
  }

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  function emailSubject(project, an, opts) {
    return 'SnapWild: ' + project + ', ' + opts.periodLabel + (an.events ? ' (' + plural(an.events, 'event') + ', ' + an.species + ' species)' : ' (no animals recorded)');
  }

  // Sentences used by both the formatted and the plain-text email.
  function emailNotes(input, an, opts) {
    var notes = [];
    if (!an.events) {
      notes.push(input.length ? 'No animals were recorded in this period. ' + plural(input.length, 'file') + ' reviewed: ' + plural(an.falseTriggers.total, 'false trigger') + ' (' + an.classes.empty + ' empty, ' + an.classes.human + ' human) and ' + an.classes.unidentified + ' unidentified.' : 'No records are dated in this period. If a memory card is waiting, import it and send the report again.');
    }
    if (an.events && an.falseTriggers.total) notes.push(plural(an.falseTriggers.total, 'false trigger') + ': ' + an.falseTriggers.empty + ' empty, ' + an.falseTriggers.human + ' human.');
    var p = opts.previous;
    if (p && (an.events || p.an.events)) {
      var both = an.rates.length && p.an.rates.length;
      notes.push('Compared with ' + p.label + ': ' + plural(an.events, 'event') + ' now, ' + p.an.events + ' then' +
        (both ? '. Per 100 camera-days: ' + f1(an.rates[0].rate) + ' now, ' + f1(p.an.rates[0].rate) + ' then.' : '. Camera effort may differ, so this is not proof of a change.'));
    }
    if (opts.late && opts.late.length) {
      var d = opts.late.map(function (o) { return o.date; }).sort();
      notes.push(plural(opts.late.length, 'record') + ' from earlier dates (' + d[0] + (d[0] === d[d.length - 1] ? '' : ' to ' + d[d.length - 1]) + ') arrived since the last report. They are not in these figures; open SnapWild to see them.');
    }
    return notes;
  }

  function emailRows(an) {
    var rate = {};
    an.rates.forEach(function (r) { rate[r.species] = r; });
    return an.independence.slice(0, 10).map(function (r) { return { species: r.species, events: r.events, rate: rate[r.species] }; });
  }

  // Tables and inline styles only, because mail apps ignore most other layout.
  function emailBody(input, project, an, opts) {
    var rows = emailRows(an), max = rows.length ? rows[0].events : 1, hasRate = an.rates.length > 0;
    var cell = 'padding:7px 8px;border-bottom:1px solid #e5e7eb;font-size:14px;';
    var kpi = function (v, l) { return '<td width="25%" align="center" style="padding:12px 4px;background:#f0f9f5;border:3px solid #ffffff"><div style="font-size:24px;font-weight:bold;color:#1B7A5A">' + v + '</div><div style="font-size:12px;color:#555555">' + l + '</div></td>'; };
    var html = '<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;color:#1a1a2e;background:#ffffff"><div style="background:#145D44;color:#ffffff;padding:20px 24px"><div style="font-size:22px;font-weight:bold">' + esc(project) + '</div><div style="font-size:14px">Camera trap report, ' + esc(opts.periodLabel) + '</div></div><div style="padding:16px 20px">';
    html += '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>' + kpi(an.events, 'Independent events') + kpi(an.species, 'Species') + kpi(an.observations, 'Observations') + kpi(an.effort.cameraDays || '–', 'Camera-days') + '</tr></table>';
    html += emailNotes(input, an, opts).map(function (n) { return '<p style="font-size:14px;line-height:1.5">' + esc(n) + '</p>'; }).join('');
    if (rows.length) {
      html += '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><th align="left" style="' + cell + '">Species</th><th align="left" style="' + cell + '">Independent events</th>' + (hasRate ? '<th align="right" style="' + cell + '">Per 100 camera-days</th>' : '') + '</tr>' +
        rows.map(function (r) {
          return '<tr><td style="' + cell + '">' + esc(r.species) + '</td><td width="40%" style="' + cell + '"><table cellpadding="0" cellspacing="0" width="100%"><tr><td width="' + Math.max(2, Math.round(r.events / max * 80)) + '%" bgcolor="#1B7A5A" style="font-size:10px;line-height:10px">&nbsp;</td><td style="padding-left:6px;font-size:13px">' + r.events + '</td></tr></table></td>' +
            (hasRate ? '<td align="right" style="' + cell + '">' + (r.rate ? f1(r.rate.rate) + '<br><span style="font-size:11px;color:#555555">' + range(r.rate.low, r.rate.high, f1) + '</span>' : '–') + '</td>' : '') + '</tr>';
        }).join('') + '</table>' + (an.independence.length > 10 ? '<p style="font-size:12px;color:#555555">Top 10 of ' + an.independence.length + ' species.</p>' : '') +
        '<p style="font-size:12px;color:#555555">' + (an.threshold ? 'Repeat pictures of one species at one place within ' + (an.threshold >= 1440 ? '24 hours' : an.threshold + ' minutes') + ' count as one event.' : 'Repeat pictures are counted separately.') + (hasRate ? ' The smaller figures are 95% intervals.' : '') + '</p>';
    }
    var shown = {};
    input.filter(function (o) { return o.featured; }).slice().reverse().forEach(function (o) {
      var id = driveId(o.mediaLink), src = (opts.images || {})[id];
      if (!src || shown[id]) return;
      shown[id] = true;
      html += '<div style="margin:14px 0"><img src="' + esc(src) + '" alt="' + esc(o.species) + '" width="320" style="max-width:100%;border-radius:8px"><div style="font-size:13px">' + esc(o.species || 'Unidentified') + ', ' + esc(o.date) + (o.station ? ', ' + esc(o.station) : '') + '</div></div>';
    });
    if (an.warnings.length) html += '<div style="background:#FFF7E0;border:1px solid #E5C35A;padding:10px 14px;font-size:13px"><b>Check before using these figures</b><ul style="margin:6px 0;padding-left:18px">' + an.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div>';
    return html + (input.length ? '<p style="font-size:14px">The attached file has all charts and statistics. Save it, then open it in a browser on a computer.</p>' : '') +
      '<p><a href="' + esc(opts.siteUrl) + '" style="display:inline-block;background:#1B7A5A;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-size:14px">Open SnapWild</a></p></div>' +
      '<div style="padding:12px 20px;font-size:12px;color:#555555;border-top:1px solid #e5e7eb">Sent by SnapWild for The Liana Trust. To stop these emails, ask your team to remove you under Reports &gt; Email reports.</div></div>';
  }

  function emailText(input, project, an, opts) {
    return [project + ', ' + opts.periodLabel, '', plural(an.events, 'independent event') + ', ' + an.species + ' species, ' + plural(an.observations, 'observation') + (an.effort.cameraDays ? ', ' + plural(an.effort.cameraDays, 'camera-day') : '')]
      .concat(emailNotes(input, an, opts), [''], emailRows(an).map(function (r) { return '- ' + r.species + ': ' + r.events; }), an.warnings.length ? ['', 'Check before using these figures:'] : [], an.warnings.map(function (w) { return '- ' + w; }), ['', opts.siteUrl]).join('\n');
  }

  return { esc: esc, safeUrl: safeUrl, driveId: driveId, sections: sections, build: build, emailSubject: emailSubject, emailBody: emailBody, emailText: emailText, registerNight: registerNight, withNight: withNight, PALETTES: PALETTES };
})();
