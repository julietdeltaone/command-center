/* Health: Food section (Dec 1 cards from Luna's handoffs muse-msg-432 and 433; Dec 3 own section, JD).
   Reads the private Health Data workbook's Food Log tab through the keyed sheet reader at run time, so no
   food or weight data sits in this public repo. Luna writes the tab as JD sends label photos.
     Food log columns: date, time, item, calories, protein_g, carbs_g, fat_g
       date comes back as text ("2026-12-03"), a real date (ISO string or sheet serial) or m/d/yyyy:
       every form is read, so rows Luna logs as real dates are never dropped (the Dec 3 day-total lag).
       time is text like "~12:46 PM"; rows without a time count toward the day but not the hourly lines.
       "Day total" rows are skipped (we add the items ourselves).
     Weight plan block (columns I to K, same tab): label / value / date, for example
       Start weight | 184-186 lb | Nov 30, 2026      Goal weight | 175 lb      Pace | ~1 lb per week
       Target date | ~mid-Feb 2027      Daily calorie budget | 2200      Protein target | 150 g+
     A "Current weight" row (value like "183.4 lb", date in the next cell) moves the weight marker.
   Dec 3 (JD): the food cards leave the Health grid and become their own section under it. The big card
   plots calories so far by clock time for today against each earlier day and their average, so "by
   1 PM, am I ahead of or behind yesterday?" is one look. Hovering the chart moves the "By this time"
   card to that time. Blank = no data, never drawn as zero. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  var HD = "1f1EsQ-qwlJ4U_e7Qv77mUuQfaFov4Ye4rquoGlX6k9w", GID = "778824896";
  var C = {rows: null, err: null, loading: false, cbs: []}, ST = {day: null, span: 7, at: null};
  var NS = "http://www.w3.org/2000/svg";
  var COL = {today: "var(--accent)", yest: "var(--cyan)", avg: "var(--amber)", old: "var(--muted)", p: "var(--green)", c: "#3bdcff", f: "#ff9f5a"};
  function h(tag, props) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) { var v = props[k]; if (k === "class") e.className = v; else if (k === "style") e.setAttribute("style", v); else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); });
    Array.prototype.slice.call(arguments, 2).forEach(function add(c) { if (c == null || c === false) return; if (Array.isArray(c)) return c.forEach(add); e.appendChild(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  }
  function s(t, a, txt) { var e = document.createElementNS(NS, t); for (var k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; }
  function num(v) { if (v == null || v === "") return null; if (typeof v === "number") return v; var m = /-?\d[\d,]*\.?\d*/.exec(String(v)); if (!m) return null; var n = parseFloat(m[0].replace(/,/g, "")); return isNaN(n) ? null : n; }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function keyOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  /* Any date form the reader may hand back -> local "yyyy-mm-dd". */
  function dayKey(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number" || /^\d{5}(\.\d+)?$/.test(String(v).trim())) { var n = +v; if (n > 20000 && n < 80000) return keyOf(new Date(1899, 11, 30 + Math.floor(n))); return null; }
    var x = String(v).trim(), m = /^(\d{4})-(\d{2})-(\d{2})(.*)$/.exec(x);
    if (m) { if (/T\d.*(Z|[+-]\d\d:?\d\d)$/.test(m[4])) { var d = new Date(x); if (!isNaN(d)) return keyOf(d); } return m[1] + "-" + m[2] + "-" + m[3]; }
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(x); if (m) return m[3] + "-" + pad(+m[1]) + "-" + pad(+m[2]);
    if (/\d{4}/.test(x)) { var t = Date.parse(x); if (!isNaN(t)) return keyOf(new Date(t)); }
    return null;
  }
  function keyMs(k) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(k); return new Date(+m[1], +m[2] - 1, +m[3]).getTime(); }
  /* "~6:57 AM", "18:30", or a time-only date value -> minutes after midnight. */
  function minOf(v) {
    if (v == null || v === "") return null;
    var x = String(v).trim(), m = /(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)?/.exec(x);
    if (/^\d{4}-\d{2}-\d{2}T/.test(x)) { var d = new Date(x); if (!isNaN(d)) return d.getHours() * 60 + d.getMinutes(); }
    if (m) { var hh = +m[1] % 24; if (m[3]) hh = (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0); return hh * 60 + +m[2]; }
    m = /^(\d{1,2})\s*(AM|PM)$/i.exec(x); if (m) return ((+m[1] % 12) + (/pm/i.test(m[2]) ? 12 : 0)) * 60;
    if (typeof v === "number" && v >= 0 && v < 1) return Math.round(v * 1440);
    return null;
  }
  function clock(min, short) { var hh = Math.floor(min / 60) % 24, mm = Math.round(min % 60), ap = hh < 12 ? "AM" : "PM", h12 = hh % 12 || 12; return short && !mm ? h12 + " " + ap : h12 + ":" + pad(mm) + " " + ap; }
  function fmt(n) { return Math.round(n).toLocaleString("en-US"); }
  function fmtDay(t, opt) { return new Date(t).toLocaleDateString("en-US", opt || {weekday: "short", month: "short", day: "numeric", year: "numeric"}); }
  function nowMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function todayKey() { return keyOf(new Date()); }

  /* Extra nutrients (Dec 9, JD): optional columns M onward of the Food Log tab, found by header name so the
     order never matters. Blank = not logged, never zero. Until a column is filled, three are read from the item text so past days already show:
     creatine grams ("Creatine monohydrate (2 scoops, 10g)"), caffeine mg ("160 mg caffeine"), and fiber for the
     psyllium husk row (4 g, the label value). Everything else stays blank until the column has it. */
  var NUTS = [
    {k: "fiber", col: "fiber_g", l: "Fiber", u: "g", goal: 30, dir: 1, c: "#7bd88f", fromText: function (t) { return /psyllium/i.test(t) ? 4 : null; }},
    {k: "sugar", col: "sugar_g", l: "Sugar", u: "g", goal: 36, dir: -1, c: "#ff7aa8"},
    {k: "creatine", col: "creatine_g", l: "Creatine", u: "g", goal: 5, dir: 1, c: "#b18cff", fromText: function (t) { if (!/creatine/i.test(t)) return null; var m = /(\d+(?:\.\d+)?)\s*g\b/i.exec(t); return m ? +m[1] : null; }},
    {k: "caffeine", col: "caffeine_mg", l: "Caffeine", u: "mg", goal: 400, dir: -1, c: "#ffb454", fromText: function (t) { var m = /(\d+)\s*mg(?:\s+of)?\s+caffeine/i.exec(t) || /caffeine\s*(\d+)\s*mg/i.exec(t); return m ? +m[1] : null; }},
    {k: "sodium", col: "sodium_mg", l: "Sodium", u: "mg", goal: 2300, dir: -1, c: "#6fb7ff"},
    {k: "water", col: "water_oz", l: "Water", u: "oz", goal: 100, dir: 1, c: "#3bdcff"}
  ];
  function load(api, cb) {
    if (C.rows || C.err) { cb(); return; } C.cbs.push(cb); if (C.loading) return; C.loading = true;
    var su = sheetsUrl(api), LS = CC.loadStats; if (LS) LS.started++;
    function done() { C.loading = false; if (LS) LS.done++; var q = C.cbs; C.cbs = []; q.forEach(function (f) { try { f(); } catch (e) { console.warn("[food]", e); } }); }
    if (!su) { C.err = "Not connected"; done(); return; }
    var url = function (from) { return su + (su.indexOf("?") > -1 ? "&" : "?") + "fn=tab&id=" + HD + "&tab=" + GID + "&from=" + from + "&n=500"; };
    var get = function (from) { return fetch(url(from)).then(function (r) { return r.json(); }).then(function (j) { if (!j || j.ok === false) throw new Error((j && j.error) || "read failed"); return j; }); };
    /* page through every row, so the log never silently stops at the first 500 */
    get(0).then(function (j) {
      var rows = j.rows || [], total = Math.min(j.total || rows.length, 5000), offs = [];
      C.header = j.header || [];
      for (var f = 500; f < total && rows.length >= 500; f += 500) offs.push(f);
      return Promise.all(offs.map(get)).then(function (more) { more.forEach(function (p) { rows = rows.concat(p.rows || []); }); C.rows = rows; C.all = [C.header].concat(rows); if (CC.noteSheetRead) try { CC.noteSheetRead(HD, GID, C.header, rows, Date.now(), "fresh", "Food Log"); } catch (e) {} });
    }).catch(function (e) { C.err = String(e && e.message || e); }).then(done);
  }

  /* parse the food rows and the plan block out of the raw grid */
  var MEMO = {src: null, m: null};
  function model() {
    if (MEMO.src === C.all && MEMO.m) return MEMO.m;
    var by = {}, plan = {}, last = null, XC = {};
    var hdr = (C.all && C.all[0]) || []; NUTS.forEach(function (n) { hdr.forEach(function (name, ci) { if (String(name).trim().toLowerCase() === n.col) XC[n.k] = ci; }); });
    (C.all || []).forEach(function (r, i) {
      var k = i > 0 ? dayKey(r[0]) : null, item = String(r[2] || "").trim();
      if (k && item && !/day total/i.test(item)) {
        var d = by[k] || (by[k] = {k: k, t: keyMs(k), items: [], cal: 0, p: 0, c: 0, f: 0, untimed: 0, x: {}});
        var o = {time: String(r[1] || ""), min: minOf(r[1]), item: item, cal: num(r[3]) || 0, p: num(r[4]) || 0, c: num(r[5]) || 0, f: num(r[6]) || 0, x: {}};
        NUTS.forEach(function (n) { var ci = XC[n.k], v = ci != null ? num(r[ci]) : null; if (v == null && n.fromText) v = n.fromText(item); if (v != null) { o.x[n.k] = v; d.x[n.k] = (d.x[n.k] || 0) + v; } });
        d.items.push(o); d.cal += o.cal; d.p += o.p; d.c += o.c; d.f += o.f; if (o.min == null) d.untimed += o.cal;
      }
      var lab = String(r[8] || "").trim().toLowerCase(); if (lab && lab !== "weight plan") plan[lab] = {v: String(r[9] || ""), d: String(r[10] || "")};
    });
    Object.keys(by).forEach(function (k) {
      var d = by[k]; d.items.sort(function (a, b) { return (a.min == null ? 1e4 : a.min) - (b.min == null ? 1e4 : b.min); });
      var timed = d.items.filter(function (o) { return o.min != null; });
      d.first = timed.length ? timed[0].min : null; d.last = timed.length ? timed[timed.length - 1].min : null;
      if (!last || k > last.k) last = d;
    });
    var budget = num((plan["daily calorie budget"] || {}).v) || 2200, ptarget = num((plan["protein target"] || {}).v) || 150;
    MEMO.src = C.all; MEMO.m = {days: by, keys: Object.keys(by).sort(), plan: plan, budget: budget, ptarget: ptarget, last: last};
    return MEMO.m;
  }
  /* calories eaten up to and including clock minute m on day d (untimed rows left out) */
  function cumAt(d, m) { var t = 0; if (!d) return 0; d.items.forEach(function (o) { if (o.min != null && o.min <= m) t += o.cal; }); return t; }
  /* days to compare: today (even if nothing is logged yet) + up to n earlier days that have rows */
  function compareSet(M, n) {
    var tk = todayKey(), prev = M.keys.filter(function (k) { return k < tk; }).slice(-n).reverse();
    return {today: M.days[tk] || {k: tk, t: keyMs(tk), items: [], cal: 0, p: 0, c: 0, f: 0, untimed: 0, first: null, last: null, empty: true}, prev: prev.map(function (k) { return M.days[k]; })};
  }
  function dayName(d, i) { if (i === 0) return "Yesterday"; var ago = Math.round((keyMs(todayKey()) - d.t) / 864e5); return ago < 7 ? fmtDay(d.t, {weekday: "long"}) : fmtDay(d.t, {month: "short", day: "numeric"}); }

  function card(title, right, body, cls) {
    return h("section", {class: "hc hx " + (cls || "")}, h("div", {class: "hc-h"}, h("h3", null, title), right ? h("span", {class: "hc-r"}, right) : null), h("div", {class: "hc-b"}, body));
  }
  function wait(what) { return h("div", {class: "hc-empty"}, C.err ? "Couldn't read " + what + ": " + C.err : "Reading " + what + "…"); }
  function ring(pct, col, label, sub) {
    var R = 38, L = 2 * Math.PI * R, p = Math.max(0, Math.min(1, pct || 0)), svg = s("svg", {viewBox: "0 0 100 100", class: "fd-ring", "aria-hidden": "true"});
    svg.appendChild(s("circle", {cx: 50, cy: 50, r: R, fill: "none", stroke: col, "stroke-opacity": ".18", "stroke-width": 10}));
    svg.appendChild(s("circle", {cx: 50, cy: 50, r: R, fill: "none", stroke: col, "stroke-width": 10, "stroke-linecap": "round", "stroke-dasharray": (L * p).toFixed(1) + " " + L.toFixed(1), transform: "rotate(-90 50 50)"}));
    return h("div", {class: "fd-ringbox"}, svg, h("div", {class: "fd-ringl"}, h("b", null, label), h("small", null, sub)));
  }
  function meter(pct, col) { return h("em", {class: "hmx-meter", style: "--c:" + col, "aria-hidden": "true"}, h("i", {style: "width:" + Math.round(Math.max(0, Math.min(1, pct)) * 100) + "%"})); }
  function seg(opts, cur, onPick) {
    return h("span", {class: "hx-seg", role: "group"}, opts.map(function (o) { return h("button", {type: "button", class: o[0] === cur ? "on" : "", "aria-pressed": o[0] === cur ? "true" : "false", onclick: function () { onPick(o[0]); }}, o[1]); }));
  }
  /* draw into the card's real pixel size, and again when it resizes */
  function sized(host, draw) {
    var last = "";
    function go() { var w = host.clientWidth, hh = host.clientHeight; if (w < 40 || hh < 40) return; var k = w + "x" + hh; if (k === last) return; last = k; draw(w, hh); }
    if (window.ResizeObserver) new ResizeObserver(go).observe(host);
    requestAnimationFrame(go);
    return function () { last = ""; go(); };
  }

  /* ---------- 1. Calories through the day (the big one) ---------- */
  var SUBS = [];
  function tell() { SUBS.forEach(function (f) { try { f(); } catch (e) {} }); }
  function hourlyCard(api) {
    var plot = h("div", {class: "fd-plot"}), leg = h("div", {class: "fd-leg"}), right = h("span", {class: "fd-hr"});
    var body = h("div", {class: "hx-col"}, plot, leg), el = card("Calories through the day", right, body, "fd-card fd-hourly");
    var redraw = null;
    function paint() {
      right.innerHTML = "";
      right.appendChild(seg([[7, "7 days"], [14, "14 days"], [30, "30 days"]], ST.span, function (v) { ST.span = v; paint(); tell(); }));
      if (!C.rows) { plot.innerHTML = ""; plot.appendChild(wait("the food log")); leg.innerHTML = ""; return; }
      if (!redraw) redraw = sized(plot, draw); else redraw();
      leg.innerHTML = "";
      var M = model(), S = compareSet(M, ST.span);
      [["Today", COL.today, "fd-sw-l"], S.prev[0] ? ["Yesterday", COL.yest, "fd-sw-l"] : null, S.prev.length > 1 ? ["Earlier days", COL.old, "fd-sw-l thin"] : null,
        S.prev.length ? ["Average of the last " + S.prev.length + " day" + (S.prev.length > 1 ? "s" : ""), COL.avg, "fd-sw-l dash"] : null, ["Daily budget", "var(--red)", "fd-sw-l dash"]].forEach(function (x) {
        if (x) leg.appendChild(h("span", null, h("i", {class: x[2], style: "--c:" + x[1]}), x[0]));
      });
      if (!S.prev.length) leg.appendChild(h("span", {class: "fd-note"}, "Earlier days show up here as they are logged"));
    }
    function draw(W, H) {
      plot.innerHTML = "";
      var M = model(), S = compareSet(M, ST.span), isToday = true, now = nowMin();
      var all = S.prev.concat(S.today.empty ? [] : [S.today]);
      var firsts = all.map(function (d) { return d.first; }).filter(function (x) { return x != null; });
      var x0 = Math.min(5 * 60, firsts.length ? Math.floor(Math.min.apply(null, firsts) / 60) * 60 : 300), x1 = 24 * 60;
      var top = Math.max(M.budget, Math.max.apply(null, all.map(function (d) { return d.cal - d.untimed; }).concat([0])));
      var step = top > 3200 ? 1000 : 500, yMax = Math.ceil(top * 1.06 / step) * step;
      var P = {l: 44, r: 12, t: 10, b: 24}, iw = W - P.l - P.r, ih = H - P.t - P.b;
      var X = function (m) { return P.l + (Math.max(x0, Math.min(x1, m)) - x0) / (x1 - x0) * iw; }, Y = function (v) { return P.t + ih - v / yMax * ih; };
      var svg = s("svg", {width: W, height: H, viewBox: "0 0 " + W + " " + H, class: "fd-svg", role: "img", "aria-label": "Calories eaten so far by time of day, today against earlier days"});
      for (var v = 0; v <= yMax; v += step) {
        svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), class: "fd-grid"}));
        svg.appendChild(s("text", {x: P.l - 6, y: Y(v) + 3.5, "text-anchor": "end", class: "fd-ax"}, v ? (v >= 1000 ? (v / 1000) + "k" : v) : "0"));
      }
      var tk3 = iw < 520 ? 360 : 180;
      for (var m = Math.ceil(x0 / tk3) * tk3; m <= x1; m += tk3) {
        svg.appendChild(s("line", {x1: X(m), x2: X(m), y1: P.t, y2: P.t + ih, class: "fd-grid v"}));
        svg.appendChild(s("text", {x: X(m), y: H - 6, "text-anchor": m === x1 ? "end" : "middle", class: "fd-ax"}, m === x1 ? "12 AM" : clock(m, true)));
      }
      /* budget */
      svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(M.budget), y2: Y(M.budget), class: "fd-budget"}));
      svg.appendChild(s("text", {x: W - P.r - 2, y: Y(M.budget) - 5, "text-anchor": "end", class: "fd-ax bud"}, "budget " + fmt(M.budget)));
      function path(d, endMin) {
        var pts = [[x0, 0]], run = 0;
        d.items.forEach(function (o) { if (o.min == null || o.min > endMin) return; pts.push([o.min, run]); run += o.cal; pts.push([o.min, run]); });
        pts.push([endMin, run]);
        return pts.map(function (p, i) { return (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1); }).join(" ");
      }
      /* earlier days, oldest first so yesterday sits on top */
      S.prev.slice().reverse().forEach(function (d) {
        var yest = d === S.prev[0];
        svg.appendChild(s("path", {d: path(d, x1), class: "fd-line " + (yest ? "yest" : "old"), style: "--c:" + (yest ? COL.yest : COL.old)}));
      });
      /* average of earlier days, every 15 minutes */
      if (S.prev.length > 1) {
        var ap = [];
        for (var mm = x0; mm <= x1; mm += 15) ap.push((ap.length ? "L" : "M") + X(mm).toFixed(1) + " " + Y(S.prev.reduce(function (a, d) { return a + cumAt(d, mm); }, 0) / S.prev.length).toFixed(1));
        svg.appendChild(s("path", {d: ap.join(" "), class: "fd-line avg", style: "--c:" + COL.avg}));
      }
      /* today, up to now */
      var end = isToday ? Math.max(x0, now) : x1, tp = path(S.today, end);
      svg.appendChild(s("path", {d: tp + " L" + X(end).toFixed(1) + " " + Y(0) + " L" + X(x0) + " " + Y(0) + " Z", class: "fd-area"}));
      svg.appendChild(s("path", {d: tp, class: "fd-line today", style: "--c:" + COL.today}));
      svg.appendChild(s("line", {x1: X(now), x2: X(now), y1: P.t, y2: P.t + ih, class: "fd-now"}));
      svg.appendChild(s("circle", {cx: X(end), cy: Y(cumAt(S.today, end)), r: 4.5, class: "fd-dot"}));
      svg.appendChild(s("text", {x: X(now) + (X(now) > W - 70 ? -5 : 5), y: P.t + 10, "text-anchor": X(now) > W - 70 ? "end" : "start", class: "fd-ax now"}, "now " + clock(now)));
      /* hover: crosshair + readout; moves the "By this time" card too */
      var cross = s("line", {y1: P.t, y2: P.t + ih, class: "fd-cross", visibility: "hidden"}), dots = s("g", {visibility: "hidden"});
      svg.appendChild(cross); svg.appendChild(dots);
      var hit = s("rect", {x: P.l, y: P.t, width: iw, height: ih, fill: "transparent", style: "cursor:crosshair"});
      svg.appendChild(hit);
      var tip = h("div", {class: "fd-tip"});
      function at(evt) {
        var r = svg.getBoundingClientRect(), px = (evt.touches ? evt.touches[0].clientX : evt.clientX) - r.left;
        var mn = Math.round((x0 + (px - P.l) / iw * (x1 - x0)) / 5) * 5; mn = Math.max(x0, Math.min(x1, mn));
        cross.setAttribute("x1", X(mn)); cross.setAttribute("x2", X(mn)); cross.setAttribute("visibility", "visible");
        dots.innerHTML = ""; dots.setAttribute("visibility", "visible");
        var rows = [];
        if (mn <= now) { var tv = cumAt(S.today, mn); rows.push(["Today", tv, COL.today]); dots.appendChild(s("circle", {cx: X(mn), cy: Y(tv), r: 4, class: "fd-hd", style: "--c:" + COL.today})); }
        S.prev.forEach(function (d, i) { if (i > 3) return; var v2 = cumAt(d, mn); rows.push([dayName(d, i), v2, i ? COL.old : COL.yest]); if (i === 0) dots.appendChild(s("circle", {cx: X(mn), cy: Y(v2), r: 3.5, class: "fd-hd", style: "--c:" + COL.yest})); });
        if (S.prev.length > 1) rows.push(["Average", S.prev.reduce(function (a, d) { return a + cumAt(d, mn); }, 0) / S.prev.length, COL.avg]);
        tip.innerHTML = "";
        tip.appendChild(h("b", null, "By " + clock(mn)));
        rows.forEach(function (rw) { tip.appendChild(h("div", null, h("i", {style: "background:" + rw[2]}), h("span", null, rw[0]), h("em", null, fmt(rw[1])))); });
        tip.style.left = Math.min(W - 170, Math.max(0, X(mn) + 12)) + "px"; tip.style.opacity = "1";
        if (X(mn) + 182 > W) tip.style.left = Math.max(0, X(mn) - 172) + "px";
        if (ST.at !== mn) { ST.at = mn; tell(); }
      }
      function out() { cross.setAttribute("visibility", "hidden"); dots.setAttribute("visibility", "hidden"); tip.style.opacity = "0"; if (ST.at != null) { ST.at = null; tell(); } }
      hit.addEventListener("mousemove", at); hit.addEventListener("touchmove", at, {passive: true}); hit.addEventListener("touchstart", at, {passive: true});
      hit.addEventListener("mouseleave", out); hit.addEventListener("touchend", function () { setTimeout(out, 1600); });
      plot.appendChild(svg); plot.appendChild(tip);
    }
    el._paint = paint; return el;
  }

  /* ---------- 2. By this time: today against each earlier day at the same clock time ---------- */
  function byTimeCard(api) {
    var body = h("div", {class: "hx-col fd-bt"}), right = h("span", {class: "fd-clock"}), el = card("By this time", right, body, "fd-card fd-bytime");
    function paint() {
      body.innerHTML = ""; right.innerHTML = "";
      if (!C.rows) { body.appendChild(wait("the food log")); return; }
      var M = model(), S = compareSet(M, ST.span), now = nowMin(), mn = ST.at != null ? ST.at : now, live = ST.at == null;
      right.appendChild(h("span", {class: "fd-clk" + (live ? " live" : "")}, h("i", {"aria-hidden": "true"}), live ? "Now, " + clock(mn) : clock(mn)));
      var tv = mn <= now ? cumAt(S.today, mn) : null;
      var prev = S.prev.slice(0, 6).map(function (d, i) { return {n: dayName(d, i), v: cumAt(d, mn), full: d.cal, c: i ? COL.old : COL.yest}; });
      var avg = S.prev.length ? S.prev.reduce(function (a, d) { return a + cumAt(d, mn); }, 0) / S.prev.length : null;
      var y = prev[0] ? prev[0].v : null;
      /* verdict tiles: vs yesterday and vs the average */
      function delta(lbl, ref) {
        if (tv == null || ref == null) return h("div", {class: "fd-dt"}, h("span", null, lbl), h("b", {class: "mut"}, tv == null ? "Later today" : "No earlier day"), h("small", null, " "));
        var d = tv - ref, up = d > 0, same = Math.abs(d) < 25;
        return h("div", {class: "fd-dt " + (same ? "" : up ? "up" : "dn")}, h("span", null, lbl),
          h("b", null, s("svg", {class: "fd-arr", viewBox: "0 0 10 10", "aria-hidden": "true"}), same ? "About even" : fmt(Math.abs(d)) + (up ? " more" : " fewer")),
          h("small", null, fmt(tv) + " today, " + fmt(ref) + " then"));
      }
      var tiles = h("div", {class: "fd-dts"}, delta("Vs yesterday", y), delta("Vs average", avg));
      tiles.querySelectorAll(".fd-arr").forEach(function (a) { var up = a.closest(".fd-dt").classList.contains("up"), dn = a.closest(".fd-dt").classList.contains("dn"); a.appendChild(up ? s("path", {d: "M5 1 9 7H1z"}) : dn ? s("path", {d: "M5 9 1 3h8z"}) : s("rect", {x: 1, y: 4, width: 8, height: 2})); });
      body.appendChild(tiles);
      /* ladder: each day's calories by this time (solid) inside its whole-day total (faint) */
      var rows = [{n: "Today", v: tv, full: S.today.cal, c: COL.today, me: true}].concat(prev);
      if (avg != null && S.prev.length > 1) rows.push({n: "Average", v: avg, full: S.prev.reduce(function (a, d) { return a + d.cal; }, 0) / S.prev.length, c: COL.avg, avg: true});
      var max = Math.max(M.budget, Math.max.apply(null, rows.map(function (r) { return Math.max(r.full || 0, r.v || 0); })));
      var lad = h("div", {class: "fd-lad", role: "list"});
      rows.forEach(function (r) {
        lad.appendChild(h("div", {class: "fd-lr" + (r.me ? " me" : "") + (r.avg ? " avgrow" : ""), role: "listitem"},
          h("span", {class: "fd-ln"}, r.n),
          h("span", {class: "fd-lb", style: "--c:" + r.c},
            h("i", {class: "full", style: "width:" + ((r.full || 0) / max * 100).toFixed(1) + "%"}),
            r.v != null ? h("i", {class: "sofar", style: "width:" + (r.v / max * 100).toFixed(1) + "%"}) : null,
            h("i", {class: "bud", style: "left:" + (M.budget / max * 100).toFixed(1) + "%"})),
          h("span", {class: "fd-lv"}, r.v == null ? "—" : fmt(r.v))));
      });
      body.appendChild(lad);
      body.appendChild(h("div", {class: "fd-leg sm"}, h("span", null, h("i", {class: "fd-sw-b"}), "by " + clock(mn, true)), h("span", null, h("i", {class: "fd-sw-b faint"}), "whole day"), h("span", null, h("i", {class: "fd-sw-l", style: "--c:var(--red)"}), "budget")));
    }
    SUBS.push(paint);
    el._paint = paint; return el;
  }

  /* ---------- 3. Food log for one day (rings + macros + entries), day arrows ---------- */
  function foodCard(api) {
    var body = h("div", {class: "fd-hero"}), el = card("Food log", null, body, "fd-card fd-food fd-hero-card");
    function paint() {
      body.innerHTML = "";
      if (!C.rows) { body.appendChild(wait("the food log")); return; }
      var M = model(), keys = M.keys;
      if (!keys.length) { body.appendChild(h("div", {class: "hc-empty"}, "No food logged yet")); return; }
      if (!ST.day || keys.indexOf(ST.day) < 0) ST.day = keys[keys.length - 1];
      var d = M.days[ST.day], budget = M.budget, ptarget = M.ptarget, tk = todayKey();
      /* day tabs: the newest days as calendar chips, each with a fill for how much of the budget was eaten */
      var shown = Math.max(3, Math.min(keys.length, ST.tabs || (window.innerWidth < 600 ? 5 : window.innerWidth < 900 ? 7 : 10))), first = Math.max(0, keys.length - shown - (ST.off || 0)), last = keys.length - (ST.off || 0), vis = keys.slice(first, last);
      var tabs = h("div", {class: "fd-tabs", role: "tablist", "aria-label": "Day"},
        h("button", {type: "button", class: "fd-tab-arrow", "aria-label": "Earlier days", disabled: first <= 0 ? "" : null, onclick: function () { ST.off = Math.min(keys.length - shown, (ST.off || 0) + 3); paint(); }}, "‹"),
        h("div", {class: "fd-tab-row"}, vis.map(function (k) {
          var dd = M.days[k], on = k === ST.day, f = Math.min(1, dd.cal / budget);
          return h("button", {type: "button", role: "tab", class: "fd-tab" + (on ? " on" : "") + (dd.cal > budget ? " over" : ""), "aria-selected": on ? "true" : "false", title: fmtDay(dd.t) + ": " + fmt(dd.cal) + " cal", onclick: function () { ST.day = k; paint(); }},
            h("small", null, k === tk ? "Today" : fmtDay(dd.t, {weekday: "short"})), h("b", null, String(new Date(dd.t).getDate())), h("em", null, h("i", {style: "height:" + Math.round(f * 100) + "%"})));
        })),
        h("button", {type: "button", class: "fd-tab-arrow", "aria-label": "Later days", disabled: (ST.off || 0) <= 0 ? "" : null, onclick: function () { ST.off = Math.max(0, (ST.off || 0) - 3); paint(); }}, "›"));
      body.appendChild(tabs);
      var left = budget - d.cal, over = left < 0;
      body.appendChild(h("div", {class: "fd-top"},
        ring(d.cal / budget, over ? "var(--red)" : "var(--accent)", fmt(d.cal), over ? fmt(-left) + " over budget" : fmt(left) + " left of " + fmt(budget)),
        ring(d.p / ptarget, d.p >= ptarget ? "var(--green)" : "var(--amber)", Math.round(d.p) + " g", "protein, goal " + ptarget + " g+"),
        h("div", {class: "fd-macros"},
          [["Carbs", d.c, COL.c, 250], ["Fat", d.f, COL.f, 80]].map(function (m) { return h("div", null, h("span", null, m[0]), h("b", null, Math.round(m[1]) + " g"), meter(Math.min(1, m[1] / m[3]), m[2])); }))));
      body.appendChild(h("div", {class: "fd-chips"}, NUTS.map(function (n) {
        var v = d.x[n.k], has = v != null;
        return h("div", {class: "fd-chip" + (has ? "" : " off"), style: "--c:" + n.c, title: n.l + (has ? ": " + Math.round(v * 10) / 10 + " " + n.u + " of " + n.goal + " " + n.u : ": not logged this day")},
          h("span", null, n.l), h("b", null, has ? Math.round(v * 10) / 10 + " " + n.u : "—"), meter(has ? v / n.goal : 0, n.c));
      })));
      body.appendChild(h("div", {class: "fd-log", role: "list"}, d.items.map(function (o) {
        var tags = NUTS.filter(function (n) { return o.x[n.k] != null && o.x[n.k] > 0; }).map(function (n) { return h("i", {class: "fd-tag", style: "--c:" + n.c, title: n.l + " " + o.x[n.k] + " " + n.u}, n.l.charAt(0)); });
        return h("div", {class: "fd-row", role: "listitem"}, h("span", {class: "fd-t"}, o.time.replace("~", "")), h("span", {class: "fd-i", title: o.item}, o.item, tags),
          h("span", {class: "fd-c"}, h("em", {class: "fd-cb", style: "width:" + Math.min(40, o.cal / 20).toFixed(0) + "px"}), Math.round(o.cal)), h("span", {class: "fd-p"}, Math.round(o.p) + "g"));
      })));
    }
    el._paint = paint; return el;
  }

  /* ---------- Nutrients: fiber, sugar, creatine, caffeine, sodium, water over the last 14 days ---------- */
  function nutrientsCard(api) {
    var body = h("div", {class: "fd-nut"}), el = card("Fiber, sugar, creatine and more", null, body, "fd-card fd-nutc");
    function paint() {
      body.innerHTML = "";
      if (!C.rows) { body.appendChild(wait("the food log")); return; }
      var M = model(), keys = []; for (var i = 13, t0 = keyMs(todayKey()); i >= 0; i--) keys.push(keyOf(new Date(t0 - i * 864e5 + 12 * 36e5)));
      NUTS.forEach(function (n) {
        var vals = keys.map(function (k) { var d = M.days[k]; return d && d.x[n.k] != null ? d.x[n.k] : null; }), got = vals.filter(function (v) { return v != null; });
        var mx = Math.max.apply(null, got.concat([n.goal])) * 1.1, avg = got.length ? got.reduce(function (a, b) { return a + b; }, 0) / got.length : null;
        var hit = got.filter(function (v) { return n.dir > 0 ? v >= n.goal : v <= n.goal; }).length;
        body.appendChild(h("div", {class: "fd-nrow", style: "--c:" + n.c},
          h("div", {class: "fd-nl"}, h("b", null, n.l), h("small", null, got.length ? "avg " + Math.round(avg * 10) / 10 + " " + n.u + (n.dir > 0 ? " · goal " : " · limit ") + n.goal : "not logged yet")),
          h("div", {class: "fd-nb", role: "img", "aria-label": n.l + " per day, last 14 days"}, vals.map(function (v, j) { return h("i", {class: v == null ? "nil" : (n.dir > 0 ? v >= n.goal : v <= n.goal) ? "ok" : "no", style: v == null ? null : "height:" + Math.max(6, v / mx * 100).toFixed(0) + "%", title: fmtDay(keyMs(keys[j]), {month: "short", day: "numeric"}) + ": " + (v == null ? "not logged" : Math.round(v * 10) / 10 + " " + n.u)}); })),
          h("small", {class: "fd-nh"}, got.length ? hit + "/" + got.length : "")));
      });
    }
    el._paint = paint; return el;
  }

  /* ---------- 4. Daily calories: one bar per day against the budget ---------- */
  function dailyCard(api) {
    var plot = h("div", {class: "fd-plot sm"}), stats = h("div", {class: "fd-mini"}), body = h("div", {class: "hx-col"}, plot, stats), el = card("Daily calories", null, body, "fd-card fd-daily");
    var redraw = null;
    function paint() {
      stats.innerHTML = "";
      if (!C.rows) { plot.innerHTML = ""; plot.appendChild(wait("the food log")); return; }
      if (!redraw) redraw = sized(plot, draw); else redraw();
      var M = model(), tk = todayKey(), done = M.keys.filter(function (k) { return k < tk; }).slice(-7).map(function (k) { return M.days[k]; });
      var avg = done.length ? done.reduce(function (a, d) { return a + d.cal; }, 0) / done.length : null, under = done.filter(function (d) { return d.cal <= M.budget; }).length;
      stats.appendChild(h("div", {class: "hmx-st"}, h("span", null, "Average, full days"), h("b", null, avg == null ? "—" : fmt(avg)), meter(avg ? avg / M.budget : 0, avg && avg > M.budget ? "var(--red)" : "var(--accent)")));
      stats.appendChild(h("div", {class: "hmx-st"}, h("span", null, "Under budget"), h("span", {class: "fd-dots"}, done.map(function (d) { return h("i", {class: d.cal <= M.budget ? "ok" : "no", title: fmtDay(d.t, {weekday: "short", month: "short", day: "numeric"}) + ": " + fmt(d.cal)}); })),
        h("small", null, done.length ? under + " of the last " + done.length + " days" : "no full day yet")));
    }
    function draw(W, H) {
      plot.innerHTML = "";
      var M = model(), tk = todayKey(), keys = [], t0 = keyMs(tk);
      for (var i = 13; i >= 0; i--) keys.push(keyOf(new Date(t0 - i * 864e5 + 12 * 36e5)));
      var first = M.keys[0]; keys = keys.filter(function (k) { return !first || k >= first; }); if (!keys.length) keys = [tk];
      var vals = keys.map(function (k) { return M.days[k] ? M.days[k].cal : null; });
      var yMax = Math.ceil(Math.max(M.budget, Math.max.apply(null, vals.map(function (v) { return v || 0; }))) * 1.1 / 500) * 500;
      var P = {l: 30, r: 6, t: 8, b: 30}, iw = W - P.l - P.r, ih = H - P.t - P.b, bw = iw / keys.length;
      var Y = function (v) { return P.t + ih - v / yMax * ih; };
      var svg = s("svg", {width: W, height: H, class: "fd-svg", role: "img", "aria-label": "Calories per day against the daily budget"});
      [0, yMax / 2, yMax].forEach(function (v) { svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), class: "fd-grid"})); svg.appendChild(s("text", {x: P.l - 4, y: Y(v) + 3.5, "text-anchor": "end", class: "fd-ax"}, v >= 1000 ? +(v / 1000).toFixed(2) + "k" : String(v))); });
      keys.forEach(function (k, i) {
        var v = vals[i], x = P.l + i * bw + bw * 0.18, w = bw * 0.64, dt = new Date(keyMs(k)), isT = k === tk;
        if (v != null) {
          var cls = isT ? "today" : v <= M.budget ? "ok" : v <= M.budget * 1.1 ? "near" : "over";
          var r = s("rect", {x: x, y: Y(v), width: w, height: Math.max(1, Y(0) - Y(v)), rx: 3, class: "fd-bar " + cls});
          r.appendChild(s("title", null, fmtDay(dt, {weekday: "short", month: "short", day: "numeric"}) + ": " + fmt(v) + (isT ? " so far" : "")));
          svg.appendChild(r);
        } else svg.appendChild(s("rect", {x: x, y: Y(0) - 2, width: w, height: 2, rx: 1, class: "fd-bar none"}));
        svg.appendChild(s("text", {x: x + w / 2, y: H - 17, "text-anchor": "middle", class: "fd-ax" + (isT ? " now" : "")}, "SMTWTFS".charAt(dt.getDay())));
        svg.appendChild(s("text", {x: x + w / 2, y: H - 5, "text-anchor": "middle", class: "fd-ax dim"}, String(dt.getDate())));
      });
      svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(M.budget), y2: Y(M.budget), class: "fd-budget"}));
      plot.appendChild(svg);
    }
    el._paint = paint; return el;
  }

  /* ---------- 5. Eating window: when each day's eating starts and stops ---------- */
  function windowCard(api) {
    var body = h("div", {class: "hx-col"}), el = card("Eating window", null, body, "fd-card fd-win");
    function paint() {
      body.innerHTML = "";
      if (!C.rows) { body.appendChild(wait("the food log")); return; }
      var M = model(), days = M.keys.slice(-7).reverse().map(function (k) { return M.days[k]; }).filter(function (d) { return d.first != null; });
      if (!days.length) { body.appendChild(h("div", {class: "hc-empty"}, "No timed entries yet")); return; }
      var x0 = 5 * 60, x1 = 24 * 60, pc = function (m) { return ((Math.max(x0, Math.min(x1, m)) - x0) / (x1 - x0) * 100).toFixed(2) + "%"; };
      var tk = todayKey(), grid = h("div", {class: "fd-wins"});
      grid.appendChild(h("div", {class: "fd-wr ax"}, h("span"), h("span", {class: "fd-wt"}, [6, 12, 18].map(function (hh) { return h("em", {style: "left:" + pc(hh * 60)}, clock(hh * 60, true)); }))));
      days.forEach(function (d) {
        var isT = d.k === tk, endM = isT ? Math.max(d.last, nowMin()) : d.last;
        grid.appendChild(h("div", {class: "fd-wr" + (isT ? " me" : "")}, h("span", {class: "fd-wn"}, isT ? "Today" : fmtDay(d.t, {weekday: "short"})),
          h("span", {class: "fd-wt"}, h("i", {class: "span" + (isT ? " open" : ""), style: "left:" + pc(d.first) + ";width:calc(" + pc(endM) + " - " + pc(d.first) + ")"}),
            d.items.filter(function (o) { return o.min != null && o.cal > 0; }).map(function (o) { var r = Math.max(5, Math.min(14, 4 + Math.sqrt(o.cal) / 2.4)); return h("b", {style: "left:" + pc(o.min) + ";width:" + r + "px;height:" + r + "px", title: clock(o.min) + ": " + Math.round(o.cal) + " cal"}); }))));
      });
      body.appendChild(grid);
      var full = days.filter(function (d) { return d.k !== tk; }), avgF = full.length ? full.reduce(function (a, d) { return a + d.first; }, 0) / full.length : null, avgL = full.length ? full.reduce(function (a, d) { return a + d.last; }, 0) / full.length : null;
      body.appendChild(h("div", {class: "fd-mini three"},
        h("div", {class: "hmx-st"}, h("span", null, "First bite"), h("b", null, avgF == null ? "—" : clock(avgF)), h("small", null, "average")),
        h("div", {class: "hmx-st"}, h("span", null, "Last bite"), h("b", null, avgL == null ? "—" : clock(avgL)), h("small", null, "average")),
        h("div", {class: "hmx-st"}, h("span", null, "Window"), h("b", null, avgF == null ? "—" : (Math.round((avgL - avgF) / 6) / 10) + " h"), meter(avgF == null ? 0 : (avgL - avgF) / 960, "var(--violet)"))));
    }
    el._paint = paint; return el;
  }

  /* ---------- 6. Protein and macros by day ---------- */
  function macroCard(api) {
    var plot = h("div", {class: "fd-plot sm"}), side = h("div", {class: "fd-msplit"}), body = h("div", {class: "fd-mrow"}, plot, side), el = card("Protein and macros", null, body, "fd-card fd-macro");
    var redraw = null;
    function paint() {
      side.innerHTML = "";
      if (!C.rows) { plot.innerHTML = ""; plot.appendChild(wait("the food log")); return; }
      if (!redraw) redraw = sized(plot, draw); else redraw();
      var M = model(), days = M.keys.slice(-7).map(function (k) { return M.days[k]; });
      var P = days.reduce(function (a, d) { return a + d.p * 4; }, 0), Cc = days.reduce(function (a, d) { return a + d.c * 4; }, 0), F = days.reduce(function (a, d) { return a + d.f * 9; }, 0), T = P + Cc + F || 1;
      var R = 34, L = 2 * Math.PI * R, off = 0, svg = s("svg", {viewBox: "0 0 90 90", class: "fd-donut", role: "img", "aria-label": "Share of calories from protein, carbs and fat, last 7 logged days"});
      [[P, COL.p], [Cc, COL.c], [F, COL.f]].forEach(function (x) { var len = x[0] / T * L; svg.appendChild(s("circle", {cx: 45, cy: 45, r: R, fill: "none", stroke: x[1], "stroke-width": 12, "stroke-dasharray": len.toFixed(1) + " " + L.toFixed(1), "stroke-dashoffset": (-off).toFixed(1), transform: "rotate(-90 45 45)"})); off += len; });
      side.appendChild(svg);
      side.appendChild(h("div", {class: "fd-mleg"}, [["Protein", P, COL.p], ["Carbs", Cc, COL.c], ["Fat", F, COL.f]].map(function (x) { return h("div", null, h("i", {style: "background:" + x[2]}), h("span", null, x[0]), h("b", null, Math.round(x[1] / T * 100) + "%")); })));
      var hit = days.filter(function (d) { return d.p >= M.ptarget; }).length;
      side.appendChild(h("div", {class: "hmx-st"}, h("span", null, "Protein goal hit"), h("span", {class: "fd-dots"}, days.map(function (d) { return h("i", {class: d.p >= M.ptarget ? "ok" : "no", title: fmtDay(d.t, {weekday: "short", month: "short", day: "numeric"}) + ": " + Math.round(d.p) + " g"}); })), h("small", null, hit + " of " + days.length + " days")));
    }
    function draw(W, H) {
      plot.innerHTML = "";
      var M = model(), days = M.keys.slice(-7).map(function (k) { return M.days[k]; }), tk = todayKey();
      if (!days.length) return;
      var yMax = Math.ceil(Math.max(M.ptarget, Math.max.apply(null, days.map(function (d) { return d.p; }))) * 1.15 / 50) * 50;
      var P = {l: 30, r: 6, t: 8, b: 30}, iw = W - P.l - P.r, ih = H - P.t - P.b, bw = iw / Math.max(days.length, 5);
      var Y = function (v) { return P.t + ih - v / yMax * ih; };
      var svg = s("svg", {width: W, height: H, class: "fd-svg", role: "img", "aria-label": "Protein grams per day against the target"});
      [0, yMax / 2, yMax].forEach(function (v) { svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), class: "fd-grid"})); svg.appendChild(s("text", {x: P.l - 4, y: Y(v) + 3.5, "text-anchor": "end", class: "fd-ax"}, Math.round(v) + "g")); });
      days.forEach(function (d, i) {
        var x = P.l + i * bw + bw * 0.2, w = bw * 0.6, isT = d.k === tk, dt = new Date(d.t);
        var r = s("rect", {x: x, y: Y(d.p), width: w, height: Math.max(1, Y(0) - Y(d.p)), rx: 3, class: "fd-bar " + (isT ? "today" : d.p >= M.ptarget ? "ok" : "near")});
        r.appendChild(s("title", null, fmtDay(d.t, {weekday: "short", month: "short", day: "numeric"}) + ": " + Math.round(d.p) + " g protein" + (isT ? " so far" : "")));
        svg.appendChild(r);
        svg.appendChild(s("text", {x: x + w / 2, y: H - 17, "text-anchor": "middle", class: "fd-ax" + (isT ? " now" : "")}, "SMTWTFS".charAt(dt.getDay())));
        svg.appendChild(s("text", {x: x + w / 2, y: H - 5, "text-anchor": "middle", class: "fd-ax dim"}, String(dt.getDate())));
      });
      svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(M.ptarget), y2: Y(M.ptarget), class: "fd-budget goal"}));
      svg.appendChild(s("text", {x: W - P.r - 2, y: Y(M.ptarget) - 4, "text-anchor": "end", class: "fd-ax goal"}, "goal " + M.ptarget + "g"));
      plot.appendChild(svg);
    }
    el._paint = paint; return el;
  }

  /* ---------- 7. Weight goal ---------- */
  function weightCard(api) {
    var body = h("div", {class: "hx-col"}), el = card("Weight goal", null, body, "fd-card fd-wg");
    function paint() {
      body.innerHTML = "";
      if (!C.rows) { body.appendChild(wait("the weight plan")); return; }
      var P = model().plan; if (!P["goal weight"]) { body.appendChild(h("div", {class: "hc-empty"}, "No weight plan in the Food Log tab yet")); return; }
      var st = P["start weight"] || {}, sv = (/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/.exec(st.v) || []), start = sv[1] ? (+sv[1] + +sv[2]) / 2 : num(st.v);
      var goal = num(P["goal weight"].v), pace = num((P.pace || {}).v) || 1, t0 = st.d ? Date.parse(st.d) : null;
      var cw = P["current weight"], cur = cw ? num(cw.v) : null, curT = cw && cw.d ? Date.parse(cw.d) : null;
      var tgtT = null; var td = (P["target date"] || {}).v || ""; var mm = /(early|mid|late)?[- ]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+(\d{4})/i.exec(td);
      if (mm) { var mi = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(mm[2].toLowerCase()) / 3, dd = /early/i.test(mm[1] || "") ? 5 : /late/i.test(mm[1] || "") ? 25 : 15; tgtT = new Date(+mm[3], mi, dd).getTime(); }
      var now = Date.now(), weeks = t0 ? Math.max(0, (now - t0) / (7 * 864e5)) : 0, expected = start != null ? Math.max(goal, start - pace * weeks) : null;
      var track = h("div", {class: "wg-track"}, h("i", {class: "wg-fill", style: "width:" + (cur != null ? Math.max(0, Math.min(100, (start - cur) / (start - goal) * 100)) : 0).toFixed(1) + "%"}),
        h("i", {class: "wg-mk exp", style: "left:" + (start != null ? Math.max(0, Math.min(100, (start - expected) / (start - goal) * 100)) : 0).toFixed(1) + "%", title: "Where the plan says you should be today"}),
        cur != null ? h("i", {class: "wg-mk cur", style: "left:" + Math.max(0, Math.min(100, (start - cur) / (start - goal) * 100)).toFixed(1) + "%", title: "Latest weigh-in"}) : null);
      var left = tgtT ? Math.ceil((tgtT - now) / (7 * 864e5)) : null, toGo = cur != null ? cur - goal : start - goal;
      var diff = cur != null && expected != null ? cur - expected : null;
      body.appendChild(h("div", {class: "wg-ends"}, h("div", null, h("small", null, "Start" + (st.d ? ", " + st.d : "")), h("b", null, st.v || "—")), h("div", {style: "text-align:right"}, h("small", null, "Goal"), h("b", null, goal + " lb"))));
      body.appendChild(track);
      body.appendChild(h("div", {class: "wg-leg"}, h("span", null, h("i", {class: "wg-sw exp"}), "plan today" + (expected != null ? ": " + expected.toFixed(1) + " lb" : "")),
        h("span", null, h("i", {class: "wg-sw cur"}), cur != null ? "latest weigh-in: " + cur + " lb" + (curT ? ", " + new Date(curT).toLocaleDateString("en-US", {month: "short", day: "numeric"}) : "") : "no weigh-in recorded yet")));
      body.appendChild(h("div", {class: "hmx-stats one wg-st"},
        h("div", {class: "hmx-st"}, h("span", null, "To go"), h("b", null, toGo.toFixed(1) + " lb"), h("small", null, cur != null ? "from the latest weigh-in" : "from the start weight"), meter(1 - toGo / (start - goal), "var(--accent)")),
        h("div", {class: "hmx-st"}, h("span", null, "Against plan"), h("b", {style: "color:" + (diff == null ? "inherit" : diff <= 0.5 ? "var(--green)" : diff <= 2 ? "var(--amber)" : "var(--red)")}, diff == null ? "No weigh-in yet" : (diff <= 0 ? Math.abs(diff).toFixed(1) + " lb ahead" : diff.toFixed(1) + " lb behind")), h("small", null, "plan: about " + pace + " lb a week")),
        h("div", {class: "hmx-st"}, h("span", null, "Target date"), h("b", null, tgtT ? new Date(tgtT).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) : "—"), h("small", null, left != null ? (left > 0 ? left + " weeks to go (approximate date)" : "date reached") : ""), tgtT && t0 ? meter((now - t0) / (tgtT - t0), "var(--violet,#b18cff)") : null)));
    }
    el._paint = paint; return el;
  }

  /* The Food section is its own page now (Dec 9, JD). cc-health-sections.js calls CC.foodSection(api). */
  CC.foodSection = function (api) {
    SUBS.length = 0; ST.at = null;
    var cards = [foodCard(api), hourlyCard(api), nutrientsCard(api), dailyCard(api), byTimeCard(api), windowCard(api), macroCard(api), weightCard(api)];
    var grid = h("div", {class: "fd-grid fd-page", role: "region", "aria-label": "Food"}, cards), pill = h("span", {class: "fd-pill"});
    function paintHead() {
      pill.innerHTML = "";
      if (!C.rows) return;
      var M = model(), d = M.days[todayKey()], last = d && d.last != null ? d.last : null;
      pill.appendChild(h("i", {class: last != null ? "on" : ""})); pill.appendChild(document.createTextNode(last != null ? "Last entry " + clock(last) + ", " + Math.max(0, Math.round((nowMin() - last) / 60 * 10) / 10) + " h ago" : "Nothing logged yet today"));
    }
    function all() { cards.forEach(function (c) { c._paint(); }); paintHead(); }
    all(); load(api, all);
    var tick = setInterval(function () { if (!document.body.contains(grid)) { clearInterval(tick); return; } if (C.rows) { cards[1]._paint(); if (ST.at == null) cards[4]._paint(); paintHead(); } }, 60000);
    return {el: grid, pill: pill};
  };
})();
