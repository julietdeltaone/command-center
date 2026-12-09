/* Health > Sleep graph, one graph for both devices (Dec 9 2026, JD).
   JD asked for Oura Ring and Apple Watch sleep on one graph so he can see where they converge and let one
   fill gaps for the other, on the dedicated Sleep section (replaces the pop-out idea). See docs/sleep-wiring.md for the wiring.

   Sources (both tabs of the Health Data workbook, read through the keyed sheet reader):
     - "Oura Sleep" (gid 1982450380): the Oura API feed, one row per sleep, Total Sleep in minutes.
     - "Sleep Sessions All" (gid 1333735244): Apple Health sessions. HealthKit holds BOTH devices, so each
       session is sorted by its durations: Oura writes whole 30-second multiples, the Apple Watch writes
       fractional seconds. Watch sessions are the Apple Watch line; round ones are Oura's copy in Apple Health.
   Rules: a night is keyed by the day it ends; a session under 2 hours asleep is a nap, not a night; an Oura
   API row that starts between 10 AM and 6 PM is the late-sync glitch and is ignored; duplicate rows are dropped.
   Combined = the average when both devices have the night, otherwise whichever one does. */
(function () {
  "use strict";
  window.CC = window.CC || {}; CC.views = CC.views || {};
  var SHEET = "1f1EsQ-qwlJ4U_e7Qv77mUuQfaFov4Ye4rquoGlX6k9w", GID_OURA = "1982450380", GID_SESS = "1333735244";
  var OURA = {rows: null, header: null, err: null, loading: false}, SESS = {rows: null, header: null, err: null, loading: false};
  var COL = {oura: "#8d6fd1", watch: "#4fbfb0"}, GOAL = 420, NAP = 120, SVGNS = "http://www.w3.org/2000/svg";
  var ST = {range: 30, sel: null};

  function h(t, p) {
    var e = document.createElement(t);
    if (p) for (var k in p) { var v = p[k]; if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === "string" || typeof x === "number" ? document.createTextNode(String(x)) : x); }); }
    return e;
  }
  function s(t, a) { var e = document.createElementNS(SVGNS, t); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function ic(d) { var v = s("svg", {viewBox: "0 0 24 24", class: "sl2-ic", "aria-hidden": "true"}); v.appendChild(s("path", {d: d})); return v; }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function num(v) { if (v == null || v === "") return null; var n = parseFloat(String(v).replace(/,/g, "")); return isNaN(n) ? null : n; }
  function hm(min) { if (min == null) return "—"; min = Math.round(min); return Math.floor(min / 60) + "h " + String(min % 60).padStart(2, "0") + "m"; }
  function pad(n) { return String(n).padStart(2, "0"); }
  function dkey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dparse(k) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(k || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null; }
  function clock(t) { /* "2026-12-08 23:28:52" or "11:28 PM" -> "11:28 PM" */
    var m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i.exec(String(t || "")); if (!m) return "";
    var hh = +m[1], ap = m[3]; if (!ap) { ap = hh >= 12 ? "PM" : "AM"; hh = hh % 12 || 12; } return hh + ":" + m[2] + " " + ap.toUpperCase();
  }
  function hour24(t) { var m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i.exec(String(t || "")); if (!m) return null; var hh = +m[1]; if (m[3]) { hh = hh % 12; if (/pm/i.test(m[3])) hh += 12; } return hh + (+m[2]) / 60; }
  function idx(hd, name) { var i = (hd || []).indexOf(name); return i < 0 ? null : i; }

  /* ---------- model: one record per night key, per device ---------- */
  function build() {
    var by = {}; /* key -> {oura, watch, ouraSrc} each {min, bed, wake, deep, rem, core, awake} */
    function put(key, dev, rec, src) { var n = by[key] = by[key] || {}; if (!n[dev] || rec.min > n[dev].min) { n[dev] = rec; if (dev === "oura") n.ouraSrc = src; } }
    if (OURA.rows) {
      var H = OURA.header, iD = idx(H, "Date"), iB = idx(H, "Bedtime"), iW = idx(H, "Wake"), iM = idx(H, "Total Sleep (min)"), iDe = idx(H, "Deep (min)"), iR = idx(H, "REM (min)"), iL = idx(H, "Light (min)"), iA = idx(H, "Awake (min)"), iT = idx(H, "Type"), iSc = idx(H, "Sleep Score");
      OURA.rows.forEach(function (r) {
        var d = dparse(r[iD]), m = num(r[iM]); if (!d || m == null || m < NAP) return;
        if (iT != null && r[iT] && r[iT] !== "long_sleep") return;
        var bh = hour24(r[iB]); if (bh != null && bh >= 10 && bh < 18) return; /* late-sync daytime glitch */
        put(dkey(d), "oura", {min: m, bed: clock(r[iB]), wake: clock(r[iW]), deep: num(r[iDe]), rem: num(r[iR]), core: num(r[iL]), awake: num(r[iA]), score: num(r[iSc])}, "api");
      });
    }
    if (SESS.rows) {
      var G = SESS.header, iS = idx(G, "start_datetime"), iE = idx(G, "end_datetime"), iAw = idx(G, "sleep_awake_duration_sec"), iCo = idx(G, "sleep_core_duration_sec"), iDp = idx(G, "sleep_deep_duration_sec"), iRm = idx(G, "sleep_rem_duration_sec"), iUn = idx(G, "sleep_asleep_unspecified_duration_sec");
      var seen = {};
      SESS.rows.forEach(function (r) {
        var st = String(r[iS] || ""), en = String(r[iE] || ""), d = dparse(en); if (!d) return;
        var vals = [iAw, iCo, iDp, iRm, iUn].map(function (i) { return num(r[i]); });
        var asleepSec = (vals[1] || 0) + (vals[2] || 0) + (vals[3] || 0) + (vals[4] || 0), min = asleepSec / 60; if (min < NAP) return;
        var fractional = vals.some(function (v) { return v != null && Math.abs(v - Math.round(v / 30) * 30) > 0.5; });
        var dev = fractional ? "watch" : "oura", dk = dev + "|" + st + "|" + en; if (seen[dk]) return; seen[dk] = 1;
        if (dev === "oura" && by[dkey(d)] && by[dkey(d)].oura) return; /* the Oura API row wins over its Apple Health copy */
        put(dkey(d), dev, {min: min, bed: clock(st), wake: clock(en), deep: (vals[2] || 0) / 60, rem: (vals[3] || 0) / 60, core: ((vals[1] || 0) + (vals[4] || 0)) / 60, awake: (vals[0] || 0) / 60}, "health");
      });
    }
    var keys = Object.keys(by).sort();
    if (!keys.length) return null;
    var last = dparse(keys[keys.length - 1]), first = dparse(keys[0]), days = [];
    for (var d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
      var k = dkey(d), n = by[k] || {}, o = n.oura ? n.oura.min : null, w = n.watch ? n.watch.min : null;
      days.push({k: k, t: new Date(d), o: o, w: w, oRec: n.oura, wRec: n.watch, c: o != null && w != null ? (o + w) / 2 : o != null ? o : w, state: o != null && w != null ? "both" : o != null ? "oura" : w != null ? "watch" : "none", ouraSrc: n.ouraSrc});
    }
    return days;
  }

  /* ---------- chart ---------- */
  function chart(days, onPick) {
    var box = h("div", {class: "sl2-chart"}), last = "";
    function draw() {
      var W = Math.round(box.clientWidth), H = Math.round(box.clientHeight); if (W < 60 || H < 60) return;
      var key = W + "x" + H + "|" + ST.sel + "|" + days.length; if (key === last) return; last = key; box.innerHTML = "";
      var P = {l: 38, r: 10, t: 12, b: 44}, n = days.length, all = [];
      days.forEach(function (d) { if (d.o != null) all.push(d.o); if (d.w != null) all.push(d.w); });
      var y0 = Math.floor((Math.min.apply(null, all.concat([GOAL])) - 20) / 60) * 60, y1 = Math.ceil((Math.max.apply(null, all.concat([GOAL])) + 20) / 60) * 60;
      var svg = s("svg", {viewBox: "0 0 " + W + " " + H, width: W, height: H, class: "sl2-svg", role: "img", "aria-label": "Sleep per night, Oura Ring and Apple Watch"});
      function X(i) { return P.l + (n === 1 ? 0.5 : i / (n - 1)) * (W - P.l - P.r); }
      function Y(v) { return P.t + (1 - (v - y0) / (y1 - y0)) * (H - P.t - P.b); }
      for (var v = y0; v <= y1; v += 60) { svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), class: "sl2-gl"})); var tx = s("text", {x: P.l - 6, y: Y(v) + 3, class: "sl2-ax", "text-anchor": "end"}); tx.textContent = v / 60 + "h"; svg.appendChild(tx); }
      svg.appendChild(s("line", {x1: P.l, x2: W - P.r, y1: Y(GOAL), y2: Y(GOAL), class: "sl2-goal"}));
      var gt = s("text", {x: W - P.r - 2, y: Y(GOAL) - 4, class: "sl2-ax", "text-anchor": "end"}); gt.textContent = "7h goal"; svg.appendChild(gt);
      /* band between the two lines where both devices have the night: narrow band = they agree */
      var seg = [];
      days.forEach(function (d, i) { if (d.state === "both") seg.push([i, d]); else flush(); if (i === n - 1) flush(); });
      function flush() { if (!seg.length) return; var top = seg.map(function (p) { return X(p[0]).toFixed(1) + "," + Y(Math.max(p[1].o, p[1].w)).toFixed(1); }), bot = seg.slice().reverse().map(function (p) { return X(p[0]).toFixed(1) + "," + Y(Math.min(p[1].o, p[1].w)).toFixed(1); });
        if (seg.length === 1) { var q = seg[0]; svg.appendChild(s("line", {x1: X(q[0]), x2: X(q[0]), y1: Y(q[1].o), y2: Y(q[1].w), class: "sl2-band1"})); } else svg.appendChild(s("polygon", {points: top.concat(bot).join(" "), class: "sl2-band"})); seg = []; }
      function line(get, color, cls) {
        var pts = [];
        function out() { if (pts.length > 1) svg.appendChild(s("polyline", {points: pts.join(" "), class: cls, stroke: color})); pts = []; }
        days.forEach(function (d, i) { var v = get(d); if (v == null) out(); else pts.push(X(i).toFixed(1) + "," + Y(v).toFixed(1)); });
        out();
      }
      line(function (d) { return d.c; }, "var(--text)", "sl2-comb");
      line(function (d) { return d.o; }, COL.oura, "sl2-ln");
      line(function (d) { return d.w; }, COL.watch, "sl2-ln");
      var r = n > 60 ? 1.6 : n > 30 ? 2.4 : 3.2;
      days.forEach(function (d, i) {
        if (d.o != null) svg.appendChild(s("circle", {cx: X(i), cy: Y(d.o), r: r, fill: COL.oura}));
        if (d.w != null) svg.appendChild(s("circle", {cx: X(i), cy: Y(d.w), r: r, fill: COL.watch}));
        /* status strip: which devices recorded the night */
        var sx = X(i), cw = Math.max(1, (W - P.l - P.r) / Math.max(n, 1) - 1), top = H - P.b + 6;
        if (d.o != null) svg.appendChild(s("rect", {x: sx - cw / 2, y: top, width: cw, height: 6, fill: COL.oura}));
        else svg.appendChild(s("rect", {x: sx - cw / 2, y: top, width: cw, height: 6, class: "sl2-miss"}));
        if (d.w != null) svg.appendChild(s("rect", {x: sx - cw / 2, y: top + 8, width: cw, height: 6, fill: COL.watch}));
        else svg.appendChild(s("rect", {x: sx - cw / 2, y: top + 8, width: cw, height: 6, class: "sl2-miss"}));
      });
      var step = Math.max(1, Math.round(n / (W < 520 ? 4 : 8)));
      days.forEach(function (d, i) { if ((i % step === 0 && (n - 1 - i >= step * 0.7 || i === n - 1)) || i === n - 1) { var t = s("text", {x: X(i), y: H - 4, class: "sl2-ax", "text-anchor": i === 0 ? "start" : i === n - 1 ? "end" : "middle"}); t.textContent = d.t.toLocaleDateString("en-US", {month: "short", day: "numeric"}); svg.appendChild(t); } });
      var si = ST.sel ? days.map(function (d) { return d.k; }).indexOf(ST.sel) : -1;
      if (si >= 0) svg.appendChild(s("line", {x1: X(si), x2: X(si), y1: P.t, y2: H - P.b, class: "sl2-cross"}));
      function pick(e) { var rect = svg.getBoundingClientRect(), x = (e.clientX - rect.left) * (W / rect.width), i = Math.round((x - P.l) / ((W - P.l - P.r) / Math.max(n - 1, 1))); i = Math.max(0, Math.min(n - 1, i)); if (days[i].k !== ST.sel) onPick(days[i].k); }
      svg.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse" || e.buttons) pick(e); });
      svg.addEventListener("pointerdown", pick);
      box.appendChild(svg);
    }
    requestAnimationFrame(draw);
    if (window.ResizeObserver) new ResizeObserver(function () { last = ""; draw(); }).observe(box);
    box.redraw = function () { last = ""; draw(); };
    return box;
  }

  /* ---------- widgets ---------- */
  function ring(pct, color, big, small) {
    var R = 38, C = 2 * Math.PI * R, v = s("svg", {viewBox: "0 0 100 100", class: "sl2-ring", role: "img", "aria-label": big + " " + small});
    v.appendChild(s("circle", {cx: 50, cy: 50, r: R, class: "sl2-rt"})); v.appendChild(s("circle", {cx: 50, cy: 50, r: R, class: "sl2-rv", stroke: color, "stroke-dasharray": (C * Math.max(0, Math.min(1, pct))).toFixed(1) + " " + C.toFixed(1), transform: "rotate(-90 50 50)"}));
    var a = s("text", {x: 50, y: 53, class: "sl2-rb", "text-anchor": "middle"}); a.textContent = big; v.appendChild(a);
    return v;
  }
  function stackBar(parts) {
    var tot = parts.reduce(function (a, p) { return a + p.n; }, 0) || 1;
    return h("div", {class: "sl2-stack", role: "img", "aria-label": parts.map(function (p) { return p.n + " " + p.l; }).join(", ")}, parts.map(function (p) { return p.n ? h("i", {style: "flex:" + p.n + " 0 0%;background:" + p.c, title: p.l + ": " + p.n}) : null; }));
  }
  function stageBar(rec) {
    if (!rec || rec.deep == null) return null;
    var parts = [["Deep", rec.deep, "var(--cyan)"], ["REM", rec.rem, "var(--violet)"], ["Core", rec.core, "var(--accent)"], ["Awake", rec.awake, "var(--muted)"]].filter(function (p) { return p[1]; });
    return h("div", {class: "sl2-stages"}, h("div", {class: "sl2-stack"}, parts.map(function (p) { return h("i", {style: "flex:" + p[1] + " 0 0%;background:" + p[2], title: p[0] + " " + hm(p[1])}); })),
      h("div", {class: "sl2-stl"}, parts.map(function (p) { return h("span", null, h("i", {style: "background:" + p[2]}), p[0] + " " + hm(p[1])); })));
  }
  function devCol(name, color, rec, extra) {
    return h("div", {class: "sl2-dev"}, h("div", {class: "sl2-dh"}, h("i", {style: "background:" + color}), name),
      rec ? [h("div", {class: "sl2-meter"}, h("em", {style: "width:" + Math.min(100, rec.min / 600 * 100) + "%;background:" + color})), h("div", {class: "sl2-dt"}, h("b", null, hm(rec.min)), h("span", null, (rec.bed || "?") + " to " + (rec.wake || "?"))), stageBar(rec), extra || null]
        : h("div", {class: "sl2-none"}, "No night recorded"));
  }

  /* ---------- page ---------- */
  function page(api, opt) {
    var wrap = h("div", {class: "sl2"}), body = h("div", {class: "sl2-body"}), chartBox = null;
    var all = null;
    function view() { if (!all) return []; return ST.range ? all.slice(-ST.range) : all; }
    function paint() {
      body.innerHTML = ""; chartBox = null;
      if ((OURA.err && SESS.err) || (!OURA.rows && !SESS.rows && !(OURA.loading || SESS.loading) && (OURA.err || SESS.err))) { body.appendChild(h("div", {class: "sl2-empty"}, OURA.err || SESS.err)); return; }
      all = build();
      if (!all) { body.appendChild(h("div", {class: "sl2-empty"}, "Reading Oura and Apple Watch sleep…")); return; }
      var days = view(), withData = days.filter(function (d) { return d.state !== "none"; });
      if (!ST.sel || !days.some(function (d) { return d.k === ST.sel; })) { var ld = withData[withData.length - 1]; ST.sel = ld ? ld.k : days[days.length - 1].k; }
      var both = days.filter(function (d) { return d.state === "both"; }), oOnly = days.filter(function (d) { return d.state === "oura"; }).length, wOnly = days.filter(function (d) { return d.state === "watch"; }).length, none = days.filter(function (d) { return d.state === "none"; }).length;
      var close = both.filter(function (d) { return Math.abs(d.o - d.w) <= 30; }).length, agree = both.length ? close / both.length : null;
      var avgGap = both.length ? both.reduce(function (a, d) { return a + (d.o - d.w); }, 0) / both.length : null;
      var comb = withData.map(function (d) { return d.c; }), avgC = comb.length ? comb.reduce(function (a, b) { return a + b; }, 0) / comb.length : null;
      var fillO = wOnly, fillW = oOnly;

      var legend = h("div", {class: "sl2-legend"},
        h("span", null, h("i", {style: "background:" + COL.oura}), "Oura Ring"), h("span", null, h("i", {style: "background:" + COL.watch}), "Apple Watch"),
        h("span", null, h("i", {class: "comb"}), "Combined"), h("span", null, h("i", {class: "bnd"}), "Gap between the two"));
      chartBox = chart(days, function (k) { ST.sel = k; paintSide(); chartBox.redraw(); });
      var main = h("section", {class: "sl2-card sl2-main"}, h("div", {class: "sl2-ct"}, h("span", null, "Hours asleep per night"), legend), chartBox,
        h("div", {class: "sl2-foot"}, h("span", null, h("b", null, "Top bar"), " nights Oura recorded"), h("span", null, h("b", null, "Bottom bar"), " nights Apple Watch recorded"), h("span", null, "Empty squares are gaps. Tap or drag the graph to pick a night.")));
      var side = h("div", {class: "sl2-side"});
      var kp = h("section", {class: "sl2-card sl2-kpis"},
        h("div", {class: "sl2-k"}, agree == null ? h("div", {class: "sl2-kn"}, "No overlap") : ring(agree, "var(--green)", Math.round(agree * 100) + "%", ""), h("div", {class: "sl2-kl"}, h("b", null, "Converge"), h("span", null, agree == null ? "needs nights with both devices" : "of " + both.length + " shared nights within 30 min"))),
        h("div", {class: "sl2-k"}, h("div", {class: "sl2-kg"}, h("div", {class: "sl2-gm"}, h("i", {class: "mid"}), avgGap != null ? h("em", {style: "left:" + (50 + Math.max(-60, Math.min(60, avgGap)) / 60 * 50) + "%"}) : null)),
          h("div", {class: "sl2-kl"}, h("b", null, avgGap == null ? "No gap yet" : Math.abs(Math.round(avgGap)) < 3 ? "Near identical" : (avgGap > 0 ? "Oura reads " : "Watch reads ") + Math.abs(Math.round(avgGap)) + " min more"), h("span", null, "average difference on shared nights"))),
        h("div", {class: "sl2-k"}, stackBar([{n: both.length, l: "both", c: "var(--green)"}, {n: oOnly, l: "Oura only", c: COL.oura}, {n: wOnly, l: "Watch only", c: COL.watch}, {n: none, l: "neither", c: "var(--line)"}]),
          h("div", {class: "sl2-kl"}, h("b", null, both.length + " both, " + oOnly + " Oura, " + wOnly + " Watch"), h("span", null, "Watch filled " + fillO + " Oura gap" + (fillO === 1 ? "" : "s") + ", Oura filled " + fillW + (none ? ", " + none + " nights neither" : "")))));
      var detail = h("section", {class: "sl2-card sl2-detail"});
      function paintSide() {
        detail.innerHTML = "";
        var d = days.filter(function (x) { return x.k === ST.sel; })[0] || days[days.length - 1];
        detail.appendChild(h("div", {class: "sl2-ct"}, h("span", null, d.t.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric", year: "numeric"})), h("span", {class: "sl2-tag " + d.state}, {both: "both devices", oura: "Oura only", watch: "Watch only", none: "no data"}[d.state])));
        if (d.state === "none") { detail.appendChild(h("div", {class: "sl2-none"}, "Neither device recorded this night.")); return; }
        if (d.c != null) detail.appendChild(h("div", {class: "sl2-comb-row"}, h("span", null, "Combined"), h("b", null, hm(d.c)), h("div", {class: "sl2-meter"}, h("em", {style: "width:" + Math.min(100, d.c / 600 * 100) + "%"}))));
        detail.appendChild(h("div", {class: "sl2-devs"}, devCol("Oura Ring", COL.oura, d.oRec, d.oRec && d.oRec.score != null ? h("div", {class: "sl2-sc"}, h("div", {class: "sl2-meter"}, h("em", {style: "width:" + d.oRec.score + "%;background:" + COL.oura})), h("span", null, "Sleep score")) : null), devCol("Apple Watch", COL.watch, d.wRec)));
      }
      paintSide();
      side.appendChild(kp); side.appendChild(detail);
      body.appendChild(main); body.appendChild(side);
    }
    var chips = h("div", {class: "sl2-chips", role: "group", "aria-label": "Range"}, [[14, "14 nights"], [30, "30 nights"], [90, "90 nights"], [0, "All"]].map(function (r) {
      return h("button", {type: "button", class: "sl2-chip" + (ST.range === r[0] ? " on" : ""), onclick: function () { ST.range = r[0]; Array.prototype.forEach.call(chips.children, function (c, i) { c.classList.toggle("on", [14, 30, 90, 0][i] === ST.range); }); paint(); }}, r[1]);
    }));
    wrap.appendChild(h("div", {class: "sl2-head"}, h("h2", null, "Oura Ring and Apple Watch, one graph"), chips));
    wrap.appendChild(body);
    paint();
    function load(cache, gid, label) { if (cache.rows || cache.loading || cache.err || !CC.fetchSheetPaginated) return; CC.fetchSheetPaginated({sheetId: SHEET, gid: gid, cap: 4000, cache: cache, onDone: function () { paint(); }, sheetsUrl: sheetsUrl(api), errLabel: "Could not read the " + label + " tab from Health Data"}); }
    load(OURA, GID_OURA, "Oura Sleep"); load(SESS, GID_SESS, "Sleep Sessions All");
    return wrap;
  }

  /* Called by cc-health-sections.js to place the graph on the Sleep page. */
  CC.sleepGraph = function (api) { return page(api, {}); };

  var CSS = document.createElement("style");
  CSS.textContent =
    ".sl2-page{display:flex;flex-direction:column}.sl2{display:flex;flex-direction:column;gap:12px;flex:1 1 auto;min-height:0;height:100%}" +
    ".sl2-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.sl2-head h2{margin:0;font-size:15px;font-weight:700;flex:1 1 auto;min-width:0}" +
    ".sl2-btn{display:inline-flex;align-items:center;gap:6px}.sl2-ic{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}" +
    ".sl2-chips{display:flex;gap:6px;flex-wrap:wrap}.sl2-chip{appearance:none;border:1px solid var(--line);background:transparent;color:var(--muted);border-radius:999px;padding:6px 12px;font:inherit;font-size:12px;font-weight:600;cursor:pointer}.sl2-chip.on{background:var(--text);color:var(--bg);border-color:var(--text)}" +
    ".sl2-body{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:12px;flex:1 1 auto;min-height:0}" +
    ".sl2-card{border:1px solid var(--line);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:10px;min-height:0;min-width:0;background:var(--inset,rgba(255,255,255,.03))}" +
    ".sl2-ct{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}" +
    ".sl2-main{min-height:340px}.sl2-chart{flex:1 1 auto;min-height:220px;position:relative}.sl2-svg{display:block;touch-action:pan-y;cursor:crosshair}" +
    ".sl2-gl{stroke:var(--line);stroke-width:1}.sl2-goal{stroke:var(--green);stroke-width:1;stroke-dasharray:5 4;opacity:.7}.sl2-ax{font-size:10px;fill:var(--muted);font-family:var(--mono)}" +
    ".sl2-ln{fill:none;stroke-width:2;stroke-linejoin:round;vector-effect:non-scaling-stroke}.sl2-comb{fill:none;stroke-width:6;opacity:.16;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}" +
    ".sl2-band{fill:var(--amber);opacity:.22}.sl2-band1{stroke:var(--amber);stroke-width:3;opacity:.4}.sl2-miss{fill:none;stroke:var(--line);stroke-width:1}.sl2-cross{stroke:var(--text);stroke-width:1;opacity:.6}" +
    ".sl2-legend{display:flex;gap:14px;flex-wrap:wrap;text-transform:none;letter-spacing:0;font-weight:600}.sl2-legend span{display:flex;align-items:center;gap:6px}.sl2-legend i{width:14px;height:4px;border-radius:2px;display:inline-block}.sl2-legend i.comb{background:var(--text);opacity:.35;height:6px}.sl2-legend i.bnd{background:var(--amber);opacity:.5;height:10px}" +
    ".sl2-foot{display:flex;gap:6px 18px;flex-wrap:wrap;font-size:11.5px;color:var(--muted)}.sl2-foot b{color:var(--text)}" +
    ".sl2-side{display:flex;flex-direction:column;gap:12px;min-height:0;min-width:0}.sl2-detail{flex:1 1 auto;overflow:auto}" +
    ".sl2-kpis{gap:14px}.sl2-k{display:grid;grid-template-columns:76px minmax(0,1fr);gap:12px;align-items:center}.sl2-kl{display:flex;flex-direction:column;gap:2px;min-width:0;font-size:12px}.sl2-kl b{font-size:13px}.sl2-kl span{color:var(--muted)}" +
    ".sl2-ring{width:76px;height:76px}.sl2-rt{fill:none;stroke:var(--line);stroke-width:9}.sl2-rv{fill:none;stroke-width:9;stroke-linecap:round}.sl2-rb{font-size:20px;font-weight:800;fill:var(--text)}.sl2-kn{font-size:12px;color:var(--muted)}" +
    ".sl2-gm{position:relative;height:10px;border-radius:5px;background:var(--line);margin:30px 0}.sl2-gm .mid{position:absolute;left:50%;top:-4px;bottom:-4px;width:2px;background:var(--muted)}.sl2-gm em{position:absolute;top:-3px;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:var(--amber)}" +
    ".sl2-stack{display:flex;height:14px;border-radius:7px;overflow:hidden;gap:2px;background:var(--line)}.sl2-stack i{display:block;height:100%}" +
    ".sl2-meter{height:8px;border-radius:4px;background:var(--line);overflow:hidden}.sl2-meter em{display:block;height:100%;border-radius:4px;background:var(--text)}" +
    ".sl2-tag{font-size:10.5px;padding:3px 8px;border-radius:999px;border:1px solid var(--line);text-transform:none;letter-spacing:0}.sl2-tag.both{color:var(--green)}.sl2-tag.oura{color:" + COL.oura + "}.sl2-tag.watch{color:" + COL.watch + "}" +
    ".sl2-comb-row{display:grid;grid-template-columns:auto auto minmax(0,1fr);gap:10px;align-items:center;font-size:12px;color:var(--muted)}.sl2-comb-row b{color:var(--text);font-size:18px}" +
    ".sl2-devs{display:grid;grid-template-columns:1fr 1fr;gap:12px}.sl2-dev{display:flex;flex-direction:column;gap:8px;min-width:0}.sl2-dh{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700}.sl2-dh i{width:10px;height:10px;border-radius:50%}" +
    ".sl2-dt{display:flex;flex-direction:column;font-size:11.5px;color:var(--muted)}.sl2-dt b{color:var(--text);font-size:16px}.sl2-none,.sl2-empty{color:var(--muted);font-size:12.5px}.sl2-empty{padding:40px 16px;text-align:center;grid-column:1/-1}" +
    ".sl2-stl{display:flex;flex-direction:column;gap:3px;margin-top:6px;font-size:11px;color:var(--muted)}.sl2-stl span{display:flex;align-items:center;gap:6px}.sl2-stl i{width:8px;height:8px;border-radius:2px}.sl2-sc{display:flex;flex-direction:column;gap:4px;font-size:11px;color:var(--muted)}" +
    "@media (max-width:900px){.sl2-body{grid-template-columns:1fr}.sl2-main{min-height:300px}.sl2-head h2{flex-basis:100%;order:-1}.sl2-page{overflow:auto}}";
  document.head.appendChild(CSS);
})();
