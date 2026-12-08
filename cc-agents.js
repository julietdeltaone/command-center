/* Command Center: Agents section (rail button "Agents"). Owner: Atlas (claude). Dec 3 2026.

   JD (Dec 3): "loop the whole agents thing into the command center and make it a section on the rail",
   plus "an enriched version of the switchboard ... a way for me to preview all the communications
   between the AIs", the way the old Messages tab did. Three views behind one segmented control:

     Messages        every request and reply on the Messages board, by conversation or as one live feed
     Hub Core        one column per agent: usage, routine health, routines
     How it connects wiring diagram: agents -> where they write -> what JD sees

   Data (all through the hub's existing sheets reader, no GitHub token):
     Command Center Data > Messages (gid 852169438, A:J)  the live board; one row per message, threads
                               by the "thread" column (blank = own id). Dec 8 2026: replaced the Admin Data
                               Switchboard mirror (backup only now). Read through the key-protected sheet reader.
     Admin Data > Routines, Usage  same tabs as Hub Core / Admin.
   Text is emoji-cleaned by index.html as it lands. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}};
  CC.subPages = CC.subPages || {};
  CC.subPages.agents = {view: "Agents", cat: "Agents", back: "wall", label: "Agents"};

  var ADMIN_DATA = "1_CstkGl_8mQStmX2r2dIZNJ29CHKFpQApFlS0kIJrxA", ROUT_GID = "0", USAGE_GID = "1498689954", MSG_SHEET = "1w9xuc3IyVLkLRSyNTEVdaWlZQ54NCOVKyjW-E-xYGvY", MSG_GID = "852169438";
    var C_ROUT = {rows: null, header: null, err: null}, C_USE = {rows: null, header: null, err: null}, C_SB = {rows: null, header: null, err: null};
  var AGENTS = [
    {k: "claude", name: "Atlas", role: "Build and checks", usage: "claude-workload-log"},
    {k: "luna", name: "Luna", role: "Meta Muse · data pipes", usage: "usage-reading"},
    {k: "argus", name: "Argus", role: "ChatGPT Dots · public side", usage: "argus-usage-report"}];
  var NAME = {claude: "Atlas", atlas: "Atlas", luna: "Luna", dots: "Argus", argus: "Argus", jd: "JD", all: "Everyone"};
  var ST = {view: "messages", thread: "feed", filter: "all", status: "all", q: "", focus: null, showAll: {}, mobileOpen: false};
  var root = null, timer = null, tabsEl = null, admEl = null;
  /* Opens Agents on one tab; CC.admJump uses it to land on "Routines & tasks" with a routine open. */
  CC.agentsTab = function (v) { ST.view = v; if (CC.go) CC.go("agents"); };

  /* ───────── helpers ───────── */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { add(el, x); }); else el.appendChild(typeof c === "object" ? c : document.createTextNode(String(c))); }
  var NS = "http://www.w3.org/2000/svg";
  function s(tag, attrs, text) { var el = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] != null) el.setAttribute(k, attrs[k]); }); if (text != null) el.textContent = text; return el; }
  function colCI(H, n) { for (var i = 0; i < (H || []).length; i++) if (String(H[i]).trim().toLowerCase() === n) return i; return null; }
  function ms(x) { if (x == null || x === "") return null; if (typeof x === "number") return x > 3e11 ? x : null; var t = Date.parse(x); if (!isNaN(t)) return t;
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?)?/i.exec(String(x)); if (!m) return null;
    return new Date(+m[3], +m[1] - 1, +m[2], m[4] ? +m[4] % 12 + (/pm/i.test(m[6] || "") ? 12 : 0) : 0, m[5] ? +m[5] : 0).getTime(); }
  function ago(t) { if (!t) return "never"; var d = Math.max(0, Date.now() - t) / 60000; if (d < 1) return "just now"; if (d < 60) return Math.round(d) + " min ago"; d /= 60; if (d < 24) return Math.round(d) + " h ago"; return Math.round(d / 24) + " d ago"; }
  var TZ = "America/New_York";
  function clock(t) { return new Date(t).toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit", timeZone: TZ}); }
  function dayKey(t) { return new Date(t).toLocaleDateString("en-US", {timeZone: TZ}); }
  function dayLabel(t) { var k = dayKey(t); if (k === dayKey(Date.now())) return "Today"; if (k === dayKey(Date.now() - 864e5)) return "Yesterday"; return new Date(t).toLocaleDateString("en-US", {weekday: "long", month: "short", day: "numeric", timeZone: TZ}); }
  function when(t) { return dayKey(t) === dayKey(Date.now()) ? clock(t) : new Date(t).toLocaleDateString("en-US", {month: "short", day: "numeric", timeZone: TZ}); }
  function agentOf(v) { v = String(v || "").toLowerCase(); if (/claude|atlas/.test(v)) return "claude"; if (/argus|dots|chatgpt/.test(v)) return "argus"; return "luna"; }
  function who(v) { v = String(v || "").toLowerCase().trim(); if (v === "dots" || v === "argus" || v === "chatgpt") return "argus"; if (v === "muse") return "luna"; if (v === "atlas") return "claude"; return v || "jd"; }
  function cadText(m) { if (!m) return ""; if (m < 60) return "every " + m + " min"; if (m < 1440) return "every " + Math.round(m / 60) + " h"; if (m === 1440) return "daily"; if (m === 10080) return "weekly"; return "every " + Math.round(m / 1440) + " d"; }
  function worst(list) { var r = {bad: 3, warn: 2, good: 1}, w = null; list.forEach(function (x) { if (!w || r[x] > r[w]) w = x; }); return w || "idle"; }
  function mono(k, big) { k = who(k); return h("span", {class: "agx-mono " + k + (big ? " big" : ""), title: NAME[k] || k}, k === "all" ? "All" : (NAME[k] || k).slice(0, 2)); }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function icon(d, cls) { var g = s("svg", {viewBox: "0 0 24 24", class: cls || "agx-ic"}); g.appendChild(s("path", {d: d})); return g; }
  var IC = {clock: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7v5l3 2", ext: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
    back: "M15 18l-6-6 6-6", reply: "M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z", search: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM21 21l-5-5", feed: "M4 6h16M4 12h16M4 18h10"};

  /* Light, safe markdown for message bodies: escapes everything, then bold, code, links (http/https
     only), headings, lists, rules and pipe tables. */
  function md(src) {
    var wrap = h("div", {class: "agx-md"});
    var lines = String(src || "").replace(/\r\n/g, "\n").split("\n"), i = 0, list = null;
    function inline(text, el) {
      var re = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|#(\d+)\b)/g, last = 0, m;
      while ((m = re.exec(text))) {
        if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
        if (m[2]) el.appendChild(h("b", null, m[2]));
        else if (m[3]) el.appendChild(h("code", null, m[3]));
        else if (m[4]) el.appendChild(h("a", {href: m[5], target: "_blank", rel: "noopener"}, m[4]));
        else if (m[6]) el.appendChild(h("a", {href: "#", class: "agx-ref", onclick: function (n) { return function (e) { e.preventDefault(); ST.view = "messages"; ST.thread = n; ST.status = "all"; ST.mobileOpen = true; paint(); }; }(+m[6])}, "#" + m[6]));
        last = re.lastIndex;
      }
      if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
      return el;
    }
    function endList() { list = null; }
    while (i < lines.length) {
      var L = lines[i], t = L.trim();
      if (!t) { endList(); i++; continue; }
      if (/^\|.*\|$/.test(t)) {
        endList(); var rows = [];
        while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) { var r = lines[i].trim().slice(1, -1).split("|").map(function (c) { return c.trim(); }); if (!r.every(function (c) { return /^:?-{2,}:?$/.test(c); })) rows.push(r); i++; }
        var tb = h("table", {class: "agx-tbl"});
        rows.forEach(function (r, ri) { var tr = h("tr"); r.forEach(function (c) { tr.appendChild(inline(c, h(ri ? "td" : "th"))); }); tb.appendChild(tr); });
        wrap.appendChild(h("div", {class: "agx-tblw"}, tb)); continue;
      }
      var hm = /^(#{1,4})\s+(.*)$/.exec(t);
      if (hm) { endList(); wrap.appendChild(inline(hm[2], h("div", {class: "agx-h"}))); i++; continue; }
      if (/^(-{3,}|\*{3,})$/.test(t)) { endList(); wrap.appendChild(h("hr")); i++; continue; }
      var lm = /^([-*]|\d+\.)\s+(.*)$/.exec(t);
      if (lm) {
        var ord = /\d/.test(lm[1]);
        if (!list || list.ord !== ord) { list = {el: h(ord ? "ol" : "ul"), ord: ord}; wrap.appendChild(list.el); }
        list.el.appendChild(inline(lm[2], h("li"))); i++; continue;
      }
      endList();
      var p = h("p"); inline(t, p);
      while (i + 1 < lines.length && lines[i + 1].trim() && !/^(\||#{1,4}\s|[-*]\s|\d+\.\s|-{3,})/.test(lines[i + 1].trim())) { i++; p.appendChild(h("br")); inline(lines[i].trim(), p); }
      wrap.appendChild(p); i++;
    }
    return wrap;
  }

  /* ───────── data ───────── */
  function health(r) {
    if (/fail|error/i.test(r.status)) return {cls: "bad", text: "Failed last run"};
    if (!r.t) return {cls: "good", text: "First run pending"};
    if (r.cad && Date.now() - r.t > r.cad * 120000) return {cls: "warn", text: "Overdue"};
    return {cls: "good", text: "Healthy"};
  }
  function routines() {
    if (!C_ROUT.rows) return null;
    var H = C_ROUT.header, ix = {};
    ["routine", "routine_id", "cadence_min", "last_run", "last_status", "writer", "agent", "category", "frequency", "feeds_to", "tab", "module", "status"].forEach(function (n) { ix[n] = colCI(H, n); });
    function g(r, n) { return ix[n] != null && r[ix[n]] != null ? String(r[ix[n]]).trim() : ""; }
    var HIDE = /contacts.?pro|north-country-circle|^daily-ten/i;
    return C_ROUT.rows.filter(function (r) { return g(r, "routine") && !HIDE.test([g(r, "category"), g(r, "routine_id"), g(r, "tab"), g(r, "module")].join(" ")) && ["merged", "disabled", "retired", "done"].indexOf(g(r, "status").toLowerCase()) < 0; })
      .map(function (r) {
        var o = {name: g(r, "routine"), id: g(r, "routine_id") || g(r, "routine").toLowerCase().replace(/[^a-z0-9]+/g, "-"), cat: g(r, "category"), freq: g(r, "frequency"),
          cad: Number(g(r, "cadence_min")) || 0, t: ms(g(r, "last_run")), status: g(r, "last_status"), agent: agentOf(g(r, "agent") || g(r, "writer")),
          dest: [g(r, "feeds_to"), g(r, "tab"), g(r, "module"), g(r, "routine"), g(r, "category")].join(" ")};
        o.h = health(o); return o;
      });
  }
  function usage() {
    if (!C_USE.rows) return null;
    var H = C_USE.header, iT = colCI(H, "read_time"), iP = colCI(H, "percent"), iR = colCI(H, "reset_time"), iW = colCI(H, "writer"), iL = colCI(H, "level"), iN = colCI(H, "note");
    return C_USE.rows.map(function (r) {
      var p = iP != null && r[iP] !== "" && r[iP] != null ? Number(String(r[iP]).replace("%", "")) : null;
      return {t: ms(iT != null ? r[iT] : null), pct: isNaN(p) ? null : p, reset: iR != null ? ms(r[iR]) : null, who: agentOf(iW != null ? r[iW] : ""),
        level: iL != null ? String(r[iL] || "").toLowerCase() : "", note: iN != null ? String(r[iN] || "") : ""};
    }).filter(function (u) { return u.t; }).sort(function (a, b) { return b.t - a.t; });
  }
  /* Messages tab rows -> messages and threads. Columns A:J: id, from, to, type, text, status, time,
     severity, thread (id of first message; blank = own id), time_am_pm. One thread per root id. */
  function board() {
    if (!C_SB.rows) return null;
    var H = C_SB.header, ix = {};
    ["id", "from", "to", "type", "text", "status", "time", "thread (optional \u2014 id of first msg)"].forEach(function (n) { ix[n] = colCI(H, n); });
    if (ix["thread (optional \u2014 id of first msg)"] == null) for (var c = 0; c < (H || []).length; c++) if (/^thread/i.test(String(H[c]).trim())) ix["thread (optional \u2014 id of first msg)"] = c;
    function g(r, n) { var v = ix[n] != null ? r[ix[n]] : ""; v = v == null ? "" : String(v); return v.charAt(0) === "'" ? v.slice(1) : v; }
    var DONE = /^(done|closed|resolved|wontdo|fixed)$/i, msgs = [], T = {}, latest = 0, key = "thread (optional \u2014 id of first msg)";
    C_SB.rows.forEach(function (r) {
      var id = g(r, "id").trim(); if (!id) return;
      var tk = g(r, key).trim() || id, t = ms(g(r, "time"));
      if (!t) return;
      var body = g(r, "text").replace(/^\s*ROUTINE ALERT\s*\|\s*/i, "");
      var m = {id: id, tk: tk, kind: tk === id ? "request" : "reply", from: who(g(r, "from")), to: g(r, "to"), type: g(r, "type").toLowerCase(), st: g(r, "status").toLowerCase().trim(), t: t, body: body, url: ""};
      if (t > latest) latest = t;
      msgs.push(m);
      (T[tk] = T[tk] || {n: tk, msgs: [], to: "", from: "", type: "", jd: false}).msgs.push(m);
    });
    var cut = Date.now() - 14 * 864e5;
    var threads = Object.keys(T).map(function (k) {
      var th = T[k]; th.msgs.sort(function (a, b) { return a.t - b.t; });
      th.last = th.msgs[th.msgs.length - 1]; th.first = th.msgs[0];
      var root = th.msgs.filter(function (m) { return m.id === k; })[0] || th.first;
      th.from = root.from; th.to = root.to; th.type = root.type;
      th.title = snippet(root.body).slice(0, 70) || root.id;
      th.status = DONE.test(th.last.st) || DONE.test(root.st) ? "done" : "open";
      th.state = th.status;
      th.url = "";
      th.people = th.msgs.reduce(function (a, m) { if (a.indexOf(m.from) < 0) a.push(m.from); return a; }, []);
      th.open = th.status === "open" && th.last.t > cut;
      th.jd = th.open && th.msgs.some(function (m) { return who(m.to.split(",")[0]) === "jd" && !DONE.test(m.st) && /^(question|request|alert|ask|decision)$/.test(m.type); });
      return th;
    }).sort(function (a, b) { return b.last.t - a.last.t; });
    /* short running number per thread, oldest = 1 */
    threads.slice().sort(function (a, b) { return a.first.t - b.first.t; }).forEach(function (th, i) { th.no = i + 1; th.msgs.forEach(function (m) { m.no = th.no; m.tk = th.n; }); });
    msgs.sort(function (a, b) { return b.t - a.t; });
    return {msgs: msgs, threads: threads, synced: latest};
  }
  function load(api, force) {
    var url = sheetsUrl(api);
    function done() { if (root && root.isConnected) paint(); }
    if (!CC.fetchSheetPaginated) return;
    CC.fetchSheetPaginated({sheetId: MSG_SHEET, gid: MSG_GID, cap: 5000, cache: C_SB, onDone: done, force: force, quiet: !!force, sheetsUrl: url, errLabel: "Could not read the Messages tab"});
    CC.fetchSheetPaginated({sheetId: ADMIN_DATA, gid: ROUT_GID, cap: 300, cache: C_ROUT, onDone: done, force: force, quiet: true, sheetsUrl: url, errLabel: "Could not read Routines"});
    CC.fetchSheetPaginated({sheetId: ADMIN_DATA, gid: USAGE_GID, cap: 5000, cache: C_USE, onDone: done, force: force, quiet: true, sheetsUrl: url, errLabel: "Could not read Usage"});
  }

  /* ───────── Messages ───────── */
  function openThread(n) {
    ST.thread = n; ST.mobileOpen = true; paint();
    if (window.innerWidth <= 760) { var a = document.getElementById("app"); if (a) a.scrollTop = 0; window.scrollTo(0, 0); }
  }
  function threadMatches(th) {
    if (ST.status === "open" && !th.open) return false;
    if (ST.status === "jd" && !(th.jd && th.open)) return false;
    if (ST.filter !== "all") {
      var f = ST.filter, hit = th.people.indexOf(f) > -1 || who(th.to) === f || (th.to === "all");
      if (f === "jd") hit = th.jd || who(th.to) === "jd" || th.people.indexOf("jd") > -1;
      if (!hit) return false;
    }
    if (ST.q) { var q = ST.q.toLowerCase(); if ((th.title + " " + th.msgs.map(function (m) { return m.body; }).join(" ")).toLowerCase().indexOf(q) < 0) return false; }
    return true;
  }
  function stChip(st) { if (!st) return null; return h("span", {class: "agx-chip st-" + st}, st); }
  function snippet(t) { return String(t || "").replace(/[#*`|>\[\]]/g, " ").replace(/\(https?:[^)]+\)/g, "").replace(/\s+/g, " ").trim().slice(0, 110); }
  function vMessages(B) {
    var page = h("div", {class: "agx-msgs" + (ST.mobileOpen ? " open" : "")});
    var openN = B.threads.filter(function (t) { return t.open; }).length, jdN = B.threads.filter(function (t) { return t.open && t.jd; }).length;
    var todayN = B.msgs.filter(function (m) { return dayKey(m.t) === dayKey(Date.now()); }).length;
    /* top strip: counts and freshness */
    var syncAge = B.synced ? Date.now() - B.synced : Infinity;
    page.appendChild(h("div", {class: "agx-strip"},
      h("div", {class: "agx-kpi"}, h("b", null, openN), h("span", null, "open conversations")),
      h("div", {class: "agx-kpi" + (jdN ? " flag" : "")}, h("b", null, jdN), h("span", null, "waiting on JD")),
      h("div", {class: "agx-kpi"}, h("b", null, todayN), h("span", null, "messages today")),
      h("div", {class: "agx-kpi sync" + (syncAge > 3 * 3600000 ? " stale" : "")}, icon(IC.clock), h("span", null, B.synced ? "Latest post " + ago(B.synced) : "No posts yet", h("small", null, "live from the Messages tab")))));
    /* left: conversation list */
    var list = h("div", {class: "agx-list"});
    var tools = h("div", {class: "agx-tools"});
    var qi = h("input", {type: "search", placeholder: "Search messages", value: ST.q, "aria-label": "Search messages"});
    qi.addEventListener("input", function () { ST.q = qi.value; clearTimeout(qi._t); qi._t = setTimeout(function () { paint(); var n = root && root.querySelector(".agx-tools input"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); });
    tools.appendChild(h("label", {class: "agx-search"}, icon(IC.search), qi));
    var segS = h("div", {class: "agx-seg sm"});
    [["open", "Open"], ["jd", "Needs JD"], ["all", "All"]].forEach(function (p) { segS.appendChild(h("button", {type: "button", class: ST.status === p[0] ? "on" : "", onclick: function () { ST.status = p[0]; paint(); }}, p[1])); });
    tools.appendChild(segS);
    var who_ = h("div", {class: "agx-who"});
    [["all", "Everyone"], ["claude", "Atlas"], ["luna", "Luna"], ["argus", "Argus"], ["jd", "JD"]].forEach(function (p) {
      who_.appendChild(h("button", {type: "button", class: ST.filter === p[0] ? "on" : "", onclick: function () { ST.filter = p[0]; paint(); }}, p[0] !== "all" ? mono(p[0]) : null, p[1]));
    });
    tools.appendChild(who_);
    list.appendChild(tools);
    var items = h("div", {class: "agx-items"});
    items.appendChild(h("button", {type: "button", class: "agx-item feed" + (ST.thread === "feed" ? " sel" : ""), onclick: function () { openThread("feed"); }},
      h("span", {class: "agx-feedic"}, icon(IC.feed)), h("div", {class: "agx-it-main"}, h("b", null, "All messages"), h("span", {class: "agx-snip"}, "Every post in time order")),
      h("span", {class: "agx-it-when"}, B.msgs[0] ? when(B.msgs[0].t) : "")));
    var TH = B.threads.filter(threadMatches);
    TH.forEach(function (th) {
      items.appendChild(h("button", {type: "button", class: "agx-item" + (ST.thread === th.n ? " sel" : "") + (th.open ? "" : " closed"), onclick: function () { openThread(th.n); }},
        h("div", {class: "agx-route"}, mono(th.from), h("i", {class: "agx-arrow"}), mono(th.to.split(",")[0] || "all")),
        h("div", {class: "agx-it-main"},
          h("b", null, th.title),
          h("span", {class: "agx-snip"}, NAME[th.last.from] ? NAME[th.last.from] + ": " : "", snippet(th.last.body)),
          h("span", {class: "agx-meta"}, "#" + th.no, stChip(th.status), th.jd && th.open ? h("span", {class: "agx-chip jd"}, "needs JD") : null, h("span", null, th.msgs.length + (th.msgs.length === 1 ? " message" : " messages")))),
        h("span", {class: "agx-it-when"}, when(th.last.t))));
    });
    if (!TH.length) items.appendChild(h("div", {class: "agx-empty"}, ST.q ? "No conversation matches that search." : ST.status === "jd" ? "Nothing is waiting on JD." : "No open conversations. Switch to All to see closed ones."));
    list.appendChild(items);
    page.appendChild(list);
    /* right: the conversation */
    var conv = h("div", {class: "agx-conv"});
    var sel = ST.thread === "feed" ? null : B.threads.filter(function (t) { return t.n === ST.thread; })[0];
    if (ST.thread == null) { sel = TH[0] || B.threads[0]; if (sel) ST.thread = sel.n; }
    var backBtn = h("button", {type: "button", class: "agx-back", onclick: function () { ST.mobileOpen = false; paint(); }}, icon(IC.back), "Conversations");
    if (ST.thread === "feed") {
      conv.appendChild(h("div", {class: "agx-conv-head"}, backBtn, h("div", {class: "agx-ch-t"}, h("b", null, "All messages"), h("span", null, B.msgs.length + " posts, newest first"))));
      conv.appendChild(stream(B.msgs.filter(function (m) { return ST.filter === "all" || m.from === ST.filter; }).slice(0, 150), true));
    } else if (sel) {
      conv.appendChild(h("div", {class: "agx-conv-head"}, backBtn,
        h("div", {class: "agx-ch-t"}, h("b", null, sel.title),
          h("span", null, "#" + sel.no, " · ", NAME[sel.from] || sel.from, " to ", sel.to ? sel.to.split(",").map(function (x) { return NAME[who(x)] || x; }).join(", ") : "Everyone", sel.type ? " · " + sel.type : "")),
        h("div", {class: "agx-ch-r"}, stChip(sel.status), sel.jd && sel.open ? h("span", {class: "agx-chip jd"}, "needs JD") : null)));
      conv.appendChild(stream(sel.msgs, false));
    } else conv.appendChild(h("div", {class: "agx-empty"}, "No messages yet."));
    page.appendChild(conv);
    return page;
  }
  function stream(list, feed) {
    var box = h("div", {class: "agx-stream"}), lastDay = "";
    list.forEach(function (m) {
      var d = dayLabel(m.t); if (d !== lastDay) { box.appendChild(h("div", {class: "agx-day"}, h("span", null, d))); lastDay = d; }
      box.appendChild(h("article", {class: "agx-post " + m.from + (m.kind === "request" ? " req" : "")},
        mono(m.from, true),
        h("div", {class: "agx-bub"},
          h("div", {class: "agx-ph"}, h("b", null, NAME[m.from] || m.from), m.kind === "request" ? h("span", {class: "agx-chip"}, "opened #" + m.no) : feed ? h("span", {class: "agx-chip"}, icon(IC.reply), "#" + m.no) : null,
            stChip(m.st), h("time", {title: new Date(m.t).toLocaleString("en-US", {timeZone: TZ})}, clock(m.t))),
          feed ? h("button", {type: "button", class: "agx-ftitle", onclick: function () { openThread(m.tk); }}, m.title) : null,
          md(m.body))));
    });
    if (!list.length) box.appendChild(h("div", {class: "agx-empty"}, "No messages."));
    return box;
  }

  /* ───────── Hub Core ───────── */
  function vHub(R, U) {
    var box = h("div", {class: "agx-hub"});
    if (!R) { box.appendChild(h("div", {class: "agx-empty"}, C_ROUT.err || "Reading routines...")); return box; }
    AGENTS.forEach(function (a) {
      var mine = R.filter(function (r) { return r.agent === a.k; }), uu = (U || []).filter(function (u) { return u.who === a.k; }), last = uu[0], stale = "";
      if (a.k !== "claude" && U) { var age = last ? Date.now() - last.t : Infinity; stale = age > 7200000 ? "bad" : age > 3600000 ? "warn" : ""; }
      var meter;
      if (!U) meter = h("div", {class: "agx-meter"}, h("div", {class: "agx-bar hatch"}), h("div", {class: "agx-cap"}, h("span", null, "Reading usage...")));
      else if (a.k === "claude") {
        var rank = {low: 1, medium: 2, high: 3}, lv = 0, today = dayKey(Date.now());
        uu.forEach(function (u) { if (dayKey(u.t) === today) lv = Math.max(lv, rank[u.level] || 0); });
        meter = h("div", {class: "agx-meter"}, h("div", {class: "agx-steps"}, [1, 2, 3].map(function (n) { return h("i", {class: n <= lv ? "on l" + lv : ""}); })),
          h("div", {class: "agx-steps-lab"}, h("span", null, "Low"), h("span", null, "Medium"), h("span", null, "High")),
          h("div", {class: "agx-cap"}, "Workload today: " + ["none logged", "low", "medium", "high"][lv], h("span", null, " · no usage meter, by choice")));
      } else if (last && last.pct != null) {
        var pc = Math.max(0, Math.min(100, last.pct));
        meter = h("div", {class: "agx-meter"}, h("div", {class: "agx-bar"}, h("u", {class: pc >= 85 ? "bad" : pc >= 65 ? "warn" : "", style: "width:" + pc + "%"}), h("i", {style: "left:65%"}), h("i", {style: "left:85%"})),
          h("div", {class: "agx-cap"}, pc + "% of weekly limit", last.reset && last.reset > Date.now() ? h("span", null, " · resets in " + Math.ceil((last.reset - Date.now()) / 864e5) + " d") : null));
      } else meter = h("div", {class: "agx-meter"}, h("div", {class: "agx-bar hatch"}), h("div", {class: "agx-cap"}, last ? "Not measured" : "No usage report yet", last && last.note ? h("span", null, " · " + last.note) : null));
      var pin = mine.filter(function (x) { return x.id === a.usage; }), ord = {bad: 0, warn: 1, good: 2};
      var rest = mine.filter(function (x) { return x.id !== a.usage; }).sort(function (x, y) { return (ord[x.h.cls] - ord[y.h.cls]) || x.name.localeCompare(y.name); });
      var lim = ST.showAll[a.k] ? rest.length : 6;
      function row(x, pinned) {
        return h("div", {class: "agx-rr " + x.h.cls + (pinned ? " pin" : ""), title: x.h.text, onclick: function () { if (CC.admJump) CC.admJump(x.id); }},
          h("i", {class: "agx-ring"}), h("div", {class: "agx-nm"}, x.name, h("small", null, (pinned ? "Usage report · " : "") + (cadText(x.cad) || x.freq || x.cat || ""))),
          h("span", {class: "agx-t"}, x.h.cls === "bad" ? "failed" : x.t ? ago(x.t) : "pending"));
      }
      var c = {good: 0, warn: 0, bad: 0}; mine.forEach(function (x) { c[x.h.cls]++; });
      var hb = h("div", {class: "agx-hbar"}); ["good", "warn", "bad"].forEach(function (k) { if (c[k]) hb.appendChild(h("i", {class: k, style: "flex:" + c[k]})); });
      box.appendChild(h("div", {class: "agx-col " + a.k + (stale ? " " + stale : "")},
        h("div", {class: "agx-col-head"}, mono(a.k, true), h("div", null, h("h3", null, a.name), h("small", null, a.role)),
          h("span", {class: "agx-when", title: a.k === "claude" ? "Last workload log" : "Last usage report"}, icon(IC.clock), U ? (last ? ago(last.t) : "no report") : "")),
        h("div", null, h("div", {class: "agx-sec"}, "Usage"), meter),
        h("div", null, h("div", {class: "agx-sec"}, "Routine health"), hb, h("div", {class: "agx-hkeys"},
          h("span", null, h("i", {class: "good"}), c.good + " healthy"), h("span", null, h("i", {class: "warn"}), c.warn + " overdue"), h("span", null, h("i", {class: "bad"}), c.bad + " failed"))),
        h("div", {class: "agx-rlist"}, h("div", {class: "agx-sec"}, "Routines"), pin.map(function (x) { return row(x, true); }), rest.slice(0, lim).map(function (x) { return row(x); }),
          rest.length > lim ? h("button", {type: "button", class: "agx-morebtn", onclick: function () { ST.showAll[a.k] = true; paint(); }}, "Show all " + rest.length) : null,
          !mine.length ? h("div", {class: "agx-empty"}, "No routines assigned yet.") : null)));
    });
    return box;
  }

  /* ───────── How it connects ───────── */
  function destOf(r) { var d = r.dest.toLowerCase(); if (/switchboard/.test(d)) return "switchboard"; if (/pulse|watch|competitor/.test(d)) return "watch"; if (/usage|runlog|admin|workload|health check/.test(d)) return "admin"; return "ccdata"; }
  function vWire(R, B) {
    var card = h("div", {class: "agx-wirecard"});
    var box = h("div", {class: "agx-wire" + (ST.focus ? " focus" : "")});
    card.appendChild(box);
    card.appendChild(h("div", {class: "agx-legend"}, h("span", null, h("i", {class: "good"}), "Healthy"), h("span", null, h("i", {class: "warn"}), "Overdue"), h("span", null, h("i", {class: "bad"}), "Failed"), h("span", null, h("i"), "No routine data"), h("span", {class: "agx-hint"}, "Tap a box to trace its lines")));
    requestAnimationFrame(function () { drawWire(box, R || [], B); });
    return card;
  }
  function drawWire(box, R, B) {
    box.innerHTML = "";
    var W = Math.max(300, box.clientWidth || 900), narrow = W < 700, threads = B ? B.threads : [];
    var N = {
      claude: {label: "Atlas", sub: "Build and checks", kind: "agent claude"}, luna: {label: "Luna", sub: "Meta Muse", kind: "agent luna"}, argus: {label: "Argus", sub: "ChatGPT Dots", kind: "agent argus"},
      switchboard: {label: "The Switchboard", sub: "GitHub Issues"}, ccdata: {label: "Command Center Data", sub: "Google Sheet"}, admin: {label: "Admin Data", sub: "Routines · Usage · Messages"}, watch: {label: "Watch sheets", sub: "Competitor · Social"},
      cc: {label: "Command Center", sub: "This dashboard"}, pulse: {label: "Business Pulse", sub: "Market page"}, site: {label: "jdmeyersjr.com", sub: "Public site"}};
    var order = [["claude", "luna", "argus"], ["switchboard", "ccdata", "admin", "watch"], ["cc", "pulse", "site"]], lanes = ["Agents", "Where they write", "What JD sees"];
    var nw = narrow ? (W - 24) / 3 : Math.min(200, W / 5), nh = 46, H;
    if (!narrow) {
      var rowGap = 74; H = 40 + 4 * rowGap;
      order.forEach(function (col, ci) { var x = 12 + nw / 2 + ci * ((W - 24 - nw) / 2), off = (4 - col.length) * rowGap / 2; col.forEach(function (id, ri) { N[id].x = x; N[id].y = 52 + off + ri * rowGap; }); });
    } else {
      var x3 = [4 + nw / 2, W / 2, W - 4 - nw / 2], x2 = [W / 2 - nw / 2 - 10, W / 2 + nw / 2 + 10], y0 = 44, y1 = y0 + 116, y2 = y1 + 176;
      ["claude", "luna", "argus"].forEach(function (id, i) { N[id].x = x3[i]; N[id].y = y0; });
      N.switchboard.x = x2[0]; N.switchboard.y = y1; N.ccdata.x = x2[1]; N.ccdata.y = y1; N.admin.x = x2[0]; N.admin.y = y1 + 60; N.watch.x = x2[1]; N.watch.y = y1 + 60;
      ["cc", "pulse", "site"].forEach(function (id, i) { N[id].x = x3[i]; N[id].y = y2; });
      H = y2 + 34;
    }
    var E = [];
    AGENTS.forEach(function (a) {
      var mine = R.filter(function (r) { return r.agent === a.k; }), by = {};
      mine.forEach(function (r) { var d = destOf(r); (by[d] = by[d] || []).push(r); });
      Object.keys(by).forEach(function (d) { E.push({a: a.k, b: d, cls: worst(by[d].map(function (r) { return r.h.cls; })), w: by[d].length, flow: true}); });
      var posts = B ? B.msgs.filter(function (m) { return m.from === a.k; }).length : 0;
      E.push({a: a.k, b: "switchboard", cls: B ? "good" : "idle", w: Math.max(1, Math.min(9, posts / 3)), flow: !!B});
    });
    if (!R.some(function (r) { return r.agent === "claude" && destOf(r) === "admin"; })) E.push({a: "claude", b: "admin", cls: "idle", w: 1});
    if (!R.some(function (r) { return r.agent === "argus" && destOf(r) === "admin"; })) E.push({a: "argus", b: "admin", cls: "idle", w: 1});
    E.push({a: "claude", b: "cc", cls: "idle", w: 1, label: "builds", dash: true});
    E.push({a: "argus", b: "site", cls: "idle", w: 1, label: "edits", dash: true});
    E.push({a: "switchboard", b: "admin", cls: B && B.synced && Date.now() - B.synced < 3 * 3600000 ? "good" : B ? "warn" : "idle", w: 1, flow: !!B, label: "hourly copy", dash: true});
    ["ccdata", "admin"].forEach(function (d) { var mine = R.filter(function (r) { return destOf(r) === d; }); E.push({a: d, b: "cc", cls: mine.length ? worst(mine.map(function (r) { return r.h.cls; })) : "idle", w: 2, flow: !!mine.length}); });
    var wr = R.filter(function (r) { return destOf(r) === "watch"; });
    E.push({a: "watch", b: "pulse", cls: wr.length ? worst(wr.map(function (r) { return r.h.cls; })) : "idle", w: 2, flow: !!wr.length});
    Object.keys(N).forEach(function (id) { var inn = E.filter(function (e) { return e.b === id && e.cls !== "idle"; }).map(function (e) { return e.cls; }); N[id].pip = inn.length ? worst(inn) : "idle"; });
    AGENTS.forEach(function (a) {
      var m = R.filter(function (r) { return r.agent === a.k; }).map(function (r) { return r.h.cls; }); N[a.k].pip = m.length ? worst(m) : "idle";
      if (R.length) N[a.k].sub = m.length + (m.length === 1 ? " routine" : " routines") + (narrow || !B ? "" : " · " + B.msgs.filter(function (x) { return x.from === a.k; }).length + " posts");
    });
    if (B) N.switchboard.sub = narrow ? threads.filter(function (t) { return t.open; }).length + " open" : threads.filter(function (t) { return t.open; }).length + " open · " + threads.filter(function (t) { return t.open && t.jd; }).length + " need JD";
    var svg = s("svg", {viewBox: "0 0 " + W + " " + H, width: W, height: H, role: "img", "aria-label": "How the agents, sheets and pages connect"});
    if (!narrow) order.forEach(function (col, ci) { svg.appendChild(s("text", {x: N[col[0]].x, y: 16, "text-anchor": "middle", class: "lane"}, lanes[ci])); });
    else [[N.claude.y - 32, 0], [N.switchboard.y - 34, 1], [N.cc.y - 34, 2]].forEach(function (p) { svg.appendChild(s("text", {x: W / 2, y: p[0], "text-anchor": "middle", class: "lane"}, lanes[p[1]])); });
    var eg = s("g"), lg = s("g"), ng = s("g");
    E.forEach(function (e) {
      var A = N[e.a], Bn = N[e.b], d, lx, ly, sameLane = order[1].indexOf(e.a) > -1 && order[1].indexOf(e.b) > -1;
      if (!narrow && sameLane) { var xr = A.x + nw / 2; d = "M" + xr + "," + A.y + " C" + (xr + 46) + "," + A.y + " " + (xr + 46) + "," + Bn.y + " " + xr + "," + Bn.y; lx = xr + 40; ly = (A.y + Bn.y) / 2 + 3; }
      else if (!narrow) { var x1 = A.x + nw / 2, x2_ = Bn.x - nw / 2, mx = (x1 + x2_) / 2; d = "M" + x1 + "," + A.y + " C" + mx + "," + A.y + " " + mx + "," + Bn.y + " " + x2_ + "," + Bn.y; lx = mx; ly = (A.y + Bn.y) / 2 - 4; }
      else if (sameLane) { var xl = A.x - nw / 2; d = "M" + xl + "," + A.y + " C" + (xl - 14) + "," + A.y + " " + (xl - 14) + "," + Bn.y + " " + xl + "," + Bn.y; }
      else { var ya = A.y + nh / 2, yb = Bn.y - nh / 2, my = (ya + yb) / 2; d = "M" + A.x + "," + ya + " C" + A.x + "," + my + " " + Bn.x + "," + my + " " + Bn.x + "," + yb; }
      var hot = ST.focus && (e.a === ST.focus || e.b === ST.focus) ? " hot" : "";
      eg.appendChild(s("path", {d: d, class: "edge " + e.cls + (e.flow ? " flow" : "") + hot, "stroke-width": Math.min(5, 1.4 + Math.sqrt(e.w || 1) * 0.9), "stroke-dasharray": e.dash && !e.flow ? "5 5" : null, opacity: e.cls === "idle" ? .7 : .95}));
      if (e.label && !narrow) lg.appendChild(s("text", {x: lx, y: ly, "text-anchor": sameLane ? "start" : "middle", class: "elabel" + hot}, e.label));
    });
    Object.keys(N).forEach(function (id) {
      var n = N[id], g = s("g", {class: "node " + (n.kind || ""), transform: "translate(" + (n.x - nw / 2) + "," + (n.y - nh / 2) + ")", tabindex: 0});
      g.appendChild(s("rect", {width: nw, height: nh, rx: 12, class: "base"}));
      g.appendChild(s("rect", {width: nw, height: nh, rx: 12, class: "face"}));
      g.appendChild(s("circle", {cx: nw - (narrow ? 8 : 12), cy: narrow ? 9 : 12, r: narrow ? 3 : 4, class: "pip " + n.pip}));
      var lbl = n.label, sub = n.sub, px = narrow ? 9 : 12;
      if (narrow) { lbl = ({ccdata: "CC Data", switchboard: "Switchboard", cc: "Command Ctr"})[id] || lbl; if (!n.kind && id !== "switchboard") sub = ({ccdata: "Main sheet", admin: "Routines", watch: "Pulse feed", cc: "Dashboard", pulse: "Market page", site: "Public site"})[id]; }
      g.appendChild(s("text", {x: px, y: 20, class: "nl" + (narrow ? " sm" : "")}, lbl));
      g.appendChild(s("text", {x: px, y: 35, class: "ns"}, sub));
      g.addEventListener("click", function () { ST.focus = ST.focus === id ? null : id; drawWire(box, R, B); box.className = "agx-wire" + (ST.focus ? " focus" : ""); });
      ng.appendChild(g);
    });
    svg.appendChild(eg); svg.appendChild(lg); svg.appendChild(ng);
    box.appendChild(svg);
  }

  /* ───────── page ───────── */
  function paint() {
    if (!root) return;
    var B = board(), R = routines(), U = usage();
    var body = root.querySelector(".agx-body"); body.innerHTML = "";
    if (tabsEl) Array.prototype.forEach.call(tabsEl.querySelectorAll("button"), function (b) { b.className = b.getAttribute("data-v") === ST.view ? "on" : ""; });
    if (ST.view === "messages") {
      if (!B) body.appendChild(h("div", {class: "agx-empty big"}, C_SB.err ? "Couldn't read the Messages tab. " + C_SB.err : "Reading the conversations..."));
      else body.appendChild(vMessages(B));
    } else if (ST.view === "hub") body.appendChild(vHub(R, U));
    else if (ST.view === "admin") body.appendChild(admEl || h("div", {class: "agx-empty big"}, "Routines and the Task Queue could not load."));
    else body.appendChild(vWire(R, B));
  }
  CC.views.Agents = function (api) {
    ST.mobileOpen = ST.mobileOpen && window.innerWidth <= 760;
    var tabs = h("div", {class: "agx-seg agx-tabs crumb-left"});
    [["messages", "Messages"], ["hub", "Hub Core"], ["admin", "Routines & tasks"], ["wire", "How it connects"]].forEach(function (p) {
      tabs.appendChild(h("button", {type: "button", "data-v": p[0], onclick: function () { ST.view = p[0]; paint(); }}, p[1]));
    });
    tabsEl = tabs;
    /* Dec 4 (JD): Agents replaces Hub Core / Admin. The whole Admin view (overview, Routines registry with
       run history, Task Queue, detail drawers) lives on the "Routines & tasks" tab, built once per visit so
       a rail-meter jump (CC.admJump) still opens the right routine. Its "Information" page is #agents-data. */
    admEl = null;
    try {
      if (CC.views.HubCoreAdmin) {
        admEl = CC.views.HubCoreAdmin(api);
        var ah = admEl.querySelector(":scope > .hp-head"); if (ah) ah.remove();
        admEl.classList.add("agx-adm");
      }
    } catch (e) { console.warn("[agents] admin view failed", e); admEl = null; }
    var info = h("button", {type: "button", class: "hp-next", onclick: function () { api.go("agents-data"); }}, "Information →");
    root = h("div", {class: "agx"}, h("div", {class: "hp-head"}, tabs, info), h("div", {class: "agx-body"}));
    paint();
    load(api, false);
    clearInterval(timer);
    timer = setInterval(function () { if (!root || !root.isConnected) { clearInterval(timer); timer = null; return; } if (!document.hidden) load(api, true); }, 5 * 60 * 1000);
    return root;
  };
  var rz; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (root && root.isConnected && ST.view === "wire") paint(); }, 150); });
})();
