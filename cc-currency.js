/* Command Center: currency audit for every section. Dec 9 2026.

   JD: "be very scrutinizing of the currency of all the information, and let me know that each section is up to
   date." Every section gets one dot and one chip in its page header. The chip rolls up the section's sources and
   the worst source decides the colour. Click the chip to see each source, the time it counts from, and the rule.

   Colours (same words as the CENTCOM boxes):
     green  = live    the newest data is inside its live window
     amber  = recent  past the live window, still inside its recent window
     red    = stale   past the recent window, or the routine that writes it failed or is far behind
     grey   = no way to tell (the tab has no timestamp column, or the sheet could not be read)
   A source that has not been read yet this session is shown as "waiting" and does not change the colour.

   Three kinds of evidence, all taken from times the dashboard already receives (no new plumbing):
     1. Sheet tabs   CC.sheetReads: when this browser read the tab, and the newest stamp or date inside it.
                     Data age is judged against the window below. The read itself is judged too: a copy older than
                     1 hour is recent, older than 4 hours is stale (reload the page).
     2. Routines     Admin Data > Routines: last_run against cadence_min. On time up to 1.5 cadences (green), late up to
                     3 (amber), beyond that or a failed run is red. Routines with no cadence cannot be judged (grey).
     3. Hub feed     The Command Center feed itself, reloaded every 5 minutes: live under 15 minutes, stale after 1 hour.
                     Hub items (Business Items rows) are judged by their own time stamps.
   Wall tiles and rail buttons show a ring instead of a filled dot until the section's own sheets have been read,
   because until then only the routines can be checked. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  var MIN = 60000, HR = 3600000, DAY = 86400000;
  var COL = {live: "#2ee6a6", recent: "#ffb000", stale: "#ff3b30", none: "#8a93a6", wait: "#8a93a6"};
  var WORD = {live: "live", recent: "recent", stale: "stale", none: "cannot verify", wait: "waiting"};
  var RANK = {wait: 0, live: 1, recent: 2, none: 3, stale: 4};

  var ADMIN = "1_CstkGl_8mQStmX2r2dIZNJ29CHKFpQApFlS0kIJrxA", MSGS = "1w9xuc3IyVLkLRSyNTEVdaWlZQ54NCOVKyjW-E-xYGvY";
  var HEALTH = "1f1EsQ-qwlJ4U_e7Qv77mUuQfaFov4Ye4rquoGlX6k9w", MKT = "1IGZJ67jDmd9nA3isiAdZwfWl1cD0X_D-LoO4nBPPWlw";
  var COMP = "1qoVocRUbWy10aXwubXrS6YI6NZaQk_QaDA_QKv523nk", SOCW = "1feWx7EtthSFXvQhYej6-vOvowNAvbf58rjCl1nlwZ4g";
  var CENT = "1cVQtcyfT5-1xRa1N4i5tsAgGBXzPoEKme-ijl73LFhc", LEDGER = "1q55Fji0zxyxLejxQSXFHguvu3C3hi2Jie4HDzYZ39LM";

  /* Each source: live and ok are windows in hours (live = green up to, ok = amber up to, beyond = red).
     type sheet: {sheet, gid?}; type hub: {tab, mods}; routines come from `cats`. stamp:false means the tab is
     known to carry no timestamp, so it is shown as "cannot verify" without waiting for a read. */
  var SECTIONS = {
    health: {label: "Health", cats: ["Health"], pages: ["health", "workout", "food", "sleep"], sources: [
      {label: "Workouts", sheet: HEALTH, gid: "73573522", live: 72, ok: 240, pages: ["health", "workout"], why: "workouts are logged when you train, so the window is wide"},
      {label: "Vitals", sheet: HEALTH, gid: "1526580111", live: 36, ok: 72, pages: ["health"]},
      {label: "Sleep", sheet: HEALTH, gid: "87092156", live: 36, ok: 72, pages: ["health", "sleep"]},
      {label: "Apple Watch", sheet: HEALTH, gid: "1409470097", live: 36, ok: 72, pages: ["health", "workout", "sleep"]},
      {label: "Oura nights", sheet: HEALTH, gid: "1982450380", live: 36, ok: 72, pages: ["sleep"]},
      {label: "Sleep sessions", sheet: HEALTH, gid: "1333735244", live: 36, ok: 72, pages: ["sleep"]},
      {label: "Food log", sheet: HEALTH, gid: "778824896", live: 18, ok: 48, pages: ["food"]}
    ]},
    macrofactor: {label: "MacroFactor 2023-24", archive: true, cats: [], pages: ["macrofactor"], sources: []},
    business: {label: "Business", cats: ["Business"], pages: ["business"], sources: [
      {label: "Business items in the hub", type: "hub", tab: "Business", live: 36, ok: 96},
      {label: "Competitor roster", sheet: COMP, gid: "664165850", live: 36, ok: 96},
      {label: "Competitor moves", sheet: COMP, gid: "1641812027", live: 36, ok: 96},
      {label: "Social and website watch", sheet: SOCW, live: 36, ok: 96},
      {label: "Projects ledger", sheet: LEDGER, gid: "0", stamp: false, why: "the Projects tab is edited by hand and has no written-at column"}
    ]},
    leads: {label: "Leads", cats: [], pages: ["leads"], sources: [
      {label: "Inquiry and nurturing rows", type: "hub", tab: "Business", mods: ["Inquiry", "Nurturing"], live: 6, ok: 24, why: "the lead check runs hourly"}
    ]},
    queue: {label: "Growth Queue", cats: [], pages: ["queue"], sources: [
      {label: "Action Tracker", sheet: MKT, gid: "3000001", live: 72, ok: 240, why: "edited by hand"}
    ]},
    partners: {label: "Partners", cats: [], pages: ["partners"], sources: [
      {label: "Film Partners", sheet: MKT, gid: "3000061", live: 72, ok: 240, why: "edited by hand"}
    ]},
    jobs: {label: "Job Leads", cats: ["Career"], pages: ["jobs"], sources: [
      {label: "Job Leads Data", sheet: "1vx4B-tQTa1WfhnkVQi3mF_RcotsQTVWKrX0bNeCdY4E", live: 36, ok: 72}
    ]},
    docs: {label: "Documents", cats: [], pages: ["docs"], sources: [
      {label: "Personal Documents Data", sheet: "1JW6_vKDwD8KbTkZQ_r1YZ6mvgpNBiehEWFpG9ogsfM8", stamp: false, why: "edited by hand; dates come from the documents themselves"}
    ]},
    education: {label: "Education", cats: [], pages: ["education"], sources: [
      {label: "Education Data", sheet: "1iZKf0D8Y2EUy5B4I6VW8xNNAtL14AMLt0VzQHD3IVg4", gid: "11", stamp: false, why: "edited by hand when a record arrives, no time stamp column"}
    ]},
    social: {label: "Social", cats: ["Social"], pages: ["social"], sources: [
      {label: "Unfollower log", sheet: "1Azc5F5FcXWJjFyqhdz50B8j4szYrwJmv3u5t3bQZKbg", stamp: false, why: "each row is an unfollow dated when found; there is no check time, so the routines prove the check ran"},
      {label: "Social tracker", sheet: "1FMaZUjc2wp4GAJQMgciyGWtBfVykMbWvFHf2Nn4pJnU", live: 36, ok: 96}
    ]},
    finance: {label: "Finance", cats: ["Finance"], pages: ["finance"], sources: [
      {label: "Balances", sheet: "1-PXlHgh0rrJhhAJZZqaiE9cwDn6LUqxyT_j-5KzxMW0", gid: "1698478831", live: 36, ok: 72, why: "Plaid sync runs twice a day"},
      {label: "Transactions", sheet: "1-PXlHgh0rrJhhAJZZqaiE9cwDn6LUqxyT_j-5KzxMW0", gid: "1882002263", live: 72, ok: 168, why: "banks post a day or two late"}
    ]},
    clarkson: {label: "Clarkson", cats: ["Clarkson"], pages: ["clarkson"], sources: [
      {label: "Clarkson Raw", sheet: "1PMQP_FGlHp1GBLDd70P01-seK8tWN7rtIRZbnSXXOAg", gid: "1117855041", live: 36, ok: 96}
    ]},
    ubertaxi: {label: "Uber / Taxi", cats: ["Uber / Taxi"], pages: ["ubertaxi"], sources: [
      {label: "Taxi Raw", sheet: "18IAvYJbZ2D8TKcmIEhLbtjOZNsVbPLbhn9cWCnU7Osg", gid: "1983942056", live: 36, ok: 96},
      {label: "Uber trips", sheet: "1fJISZSql81aR3jJkKO5KDktWjKdC0nA7gGrcJWlm7Gc", live: 192, ok: 504, why: "loaded from the Uber export by hand, about weekly"}
    ]},
    personal: {label: "Personal", cats: ["Personal", "Faith"], pages: ["personal"], sources: [
      {label: "Personal Data", sheet: "1-eIlVRMm5-U5PvNhKPKGgltYvLHaqmQpcuo6pGHyJK8", live: 36, ok: 96},
      {label: "Faith", sheet: "1NM9hX1SLHXGyWW_0VuGiP9asjKfbeRcML2aJZwRNGpo", live: 36, ok: 168}
    ]},
    agents: {label: "Agents", cats: ["Hub Core / Admin", "Coordination"], pages: ["agents"], sources: [
      {label: "Messages board", sheet: MSGS, gid: "852169438", live: 12, ok: 48},
      {label: "Routines tab", sheet: ADMIN, gid: "0", live: 3, ok: 12, why: "usage-reading writes hourly"},
      {label: "Usage readings", sheet: ADMIN, gid: "1498689954", live: 3, ok: 12}
    ]},
    watchtower: {label: "Watchtower", cats: ["Hub Core / Admin"], pages: ["watchtower"], sources: [
      {label: "Patrols", sheet: ADMIN, gid: "1188954975", live: 12, ok: 36, why: "patrols run every 6 hours"},
      {label: "Routines tab", sheet: ADMIN, gid: "0", live: 3, ok: 12},
      {label: "Messages board", sheet: MSGS, gid: "852169438", live: 12, ok: 48}
    ]},
    records: {label: "Records and Files", cats: [], pages: ["records-files"], sources: [
      {label: "Records registry", sheet: "10zFa9fDKeuJcot85RZgl78b7Dc4xJ486zK1gCCFOw_w", stamp: false, why: "an inventory with no written-at column"},
      {label: "Records data", sheet: "1lmiEWnBCjW97riQDtskghHQbQQS9FSfFHugvPjMfLYk", stamp: false, why: "an inventory with no written-at column"},
      {label: "Room inventory", sheet: "17N3VA6MthdcQAhP6X0_LLZBg7VSurNIKi-q8HGkiov0", stamp: false, why: "an inventory with no written-at column"},
      {label: "File inventory", sheet: "1LQZsF518Lcx7GwyfFuwrX_2QMsPaJxdZn8DHffPkv8E", stamp: false, why: "an inventory with no written-at column"}
    ]},
    centcom: {label: "CENTCOM", cats: ["Local / CENTCOM"], pages: ["local-centcom"], ownChip: true, sources: [
      {label: "Scanner", sheet: CENT, gid: "110003510", live: 2, ok: 24},
      {label: "Feed", sheet: CENT, gid: "2064150175", live: 12, ok: 72}
    ]}
  };
  var PAGE = {};
  Object.keys(SECTIONS).forEach(function (k) { SECTIONS[k].pages.forEach(function (p) { PAGE[p] = k; }); });
  /* Wall tile and rail button names to section ids. */
  var NAME = {"Health": "health", "Business": "business", "Social": "social", "Finance": "finance", "Clarkson": "clarkson", "Uber / Taxi": "ubertaxi",
    "Personal": "personal", "Hub Core / Admin": "agents", "Agents": "agents", "Watchtower": "watchtower", "Records & Files": "records", "Records and Files": "records",
    "Local / CENTCOM": "centcom", "CENTCOM": "centcom"};

  function F() { return CC.fresh || {}; }
  function now() { return Date.now(); }
  function stamp(ms) { return F().stamp ? F().stamp(ms) : new Date(ms).toLocaleString(); }
  function rel(ms) { return F().rel ? F().rel(ms) : ""; }
  function hrs(h) { return h < 48 ? h + " hr" : Math.round(h / 24) + " days"; }
  function band(age, live, ok) { return age <= live * HR ? "live" : age <= ok * HR ? "recent" : "stale"; }

  /* ---------- source evaluation ---------- */
  function sheetSource(s, htmlTab) {
    var reads = Object.keys(CC.sheetReads || {}).map(function (k) { return CC.sheetReads[k]; }).filter(function (o) {
      return o.sheetId === s.sheet && (!s.gid || String(o.gid) === String(s.gid));
    });
    var out = {label: s.label, rule: s.stamp === false ? "no timestamp in this tab" : "live under " + hrs(s.live) + ", stale after " + hrs(s.ok) + (s.why ? " (" + s.why + ")" : "")};
    if (s.stamp === false) { out.level = "none"; out.note = "No written-at column, so its currency cannot be proven" + (reads.length ? " (read " + rel(Math.max.apply(null, reads.map(function (o) { return o.readAt || 0; }))) + ")" : ""); return out; }
    if (!reads.length) { out.level = "wait"; out.note = "Not read by this page yet. Open the part of the section that uses it."; return out; }
    var readAt = Math.max.apply(null, reads.map(function (o) { return o.readAt || 0; }));
    var newest = null, how = "";
    reads.forEach(function (o) { var t = o.newest != null ? o.newest : (o.newestDate != null ? Math.min(o.newestDate + DAY, now()) : null); if (t != null && (newest == null || t > newest)) newest = t; how = o.stampCol || (o.dateCol ? o.dateCol + ", date only" : "") || how; });
    out.readAt = readAt; out.at = newest; out.col = how;
    var rl = band(now() - readAt, 1, 4);
    if (rl === "live") rl = "live";
    if (newest == null) { out.level = "none"; out.note = "Read " + rel(readAt) + ", but no timestamp or date column was found"; return out; }
    var dl = band(now() - newest, s.live, s.ok);
    out.level = RANK[rl] > RANK[dl] ? rl : dl;
    out.note = "Newest row " + stamp(newest) + " · " + rel(newest) + (how ? " (" + how + ")" : "") + ". Tab read " + rel(readAt) + (RANK[rl] > 1 ? " (reload to refresh)" : "");
    return out;
  }
  function hubSource(s) {
    var api = CC.api, items = api && api.data && api.data.items;
    var out = {label: s.label, rule: "live under " + hrs(s.live) + ", stale after " + hrs(s.ok) + (s.why ? " (" + s.why + ")" : "")};
    if (!items) { out.level = "wait"; out.note = "Hub feed not loaded yet"; return out; }
    var newest = null, n = 0;
    items.forEach(function (i) {
      if (i.tab !== s.tab) return; if (s.mods && s.mods.indexOf(i.mod || i.module) < 0) return;
      var t = Date.parse(i.time); if (isNaN(t)) return; n++; if (newest == null || t > newest) newest = t;
    });
    if (newest == null) { out.level = "none"; out.note = "No rows with a time stamp"; return out; }
    out.at = newest; out.level = band(now() - newest, s.live, s.ok);
    out.note = "Newest row " + stamp(newest) + " · " + rel(newest) + " (" + n + " rows)";
    return out;
  }
  function hubFeedSource() {
    var api = CC.api, t = null;
    try { t = api && api.sheetAt ? api.sheetAt() : null; } catch (e) {}
    var out = {label: "Command Center feed", rule: "live under 15 min, stale after 1 hr (reloads every 5 min)"};
    if (!t) { out.level = "wait"; out.note = "Not loaded yet"; return out; }
    t = typeof t === "number" ? t : Date.parse(t);
    out.at = t; out.level = band(now() - t, 0.25, 1); out.note = "Read " + stamp(t) + " · " + rel(t); return out;
  }
  function routineSource(cats) {
    var list = [];
    try { list = CC.routinesList ? CC.routinesList() : []; } catch (e) {}
    var out = {label: "Routines that feed it", rule: "on time up to 1.5 cadences, late to 3, then stale; a failed run is stale"};
    if (!cats.length) { out.level = "none"; out.note = "No routine feeds this section"; out.nofeed = true; return out; }
    var mine = list.filter(function (o) { return cats.indexOf(o.cat) > -1; });
    if (!mine.length) { out.level = list.length ? "none" : "wait"; out.note = list.length ? "No routines found for " + cats.join(", ") : "Routines not read yet"; return out; }
    var judged = mine.filter(function (o) { return o.cad > 0 && o.t; }), blind = mine.filter(function (o) { return !(o.cad > 0) || !o.t; });
    var late = [], bad = [], worst = "live", newest = null;
    judged.forEach(function (o) {
      var ratio = (now() - o.t) / (o.cad * MIN), failed = /fail|error/i.test(o.status || "");
      var lv = failed || ratio > 3 ? "stale" : ratio > 1.5 ? "recent" : "live";
      if (lv === "stale") bad.push(o.name + (failed ? " (failed)" : " (" + rel(o.t) + ")")); else if (lv === "recent") late.push(o.name + " (" + rel(o.t) + ")");
      if (RANK[lv] > RANK[worst]) worst = lv;
      if (newest == null || o.t > newest) newest = o.t;
    });
    out.at = newest; out.routines = {total: mine.length, judged: judged.length, late: late.length, bad: bad.length, blind: blind.length};
    if (!judged.length) { out.level = "none"; out.note = mine.length + " routines, none with a cadence and a last run"; return out; }
    out.level = worst;
    out.note = (judged.length - late.length - bad.length) + " of " + judged.length + " on time" + (bad.length ? ". Stale: " + bad.slice(0, 3).join(", ") : "") + (late.length ? ". Late: " + late.slice(0, 3).join(", ") : "") + (blind.length ? ". " + blind.length + " with no cadence or run time (not judged)" : "");
    return out;
  }

  function evaluate(id, page) {
    var S = SECTIONS[id]; if (!S) return null;
    var rows = [hubFeedSource()];
    if (S.archive) return {id: id, label: S.label, level: "live", rows: [], archive: true, partial: false};
    var routines = routineSource(S.cats || []);
    if (!routines.nofeed) rows.push(routines);
    S.sources.forEach(function (s) {
      if (page && s.pages && s.pages.indexOf(page) < 0) return;
      rows.push(s.type === "hub" ? hubSource(s) : sheetSource(s));
    });
    var level = "live", waiting = 0, sheets = 0, sheetsRead = 0;
    rows.forEach(function (r) { if (RANK[r.level] > RANK[level]) level = r.level; if (r.level === "wait") waiting++; });
    S.sources.forEach(function (s) { if (!s.type && !(page && s.pages && s.pages.indexOf(page) < 0)) { sheets++; } });
    rows.forEach(function (r) { if (r.readAt) sheetsRead++; });
    var counts = {live: 0, recent: 0, stale: 0, none: 0, wait: 0};
    rows.forEach(function (r) { counts[r.level]++; });
    return {id: id, label: S.label, level: level, rows: rows, counts: counts, partial: sheets > 0 && sheetsRead < sheets, waiting: waiting};
  }
  function summary(e) {
    var c = e.counts, n = e.rows.length, bad = c.stale, unk = c.none, warn = c.recent;
    if (e.level === "stale") return bad + " of " + n + " stale";
    if (e.level === "none") return unk + " of " + n + " cannot be verified";
    if (e.level === "recent") return "recent, " + warn + " of " + n + " past live" + (e.waiting ? ", " + e.waiting + " unread" : "");
    if (e.level === "wait") return "checking";
    return "up to date" + (e.waiting ? ", " + e.waiting + " unread" : "");
  }

  /* ---------- UI ---------- */
  function el(t, cls, txt) { var e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function dot(level, ring) { var d = el("i", "cur-dot cur-" + level + (ring ? " cur-ring" : "")); d.setAttribute("aria-hidden", "true"); return d; }
  var pop = null, popFor = null;
  function closePop() { if (pop && pop.parentNode) pop.parentNode.removeChild(pop); pop = null; popFor = null; var b = document.querySelector(".cur-chip[aria-expanded=true]"); if (b) b.setAttribute("aria-expanded", "false"); }
  function openPop(btn, id, page) {
    closePop();
    var e = evaluate(id, page); if (!e) return;
    pop = el("div", "cur-pop"); pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", e.label + " currency");
    var h = el("div", "cur-pop-h"); h.appendChild(dot(e.level)); h.appendChild(el("b", null, e.label + ": " + summary(e)));
    var x = el("button", "cur-x", "Close"); x.type = "button"; x.addEventListener("click", closePop); h.appendChild(x);
    pop.appendChild(h);
    var list = el("div", "cur-rows");
    e.rows.slice().sort(function (a, b) { return RANK[b.level] - RANK[a.level]; }).forEach(function (r) {
      var row = el("div", "cur-row"); row.appendChild(dot(r.level));
      var m = el("div", "cur-main"); m.appendChild(el("b", null, r.label + " · " + WORD[r.level]));
      m.appendChild(el("span", null, r.note || "")); m.appendChild(el("em", null, "Rule: " + r.rule));
      row.appendChild(m); list.appendChild(row);
    });
    pop.appendChild(list);
    pop.appendChild(el("div", "cur-foot", "The worst source decides the colour. Green = live, amber = recent, red = stale, grey = cannot be verified."));
    document.body.appendChild(pop); popFor = id;
    var r = btn.getBoundingClientRect(), w = Math.min(420, window.innerWidth - 16);
    pop.style.width = w + "px"; pop.style.top = Math.min(r.bottom + 8, window.innerHeight - 120) + "px";
    pop.style.left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) + "px";
    btn.setAttribute("aria-expanded", "true");
  }
  function tabInfo() {
    var tab = ""; try { tab = CC.api && CC.api.tab || ""; } catch (e) {}
    var base = String(tab).replace(/-(data|history)$/, "");
    var id = PAGE[base]; if (!id && /centcom/.test(base)) id = "centcom";
    return {tab: tab, base: base, id: id};
  }
  function paintHeader() {
    var slot = document.getElementById("crumb-acts"), t = tabInfo();
    if (!slot) return;
    var old = slot.querySelector(".cur-chip");
    if (!t.id || SECTIONS[t.id].ownChip && document.querySelector(".sc-fresh")) { if (old) old.parentNode.removeChild(old); return; }
    var e = evaluate(t.id, t.base);
    var sig = e.level + "|" + summary(e) + "|" + (e.partial ? 1 : 0);
    if (old && old.getAttribute("data-sig") === sig && old.getAttribute("data-id") === t.id + t.base) return;
    var b = el("button", "cur-chip cur-chip-" + e.level); b.type = "button"; b.setAttribute("aria-haspopup", "dialog"); b.setAttribute("aria-expanded", "false");
    b.setAttribute("data-sig", sig); b.setAttribute("data-id", t.id + t.base);
    b.title = "Is this section up to date? Click for each source and its rule.";
    b.appendChild(dot(e.level, e.partial)); b.appendChild(el("span", null, summary(e)));
    b.addEventListener("click", function (ev) { ev.stopPropagation(); if (popFor === t.id && pop) closePop(); else openPop(b, t.id, t.base); });
    if (old) old.parentNode.replaceChild(b, old); else slot.insertBefore(b, slot.firstChild);
  }
  function paintDots() {
    function put(host, id) {
      if (!host || !id) return;
      var e = evaluate(id); if (!e) return;
      var d = host.querySelector(":scope > .cur-dot"), sig = e.level + (e.partial ? "r" : "");
      if (d && d.getAttribute("data-sig") === sig) return;
      var n = dot(e.level, e.partial); n.setAttribute("data-sig", sig);
      n.title = e.label + ": " + summary(e) + (e.partial ? ". Open the section to check its sheets too." : "");
      if (d) host.replaceChild(n, d); else host.appendChild(n);
    }
    Array.prototype.forEach.call(document.querySelectorAll("#rail > button[title]"), function (b) {
      var id = NAME[b.getAttribute("title")]; if (id) { b.classList.add("cur-host"); put(b, id); }
    });
    Array.prototype.forEach.call(document.querySelectorAll(".wv2-tile .wv2-name"), function (nm) {
      var t = (nm.textContent || "").trim(), id = NAME[t];
      if (!id) { Object.keys(CC.catLabel || {}).some(function (k) { if (CC.catLabel[k] === t) { id = NAME[k]; return true; } }); }
      var host = nm.parentNode && nm.parentNode.querySelector(".ov-cat-icon");
      if (id && host) { host.classList.add("cur-host"); put(host, id); }
    });
  }
  var timer = null;
  function paint() { timer = null; try { paintHeader(); paintDots(); if (pop && popFor) { var b = document.querySelector(".cur-chip"); if (!b) closePop(); } } catch (e) { if (window.console) console.error("currency paint failed", e); } }
  function soon() { if (!timer) timer = setTimeout(paint, 250); }

  function audit() {
    var out = [];
    Object.keys(SECTIONS).forEach(function (id) {
      var e = evaluate(id); if (!e) return;
      e.rows.forEach(function (r) { out.push({section: e.label, source: r.label, level: r.level, newest: r.at ? new Date(r.at).toISOString() : "", note: r.note, rule: r.rule}); });
    });
    return out;
  }
  CC.currency = {sections: SECTIONS, evaluate: evaluate, audit: audit, paint: paint};

  function start() {
    var app = document.getElementById("app");
    if (app) new MutationObserver(function (m) {
      if (m.every(function (x) { return x.target.closest && x.target.closest(".cur-chip,.cur-pop,.cur-dot"); })) return;
      soon();
    }).observe(app, {childList: true, subtree: true});
    document.addEventListener("click", function (ev) { if (pop && !ev.target.closest(".cur-pop,.cur-chip")) closePop(); });
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") closePop(); });
    setInterval(paint, 15000);
    function routines() { if (CC.ensureRoutines && CC.api && CC.api.data) CC.ensureRoutines(paint); else setTimeout(routines, 2000); }
    setTimeout(routines, 1500);
    paint();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
