/* Health > MacroFactor 2023-24 (legacy). Owner: Claude. Dec 6 2026.
   JD: "make a separate section for this period, here's what we got, and a bunch of nice stats."
   Source: the MacroFactor export JD logged Jun 18 2023 to Nov 16 2024 (518 days in a row), loaded into two
   tabs of the private Health History workbook (MacroFactor Daily, MacroFactor Weighins) so no health data
   sits in this public repo. Read through the same keyed sheet reader as the History page.
   Rules: read-only legacy page; weight lines stop at the last real weigh-in (Jun 16 2024) because the app
   stopped learning after that; days under 800 kcal count as partial logging and are left out of averages. */
(function () {
  "use strict";
  window.CC = window.CC || {}; CC.views = CC.views || {};
  var HH = "1oGV6DY8l6EmMP_doAnO7T-ypXuxi60Q3yfB3pQv9Uag";
  var TABS = {daily: "452989302", weigh: "377199412"};
  var C = {daily: {rows: null, header: null, err: null, loading: false}, weigh: {rows: null, header: null, err: null, loading: false}};
  var SVGNS = "http://www.w3.org/2000/svg", PRO_GOAL = 145;
  var COL = {under: "#4aa3df", on: "#6bbf59", over: "#e0b23e", high: "#e06c75", wt: "#e06c75", bar: "#8d6fd1"};
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  function h(t, p) {
    var e = document.createElement(t);
    if (p) for (var k in p) { var v = p[k]; if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === "string" || typeof x === "number" ? document.createTextNode(String(x)) : x); }); }
    return e;
  }
  function s(t, a, txt) { var e = document.createElementNS(SVGNS, t); for (var k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; }
  function num(v) { if (v == null || v === "") return null; var n = parseFloat(String(v).replace(/,/g, "")); return isNaN(n) ? null : n; }
  function fmt(n) { return Math.round(n).toLocaleString("en-US"); }
  function dkey(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || "")); if (m) return m[0];
    var n = num(v); if (n && n > 30000 && n < 80000) { var d0 = new Date(Date.UTC(1899, 11, 30) + n * 864e5); return d0.toISOString().slice(0, 10); }
    var d = new Date(v); return isNaN(d) ? null : d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function ms(k) { return Date.parse(k + "T12:00:00Z"); }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function objs(k) { var c = C[k]; if (!c.rows || !c.rows.length) return null; return c.rows.map(function (r) { var o = {}; c.header.forEach(function (n, i) { o[String(n).trim()] = r[i]; }); return o; }); }
  function avg(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }

  /* ---------- crunch ---------- */
  function crunch(D, W) {
    var days = [];
    D.forEach(function (r) { var k = dkey(r.date), kc = num(r.kcal); if (!k || kc == null || kc <= 0) return; days.push({k: k, t: ms(k), kcal: kc, fat: num(r.fat_g), carb: num(r.carb_g), pro: num(r.protein_g), trend: num(r.trend_lb), plan: num(r.plan_kcal) || 2238}); });
    days.sort(function (a, b) { return a.t - b.t; });
    var full = days.filter(function (d) { return d.kcal >= 800; });
    var out = {days: days, full: full, partial: days.length - full.length};
    out.avg = avg(full.map(function (d) { return d.kcal; })); out.avgPro = avg(full.map(function (d) { return d.pro; }));
    out.plan = avg(full.map(function (d) { return d.plan; }));
    function cls(d) { var r = d.kcal / d.plan; return r < 0.9 ? "under" : r <= 1.1 ? "on" : r <= 1.3 ? "over" : "high"; }
    days.forEach(function (d) { d.c = cls(d); });
    out.n = {under: 0, on: 0, over: 0, high: 0}; full.forEach(function (d) { out.n[d.c]++; });
    out.proDays = full.filter(function (d) { return d.pro >= PRO_GOAL; }).length;
    out.big = full.filter(function (d) { return d.kcal > 3500; });
    var exTot = 0, exBig = 0; full.forEach(function (d) { if (d.kcal > d.plan) { exTot += d.kcal - d.plan; if (d.kcal > 3500) exBig += d.kcal - d.plan; } });
    out.bigShare = exTot ? exBig / exTot : 0;
    out.max = full.reduce(function (m, d) { return d.kcal > m.kcal ? d : m; }, full[0] || {kcal: 0});
    var run = 0, best = 0, bestEnd = null; full.forEach(function (d) { if (d.kcal <= d.plan * 1.1) { run++; if (run > best) { best = run; bestEnd = d.k; } } else run = 0; }); out.streak = best; out.streakEnd = bestEnd;
    out.dow = DOW.map(function () { return []; }); full.forEach(function (d) { var w = (new Date(d.t).getUTCDay() + 6) % 7; out.dow[w].push(d.kcal); });
    out.dowAvg = out.dow.map(avg);
    out.wkend = avg(out.dow[5].concat(out.dow[6])); out.wkday = avg([0, 1, 2, 3, 4].reduce(function (a, i) { return a.concat(out.dow[i]); }, []));
    var mm = {}; full.forEach(function (d) { var m = d.k.slice(0, 7); (mm[m] = mm[m] || {k: m, v: [], p: []}); mm[m].v.push(d.kcal); mm[m].p.push(d.pro); });
    out.months = Object.keys(mm).sort().map(function (m) { return {k: m, n: mm[m].v.length, kcal: avg(mm[m].v), pro: avg(mm[m].p)}; });
    var wk = {}; full.forEach(function (d) { var x = new Date(d.t); var mon = d.t - ((x.getUTCDay() + 6) % 7) * 864e5; (wk[mon] = wk[mon] || []).push(d.kcal); });
    out.weeks = Object.keys(wk).map(Number).sort(function (a, b) { return a - b; }).map(function (t) { return {t: t + 3.5 * 864e5, kcal: avg(wk[t]), n: wk[t].length}; }).filter(function (w) { return w.n >= 4; });
    out.hist = []; for (var b = 500; b < 4500; b += 500) out.hist.push({lo: b, n: full.filter(function (d) { return d.kcal >= b && d.kcal < b + 500; }).length});
    var tp = avg(full.map(function (d) { return d.pro * 4; })), tc = avg(full.map(function (d) { return d.carb * 4; })), tf = avg(full.map(function (d) { return d.fat * 9; })), tt = tp + tc + tf;
    out.split = {pro: tp / tt, carb: tc / tt, fat: tf / tt};
    var tr = days.filter(function (d) { return d.trend != null; });
    out.trendFirst = tr[0], out.trendLast = tr[tr.length - 1];
    out.low = tr.reduce(function (m, d) { return d.trend < m.trend ? d : m; }, tr[0] || {trend: 0}); out.high = tr.reduce(function (m, d) { return d.trend > m.trend ? d : m; }, tr[0] || {trend: 0});
    if (tr.length > 1) { var span = (out.trendLast.t - out.trendFirst.t) / 864e5, inWin = days.filter(function (d) { return d.t >= out.trendFirst.t && d.t <= out.trendLast.t && d.kcal >= 800; }); out.maint = avg(inWin.map(function (d) { return d.kcal; })) - (out.trendLast.trend - out.trendFirst.trend) * 3500 / span; out.intakeWin = avg(inWin.map(function (d) { return d.kcal; })); }
    out.weigh = (W || []).map(function (r) { return {k: dkey(r.date), t: ms(dkey(r.date)), w: num(r.weight_lb)}; }).filter(function (r) { return r.k && r.w; });
    var PH = [["2023-06-19", "2023-09-01"], ["2023-09-01", "2023-12-15"], ["2023-12-15", "2024-02-10"], ["2024-02-10", "2024-06-16"]];
    out.phases = PH.map(function (p) {
      var a = days.filter(function (d) { return d.k === p[0]; })[0], b = days.filter(function (d) { return d.k === p[1]; })[0];
      var inn = full.filter(function (d) { return d.k >= p[0] && d.k <= p[1]; });
      if (!a || !b || a.trend == null || b.trend == null) return null;
      return {from: p[0], to: p[1], days: inn.length, kcal: avg(inn.map(function (d) { return d.kcal; })), d: b.trend - a.trend, a: a.trend, b: b.trend};
    }).filter(Boolean);
    return out;
  }

  /* ---------- fill-to-box charts ---------- */
  function fill(draw) {
    var box = h("div", {class: "ml-fill"}), last = "";
    function go() { var w = Math.round(box.clientWidth), hh = Math.round(box.clientHeight); if (w < 40 || hh < 40) return; var key = w + "x" + hh; if (key === last) return; last = key; box.innerHTML = ""; box.appendChild(draw(w, hh)); }
    requestAnimationFrame(go); if (window.ResizeObserver) new ResizeObserver(go).observe(box); return box;
  }
  function mod(title, right, body, cls) { return h("section", {class: "hp-mod hh-mod ml-mod " + (cls || "")}, h("div", {class: "hp-mod-title"}, h("span", null, title), right ? h("span", {class: "hh-r"}, right) : null), h("div", {class: "hp-mod-body"}, body)); }
  function meter(frac, tick, color) { return h("div", {class: "ml-meter"}, h("i", {style: "width:" + Math.max(2, Math.min(100, frac * 100)) + "%;background:" + (color || COL.bar)}), tick != null ? h("u", {style: "left:" + Math.min(100, tick * 100) + "%"}) : null); }
  function tile(label, big, unit, sub, frac, tick, color) { return h("div", {class: "ml-tile"}, h("small", null, label), h("div", {class: "ml-big"}, h("b", null, big), unit ? h("span", null, unit) : null), meter(frac, tick, color), h("em", null, sub)); }
  function dlong(k) { return new Date(ms(k)).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric", timeZone: "UTC"}); }
  function dmon(k) { return new Date(ms(k)).toLocaleDateString("en-US", {month: "short", year: "numeric", timeZone: "UTC"}); }

  function kpis(S) {
    var span = Math.round((S.days[S.days.length - 1].t - S.days[0].t) / 864e5) + 1, wt = S.trendFirst ? S.trendFirst.trend : 0;
    return h("div", {class: "ml-kpis"},
      tile("Days logged", String(S.days.length), "in a row", span === S.days.length ? "0 missed days" : (span - S.days.length) + " missed days", S.days.length / span, null, COL.on),
      tile("Average day", fmt(S.avg), "kcal", "plan was " + fmt(S.plan) + " kcal", S.avg / 4000, S.plan / 4000, COL.over),
      tile("Protein", fmt(S.avgPro), "g a day", "goal " + PRO_GOAL + " g, hit on " + Math.round(S.proDays / S.full.length * 100) + "% of days", S.avgPro / 200, PRO_GOAL / 200, COL.bar),
      tile("Biggest day", fmt(S.max.kcal), "kcal", dlong(S.max.k) + " | " + S.big.length + " days over 3,500", S.max.kcal / 4500, S.plan / 4500, COL.high),
      S.trendFirst ? tile("Weight trend", wt.toFixed(0) + " to " + S.trendLast.trend.toFixed(1), "lb", "low " + S.low.trend.toFixed(1) + " in " + dmon(S.low.k) + ", high " + S.high.trend.toFixed(1), (S.trendLast.trend - 170) / 20, (S.low.trend - 170) / 20, COL.wt) : null,
      S.maint ? tile("Est. maintenance", fmt(S.maint), "kcal", "from intake and weight change, " + dmon(S.trendFirst.k) + " to " + dmon(S.trendLast.k), S.maint / 4000, S.avg / 4000, COL.on) : null);
  }

  /* weekly calories (bars) + weight trend (line) */
  function comboChart(S) {
    return fill(function (W, H) {
      var P = {l: 40, r: 40, t: 10, b: 20}, svg = s("svg", {viewBox: "0 0 " + W + " " + H, class: "hh-chart"});
      var x0 = S.days[0].t, x1 = S.days[S.days.length - 1].t; function X(t) { return P.l + (t - x0) / (x1 - x0) * (W - P.l - P.r); }
      var k0 = 1500, k1 = 3500; function Y(v) { return P.t + (1 - (v - k0) / (k1 - k0)) * (H - P.t - P.b); }
      [1500, 2000, 2500, 3000, 3500].forEach(function (v) { svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), class: "hh-gl"})); svg.appendChild(s("text", {x: P.l - 4, y: Y(v) + 3, class: "hh-ax", "text-anchor": "end"}, v / 1000 + "k")); });
      var bw = Math.max(2, (W - P.l - P.r) / S.weeks.length * 0.7);
      S.weeks.forEach(function (w) { var y = Y(Math.min(k1, Math.max(k0, w.kcal))), c = w.kcal < S.plan * 0.9 ? COL.under : w.kcal <= S.plan * 1.1 ? COL.on : w.kcal <= S.plan * 1.3 ? COL.over : COL.high; svg.appendChild(s("rect", {x: X(w.t) - bw / 2, y: y, width: bw, height: Y(k0) - y, fill: c, opacity: 0.55})); });
      var pts = S.days.filter(function (d) { return d.plan; }).map(function (d) { return X(d.t).toFixed(1) + "," + Y(d.plan).toFixed(1); });
      svg.appendChild(s("polyline", {points: pts.join(" "), class: "hh-line proj", stroke: "#e0b23e"}));
      var tr = S.days.filter(function (d) { return d.trend != null; }), w0 = 174, w1 = 188; function YW(v) { return P.t + (1 - (v - w0) / (w1 - w0)) * (H - P.t - P.b); }
      [176, 180, 184, 188].forEach(function (v) { svg.appendChild(s("text", {x: W - P.r + 4, y: YW(v) + 3, class: "hh-ax"}, v)); });
      svg.appendChild(s("polyline", {points: tr.map(function (d) { return X(d.t).toFixed(1) + "," + YW(d.trend).toFixed(1); }).join(" "), class: "hh-line", stroke: COL.wt}));
      S.weigh.forEach(function (r) { svg.appendChild(s("circle", {cx: X(r.t), cy: YW(r.w), r: 2.5, fill: COL.wt, opacity: 0.5})); });
      var yv = 2023; for (var m = 0; m < 24; m++) { var dt = Date.UTC(2023, 6 + m, 1); if (dt < x0 || dt > x1) continue; if ((m % 3) === 0) svg.appendChild(s("text", {x: X(dt), y: H - 5, class: "hh-ax", "text-anchor": "middle"}, MON[new Date(dt).getUTCMonth()] + " '" + String(new Date(dt).getUTCFullYear()).slice(2))); }
      var cut = S.trendLast ? S.trendLast.t : null; if (cut && cut < x1) { svg.appendChild(s("line", {x1: X(cut), x2: X(cut), y1: P.t, y2: H - P.b, stroke: "var(--muted)", "stroke-dasharray": "3 3"})); svg.appendChild(s("text", {x: X(cut) + 4, y: P.t + 10, class: "hh-ax"}, "last weigh-in")); }
      return svg;
    });
  }

  function planCard(S) {
    var tot = S.full.length, segs = ["under", "on", "over", "high"], lab = {under: "Under plan", on: "On plan (within 10%)", over: "Over, up to 30%", high: "Over by more than 30%"};
    var ring = fill(function (W, H) {
      var r = Math.min(W, H, 190) / 2 - 6, cx = W / 2, cy = H / 2, svg = s("svg", {viewBox: "0 0 " + W + " " + H, class: "hh-chart"}), a = -Math.PI / 2;
      segs.forEach(function (k) { var f = S.n[k] / tot; if (!f) return; var b = a + f * Math.PI * 2, lg = f > 0.5 ? 1 : 0; svg.appendChild(s("path", {d: "M" + (cx + r * Math.cos(a)) + " " + (cy + r * Math.sin(a)) + " A" + r + " " + r + " 0 " + lg + " 1 " + (cx + r * Math.cos(b)) + " " + (cy + r * Math.sin(b)), fill: "none", stroke: COL[k], "stroke-width": r * 0.28})); a = b; });
      svg.appendChild(s("text", {x: cx, y: cy + 4, "text-anchor": "middle", class: "ml-ringnum", "font-size": Math.max(16, r * 0.42)}, Math.round(S.n.on / tot * 100) + "%"));
      svg.appendChild(s("text", {x: cx, y: cy + 4 + Math.max(14, r * 0.3), "text-anchor": "middle", class: "hh-ax"}, "on plan"));
      return svg;
    });
    return mod("Eating against the plan", "daily calories vs plan", h("div", {class: "hh-col"}, ring,
      h("div", {class: "ml-key"}, segs.map(function (k) { return h("span", null, h("i", {style: "background:" + COL[k]}), lab[k], h("b", null, S.n[k])); })),
      h("div", {class: "ml-split"}, h("small", null, "Share of calories"), h("div", {class: "ml-stack"}, [["Protein", S.split.pro, COL.bar], ["Carbs", S.split.carb, COL.over], ["Fat", S.split.fat, COL.under]].map(function (p) { return h("i", {style: "flex:" + p[1] + ";background:" + p[2], title: p[0] + " " + Math.round(p[1] * 100) + "%"}, Math.round(p[1] * 100) + "%"); })),
        h("div", {class: "hh-legend"}, h("span", null, h("i", {style: "background:" + COL.bar}), "Protein"), h("span", null, h("i", {style: "background:" + COL.over}), "Carbs"), h("span", null, h("i", {style: "background:" + COL.under}), "Fat")))), "ml-plan");
  }

  /* calendar heat map: one column per week, one row per weekday */
  function heat(S, pick) {
    var first = new Date(S.days[0].t), mon0 = S.days[0].t - ((first.getUTCDay() + 6) % 7) * 864e5, by = {}; S.days.forEach(function (d) { by[d.k] = d; });
    var weeks = Math.ceil((S.days[S.days.length - 1].t - mon0) / (7 * 864e5)) + 1, cells = [], labels = [];
    for (var w = 0; w < weeks; w++) {
      var ws = mon0 + w * 7 * 864e5; var mo = new Date(ws).getUTCMonth(), prev = w ? new Date(ws - 7 * 864e5).getUTCMonth() : -1;
      labels.push(h("span", {style: "grid-column:" + (w + 1)}, mo !== prev && new Date(ws).getUTCDate() <= 7 + 0 ? MON[mo] : ""));
      for (var r = 0; r < 7; r++) { var t = ws + r * 864e5, k = new Date(t).toISOString().slice(0, 10), d = by[k]; cells.push(h("i", {class: "ml-cell" + (d ? " " + d.c : " nil") + (d && d.kcal < 800 ? " part" : ""), title: d ? k + " | " + fmt(d.kcal) + " kcal" : k, onclick: d ? function (dd) { return function () { pick(dd); }; }(d) : null})); }
    }
    return h("div", {class: "ml-heat", style: "--wk:" + weeks}, h("div", {class: "ml-months"}, labels), h("div", {class: "ml-days"}, DOW.map(function (n, i) { return h("span", null, i % 2 === 0 ? n : ""); })), h("div", {class: "ml-grid"}, cells));
  }

  function monthBars(S) {
    return fill(function (W, H) {
      var P = {l: 36, r: 6, t: 8, b: 18}, svg = s("svg", {viewBox: "0 0 " + W + " " + H, class: "hh-chart"}), n = S.months.length, bw = (W - P.l - P.r) / n, k1 = 3500;
      function Y(v) { return P.t + (1 - v / k1) * (H - P.t - P.b); }
      [0, 1000, 2000, 3000].forEach(function (v) { svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), class: "hh-gl"})); svg.appendChild(s("text", {x: P.l - 4, y: Y(v) + 3, class: "hh-ax", "text-anchor": "end"}, v / 1000 + "k")); });
      S.months.forEach(function (m, i) { var c = m.kcal < S.plan * 0.9 ? COL.under : m.kcal <= S.plan * 1.1 ? COL.on : m.kcal <= S.plan * 1.3 ? COL.over : COL.high; svg.appendChild(s("rect", {x: P.l + i * bw + bw * 0.15, y: Y(m.kcal), width: bw * 0.7, height: Y(0) - Y(m.kcal), fill: c, opacity: 0.8}, null)); var tt = s("title", {}, m.k + ": " + fmt(m.kcal) + " kcal, " + fmt(m.pro) + " g protein"); svg.lastChild.appendChild(tt); svg.appendChild(s("text", {x: P.l + i * bw + bw / 2, y: H - 5, class: "hh-ax", "text-anchor": "middle"}, MON[+m.k.slice(5) - 1].charAt(0))); });
      svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(S.plan), y2: Y(S.plan), stroke: "#e0b23e", "stroke-dasharray": "5 4", "stroke-width": 1.5}));
      return svg;
    });
  }

  function weekdays(S) {
    var mx = Math.max.apply(null, S.dowAvg) * 1.05;
    return h("div", {class: "ml-dow"}, DOW.map(function (n, i) { return h("div", {class: "ml-dow-row"}, h("span", null, n), h("div", {class: "ml-dow-bar"}, h("i", {style: "width:" + S.dowAvg[i] / mx * 100 + "%;background:" + (i > 4 ? COL.over : COL.bar)}), h("u", {style: "left:" + S.plan / mx * 100 + "%"})), h("b", null, fmt(S.dowAvg[i]))); }),
      h("small", {class: "hh-note"}, "Weekends average " + fmt(S.wkend) + ", weekdays " + fmt(S.wkday) + ". Bars start at zero, dash = plan."));
  }

  function histogram(S) {
    return fill(function (W, H) {
      var P = {l: 6, r: 6, t: 20, b: 30}, svg = s("svg", {viewBox: "0 0 " + W + " " + H, class: "hh-chart"}), n = S.hist.length, bw = (W - P.l - P.r) / n, mx = Math.max.apply(null, S.hist.map(function (b) { return b.n; }));
      S.hist.forEach(function (b, i) { var mid = b.lo + 250, c = mid < S.plan * 0.9 ? COL.under : mid <= S.plan * 1.1 ? COL.on : mid <= S.plan * 1.3 ? COL.over : COL.high, hh = b.n / mx * (H - P.t - P.b); svg.appendChild(s("rect", {x: P.l + i * bw + 2, y: H - P.b - hh, width: bw - 4, height: hh, fill: c, opacity: 0.8})); if (b.n) svg.appendChild(s("text", {x: P.l + i * bw + bw / 2, y: H - P.b - hh - 3, class: "hh-ax", "text-anchor": "middle"}, b.n)); svg.appendChild(s("text", {x: P.l + i * bw + bw / 2, y: H - 16, class: "hh-ax", "text-anchor": "middle"}, (b.lo / 1000).toFixed(1))); });
      svg.appendChild(s("text", {x: W / 2, y: H - 3, class: "hh-ax", "text-anchor": "middle"}, "thousand kcal in a day (days per band)"));
      return svg;
    });
  }

  function phases(S) {
    if (!S.phases.length) return h("div", {class: "hh-empty"}, "No weight trend in this data");
    var mx = Math.max.apply(null, S.phases.map(function (p) { return Math.abs(p.d); })) || 1;
    return h("div", {class: "ml-phases"}, S.phases.map(function (p) {
      var up = p.d > 0;
      return h("div", {class: "ml-phase"}, h("div", {class: "ml-ph-top"}, h("b", null, up ? "Gained" : "Lost"), h("span", null, dmon(p.from) + " to " + dmon(p.to) + " | " + fmt(p.kcal) + " kcal a day")),
        h("div", {class: "ml-ph-bar"}, h("i", {style: "width:" + Math.abs(p.d) / mx * 100 + "%;background:" + (up ? COL.high : COL.on)}), h("em", null, (up ? "+" : "") + p.d.toFixed(1) + " lb")));
    }));
  }

  CC.views.MacroLegacy = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas hh ml"}), body = h("div", {class: "ml-body"});
    page.appendChild(h("div", {class: "hp-head", "aria-label": "MacroFactor legacy"}, h("button", {type: "button", class: "hp-next", onclick: function () { api.go("health"); }}, "← Health"), h("span", {class: "hh-r", style: "margin-left:10px"}, "Legacy: calorie log, Jun 2023 to Nov 2024")));
    page.appendChild(body);
    var picked = null;
    function paint() {
      var D = objs("daily"), W = objs("weigh");
      body.innerHTML = "";
      if (!D) { var err = C.daily.err; body.appendChild(h("div", {class: "hh-empty"}, err ? "Could not read the MacroFactor tab. Check the Health History sheet." : (C.daily.progress ? "Reading " + C.daily.progress.loaded + " rows..." : "Reading...") )); return; }
      var S = crunch(D, W || []); if (!S.days.length) { body.appendChild(h("div", {class: "hh-empty"}, "The MacroFactor tab is empty")); return; }
      var detail = h("div", {class: "hh-detail muted"}, "Click a day to see it. Blue under plan, green on plan, amber over, red more than 30% over."), legendRow = null;
      function pick(d) { picked = d; detail.className = "hh-detail"; detail.innerHTML = ""; detail.appendChild(h("b", null, new Date(d.t).toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC"}))); detail.appendChild(h("span", null, fmt(d.kcal) + " kcal (plan " + fmt(d.plan) + ")")); detail.appendChild(h("span", null, "protein " + fmt(d.pro) + " g")); detail.appendChild(h("span", null, "carbs " + fmt(d.carb) + " g")); detail.appendChild(h("span", null, "fat " + fmt(d.fat) + " g")); if (d.trend != null) detail.appendChild(h("span", null, "trend " + d.trend.toFixed(1) + " lb")); }
      body.appendChild(kpis(S));
      var grid = h("div", {class: "ml-grid3"});
      grid.appendChild(mod("Weight and calories", h("span", null, "bars weekly calories | line weight trend | dash plan"), comboChart(S), "ml-combo"));
      grid.appendChild(planCard(S));
      grid.appendChild(mod("Every day", S.days.length + " days", h("div", {class: "hh-col"}, heat(S, pick), detail), "ml-cal"));
      grid.appendChild(mod("Weekday pattern", "average calories", weekdays(S), "ml-wd"));
      grid.appendChild(mod("Month by month", "average calories vs plan", monthBars(S), "ml-mo"));
      grid.appendChild(mod("How days were spread", S.big.length + " days over 3,500 kcal = " + Math.round(S.bigShare * 100) + "% of all excess", histogram(S), "ml-hist"));
      grid.appendChild(mod("Phases of the year", "best run on plan: " + S.streak + " days", phases(S), "ml-ph"));
      body.appendChild(grid);
      if (S.partial) body.appendChild(h("small", {class: "hh-note"}, S.partial + " days under 800 kcal are shown but treated as partial logging and left out of averages. Weight lines stop at the last weigh-in, Jun 16 2024. Source: MacroFactor export, loaded to the private Health History sheet."));
    }
    paint();
    ["daily", "weigh"].forEach(function (k) {
      if (!C[k].rows && !C[k].loading && !C[k].err && CC.fetchSheetPaginated) CC.fetchSheetPaginated({sheetId: HH, gid: TABS[k], cap: 2000, cache: C[k], onDone: paint, sheetsUrl: sheetsUrl(api), errLabel: "Could not load MacroFactor " + k, onProgress: function (l, t) { C[k].progress = {loaded: l, total: t}; }});
    });
    return page;
  };

  var css = [
    ".ml{display:flex;flex-direction:column;min-height:0}.ml-body{display:flex;flex-direction:column;gap:12px;flex:1 1 auto;min-height:0}",
    ".ml-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}",
    ".ml-tile{border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;min-width:0}",
    ".ml-tile small{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}",
    ".ml-big{display:flex;align-items:baseline;gap:6px;white-space:nowrap}.ml-big b{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums}.ml-big span{font-size:11.5px;color:var(--muted)}",
    ".ml-tile em{font-style:normal;font-size:11px;color:var(--muted);line-height:1.25}",
    ".ml-meter{position:relative;height:8px;border-radius:4px;background:color-mix(in srgb,var(--text) 10%,transparent)}.ml-meter i{position:absolute;left:0;top:0;bottom:0;border-radius:4px}.ml-meter u{position:absolute;top:-3px;bottom:-3px;width:2px;background:var(--text);opacity:.7}",
    ".ml-grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.1fr);gap:12px;flex:1 1 auto;min-height:0}",
    ".ml-combo{grid-column:span 2}.ml-cal{grid-column:span 2}.ml-ph{grid-column:span 1}",
    ".ml-fill{flex:1 1 auto;min-height:90px;position:relative;overflow:hidden}.ml-fill .hh-chart{position:absolute;inset:0;width:100%;height:100%;max-height:none}",
    ".ml-ringnum{font-weight:800;fill:var(--text)}",
    ".ml-key{display:grid;grid-template-columns:1fr;gap:3px;font-size:11.5px;color:var(--muted)}.ml-key span{display:flex;align-items:center;gap:6px}.ml-key i{width:10px;height:10px;border-radius:3px;display:inline-block}.ml-key b{margin-left:auto;color:var(--text)}",
    ".ml-split{display:flex;flex-direction:column;gap:5px}.ml-split small{font-size:10.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}",
    ".ml-stack{display:flex;height:20px;border-radius:5px;overflow:hidden}.ml-stack i{display:flex;align-items:center;justify-content:center;font-style:normal;font-size:10.5px;font-weight:700;color:#0b0d12}",
    ".ml-heat{display:grid;grid-template-columns:28px minmax(0,1fr);grid-template-rows:14px minmax(0,1fr);gap:4px;flex:1 1 auto;min-height:110px}",
    ".ml-months{grid-column:2;display:grid;grid-template-columns:repeat(var(--wk),minmax(0,1fr));font-size:10px;color:var(--muted);font-family:var(--mono);overflow:visible;white-space:nowrap}",
    ".ml-days{display:grid;grid-template-rows:repeat(7,1fr);font-size:9.5px;color:var(--muted);font-family:var(--mono);align-items:center}",
    ".ml-grid{display:grid;grid-template-columns:repeat(var(--wk),minmax(0,1fr));grid-template-rows:repeat(7,minmax(0,1fr));grid-auto-flow:column;gap:2px}",
    ".ml-cell{display:block;border-radius:2px;cursor:pointer;background:var(--line)}.ml-cell.nil{background:transparent;cursor:default}.ml-cell.under{background:#4aa3df}.ml-cell.on{background:#6bbf59}.ml-cell.over{background:#e0b23e}.ml-cell.high{background:#e06c75}.ml-cell.part{opacity:.45}.ml-cell:hover{outline:1px solid var(--text)}",
    ".ml-dow{display:flex;flex-direction:column;gap:7px;height:100%;justify-content:space-evenly}.ml-dow-row{display:grid;grid-template-columns:30px minmax(0,1fr) 44px;align-items:center;gap:8px;font-size:12px}",
    ".ml-dow-row span{font-family:var(--mono);color:var(--muted);font-size:11px}.ml-dow-row b{text-align:right;font-variant-numeric:tabular-nums}",
    ".ml-dow-bar{position:relative;height:14px;border-radius:4px;background:color-mix(in srgb,var(--text) 8%,transparent)}.ml-dow-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:4px}.ml-dow-bar u{position:absolute;top:-3px;bottom:-3px;border-left:2px dashed #e0b23e}",
    ".ml-phases{display:flex;flex-direction:column;gap:9px;height:100%;justify-content:space-evenly}.ml-phase{display:flex;flex-direction:column;gap:4px}",
    ".ml-ph-top{display:flex;justify-content:space-between;font-size:12px}.ml-ph-top span{color:var(--muted);font-size:11px}",
    ".ml-ph-bar{position:relative;height:16px;border-radius:4px;background:color-mix(in srgb,var(--text) 8%,transparent)}.ml-ph-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;opacity:.85}.ml-ph-bar em{position:absolute;right:6px;top:0;line-height:16px;font-style:normal;font-size:11px;font-weight:700}",
    ".ml-ph-sub{font-size:11px;color:var(--muted)}",
    ".ml-mod{min-height:0;display:flex;flex-direction:column}.ml-mod .hp-mod-body{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}.ml-mod .hp-mod-title{display:flex;justify-content:space-between;gap:10px;flex:0 0 auto}.ml-mod .hh-col{flex:1 1 auto}",
    ".ml-body>.hh-note{flex:0 0 auto}",
    ".ml-mod .hp-mod-title{display:flex;justify-content:space-between;gap:10px}.ml-mod .hh-r{font-size:11px;text-align:right}",
    "@media (max-width:1100px){.ml-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.ml-grid3{grid-template-columns:1fr;grid-template-rows:none}.ml-combo,.ml-cal{grid-column:auto}.ml-mod{min-height:240px}.ml-plan{min-height:440px}.ml-cal{min-height:300px}.ml-body,.ml-grid3{flex:none}.ml-plan .ml-fill{min-height:170px}.ml-months{font-size:8px}}"
  ].join("\n");
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();
