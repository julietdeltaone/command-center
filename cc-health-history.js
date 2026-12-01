/* Health > History (Nov 28, JD approved): nine years of health on one screen.
   Reads the private "Health History" workbook (Luna loads it from the Apple Health export, FitNotes
   and the daily Oura / Health feeds) through the same keyed sheet reader as every other page, so no
   health data ever sits in this public repo. Until Luna's history load lands, each module shows
   clearly labelled SAMPLE data so the layout can be judged.
   Modules: Heart (resting HR + HRV by month, with a 6-month projection) · Sleep calendar (one strip
   per year, click a night) · Activity (one strip per year, steps per day) · Strength (best estimated
   1RM per lift over time, with projection) · Training mix (sets by muscle group per year) · Records.
   Rules: blank = no data (never drawn as zero); InBed-only nights are skipped; averages use only
   days that have data. */
(function () {
  "use strict";
  window.CC = window.CC || {}; CC.views = CC.views || {};
  var HH = "1oGV6DY8l6EmMP_doAnO7T-ypXuxi60Q3yfB3pQv9Uag";
  var TABS = {daily: "0", nights: "1691442041", lifts: "483439084", monthly: "334386737", workouts: "2130801742"};
  var C = {}; Object.keys(TABS).forEach(function (k) { C[k] = {rows: null, header: null, err: null, loading: false}; });
  var ST = {lift: null, night: null};
  var SVGNS = "http://www.w3.org/2000/svg";

  function h(t, p) {
    var e = document.createElement(t);
    if (p) for (var k in p) { var v = p[k]; if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === "string" || typeof x === "number" ? document.createTextNode(String(x)) : x); }); }
    return e;
  }
  function s(t, a) { var e = document.createElementNS(SVGNS, t); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function rows(k) { var c = C[k]; if (!c.rows || !c.rows.length) return null; var H = c.header; return c.rows.map(function (r) { var o = {}; H.forEach(function (n, i) { o[String(n).trim()] = r[i]; }); return o; }); }
  function num(v) { if (v == null || v === "") return null; var n = parseFloat(String(v).replace(/,/g, "")); return isNaN(n) ? null : n; }
  function dkey(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || "")); if (m) return m[0]; var d = new Date(v); return isNaN(d) ? null : d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function hm(min) { if (min == null) return "—"; min = Math.round(min); return Math.floor(min / 60) + "h " + String(min % 60).padStart(2, "0") + "m"; }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }

  /* ---------- sample data (deterministic), used only while a tab is empty ---------- */
  var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function sample() {
    seed = 7;
    var monthly = [], nights = [], daily = [], lifts = [], d0 = new Date(2017, 6, 1), now = new Date();
    for (var m = new Date(d0); m <= now; m.setMonth(m.getMonth() + 1)) {
      var y = (m - d0) / (365 * 864e5);
      monthly.push({month: m.getFullYear() + "-" + String(m.getMonth() + 1).padStart(2, "0"), rhr_avg: (62 - y * 0.9 + (rnd() - 0.5) * 3).toFixed(1), hrv_sdnn_avg: m.getFullYear() >= 2019 ? (38 + y * 1.6 + (rnd() - 0.5) * 6).toFixed(1) : ""});
    }
    for (var t = new Date(2021, 9, 1); t <= now; t.setDate(t.getDate() + 1)) {
      if (rnd() < 0.18) continue;
      nights.push({night_of: dkey(t), type: "long_sleep", asleep_min: Math.round(330 + rnd() * 160), deep_min: Math.round(40 + rnd() * 50), rem_min: Math.round(60 + rnd() * 60), bed_at: "23:" + String(Math.floor(rnd() * 59)).padStart(2, "0"), wake_at: "07:" + String(Math.floor(rnd() * 59)).padStart(2, "0"), primary_source: t.getFullYear() >= 2025 ? "Oura" : "Apple Watch"});
    }
    for (var u = new Date(2017, 6, 25); u <= now; u.setDate(u.getDate() + 1)) daily.push({date: dkey(u), steps: rnd() < 0.05 ? "" : Math.round(3500 + rnd() * 9000 + (u.getDay() === 6 ? 3000 : 0))});
    var EX = [["Bench Press", "Chest", 185], ["Deadlift", "Back", 275], ["Squat", "Legs", 225], ["Overhead Press", "Shoulders", 115], ["Barbell Curl", "Biceps", 75], ["Lat Pulldown", "Back", 150]], CAT = ["Chest", "Back", "Legs", "Shoulders", "Biceps", "Triceps", "Abs", "Cardio"];
    for (var w = new Date(2021, 9, 6); w <= now; w.setDate(w.getDate() + (rnd() < 0.5 ? 2 : 3))) {
      var yy = (w - new Date(2021, 9, 6)) / (365 * 864e5), e = EX[Math.floor(rnd() * EX.length)];
      lifts.push({date: dkey(w), exercise: e[0], category: e[1], e1rm_lb: Math.round(e[2] * (1 + yy * 0.08) + (rnd() - 0.5) * 15)});
      for (var k = 0; k < 4; k++) lifts.push({date: dkey(w), exercise: "", category: CAT[Math.floor(rnd() * CAT.length)], e1rm_lb: ""});
    }
    return {monthly: monthly, nights: nights, daily: daily, lifts: lifts};
  }
  var SAMPLE = null;
  function data(k) { var r = rows(k); if (r) return {rows: r, sample: false}; if (C[k].rows || C[k].err) { SAMPLE = SAMPLE || sample(); return {rows: SAMPLE[k] || [], sample: true}; } return null; }

  /* ---------- small chart kit ---------- */
  function linFit(pts) { var n = pts.length; if (n < 3) return null; var sx = 0, sy = 0, sxy = 0, sxx = 0; pts.forEach(function (p) { sx += p[0]; sy += p[1]; sxy += p[0] * p[1]; sxx += p[0] * p[0]; }); var b = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1); return {b: b, a: (sy - b * sx) / n}; }
  /* Charts fill their box: draw at the box's real pixel size (no stretched text), redraw on resize. */
  function lineChart(series, opt) {
    var box = h("div", {class: "hh-fill"}), last = "";
    function draw() {
      var w = Math.round(box.clientWidth), hh = Math.round(box.clientHeight);
      if (w < 40 || hh < 40) return; var key = w + "x" + hh; if (key === last) return; last = key;
      box.innerHTML = ""; box.appendChild(lineSvg(series, {w: w, h: hh}));
    }
    requestAnimationFrame(draw);
    if (window.ResizeObserver) new ResizeObserver(draw).observe(box);
    return box;
  }
  function lineSvg(series, opt) {
    var W = opt.w || 600, H = opt.h || 170, P = {l: 34, r: 10, t: 10, b: 20}, all = [];
    series.forEach(function (se) { se.pts.forEach(function (p) { all.push(p); }); (se.proj || []).forEach(function (p) { all.push(p); }); });
    if (!all.length) return h("div", {class: "hh-empty"}, "No data yet");
    var x0 = Math.min.apply(null, all.map(function (p) { return p[0]; })), x1 = Math.max.apply(null, all.map(function (p) { return p[0]; }));
    var svg = s("svg", {viewBox: "0 0 " + W + " " + H, class: "hh-chart"});
    series.forEach(function (se, si) {
      var ys = se.pts.concat(se.proj || []).map(function (p) { return p[1]; }), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), pad = (y1 - y0) * 0.1 || 1; y0 -= pad; y1 += pad;
      function X(v) { return P.l + (v - x0) / (x1 - x0 || 1) * (W - P.l - P.r); }
      function Y(v) { return P.t + (1 - (v - y0) / (y1 - y0)) * (H - P.t - P.b); }
      if (si === 0) { [0, 0.5, 1].forEach(function (f) { var v = y0 + f * (y1 - y0); svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), class: "hh-gl"})); var tx = s("text", {x: 2, y: Y(v) + 3, class: "hh-ax"}); tx.textContent = Math.round(v); svg.appendChild(tx); }); }
      svg.appendChild(s("polyline", {points: se.pts.map(function (p) { return X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join(" "), class: "hh-line", stroke: se.color}));
      if (se.proj && se.proj.length) svg.appendChild(s("polyline", {points: se.proj.map(function (p) { return X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join(" "), class: "hh-line proj", stroke: se.color}));
    });
    var yrs = {}; for (var yv = new Date(x0).getFullYear() + 1; yv <= new Date(x1).getFullYear(); yv++) yrs[yv] = new Date(yv, 0, 1).getTime();
    Object.keys(yrs).forEach(function (yv) { var X0 = P.l + (yrs[yv] - x0) / (x1 - x0 || 1) * (W - P.l - P.r); var tx = s("text", {x: X0, y: H - 4, class: "hh-ax", "text-anchor": "middle"}); tx.textContent = "'" + String(yv).slice(2); svg.appendChild(tx); });
    return svg;
  }
  function project(pts, months) {
    var recent = pts.filter(function (p) { return p[0] >= pts[pts.length - 1][0] - 730 * 864e5; }), f = linFit(recent); if (!f) return [];
    var last = pts[pts.length - 1][0]; return [[last, f.a + f.b * last], [last + months * 30.4 * 864e5, f.a + f.b * (last + months * 30.4 * 864e5)]];
  }
  function mod(title, right, body, cls) { return h("section", {class: "hp-mod hh-mod " + (cls || "")}, h("div", {class: "hp-mod-title"}, h("span", null, title), right || null), h("div", {class: "hp-mod-body"}, body)); }
  function tag(sample) { return sample ? h("span", {class: "hh-sample"}, "Sample data") : null; }
  function loading(k) { return h("div", {class: "hh-empty"}, C[k].progress ? "Reading " + C[k].progress.loaded + " rows…" : "Reading…"); }

  /* ---------- modules ---------- */
  function heart() {
    var D = data("monthly"); if (!D) return mod("Heart", null, loading("monthly"), "hh-heart");
    var rhr = [], hrv = [];
    D.rows.forEach(function (r) { var m = /^(\d{4})-(\d{2})/.exec(String(r.month || "")); if (!m) return; var t = new Date(+m[1], +m[2] - 1, 15).getTime(); var a = num(r.rhr_avg), b = num(r.hrv_sdnn_avg); if (a != null) rhr.push([t, a]); if (b != null) hrv.push([t, b]); });
    var pr = rhr.length ? project(rhr, 6) : [], pv = hrv.length ? project(hrv, 6) : [];
    var lastR = rhr[rhr.length - 1], firstR = rhr[0], lastV = hrv[hrv.length - 1];
    var legend = h("div", {class: "hh-legend"},
      h("span", null, h("i", {style: "background:#e06c75"}), "Resting heart rate", h("b", null, lastR ? Math.round(lastR[1]) + " bpm" : "—")),
      h("span", null, h("i", {style: "background:#6bbf59"}), "HRV", h("b", null, lastV ? Math.round(lastV[1]) + " ms" : "—")),
      h("span", null, h("i", {class: "dash"}), "6-month projection"));
    var note = firstR && lastR ? "Resting heart rate went from " + Math.round(firstR[1]) + " to " + Math.round(lastR[1]) + " bpm since " + new Date(firstR[0]).getFullYear() + (pr.length ? ", heading to about " + Math.round(pr[1][1]) + " by " + new Date(pr[1][0]).toLocaleDateString("en-US", {month: "short", year: "numeric"}) : "") + "." : "";
    return mod("Heart", tag(D.sample), h("div", {class: "hh-col"}, legend,
      h("div", {class: "hh-two"}, lineChart([{pts: rhr, proj: pr, color: "#e06c75"}], {h: 150}), lineChart([{pts: hrv, proj: pv, color: "#6bbf59"}], {h: 150})),
      h("small", {class: "hh-note"}, note)), "hh-heart");
  }

  function yearStrips(list, valueOf, color, onPick, opt) {
    var byYear = {};
    list.forEach(function (r) { var k = dkey(r._k); if (!k) return; var v = valueOf(r); if (v == null) return; (byYear[k.slice(0, 4)] = byYear[k.slice(0, 4)] || {})[k] = {v: v, r: r}; });
    var years = Object.keys(byYear).sort().reverse(), mx = opt.max;
    return h("div", {class: "hh-strips"}, years.map(function (y) {
      var cells = [], start = new Date(+y, 0, 1), n = 0, sum = 0;
      for (var d = new Date(start); d.getFullYear() === +y; d.setDate(d.getDate() + 1)) {
        var k = dkey(d), o = byYear[y][k];
        if (o) { n++; sum += o.v; }
        cells.push(h("i", {class: "hh-cell" + (o ? "" : " nil") + (onPick && ST.night === k ? " sel" : ""), title: k + (o ? " · " + opt.fmt(o.v) : " · no data"),
          style: o ? "background:color-mix(in srgb," + color + " " + Math.round(18 + 82 * Math.max(0, Math.min(1, (o.v - opt.min) / (mx - opt.min)))) + "%,transparent)" : null,
          onclick: o && onPick ? (function (oo, kk) { return function (e) { e.stopPropagation(); onPick(oo.r, kk); }; })(o, k) : null}));
      }
      return h("div", {class: "hh-strip"}, h("span", {class: "hh-y"}, y), h("div", {class: "hh-cells"}, cells), h("b", {class: "hh-avg"}, n ? opt.fmt(sum / n) : "—"));
    }));
  }

  function sleep(rerender) {
    var D = data("nights"); if (!D) return mod("Sleep", null, loading("nights"), "hh-sleep");
    var list = D.rows.filter(function (r) { return String(r.type || "long_sleep") !== "inbed_only" && num(r.asleep_min) != null; }).map(function (r) { r._k = r.night_of; return r; });
    var sel = list.filter(function (r) { return dkey(r.night_of) === ST.night; })[0];
    var detail = sel ? h("div", {class: "hh-detail"}, h("b", null, new Date(dkey(sel.night_of) + "T12:00").toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric", year: "numeric"})),
      h("span", null, hm(num(sel.asleep_min)) + " asleep"), sel.bed_at ? h("span", null, "bed " + String(sel.bed_at).replace(/^.*T/, "").slice(0, 5)) : null, sel.wake_at ? h("span", null, "up " + String(sel.wake_at).replace(/^.*T/, "").slice(0, 5)) : null,
      num(sel.deep_min) != null ? h("span", null, "deep " + hm(num(sel.deep_min))) : null, num(sel.rem_min) != null ? h("span", null, "REM " + hm(num(sel.rem_min))) : null, sel.primary_source ? h("span", {class: "src"}, sel.primary_source) : null)
      : h("div", {class: "hh-detail muted"}, "Click any night for bedtime, wake time and sleep stages. Darker = more sleep. Right column = yearly average.");
    return mod("Sleep", h("span", {class: "hh-r"}, tag(D.sample), list.length + " measured nights"), h("div", {class: "hh-col"},
      yearStrips(list, function (r) { return num(r.asleep_min); }, "#8d6fd1", function (r, k) { ST.night = k; rerender(); }, {min: 300, max: 510, fmt: hm}), detail), "hh-sleep");
  }

  function activity() {
    var D = data("daily"); if (!D) return mod("Activity", null, loading("daily"), "hh-act");
    var list = D.rows.map(function (r) { r._k = r.date; return r; });
    return mod("Activity", h("span", {class: "hh-r"}, tag(D.sample), "steps per day"), h("div", {class: "hh-col"},
      yearStrips(list, function (r) { return num(r.steps); }, "#4fbfb0", null, {min: 2000, max: 15000, fmt: function (v) { return Math.round(v).toLocaleString("en-US"); }}),
      h("small", {class: "hh-note"}, "One square per day, darker = more steps. Right column = average on days with data.")), "hh-act");
  }

  function strength(rerender) {
    var D = data("lifts"); if (!D) return mod("Strength", null, loading("lifts"), "hh-str");
    var best = {}, count = {};
    D.rows.forEach(function (r) { var e = num(r.e1rm_lb), ex = r.exercise, k = dkey(r.date); if (!ex || e == null || !k) return; count[ex] = (count[ex] || 0) + 1; var kk = ex + "|" + k; if (!best[kk] || e > best[kk]) best[kk] = e; });
    var top = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; }).slice(0, 6);
    if (!top.length) return mod("Strength", tag(D.sample), h("div", {class: "hh-empty"}, "No lifts with an estimated 1RM yet"), "hh-str");
    if (!ST.lift || top.indexOf(ST.lift) < 0) ST.lift = top[0];
    var pts = Object.keys(best).filter(function (k) { return k.indexOf(ST.lift + "|") === 0; }).map(function (k) { return [new Date(k.split("|")[1] + "T12:00").getTime(), best[k]]; }).sort(function (a, b) { return a[0] - b[0]; });
    var pr = pts.reduce(function (m, p) { return !m || p[1] > m[1] ? p : m; }, null), proj = pts.length > 5 ? project(pts, 6) : [];
    var chips = h("div", {class: "hh-chips"}, top.map(function (ex) { return h("button", {type: "button", class: "hh-chip" + (ex === ST.lift ? " on" : ""), onclick: function () { ST.lift = ex; rerender(); }}, ex); }));
    return mod("Strength", h("span", {class: "hh-r"}, tag(D.sample), "best estimated 1RM per session"), h("div", {class: "hh-col"}, chips,
      lineChart([{pts: pts, proj: proj, color: "#e0b23e"}], {h: 160}),
      h("div", {class: "hh-facts"}, h("span", null, "Best ", h("b", null, pr ? Math.round(pr[1]) + " lb" : "—"), pr ? " on " + new Date(pr[0]).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) : ""),
        h("span", null, "Sessions ", h("b", null, String(pts.length))), proj.length ? h("span", null, "Trend in 6 months ", h("b", null, Math.round(proj[1][1]) + " lb")) : null)), "hh-str");
  }

  function mix() {
    var D = data("lifts"); if (!D) return mod("Training mix", null, loading("lifts"), "hh-mix");
    var CATS = ["Chest", "Back", "Legs", "Shoulders", "Biceps", "Triceps", "Abs", "Cardio"], COL = ["#5b9bd5", "#6bbf59", "#e0b23e", "#d583c9", "#4fbfb0", "#d98c5f", "#8d6fd1", "#e06c75"], by = {};
    D.rows.forEach(function (r) { var k = dkey(r.date), c = r.category; if (!k || !c) return; var y = k.slice(0, 4); by[y] = by[y] || {}; by[y][c] = (by[y][c] || 0) + 1; });
    var years = Object.keys(by).sort(), mx = Math.max.apply(null, years.map(function (y) { return Object.keys(by[y]).reduce(function (a, c) { return a + by[y][c]; }, 0); }).concat([1]));
    return mod("Training mix", tag(D.sample), h("div", {class: "hh-col"},
      h("div", {class: "hh-bars"}, years.map(function (y) {
        var tot = Object.keys(by[y]).reduce(function (a, c) { return a + by[y][c]; }, 0);
        return h("div", {class: "hh-bar"}, h("div", {class: "hh-stack", style: "height:" + (tot / mx * 100) + "%", title: y + ": " + tot + " sets"}, CATS.map(function (c, i) { return by[y][c] ? h("i", {style: "flex:" + by[y][c] + ";background:" + COL[i], title: c + " " + by[y][c]}) : null; })), h("span", null, "'" + y.slice(2)), h("small", null, tot.toLocaleString("en-US")));
      })),
      h("div", {class: "hh-legend wrap"}, CATS.map(function (c, i) { return h("span", null, h("i", {style: "background:" + COL[i]}), c); }))), "hh-mix");
  }

  /* Build progress (Dec 1, JD: a progress bar for how much is left before History is live, not just loaded).
     Each of the four tabs is worth 25%: 15% once it holds real rows, the other 10% once its newest row is
     inside its refresh window, so the bar only reaches 100% when everything is both filled in and still
     being fed. Dates are the newest row in the tab, shown absolute. */
  var FEEDS = [["daily", "Activity", "date", 3], ["nights", "Sleep", "night_of", 3], ["lifts", "Strength", "date", 7], ["monthly", "Heart", "month", 40]];
  function newest(k, field) {
    var r = rows(k); if (!r) return null; var best = null;
    r.forEach(function (o) { var d = dkey(String(o[field] || "").length === 7 ? o[field] + "-28" : o[field]); if (d && (!best || d > best)) best = d; });
    return best;
  }
  function buildBar() {
    var pct = 0, items = FEEDS.map(function (f) {
      var c = C[f[0]], last = newest(f[0], f[2]), state;
      if (!c.rows && !c.err) state = "read";
      else if (!last) state = "empty";
      else { var age = (Date.now() - new Date(last + "T12:00").getTime()) / 864e5; state = age <= f[3] ? "live" : "stale"; pct += 15 + (state === "live" ? 10 : 0); if (state === "stale") pct += 0; }
      var lbl = {read: "Reading", empty: "Not loaded yet", stale: "Loaded, last row " + (last ? new Date(last + "T12:00").toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) : "") + ", no longer updating", live: "Live, last row " + (last ? new Date(last + "T12:00").toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) : "")}[state];
      return h("li", {class: "hh-pg-" + state}, h("i"), h("b", null, f[1]), h("span", null, lbl));
    });
    pct = Math.round(pct);
    return h("div", {class: "hh-prog"}, h("div", {class: "hh-prog-top"}, h("b", null, pct >= 100 ? "History is live" : "History is a work in progress"),
      h("span", null, pct + "% built · loaded = 15 points per tab, still updating = 10 more")),
      h("div", {class: "hh-prog-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct)}, h("i", {style: "width:" + pct + "%"})),
      h("ul", {class: "hh-prog-list"}, items));
  }

  CC.views.HealthHistory = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas hh"});
    var banner = h("div", {class: "hh-banner"});
    var grid = h("div", {class: "hh-grid"});
    page.appendChild(h("div", {class: "hp-head", "aria-label": "Health history"}, h("button", {type: "button", class: "hp-next", onclick: function () { api.go("health"); }}, "← Health")));
    page.appendChild(banner); page.appendChild(grid);
    function paint() {
      grid.innerHTML = "";
      [heart(), sleep(paint), strength(paint), activity(), mix()].forEach(function (m) { grid.appendChild(m); });
      var anySample = Object.keys(TABS).some(function (k) { return k !== "workouts" && (C[k].err || (C[k].rows && !C[k].rows.length)); });
      banner.innerHTML = ""; banner.appendChild(buildBar()); if (anySample) banner.appendChild(h("div", null, h("b", null, "Sample data."), " Your real history appears here as soon as Luna finishes loading the Apple Health export and FitNotes into the Health History sheet."));
    }
    paint();
    Object.keys(TABS).forEach(function (k) {
      if (k === "workouts") return;
      if (!C[k].rows && !C[k].loading && !C[k].err && CC.fetchSheetPaginated) CC.fetchSheetPaginated({sheetId: HH, gid: TABS[k], cap: 12000, cache: C[k], onDone: paint, sheetsUrl: sheetsUrl(api), errLabel: "Could not load Health History " + k, onProgress: function (l, t) { C[k].progress = {loaded: l, total: t}; }});
    });
    return page;
  };
})();
