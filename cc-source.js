/* cc-source.js — Source mode (Atlas, 2026-11-28, JD's ask).
   Hold Option+Shift (Alt+Shift): every card lights up. Click one to open the exact Google Sheet tab
   its numbers come from. Cards with no known source get a muted dashed outline and say so.
   One shared helper for every page. How a card's source is found, first match wins:
     1. data-src on the card (any module can set it: el.setAttribute("data-src", url)).
     2. A Google Sheets link already inside the card ("Open sheet ↗" and similar).
     3. SRC.pages[page]: [title regex, sheet, gid] rules matched against the card's first line.
     4. The page's own tab list (the same tabs its "Data" page shows), matched on the title.
     5. The page's category sheet (CC.catSheetUrl), shown as "whole sheet".
   To add a source: add a rule to SRC.pages below, or set data-src where the card is built. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}};

  function U(id, gid) { return "https://docs.google.com/spreadsheets/d/" + id + "/edit" + (gid != null && gid !== "" ? "#gid=" + gid : ""); }
  var SH = {
    health: ["1f1EsQ-qwlJ4U_e7Qv77mUuQfaFov4Ye4rquoGlX6k9w", "Health Data"],
    ledger: ["1q55Fji0zxyxLejxQSXFHguvu3C3hi2Jie4HDzYZ39LM", "Projects and Ledger"],
    pulse: ["1qoVocRUbWy10aXwubXrS6YI6NZaQk_QaDA_QKv523nk", "Business Pulse"],
    socw: ["1feWx7EtthSFXvQhYej6-vOvowNAvbf58rjCl1nlwZ4g", "Website & Listings Watch"],
    socData: ["1Azc5F5FcXWJjFyqhdz50B8j4szYrwJmv3u5t3bQZKbg", "Social Data"],
    socTracker: ["1FMaZUjc2wp4GAJQMgciyGWtBfVykMbWvFHf2Nn4pJnU", "Social Tracker"],
    fin: ["1-PXlHgh0rrJhhAJZZqaiE9cwDn6LUqxyT_j-5KzxMW0", "Finance Data"],
    clk: ["1PMQP_FGlHp1GBLDd70P01-seK8tWN7rtIRZbnSXXOAg", "Clarkson Data"],
    taxi: ["18IAvYJbZ2D8TKcmIEhLbtjOZNsVbPLbhn9cWCnU7Osg", "Uber Taxi Data"],
    pers: ["1-eIlVRMm5-U5PvNhKPKGgltYvLHaqmQpcuo6pGHyJK8", "Personal Data"],
    admin: ["1_CstkGl_8mQStmX2r2dIZNJ29CHKFpQApFlS0kIJrxA", "Admin Data"],
    ccData: ["1w9xuc3IyVLkLRSyNTEVdaWlZQ54NCOVKyjW-E-xYGvY", "Command Center Data"],
    recData: ["1lmiEWnBCjW97riQDtskghHQbQQS9FSfFHugvPjMfLYk", "Records Data"],
    recRegistry: ["10zFa9fDKeuJcot85RZgl78b7Dc4xJ486zK1gCCFOw_w", "Records Registry"],
    recRoom: ["17N3VA6MthdcQAhP6X0_LLZBg7VSurNIKi-q8HGkiov0", "Room inventory"],
    recFile: ["1LQZsF518Lcx7GwyfFuwrX_2QMsPaJxdZn8DHffPkv8E", "File Inventory"],
    centcom: ["1cVQtcyfT5-1xRa1N4i5tsAgGBXzPoEKme-ijl73LFhc", "CENTCOM"]
  };
  var NAME_BY_ID = {}; Object.keys(SH).forEach(function (k) { NAME_BY_ID[SH[k][0]] = SH[k][1]; });
  function R(re, sheet, gid, tab) { return {re: re, sheet: sheet, gid: gid, tab: tab}; }

  var H = "health", HG = {workouts: "73573522", vitals: "1526580111", sleep: "87092156", apple: "1409470097"};
  var SRC = CC.SRC = {
    /* page id (the URL hash) → rules, tried in order against the card's first line */
    pages: {
      health: [
        R(/sleep/i, H, HG.sleep, "Sleep"),
        R(/steps|vitals|resting|hrv|heart|energy|weight|vo2/i, H, HG.vitals, "Vitals"),
        R(/apple/i, H, HG.apple, "Apple Workouts"),
        R(/session|active days|cardio|training|workout|volume|lifting|triceps|biceps|chest|back|legs|shoulders|body|muscle/i, H, HG.workouts, "Workouts")
      ],
      business: [
        R(/projects|ledger|on you|waiting|scheduled|shot|collect|next shoot/i, "ledger", "0", "Projects"),
        R(/instagram posting|market pulse|leaders|most posts|largest following|fastest growing/i, "pulse", "570304817", "IG Activity"),
        R(/competitor|moves|ai search|ladder|activity outside/i, "pulse", "1641812027", "Moves"),
        R(/website|main site|pricing page|portfolio/i, "socw", "787349516", "Website"),
        R(/social|linkedin|instagram|facebook|google business|days since last post/i, "socw", "0", "Channels")
      ],
      wall: [
        R(/^business\b/i, "ledger", "0", "Projects"),
        R(/^health\b/i, H, HG.workouts, "Workouts"),
        R(/^(local \/ centcom|cnt\.?com)/i, "centcom", "110003510", "Scanner"),
        R(/^social\b/i, "socData", null), R(/^finance\b/i, "fin", null), R(/^clarkson\b/i, "clk", null),
        R(/^uber \/ taxi/i, "taxi", null), R(/^personal\b/i, "pers", null), R(/^hub core/i, "admin", "0", "Routines"),
        R(/^records/i, "recData", null), R(/^inbox/i, "ccData", "675835590", "Items")
      ],
      admin: [R(/routine/i, "admin", "0", "Routines"), R(/run ?log/i, "admin", "783423352", "RunLog"), R(/task queue|queue/i, "ccData", "592375441", "Task Queue")],
      sources: [R(/routines? ok|routine/i, "admin", "0", "Routines"), R(/crew|pulse|message/i, "ccData", "852169438", "Messages"), R(/today|business|needs you|collected|outstanding/i, "ccData", "675835590", "Items"),
        R(/usage/i, "admin", null, "Usage")],
      ubertaxi: [R(/by year|by month|taxi trips 20|all-time|since last/i, "taxi", "186456877", "Taxi One (Square)"), R(/recent taxi|uber/i, "taxi", "0", "Taxi Raw")]
    },
    /* page id → [sheet key, [tab label, gid]...] (the same tabs each page's Data view lists) */
    tabs: {
      social: ["socData", [["Social Alerts", "1388035126"], ["IG Followers", "1134818356", "socTracker"], ["IG Following", "915372016", "socTracker"],
        ["Following Changes", "251636271", "socTracker"], ["Unfollow", "251636271", "socTracker"], ["Exports", "1243149427", "socTracker"],
        ["FB Overview", "1625729906", "socTracker"], ["Facebook", "1625729906", "socTracker"], ["FB Connections", "375408947", "socTracker"]]],
      finance: ["fin", [["Transactions", "1743978522"], ["Spending", "1743978522"], ["Keeper Runs", "1919467528"], ["Keeper Daily", "1029881691"]]],
      clarkson: ["clk", [["Overview", "63113935"], ["Waiting", "1639999683"], ["Schedule", "1952968140"], ["Shift", "1952968140"], ["Events", "824966976"],
        ["Raw", "1117855041"], ["Email", "1815511294"], ["Queue", "814927088"], ["Due", "459886470"], ["Overdue", "459886470"], ["Ambassador", "1985650130"]]],
      ubertaxi: ["taxi", [["Taxi Raw", "0"], ["Trips", "0"], ["Earnings", "0"], ["Contact Drops", null]]],
      personal: ["pers", [["Message Counts", "0"], ["Message Summaries", "228050038"], ["Messages", "1241492085"], ["Notes", "2002112786"], ["Photos", "1805529459"],
        ["Music", "227571293"], ["Alarms", "98513294"], ["Reminders", "625820211"], ["Device", "2013735349"], ["Battery", "2013735349"],
        ["Network", "1229749398"], ["Location", "689801000"], ["Upcoming Events", "1828407225"], ["Events", "1828407225"]]],
      "records-files": ["recData", [["Inventory", "0"], ["Room", "0", "recRoom"], ["File", "0", "recFile"], ["Registry", "887367417", "recRegistry"]]],
      "local-centcom": ["centcom", [["Feed", "2064150175"], ["Packets", "2064150175"], ["Events", "1272955197"], ["Scanner", "110003510"], ["Sources", "643627581"],
        ["Checks", "1055934024"], ["Posts", "0"], ["Chatter", "1858170486"],
        ["Campus", "943674373"], ["Source Health", "1823685757"], ["Taxi Zero", "1935918800"], ["Expired", "1612369840"],
        ["Watchdog", "1151750368"], ["Hockey", "568508913"], ["README", "1896588490"],
        ["LOCOM Posts", "667452089"], ["LOCOM Events", "1628942083"], ["LOCOM Sources", "203919312"], ["LOCOM Checks", "232239629"]]],
      admin: ["admin", [["Routines", "0"], ["Run Log", "783423352"]]]
    },
    /* page id → category name in CC.catSheetUrl (whole-sheet fallback) */
    cat: {health: "Health", social: "Social", finance: "Finance", clarkson: "Clarkson", ubertaxi: "Uber / Taxi", personal: "Personal",
      admin: "Hub Core / Admin", "records-files": "Records & Files", "local-centcom": "Local / CENTCOM"}
  };

  function page() { return (location.hash.replace(/^#\/?/, "") || "wall").split(/[/?]/)[0].replace(/-data$/, "").replace(/^local-centcom-events$/, "local-centcom").toLowerCase(); }
  function firstLine(el) { var t = (el.innerText || "").trim().split("\n")[0] || ""; return t.trim().slice(0, 80); }
  function sheetName(url) { var m = /\/d\/([^/]+)/.exec(url || ""); return m ? (NAME_BY_ID[m[1]] || "Google Sheet") : "Source"; }

  /* → {url, label, weak} or null */
  function resolve(el) {
    var ds = el.getAttribute("data-src");
    if (ds) return {url: ds, label: el.getAttribute("data-src-label") || sheetName(ds)};
    var a = el.querySelector('a[href*="docs.google.com/spreadsheets"]');
    if (a) return {url: a.href, label: sheetName(a.href) + (/gid=/.test(a.href) ? "" : " (whole sheet)")};
    var p = page(), t = firstLine(el), rules = SRC.pages[p] || [], i;
    for (i = 0; i < rules.length; i++) if (rules[i].re.test(t)) {
      var s = SH[rules[i].sheet];
      return {url: U(s[0], rules[i].gid), label: s[1] + (rules[i].tab ? " › " + rules[i].tab : " (whole sheet)")};
    }
    var tb = SRC.tabs[p];
    if (tb) for (i = 0; i < tb[1].length; i++) {
      var row = tb[1][i], re = new RegExp("\\b" + row[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      if (re.test(t)) { var s2 = SH[row[2] || tb[0]]; return {url: U(s2[0], row[1]), label: s2[1] + " › " + row[0]}; }
    }
    return null;
  }
  function pageFallback() {
    var p = page(), cat = SRC.cat[p], url = cat && CC.catSheetUrl && CC.catSheetUrl[cat];
    if (url) return {url: url, label: sheetName(url) + " (whole sheet)", weak: true};
    if (p === "business") return {url: U(SH.ledger[0], "0"), label: "Projects and Ledger › Projects", weak: true};
    return null;
  }

  /* Card candidates: framed boxes (border + rounded corners) of card size, plus anything with data-src. */
  function isCard(e) {
    if (e.hasAttribute("data-src")) return true;
    if (e.closest(".cc-src-tip, .topbar, header, nav")) return false;
    var r = e.getBoundingClientRect();
    if (r.width < 110 || r.height < 54) return false;
    if (r.width > innerWidth * 0.98 && r.height > innerHeight * 0.9) return false;
    var cs = getComputedStyle(e);
    return parseFloat(cs.borderTopLeftRadius) >= 6 && cs.borderTopStyle !== "none" && parseFloat(cs.borderTopWidth) > 0 && cs.display !== "inline";
  }
  var ON = false, cards = [], tip = null, hoverEl = null;
  function scan() {
    cards = [];
    var all = document.body.querySelectorAll("section, article, div, button, li, a");
    for (var i = 0; i < all.length && cards.length < 400; i++) {
      var e = all[i];
      if (!e.offsetParent && getComputedStyle(e).position !== "fixed") continue;
      if (isCard(e)) cards.push(e);
    }
    cards.forEach(function (e) { var s = resolve(e); e.classList.add(s ? "cc-src-on" : "cc-src-none"); e.__ccsrc = s; });
  }
  function clear() { cards.forEach(function (e) { e.classList.remove("cc-src-on", "cc-src-none", "cc-src-hot"); delete e.__ccsrc; }); cards = []; hideTip(); }
  function cardFor(target) {
    var e = target, fallback = null;
    while (e && e !== document.body) {
      if (e.__ccsrc !== undefined) { if (e.__ccsrc) return {el: e, src: e.__ccsrc}; if (!fallback) fallback = e; }
      e = e.parentElement;
    }
    return fallback ? {el: fallback, src: null} : null;
  }
  /* ================= Source check panel (Nov 29 evening) =================
     JD: holding Option+Shift should answer, for any card, "Where did this number come from? Who put it
     here? Is it up to date?", with real times, not just "5 days ago", and with a way to tell whether the
     clock itself is stale. The panel shows three independent clocks on one timeline:
       1. Newest row: the newest write stamp inside the tab (captured_at, updated_at ...), i.e. when the
          data itself was last written.
       2. Writer last ran: the routine's own last_run from Admin Data > Routines, with its cadence, so a
          late or silent writer shows as overdue.
       3. Read by this page: when Command Center pulled the tab, and whether that was fresh from Google
          Sheets or this browser's saved copy.
     Cross-checks compare them (a writer that ran but wrote nothing new, data newer than the writer's own
     stamp, stamps in the future, rows with impossible dates) and give one verdict. Every time is shown
     as a full date and time on this computer's clock, which is printed at the bottom. */
  var CAT_BY_SHEET = {health: "Health", ledger: "Business", pulse: "Business", socw: "Business", socData: "Social", socTracker: "Social",
    fin: "Finance", clk: "Clarkson", taxi: "Uber / Taxi", pers: "Personal", admin: "Hub Core / Admin", ccData: "Hub Core / Admin",
    recData: "Records & Files", recRegistry: "Records & Files", recRoom: "Records & Files", recFile: "Records & Files", centcom: "Local / CENTCOM"};
  var KEY_BY_ID = {}; Object.keys(SH).forEach(function (k) { KEY_BY_ID[SH[k][0]] = k; });
  var HUB_SHEETS = {ccData: 1, admin: 1};
  function parseUrl(url) {
    var m = /\/d\/([^/#?]+)/.exec(url || ""), g = /gid=(\d+)/.exec(url || "");
    return m ? {id: m[1], gid: g ? g[1] : null, key: KEY_BY_ID[m[1]] || null} : null;
  }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }
  function fullT(t) {
    var d = new Date(t), now = new Date(), sameY = d.getFullYear() === now.getFullYear();
    return d.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric", year: sameY ? undefined : "numeric"}) + ", " + d.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"});
  }
  function span(ms) {
    var a = Math.abs(ms), m = a / 60000;
    if (m < 1) return "seconds"; if (m < 60) return Math.round(m) + " min"; var hh = m / 60;
    if (hh < 48) { var H = Math.floor(hh), M = Math.round(m - H * 60); return H + " h" + (M && H < 10 ? " " + M + " min" : ""); }
    return Math.round(hh / 24) + " days";
  }
  function cadTxt(min) { if (!min) return "no set schedule"; if (min < 60) return "every " + min + " min"; if (min < 1440) return "every " + Math.round(min / 60) + " h"; if (min === 1440) return "daily"; if (min === 10080) return "weekly"; return "every " + Math.round(min / 1440) + " days"; }
  function CN(c) { return (CC.catLabel && CC.catLabel[c]) || c; }
  function catOf(src) {
    var p = parseUrl(src && src.url), cat = p && p.key && CAT_BY_SHEET[p.key];
    if (cat) return cat;
    var pg = page(); return SRC.cat[pg] || null;
  }
  function readsFor(src) {
    var p = parseUrl(src && src.url), out = [], R = CC.sheetReads || {};
    if (!p) return out;
    if (p.gid != null && R[p.id + "_" + p.gid]) return [R[p.id + "_" + p.gid]];
    Object.keys(R).forEach(function (k) { if (R[k].sheetId === p.id) out.push(R[k]); });
    if (out.length < 2) return out;
    /* whole sheet: combine the tabs this page read (newest stamp wins, oldest read time counts) */
    var c = {rows: 0, readAt: null, how: "live", newest: null, stampCol: null, newestDate: null, dateCol: null, future: 0, futureMax: null, bad: 0, label: out.length + " tabs"};
    out.forEach(function (o) {
      c.rows += o.rows; c.future += o.future; c.bad += o.bad;
      if (c.readAt == null || o.readAt < c.readAt) c.readAt = o.readAt; if (o.how === "saved") c.how = "saved";
      if (o.newest && (!c.newest || o.newest > c.newest)) { c.newest = o.newest; c.stampCol = o.stampCol + " (" + String(o.label || "").replace(/^Could not (load|read) /, "") + ")"; }
      if (o.newestDate && (!c.newestDate || o.newestDate > c.newestDate)) { c.newestDate = o.newestDate; c.dateCol = o.dateCol; }
      if (o.futureMax && (!c.futureMax || o.futureMax > c.futureMax)) c.futureMax = o.futureMax;
    });
    return [c];
  }
  function routinesFor(src, cat) {
    var all = CC.routinesList ? CC.routinesList() : [], p = parseUrl(src && src.url), sheet = p && p.key ? SH[p.key][1].toLowerCase() : "";
    var tab = src && src.label && src.label.indexOf(" › ") > -1 ? src.label.split(" › ")[1].toLowerCase() : "";
    var hits = all.filter(function (o) {
      var to = (o.feedsTo + " " + o.notes + " " + o.desc).toLowerCase();
      return (cat && o.cat === cat) || (sheet && to.indexOf(sheet) > -1);
    }).map(function (o) {
      var to = (o.feedsTo + " " + o.name + " " + o.desc).toLowerCase(), sc = 0;
      if (tab && to.indexOf(tab) > -1) sc += 3; if (sheet && to.indexOf(sheet) > -1) sc += 2; if (o.t) sc += 1;
      return {o: o, sc: sc};
    }).sort(function (a, b) { return b.sc - a.sc || (b.o.t || 0) - (a.o.t || 0); });
    return hits.slice(0, 3).map(function (x) { return x.o; });
  }
  var I = {
    sheet: "M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h8",
    who: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2",
    ok: "M5 12.5l4.5 4.5L19 7.5", warn: "M12 4l9 16H3z M12 10v4 M12 17.5v.5", bad: "M6 6l12 12 M18 6L6 18", info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v6 M12 7.5v.5"
  };
  function ic(d, cls) { return '<svg class="' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; }

  function buildCheck(el, src) {
    var now = Date.now(), fb = !src && pageFallback(), s = src || fb, cat = catOf(s), reads = readsFor(s), rd = reads[0] || null;
    var p = parseUrl(s && s.url), hub = p && p.key && HUB_SHEETS[p.key];
    var hubAt = CC.api && CC.api.sheetAt ? CC.api.sheetAt() : null;
    if (CC.ensureRoutines && CC.routinesState && CC.routinesState() === "idle") CC.ensureRoutines(refresh);
    var rts = routinesFor(s, cat), rt = rts[0] || null, rState = CC.routinesState ? CC.routinesState() : "idle";

    /* ---- the three clocks ---- */
    var newest = rd && (rd.newest || rd.newestDate), newestCol = rd ? (rd.newest ? rd.stampCol : rd.dateCol) : null, newestIsStamp = !!(rd && rd.newest);
    var readAt = rd ? rd.readAt : hub ? hubAt : null, readHow = rd ? rd.how : hub ? "hub" : null;
    var runAt = rt && rt.t, cad = rt && rt.cad, due = runAt && cad ? runAt + cad * 60000 : null;

    /* ---- cross-checks ---- */
    var checks = [];
    function chk(k, txt) { checks.push({k: k, t: txt}); }
    if (rt) {
      if (/fail|error/i.test(rt.status)) chk("bad", "The writer's last run reported " + (rt.status || "a failure") + ".");
      if (due) { if (now > due + cad * 60000 * 0.5) chk(now > due + cad * 60000 * 2 ? "bad" : "warn", "The writer is overdue by " + span(now - due) + " (" + cadTxt(cad) + ")."); else chk("ok", "The writer ran on schedule (" + cadTxt(cad) + ")."); }
      else if (runAt) chk("info", "The writer has no set schedule, so lateness can't be judged.");
      else chk("warn", "The writer has never recorded a run time.");
      if (runAt && newest && newestIsStamp) {
        if (newest > runAt + 10 * 60000) chk("warn", "The data is " + span(newest - runAt) + " newer than the writer's own last-run stamp, so that stamp is not being kept up to date.");
        else if (cad && runAt - newest > Math.max(cad * 60000 * 3, 6 * 3600000)) chk("info", "The writer last ran " + span(runAt - newest) + " after the newest row: it is running but has found nothing new since.");
        else chk("ok", "The writer's clock and the data agree.");
      }
    } else chk("info", rState === "loading" ? "Reading the routines list to find who writes this." : "No routine on file says it writes this, so nobody vouches for its schedule.");
    if (rd) {
      if (rd.future) chk("bad", rd.future + (rd.future === 1 ? " row has a" : " rows have a") + " write stamp in the future (up to " + fullT(rd.futureMax) + "). The writer's clock or its date parsing is wrong.");
      else if (newestIsStamp) chk("ok", "No write stamps in the future.");
      if (rd.bad) chk("warn", rd.bad + (rd.bad === 1 ? " date is" : " dates are") + " impossible (before 2015) and were left out.");
      if (!newest) chk("warn", "This tab has no time stamps at all, so its age can't be proven.");
      else if (!newestIsStamp) chk("info", "This tab has no write stamps. The age shown is from its newest dated row in " + newestCol + ".");
      if (rd.how === "saved") chk(now - rd.readAt > 10 * 60000 ? "warn" : "info", "This page is showing this browser's saved copy from " + fullT(rd.readAt) + ", not a fresh read.");
      else chk("ok", "Read fresh from Google Sheets " + span(now - rd.readAt) + " ago.");
    } else if (hub && hubAt) chk("ok", "Comes with the hub data, read " + span(now - hubAt) + " ago.");
    else chk("warn", "This page has not read this tab yet, so nothing here can be checked.");

    /* ---- verdict ---- */
    var worst = checks.some(function (c) { return c.k === "bad"; }) ? "bad" : checks.some(function (c) { return c.k === "warn"; }) ? "warn" : null;
    var limit = cad ? cad * 60000 * 2 : 36 * 3600000, dataAge = newest ? now - newest : null;
    var verdict = !s ? ["none", "No source"] : worst === "bad" ? ["bad", "Stale or broken"] : (dataAge == null && !runAt) ? ["unk", "Unverified"]
      : worst === "warn" ? ["warn", "Check it"] : (runAt && due && now <= due + cad * 60000 * 0.5) || (dataAge != null && dataAge <= limit) ? ["ok", "Current"] : ["warn", "Getting old"];

    /* ---- timeline: the three clocks against now ---- */
    var pts = [];
    if (newest) pts.push({t: newest, c: "#4fbfb0", l: "Newest row"});
    if (runAt) pts.push({t: runAt, c: "#b48cf2", l: "Writer ran"});
    if (readAt) pts.push({t: readAt, c: "#7aa7ff", l: "Read"});
    var tl = "";
    if (pts.length) {
      var t0 = Math.min.apply(null, pts.map(function (x) { return x.t; })), t1 = Math.max(now, due && due < now + (now - t0) ? due : now);
      var spanMs = Math.max(t1 - t0, 30 * 60000); t0 = t0 - spanMs * 0.06; var W = t1 + spanMs * 0.04 - t0;
      function X(t) { return Math.max(0, Math.min(100, (t - t0) / W * 100)); }
      tl = '<div class="ccs-tl"><div class="ccs-tl-axis"></div>' +
        (due && due < now ? '<div class="ccs-tl-over" style="left:' + X(due) + '%;width:' + (X(now) - X(due)) + '%" title="Overdue since ' + esc(fullT(due)) + '"></div>' : "") +
        (due && due >= now ? '<div class="ccs-tl-due" style="left:' + X(due) + '%" title="Next run due ' + esc(fullT(due)) + '"></div>' : "") +
        pts.map(function (x) { return '<i style="left:' + X(x.t) + '%;--c:' + x.c + '" title="' + esc(x.l + ": " + fullT(x.t)) + '"></i>'; }).join("") +
        '<b class="ccs-tl-now" style="left:' + X(now) + '%"></b>' +
        '<span class="ccs-tl-l" style="left:0">' + esc(fullT(t0 + spanMs * 0.06)) + '</span><span class="ccs-tl-r">now</span></div>';
    }
    function clockRow(c, label, t, sub) {
      return '<div class="ccs-clk"><i style="--c:' + c + '"></i><span class="ccs-clk-l">' + label + '</span>' +
        (t ? '<b>' + esc(fullT(t)) + '</b><em>' + esc(span(now - t)) + (t > now ? " ahead" : " ago") + '</em>' : '<b class="muted">Not known</b><em></em>') +
        (sub ? '<small>' + sub + '</small>' : "") + '</div>';
    }
    var tabLabel = s ? s.label : "";
    var label = rd && rd.label ? String(rd.label).replace(/^Could not (load|read) /, "") : "";
    var html =
      '<div class="ccs-h">' + ic(I.clock, "ccs-hic") + '<span>Source check</span><em class="ccs-v ccs-v-' + verdict[0] + '">' + verdict[1] + '</em></div>' +
      '<div class="ccs-sec"><div class="ccs-st">' + ic(I.sheet) + 'Where it comes from</div>' +
        (s ? '<div class="ccs-big">' + esc(tabLabel) + '</div><div class="ccs-sub">' + (src ? "" : "No source set for this card. Showing the page's sheet. ") +
          (rd ? rd.rows.toLocaleString() + (rd.rows === 1 ? " row" : " rows") + " read" + (label ? " (" + esc(label) + ")" : "") : hub ? "Read as part of the hub data" : "Not read by this page yet") +
          '. Click the card to open it.</div>' : '<div class="ccs-big muted">No source on file for this card</div>') + '</div>' +
      '<div class="ccs-sec"><div class="ccs-st">' + ic(I.who) + 'Who put it here</div>' +
        (rt ? rts.map(function (o, i) {
          return '<div class="ccs-who' + (i ? " alt" : "") + '"><b>' + esc(o.name) + '</b><small>' +
            esc([CN(o.cat), o.runsOn ? "runs on " + o.runsOn : "", cadTxt(o.cad), o.outputs ? "last wrote " + o.outputs + " rows" : ""].filter(Boolean).join(" · ")) + '</small></div>';
        }).join("") : '<div class="ccs-sub">' + (rState === "loading" ? "Reading the routines list..." : rState === "error" ? "Couldn't read the routines list." : "No routine on file writes this" + (cat ? " (" + esc(CN(cat)) + ")" : "") + ". It may be typed in by hand.") + '</div>') + '</div>' +
      '<div class="ccs-sec"><div class="ccs-st">' + ic(I.clock) + 'Is it current</div>' +
        clockRow("#4fbfb0", "Newest row", newest, newestCol ? "from column " + esc(newestCol) + (newestIsStamp ? "" : " (a date, not a write stamp)") : "") +
        clockRow("#b48cf2", "Writer last ran", runAt, rt ? esc((rt.status || "no status") + " · " + cadTxt(cad) + (due ? (due < now ? " · was due " : " · next due ") + fullT(due) : "")) : "") +
        clockRow("#7aa7ff", "Read by this page", readAt, readHow === "live" ? "fresh from Google Sheets" : readHow === "saved" ? "this browser's saved copy" : readHow === "hub" ? "with the hub data" : "") +
        tl + '</div>' +
      '<div class="ccs-sec ccs-checks">' + checks.map(function (c) { return '<div class="ccs-ck ccs-ck-' + c.k + '">' + ic(I[c.k]) + '<span>' + esc(c.t) + '</span></div>'; }).join("") + '</div>' +
      '<div class="ccs-foot">Times are on this computer\'s clock: ' + esc(new Date(now).toLocaleString("en-US", {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short"})) + '</div>';
    buildCheck.last = verdict[0];
    return html;
  }
  var lastEl = null, lastSrc = null;
  function refresh() { if (ON && lastEl && tip && tip.style.display === "block") showTip(lastEl, lastSrc); }
  function showTip(el, src) {
    if (!tip) { tip = document.createElement("div"); tip.className = "cc-src-tip ccs"; tip.setAttribute("role", "dialog"); tip.setAttribute("aria-label", "Source check"); document.body.appendChild(tip); }
    if (el !== lastEl || !tip.firstChild || tip.__t !== Math.floor(Date.now() / 5000)) { tip.innerHTML = buildCheck(el, src); tip.__t = Math.floor(Date.now() / 5000); }
    lastEl = el; lastSrc = src;
    tip.style.display = "block";
    var r = el.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight, gap = 12, x, y;
    if (r.right + gap + w <= innerWidth - 8) x = r.right + gap; else if (r.left - gap - w >= 8) x = r.left - gap - w; else x = Math.max(8, Math.min(innerWidth - w - 8, r.left));
    y = Math.max(8, Math.min(innerHeight - hh - 8, r.top));
    if (x === Math.max(8, Math.min(innerWidth - w - 8, r.left))) y = r.bottom + gap + hh <= innerHeight - 8 ? r.bottom + gap : Math.max(8, r.top - gap - hh);
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  function hideTip() { if (tip) tip.style.display = "none"; if (hoverEl) hoverEl.classList.remove("cc-src-hot"); hoverEl = null; lastEl = null; }
  function on() { if (ON) return; ON = true; document.documentElement.classList.add("cc-src-mode"); scan(); }
  function off() { if (!ON) return; ON = false; document.documentElement.classList.remove("cc-src-mode"); clear(); }
  function typing(e) { var t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); }

  addEventListener("keydown", function (e) { if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && !typing(e)) on(); }, true);
  addEventListener("keyup", function (e) { if (!e.altKey || !e.shiftKey) off(); }, true);
  addEventListener("blur", off);
  addEventListener("hashchange", function () { if (ON) { clear(); setTimeout(scan, 400); } });
  document.addEventListener("mousemove", function (e) {
    if (!ON) return;
    if (!e.altKey || !e.shiftKey) { off(); return; }
    var c = cardFor(e.target);
    if (!c) { hideTip(); return; }
    if (hoverEl !== c.el) { hideTip(); hoverEl = c.el; hoverEl.classList.add("cc-src-hot"); }
    showTip(c.el, c.src);
  }, true);
  function block(e) { if (ON) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); } }
  document.addEventListener("mousedown", block, true);
  document.addEventListener("mouseup", block, true);
  document.addEventListener("click", function (e) {
    if (!ON) return;
    block(e);
    var c = cardFor(e.target), src = (c && c.src) || pageFallback();
    /* No features string: with one (even just "noopener") Chrome opens a popup window; without it, a
       normal new tab. JD asked for a tab (Nov 28). Opener cut by hand instead. */
    if (src) { var w = window.open(src.url, "_blank"); if (w) { try { w.opener = null; } catch (x) {} } }
  }, true);


  /* ================= Freshness edge + lens (Dec 1, JD picked proposal A plus B's switch) =================
     A: a thin bar along the top edge of every card that has a real source. Its colour is the Source check
        verdict (green current, amber check it or getting old, red stale or broken, grey unverified), so "is
        it current" costs no clicks. Clicking the bar pins the full Source check panel next to the card.
     B: a switch (in the rail, above the health meter) that tints every card's outline by the same verdict,
        for a quick whole-page audit. Remembered in this browser. Option+Shift still works as before. */
  var FE = {on: false, timer: 0, last: 0, vcache: {}, pin: null};
  try { FE.on = localStorage.getItem("cc_lens") === "1"; } catch (e) {}
  var VCOL = {ok: "var(--green,#4fd18b)", warn: "var(--amber,#f0b450)", bad: "var(--red,#ff6b7a)", unk: "var(--muted,#8a8fa3)"};
  var VTXT = {ok: "Current", warn: "Check it", bad: "Stale or broken", unk: "Unverified"};
  function verdictFor(el, src) {
    var key = (src.url || "") + "|" + page(), c = FE.vcache[key], now = Date.now();
    if (c && now - c.t < 30000) return c.v;
    var v = "unk"; try { buildCheck(el, src); v = buildCheck.last || "unk"; } catch (e) {}
    FE.vcache[key] = {t: now, v: v === "none" ? "unk" : v}; return FE.vcache[key].v;
  }
  function paintEdges() {
    FE.last = Date.now();
    var all = document.body.querySelectorAll("section, article, div, button, li, a"), marked = [], i, e;
    document.querySelectorAll(".fe-edge").forEach(function (n) { n.remove(); });
    document.querySelectorAll(".fe-card").forEach(function (n) { n.classList.remove("fe-card", "fe-ok", "fe-warn", "fe-bad", "fe-unk"); n.__fe = null; });
    for (i = 0; i < all.length && marked.length < 120; i++) {
      e = all[i];
      if (!e.offsetParent) continue;
      if (e.closest(".cc-src-tip, .topbar, header, nav, .rail, #rail, #mob")) continue;
      if (marked.some(function (m) { return m.contains(e); })) continue;
      if (!isCard(e)) continue;
      var src = resolve(e); if (!src) continue;
      var v = verdictFor(e, src); if (!VCOL[v]) v = "unk";
      var bar = document.createElement("button"); bar.type = "button"; bar.className = "fe-edge"; bar.style.setProperty("--fe", VCOL[v]);
      bar.setAttribute("aria-label", VTXT[v] + ". Show where this card comes from, who writes it and when");
      bar.title = VTXT[v] + " · click for the source";
      (function (card, s2) { bar.addEventListener("click", function (ev) { ev.stopPropagation(); ev.preventDefault(); pinPanel(card, s2); }); })(e, src);
      if (getComputedStyle(e).position === "static") e.style.position = "relative";
      e.classList.add("fe-card", "fe-" + v); e.appendChild(bar); marked.push(e);
    }
  }
  function schedule() {
    if (FE.timer) return;
    var wait = Math.max(1500, 8000 - (Date.now() - FE.last));
    FE.timer = setTimeout(function () { FE.timer = 0; if (ON) return; if (FE.pin && FE.pin.style.display === "block") { schedule(); return; } try { paintEdges(); } catch (e) { console.warn("[edge]", e); } }, wait);
  }
  function pinPanel(el, src) {
    hidePin();
    var p = document.createElement("div"); p.className = "cc-src-tip ccs fe-pin"; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Source check");
    var b = buildCheck(el, src); p.innerHTML = '<button type="button" class="fe-x" aria-label="Close">Close</button>' + b;
    document.body.appendChild(p); p.style.display = "block"; FE.pin = p;
    var r = el.getBoundingClientRect(), w = p.offsetWidth, hh = p.offsetHeight, gap = 10, x, y;
    if (r.right + gap + w <= innerWidth - 8) x = r.right + gap; else if (r.left - gap - w >= 8) x = r.left - gap - w; else x = Math.max(8, Math.min(innerWidth - w - 8, r.left));
    y = Math.max(8, Math.min(innerHeight - hh - 8, r.top));
    p.style.left = x + "px"; p.style.top = y + "px";
    p.querySelector(".fe-x").addEventListener("click", hidePin);
    p.querySelector(".fe-x").focus();
  }
  function hidePin() { if (FE.pin) { FE.pin.remove(); FE.pin = null; } }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hidePin(); });
  document.addEventListener("mousedown", function (e) { if (FE.pin && !e.target.closest(".fe-pin, .fe-edge")) hidePin(); }, true);
  function setLens(on) { FE.on = !!on; document.documentElement.classList.toggle("fe-lens", FE.on); try { localStorage.setItem("cc_lens", FE.on ? "1" : "0"); } catch (e) {} var b = document.getElementById("feLens"); if (b) { b.setAttribute("aria-pressed", FE.on ? "true" : "false"); b.title = FE.on ? "Freshness lens on: cards are tinted by how current they are" : "Freshness lens off"; } }
  CC.freshLens = {toggle: function () { setLens(!FE.on); }, set: setLens, get: function () { return FE.on; }, repaint: function () { FE.vcache = {}; paintEdges(); }};
  setLens(FE.on);
  new MutationObserver(function (m) { if (m.every(function (r) { return r.target.closest && r.target.closest(".fe-edge, .fe-pin"); })) return; schedule(); }).observe(document.body, {childList: true, subtree: true});
  addEventListener("hashchange", function () { FE.vcache = {}; setTimeout(schedule, 600); });
  setTimeout(schedule, 3000);

  var st = document.createElement("style");
  st.textContent =
    "html.cc-src-mode, html.cc-src-mode *{cursor:pointer!important}" +
    ".cc-src-on{outline:1.5px solid color-mix(in srgb,var(--accent,#8b7bff) 75%,transparent)!important;outline-offset:2px;" +
      "box-shadow:0 0 0 1px color-mix(in srgb,var(--accent,#8b7bff) 25%,transparent),0 0 18px color-mix(in srgb,var(--accent,#8b7bff) 28%,transparent)!important;transition:box-shadow .12s ease,outline-color .12s ease}" +
    ".cc-src-on.cc-src-hot{outline:2px solid var(--accent,#8b7bff)!important;box-shadow:0 0 0 1px var(--accent,#8b7bff),0 0 28px color-mix(in srgb,var(--accent,#8b7bff) 55%,transparent)!important}" +
    ".cc-src-none{outline:1px dashed color-mix(in srgb,var(--muted,#8a8fa3) 55%,transparent)!important;outline-offset:2px}" +
    ".cc-src-none.cc-src-hot{outline-color:var(--muted,#8a8fa3)!important}" +
    ".cc-src-tip{position:fixed;z-index:2147483000;display:none;pointer-events:none;max-width:340px;padding:5px 9px;border-radius:7px;" +
      "font:600 11.5px/1.3 inherit;letter-spacing:.01em;color:#fff;background:color-mix(in srgb,var(--accent,#8b7bff) 88%,#000);" +
      "box-shadow:0 4px 18px rgba(0,0,0,.45);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".cc-src-tip.muted{background:#2a2d38;color:var(--muted,#aab)}" +
    ".fe-edge{position:absolute!important;left:0;right:0;top:0;height:4px;padding:0;margin:0;border:0;border-radius:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0;background:var(--fe);opacity:.9;cursor:pointer;z-index:3;transition:height .12s}" +
    ".fe-edge:hover,.fe-edge:focus-visible{height:8px;opacity:1}" +
    ".fe-edge:focus-visible{outline:2px solid var(--accent,#8b7bff);outline-offset:1px}" +
    "html.fe-lens .fe-card.fe-ok{box-shadow:inset 0 0 0 1px var(--green,#4fd18b)!important}" +
    "html.fe-lens .fe-card.fe-warn{box-shadow:inset 0 0 0 1.5px var(--amber,#f0b450),0 0 14px color-mix(in srgb,var(--amber,#f0b450) 22%,transparent)!important}" +
    "html.fe-lens .fe-card.fe-bad{box-shadow:inset 0 0 0 2px var(--red,#ff6b7a),0 0 18px color-mix(in srgb,var(--red,#ff6b7a) 30%,transparent)!important}" +
    "html.fe-lens .fe-card.fe-unk{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--muted,#8a8fa3) 70%,transparent)!important}" +
    ".cc-src-tip.fe-pin{display:block;pointer-events:auto;white-space:normal;max-width:360px;overflow:auto;max-height:calc(100vh - 16px);cursor:default;z-index:2147483001}" +
    ".fe-x{float:right;margin:8px 8px 0 0;border:1px solid var(--line,rgba(255,255,255,.2));background:transparent;color:inherit;border-radius:6px;padding:2px 8px;font:600 11px inherit;cursor:pointer}" +
    "@media (prefers-reduced-motion:reduce){.cc-src-on,.fe-edge{transition:none}}";
  document.head.appendChild(st);
  CC.sourceMode = {resolve: resolve, on: on, off: off, check: function (el) { var s = resolve(el); return buildCheck(el, s); }};
  /* read the routines list quietly once the hub is up, so the first Option+Shift already knows the writers */
  (function warm(n) { if (CC.api && CC.api.data && CC.ensureRoutines) { setTimeout(function () { CC.ensureRoutines(); }, 4000); return; } if (n < 60) setTimeout(function () { warm(n + 1); }, 1000); })(0);
})();
