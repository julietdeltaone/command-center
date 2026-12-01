/* Health, five more widgets (Nov 29, JD: "add another 5 and make them more interactive").
   All read the private Health History workbook through the keyed sheet reader (tail reads only: the
   last ~120 days of Daily, ~45 Nights, ~2,500 Lifts rows), so nothing personal sits in this repo.
     1. Activity rings  - Move / Exercise / Stand for any of the last 7 days (tap a day)
     2. Steps           - daily bars with a 7-day average line, 30 / 90 day switch, hover read-out
     3. Heart           - resting HR and HRV, 30 / 90 day switch, hover read-out
     4. Sleep stages    - last 10 nights stacked deep / REM / core / awake, tap a night for detail
     5. Records         - recent personal records, filter by muscle group
   Blank = no data, never drawn as zero. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  var HH = "1oGV6DY8l6EmMP_doAnO7T-ypXuxi60Q3yfB3pQv9Uag";
  var TAB = {daily: {gid: "0", n: 130}, nights: {gid: "1691442041", n: 60}, lifts: {gid: "483439084", n: 2500}};
  var C = {}; Object.keys(TAB).forEach(function (k) { C[k] = {rows: null, err: null, loading: false, cbs: []}; });
  var ST = {day: 0, stepsW: 30, heartW: 30, night: null, cat: "All"};
  var NS = "http://www.w3.org/2000/svg";
  function h(tag, props) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === "class") e.className = v; else if (k === "style") e.setAttribute("style", v);
      else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v);
    });
    Array.prototype.slice.call(arguments, 2).forEach(function add(c) { if (c == null || c === false) return; if (Array.isArray(c)) return c.forEach(add); e.appendChild(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  }
  function s(t, a) { var e = document.createElementNS(NS, t); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function num(v) { if (v == null || v === "") return null; var n = parseFloat(String(v).replace(/,/g, "")); return isNaN(n) ? null : n; }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function dayMs(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null; }
  function hm(min) { if (min == null) return "—"; min = Math.round(min); return Math.floor(min / 60) + "h " + String(min % 60).padStart(2, "0") + "m"; }

  /* tail read: one call for the total, one for the last n rows */
  function loadTail(api, key, cb) {
    var c = C[key]; if (c.rows || c.err) { cb(); return; } c.cbs.push(cb); if (c.loading) return; c.loading = true;
    var su = sheetsUrl(api), LS = CC.loadStats; if (LS) LS.started++;
    function done() { c.loading = false; if (LS) LS.done++; var q = c.cbs; c.cbs = []; q.forEach(function (f) { try { f(); } catch (e) { console.warn("[health+]", e); } }); }
    if (!su) { c.err = "Not connected"; done(); return; }
    var base = su + (su.indexOf("?") > -1 ? "&" : "?") + "fn=tab&id=" + HH + "&tab=" + TAB[key].gid;
    fetch(base + "&from=0&n=1").then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.ok === false) throw new Error((j && j.error) || "read failed");
      var total = j.total || 0, from = Math.max(0, total - TAB[key].n);
      return fetch(base + "&from=" + from + "&n=" + TAB[key].n).then(function (r) { return r.json(); }).then(function (k) {
        var H = (k.header || j.header || []).map(function (x) { return String(x).trim(); });
        c.rows = (k.rows || []).map(function (r) { var o = {}; H.forEach(function (n, i) { o[n] = r[i]; }); return o; });
      });
    }).catch(function (e) { c.err = String(e && e.message || e); }).then(done);
  }

  function card(title, right, body, cls) {
    return h("section", {class: "hc hx " + (cls || "")}, h("div", {class: "hc-h"}, h("h3", null, title), right ? h("span", {class: "hc-r"}, right) : null), h("div", {class: "hc-b"}, body));
  }
  function seg(opts, cur, onPick) {
    return h("span", {class: "hx-seg", role: "group"}, opts.map(function (o) {
      return h("button", {type: "button", class: o[0] === cur ? "on" : "", "aria-pressed": o[0] === cur ? "true" : "false", onclick: function (e) { e.stopPropagation(); onPick(o[0]); }}, o[1]);
    }));
  }
  function wait(c, what) { return h("div", {class: "hc-empty"}, c.err ? "Couldn't read " + what + ": " + c.err : "Reading " + what + "…"); }

  /* ---------- 1. Activity rings ---------- */
  function ringsCard(api) {
    var body = h("div", {class: "hx-rings"}), el = card("Activity rings", null, body);
    function ring(cx, r, pct, col) {
      var C2 = 2 * Math.PI * r, p = Math.max(0, Math.min(1.5, pct || 0));
      return [s("circle", {cx: cx, cy: cx, r: r, fill: "none", stroke: col, "stroke-opacity": ".18", "stroke-width": 11}),
        s("circle", {cx: cx, cy: cx, r: r, fill: "none", stroke: col, "stroke-width": 11, "stroke-linecap": "round", "stroke-dasharray": (C2 * Math.min(1, p)).toFixed(1) + " " + C2.toFixed(1), transform: "rotate(-90 " + cx + " " + cx + ")"})];
    }
    function paint() {
      body.innerHTML = "";
      if (!C.daily.rows) { body.appendChild(wait(C.daily, "daily activity")); return; }
      var d0 = new Date(); d0.setHours(0, 0, 0, 0);
      var byDay = {}; C.daily.rows.forEach(function (r) { var t = dayMs(r.date); if (t) byDay[t] = r; });
      var days = []; for (var i = 6; i >= 0; i--) days.push(d0.getTime() - i * 86400000);
      if (!ST.dayPicked) { for (var j = 0; j < 7; j++) { var rj = byDay[days[6 - j]]; if (rj && (num(rj.move_kcal) != null || num(rj.steps) != null)) { ST.day = j; break; } } ST.dayPicked = true; }
      var sel = days[6 - ST.day], r = byDay[sel] || {};
      var mv = num(r.move_kcal) != null ? num(r.move_kcal) : num(r.active_kcal), mg = num(r.move_goal_kcal) || null;
      var ex = num(r.exercise_ring_min) != null ? num(r.exercise_ring_min) : num(r.exercise_min), eg = num(r.exercise_goal_min) || 30;
      var stn = num(r.stand_ring_h) != null ? num(r.stand_ring_h) : num(r.stand_hours), sg = num(r.stand_goal_h) || 12;
      var svg = s("svg", {viewBox: "0 0 120 120", class: "hx-ringsvg"});
      ring(60, 50, mg ? mv / mg : null, "#ff4f6d").concat(ring(60, 37, ex != null ? ex / eg : null, "#a6ff3b"), ring(60, 24, stn != null ? stn / sg : null, "#3bdcff")).forEach(function (n) { svg.appendChild(n); });
      body.appendChild(h("div", {class: "hx-rings-top"}, svg, h("div", {class: "hx-rings-l"},
        h("div", {style: "--c:#ff4f6d"}, h("span", null, "Move"), h("b", null, mv != null ? Math.round(mv) + (mg ? " / " + Math.round(mg) : "") + " kcal" : "—")),
        h("div", {style: "--c:#a6ff3b"}, h("span", null, "Exercise"), h("b", null, ex != null ? Math.round(ex) + " / " + eg + " min" : "—")),
        h("div", {style: "--c:#3bdcff"}, h("span", null, "Stand"), h("b", null, stn != null ? Math.round(stn) + " / " + sg + " h" : "—")),
        h("div", {style: "--c:#f9c74f"}, h("span", null, "Steps"), h("b", null, num(r.steps) != null ? Math.round(num(r.steps)).toLocaleString() : "—")))));
      body.appendChild(h("div", {class: "hx-days"}, days.map(function (t, i) {
        var rr = byDay[t] || {}, m2 = num(rr.move_kcal), g2 = num(rr.move_goal_kcal), pct = m2 != null && g2 ? Math.min(1, m2 / g2) : 0, idx = 6 - i;
        return h("button", {type: "button", class: "hx-day" + (idx === ST.day ? " on" : ""), title: new Date(t).toDateString(), onclick: function () { ST.day = idx; ST.dayPicked = true; paint(); }},
          h("i", {style: "--p:" + Math.round(pct * 100) + "%"}), h("span", null, new Date(t).toLocaleDateString("en-US", {weekday: "narrow"})));
      })));
    }
    el._paint = paint; return el;
  }

  /* ---------- line / bar chart with hover read-out ---------- */
  function hoverChart(pts, opts) {
    /* pts: [{t, v, v2?}] ; opts: {bars, color, color2, avg, unit, unit2, fmt} */
    var wrap = h("div", {class: "hx-chart"}), tip = h("div", {class: "hx-tip"}), W = 400, H = 120, P = 6;
    var vals = pts.map(function (p) { return p.v; }).filter(function (v) { return v != null; });
    if (!vals.length) { wrap.appendChild(h("div", {class: "hc-empty"}, "No readings in this window")); return wrap; }
    var mn = opts.bars ? 0 : Math.min.apply(null, vals), mx = Math.max.apply(null, vals); if (mx === mn) { mx += 1; mn -= opts.bars ? 0 : 1; }
    var x = function (i) { return P + i / Math.max(1, pts.length - 1) * (W - 2 * P); }, y = function (v) { return H - P - (v - mn) / (mx - mn) * (H - 2 * P); };
    var svg = s("svg", {viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", class: "hx-svg"});
    if (opts.bars) {
      var bw = (W - 2 * P) / pts.length * 0.72;
      pts.forEach(function (p, i) { if (p.v == null) return; svg.appendChild(s("rect", {x: (x(i) - bw / 2).toFixed(1), y: y(p.v).toFixed(1), width: bw.toFixed(1), height: (H - P - y(p.v)).toFixed(1), rx: 1.5, fill: opts.color, "fill-opacity": ".75"})); });
    } else {
      var d = ""; pts.forEach(function (p, i) { if (p.v == null) return; d += (d ? " L" : "M") + x(i).toFixed(1) + " " + y(p.v).toFixed(1); });
      svg.appendChild(s("path", {d: d, fill: "none", stroke: opts.color, "stroke-width": 2, "vector-effect": "non-scaling-stroke", "stroke-linejoin": "round"}));
    }
    if (opts.avg) {
      var ad = "", win = [];
      pts.forEach(function (p, i) { win.push(p.v); if (win.length > 7) win.shift(); var w2 = win.filter(function (v) { return v != null; }); if (w2.length >= 3) { var a = w2.reduce(function (q, v) { return q + v; }, 0) / w2.length; ad += (ad ? " L" : "M") + x(i).toFixed(1) + " " + y(a).toFixed(1); } });
      svg.appendChild(s("path", {d: ad, fill: "none", stroke: "#e9ecf2", "stroke-width": 1.6, "stroke-dasharray": "5 4", "vector-effect": "non-scaling-stroke", opacity: ".8"}));
    }
    var cursor = s("line", {x1: 0, x2: 0, y1: 0, y2: H, stroke: "rgba(255,255,255,.35)", "stroke-width": 1, "vector-effect": "non-scaling-stroke", visibility: "hidden"});
    svg.appendChild(cursor);
    wrap.appendChild(svg); wrap.appendChild(tip);
    function show(ev) {
      var rc = svg.getBoundingClientRect(), fx = (ev.clientX - rc.left) / rc.width, i = Math.max(0, Math.min(pts.length - 1, Math.round((fx * W - P) / (W - 2 * P) * (pts.length - 1)))), p = pts[i];
      cursor.setAttribute("x1", x(i)); cursor.setAttribute("x2", x(i)); cursor.setAttribute("visibility", "visible");
      tip.textContent = new Date(p.t).toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"}) + ": " + (p.v == null ? "no data" : opts.fmt(p.v)) + (p.v2 != null && opts.fmt2 ? " · " + opts.fmt2(p.v2) : "");
      tip.style.left = Math.min(rc.width - 10, Math.max(10, fx * rc.width)) + "px"; tip.style.opacity = "1";
    }
    svg.addEventListener("mousemove", show);
    svg.addEventListener("mouseleave", function () { cursor.setAttribute("visibility", "hidden"); tip.style.opacity = "0"; });
    return wrap;
  }
  function series(field, days) {
    var d0 = new Date(); d0.setHours(0, 0, 0, 0); var by = {};
    (C.daily.rows || []).forEach(function (r) { var t = dayMs(r.date); if (t) by[t] = r; });
    var out = []; for (var i = days - 1; i >= 0; i--) { var t = d0.getTime() - i * 86400000, r = by[t]; out.push({t: t, r: r, v: r ? num(r[field]) : null}); }
    return out;
  }

  /* ---------- 2. Steps ---------- */
  function stepsCard(api) {
    var right = h("span"), body = h("div", {class: "hx-col"}), el = card("Steps", right, body);
    function paint() {
      right.replaceChildren(seg([[30, "30 d"], [90, "90 d"]], ST.stepsW, function (v) { ST.stepsW = v; paint(); }));
      body.innerHTML = "";
      if (!C.daily.rows) { body.appendChild(wait(C.daily, "daily activity")); return; }
      var pts = series("steps", ST.stepsW), v = pts.map(function (p) { return p.v; }).filter(function (x) { return x != null; });
      var avg = v.length ? Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length) : null, best = v.length ? Math.max.apply(null, v) : null;
      var over = v.filter(function (x) { return x >= 8000; }).length;
      body.appendChild(h("div", {class: "hx-kpis"},
        h("div", {style: "--c:#f9c74f"}, h("span", null, "Daily average"), h("b", null, avg != null ? avg.toLocaleString() : "—")),
        h("div", {style: "--c:#a6ff3b"}, h("span", null, "Best day"), h("b", null, best != null ? Math.round(best).toLocaleString() : "—")),
        h("div", {style: "--c:#3bdcff"}, h("span", null, "8k+ days"), h("b", null, v.length ? over + " of " + v.length : "—"))));
      body.appendChild(hoverChart(pts, {bars: true, color: "#f9c74f", avg: true, fmt: function (x) { return Math.round(x).toLocaleString() + " steps"; }}));
      body.appendChild(h("div", {class: "hc-legend"}, h("span", null, h("i", {class: "sw", style: "background:#f9c74f"}), "steps per day"), h("span", null, h("i", {class: "sw", style: "background:none;border-top:2px dashed #e9ecf2;height:0;width:14px"}), "7-day average")));
    }
    el._paint = paint; return el;
  }

  /* ---------- 3. Heart ---------- */
  function heartCard(api) {
    var right = h("span"), body = h("div", {class: "hx-col"}), el = card("Heart", right, body);
    function paint() {
      right.replaceChildren(seg([[30, "30 d"], [90, "90 d"]], ST.heartW, function (v) { ST.heartW = v; paint(); }));
      body.innerHTML = "";
      if (!C.daily.rows) { body.appendChild(wait(C.daily, "daily heart data")); return; }
      var rhr = series("rhr_bpm", ST.heartW), hrv = series("hrv_sdnn_ms", ST.heartW);
      function avgOf(p) { var v = p.map(function (x) { return x.v; }).filter(function (x) { return x != null; }); return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null; }
      function lastOf(p) { for (var i = p.length - 1; i >= 0; i--) if (p[i].v != null) return p[i].v; return null; }
      var ra = avgOf(rhr), ha = avgOf(hrv), rl = lastOf(rhr), hl = lastOf(hrv);
      body.appendChild(h("div", {class: "hx-kpis"},
        h("div", {style: "--c:#ff6b81"}, h("span", null, "Resting HR"), h("b", null, rl != null ? Math.round(rl) + " bpm" : "—"), h("small", null, ra != null ? "avg " + Math.round(ra) : "")),
        h("div", {style: "--c:#b48cf2"}, h("span", null, "HRV"), h("b", null, hl != null ? Math.round(hl) + " ms" : "—"), h("small", null, ha != null ? "avg " + Math.round(ha) : ""))));
      body.appendChild(h("div", {class: "hx-mini-l"}, "Resting heart rate"));
      body.appendChild(hoverChart(rhr, {color: "#ff6b81", fmt: function (x) { return Math.round(x) + " bpm"; }}));
      body.appendChild(h("div", {class: "hx-mini-l"}, "Heart rate variability"));
      body.appendChild(hoverChart(hrv, {color: "#b48cf2", fmt: function (x) { return Math.round(x) + " ms"; }}));
    }
    el._paint = paint; return el;
  }

  /* ---------- 4. Sleep stages ---------- */
  function stagesCard(api) {
    var body = h("div", {class: "hx-col"}), el = card("Sleep stages", h("span", null, "last 10 nights"), body);
    var SC = {deep_min: ["Deep", "#5b6cf2"], rem_min: ["REM", "#3bdcff"], core_min: ["Core", "#5aa9e6"], awake_min: ["Awake", "#ff9f5a"]};
    function paint() {
      body.innerHTML = "";
      if (!C.nights.rows) { body.appendChild(wait(C.nights, "nights")); return; }
      var nights = C.nights.rows.filter(function (r) { return r.type !== "inbed_only" && num(r.asleep_min); }).sort(function (a, b) { return String(a.night_of).localeCompare(String(b.night_of)); }).slice(-10);
      if (!nights.length) { body.appendChild(h("div", {class: "hc-empty"}, "No measured nights yet")); return; }
      if (ST.night == null || !nights.some(function (n) { return n.night_of === ST.night; })) ST.night = nights[nights.length - 1].night_of;
      var mx = Math.max.apply(null, nights.map(function (n) { return (num(n.asleep_min) || 0) + (num(n.awake_min) || 0); }).concat([1]));
      body.appendChild(h("div", {class: "hx-stages"}, nights.map(function (n) {
        var tot = (num(n.asleep_min) || 0) + (num(n.awake_min) || 0), hasStages = num(n.deep_min) != null || num(n.rem_min) != null;
        return h("button", {type: "button", class: "hx-st" + (n.night_of === ST.night ? " on" : ""), title: n.night_of + ": " + hm(num(n.asleep_min)) + " asleep", onclick: function () { ST.night = n.night_of; paint(); }},
          h("span", {class: "hx-stb", style: "height:" + (tot / mx * 100).toFixed(1) + "%"}, hasStages ? ["awake_min", "core_min", "rem_min", "deep_min"].map(function (k) { var v = num(n[k]); return v ? h("u", {style: "flex:" + v + ";background:" + SC[k][1]}) : null; }) : h("u", {style: "flex:1;background:#5aa9e6;opacity:.6"})),
          h("i", null, new Date(dayMs(n.night_of)).toLocaleDateString("en-US", {weekday: "narrow"})));
      })));
      var n0 = nights.filter(function (n) { return n.night_of === ST.night; })[0];
      body.appendChild(h("div", {class: "hx-night"},
        h("b", null, new Date(dayMs(n0.night_of)).toLocaleDateString("en-US", {weekday: "long", month: "short", day: "numeric"}) + " · " + hm(num(n0.asleep_min))),
        h("div", {class: "hc-legend"}, Object.keys(SC).map(function (k) { return h("span", null, h("i", {class: "sw", style: "background:" + SC[k][1]}), SC[k][0] + " " + (num(n0[k]) != null ? hm(num(n0[k])) : "—")); })),
        h("small", null, [num(n0.efficiency_pct) != null ? Math.round(num(n0.efficiency_pct)) + "% efficient" : "", num(n0.hr_low_bpm) != null ? "low HR " + Math.round(num(n0.hr_low_bpm)) : "", n0.primary_source || ""].filter(Boolean).join(" · "))));
    }
    el._paint = paint; return el;
  }

  /* ---------- 5. Records ----------
     Dec 1 (JD): vitals out, personal records in; a switcher you can tap instead of a dropdown, and easy to
     move around: pills with a count per muscle group, previous / next arrows, arrow keys and swipe. */
  var CATC = {Chest: "#ff6b81", Back: "#5aa9e6", Legs: "#a6ff3b", Shoulders: "#f9c74f", Biceps: "#b48cf2", Triceps: "#ff9f5a", Abs: "#3bdcff", Cardio: "#4fbfb0"};
  function dateTxt(t) { return new Date(t).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}); }
  function spark(pts, col) {
    if (pts.length < 2) return null;
    var W = 56, H = 18, mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts), sp = mx - mn || 1;
    var svg = s("svg", {viewBox: "0 0 " + W + " " + H, class: "hx-spark", "aria-hidden": "true"});
    svg.appendChild(s("polyline", {points: pts.map(function (v, i) { return (i / (pts.length - 1) * (W - 2) + 1).toFixed(1) + "," + (H - 2 - (v - mn) / sp * (H - 4)).toFixed(1); }).join(" "), fill: "none", stroke: col, "stroke-width": 1.6, "stroke-linejoin": "round", "stroke-linecap": "round"}));
    return svg;
  }
  function recordsCard(api) {
    var body = h("div", {class: "hx-col"}), el = card("Personal records", h("span", {class: "hc-cap"}, "best estimated 1RM per lift"), body, "hx-rec");
    var x0 = 0;
    el.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, {passive: true});
    el.addEventListener("touchend", function (e) { var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); }, {passive: true});
    var cats = ["All"];
    function step(d) { var i = cats.indexOf(ST.cat); ST.cat = cats[(Math.max(0, i) + d + cats.length) % cats.length]; paint(); var on = el.querySelector(".hx-pill.on"); if (on && on.scrollIntoView) on.scrollIntoView({block: "nearest", inline: "center"}); }
    function paint() {
      body.innerHTML = "";
      if (!C.lifts.rows) { body.appendChild(wait(C.lifts, "lifts")); return; }
      var prs = C.lifts.rows.filter(function (r) { return /^true$/i.test(String(r.is_pr)) && num(r.e1rm_lb); });
      var count = {}; prs.forEach(function (r) { if (r.category) count[r.category] = (count[r.category] || 0) + 1; });
      cats = ["All"].concat(Object.keys(count).sort(function (a, b) { return count[b] - count[a]; }));
      if (cats.indexOf(ST.cat) < 0) ST.cat = "All";
      var pills = h("div", {class: "hx-pills", role: "tablist", "aria-label": "Muscle group"}, cats.map(function (c) {
        var n = c === "All" ? prs.length : count[c], col = CATC[c] || "var(--accent)";
        return h("button", {type: "button", role: "tab", class: "hx-pill" + (c === ST.cat ? " on" : ""), "aria-selected": c === ST.cat ? "true" : "false", style: "--c:" + col,
          onclick: function () { ST.cat = c; paint(); }}, h("i"), c, h("em", null, String(n)));
      }));
      pills.addEventListener("keydown", function (e) { if (e.key === "ArrowRight") { e.preventDefault(); step(1); } else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); } });
      body.appendChild(h("div", {class: "hx-pillbar"}, h("button", {type: "button", class: "hx-arr", "aria-label": "Previous muscle group", onclick: function () { step(-1); }}, "‹"), pills,
        h("button", {type: "button", class: "hx-arr", "aria-label": "Next muscle group", onclick: function () { step(1); }}, "›")));
      var byEx = {};
      prs.forEach(function (r) { if (ST.cat !== "All" && r.category !== ST.cat) return; (byEx[r.exercise] = byEx[r.exercise] || []).push(r); });
      var list = Object.keys(byEx).map(function (k) {
        var arr = byEx[k].sort(function (a, b) { return dayMs(a.date) - dayMs(b.date); }); return {ex: k, last: arr[arr.length - 1], hist: arr.map(function (r) { return num(r.e1rm_lb); })};
      }).sort(function (a, b) { return dayMs(b.last.date) - dayMs(a.last.date); }).slice(0, 6);
      if (!list.length) { body.appendChild(h("div", {class: "hc-empty"}, "No records in the recent log")); return; }
      body.appendChild(h("div", {class: "hx-prs"}, list.map(function (o) {
        var r = o.last, c = CATC[r.category] || "#8a93a6", d = Math.round((Date.now() - dayMs(r.date)) / 86400000);
        return h("div", {class: "hx-pr", style: "--c:" + c, title: o.ex + ": " + r.weight_lb + " lb x " + r.reps + " on " + r.date},
          h("span", {class: "hx-pr-cat"}, r.category || ""), h("b", null, o.ex), spark(o.hist, c),
          h("span", {class: "hx-pr-v"}, Math.round(num(r.e1rm_lb)) + " lb", h("small", null, r.weight_lb + " x " + r.reps)),
          h("small", {class: "hx-pr-d"}, dateTxt(dayMs(r.date)) + (d <= 14 ? " · " + (d <= 0 ? "today" : d + "d ago") : "")));
      })));
    }
    el._paint = paint; return el;
  }

  var base = CC.views.Health;
  if (!base) return;
  CC.views.Health = function (api) {
    var page = base(api), body = page.querySelector(".hv2-body");
    if (!body) return page;
    var cards = [recordsCard(api), ringsCard(api), stepsCard(api), heartCard(api), stagesCard(api)];
    cards.forEach(function (c) { body.appendChild(c); c._paint(); });
    function repaint() { cards.forEach(function (c) { c._paint(); }); }
    loadTail(api, "daily", repaint); loadTail(api, "nights", repaint); loadTail(api, "lifts", repaint);
    return page;
  };
})();
