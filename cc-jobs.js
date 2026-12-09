/* Command Center: Job Leads page (Personal > Job Leads). Owner: Atlas (claude). Dec 9 2026.

   JD (Dec 9): job tracking gets its own data sheet and its own dashboard page, reached from Personal next
   to Faith. Only high-probability jobs are shown. Near misses sit in a tucked-away "Long shots" section and
   old applications in "History".

   Sheet: Job Leads Data (1vx4B-tQTa1WfhnkVQi3mF_RcotsQTVWKrX0bNeCdY4E), folder COMMAND CENTER.
     Jobs        gid 101  verified high-odds jobs and any job JD chose to apply to (main table)
     Long Shots  gid 102  verified near misses (long shot floor up to the odds floor)
     Job Leads   gid 103  raw incoming leads (status new, manual-check, verified, rejected, applied)
     History     gid 104  older applications and passed jobs
     Job Model   gid 105  weights, odds floor, notify threshold, long shot floor, last check
   Same columns on Jobs, Long Shots and History. Odds is a formula in the sheet (column R), never typed.
   Reading: the hub's sheets reader (sheets_url in Command Center Data > Config), like every other page.
   Read only. Wiring notes: JOB-LEADS-WIRING.md in the repo root. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}};
  CC.catLabel = CC.catLabel || {};
  CC.catLabel["JobLeads"] = "Job Leads";
  CC.subPages = CC.subPages || {};
  CC.subPages.jobs = {view: "JobLeads", cat: "JobLeads", back: "personal", label: ""};

  var SHEET = "1vx4B-tQTa1WfhnkVQi3mF_RcotsQTVWKrX0bNeCdY4E";
  var TABS = {jobs: "101", shots: "102", leads: "103", hist: "104", model: "105"};
  var DAY = 86400000, TZ = "America/New_York", CAP = 600;
  var STATUS_CLS = {found: "found", drafting: "found", applied: "applied", interview: "good", offer: "good", rejected: "bad", passed: "mute", "long shot": "warn"};
  var FACTORS = [["exp_match", "Experience"], ["skills_match", "Skills"], ["role_fit", "Role fit"], ["competition", "Competition"], ["pay_vs_level", "Pay"]];
  var C = {}; Object.keys(TABS).forEach(function (k) { C[k] = {rows: null, header: null, err: null}; });
  var root = null, timer = null, API = null, OPEN = {}, SHOW = {shots: false, hist: false};

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { add(el, x); }); else el.appendChild(typeof c === "object" ? c : document.createTextNode(String(c))); }
  var NS = "http://www.w3.org/2000/svg";
  function sv(tag, attrs, kids) { var e = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); (kids || []).forEach(function (c) { if (c) e.appendChild(c); }); return e; }
  function noEmoji(s) { return String(s == null ? "" : s).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ""); }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function sheetLink(gid) { return "https://docs.google.com/spreadsheets/d/" + SHEET + "/edit" + (gid ? "#gid=" + gid : ""); }
  function now() { return API && API.nowMs ? API.nowMs() : Date.now(); }
  function num(v) { var n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-]/g, "")); return isNaN(n) ? null : n; }
  function dayStart(t) { var d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function parseDay(v) {
    var s = String(v == null ? "" : v).trim(); if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12).getTime();
    var t = Date.parse(s); return isNaN(t) ? null : dayStart(t) + 12 * 3600000;
  }
  function agoDays(t) { return t == null ? null : Math.round((dayStart(now()) - dayStart(t)) / DAY); }
  function agoTxt(d) { return d == null ? "" : d <= 0 ? "today" : d === 1 ? "yesterday" : d + " days ago"; }
  function monDay(t) { return t == null ? "" : new Date(t).toLocaleDateString("en-US", {month: "short", day: "numeric"}); }
  function etTime(t) { try { return new Intl.DateTimeFormat("en-US", {timeZone: TZ, hour: "numeric", minute: "2-digit"}).format(new Date(t)); } catch (e) { return ""; } }

  /* ───────── model ───────── */
  function table(key) {
    var c = C[key]; if (!c.rows || !c.header) return null;
    var hd = c.header.map(function (x) { return String(x || "").trim(); });
    var out = [];
    c.rows.forEach(function (r) {
      var o = {}; hd.forEach(function (name, i) { if (name) o[name] = r[i] == null ? "" : r[i]; });
      if (String(o.company || o.id || o.lead_id || "").trim() === "") return;
      out.push(o);
    });
    return out;
  }
  function job(o) {
    var f = {}; FACTORS.forEach(function (x) { f[x[0]] = num(o[x[0]]); });
    var odds = num(o.odds), applied = parseDay(o.dateApplied);
    return {id: o.id, company: noEmoji(o.company), role: noEmoji(o.role), pay: noEmoji(o.pay), link: String(o.link || ""), status: String(o.status || "").trim() || "Found",
      odds: odds, f: f, found: parseDay(o.dateFound), applied: applied, helps: split(o.helps), hurts: split(o.hurts), next: noEmoji(o.next), notes: noEmoji(o.notes)};
  }
  function split(s) { return String(s || "").split("|").map(function (x) { return noEmoji(x).trim(); }).filter(Boolean); }
  function model() {
    var rows = C.model.rows, out = {floor: 75, notify: 75, shot: 55, lastCheck: ""};
    if (!rows) return out;
    rows.forEach(function (r) {
      var k = String(r[0] || "").toLowerCase(), v = r[1];
      if (k.indexOf("odds floor") === 0) out.floor = num(v) || out.floor;
      else if (k.indexOf("notify") === 0) out.notify = num(v) || out.notify;
      else if (k.indexOf("long shot floor") === 0) out.shot = num(v) || out.shot;
      else if (k.indexOf("last claude check") === 0 || k.indexOf("last check") === 0) out.lastCheck = String(v || "");
    });
    return out;
  }
  function tier(odds, M) { return odds == null ? "none" : odds >= M.floor ? "good" : odds >= M.shot ? "warn" : "bad"; }

  /* ───────── pieces ───────── */
  function ring(odds, M, size) {
    var s = size || 54, r = s / 2 - 5, circ = 2 * Math.PI * r, p = odds == null ? 0 : Math.max(0, Math.min(100, odds)) / 100;
    var t = tier(odds, M);
    var svg = sv("svg", {viewBox: "0 0 " + s + " " + s, width: s, height: s, class: "jb-ring " + t, role: "img", "aria-label": odds == null ? "Odds not scored" : "Odds " + Math.round(odds) + " of 100"}, [
      sv("circle", {cx: s / 2, cy: s / 2, r: r, class: "jb-rt"}),
      sv("circle", {cx: s / 2, cy: s / 2, r: r, class: "jb-rv", "stroke-dasharray": (circ * p).toFixed(1) + " " + circ.toFixed(1), transform: "rotate(-90 " + s / 2 + " " + s / 2 + ")"}),
      /* tick at the odds floor */
      (function () { var a = (M.floor / 100) * 2 * Math.PI - Math.PI / 2; return sv("line", {x1: (s / 2 + (r - 4) * Math.cos(a)).toFixed(1), y1: (s / 2 + (r - 4) * Math.sin(a)).toFixed(1), x2: (s / 2 + (r + 4) * Math.cos(a)).toFixed(1), y2: (s / 2 + (r + 4) * Math.sin(a)).toFixed(1), class: "jb-tick"}); })()
    ]);
    var txt = h("b", {class: "jb-rn"}, odds == null ? "-" : String(Math.round(odds)));
    return h("span", {class: "jb-ringw", style: "width:" + s + "px;height:" + s + "px"}, svg, txt);
  }
  function chip(status) { var k = STATUS_CLS[String(status).toLowerCase()] || "found"; return h("span", {class: "jb-chip " + k}, status); }
  function bars(j) {
    return h("span", {class: "jb-bars"}, FACTORS.map(function (x) {
      var v = j.f[x[0]], k = v == null ? "none" : v >= 65 ? "good" : v >= 45 ? "warn" : "bad";
      return h("i", {class: k, title: x[1] + ": " + (v == null ? "not scored" : Math.round(v)) }, h("u", {style: "height:" + (v == null ? 0 : Math.max(8, Math.min(100, v))) + "%"}));
    }));
  }
  function stat(label, big, sub, kids, cls) {
    return h("div", {class: "jb-tile " + (cls || "")}, h("div", {class: "jb-lab"}, label), kids || h("div", {class: "jb-big"}, big), sub ? h("small", null, sub) : null);
  }

  function top(list, M, leadsNew, shotsN) {
    var best = list.slice().sort(function (a, b) { return (b.odds || 0) - (a.odds || 0); })[0] || null;
    var applied = list.filter(function (j) { return /^(applied|interview|offer)$/i.test(j.status); });
    var lastA = applied.map(function (j) { return j.applied; }).filter(Boolean).sort(function (a, b) { return b - a; })[0];
    var chk = M.lastCheck, cm = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}:\d{2}\s*[AP]M)/i.exec(chk);
    if (cm) chk = new Date(+cm[1], +cm[2] - 1, +cm[3], 12).toLocaleDateString("en-US", {month: "short", day: "numeric"}) + ", " + cm[4].toUpperCase();
    return h("div", {class: "jb-top"},
      stat("Best odds", "", best ? best.company : "No job on the board", h("div", {class: "jb-hero"}, ring(best ? best.odds : null, M, 64), h("div", null, h("b", null, best ? (best.odds == null ? "Not scored" : Math.round(best.odds) + " of 100") : "Nothing yet"), h("span", null, "Floor is " + M.floor)))),
      stat("On the board", String(list.length), list.length === 1 ? "job tracked here" : "jobs tracked here"),
      stat("Applied", String(applied.length), lastA ? "last " + agoTxt(agoDays(lastA)) : "none yet"),
      stat("Incoming", String(leadsNew), leadsNew ? "lead" + (leadsNew === 1 ? "" : "s") + " waiting to be checked" : "nothing waiting", null, leadsNew ? "warn" : ""),
      stat("Long shots", String(shotsN), "tucked away below"),
      stat("Last check", chk || "-", "by the daily Job Leads check", null, "jb-mid"));
  }

  function detail(j) {
    function col(title, items, cls) { return h("div", {class: "jb-dcol " + cls}, h("div", {class: "jb-lab"}, title), items.length ? h("ul", null, items.map(function (x) { return h("li", null, x); })) : h("p", {class: "jb-dnone"}, "None noted")); }
    return h("div", {class: "jb-detail"},
      h("div", {class: "jb-dfac"}, FACTORS.map(function (x) {
        var v = j.f[x[0]], k = v == null ? "none" : v >= 65 ? "good" : v >= 45 ? "warn" : "bad";
        return h("div", {class: "jb-fac"}, h("span", null, x[1]), h("div", {class: "jb-meter " + k}, h("u", {style: "width:" + (v == null ? 0 : Math.max(0, Math.min(100, v))) + "%"})), h("b", null, v == null ? "-" : Math.round(v)));
      })),
      col("Helps", j.helps, "good"), col("Hurts", j.hurts, "bad"),
      h("div", {class: "jb-dcol"}, h("div", {class: "jb-lab"}, "Next"), h("p", null, j.next || "Nothing planned"), j.notes ? [h("div", {class: "jb-lab", style: "margin-top:10px"}, "Notes"), h("p", null, j.notes)] : null));
  }

  function jobTable(list, M, key) {
    var head = h("div", {class: "jb-row jb-hd"}, h("span", null, "Odds"), h("span", null, "Company and role"), h("span", null, "Pay"), h("span", null, "Status"), h("span", null, "Applied"), h("span", null, "Fit"), h("span", null, ""));
    var rows = list.map(function (j) {
      var id = key + ":" + (j.id || j.company), open = !!OPEN[id], d = agoDays(j.applied);
      var r = h("div", {class: "jb-item" + (open ? " open" : "")},
        h("div", {class: "jb-row", tabindex: "0", role: "button", "aria-expanded": String(open), onclick: function () { OPEN[id] = !OPEN[id]; paint(); },
          onkeydown: function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); OPEN[id] = !OPEN[id]; paint(); } }},
          ring(j.odds, M, 46),
          h("span", {class: "jb-who"}, h("b", null, j.company), h("small", null, j.role)),
          h("span", {class: "jb-pay"}, j.pay || "-"),
          chip(j.status),
          h("span", {class: "jb-when"}, j.applied ? [h("b", null, monDay(j.applied)), h("small", null, agoTxt(d))] : h("small", null, "not yet")),
          bars(j),
          j.link ? h("a", {class: "jb-open", href: j.link, target: "_blank", rel: "noopener", onclick: function (e) { e.stopPropagation(); }}, "Posting ↗") : h("span", null)),
        open ? detail(j) : null);
      return r;
    });
    return h("div", {class: "jb-table"}, head, rows);
  }

  function fold(key, title, sub, list, M) {
    var open = SHOW[key];
    return h("div", {class: "jb-fold" + (open ? " open" : "")},
      h("button", {type: "button", class: "jb-foldh", "aria-expanded": String(open), onclick: function () { SHOW[key] = !SHOW[key]; paint(); }},
        h("span", {class: "jb-chev"}), h("b", null, title), h("span", {class: "jb-count"}, String(list.length)), h("small", null, sub)),
      open ? (list.length ? jobTable(list, M, key) : h("div", {class: "jb-empty"}, "Nothing here.")) : null);
  }

  function leadsStrip(leads) {
    if (!leads.length) return null;
    return h("div", {class: "jb-leads"}, h("div", {class: "jb-lab"}, "Incoming leads, not yet on the board"),
      leads.map(function (l) {
        return h("div", {class: "jb-lead"}, chip(l.status || "new"), h("b", null, noEmoji(l.company)), h("span", null, noEmoji(l.role)), h("small", null, noEmoji(l.claude_note || "")));
      }));
  }

  /* ───────── load and paint ───────── */
  function loadAll(force) {
    if (!API || !CC.fetchSheetPaginated) return;
    Object.keys(TABS).forEach(function (k) {
      CC.fetchSheetPaginated({sheetId: SHEET, gid: TABS[k], cap: CAP, cache: C[k], force: force, quiet: !!force, sheetsUrl: sheetsUrl(API), errLabel: "Could not read Job Leads Data (" + k + ")",
        onDone: function () { if (root && root.isConnected) paint(); }});
    });
  }
  function paint() {
    if (!root) return;
    var body = root.querySelector(".jb-body"); body.innerHTML = "";
    var err = Object.keys(C).map(function (k) { return C[k].err; }).filter(Boolean)[0];
    var jobsRaw = table("jobs");
    if (!jobsRaw) { body.appendChild(h("div", {class: "jb-empty big"}, err ? err : "Reading Job Leads Data...")); return; }
    var M = model();
    var jobs = jobsRaw.map(job).sort(function (a, b) { return (b.odds || 0) - (a.odds || 0); });
    var shots = (table("shots") || []).map(job).sort(function (a, b) { return (b.odds || 0) - (a.odds || 0); });
    var hist = (table("hist") || []).map(job).sort(function (a, b) { return (b.applied || b.found || 0) - (a.applied || a.found || 0); });
    var leads = (table("leads") || []).filter(function (l) { return /^(new|manual-check|verified)$/i.test(String(l.status || "").trim()); });
    add(body, [top(jobs, M, leads.length, shots.length), leadsStrip(leads),
      jobs.length ? jobTable(jobs, M, "jobs") : h("div", {class: "jb-empty big"}, "No job at or above " + M.floor + " yet. Only high-odds jobs land here."),
      h("div", {class: "jb-tucked"}, fold("shots", "Long shots", "close, but under the floor of " + M.floor, shots, M), fold("hist", "History", "older applications and passed jobs", hist, M))]);
    var stamp = root.querySelector(".jb-stamp"); if (stamp) { var ts = Math.max.apply(null, Object.keys(C).map(function (k) { return C[k].ts || 0; })); stamp.textContent = ts ? "Read " + etTime(ts) + " ET" : ""; }
  }

  CC.views.JobLeads = function (api) {
    API = api;
    root = h("div", {class: "jb"},
      h("div", {class: "hp-head"},
        h("div", {class: "jb-sub crumb-left"}, "Job Leads Data sheet · odds floor and weights on the Job Model tab"),
        h("span", {class: "jb-stamp"}),
        h("a", {class: "hp-next", href: sheetLink(TABS.jobs), target: "_blank", rel: "noopener"}, "Open sheet ↗")),
      h("div", {class: "jb-body"}));
    paint(); loadAll(false);
    clearInterval(timer);
    timer = setInterval(function () { if (!root || !root.isConnected) { clearInterval(timer); timer = null; return; } if (!document.hidden) loadAll(true); }, 5 * 60 * 1000);
    return root;
  };
})();
