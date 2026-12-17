/* Command Center: Watchtower (rail button + Wall tile). Owner: Atlas (claude). Dec 3 2026.

   JD (Dec 3): one routine patrol per AI, four passes a day, all reporting to Atlas, who is the Watchtower, with its
   own interface on the dashboard. This page shows, per agent: when its patrol last checked in, the last
   passes as a strip of verdict squares, and every routine that is late or failed. Plus the next pass
   countdown, the open routine alerts, and a map of every routine.

   The visible name is CC.watchName, so a rename is one line. The internal key stays "Watchtower".

   Data (hub sheets reader, no token), all on Admin Data:
     Routines  the registry (agent, cadence_min, last_run, last_status)
     Patrols   one row per patrol pass (pass_time, agent, patrol, checked, ..., verdict, details)
   Dec 7 (JD): the message board is the Messages tab of Command Center Data again (the Switchboard is backup only), so open
   alert rows are read from there, not from the Switchboard. Every problem now shows who owns the routine and who can fix it.
     Messages (Command Center Data)  open rows of type alert are listed as alerts
   Late rule (same as the patrols): last_run older than cadence plus max(30 min, cadence / 4). */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}};
  CC.watchName = "Watchtower";
  CC.catLabel = CC.catLabel || {};
  CC.catLabel["Watchtower"] = CC.watchName;
  /* Dec 3 (JD): rail only, no Wall tile (a tile squeezes the ten cards). */
  CC.subPages = CC.subPages || {};
  CC.subPages.watchtower = {view: "Watchtower", cat: "Watchtower", back: "wall", label: "Watchtower"};

  var ADMIN = "1_CstkGl_8mQStmX2r2dIZNJ29CHKFpQApFlS0kIJrxA", G_ROUT = "0", G_PAT = "1188954975", MSGS = "1w9xuc3IyVLkLRSyNTEVdaWlZQ54NCOVKyjW-E-xYGvY", G_MSG = "852169438";
  var C_R = {rows: null, header: null, err: null}, C_K = {rows: null, header: null, err: null}, C_S = {rows: null, header: null, err: null};
  var AG = [{k: "claude", name: "Atlas", role: "Watchtower and patrol", patrol: "claude-patrol"},
    {k: "luna", name: "Luna", role: "Data pipes", patrol: "luna-patrol"},
    {k: "argus", name: "Argus", role: "Public side", patrol: "argus-patrol"}];
  var PASSES = [[0, 5], [6, 5], [12, 5], [18, 5]];
  var TZ = "America/New_York", root = null, timer = null;
  var WHO = {claude: "Atlas", luna: "Luna", argus: "Argus", jd: "JD"};

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { var v = attrs[k]; if (v == null || v === false) return; if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { add(el, x); }); else el.appendChild(typeof c === "object" ? c : document.createTextNode(String(c))); }
  var NS = "http://www.w3.org/2000/svg";
  function sv(tag, attrs) { var el = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); }); return el; }
  function colCI(H, n) { for (var i = 0; i < (H || []).length; i++) if (String(H[i]).trim().toLowerCase() === n) return i; return null; }
  function ms(x) { if (x == null || x === "") return null; if (typeof x === "number") return x > 3e11 ? x : null; var t = Date.parse(x); if (!isNaN(t)) return t;
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?)?/i.exec(String(x)); if (!m) return null;
    return new Date(+m[3], +m[1] - 1, +m[2], m[4] ? +m[4] % 12 + (/pm/i.test(m[6] || "") ? 12 : 0) : 0, m[5] ? +m[5] : 0).getTime(); }
  function ago(t) { if (!t) return "never"; var d = Math.max(0, Date.now() - t) / 60000; if (d < 1) return "just now"; if (d < 60) return Math.round(d) + " min ago"; d /= 60; if (d < 24) return Math.round(d) + " h ago"; return Math.round(d / 24) + " d ago"; }
  function span(mn) { if (mn < 60) return Math.round(mn) + " min"; if (mn < 1440) return (Math.round(mn / 6) / 10) + " h"; return Math.round(mn / 1440) + " d"; }
  function agentOf(v) { v = String(v || "").toLowerCase(); if (/claude|atlas/.test(v)) return "claude"; if (/argus|dots|chatgpt/.test(v)) return "argus"; return "luna"; }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function etParts(t) { var p = new Intl.DateTimeFormat("en-US", {timeZone: TZ, hour: "numeric", minute: "numeric", hourCycle: "h23"}).formatToParts(new Date(t)), o = {}; p.forEach(function (x) { o[x.type] = +x.value; }); return o; }
  function clock(t) { return new Date(t).toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit", timeZone: TZ}); }

  /* ───────── data ───────── */
  /* JD, Dec 17 2026: a routine turns amber only once it has been overdue a full 24 hours; under that it stays green. */
  var AMBER_AFTER = 24 * 3600000;
  function routines() {
    if (!C_R.rows) return null;
    var H = C_R.header, ix = {};
    ["routine", "routine_id", "cadence_min", "last_run", "last_status", "agent", "writer", "category", "status", "module", "tab", "runs_on", "frequency"].forEach(function (n) { ix[n] = colCI(H, n); });
    function g(r, n) { return ix[n] != null && r[ix[n]] != null ? String(r[ix[n]]).trim() : ""; }
    var HIDE = /contacts.?pro|north-country-circle|^daily-ten/i, now = Date.now();
    return C_R.rows.filter(function (r) { return g(r, "routine") && !HIDE.test([g(r, "category"), g(r, "routine_id"), g(r, "tab"), g(r, "module")].join(" ")) && ["merged", "disabled", "retired", "done"].indexOf(g(r, "status").toLowerCase()) < 0; })
      .map(function (r) {
        var o = {name: g(r, "routine"), id: g(r, "routine_id"), cad: Number(g(r, "cadence_min")) || 0, t: ms(g(r, "last_run")), st: g(r, "last_status"), agent: agentOf(g(r, "agent") || g(r, "writer")), runs: g(r, "runs_on"), freq: g(r, "frequency")};
        var grace = Math.max(30, o.cad / 4) * 60000, qw = quietWin(o);
        if (/fail|error/i.test(o.st)) { o.cls = "bad"; o.why = "Failed last run"; }
        else if (!o.cad) { o.cls = "idle"; o.why = "No schedule (on demand or one time)"; }
        else if (!o.t) { o.cls = "never"; o.why = "Has never reported a run"; }
        else if (qw && qw.out && o.t >= qw.lastEnd - o.cad * 60000 - grace) { o.cls = "good"; o.why = "Resting until " + qw.s + " AM (runs " + qw.s + " AM to " + (qw.e - 12) + " PM only), last ran " + ago(o.t); }
        else if (now - o.t > o.cad * 60000 + grace + AMBER_AFTER) { o.cls = "warn"; o.why = "Late: last ran " + ago(o.t) + ", expected every " + span(o.cad); }
        else { o.cls = "good"; o.why = "On schedule, last ran " + ago(o.t); }
        o.fix = fixPlan(o, grace);
        return o;
      });
  }
  /* Routines that only run inside a daily window (e.g. "hourly 8 a.m.-8 p.m., no overnight runs") are not late while the window is closed. */
  function quietWin(o) {
    var m = /(\d{1,2})\s*a\.?m\.?\s*[\u2013-]\s*(\d{1,2})\s*p\.?m\.?/i.exec(o.freq || ""); if (!m || !/overnight|window/i.test(o.freq)) return null;
    var s = +m[1], e = +m[2] % 12 + 12, p = etParts(Date.now()), out = p.hour >= e || p.hour < s;
    if (!out) return {out: false};
    var back = p.hour >= e ? (p.hour - e) * 60 + p.minute : (p.hour + 24 - e) * 60 + p.minute;
    return {out: true, s: s, e: e, lastEnd: Date.now() - back * 60000};
  }
  /* Who owns a problem routine, who can actually fix it, and whether JD has to step in. Owner = whose routine it is.
     Fixer = whoever controls where it runs: the owner agent, or JD when it lives in a script only JD can deploy. */
  function fixPlan(o, grace) {
    if (o.cls === "good" || o.cls === "idle") return null;
    var byJd = /apps script/i.test(o.runs || ""), now = Date.now(), over = 0;
    if (o.cls === "warn" && o.t) over = (now - (o.t + o.cad * 60000 + grace)) / 3600000; else if (o.cls === "bad" && o.t) over = (now - o.t) / 3600000;
    var stuck = over >= 12, jd = byJd || stuck, a = WHO[o.agent];
    var act = o.cls === "bad" ? a + " re-runs it once and posts why it failed." : o.cls === "never" ? a + " adds the line that writes its last run to the Routines row, so it reports in." : a + " checks the job is enabled, runs it once and reports back.";
    if (byJd) act = "JD deploys the updated script by hand; " + a + " can only prepare it.";
    else if (stuck) act += " Overdue " + Math.round(over) + " h, so JD should decide whether to keep or retire it.";
    return {owner: o.agent, fixer: byJd ? "jd" : o.agent, jd: jd, action: act, over: over};
  }
  function keeps() {
    if (!C_K.rows) return null;
    var H = C_K.header, ix = {};
    ["pass_time", "agent", "patrol", "checked", "late", "failed", "fixed", "verdict", "details"].forEach(function (n) { ix[n] = colCI(H, n); });
    function g(r, n) { return ix[n] != null && r[ix[n]] != null ? String(r[ix[n]]).trim() : ""; }
    return C_K.rows.map(function (r) { return {t: ms(g(r, "pass_time")), agent: agentOf(g(r, "agent")), checked: Number(g(r, "checked")) || 0, late: Number(g(r, "late")) || 0, failed: Number(g(r, "failed")) || 0, fixed: g(r, "fixed"), verdict: g(r, "verdict").toLowerCase(), details: g(r, "details")}; })
      .filter(function (k) { return k.t; }).sort(function (a, b) { return a.t - b.t; });
  }
  /* Open alert rows on the Messages board (Command Center Data), newest first. to = who it is addressed to. */
  function alerts() {
    if (!C_S.rows) return null;
    var H = C_S.header, ix = {};
    ["id", "from", "to", "type", "text", "status", "time", "severity (good/progress/blocked)"].forEach(function (n) { ix[n] = colCI(H, n); });
    function g(r, n) { var v = ix[n] != null ? r[ix[n]] : ""; return v == null ? "" : String(v); }
    var cut = Date.now() - 14 * 864e5;
    return C_S.rows.filter(function (r) { return /^alert$/i.test(g(r, "type").trim()) && !/done|closed|resolved|wontdo|fixed/i.test(g(r, "status")) && (ms(g(r, "time")) || 0) > cut; })
      .map(function (r) { var to = g(r, "to").trim().toLowerCase(); return {id: g(r, "id"), from: g(r, "from"), to: to, owner: /jd/.test(to) ? "jd" : to === "all" ? "all" : agentOf(to), jd: /^jd$/.test(to), text: g(r, "text").replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, "").replace(/\s+/g, " ").replace(/^ROUTINE ALERT\s*\|\s*/i, "").trim(), t: ms(g(r, "time")) || 0}; })
      .sort(function (a, b) { return b.t - a.t; });
  }

  /* ───────── pieces ───────── */
  function ring(pct, cls, size) {
    var r = 44, c = 2 * Math.PI * r, svg = sv("svg", {viewBox: "0 0 110 110", width: size, height: size, class: "wtx-ring " + cls});
    svg.appendChild(sv("circle", {cx: 55, cy: 55, r: r, class: "wtx-rt"}));
    svg.appendChild(sv("circle", {cx: 55, cy: 55, r: r, class: "wtx-rv", "stroke-dasharray": (c * pct / 100) + " " + c, transform: "rotate(-90 55 55)"}));
    return svg;
  }
  function nextPass() {
    var now = Date.now(), best = null;
    for (var d = 0; d < 2; d++) PASSES.forEach(function (p) {
      var base = new Date(now + d * 864e5), probe = now + d * 864e5, e = etParts(probe), t = probe + ((p[0] - e.hour) * 60 + (p[1] - e.minute)) * 60000;
      if (t > now && (best == null || t < best)) best = t;
    });
    return best;
  }
  function verdictCls(v) { return v === "ok" ? "good" : v === "warn" ? "warn" : v === "bad" ? "bad" : "idle"; }

  function agentCol(a, R, K) {
    var mine = R.filter(function (r) { return r.agent === a.k; }), mk = K.filter(function (k) { return k.agent === a.k; }), last = mk[mk.length - 1];
    var probs = mine.filter(function (r) { return r.cls === "bad" || r.cls === "warn" || r.cls === "never"; });
    probs.sort(function (x, y) { var o = {bad: 0, warn: 1, never: 2}; return o[x.cls] - o[y.cls]; });
    var stale = last ? (Date.now() - last.t) / 3600000 : null, kcls = !last ? "idle" : stale > 7 ? "bad" : stale > 6.5 ? "warn" : "good";
    var okN = mine.filter(function (r) { return r.cls === "good" || r.cls === "idle"; }).length;
    var strip = h("div", {class: "wtx-strip"}), recent = mk.slice(-12);
    for (var i = 0; i < 12 - recent.length; i++) strip.appendChild(h("i", {class: "wtx-sq none", title: "No pass yet"}));
    recent.forEach(function (k) { strip.appendChild(h("i", {class: "wtx-sq " + verdictCls(k.verdict), title: clock(k.t) + " · " + (k.verdict || "?") + (k.details ? " · " + k.details : "")})); });
    return h("section", {class: "wtx-col"},
      h("div", {class: "wtx-ch"}, h("span", {class: "wtx-mono " + a.k}, a.name.slice(0, 2)), h("div", null, h("h3", null, a.name), h("small", null, a.role))),
      h("div", {class: "wtx-keep " + kcls},
        h("div", {class: "wtx-kt"}, h("i", {class: "wtx-dot"}), h("b", null, !last ? "Patrol not started" : "Patrol checked " + ago(last.t))),
        h("small", null, !last ? "Waiting for its first pass in the Patrols tab" : last.checked + " routines checked · " + (last.late + last.failed) + " problems reported")),
      h("div", {class: "wtx-lab"}, "Last 12 passes"), strip,
      h("div", {class: "wtx-mt"}, okN + " of " + mine.length + " routines fine" + (probs.length ? " · " + probs.length + " need a look" : "")));
  }

  function paint() {
    if (!root) return;
    var body = root.querySelector(".wtx-body"); body.innerHTML = "";
    var R = routines(), K = keeps() || [], A = alerts() || [];
    if (!R) { body.appendChild(h("div", {class: "wtx-empty"}, C_R.err ? "Couldn't read the routine list. " + C_R.err : "Reading the routine list...")); return; }
    var needJd = R.filter(function (r) { return r.fix && r.fix.jd; }).length + A.filter(function (o) { return o.jd; }).length;
    var tot = R.length, good = R.filter(function (r) { return r.cls === "good" || r.cls === "idle"; }).length, late = R.filter(function (r) { return r.cls === "warn"; }).length,
      bad = R.filter(function (r) { return r.cls === "bad"; }).length, never = R.filter(function (r) { return r.cls === "never"; }).length;
    var pct = tot ? Math.round(good / tot * 100) : 0, cls = pct >= 90 ? "good" : pct >= 70 ? "warn" : "bad";
    var np = nextPass(), mins = np ? Math.round((np - Date.now()) / 60000) : null;
    function kpi(v, l, c) { return h("div", {class: "wtx-kpi " + (c || "")}, h("b", null, String(v)), h("span", null, l)); }
    body.appendChild(h("div", {class: "wtx-top"},
      h("div", {class: "wtx-hero " + cls}, ring(pct, cls, 96), h("div", null, h("b", null, good + " / " + tot), h("span", null, "routines on schedule"))),
      kpi(late, "late", late ? "warn" : ""), kpi(bad, "failed", bad ? "bad" : ""), kpi(never, "never reported", never ? "warn" : ""), kpi(needJd, "need JD", needJd ? "bad" : ""),
      h("div", {class: "wtx-next"}, h("b", null, mins == null ? "-" : mins >= 60 ? Math.floor(mins / 60) + " h " + (mins % 60) + " min" : mins + " min"), h("span", null, "until the next patrol pass"), h("small", null, "Passes at 12:05 and 6:05, AM and PM"))));
    body.appendChild(h("div", {class: "wtx-panel wtx-dots"}, h("h4", null, "Every routine, one dot each"), dotMap(R),
      h("div", {class: "wtx-leg"}, [["good", "on schedule"], ["warn", "late"], ["bad", "failed"], ["never", "never reported"], ["idle", "on demand"]].map(function (p) { return h("span", null, h("i", {class: "wtx-c " + p[0]}), p[1]); })),
      detail(R)));
    body.appendChild(fixPanel(R));
    body.appendChild(h("div", {class: "wtx-cols"}, AG.map(function (a) { return agentCol(a, R, K); }).concat([h("section", {class: "wtx-panel"}, h("h4", null, "Open alerts on the board"),
      C_S.rows ? (A.length ? A.slice(0, 5).map(function (o) { return h("div", {class: "wtx-al" + (o.jd ? " jd" : "")}, h("i", {class: "wtx-dot"}), h("b", {title: o.text}, o.text), h("small", null, "to " + (WHO[o.owner] || "everyone") + " · " + ago(o.t))); })
        : h("div", {class: "wtx-ok"}, "No open alert rows on the Messages board")) : h("div", {class: "wtx-ok"}, "Reading the board..."))])));
  }

  function chip(k, extra) { return h("span", {class: "wtx-who " + k + (extra ? " " + extra : "")}, h("i", {class: "wtx-mono sm " + k}, (WHO[k] || "?").slice(0, 2)), WHO[k] || k); }
  /* Every routine that is not green: whose it is, who can fix it, and what to ask. JD only acts where the row says JD. */
  function fixPanel(R) {
    var P = R.filter(function (r) { return r.fix; }).sort(function (x, y) { var o = {bad: 0, warn: 1, never: 2}; return (y.fix.jd - x.fix.jd) || o[x.cls] - o[y.cls] || x.name.localeCompare(y.name); });
    var A = alerts() || [];
    return h("div", {class: "wtx-panel wtx-fixp"}, h("h4", null, "Who fixes what"),
      P.length ? h("div", {class: "wtx-fxl"},
        h("div", {class: "wtx-fx wtx-fxh"}, h("span"), h("span", null, "Routine"), h("span", null, "Owner"), h("span", null, "Can fix it"), h("span", null, "What happens next")),
        P.map(function (r) {
          var al = A.filter(function (o) { return (r.id && o.text.indexOf(r.id) >= 0); })[0];
          return h("button", {type: "button", class: "wtx-fx " + r.cls, onclick: function () { SEL = r.id || r.name; paint(); }},
            h("i", {class: "wtx-dot"}), h("b", null, r.name, h("small", null, r.why)), chip(r.fix.owner), chip(r.fix.fixer, r.fix.jd ? "jd" : ""),
            h("span", {class: "wtx-act2"}, r.fix.action, al ? h("em", null, " Asked on the board " + ago(al.t) + ".") : null));
        }))
        : h("div", {class: "wtx-ok"}, "Nothing needs a fix. Every routine is on schedule."),
      h("div", {class: "wtx-how"}, "Owner is whose routine it is. Can fix it is who controls the job. You only act where it says JD; otherwise the agent fixes it on its next patrol or when its alert row is picked up."));
  }

  /* One dot per routine, grouped by agent. Click a dot for the routine's own card. */
  var SEL = null;
  function dotMap(R) {
    var map = h("div", {class: "wtx-map"});
    AG.forEach(function (a) {
      var mine = R.filter(function (r) { return r.agent === a.k; }).sort(function (x, y) { var o = {bad: 0, warn: 1, never: 2, good: 3, idle: 4}; return o[x.cls] - o[y.cls] || x.name.localeCompare(y.name); });
      map.appendChild(h("div", {class: "wtx-mg"}, h("div", {class: "wtx-mgh"}, h("span", {class: "wtx-mono sm " + a.k}, a.name.slice(0, 2)), h("b", null, a.name), h("small", null, mine.length + " routines")),
        h("div", {class: "wtx-cells"}, mine.map(function (r) {
          var key = r.id || r.name;
          return h("button", {type: "button", class: "wtx-d " + r.cls + (SEL === key ? " on" : ""), title: r.name + " · " + r.why, "aria-label": r.name + ": " + r.why, "data-k": key, onclick: function () { SEL = SEL === key ? null : key; paint(); }});
        }))));
    });
    return map;
  }

  /* How worried should JD be? 0 fine, 1 minor, 2 worth a look, 3 serious. */
  function worry(r) {
    if (r.cls === "good" || r.cls === "idle") return {lv: 0, label: "Not worried", why: "Running as expected."};
    if (r.cls === "never") return {lv: 1, label: "Minor", why: "It has a schedule but has never logged a run. Most likely it was never wired to report in, not that it is broken."};
    if (r.cls === "bad") return {lv: 3, label: "Serious", why: "Its last run failed, so whatever it feeds is not updating until someone fixes it."};
    var late = r.t && r.cad ? (Date.now() - r.t) / (r.cad * 60000) : 0;
    if (late < 1.5) return {lv: 1, label: "Minor", why: "A little behind schedule. Often a slow run that catches up on its own."};
    if (late < 4) return {lv: 2, label: "Worth a look", why: "Has missed more than one run. Something may be stuck."};
    return {lv: 3, label: "Serious", why: "Has missed many runs in a row, so it has probably stopped."};
  }
  function meter(w) {
    var segs = [0, 1, 2, 3].map(function (i) { return h("i", {class: i <= w.lv && w.lv > 0 ? "on l" + w.lv : (w.lv === 0 && i === 0 ? "on l0" : "")}); });
    return h("div", {class: "wtx-worry l" + w.lv}, h("small", null, "Should we worry?"), h("div", {class: "wtx-wm"}, segs), h("b", null, w.label), h("span", null, w.why));
  }
  /* What has been done about it, and by whom: the newest patrol note that names this routine. */
  function remedy(r) {
    var K = keeps(), key = [r.id, r.name].filter(Boolean).map(function (x) { return x.toLowerCase(); });
    if (K) for (var i = K.length - 1; i >= 0; i--) {
      var k = K[i], txt = (k.details + " " + k.fixed).toLowerCase();
      if (key.some(function (x) { return txt.indexOf(x) >= 0; })) {
        var who = AG.filter(function (a) { return a.k === k.agent; })[0];
        var line = k.details.split(/[.;\n]/).filter(function (p) { return key.some(function (x) { return p.toLowerCase().indexOf(x) >= 0; }); })[0] || k.details;
        return {who: who ? who.name : "Patrol", t: k.t, text: line.trim().slice(0, 220)};
      }
    }
    return null;
  }
  function detail(R) {
    var r = SEL ? R.filter(function (x) { return (x.id || x.name) === SEL; })[0] : null, np = nextPass();
    if (!r) return h("div", {class: "wtx-detail idle"}, h("small", null, "Tap any dot to see that routine: when it last ran, how often it should, and who is handling it."));
    var own = AG.filter(function (a) { return a.k === r.agent; })[0].name, due = r.cad && r.t ? r.t + r.cad * 60000 : null;
    var how = r.cls === "good" || r.cls === "idle" ? "Nothing to do." : own + " fixes it if it can, otherwise posts an alert row on the Messages board. The next patrol pass is at " + (np ? clock(np) : "-") + (r.cls === "bad" ? "; JD is flagged if it stays red." : ".");
    return h("div", {class: "wtx-detail " + r.cls},
      h("div", {class: "wtx-dh"}, h("i", {class: "wtx-dot"}), h("b", null, r.name), h("span", {class: "wtx-chip"}, own)),
      h("div", {class: "wtx-dg"}, h("div", null, h("small", null, "State"), h("b", null, r.why)), h("div", null, h("small", null, "Last ran"), h("b", null, r.t ? ago(r.t) + " (" + clock(r.t) + ")" : "never")),
        h("div", null, h("small", null, "Should run"), h("b", null, r.cad ? "every " + span(r.cad) : "on demand or one time")), h("div", null, h("small", null, "Next due"), h("b", null, due ? (due < Date.now() ? "overdue since " + clock(due) : clock(due)) : "-"))),
      meter(worry(r)),
      h("div", {class: "wtx-dg wtx-own"}, h("div", null, h("small", null, "Owner"), chip(r.agent)),
        h("div", null, h("small", null, "Can fix it"), r.fix ? chip(r.fix.fixer, r.fix.jd ? "jd" : "") : h("b", null, "Nothing to fix")),
        h("div", {class: "wtx-span2"}, h("small", null, "JD needs to act?"), h("b", null, !r.fix ? "No" : r.fix.jd ? "Yes. " + r.fix.action : "No. " + WHO[r.fix.fixer] + " handles it."))),
      (function () {
        var m = remedy(r), good = r.cls === "good" || r.cls === "idle";
        if (m) return h("div", {class: "wtx-act"}, h("small", null, "Action taken"), h("b", null, m.who + " · " + ago(m.t)), h("span", null, m.text));
        return h("div", {class: "wtx-act none"}, h("small", null, "Action taken"), h("b", null, good ? "None needed" : "None yet"), h("span", null, good ? "" : how));
      })());
  }

  function load(api, force) {
    var url = sheetsUrl(api); if (!CC.fetchSheetPaginated) return;
    function done() { if (root && root.isConnected) paint(); notify(); }
    CC.fetchSheetPaginated({sheetId: ADMIN, gid: G_ROUT, cap: 300, cache: C_R, onDone: done, force: force, quiet: !!force, sheetsUrl: url, errLabel: "Could not read Routines"});
    CC.fetchSheetPaginated({sheetId: ADMIN, gid: G_PAT, cap: 2000, cache: C_K, onDone: done, force: force, quiet: true, sheetsUrl: url, errLabel: "Could not read Patrols"});
    CC.fetchSheetPaginated({sheetId: MSGS, gid: G_MSG, cap: 5000, cache: C_S, onDone: done, force: force, quiet: true, sheetsUrl: url, errLabel: "Could not read the Messages tab"});
  }

  CC.views.Watchtower = function (api) {
    root = h("div", {class: "wtx"}, h("div", {class: "hp-head"}, h("div", {class: "wtx-sub crumb-left"}, "Is every routine running on time, and who fixes it when not?")), h("div", {class: "wtx-body"}));
    paint(); load(api, false);
    clearInterval(timer);
    timer = setInterval(function () { if (!root || !root.isConnected) { clearInterval(timer); timer = null; return; } if (!document.hidden) { load(api, true); paint(); } }, 5 * 60 * 1000);
    return root;
  };


  /* ───────── shared with the rail meter and the top bar ───────── */
  var subs = [], booted = false;
  function notify() { updatePill(); subs.forEach(function (f) { try { f(); } catch (e) {} }); }
  /* The one set of routine health rules (rail meter, top bar pill and this page all read it). */
  CC.watchRoutines = function () { return routines(); };
  CC.watchSelect = function (id) { SEL = id || null; if (CC.go) CC.go("watchtower"); };
  CC.watchEnsure = function (cb) { if (cb && subs.indexOf(cb) < 0) subs.push(cb); bootLoad(); };
  function bootLoad() {
    if (booted) return;
    (function wait(n) {
      if (CC.api && CC.api.data) { booted = true; load(CC.api, false); setInterval(function () { if (!document.hidden) load(CC.api, true); }, 5 * 60 * 1000); return; }
      if (n < 90) setTimeout(function () { wait(n + 1); }, 1000);
    })(0);
  }
  var pill = null;
  function mountPill() {
    if (pill) return;
    var host = document.querySelector(".tb-status"); if (!host) return;
    pill = h("button", {type: "button", class: "wt-pill off", id: "wtpill", title: "Watchtower: routines on schedule", onclick: function () { if (CC.go) CC.go("watchtower"); }}, h("i", {class: "wt-dot"}), h("b", null, ""), h("span", null, "on schedule"));
    host.insertBefore(pill, host.firstChild);
  }
  function updatePill() {
    mountPill(); if (!pill) return;
    var R = routines(); if (!R || !R.length) return;
    var good = R.filter(function (r) { return r.cls === "good" || r.cls === "idle"; }).length, pct = Math.round(good / R.length * 100);
    pill.className = "wt-pill " + (pct >= 90 ? "good" : pct >= 70 ? "warn" : "bad");
    pill.querySelector("b").textContent = pct + "%";
    pill.title = "Watchtower: " + good + " of " + R.length + " routines on schedule. Click to open.";
  }
  (function init() {
    if (!document.body || document.readyState === "loading") { document.addEventListener("DOMContentLoaded", init, {once: true}); return; }
    setTimeout(function () { mountPill(); bootLoad(); }, 600);
  })();

  CC.views.WatchtowerData = function () { return h("div", {class: "wtx"}, h("div", {class: "wtx-empty"}, "Routines and Patrols live in Admin Data. Open the sheet from the Watchtower page.")); };
})();
