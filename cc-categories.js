/* Command Center: All category pages (except Health). Owner: Atlas (claude).
   2026-11-25: JD's big build — flush out all 10 rail categories using Health as the template:
     Dashboard (Knowledge) → Information (enriched sheets) → Open in Google Sheets link.
   Each category registers via CC.catPages so the Wall tile routes there,
   and crumbs + TAB_MAP auto-wire in index.html.

   Categories handled here:
   1. Business       — leads, money, competitor pulse
   2. Social         — unfollowers, follower stats
   3. Finance        — transactions, keeper runs
   4. Clarkson       — schedule, events, overview
   5. Uber / Taxi    — trip data, money placeholder
   6. Hub Core/Admin — routines, task queue
   7. Records & Files— inventory, file registry
   8. Faith          — sermon tracking, placeholder
   9. Local/CENTCOM  — placeholder with fancy look
*/
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  CC.catPages = CC.catPages || {};

  /* ───────── shared utilities (same pattern as cc-health.js) ───────── */
  function h(tag, props) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === "class") e.className = v;
      else if (k === "style") e.setAttribute("style", v);
      else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v);
    });
    Array.prototype.slice.call(arguments, 2).forEach(function add(c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) return c.forEach(add);
      e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    });
    return e;
  }

  function sheetsUrl(api) {
    var rows = (api.data && api.data.config) || [];
    var r = rows.filter(function (x) { return x.key === "sheets_url"; })[0];
    return r && r.value ? String(r.value) : "";
  }
  function col(header, name) { var i = header.indexOf(name); return i < 0 ? null : i; }
  function ms(x) { var t = x ? Date.parse(x) : NaN; return isNaN(t) ? null : t; }
  function numAt(row, i) { if (i == null) return null; var v = row[i]; if (v == null || v === "") return null; var n = Number(String(v).replace(/,/g, "")); return isNaN(n) ? null : n; }
  function fmtCell(v) { return v == null || v === "" ? "" : String(v); }
  function fmtDate(v) { var d = ms(v); return d ? new Date(d).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) : fmtCell(v); }
  function fmtMoney(n) { return n == null ? "—" : "$" + Math.abs(n).toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2}); }
  function ago(t) {
    if (!t) return "";
    var diff = Date.now() - t;
    if (diff < 60000) return "just now";
    if (diff < 3600000) return Math.floor(diff / 60000) + "m ago";
    if (diff < 86400000) return Math.floor(diff / 3600000) + "h ago";
    return Math.floor(diff / 86400000) + "d ago";
  }
  /* Wall v3 helpers (Nov 28) */
  function whenTxt(t) { if (!t) return ""; var d = new Date(t); return d.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"}) + (d.getHours() || d.getMinutes() ? " · " + d.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"}) : ""); }
  function relDays(t) { if (!t) return ""; var d = Math.round((new Date(new Date(t).toDateString()) - new Date(new Date().toDateString())) / 86400000); return d === 0 ? "today" : d === 1 ? "tomorrow" : d === -1 ? "yesterday" : d > 0 ? "in " + d + " days" : -d + " days ago"; }
  function answers(name, rows, health) { if (CC.setCatAnswers) CC.setCatAnswers(name, {answers: rows, health: health || null}); }

  /* "Reading X…" that fills in a live row count once the first page has landed, so a multi-page
     pull doesn't just sit there looking stuck. */
  function readingText(label, cache) {
    var p = cache && cache.progress;
    return "Reading " + label + (p ? " (" + p.loaded.toLocaleString() + " / " + p.total.toLocaleString() + ")" : "") + "…";
  }

  /* ───────── dashboard head with "Information →" button ───────── */
  function catHead(title, pageId, api) {
    return h("div", {class: "hp-head", "aria-label": title},
      h("button", {type: "button", class: "hp-next", onclick: function () { api.go(pageId + "-data"); }}, "Information →"));
  }

  /* ───────── full-screen canvas: one .hp-canvas-body grid of .hp-mod boxes, no page scroll ─────────
     2026-11-25, JD's call: every category's Knowledge dashboard fills the whole screen as a fixed
     grid of modules instead of a stack of cards that happens to fit (or doesn't). A module with a
     real list scrolls internally if it runs long; the page itself never does. `cols`/`rows` are
     the grid-template-columns/rows string for this category's layout (how many modules, what
     shape) — kept per-category since each one's content calls for a different split. */
  function canvasBody(cols, rows, mods) {
    return h("div", {class: "hp-canvas-body", style: "grid-template-columns:" + cols + ";grid-template-rows:" + rows}, mods);
  }
  function mod(titleText, icon, right, body, scrollable) {
    return h("div", {class: "hp-mod"},
      h("div", {class: "hp-mod-title"}, h("span", null, icon ? [icon, " "] : null, titleText), right || null),
      h("div", {class: "hp-mod-body" + (scrollable === false ? "" : " hp-mod-scroll")}, body));
  }
  function modPlaceholder(lead, detail) {
    return h("div", {class: "hp-mod-ph"}, h("b", null, lead), detail ? h("span", null, detail) : null);
  }

  /* ───────── stat tile builder ───────── */
  function tile(label, value, sub, cls) {
    return h("div", {class: "kt" + (cls ? " " + cls : "")},
      h("div", {class: "kt-l"}, label),
      h("div", {class: "kt-v"}, value == null ? "—" : String(value)),
      sub ? h("div", {class: "kt-s"}, sub) : null);
  }
  function tileGrid(tiles) {
    return h("div", {class: "kt-grid"}, tiles);
  }

  /* ───────── generic sheet loader (any sheet, any tab) ─────────
     Delegates to CC.fetchSheetPaginated (cc-sheetfetch.js, loaded before this file): pages
     load in parallel instead of one-at-a-time, and a short-lived localStorage cache means a
     revisit or page reload within a few minutes shows the sheet instantly instead of
     re-reading it from scratch every time. */
  function loadSheet(sheetId, gid, api, cache, onDone, cap, label, more) {
    if (!CC.fetchSheetPaginated) { cache.err = "Sheet reader not loaded"; onDone(); return; }
    CC.fetchSheetPaginated({
      sheetId: sheetId, gid: gid, cap: cap || 2000, cache: cache, onDone: onDone,
      force: !!(more && more.force), quiet: !!(more && more.quiet),
      sheetsUrl: sheetsUrl(api), errLabel: "Could not load " + (label || "sheet"),
      onProgress: function (loaded, total) { cache.progress = {loaded: loaded, total: total}; onDone(); }
    });
  }

  CC.loadSheet = loadSheet;
  /* ───────── generic grid table (reusable paintSheetTable equivalent) ───────── */
  function paintGrid(gridWrap, state, opts) {
    if (state.obs) { state.obs.disconnect(); state.obs = null; }
    gridWrap.innerHTML = "";
    if (opts.err) { gridWrap.appendChild(h("div", {class: "ov-empty"}, opts.err)); return; }
    if (!opts.rows) { gridWrap.appendChild(h("div", {class: "cat-loading"}, h("div", {class: "cat-spinner"}), opts.loadingText || "Reading…")); return; }
    if (!opts.rows.length) { gridWrap.appendChild(h("div", {class: "ov-empty"}, "No rows yet.")); return; }
    var rows = opts.rows.slice();
    /* Nov 29 (JD: "always the most recent stuff first"): a table opens sorted newest first on its main
       date column (an event/trip/run date before an updated_at stamp). Clicking a header still re-sorts. */
    if (state.sortIdx == null && !state.userSorted) {
      var best = -1, bestScore = 0;
      opts.cols.forEach(function (c, i) {
        if (!c.sortVal) return;
        var L = String(c.label || "").toLowerCase(), sc = c.isDate ? 2 : /date|when|time|day|captured/.test(L) ? 1 : 0;
        if (sc && /updated|modified|synced|imported|loaded/.test(L)) sc -= 0.5;
        if (sc > bestScore) { bestScore = sc; best = i; }
      });
      if (best > -1) { state.sortIdx = best; state.sortDir = -1; }
    }
    if (state.sortIdx != null && opts.cols[state.sortIdx] && opts.cols[state.sortIdx].sortVal) {
      var sv = opts.cols[state.sortIdx].sortVal;
      rows.sort(function (a, b) {
        var av = sv(a), bv = sv(b);
        /* empty and rejected (impossible) dates always sink to the bottom, whichever way it is sorted */
        var an = av == null || av === "", bn = bv == null || bv === "";
        if (an || bn) return an === bn ? 0 : an ? 1 : -1;
        var cmp = (typeof av === "number" && typeof bv === "number") ? av - bv : String(av).localeCompare(String(bv));
        return cmp * state.sortDir;
      });
    }
    var table = h("table", {class: "hp-grid"});
    table.appendChild(h("thead", null, h("tr", null, opts.cols.map(function (c, i) {
      var sortable = !!c.sortVal;
      return h("th", {onclick: sortable ? function () { state.userSorted = true; state.sortDir = state.sortIdx === i ? -state.sortDir : (c.isDate ? -1 : 1); state.sortIdx = i; opts.repaint(); } : null},
        c.label, state.sortIdx === i ? h("i", {class: "hp-sort"}, state.sortDir > 0 ? "↑" : "↓") : null);
    }))));
    var tbody = h("tbody", null);
    table.appendChild(tbody);
    gridWrap.appendChild(table);
    function rowEl(r) {
      return h("tr", {style: opts.rowStyle ? opts.rowStyle(r) : "", class: r === state.selRow ? "sel" : "",
        onclick: opts.onRowClick ? function () { opts.onRowClick(r); } : null},
        opts.cols.map(function (c) { return h("td", null, c.render(r)); }));
    }
    var shown = 0, BATCH = 150, sentinel = h("tr", {class: "hp-grid-sentinel"}, h("td", {colspan: opts.cols.length}, ""));
    function renderMore() {
      var next = rows.slice(shown, shown + BATCH);
      next.forEach(function (r) { tbody.insertBefore(rowEl(r), sentinel); });
      shown += next.length;
      if (shown >= rows.length && sentinel.parentNode) { sentinel.parentNode.removeChild(sentinel); if (state.obs) state.obs.disconnect(); }
    }
    tbody.appendChild(sentinel);
    renderMore();
    if (shown < rows.length) {
      state.obs = new IntersectionObserver(function (entries) { if (entries[0].isIntersecting) renderMore(); }, {root: gridWrap, rootMargin: "600px"});
      state.obs.observe(sentinel);
    }
  }

  /* ───────── generic information page (tabbed sheets) ───────── */
  function infoPage(sheetId, tabs, viewName) {
    return function (api) {
      var page = h("div", {class: "hp-data-full"});
      var fhead = h("div", {class: "hp-data-fhead"});
      var tabBar = h("div", {class: "hp-sheet-tabs"});
      page.appendChild(fhead);
      page.appendChild(tabBar);
      var split = h("div", {class: "hp-data-split"});
      page.appendChild(split);
      var activeId = tabs[0].id;
      /* Dec 9: a button can ask for a tab by id (CC.infoStart[view] = id), used once. */
      CC.infoStart = CC.infoStart || {};
      if (viewName && CC.infoStart[viewName]) {
        var want = CC.infoStart[viewName]; CC.infoStart[viewName] = null;
        if (tabs.some(function (t) { return t.id === want; })) activeId = want;
      }
      function paintTabs() {
        tabBar.innerHTML = "";
        tabs.forEach(function (t) {
          tabBar.appendChild(h("button", {type: "button", class: "hp-sheet-tab" + (t.id === activeId ? " on" : ""), onclick: function () { showTab(t.id); }}, t.label));
        });
      }
      function showTab(id) {
        activeId = id;
        var tabDef = tabs.filter(function (t) { return t.id === id; })[0];
        fhead.innerHTML = "";
        fhead.appendChild(h("h2", null, tabDef.label));
        fhead.appendChild(h("a", {class: "ov-go", href: "https://docs.google.com/spreadsheets/d/" + (tabDef.sheetId || sheetId) + "/edit#gid=" + tabDef.gid, target: "_blank", rel: "noopener"}, "Open in Google Sheets ↗"));
        paintTabs();
        split.innerHTML = ""; split.className = "hp-data-split";
        var gridWrap = h("div", {class: "hp-grid-wrap"});
        /* Dec 9: tabs can paint widgets instead of a table (render), or widgets above the table (above).
           Both come from cc-personal.js as CC.persWidgets[name](wrap, cache, api). */
        var aboveWrap = null;
        if (tabDef.above) { aboveWrap = h("div", {class: "pw-above"}); split.appendChild(aboveWrap); }
        split.appendChild(gridWrap);
        var cache = tabDef._cache || (tabDef._cache = {rows: null, header: null, err: null, loading: false});
        var state = tabDef._state || (tabDef._state = {sortIdx: null, sortDir: -1, selRow: null, obs: null});
        function repaint() {
          var PW = CC.persWidgets || {};
          if (tabDef.render && PW[tabDef.render]) { gridWrap.innerHTML = ""; PW[tabDef.render](gridWrap, cache, api, tabDef); return; }
          if (aboveWrap && PW[tabDef.above]) { aboveWrap.innerHTML = ""; if (cache.rows) PW[tabDef.above](aboveWrap, cache, api, tabDef); }
          var colDefs = tabDef.cols ? tabDef.cols(cache.header || []) : autoColumns(cache.header || []);
          /* tabs flagged dedupe show one row per id (CENTCOM Feed has repeat appends) */
          var rowsIn = cache.rows && tabDef.dedupe && cache.header ? dedupeFeed(cache.rows, cache.header) : cache.rows;
          paintGrid(gridWrap, state, {rows: rowsIn, err: cache.err, cols: colDefs, repaint: repaint, loadingText: readingText(tabDef.label, cache)});
        }
        repaint();
        if (!cache.rows && !cache.err) loadSheet(tabDef.sheetId || sheetId, tabDef.gid, api, cache, repaint, tabDef.cap || 2000, tabDef.label);
      }
      showTab(tabs[0].id);
      return page;
    };
  }

  /* Date sanity for tables (Nov 29, JD saw 1844 and 1944 from bad parsing). A date before 1990 or more
     than two years ahead cannot belong to any of these sheets, so it is not trusted: it sorts to the
     bottom and shows the raw value with a "check date" flag instead of a confident formatted date. */
  function goodTime(v, minYear, aheadDays) {
    var t = ms(v); if (t == null) return null;
    var y = new Date(t).getFullYear();
    if (y < (minYear || 1990) || t > Date.now() + (aheadDays || 730) * 86400000) return null;
    return t;
  }
  CC.goodTime = goodTime;
  function badDate(v) { return h("span", {class: "hp-baddate", title: "This date looks wrong (bad parse in the sheet). It is kept out of sorting and stats."}, fmtCell(v), h("i", null, "check date")); }
  function dateCell(v, minYear, aheadDays) {
    if (v == null || v === "") return "";
    return goodTime(v, minYear, aheadDays) == null && ms(v) != null ? badDate(v) : fmtDate(v);
  }
  /* Auto-generate column defs from a header row */
  function autoColumns(header) {
    return header.map(function (name, i) {
      var isDate = /date|time|captured|run_time|^when$|_at$|^day$|^night_of$/i.test(name);
      var isNum = /amount|count|balance|total|followers|following/i.test(name);
      return {
        label: name.replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }),
        isDate: isDate,
        sortVal: isDate ? function (r) { return goodTime(r[i]); } : isNum ? function (r) { return numAt(r, i); } : function (r) { return r[i]; },
        render: isDate ? function (r) { return dateCell(r[i]); } : function (r) { return fmtCell(r[i]); }
      };
    });
  }

  /* ═══════════════════════════════════════════════════════════════════
     1. BUSINESS
     2026-11-26: the live Business page and its CRM data are owned by cc-active.js (glance page,
     reads CC.crm which reads the real Projects and Ledger sheet) and cc-crm.js directly — not here.
     This file used to define its own CC.views.Business (leads tiles from the ad-lead-log sheet, plus
     "Active Projects / Revenue" tiles from the old Items-mirrored Ledger) and a CC.views.BusinessData
     drill-down page (Leads / Uploaded Payments / Square Payments / a never-finished direct Ledger
     read). Both were dead weight once cc-active.js's v4 "glance only" redesign shipped on Nov 24:
     that page never links to an Information/BusinessData page, so this one had become unreachable in
     the live UI, and its "Ledger" tab was a hardcoded "Access Denied" placeholder that never actually
     tried the real sheet (it works fine now — see cc-crm.js). Removed rather than left stale. The ad
     lead log sheet itself (Ad-Lead-Log 2026-10, in Connected Sheets) is still real and still fed by
     the Form inquiry ingest / Square payment poll / Google Ads conversion upload routines — it's ad
     attribution data, not a second CRM — it's just no longer browsable from inside the hub. JD can
     still open it directly from Connected Sheets if he wants to look at it.
     CC.catPages.Business stays set: the Wall tile, icon, color and Build % all key off it. */
  CC.catPages.Business = "business";


  /* ═══════════════════════════════════════════════════════════════════
     2. SOCIAL
     ═══════════════════════════════════════════════════════════════════ */
  CC.catPages.Social = "social";

  var SOC_DATA = "1Azc5F5FcXWJjFyqhdz50B8j4szYrwJmv3u5t3bQZKbg";
  var SOC_TRACKER = "1FMaZUjc2wp4GAJQMgciyGWtBfVykMbWvFHf2Nn4pJnU";
  var SOC_UNFOLLOWERS_CACHE = {rows: null, header: null, err: null, loading: false};
  var SOC_EXPORTS_CACHE = {rows: null, header: null, err: null, loading: false};

  /* Social v2 (Nov 28, JD): Instagram on the left, Facebook on the right, newest first.
     Source of truth for unfollows = Social Data > Social (Luna's watch: 3 Instagram accounts + Facebook
     friends). Follower count comes from Business Pulse's live Instagram pull for @jdmeyersproductions,
     because the IG Exports tab only holds partial monthly export files (its follower column is not
     reliable: 97, 10, 9, 2, 25, 2). */
  function socModel() {
    var hd = SOC_UNFOLLOWERS_CACHE.header || [], iD = col(hd, "date_detected"), iP = col(hd, "platform"), iA = col(hd, "account"), iU = col(hd, "username"), iN = col(hd, "name"), iNo = col(hd, "note");
    var rows = (SOC_UNFOLLOWERS_CACHE.rows || []).map(function (r) {
      return {t: iD != null ? ms(r[iD]) : null, p: iP != null ? String(r[iP] || "") : "", acct: iA != null ? String(r[iA] || "") : "", u: iU != null ? String(r[iU] || "") : "", n: iN != null ? String(r[iN] || "") : "", note: iNo != null ? String(r[iNo] || "") : ""};
    }).filter(function (x) { return x.t; }).sort(function (a, b) { return b.t - a.t; });
    var igRaw = rows.filter(function (x) { return /insta/i.test(x.p); }), fb = rows.filter(function (x) { return /face/i.test(x.p); });
    /* one row per person per day: someone who left two of JD's accounts the same day shows once, with both accounts */
    var ig = [], seen = {};
    igRaw.forEach(function (x) {
      var key = x.u + "|" + new Date(x.t).toDateString();
      if (seen[key]) { if (x.acct && seen[key].accts.indexOf(x.acct) < 0) seen[key].accts.push(x.acct); return; }
      var y = {}; for (var k in x) y[k] = x[k]; y.accts = x.acct ? [x.acct] : []; y.note = /also left/i.test(x.note) ? "" : x.note; seen[key] = y; ig.push(y);
    });
    function within(list, days) { return list.filter(function (x) { return Date.now() - x.t < days * 86400000; }); }
    function weeks(list, n) { var out = [], d0 = Date.now(); for (var i = n - 1; i >= 0; i--) { var a = d0 - (i + 1) * 7 * 86400000, b = d0 - i * 7 * 86400000; out.push(list.filter(function (x) { return x.t > a && x.t <= b; }).length); } return out; }
    var accts = {}; igRaw.forEach(function (x) { if (x.acct && Date.now() - x.t < 30 * 86400000) accts[x.acct] = (accts[x.acct] || 0) + 1; }); igRaw.forEach(function (x) { if (x.acct && accts[x.acct] == null) accts[x.acct] = 0; });
    return {rows: rows, ig: ig, fb: fb, within: within, weeks: weeks, accts: accts, back: fb.filter(function (x) { return /return|back on/i.test(x.note); })};
  }
  function who(x) { return x.u ? "@" + x.u : x.n || "Someone"; }
  /* Social colour system (Nov 29, JD: colour-code accounts, dates, categories; more contrast on Facebook).
     Accounts get fixed colours (sorted by name, so each account keeps its colour); dates are coloured
     by how recent they are; each row carries a category tag from its note. */
  var SOC_ACCT_PAL = ["#f77fbe", "#f7a54f", "#b48cf2", "#4fbfb0", "#e0d34f", "#5b9bd5"];
  var SOC_ACCT_COL = {};
  function acctCol(a) {
    if (!a) return "#8a93a6";
    if (!SOC_ACCT_COL[a]) { var n = Object.keys(SOC_ACCT_COL).length; SOC_ACCT_COL[a] = SOC_ACCT_PAL[n % SOC_ACCT_PAL.length]; }
    return SOC_ACCT_COL[a];
  }
  function ageCol(t) { var d = (Date.now() - t) / 86400000; return d < 1.5 ? "#ff7a6b" : d < 7 ? "#f9c74f" : d < 30 ? "#5aa9e6" : "#7c8597"; }
  function socCat(x, kind) {
    var n = String(x.note || "");
    if (/return|back on|came back/i.test(n)) return {l: "Came back", c: "#34c38f"};
    if (/still gone/i.test(n)) return {l: "Still gone", c: "#ff7a6b"};
    if (/deactivat|deleted|removed account/i.test(n)) return {l: "Account gone", c: "#8a93a6"};
    if (/block/i.test(n)) return {l: "Blocked", c: "#d65a8f"};
    if ((x.accts || []).length > 1) return {l: "Left " + x.accts.length + " accounts", c: "#f7a54f"};
    return kind === "ig" ? {l: "Unfollowed", c: "#f77fbe"} : {l: "Unfriended", c: "#4f8ef7"};
  }

  CC.views.Social = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas so2 so3"});
    page.appendChild(catHead("Social", "social", api));
    var tilesWrap = h("div", {class: "hp-tilesbar"});
    page.appendChild(tilesWrap);
    var body = canvasBody("1fr 1fr", "1fr", []);
    page.appendChild(body);

    function lane(title, list, kind, m) {
      var n30 = m.within(list, 30).length, wk = m.weeks(list, 8), mx = Math.max.apply(null, wk.concat([1]));
      var spark = h("div", {class: "so2-spark", title: "Per week, last 8 weeks (oldest to newest)"}, wk.map(function (v) { return h("i", {style: "height:" + (v ? Math.max(10, v / mx * 100) : 4) + "%;" + (v ? "" : "opacity:.25")}); }));
      var right = h("div", {class: "so2-lh"}, h("b", null, String(n30)), h("span", null, kind === "ig" ? "unfollows · 30 days" : "unfriends · 30 days"), spark);
      var feed = list.length ? h("div", {class: "so2-feed"}, list.slice(0, 40).map(function (x) {
        var link = kind === "ig" && x.u ? "https://www.instagram.com/" + encodeURIComponent(x.u) + "/" : null;
        var nm = h("span", {class: "so2-who"}, h("b", null, who(x)), x.u && x.n ? h("small", null, CC.noEmoji ? CC.noEmoji(x.n) : x.n) : null);
        var cat = socCat(x, kind), ac = (x.accts || [x.acct]).filter(Boolean);
        return h("div", {class: "so2-item so2-c" + (/return|back on/i.test(x.note) ? " back" : ""), style: "--ac:" + (kind === "ig" ? acctCol(ac[0]) : "#4f8ef7")},
          h("span", {class: "so2-date", style: "--dc:" + ageCol(x.t)}, h("b", null, new Date(x.t).getDate()), h("i", null, new Date(x.t).toLocaleDateString("en-US", {month: "short"}))),
          link ? h("a", {href: link, target: "_blank", rel: "noopener", class: "so2-main"}, nm) : h("span", {class: "so2-main"}, nm),
          h("span", {class: "so2-meta"},
            h("span", {class: "so2-tags"}, h("span", {class: "so2-cat", style: "--tc:" + cat.c}, cat.l),
              kind === "ig" ? ac.map(function (a) { return h("span", {class: "so2-acct2", style: "--tc:" + acctCol(a)}, a); }) : null),
            h("small", {style: "color:" + ageCol(x.t)}, ago(x.t))));
      })) : modPlaceholder(SOC_UNFOLLOWERS_CACHE.err ? "Couldn't load the watch list" : readingText("unfollow watch", SOC_UNFOLLOWERS_CACHE), SOC_UNFOLLOWERS_CACHE.err || "");
      var top;
      if (kind === "ig") {
        var ks = Object.keys(m.accts).sort(function (a, b) { return m.accts[b] - m.accts[a]; }), mxa = Math.max.apply(null, ks.map(function (k) { return m.accts[k]; }).concat([1]));
        ks.slice().sort().forEach(acctCol);
        top = h("div", {class: "so2-top"}, ks.map(function (k) { return h("div", {class: "so2-chip", style: "--tc:" + acctCol(k)}, h("i", null, k), h("b", null, String(m.accts[k])), h("div", {class: "w4-mbar thin"}, h("u", {style: "width:" + (m.accts[k] / mxa * 100) + "%;background:" + acctCol(k)}))); }));
      } else {
        var gone = list.filter(function (x) { return /still gone/i.test(x.note); }).length;
        top = h("div", {class: "so2-top"}, [["Unfriended", list.length, "#4f8ef7"], ["Still gone", gone, "#ff7a6b"], ["Came back", m.back.length, "#34c38f"]].map(function (c) { return h("div", {class: "so2-chip", style: "--tc:" + c[2]}, h("i", null, c[0]), h("b", null, String(c[1]))); }));
      }
      return mod(title, null, right, h("div", {class: "so2-lane so2-" + kind}, top, h("div", {class: "so2-key"}, [["today", "#ff7a6b"], ["this week", "#f9c74f"], ["this month", "#5aa9e6"], ["older", "#7c8597"]].map(function (k) { return h("span", null, h("i", {style: "background:" + k[1]}), k[0]); })), h("small", {class: "so2-cap"}, kind === "ig" ? "Unfollows per account, last 30 days" : "All Facebook friend changes on file"), feed));
    }

    function paint() {
      var m = socModel(), me = CC.pulse ? CC.pulse.me(api) : null;
      var lastIg = m.ig[0], lastFb = m.fb[0];
      var tiles = [
        tile("Instagram followers", me && me.followers != null ? me.followers.toLocaleString() : "…", me && me.g30 != null ? (me.g30 >= 0 ? "+" : "") + me.g30 + " in 30 days · @" + me.handle : "live pull via Business Pulse", me && me.g30 != null ? (me.g30 >= 0 ? "good" : "watch") : ""),
        tile("Instagram unfollows (7d)", m.within(m.ig, 7).length, Object.keys(m.accts).length + " accounts watched", m.within(m.ig, 7).length > 3 ? "watch" : ""),
        tile("Facebook unfriends (30d)", m.within(m.fb, 30).length, m.back.length + " came back", ""),
        tile("Last unfollow", m.rows[0] ? ago(m.rows[0].t) : "—", m.rows[0] ? who(m.rows[0]) + " · " + m.rows[0].p : "", "")
      ];
      tilesWrap.innerHTML = ""; tilesWrap.appendChild(tileGrid(tiles));
      body.innerHTML = "";
      body.appendChild(lane("Instagram", m.ig, "ig", m));
      body.appendChild(lane("Facebook", m.fb, "fb", m));

      if (SOC_UNFOLLOWERS_CACHE.rows || SOC_UNFOLLOWERS_CACHE.err) {
        var wkAll = m.weeks(m.rows, 8), lastAll = m.rows[0];
        answers("Social", [
          {w: "ago", q: "Last unfollow", icon: "down", t: lastAll ? lastAll.t : null, a: lastAll ? who(lastAll) : "None on file", sub: lastAll ? lastAll.p + (lastAll.acct && lastAll.acct !== "friends" ? " · left " + lastAll.acct : "") : ""},
          {w: "stat", span: 1, icon: "users", q: "Instagram 30d", a: String(m.within(m.ig, 30).length), sub: lastIg ? "last " + ago(lastIg.t) : "unfollows", k: m.within(m.ig, 7).length > 3 ? "warn" : null},
          {w: "stat", span: 1, icon: "users", q: "Facebook 30d", a: String(m.within(m.fb, 30).length), sub: lastFb ? "last " + ago(lastFb.t) : "unfriends"},
          {w: "bars", q: "Unfollows per week", values: wkAll, labels: wkAll.map(function (v, i) { return i === 7 ? "now" : ""; }), a: wkAll.reduce(function (x, y) { return x + y; }, 0) + " in 8 weeks"},
          {w: "stat", icon: "trend", q: "Instagram followers", a: me && me.followers != null ? me.followers.toLocaleString() : "Reading…", sub: me && me.g30 != null ? (me.g30 >= 0 ? "+" : "") + me.g30 + " in the last 30 days" : "", k: me && me.g30 != null ? (me.g30 >= 0 ? "good" : "warn") : null}
        ], SOC_UNFOLLOWERS_CACHE.err ? CC.feedHealth(null, 6, SOC_UNFOLLOWERS_CACHE.err) : CC.feedHealth(m.rows[0] ? m.rows[0].t : null, 72));
      }
      if (CC.setCatSummary) {
        CC.setCatSummary("Social", (me && me.followers != null ? me.followers.toLocaleString() + " IG followers · " : "") + m.within(m.ig, 7).length + " IG unfollows this week", false, [
          {value: String(m.within(m.ig, 7).length), label: "IG unfollows (7d)"},
          {value: String(m.within(m.fb, 30).length), label: "FB unfriends (30d)"},
          {value: m.rows[0] ? ago(m.rows[0].t) : "—", label: "Last unfollow"}
        ]);
      }
    }
    paint();
    if (!SOC_UNFOLLOWERS_CACHE.rows && !SOC_UNFOLLOWERS_CACHE.loading && !SOC_UNFOLLOWERS_CACHE.err)
      loadSheet(SOC_DATA, "1388035126", api, SOC_UNFOLLOWERS_CACHE, paint, 2000, "Social");
    if (CC.pulse) CC.pulse.load(paint);
    return page;
  };

  CC.views.SocialData = infoPage(SOC_TRACKER, [
    {id: "exports", label: "IG Exports", gid: "1243149427", sheetId: SOC_TRACKER},
    {id: "changes", label: "IG Following Changes", gid: "251636271", sheetId: SOC_TRACKER},
    {id: "followers", label: "IG Followers", gid: "1134818356", sheetId: SOC_TRACKER},
    {id: "following", label: "IG Following", gid: "915372016", sheetId: SOC_TRACKER},
    {id: "social", label: "Social Alerts", gid: "1388035126", sheetId: SOC_DATA},
    {id: "fb-overview", label: "FB Overview", gid: "1625729906", sheetId: SOC_TRACKER},
    {id: "fb-connections", label: "FB Connections", gid: "375408947", sheetId: SOC_TRACKER}
  ], "SocialData");


  /* ═══════════════════════════════════════════════════════════════════
     3. FINANCE
     ═══════════════════════════════════════════════════════════════════ */
  CC.catPages.Finance = "finance";

  var FIN_DATA = "1-PXlHgh0rrJhhAJZZqaiE9cwDn6LUqxyT_j-5KzxMW0";
  var FIN_CACHE = {rows: null, header: null, err: null, loading: false};
  var FIN_KEEPER_CACHE = {rows: null, header: null, err: null, loading: false};

  /* 2026-11-25, JD's call: this used to read as two separate things bolted together — a row of
     money tiles, then a "Last Keeper Run" tile mixed anonymously into the same grid with nothing
     saying what it was. One Knowledge dashboard, clearly: money tiles up top, then two labeled
     modules below — Recent Transactions (the ledger) and Automation (the Keeper run that feeds
     it), each its own box so it's obvious they're two FACETS of one dashboard, not two dashboards. */
  /* Finance v2 (Nov 28): built on Luna's Plaid sync (Finance Data sheet, synced ~6:45 AM and PM ET).
     Accounts = current state of 10 accounts at 4 institutions. Balances = one row per account per day
     (the trend). Transactions: Plaid sign convention, positive = money out. Own-account transfers and
     card payments (TRANSFER_IN / TRANSFER_OUT / LOAN_PAYMENTS) are left out of spending and income.
     Recurring (Active only) + Liabilities due dates drive upcoming bills. Display only, no advice. */
  var FIN_TABS = {acc: "717880774", bal: "1698478831", tx: "1882002263", rec: "2042122858", liab: "2005722675", hold: "179835261", man: "2006436469"};
  var FIN = {}; Object.keys(FIN_TABS).forEach(function (k) { FIN[k] = {rows: null, header: null, err: null, loading: false}; });
  function finRows(k) {
    var c = FIN[k]; if (!c.rows) return [];
    var H = c.header; return c.rows.map(function (r) { var o = {}; H.forEach(function (name, i) { o[name] = r[i]; }); return o; });
  }
  function num(v) { var n = parseFloat(String(v == null ? "" : v).replace(/[$,]/g, "")); return isNaN(n) ? null : n; }
  function niceDesc(s) {
    s = String(s || "").replace(/\b[A-Z0-9]*\d[A-Z0-9*]{6,}\b/g, "").replace(/\b(EDI|PAYMNT|REF|TN|DIR DEP|PPD|ID|WEB)\b\*?/gi, "").replace(/[*#]+/g, " ").replace(/\s{2,}/g, " ").trim();
    s = s.split(" ").slice(0, 4).join(" ");
    return s ? s.toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); }) : "Recurring payment";
  }
  var FIN_SKIP = /TRANSFER|LOAN_PAYMENTS/i;
  function finModel() {
    var acc = finRows("acc"), now = Date.now(), d30 = now - 30 * 86400000;
    var cash = 0, inv = 0, owe = 0, limit = 0, updated = null;
    acc.forEach(function (a) {
      var cur = num(a["Current"]) || 0, t = ms(a["Updated At"]); if (t && (!updated || t > updated)) updated = t;
      if (a["Type"] === "depository") cash += cur; else if (a["Type"] === "investment") inv += cur; else if (a["Type"] === "credit") { owe += cur; limit += num(a["Limit"]) || 0; }
    });
    var tx = finRows("tx").map(function (r) { return {t: ms(r["Date"]), amt: num(r["Amount"]), cat: String(r["Category"] || ""), name: r["Name"], acct: r["Account"], src: r["Source"]}; }).filter(function (x) { return x.t && x.amt != null; });
    var spend30 = 0, income30 = 0, byCat = {}, weeks = [0, 0, 0, 0, 0, 0, 0, 0], spendTx = [];
    tx.forEach(function (x) {
      if (FIN_SKIP.test(x.cat)) return;
      if (x.amt > 0) spendTx.push({t: x.t, amt: x.amt, name: x.name, acct: x.acct, c: x.cat.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, function (m) { return m.toUpperCase(); }) || "Other"});
      var wk = Math.floor((now - x.t) / (7 * 86400000));
      if (x.amt > 0) { if (wk >= 0 && wk < 8) weeks[7 - wk] += x.amt; if (x.t >= d30) { spend30 += x.amt; var c = x.cat.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, function (m) { return m.toUpperCase(); }) || "Other"; byCat[c] = (byCat[c] || 0) + x.amt; } }
      else if (x.t >= d30) income30 += -x.amt;
    });
    var cats = Object.keys(byCat).map(function (k) { return {k: k, v: byCat[k]}; }).sort(function (a, b) { return b.v - a.v; });
    var PER = {WEEKLY: 7, BIWEEKLY: 14, SEMI_MONTHLY: 15, MONTHLY: 30.4, ANNUALLY: 365};
    var bills = [];
    finRows("rec").forEach(function (r) {
      if (!/yes/i.test(r["Active"] || "") || !/out/i.test(r["Direction"] || "")) return;
      if (/internet transfer|m1 finance|transfer to x?\d/i.test(r["Description"] || "")) return; // money moving between JD's own accounts
      var last = ms(r["Last Date"]), per = PER[String(r["Frequency"] || "").toUpperCase()]; if (!last || !per) return;
      var nx = last; while (nx < now - 86400000) nx += per * 86400000;
      bills.push({t: nx, name: niceDesc(r["Description"]), amt: Math.abs(num(r["Avg Amount"]) || num(r["Last Amount"]) || 0), kind: String(r["Frequency"]).toLowerCase().replace("_", "-")});
    });
    finRows("liab").forEach(function (r) {
      var due = ms(r["Next Due Date"]), bal = num(r["Balance"]) || 0; if (!due || due < now - 86400000 || !bal) return;
      bills.push({t: due, name: "Card " + String(r["Account"] || "").replace(/^.*··/, "··"), amt: num(r["Min Payment"]) || 0, kind: "card due", bal: bal});
    });
    bills.sort(function (a, b) { return a.t - b.t; });
    var hold = finRows("hold").map(function (r) { return {tk: r["Ticker"], v: num(r["Value"]) || 0, acct: r["Account"]}; }).sort(function (a, b) { return b.v - a.v; });
    /* manual, hand-updated holdings (Manual Holdings tab). Cash-type rows count toward Cash and net worth. */
    finRows("man").forEach(function (r) {
      if (!r["Ticker"]) return;
      var v = num(r["Value"]) || 0; hold.push({tk: r["Account"], v: v, acct: "manual", manual: true}); if (/cash/i.test(r["Type"] || "")) cash += v; else inv += v;
    });
    hold.sort(function (a, b) { return b.v - a.v; });
    var byDate = {}; finRows("bal").forEach(function (r) {
      var d = r["Date"], cur = num(r["Current"]) || 0, a = acc.filter(function (x) { return x["Mask"] == r["Mask"]; })[0], ty = a ? a["Type"] : "";
      byDate[d] = (byDate[d] || 0) + (ty === "credit" ? -cur : cur);
    });
    var trend = Object.keys(byDate).sort().map(function (d) { return {d: d, v: byDate[d]}; });
    return {spendTx: spendTx, acc: acc, cash: cash, inv: inv, owe: owe, limit: limit, net: cash + inv - owe, updated: updated, spend30: spend30, income30: income30, cats: cats, weeks: weeks, bills: bills, hold: hold, trend: trend, ready: !!FIN.acc.rows};
  }
  function m0(n) { return n == null ? "—" : (n < 0 ? "−" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US"); }

  CC.views.Finance = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas fin2"});
    page.appendChild(catHead("Finance", "finance", api));
    var tilesWrap = h("div", {class: "hp-tilesbar"});
    page.appendChild(tilesWrap);
    var body = h("div", {class: "fin2-grid"});
    page.appendChild(body);

    /* Dec 1 (JD: "an option to see dropdowns of line-by-line transactions by category"). Each category row
       opens to its transactions, newest first; the period switch re-cuts the list. Display only. */
    var FINST = {days: 30, open: {}};
    function finCatList(m) {
      var wrap = h("div", {class: "fin2-cats"}), now = Date.now();
      function paintCats() {
        wrap.innerHTML = "";
        var since = now - FINST.days * 86400000, by = {};
        m.spendTx.forEach(function (x) { if (x.t >= since) (by[x.c] = by[x.c] || {v: 0, tx: []}), by[x.c].v += x.amt, by[x.c].tx.push(x); });
        var cats = Object.keys(by).map(function (k) { return {k: k, v: by[k].v, tx: by[k].tx.sort(function (a, b) { return b.t - a.t; })}; }).sort(function (a, b) { return b.v - a.v; });
        var mx = cats.length ? cats[0].v : 1;
        wrap.appendChild(h("span", {class: "hx-seg fin2-per", role: "group"}, [[7, "7 d"], [30, "30 d"], [90, "90 d"]].map(function (o) { return h("button", {type: "button", class: FINST.days === o[0] ? "on" : "", "aria-pressed": FINST.days === o[0] ? "true" : "false", onclick: function () { FINST.days = o[0]; paintCats(); }}, o[1]); })));
        cats.slice(0, 12).forEach(function (c) {
          var open = !!FINST.open[c.k];
          var row = h("button", {type: "button", class: "fin2-ch" + (open ? " open" : ""), "aria-expanded": open ? "true" : "false", onclick: function () { FINST.open[c.k] = !open; paintCats(); }},
            h("span", {class: "fin2-chev"}, "›"), h("span", {class: "fin2-hl"}, c.k), h("div", {class: "fin2-ht"}, h("u", {style: "width:" + Math.max(2, c.v / mx * 100) + "%"})), h("b", null, m0(c.v)), h("small", null, c.tx.length + (c.tx.length === 1 ? " txn" : " txns")));
          wrap.appendChild(row);
          if (open) wrap.appendChild(h("div", {class: "fin2-tx", role: "list"}, c.tx.slice(0, 60).map(function (x) {
            return h("div", {class: "fin2-tr", role: "listitem"}, h("span", {class: "fin2-td"}, new Date(x.t).toLocaleDateString("en-US", {month: "short", day: "numeric"})), h("span", {class: "fin2-tn", title: x.name}, x.name || "Unnamed"), h("span", {class: "fin2-ta"}, String(x.acct || "").replace(/^.*··/, "··")), h("b", null, m0(x.amt)));
          }), c.tx.length > 60 ? h("div", {class: "fin2-more"}, "Showing the latest 60 of " + c.tx.length) : null));
        });
        if (!cats.length) wrap.appendChild(h("div", {class: "hc-empty"}, "No spending in this period"));
      }
      paintCats(); return wrap;
    }
    function hbar(label, v, mx, right, cls) {
      return h("div", {class: "fin2-hb" + (cls ? " " + cls : "")}, h("span", {class: "fin2-hl"}, label), h("div", {class: "fin2-ht"}, h("u", {style: "width:" + (mx ? Math.max(2, v / mx * 100) : 0) + "%"})), h("b", null, right));
    }
    function paint() {
      var m = finModel();
      tilesWrap.innerHTML = "";
      tilesWrap.appendChild(tileGrid([
        tile("Net worth", m.ready ? m0(m.net) : "…", "cash + invested − cards", m.ready ? (m.net >= 0 ? "good" : "watch") : ""),
        tile("Cash", m.ready ? m0(m.cash) : "…", "checking, savings and manual"),
        tile("Invested", m.ready ? m0(m.inv) : "…", "M1 brokerage + Roth IRA"),
        tile("Cards owe", m.ready ? m0(m.owe) : "…", m.limit ? Math.round(m.owe / m.limit * 100) + "% of " + m0(m.limit) + " limit" : "", m.limit && m.owe / m.limit > 0.3 ? "watch" : ""),
        tile("Spent, 30 days", FIN.tx.rows ? m0(m.spend30) : "…", "excludes transfers and card payments"),
        tile("Income, 30 days", FIN.tx.rows ? m0(m.income30) : "…", "")
      ]));
      body.innerHTML = "";
      /* accounts */
      var byInst = {}; m.acc.forEach(function (a) { (byInst[a["Institution"]] = byInst[a["Institution"]] || []).push(a); });
      var mxA = Math.max.apply(null, m.acc.map(function (a) { return num(a["Current"]) || 0; }).concat([1]));
      var accBody = m.acc.length ? h("div", {class: "fin2-acc"}, Object.keys(byInst).map(function (inst) {
        return h("div", {class: "fin2-inst"}, h("h4", null, inst), byInst[inst].map(function (a) {
          var cur = num(a["Current"]) || 0, cr = a["Type"] === "credit";
          var lim = num(a["Limit"]);
          return hbar(String(a["Account"]).toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); }) + " ··" + a["Mask"], cur, cr && lim ? lim : mxA, (cr && cur ? "−" : "") + m0(cur), cr ? "cr" : a["Type"] === "investment" ? "inv" : "");
        }));
      })) : modPlaceholder(FIN.acc.err ? "Couldn't load accounts" : readingText("accounts", FIN.acc), FIN.acc.err || "");
      body.appendChild(mod("Accounts", null, h("span", {class: "hc-r"}, m.updated ? "Plaid · updated " + ago(m.updated) : ""), accBody, false));
      /* spending */
      var mxC = m.cats.length ? m.cats[0].v : 1, mxW = Math.max.apply(null, m.weeks.concat([1]));
      var spBody = FIN.tx.rows ? h("div", {class: "fin2-sp"},
        h("div", {class: "fin2-weeks", title: "Spending per week, last 8 weeks"}, m.weeks.map(function (v, i) { return h("div", {class: "fin2-wk"}, h("u", {style: "height:" + (v ? Math.max(3, v / mxW * 100) : 0) + "%"}), h("i", null, i === 7 ? "this wk" : (7 - i) + "w")); })),
        finCatList(m))
        : modPlaceholder(readingText("transactions", FIN.tx));
      body.appendChild(mod("Spending", null, h("span", {class: "hc-r"}, "30 days by category · 8 weeks"), spBody, false));
      /* bills */
      var billBody = (FIN.rec.rows || FIN.liab.rows) ? (m.bills.length ? h("div", {class: "fin2-bills"}, m.bills.slice(0, 8).map(function (b) {
        var d = new Date(b.t), dd = Math.round((new Date(b.t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
        return h("div", {class: "fin2-bill"}, h("span", {class: "w4-calpage"}, h("i", null, d.toLocaleDateString("en-US", {month: "short"}).toUpperCase()), h("b", null, String(d.getDate()))),
          h("div", {class: "fin2-bm"}, h("b", null, b.name), h("small", null, b.kind + (b.bal ? " · balance " + m0(b.bal) : ""))),
          h("div", {class: "fin2-br"}, h("b", null, b.amt ? m0(b.amt) : "—"), h("small", {class: dd <= 3 ? "soon" : ""}, dd <= 0 ? "today" : dd === 1 ? "tomorrow" : "in " + dd + " days")));
      })) : modPlaceholder("No bills coming up")) : modPlaceholder(readingText("recurring bills", FIN.rec));
      body.appendChild(mod("Upcoming bills", null, null, billBody, false));
      /* holdings + trend */
      var totH = m.hold.reduce(function (a, x) { return a + x.v; }, 0), PAL = ["#5b9bd5", "#6bbf59", "#e0b23e", "#d583c9", "#4fbfb0", "#d98c5f", "#8d6fd1"];
      var holdBody = m.hold.length ? h("div", {class: "fin2-hold"},
        h("div", {class: "fin2-alloc"}, m.hold.map(function (x, i) { return h("i", {style: "flex:" + x.v + ";background:" + PAL[i % PAL.length], title: x.tk + " " + m0(x.v)}); })),
        h("div", {class: "fin2-hlist"}, m.hold.map(function (x, i) { return h("div", {class: "fin2-hrow"}, h("i", {style: "background:" + PAL[i % PAL.length]}), h("b", null, x.tk), h("small", null, String(x.acct || "").replace(/ ··\d+$/, "")), h("span", null, m0(x.v) + " · " + Math.round(x.v / totH * 100) + "%")); })),
        h("div", {class: "fin2-trend"}, m.trend.length > 1 ? sparkLine(m.trend.map(function (x) { return x.v; })) : h("small", null, "Net worth trend builds one point per day from the Balances tab (" + m.trend.length + " so far).")))
        : modPlaceholder(readingText("holdings", FIN.hold));
      body.appendChild(mod("Investments", null, h("span", {class: "hc-r"}, totH ? m0(totH) + " in " + m.hold.length + " holdings" : ""), holdBody, false));

      /* Wall card */
      if (m.ready) {
        var nb = m.bills[0];
        answers("Finance", [
          {w: "stat", icon: "bank", q: "Net worth", a: m0(m.net), sub: "cash " + m0(m.cash) + " · invested " + m0(m.inv) + " · cards " + m0(m.owe), k: m.net >= 0 ? "good" : "bad"},
          {w: "stat", span: 1, icon: "cash", q: "Spent 30d", a: FIN.tx.rows ? m0(m.spend30) : "…", sub: "no transfers"},
          {w: "stat", span: 1, icon: "trend", q: "Income 30d", a: FIN.tx.rows ? m0(m.income30) : "…", sub: "money in"},
          {w: "last", q: "Last time", items: [{l: "Spending", t: m.spendTx && m.spendTx.length ? Math.max.apply(null, m.spendTx.map(function (x) { return x.t; })) : null, target: 3}, {l: "Bank sync", t: m.updated, target: 1}]},
          {w: "cal", q: "Next bill", t: nb ? nb.t : null, a: nb ? nb.name + (nb.amt ? " · " + m0(nb.amt) : "") : "None coming up"},
          {w: "bars", q: "Spending per week", values: m.weeks.map(Math.round), labels: m.weeks.map(function (v, i) { return i === 7 ? "now" : ""; }), a: m0(m.weeks.reduce(function (a, b) { return a + b; }, 0)) + " in 8 weeks"}
        ], CC.feedHealth(m.updated, 12, FIN.acc.err));
      }
      if (CC.setCatSummary && m.ready) CC.setCatSummary("Finance", m0(m.net) + " net worth", false, [{value: m0(m.cash), label: "Cash"}, {value: m0(m.inv), label: "Invested"}, {value: m0(m.owe), label: "Cards owe"}]);
    }
    function sparkLine(vals) {
      var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), W = 300, H = 50, rng = mx - mn || 1;
      var pts = vals.map(function (v, i) { return (i / (vals.length - 1) * W).toFixed(1) + "," + (H - (v - mn) / rng * (H - 6) - 3).toFixed(1); }).join(" ");
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("class", "fin2-spark");
      var pl = document.createElementNS("http://www.w3.org/2000/svg", "polyline"); pl.setAttribute("points", pts); pl.setAttribute("fill", "none"); pl.setAttribute("stroke", "currentColor"); pl.setAttribute("stroke-width", "2");
      svg.appendChild(pl); return svg;
    }
    paint();
    Object.keys(FIN_TABS).forEach(function (k) {
      if (!FIN[k].rows && !FIN[k].loading && !FIN[k].err) loadSheet(FIN_DATA, FIN_TABS[k], api, FIN[k], paint, k === "tx" ? 5000 : k === "bal" ? 5000 : 200, "Finance " + k);
    });
    return page;
  };
  CC.views.FinanceData = infoPage(FIN_DATA, [
    {id: "accounts", label: "Accounts", gid: "717880774"},
    {id: "balances", label: "Balances", gid: "1698478831"},
    {id: "transactions", label: "Transactions", gid: "1882002263", cap: 5000},
    {id: "recurring", label: "Recurring", gid: "2042122858"},
    {id: "liabilities", label: "Liabilities", gid: "2005722675"},
    {id: "holdings", label: "Holdings", gid: "179835261"},
    {id: "manual", label: "Manual holdings", gid: "2006436469"}
  ], "FinanceData");


  /* ═══════════════════════════════════════════════════════════════════
     4. CLARKSON
     ═══════════════════════════════════════════════════════════════════ */
  CC.catPages.Clarkson = "clarkson";

  var CLK_DATA = "1PMQP_FGlHp1GBLDd70P01-seK8tWN7rtIRZbnSXXOAg";
  /* Tab gids. Two were labelled the wrong way round on the Information page until Nov 28:
     1639999683 is the sheet's "Clarkson Waiting" tab (items waiting on JD, with a due date) and
     1952968140 is "Clarkson Schedule" (next shift, shifts in the next 7 days). */
  var CLK_GID = {overview: "63113935", waiting: "1639999683", schedule: "1952968140", events: "824966976", raw: "1117855041", email: "1815511294", queue: "814927088", due: "459886470"};
  var CLK = {};
  Object.keys(CLK_GID).forEach(function (k) { CLK[k] = {rows: null, header: null, err: null, loading: false}; });

  /* 2026-11-28, JD's Nov 27 round: "add color coding and consolidate the widgets into fewer, more
     meaningful ones." Was: six raw Overview rows as tiles + an events list + a placeholder card.
     Now: four tiles that each answer one question (how much is open, what's late, what's on me,
     when do I work next), and three cards: the work queue (status mix + when things are due), what
     is waiting on JD, and one agenda that merges shifts and events by day. */
  function clkObjs(c) {
    if (!c.rows || !c.header) return null;
    var hd = c.header.map(function (x) { return String(x || "").trim().toLowerCase(); });
    return c.rows.map(function (r) { var o = {}; hd.forEach(function (k, i) { o[k] = r[i]; }); return o; });
  }
  function clkYmd(t) { var d = new Date(t); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function clkDayMs(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null; }
  function clkDays(a, b) { return Math.round((a - b) / 86400000); }
  var CLK_STATUS = [
    {re: /in progress/i, l: "In progress", c: "var(--accent)"},
    {re: /waiting/i, l: "Waiting on info", c: "var(--amber)"},
    {re: /not started/i, l: "Not started", c: "var(--red)"},
    {re: /monitor/i, l: "Monitoring", c: "var(--green)"},
    {re: /future/i, l: "Future", c: "var(--muted)"}];

  function clkModel(api) {
    var now = api.nowMs ? api.nowMs() : Date.now(), today = clkDayMs(clkYmd(now));
    var m = {today: today};
    var ov = clkObjs(CLK.overview) || [], ovv = function (name) { var r = ov.filter(function (x) { return String(x.item || "").toLowerCase() === name; })[0]; return r ? String(r.value || "") : null; };
    var q = clkObjs(CLK.queue);
    if (q) {
      m.status = CLK_STATUS.map(function (s) { var r = q.filter(function (x) { return s.re.test(x.status || ""); })[0]; return {l: s.l, c: s.c, v: r ? Number(r.open) || 0 : 0}; });
      var tot = q.filter(function (x) { return /total/i.test(x.status || ""); })[0];
      m.open = tot ? Number(tot.open) || 0 : m.status.reduce(function (a, s) { return a + s.v; }, 0);
    } else if (ovv("queue open") != null) m.open = Number(ovv("queue open")) || 0;
    m.urgent = ovv("queue urgent") != null ? Number(ovv("queue urgent")) || 0 : null;
    var due = clkObjs(CLK.due);
    if (due) {
      m.overdue = 0; m.nodl = 0; m.dueToday = 0; m.due7 = 0; m.later = 0; m.byDay = [];
      for (var i = 0; i < 14; i++) m.byDay.push(0);
      due.forEach(function (r) {
        var n = Number(r.count) || 0, k = String(r.due || "");
        if (/overdue/i.test(k)) { m.overdue += n; return; }
        if (/no deadline/i.test(k)) { m.nodl += n; return; }
        var t = clkDayMs(k); if (t == null) return;
        var d = clkDays(t, today);
        if (d < 0) m.overdue += n; else if (d < 14) { m.byDay[d] += n; if (d === 0) m.dueToday += n; if (d < 7) m.due7 += n; } else m.later += n;
      });
    }
    var w = clkObjs(CLK.waiting);
    if (w) m.waiting = w.filter(function (r) { return String(r.item || "").trim(); }).map(function (r) {
      var t = clkDayMs(r.due), d = t != null ? clkDays(t, today) : null;
      return {text: String(r.item), d: d, k: d == null ? "n" : d < 0 ? "bad" : d === 0 ? "warn" : "good"};
    });
    var sc = clkObjs(CLK.schedule) || [], scv = function (name) { var r = sc.filter(function (x) { return String(x.item || "").toLowerCase() === name; })[0]; return r ? String(r.value || "") : null; };
    m.nextShiftText = scv("next shift");
    var s7 = scv("shifts next 7 days") || "", hm = /(\d+)\s*hours?/i.exec(s7), sm = /(\d+)\s*shifts?/i.exec(s7);
    m.hours7 = hm ? +hm[1] : null; m.shifts7 = sm ? +sm[1] : null;
    var raw = clkObjs(CLK.raw), agenda = [];
    if (raw) raw.forEach(function (r) {
      if (!/shift/i.test(r.kind || "")) return;
      var st = Date.parse(r.start || ""), en = Date.parse(r.end_or_due || "");
      if (isNaN(st) || st < today) return;
      agenda.push({t: st, day: clkDayMs(clkYmd(st)), kind: "shift", note: String(r.notes || r.note || r.detail || "").trim(), title: (r.title || "Shift"), time: new Date(st).toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"}) + (isNaN(en) ? "" : "–" + new Date(en).toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})), hrs: isNaN(en) ? null : (en - st) / 3600000});
    });
    var ev = clkObjs(CLK.events);
    if (ev) ev.forEach(function (r) {
      var day = clkDayMs(r.date); if (day == null || day < today) return;
      agenda.push({t: day + 1, day: day, kind: "event", title: String(r.event || ""), time: String(r.time || "")});
    });
    agenda.sort(function (a, b) { return a.day - b.day || a.t - b.t; });
    m.agenda = agenda;
    var nextShift = agenda.filter(function (a) { return a.kind === "shift"; })[0];
    m.nextShiftIn = nextShift ? clkDays(nextShift.day, today) : null;
    m.nextShift = nextShift || null;
    m.eventsN = agenda.filter(function (a) { return a.kind === "event"; }).length;
    var em = clkObjs(CLK.email);
    if (em) { var g = function (re) { var r = em.filter(function (x) { return re.test(x.metric || ""); })[0]; return r ? Number(r.count) || 0 : 0; };
      m.email = {inn: g(/^emails received/i), direct: g(/^received direct/i), sent: g(/^emails sent/i), date: em[0] && em[0].stat_date}; }
    return m;
  }

  function clkTiles(m) {
    var V = CC.viz, T = [];
    var withDl = (m.overdue || 0) + (m.due7 || 0) + (m.later || 0) + (m.byDay ? m.byDay.slice(7).reduce(function (a, b) { return a + b; }, 0) : 0);
    T.push({l: "Open work", v: m.open == null ? "…" : m.open, s: m.urgent ? m.urgent + " urgent" : m.urgent === 0 ? "none urgent" : "", k: m.urgent ? "bad" : "n",
      viz: m.status ? V.stack(m.status.map(function (s) { return {v: s.v, c: s.c, l: s.l}; })) : null, ph: "bars"});
    T.push({l: "Overdue", v: m.overdue == null ? "…" : m.overdue, s: m.overdue == null ? "" : (m.dueToday || 0) + " due today", k: m.overdue ? "bad" : m.overdue === 0 ? "good" : "n",
      viz: m.overdue == null ? null : V.ring(withDl ? m.overdue / withDl * 100 : 0, m.overdue ? "bad" : "good", {label: withDl ? Math.round(m.overdue / withDl * 100) + "%" : "0", sub: "late", size: 54})});
    var wn = m.waiting ? m.waiting.length : null, wl = m.waiting ? m.waiting.filter(function (x) { return x.k === "bad"; }).length : 0;
    T.push({l: "Waiting on you", v: wn == null ? "…" : wn, s: wn == null ? "" : wl ? wl + " past due" : "none past due", k: wl ? "bad" : wn ? "warn" : "good",
      viz: wn == null ? null : V.ring(wn ? wl / wn * 100 : 0, wl ? "bad" : "warn", {label: wn, size: 54})});
    var ns = m.nextShift, nIn = m.nextShiftIn;
    T.push({l: "Next shift", v: ns ? (nIn === 0 ? "Today" : nIn === 1 ? "Tomorrow" : new Date(ns.t).toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"})) : (m.nextShiftText ? m.nextShiftText.split(",").slice(1, 2).join("").trim() || "—" : "…"),
      s: m.hours7 != null ? m.hours7 + " h over " + m.shifts7 + " shifts this week" : ns ? ns.time : "", k: m.hours7 != null && m.hours7 > 40 ? "warn" : "n",
      viz: m.hours7 != null ? V.ring(Math.min(100, m.hours7 / 40 * 100), m.hours7 > 40 ? "warn" : "n", {label: m.hours7, sub: "hrs", size: 54}) : null});
    return T;
  }

  function clkCard(title, right, body, cls) {
    return h("section", {class: "hc " + (cls || "")}, h("div", {class: "hc-h"}, h("h3", null, title), right ? h("div", {class: "hc-r"}, right) : null), h("div", {class: "hc-b"}, body));
  }
  function clkLoading(c, what) { return h("div", {class: "hc-empty"}, c.err ? "Couldn't read " + what + ": " + c.err : "Reading " + what + "…"); }

  function clkQueueCard(m) {
    var V = CC.viz;
    var top = m.status ? h("div", {class: "ck-blk"},
      h("div", {class: "ck-eb"}, "Open items by status"),
      V.stack(m.status, {tall: true}),
      h("div", {class: "ck-stat"}, m.status.map(function (s) { return h("div", null, h("i", {style: "background:" + s.c}), h("b", null, String(s.v)), h("span", null, s.l)); }))) : clkLoading(CLK.queue, "the queue");
    var dueB;
    if (m.byDay) {
      var labels = ["Late"], vals = [m.overdue], st = ["bad"], titles = [m.overdue + " overdue"];
      for (var i = 0; i < 14; i++) {
        var d = new Date(m.today + i * 86400000 + 3600000);
        labels.push(i === 0 ? "Tod" : i % 2 ? "" : d.toLocaleDateString("en-US", {weekday: "narrow"}) + d.getDate());
        vals.push(m.byDay[i]); st.push(i === 0 ? "warn" : i < 7 ? "n" : "off");
        titles.push(m.byDay[i] + " due " + d.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"}));
      }
      labels.push("Later"); vals.push(m.later); st.push("off"); titles.push(m.later + " due later");
      labels.push("None"); vals.push(m.nodl); st.push("off"); titles.push(m.nodl + " with no deadline");
      dueB = h("div", {class: "ck-blk ck-due"},
        h("div", {class: "ck-eb"}, "When things are due"),
        V.bars(vals, {states: st, labels: labels, titles: titles, aria: "Items due by day"}),
        h("div", {class: "hc-legend"},
          h("span", null, h("i", {class: "sw", style: "background:var(--red)"}), m.overdue + " overdue"),
          h("span", null, h("i", {class: "sw", style: "background:var(--amber)"}), m.dueToday + " today"),
          h("span", null, h("i", {class: "sw", style: "background:var(--accent)"}), m.due7 - m.dueToday + " in the next 6 days"),
          h("span", null, h("i", {class: "sw", style: "background:var(--muted)"}), "later or no deadline")));
    } else dueB = clkLoading(CLK.due, "due dates");
    var em = m.email ? h("div", {class: "ck-email"},
      h("span", {class: "ck-eb"}, "Email today"),
      h("span", null, h("b", null, String(m.email.inn)), " in"),
      h("span", null, h("b", null, String(m.email.direct)), " direct to you"),
      h("span", null, h("b", null, String(m.email.sent)), " sent")) : null;
    return clkCard("Work queue", m.open != null ? m.open + " open" : null, h("div", {class: "ck-q"}, top, dueB, em), "ck-c-q");
  }

  function clkWaitingCard(m) {
    var body;
    if (!m.waiting) body = clkLoading(CLK.waiting, "the waiting list");
    else if (!m.waiting.length) body = h("div", {class: "hc-empty"}, "Nothing is waiting on you.");
    else body = h("div", {class: "ck-list"}, m.waiting.slice().sort(function (a, b) { return (a.d == null ? 999 : a.d) - (b.d == null ? 999 : b.d); }).map(function (x) {
      return h("div", {class: "ck-li " + x.k},
        h("i", {class: "ck-dot"}),
        h("div", {class: "ck-li-t"}, x.text),
        h("span", {class: "ck-li-d"}, x.d == null ? "no date" : x.d < 0 ? -x.d + "d late" : x.d === 0 ? "today" : "in " + x.d + "d"));
    }));
    return clkCard("Waiting on you", m.waiting ? m.waiting.length + " items" : null, body, "ck-c-w");
  }

  function clkAgendaCard(m) {
    var body;
    if (!CLK.events.rows && !CLK.raw.rows) body = clkLoading(CLK.events, "the calendar");
    else if (!m.agenda.length) body = h("div", {class: "hc-empty"}, "Nothing on the calendar.");
    else {
      var groups = [], last = null;
      m.agenda.slice(0, 18).forEach(function (a) { if (!last || last.day !== a.day) { last = {day: a.day, items: []}; groups.push(last); } last.items.push(a); });
      body = h("div", {class: "ck-ag"}, groups.map(function (g) {
        var d = clkDays(g.day, m.today), dt = new Date(g.day + 3600000);
        return h("div", {class: "ck-ag-d" + (d === 0 ? " today" : d === 1 ? " tom" : "")},
          h("div", {class: "ck-ag-h"}, h("b", null, d === 0 ? "Today" : d === 1 ? "Tomorrow" : dt.toLocaleDateString("en-US", {weekday: "short"})), h("span", null, dt.toLocaleDateString("en-US", {month: "short", day: "numeric"}))),
          h("div", {class: "ck-ag-i"}, g.items.map(function (a) {
            return h("div", {class: "ck-ag-e " + a.kind}, h("i"), h("span", {class: "ck-ag-t"}, a.time || ""), h("span", {class: "ck-ag-n"}, a.kind === "shift" ? "Shift · " + a.title : a.title));
          })));
      }));
    }
    var legend = h("div", {class: "hc-legend"}, h("span", null, h("i", {class: "sw", style: "background:var(--accent)"}), "shift"), h("span", null, h("i", {class: "sw", style: "background:var(--green)"}), "event"));
    return clkCard("Coming up", legend, body, "ck-c-a");
  }

  CC.views.Clarkson = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas ck2"});
    page.appendChild(catHead("Clarkson", "clarkson", api));
    var tiles = h("div", {class: "kt-grid ck2-tiles"});
    var body = h("div", {class: "hp-canvas-body ck2-body"});
    page.appendChild(tiles); page.appendChild(body);
    function paint() {
      var m = clkModel(api), T = clkTiles(m);
      tiles.innerHTML = ""; T.forEach(function (t) { tiles.appendChild(CC.viz.tile(t)); });
      body.innerHTML = "";
      body.appendChild(clkQueueCard(m)); body.appendChild(clkWaitingCard(m)); body.appendChild(clkAgendaCard(m));
      /* Wall v3: next thing, next shift (days, or hours under a day), notes */
      (function () {
        var now = Date.now(), nx = (m.agenda || []).filter(function (a) { return a.kind === "shift" ? a.t > now : a.day >= m.today; })[0];
        var ns = m.nextShift, hrsTo = ns ? (ns.t - now) / 3600000 : null;
        var shiftA = !ns ? (m.nextShiftText || "None on file") : hrsTo < 24 ? (hrsTo < 1 ? "in " + Math.max(1, Math.round(hrsTo * 60)) + " min" : "in " + Math.round(hrsTo) + " hours") : "in " + Math.round(hrsTo / 24) + " days";
        var notes = [];
        if (ns && ns.note) notes.push(ns.note);
        if (m.overdue) notes.push(m.overdue + " overdue item" + (m.overdue === 1 ? "" : "s"));
        if (m.waiting && m.waiting.length) notes.push(m.waiting.length + " waiting on you");
        var ev = (m.agenda || []).filter(function (a) { return a.kind !== "shift" && a.day >= m.today; });
        var nextEv = ev[0], evT = nextEv ? nextEv.t || (nextEv.day + 12 * 3600000) : null;
        var up = (m.agenda || []).filter(function (a) { return a.kind === "shift" ? a.t > now : a.day >= m.today; }).slice(0, 4);
        var rowsC = [
          {w: "cal", q: "Next shift", t: ns ? ns.t : null, a: ns ? (ns.title || "Shift") + (ns.time ? " · " + ns.time : "") : (m.nextShiftText || "None on file"), sub: ns && ns.note ? "Note: " + ns.note : "", k: hrsTo != null && hrsTo < 24 ? "warn" : null},
          {w: "stat", span: 1, icon: "alert", q: "Overdue", a: String(m.overdue || 0), sub: "items", k: m.overdue ? "bad" : "good"},
          {w: "stat", span: 1, icon: "inbox", q: "Waiting on you", a: String((m.waiting || []).length), sub: "people", k: (m.waiting || []).length ? "warn" : "good"},
          {w: "cal", q: "Next event", t: evT, a: nextEv ? nextEv.title + (nextEv.time ? " · " + nextEv.time : "") : "Nothing on the calendar"},
          {w: "list", q: "Coming up", list: up.map(function (a) { var t = a.kind === "shift" ? a.t : a.day + 12 * 3600000; return {a: (a.kind === "shift" ? "Shift · " : "") + a.title, sub: new Date(t).toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"})}; })}
        ];
        answers("Clarkson", rowsC);
      })();
      if (CC.setCatSummary) {
        var line = m.open != null ? m.open + " open · " + (m.overdue || 0) + " overdue" + (m.waiting ? " · " + m.waiting.length + " waiting on you" : "") : "Loading Clarkson…";
        CC.setCatSummary("Clarkson", line, false, T.map(function (t) { return {value: String(t.v), label: t.l, k: t.k}; }).slice(0, 3).concat([{value: String(m.eventsN), label: "Upcoming events"}]).slice(0, 3),
          function () { var t2 = clkTiles(clkModel(api)); return CC.viz.heroTiles([t2[1], t2[2], t2[3]]); });
      }
    }
    paint();
    Object.keys(CLK_GID).forEach(function (k) {
      if (!CLK[k].rows && !CLK[k].err) loadSheet(CLK_DATA, CLK_GID[k], api, CLK[k], paint, 500, "Clarkson " + k);
    });
    return page;
  };

  CC.views.ClarksonData = infoPage(CLK_DATA, [
    {id: "overview", label: "Overview", gid: "63113935"},
    {id: "waiting", label: "Waiting", gid: "1639999683"},
    {id: "schedule", label: "Schedule", gid: "1952968140"},
    {id: "events", label: "Events", gid: "824966976"},
    {id: "raw", label: "Raw Data", gid: "1117855041"},
    {id: "email", label: "Email", gid: "1815511294"},
    {id: "queue", label: "Queue", gid: "814927088"},
    {id: "due", label: "Due", gid: "459886470"},
    {id: "ambassador", label: "Ambassador", gid: "1985650130"}
  ], "ClarksonData");


  /* ═══════════════════════════════════════════════════════════════════
     5. UBER / TAXI
     ═══════════════════════════════════════════════════════════════════ */
  CC.catPages["Uber / Taxi"] = "ubertaxi";

  var TAXI_DATA = "18IAvYJbZ2D8TKcmIEhLbtjOZNsVbPLbhn9cWCnU7Osg";
  var TAXI_CACHE = {rows: null, header: null, err: null, loading: false};
  var T1_GID = "186456877", T1_CACHE = {rows: null, header: null, err: null, loading: false};
  /* Uber lane (Nov 28): "Uber Driver Data" sheet, built from JD's Uber data export. Trips = one row per
     trip with net pay; Monthly = formulas over Trips plus online hours. */
  var UBER_DATA = "1fJISZSql81aR3jJkKO5KDktWjKdC0nA7gGrcJWlm7Gc", UB_TRIPS_GID = "2036276489", UB_MON_GID = "1861697620";
  var UB_T = {rows: null, header: null, err: null, loading: false}, UB_M = {rows: null, header: null, err: null, loading: false};
  /* Nov 29: JD's hand-logged rides (Manual Entry, one row per ride) and nights (Manual Entry Overview,
     one row per night: weather, other drivers seen). They carry rides after the last Uber export. */
  var UB_MAN_GID = "2111295669", UB_MANO_GID = "1860571689";
  var UB_MAN = {rows: null, header: null, err: null, loading: false}, UB_MANO = {rows: null, header: null, err: null, loading: false};
  function manTime(d, tm) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); if (!m) { var t0 = ms(d); return t0; }
    var hh = 0, mi = 0, x = /(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(String(tm || ""));
    if (x) { hh = +x[1] % 12; mi = +x[2]; if (x[3] && /pm/i.test(x[3])) hh += 12; if (!x[3] && +x[1] === 12) hh = 12; }
    return new Date(+m[1], +m[2] - 1, +m[3], hh, mi).getTime();
  }
  function manualModel() {
    if (!UB_MAN.rows) return null;
    var H = (UB_MAN.header || []).map(function (x) { return String(x || "").trim().toLowerCase(); });
    function c(n) { var i = H.indexOf(n); return i < 0 ? null : i; }
    var iD = c("date"), iTm = c("time"), iPk = c("pickup"), iDr = c("drop-off"), iMi = c("distance (mi)"), iDu = c("duration"), iF = c("fare"), iE = c("earnings"), iP = c("passengers"), iN = c("notes");
    var out = [];
    UB_MAN.rows.forEach(function (r) {
      var t = iD != null ? manTime(r[iD], iTm != null ? r[iTm] : "") : null; if (!t) return;
      var town = function (v) { var p = String(v || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean); return p.length >= 2 ? p[p.length - 2] : p[0] || ""; };
      out.push({t: t, amt: iE != null ? ubAmt(r[iE]) : 0, fare: iF != null ? ubAmt(r[iF]) : 0, mi: iMi != null ? ubAmt(r[iMi]) : 0, dur: iDu != null ? String(r[iDu] || "") : "",
        from: iPk != null ? town(r[iPk]) : "", to: iDr != null ? town(r[iDr]) : "", pax: iP != null ? Number(r[iP]) || 0 : 0, prod: iN != null ? (String(r[iN] || "").split("·")[0] || "").trim() : ""});
    });
    out.sort(function (a, b) { return a.t - b.t; });
    var nights = [];
    if (UB_MANO.rows) {
      var OH = (UB_MANO.header || []).map(function (x) { return String(x || "").trim().toLowerCase(); });
      UB_MANO.rows.forEach(function (r) { var o = {}; OH.forEach(function (k, i) { o[k] = r[i]; }); if (o.date) nights.push(o); });
    }
    return {rides: out, nights: nights};
  }
  function ubAmt(v) {
    if (v == null || v === "") return 0;
    if (typeof v === "number") return v;
    var s = String(v).trim(), neg = /^\(.*\)$/.test(s) || /^-\s*\$?\d/.test(s);
    var n = Number(s.replace(/[$,()\s-]/g, ""));
    return isNaN(n) ? 0 : (neg ? -n : n);
  }
  function ubTime(v) {
    if (v == null || v === "") return null;
    var t = ms(v);
    if (t == null && typeof v === "string") t = ms(v.replace(" ", "T"));
    return t;
  }

  /* ═══ Shared weekend-nights data (Nov 28/29). Two tabs of Uber Driver Data: Night Heat (night x hour:
     trips, online hours) and Weekend Nights (one row per Fri/Sat night, 10 PM to 2 AM, with weather and
     an approximate school-calendar period). Busyness = trips per online hour, so nights JD drove longer
     don't look busier just for that. Used by the Rides page (playbook) and the Weekend nights report. ═══ */
  var UB_HEAT_GID = "710002", UB_NIGHTS_GID = "710003";
  var UB_H = {rows: null, header: null, err: null, loading: false}, UB_N = {rows: null, header: null, err: null, loading: false};
  var WN_RAMP = ["#1c2333", "#3b2a5c", "#7a2f6b", "#c2414f", "#ef7a2f", "#f9c74f"], WN_MIN = 10;
  var RIDE_COL = {uber: "#4fa3e0", taxi: "#f0a33a"};
  var PER_COL = {"Spring semester": "#4fbfb0", "Fall semester": "#f0a33a", other: "#7c8597"};
  function wnColor(v, mx) {
    if (!v) return WN_RAMP[0];
    var x = Math.min(1, v / mx) * (WN_RAMP.length - 1), i = Math.floor(x), f = x - i;
    if (i >= WN_RAMP.length - 1) return WN_RAMP[WN_RAMP.length - 1];
    function hx(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
    var a = hx(WN_RAMP[i]), b = hx(WN_RAMP[i + 1]);
    return "rgb(" + a.map(function (q, k) { return Math.round(q + (b[k] - q) * f); }).join(",") + ")";
  }
  function wnInk(v, mx) { return v / mx > 0.62 ? "#15161c" : "#f3f4f8"; }
  function hrLabel(hr) { var x = hr % 12 || 12; return x + (hr >= 12 && hr < 24 ? " PM" : " AM"); }
  /* Same typical-calendar windows the sheet's "Period (approx.)" column was built with */
  function periodOf(d) {
    var y = d.getFullYear(), md = (d.getMonth() + 1) * 100 + d.getDate();
    var nov1 = new Date(y, 10, 1), tg = new Date(y, 10, 1 + ((4 - nov1.getDay() + 7) % 7) + 21);
    var dd = (d - tg) / 86400000;
    if (dd >= -1.5 && dd <= 3.5) return "Thanksgiving break";
    var aug31 = new Date(y, 7, 31), ms0 = new Date(y, 7, 31 - ((aug31.getDay() - 6 + 7) % 7));
    if (d >= ms0 && md <= 1215) return "Fall semester";
    if (md >= 1216 || md <= 114) return "Winter break";
    if (md >= 308 && md <= 322) return "Spring break window";
    if (md <= 510) return "Spring semester";
    return "Summer";
  }
  var TEMP_BANDS = [["Below 20 F", -999, 20], ["20 to 39 F", 20, 40], ["40 to 59 F", 40, 60], ["60 F and up", 60, 999]];
  function bandOf(t) { for (var i = 0; i < TEMP_BANDS.length; i++) if (t >= TEMP_BANDS[i][1] && t < TEMP_BANDS[i][2]) return i; return 0; }
  function wnModel() {
    if (!UB_H.rows || !UB_N.rows) return null;
    var hh = UB_H.header || [], iD = col(hh, "Night of"), iHr = col(hh, "Hour"), iT = col(hh, "Trips"), iOn = col(hh, "Online hours"), iL = col(hh, "Local trips (3 mi or less)");
    var cells = {}, slots = [];
    UB_H.rows.forEach(function (r) {
      var d = String(r[iD] || ""), hr = Number(r[iHr]), t = ubAmt(r[iT]), on = ubAmt(r[iOn]);
      if (!d || isNaN(hr)) return;
      var c = {d: d, hr: hr, t: t, on: on, loc: iL != null ? ubAmt(r[iL]) : 0, rate: on >= 3 ? t / on : 0};
      cells[d + "|" + hr] = c; if (on >= 3) slots.push(c);
    });
    slots.sort(function (a, b) { return b.rate - a.rate; });
    var nh = UB_N.header || [], c0 = col(nh, "Night of"), cN = col(nh, "Night"), cP = col(nh, "Period (approx.)"), cTe = col(nh, "Temp F, 10 PM to 2 AM"),
      cPr = col(nh, "Precip in"), cTr = col(nh, "Trips 10 PM to 2 AM"), cLo = col(nh, "Local trips (3 mi or less)"), cOn = col(nh, "Online hours 10 PM to 2 AM");
    var nights = UB_N.rows.map(function (r) {
      var ds = String(r[c0] || ""), t = ubTime(ds.length <= 10 ? ds + "T12:00:00" : ds);
      return {t: t, ds: ds.slice(0, 10), night: String(r[cN] || ""), period: String(r[cP] || ""), temp: ubAmt(r[cTe]), wet: ubAmt(r[cPr]) > 0.01,
        trips: ubAmt(r[cTr]), loc: ubAmt(r[cLo]), on: ubAmt(r[cOn])};
    }).filter(function (n) { return n.t && n.on > 0; });
    nights.forEach(function (n) { n.rate = n.trips / n.on; n.mo = new Date(n.t).getMonth(); });
    function grp(label, test) {
      var g = nights.filter(test), tr = 0, on = 0, lo = 0;
      g.forEach(function (n) { tr += n.trips; on += n.on; lo += n.loc; });
      return {label: label, n: g.length, trips: tr, rate: on ? tr / on : 0, loc: tr ? lo / tr : 0};
    }
    function md(n) { var d = new Date(n.t); return (d.getMonth() + 1) * 100 + d.getDate(); }
    function sem(n) { return n.period === "Spring semester" || n.period === "Fall semester" ? n.period : "other"; }
    var MONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var PROWS = ["Spring semester", "Fall semester", "other"];
    /* simple correlation of temperature with pace, every night counted once */
    var xs = nights.map(function (n) { return n.temp; }), ys = nights.map(function (n) { return n.rate; }), N = nights.length;
    var mx0 = xs.reduce(function (a, b) { return a + b; }, 0) / (N || 1), my0 = ys.reduce(function (a, b) { return a + b; }, 0) / (N || 1), sxy = 0, sxx = 0, syy = 0;
    for (var k = 0; k < N; k++) { sxy += (xs[k] - mx0) * (ys[k] - my0); sxx += (xs[k] - mx0) * (xs[k] - mx0); syy += (ys[k] - my0) * (ys[k] - my0); }
    return {cells: cells, slots: slots, nights: nights, all: grp("All", function () { return true; }),
      fri: grp("Friday", function (n) { return n.night === "Fri"; }), sat: grp("Saturday", function (n) { return n.night === "Sat"; }),
      season: [grp("Spring semester", function (n) { return n.period === "Spring semester"; }), grp("Fall semester", function (n) { return n.period === "Fall semester"; }),
        grp("Halloween", function (n) { var x = md(n); return x >= 1024 && x <= 1101; }), grp("Spring break", function (n) { return n.period === "Spring break window"; }),
        grp("Winter break", function (n) { return n.period === "Winter break"; }), grp("Summer", function (n) { return n.period === "Summer"; })],
      weather: TEMP_BANDS.map(function (b, i) { return grp(b[0], function (n) { return bandOf(n.temp) === i; }); })
        .concat([grp("Rain or snow", function (n) { return n.wet; }), grp("Dry", function (n) { return !n.wet; })]),
      months: MONS.map(function (mn, i) { return grp(mn, function (n) { return n.mo === i; }); }),
      years: ["2022", "2023", "2024", "2025", "2026"].map(function (y) { return grp(y, function (n) { return String(new Date(n.t).getFullYear()) === y; }); }),
      matrix: PROWS.map(function (p) { return {label: p === "other" ? "Breaks and summer" : p, key: p, cells: TEMP_BANDS.map(function (b, i) { return grp(p + " " + b[0], function (n) { return sem(n) === p && bandOf(n.temp) === i; }); })}; }),
      sem: sem, r: sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0, slope: sxx ? sxy / sxx : 0, mx0: mx0, my0: my0,
      periodRate: function (p) { var g = grp(p, function (n) { return n.period === p; }); return g; }};
  }
  function wnLoad(api, done) {
    if (!UB_H.rows && !UB_H.err) loadSheet(UBER_DATA, UB_HEAT_GID, api, UB_H, done, 200, "Night Heat");
    if (!UB_N.rows && !UB_N.err) loadSheet(UBER_DATA, UB_NIGHTS_GID, api, UB_N, done, 1000, "Weekend Nights");
  }
  /* Next Fri or Sat 10 PM to 2 AM window. Returns {t: start ms, live: true when inside it now}. */
  function nextWindow(now) {
    var d = new Date(now), dow = d.getDay(), hr = d.getHours();
    if ((dow === 5 || dow === 6) && hr >= 22) return {t: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 22).getTime(), live: true};
    if ((dow === 6 || dow === 0) && hr < 2) return {t: new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 22).getTime(), live: true};
    for (var i = 0; i < 8; i++) {
      var c = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, 22);
      if ((c.getDay() === 5 || c.getDay() === 6) && c.getTime() > now) return {t: c.getTime(), live: false};
    }
    return {t: now, live: false};
  }
  /* Live forecast for the next window, read in the viewer's browser from Open-Meteo (free, no key). */
  var WX = {data: null, err: null, loading: false};
  function wxLoad(done) {
    if (WX.data || WX.err || WX.loading) return;
    WX.loading = true;
    fetch("https://api.open-meteo.com/v1/forecast?latitude=44.67&longitude=-74.98&hourly=temperature_2m,precipitation&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=America%2FNew_York&forecast_days=8")
      .then(function (r) { return r.json(); })
      .then(function (j) { WX.loading = false; if (j && j.hourly && j.hourly.time) WX.data = j.hourly; else WX.err = "no forecast"; done(); })
      .catch(function () { WX.loading = false; WX.err = "forecast unavailable"; done(); });
  }
  function wxFor(startMs) {
    if (!WX.data) return null;
    var temps = [], precip = 0;
    WX.data.time.forEach(function (s, i) {
      var t = new Date(s).getTime();
      if (t >= startMs && t < startMs + 4 * 3600000) { temps.push(WX.data.temperature_2m[i]); precip += WX.data.precipitation[i] || 0; }
    });
    if (!temps.length) return null;
    return {temp: Math.round(temps.reduce(function (a, b) { return a + b; }, 0) / temps.length), wet: precip > 0.01, precip: precip};
  }
  function inTxt(t, now) {
    var hrs = (t - now) / 3600000;
    if (hrs <= 0) return "now";
    if (hrs < 1) return "in " + Math.max(1, Math.round(hrs * 60)) + " min";
    if (hrs < 20) return "in " + Math.round(hrs) + " h";
    var days = Math.round(hrs / 24);
    return days <= 1 ? "tomorrow" : "in " + days + " days";
  }

  /* ═══ Rides (Nov 29, JD: "don't segregate the two, just do rides in general"). One landing page for
     Uber and Taxi together: this year's totals, a heat map of every ride with a time, rides by year,
     recent rides, and a short playbook for the next weekend window drawn from the weekend-nights
     analysis plus a live forecast. Taxi One always runs under Taxi Zero (one taxi lane). Years before
     2026 for taxi come from the "Taxi One (Square)" By year table (no per-trip rows exist for them),
     so the heat map counts Uber trips from the export plus 2026 taxi trips. ═══ */
  CC.views.UberTaxi = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas rd"});
    page.appendChild(h("div", {class: "hp-head", "aria-label": "Rides"},
      h("button", {type: "button", class: "hp-next", onclick: function () { api.go("ubertaxi-history"); }}, "Weekend report →"),
      h("button", {type: "button", class: "hp-next", onclick: function () { api.go("ubertaxi-data"); }}, "Information →")));
    var tilesWrap = h("div", {class: "hp-tilesbar"});
    page.appendChild(tilesWrap);
    var body = canvasBody("1.5fr 1fr 0.95fr", "1.08fr 1fr", []);
    body.classList.add("rd-body3");
    page.appendChild(body);
    var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    function money0(n) { return "$" + Math.round(n || 0).toLocaleString("en-US"); }

    function taxiModel() {
      if (!TAXI_CACHE.rows) return null;
      var hdr = TAXI_CACHE.header, iAmt = col(hdr, "amount"), iDate = col(hdr, "event_time"), iKind = col(hdr, "kind"),
        iSrc = col(hdr, "source"), iDet = col(hdr, "detail");
      var taxi = [];
      TAXI_CACHE.rows.forEach(function (r) {
        var kind = iKind != null ? String(r[iKind] || "") : "", src = iSrc != null ? String(r[iSrc] || "") : "";
        var t = iDate != null ? ms(r[iDate]) : null;
        if (/^(trip_payment|trip|ride)$/i.test(kind) && !/uber/i.test(src) && t)
          taxi.push({t: t, amt: numAt(r, iAmt) || 0, det: iDet != null ? String(r[iDet] || "") : ""});
      });
      taxi.sort(function (a, b) { return a.t - b.t; });
      var years = {};
      if (T1_CACHE.rows) {
        var all = [T1_CACHE.header || []].concat(T1_CACHE.rows), on = false;
        all.forEach(function (r) {
          var a = String(r[0] == null ? "" : r[0]).trim();
          if (a === "Year") { on = true; return; }
          if (!on) return;
          if (/^\d{4}$/.test(a)) years[a] = {y: a, n: Number(r[1]) || 0, amt: Number(String(r[2]).replace(/[$,]/g, "")) || 0, from: "square"};
          else if (a && !/^all time/i.test(a)) on = false;
        });
      }
      taxi.forEach(function (x) {
        var y = String(new Date(x.t).getFullYear());
        if (years[y] && years[y].from === "square") return;
        var o = years[y] || (years[y] = {y: y, n: 0, amt: 0, from: "raw"});
        o.n++; o.amt += x.amt;
      });
      return {taxi: taxi, years: years, last: taxi[taxi.length - 1] || null};
    }
    function uberModel() {
      if (!UB_T.rows) return null;
      var hd = UB_T.header || [], iT = col(hd, "Request time"), iC = col(hd, "Completed"), iN = col(hd, "Net earnings"),
        iP = col(hd, "Product"), iTip = col(hd, "Tips"), iMi = col(hd, "Miles");
      var years = {}, done = [];
      UB_T.rows.forEach(function (r) {
        var t = iT != null ? ubTime(r[iT]) : null; if (!t) return;
        var y = String(new Date(t).getFullYear()), net = iN != null ? ubAmt(r[iN]) : 0;
        var c = iC != null && (r[iC] === true || String(r[iC]) === "1" || /^true$/i.test(String(r[iC])));
        var o = years[y] || (years[y] = {y: y, n: 0, amt: 0, tips: 0});
        o.amt += net; o.tips += iTip != null ? ubAmt(r[iTip]) : 0;
        if (c) { o.n++; done.push({t: t, amt: net, prod: iP != null ? String(r[iP] || "") : "", mi: iMi != null ? ubAmt(r[iMi]) : 0}); }
      });
      /* hand-logged rides after the export (skip any within 15 min of an export trip) */
      var mm = manualModel(), manN = 0;
      if (mm) mm.rides.forEach(function (x) {
        if (done.some(function (d) { return Math.abs(d.t - x.t) < 15 * 60000; })) return;
        var y = String(new Date(x.t).getFullYear()), o = years[y] || (years[y] = {y: y, n: 0, amt: 0, tips: 0});
        o.n++; o.amt += x.amt; manN++;
        done.push({t: x.t, amt: x.amt, prod: x.prod || "Manual", mi: x.mi, manual: true});
      });
      done.sort(function (a, b) { return a.t - b.t; });
      var hrs = {yr: 0, all: 0, netAll: 0}, yr = new Date().getFullYear();
      if (UB_M.rows) {
        var mh = UB_M.header || [], iM = col(mh, "Month"), iH = col(mh, "Online hours"), iMN = col(mh, "Net earnings");
        UB_M.rows.forEach(function (r) {
          var mo = iM != null ? String(r[iM] || "") : "", h1 = iH != null ? ubAmt(r[iH]) : 0;
          hrs.all += h1; hrs.netAll += iMN != null ? ubAmt(r[iMN]) : 0;
          if (mo.indexOf(String(yr)) === 0) hrs.yr += h1;
        });
      }
      return {years: years, done: done, last: done[done.length - 1] || null, hrs: hrs, manN: manN};
    }

    function heatModel(tx, ub) {
      var grid = DOW.map(function () { return new Array(24).fill(0); }), n = 0;
      function add(t) {
        var d = new Date(t), hr = d.getHours();
        if (hr < 6) d = new Date(t - 86400000); // after midnight counts toward the evening it started
        grid[(d.getDay() + 6) % 7][(hr - 6 + 24) % 24]++; n++;
      }
      if (ub) ub.done.forEach(function (x) { add(x.t); });
      if (tx) tx.taxi.forEach(function (x) { add(x.t); });
      var mx = 1; grid.forEach(function (r) { r.forEach(function (v) { if (v > mx) mx = v; }); });
      return {grid: grid, n: n, mx: mx};
    }

    function heatMap(hm) {
      var HRS = []; for (var i = 0; i < 24; i++) HRS.push((i + 6) % 24);
      var g = h("div", {class: "rd-heat", style: "grid-template-columns:34px repeat(24,minmax(0,1fr))"});
      g.appendChild(h("span"));
      HRS.forEach(function (hr, i) {
        var lab = hr % 3 === 0 ? (hr === 0 ? "12a" : hr === 12 ? "12p" : (hr % 12) + (hr < 12 ? "a" : "p")) : "";
        g.appendChild(h("span", {class: "rd-hh" + (hr >= 22 || hr < 2 ? " win" : "")}, lab));
      });
      DOW.forEach(function (d, di) {
        g.appendChild(h("span", {class: "rd-rl" + (di === 4 || di === 5 ? " wk" : "")}, d));
        HRS.forEach(function (hr, i) {
          var v = hm.grid[di][i], inWin = (di === 4 || di === 5) && (hr >= 22 || hr < 2);
          g.appendChild(h("div", {class: "rd-c" + (inWin ? " win" : ""), style: v ? "background:" + wnColor(v, hm.mx) + ";color:" + wnInk(v, hm.mx) : "",
            title: d + " " + hrLabel(hr) + (hr < 6 ? " (late " + d + " night)" : "") + ": " + v + " ride" + (v === 1 ? "" : "s")}, v ? String(v) : ""));
        });
      });
      return g;
    }

    function yearStack(rows) {
      var mx = Math.max.apply(null, rows.map(function (y) { return y.u + y.t; }).concat([1]));
      return h("div", {class: "rd-years"}, rows.map(function (y) {
        var tot = y.u + y.t;
        return h("div", {class: "rd-ycol", title: y.y + ": " + tot + " rides (" + y.u + " Uber, " + y.t + " taxi), " + money0(y.amt) + " earned"},
          h("b", null, String(tot)),
          h("div", {class: "rd-ystack", style: "height:" + Math.max(3, tot / mx * 100).toFixed(1) + "%"},
            y.t ? h("i", {style: "flex:" + y.t + ";background:" + RIDE_COL.taxi}) : null,
            y.u ? h("i", {style: "flex:" + y.u + ";background:" + RIDE_COL.uber}) : null),
          h("span", null, y.y), h("small", null, money0(y.amt)));
      }));
    }
    function monthStack(months, yr) {
      var curM = new Date().getMonth(), mx = Math.max.apply(null, months.map(function (x) { return x.u + x.t; }).concat([1]));
      return h("div", {class: "rd-months"}, months.map(function (x, i) {
        var tot = x.u + x.t, fut = i > curM;
        return h("div", {class: "rd-m" + (fut ? " fut" : ""), title: MON[i] + " " + yr + ": " + (fut ? "ahead" : tot + " rides (" + x.u + " Uber, " + x.t + " taxi)")},
          h("div", {class: "rd-mbar"}, tot ? h("div", {class: "rd-mstack", style: "height:" + Math.max(8, tot / mx * 100).toFixed(1) + "%"},
            x.t ? h("i", {style: "flex:" + x.t + ";background:" + RIDE_COL.taxi}) : null,
            x.u ? h("i", {style: "flex:" + x.u + ";background:" + RIDE_COL.uber}) : null) : null),
          h("b", null, tot ? String(tot) : ""), h("span", null, MON[i].charAt(0)));
      }));
    }
    function key() {
      return h("span", {class: "rd-key"}, h("i", {style: "background:" + RIDE_COL.uber}), "Uber", h("i", {style: "background:" + RIDE_COL.taxi}), "Taxi");
    }

    function paint() {
      var tx = taxiModel(), ub = uberModel(), w = wnModel(), now = Date.now(), yr = new Date().getFullYear(), Y = String(yr);
      tilesWrap.innerHTML = ""; body.innerHTML = "";
      if (!tx && !ub) {
        var err = TAXI_CACHE.err || UB_T.err;
        tilesWrap.appendChild(tileGrid([tile("Rides", err ? "!" : "…", err ? "couldn't load" : "loading", err ? "watch" : null)]));
        body.appendChild(mod("Rides", null, null, err ? modPlaceholder("Couldn't load rides", err) : modPlaceholder(readingText("rides", TAXI_CACHE.rows ? UB_T : TAXI_CACHE)), false));
        return;
      }
      var uy = ub ? (ub.years[Y] || {n: 0, amt: 0, tips: 0}) : {n: 0, amt: 0, tips: 0}, ty = tx ? (tx.years[Y] || {n: 0, amt: 0}) : {n: 0, amt: 0};
      var allYears = {};
      [ub ? ub.years : {}, tx ? tx.years : {}].forEach(function (src, k) {
        Object.keys(src).forEach(function (y) {
          var o = allYears[y] || (allYears[y] = {y: y, u: 0, t: 0, amt: 0});
          if (k === 0) o.u += src[y].n; else o.t += src[y].n;
          o.amt += src[y].amt;
        });
      });
      var yrows = Object.keys(allYears).sort().map(function (k) { return allYears[k]; }).filter(function (y) { return y.u + y.t > 0; });
      var lifetime = yrows.reduce(function (a, y) { return a + y.u + y.t; }, 0);
      var lastU = ub && ub.last, lastT = tx && tx.last, last = !lastU ? lastT : !lastT ? lastU : (lastU.t > lastT.t ? lastU : lastT);
      var lastSrc = last ? (last === lastU ? (last.manual ? "Uber (logged)" : "Uber") : "Taxi") : "";
      var days = last ? Math.floor((now - last.t) / 86400000) : null;

      tilesWrap.appendChild(tileGrid([
        tile("Last ride", last ? fmtMoney(last.amt) : "—", last ? lastSrc + " · " + whenTxt(last.t) : "none on file", "rd-k rd-k-last" + (days != null && days > 30 ? " watch" : "")),
        tile("Rides " + yr, uy.n + ty.n, uy.n + " Uber · " + ty.n + " taxi", "rd-k rd-k-rides"),
        tile("Earned " + yr, money0(uy.amt + ty.amt), money0(uy.amt) + " Uber net · " + money0(ty.amt) + " taxi", "rd-k rd-k-earn"),
        tile("All-time rides", lifetime.toLocaleString(), yrows.length ? "since " + yrows[0].y + " · both lanes" : "", "rd-k rd-k-all")]));

      /* 1. Heat map of every ride with a time */
      var hm = heatModel(tx, ub);
      body.appendChild(mod("When rides happen", null, h("span", {class: "hc-r"}, hm.n.toLocaleString() + " rides with a time, all years"),
        h("div", {class: "rd-heatwrap"}, heatMap(hm),
          h("div", {class: "wn-legend"}, h("span", null, "fewer"),
            h("div", {class: "wn-ramp", style: "background:linear-gradient(90deg," + WN_RAMP.join(",") + ")"}), h("span", null, "more"),
            h("span", {class: "wn-key"}, h("i", {class: "wn-win"}), "Fri and Sat, 10 PM to 2 AM")),
          h("div", {class: "hc-foot"}, "Uber trips from the export plus " + (tx ? tx.taxi.length : 0) + " taxi trips logged with a time. Hours after midnight count toward the evening they started.")), false));

      /* 2. Playbook for the next weekend window */
      var nw = nextWindow(now), nd = new Date(nw.t), fc = wxFor(nw.t), per = periodOf(nd);
      var pb = h("div", {class: "rd-pb"});
      pb.appendChild(h("div", {class: "rd-next"},
        h("div", {class: "w4-calpage"}, h("i", null, MON[nd.getMonth()].toUpperCase()), h("b", null, String(nd.getDate()))),
        h("div", {class: "rd-next-t"},
          h("span", {class: "rd-l"}, nw.live ? "In the window now" : "Next weekend window"),
          h("b", null, nw.live ? "Until 2 AM" : inTxt(nw.t, now)),
          h("small", null, nd.toLocaleDateString("en-US", {weekday: "long"}) + ", 10 PM to 2 AM")),
        h("div", {class: "rd-wx"}, fc ? [h("b", null, fc.temp + "°F"), h("small", null, fc.wet ? "rain or snow" : "dry")] :
          [h("b", null, "—"), h("small", null, WX.err ? "no forecast" : "forecast…")])));
      function tip(k, tone, txt) { return h("div", {class: "wn-ro " + tone}, h("i"), h("span", {class: "wn-rok"}, k), h("span", null, txt)); }
      if (w) {
        var top = w.slots.filter(function (s) { return s.d !== "Thu"; }), avg = w.all.rate;
        var pg = per === "Spring break window" ? w.season[3] : w.periodRate(per);
        var tips = [tip("Hours", "good", "Be out 11 PM to 2 AM. " + (top[0] ? top[0].d + " " + hrLabel(top[0].hr) : "1 AM") + " is the peak (" + (top[0] ? top[0].rate.toFixed(2) : "") + " rides per online hour), the run-up to bar close.")];
        if (pg && pg.n >= 3) tips.push(tip("Calendar", pg.rate >= avg ? "good" : "watch", per + ": " + pg.rate.toFixed(2) + " per hour on past nights, " + (pg.rate >= avg ? "above" : "below") + " the " + avg.toFixed(2) + " average."));
        else tips.push(tip("Calendar", "low", per + ": too few past nights to call (" + (pg ? pg.n : 0) + ")."));
        if (fc) {
          var bg = w.weather[bandOf(fc.temp)];
          tips.push(tip("Weather", bg.rate >= avg ? "good" : "watch", fc.temp + " F forecast. " + bg.label + " nights run " + bg.rate.toFixed(2) + " per hour" + (bg.rate >= avg ? ", busier than average." : ", slower than average.")));
        } else tips.push(tip("Weather", "low", "Cold nights (20 to 39 F) have run fastest: " + w.weather[1].rate.toFixed(2) + " per hour vs " + w.weather[3].rate.toFixed(2) + " at 60 F and up."));
        tips.push(tip("Local", "low", Math.round(w.all.loc * 100) + "% of window rides are 3 mi or less, the in-town Potsdam runs."));
        pb.appendChild(h("div", {class: "wn-ros rd-tips"}, tips));
      } else pb.appendChild(modPlaceholder(UB_H.err || UB_N.err ? "Couldn't load the weekend data" : readingText("weekend data", UB_H.rows ? UB_N : UB_H)));
      pb.appendChild(h("button", {type: "button", class: "rd-link", onclick: function () { api.go("ubertaxi-history"); }}, "Full weekend report →"));
      body.appendChild(mod("Weekend playbook", null, null, pb, false));

      /* 3. Rides by year, this year by month */
      var months = MON.map(function () { return {u: 0, t: 0}; });
      if (ub) ub.done.forEach(function (x) { var d = new Date(x.t); if (d.getFullYear() === yr) months[d.getMonth()].u++; });
      if (tx) tx.taxi.forEach(function (x) { var d = new Date(x.t); if (d.getFullYear() === yr) months[d.getMonth()].t++; });
      body.appendChild(mod("Rides by year", null, key(), h("div", {class: "rd-yr"},
        yearStack(yrows),
        h("div", {class: "tx-sub"}, h("span", null, yr + " by month"), h("span", null, months.filter(function (x) { return x.u + x.t; }).length + " months with a ride")),
        monthStack(months, yr),
        h("div", {class: "hc-foot"}, "Earned = Uber net after its fee plus taxi fares collected. Taxi years before " + yr + " are Square yearly totals.")), false));

      /* 4. Recent rides, both lanes, with Uber pace */
      var recent = [];
      if (ub) ub.done.slice(-8).forEach(function (x) { recent.push({t: x.t, amt: x.amt, src: "uber", note: (x.manual ? "logged · " : "") + (x.mi ? x.mi.toFixed(1) + " mi" : x.prod)}); });
      if (tx) tx.taxi.slice(-8).forEach(function (x) { var p = /Credit|Debit|Cash/.exec(x.det); recent.push({t: x.t, amt: x.amt, src: "taxi", note: p ? p[0].toLowerCase() : ""}); });
      recent.sort(function (a, b) { return b.t - a.t; });
      var perHr = ub && ub.hrs.yr ? uy.amt / ub.hrs.yr : 0, perHrAll = ub && ub.hrs.all ? ub.hrs.netAll / ub.hrs.all : 0;
      var rideAvg = (uy.n + ty.n) ? (uy.amt + ty.amt) / (uy.n + ty.n) : 0;
      body.appendChild(mod("Recent rides", null, null, h("div", {class: "rd-rec"},
        h("div", {class: "rd-mini"},
          h("div", null, h("span", null, "Uber per online hour"), h("b", null, fmtMoney(perHr)), h("small", null, "lifetime " + fmtMoney(perHrAll))),
          h("div", null, h("span", null, "Per ride " + yr), h("b", null, fmtMoney(rideAvg)), h("small", null, "both lanes")),
          h("div", null, h("span", null, "Uber tips " + yr), h("b", null, money0(uy.tips)), h("small", null, uy.n ? Math.round(uy.tips / Math.max(1, uy.amt) * 100) + "% of net" : ""))),
        h("div", {class: "rd-feed"}, recent.slice(0, 6).map(function (x) {
          return h("div", {class: "rd-fi"},
            h("span", {class: "rd-src", style: "--c:" + RIDE_COL[x.src]}, x.src === "uber" ? "Uber" : "Taxi"),
            h("span", {class: "rd-fd"}, new Date(x.t).toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"})),
            h("b", null, fmtMoney(x.amt)), h("small", null, x.note || ""), h("em", null, ago(x.t)));
        })))));

      /* 5. Manual log (Nov 29): JD's hand-entered rides and night notes from Uber Driver Data. Towns
         only, never rider names. */
      var mm = manualModel();
      var manBody;
      if (mm) {
        var mr = mm.rides.slice().reverse(), lastN = mm.nights[mm.nights.length - 1];
        var totE = mm.rides.reduce(function (a, x) { return a + x.amt; }, 0), totMi = mm.rides.reduce(function (a, x) { return a + x.mi; }, 0);
        manBody = h("div", {class: "rd-man"},
          h("div", {class: "rd-man-k"},
            h("div", {style: "--c:" + RIDE_COL.uber}, h("span", null, "Logged rides"), h("b", null, String(mm.rides.length))),
            h("div", {style: "--c:#34c38f"}, h("span", null, "Earned"), h("b", null, money0(totE))),
            h("div", {style: "--c:#b48cf2"}, h("span", null, "Per mile"), h("b", null, totMi ? fmtMoney(totE / totMi) : "—"))),
          lastN ? h("div", {class: "rd-man-night"},
            h("div", {class: "w4-calpage", style: "--c:#b48cf2"}, h("i", null, MON[new Date(manTime(lastN.date)).getMonth()].toUpperCase()), h("b", null, String(new Date(manTime(lastN.date)).getDate()))),
            h("div", null, h("b", null, (lastN["notes"] || "Last logged night")),
              h("small", null, [lastN["temp (°f)"] ? lastN["temp (°f)"] + "°F" : "", lastN["conditions"] || "", lastN["wind"] || "", lastN["other drivers observed"] !== undefined && lastN["other drivers observed"] !== "" ? lastN["other drivers observed"] + " other drivers seen" : ""].filter(Boolean).join(" · ")))) : null,
          mr.length ? h("div", {class: "rd-man-list"}, mr.slice(0, 6).map(function (x) {
            return h("div", {class: "rd-man-r"},
              h("span", {class: "rd-man-d"}, new Date(x.t).toLocaleDateString("en-US", {month: "short", day: "numeric"}), h("small", null, new Date(x.t).toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"}))),
              h("span", {class: "rd-man-route"}, h("b", null, (x.from || "?") + (x.to ? " to " + x.to : "")), h("small", null, [x.mi ? x.mi.toFixed(1) + " mi" : "", x.dur.replace(/ \d+ sec$/, ""), x.pax ? x.pax + " riders" : ""].filter(Boolean).join(" · "))),
              h("b", {class: "rd-man-amt"}, fmtMoney(x.amt)));
          })) : modPlaceholder("No rides logged yet", "Add a row to Manual Entry in Uber Driver Data."));
      } else manBody = modPlaceholder(UB_MAN.err ? "Couldn't read Manual Entry" : readingText("manual log", UB_MAN), UB_MAN.err || null);
      body.appendChild(mod("Manual log", null, h("a", {class: "rd-man-open", href: "https://docs.google.com/spreadsheets/d/" + UBER_DATA + "/edit#gid=" + UB_MAN_GID, target: "_blank", rel: "noopener", onclick: function (e) { e.stopPropagation(); }}, "Add a ride ↗"), manBody, false));

      /* report to the home card only once both lanes are in, so it never shows taxi-only totals */
      var lanesIn = (TAXI_CACHE.rows || TAXI_CACHE.err) && (UB_T.rows || UB_T.err);
      if (lanesIn) answers("Uber / Taxi", [
        {w: "ago", q: "Last ride", icon: "car", t: last ? last.t : null, a: last ? fmtMoney(last.amt) + " · " + lastSrc : "None on file", sub: last ? whenTxt(last.t) : ""},
        {w: "stat", span: 1, icon: "car", q: "Rides " + yr, a: String(uy.n + ty.n), sub: uy.n + " Uber · " + ty.n + " taxi"},
        {w: "stat", span: 1, icon: "cash", q: "Earned " + yr, a: money0(uy.amt + ty.amt), sub: "both lanes"},
        {w: "bars", q: yr + " rides by month", values: months.map(function (x) { return x.u + x.t; }), labels: MON.map(function (x) { return x.charAt(0); }), a: lifetime.toLocaleString() + " all time"},
        {w: "cal", q: nw.live ? "In the window now" : "Next weekend window", t: nw.t, a: nd.toLocaleDateString("en-US", {weekday: "short"}) + " 10 PM to 2 AM" + (fc ? " · " + fc.temp + "°F" + (fc.wet ? " wet" : " dry") : "")}
      ], {pct: TAXI_CACHE.err || UB_T.err ? 40 : 100, k: TAXI_CACHE.err || UB_T.err ? "warn" : "good", note: TAXI_CACHE.err || UB_T.err ? "a rides sheet failed to read" : "rides sheets read OK"});
      if (lanesIn && CC.setCatSummary) CC.setCatSummary("Uber / Taxi", (uy.n + ty.n) + " rides in " + yr + (last ? " · last " + ago(last.t) : ""), false, [
        {value: String(uy.n + ty.n), label: "Rides " + yr}, {value: money0(uy.amt + ty.amt), label: "Earned " + yr}, {value: lifetime.toLocaleString(), label: "All-time rides"}]);
    }
    paint();
    if (!TAXI_CACHE.rows && !TAXI_CACHE.err) loadSheet(TAXI_DATA, "0", api, TAXI_CACHE, paint, 2000, "Taxi Raw");
    if (!T1_CACHE.rows && !T1_CACHE.err) loadSheet(TAXI_DATA, T1_GID, api, T1_CACHE, paint, 200, "Taxi One (Square)");
    if (!UB_T.rows && !UB_T.err) loadSheet(UBER_DATA, UB_TRIPS_GID, api, UB_T, paint, 4000, "Uber Trips");
    if (!UB_M.rows && !UB_M.err) loadSheet(UBER_DATA, UB_MON_GID, api, UB_M, paint, 400, "Uber Monthly");
    if (!UB_MAN.rows && !UB_MAN.err) loadSheet(UBER_DATA, UB_MAN_GID, api, UB_MAN, paint, 1000, "Manual Entry");
    if (!UB_MANO.rows && !UB_MANO.err) loadSheet(UBER_DATA, UB_MANO_GID, api, UB_MANO, paint, 400, "Manual Entry Overview");
    wnLoad(api, paint); wxLoad(paint);
    return page;
  };

  /* ═══ Rides > Weekend report (Nov 28/29, JD). A one-time style report on the Fri/Sat 10 PM to 2 AM
     window: when it is busiest, and what moves it. Nov 29: "what moves it" gets the room (calendar x
     weather grid, every night plotted, month by month); the top-hours list moved to the Rides playbook. ═══ */
  CC.views.UberTaxiHistory = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas wn"});
    page.appendChild(h("div", {class: "hp-head", "aria-label": "Weekend report"},
      h("button", {type: "button", class: "hp-next", onclick: function () { api.go("ubertaxi"); }}, "← Rides")));
    var tilesWrap = h("div", {class: "hp-tilesbar"});
    page.appendChild(tilesWrap);
    var body = canvasBody("1.2fr 1fr 1fr", "1fr 1fr", []);
    page.appendChild(body);
    var HOURS = [18, 19, 20, 21, 22, 23, 0, 1, 2, 3], NIGHTS = ["Thu", "Fri", "Sat"];

    function scatter(m, W, H) {
      W = W || 360; H = H || 200;
      var L = 30, R = 8, T = 8, B = 22, x0 = -10, x1 = 85;
      var ymax = Math.ceil(Math.max.apply(null, m.nights.map(function (n) { return n.rate; }).concat([1])));
      function X(v) { return L + (Math.max(x0, Math.min(x1, v)) - x0) / (x1 - x0) * (W - L - R); }
      function Y(v) { return T + (1 - Math.min(v, ymax) / ymax) * (H - T - B); }
      var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="wn-sc" role="img" aria-label="Each night: temperature against trips per online hour">';
      for (var gy = 0; gy <= ymax; gy++) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(gy) + '" y2="' + Y(gy) + '" class="g"/><text x="' + (L - 6) + '" y="' + (Y(gy) + 3) + '" text-anchor="end">' + gy + '</text>';
      [0, 20, 40, 60, 80].forEach(function (gx) { s += '<line y1="' + T + '" y2="' + (H - B) + '" x1="' + X(gx) + '" x2="' + X(gx) + '" class="g"/><text x="' + X(gx) + '" y="' + (H - 6) + '" text-anchor="middle">' + gx + '°F</text>'; });
      m.nights.forEach(function (n) {
        var c = PER_COL[m.sem(n)];
        s += '<circle cx="' + X(n.temp).toFixed(1) + '" cy="' + Y(n.rate).toFixed(1) + '" r="3.4" fill="' + c + '" fill-opacity=".8"><title>' + n.ds + ' (' + n.night + '): ' + Math.round(n.temp) + ' F, ' + n.rate.toFixed(2) + ' per hour, ' + n.period + '</title></circle>';
      });
      var ya = m.my0 + m.slope * (x0 - m.mx0), yb = m.my0 + m.slope * (x1 - m.mx0);
      s += '<line x1="' + X(x0) + '" y1="' + Y(Math.max(0, ya)) + '" x2="' + X(x1) + '" y2="' + Y(Math.max(0, yb)) + '" class="fit"/>';
      return s + "</svg>";
    }

    function paint() {
      var m = wnModel();
      tilesWrap.innerHTML = ""; body.innerHTML = "";
      if (!m) {
        var err = UB_H.err || UB_N.err;
        tilesWrap.appendChild(tileGrid([tile("Weekend report", err ? "!" : "…", err ? "couldn't load" : "loading", err ? "watch" : null)]));
        body.appendChild(mod("Weekend report", null, null, err ? modPlaceholder("Couldn't load the night tabs", err) : modPlaceholder(readingText("night data", UB_H.rows ? UB_N : UB_H)), false));
        return;
      }
      var mx = Math.max.apply(null, m.slots.map(function (s) { return s.rate; }).concat([1]));
      var top = m.slots[0], sp = m.season[0], fa = m.season[1], cold = m.weather[1], warm = m.weather[3], wet = m.weather[4], dry = m.weather[5];
      tilesWrap.appendChild(tileGrid([
        tile("Peak hour", top ? top.d + " " + hrLabel(top.hr) : "—", top ? top.rate.toFixed(2) + " trips per online hour" : ""),
        tile("Spring vs fall", (sp.rate / Math.max(fa.rate, 0.01)).toFixed(1) + "x", sp.rate.toFixed(2) + " vs " + fa.rate.toFixed(2) + " per hour"),
        tile("Cold vs warm", (cold.rate / Math.max(warm.rate, 0.01)).toFixed(1) + "x", "20 to 39 F vs 60 F and up"),
        tile("Local runs", Math.round(m.all.loc * 100) + "%", "of window trips are 3 mi or less")]));

      /* 1. Heat map: night x hour (spans two columns) */
      var grid = h("div", {class: "wn-heat", style: "grid-template-columns:40px repeat(" + HOURS.length + ",minmax(0,1fr))"});
      grid.appendChild(h("span"));
      HOURS.forEach(function (hr) { grid.appendChild(h("span", {class: "wn-hh" + (hr >= 22 || hr < 2 ? " win" : "")}, hrLabel(hr).replace(" ", ""))); });
      NIGHTS.forEach(function (d) {
        grid.appendChild(h("span", {class: "wn-rl"}, d));
        HOURS.forEach(function (hr) {
          var c = m.cells[d + "|" + hr] || {t: 0, on: 0, rate: 0}, thin = c.on < 3;
          grid.appendChild(h("div", {class: "wn-c" + (thin ? " thin" : "") + (top && c === top ? " peak" : ""),
            style: thin ? "" : "background:" + wnColor(c.rate, mx) + ";color:" + wnInk(c.rate, mx),
            title: d + " night, " + hrLabel(hr) + ": " + c.t + " trips in " + c.on.toFixed(1) + " online hours" + (thin ? " (under 3 hours online, not rated)" : ", " + c.rate.toFixed(2) + " per hour")},
            h("b", null, thin ? "" : c.rate.toFixed(1)), h("small", null, c.t ? c.t + (c.t === 1 ? " trip" : " trips") : "")));
        });
      });
      var heat = mod("When requests come fastest", null, h("span", {class: "hc-r"}, "trips per online hour, all years"),
        h("div", {class: "wn-heatwrap"}, grid,
          h("div", {class: "wn-legend"}, h("span", null, "slower"), h("div", {class: "wn-ramp", style: "background:linear-gradient(90deg," + WN_RAMP.join(",") + ")"}), h("span", null, "faster"),
            h("span", {class: "wn-key"}, h("i", {class: "wn-win"}), "the 10 PM to 2 AM window")),
          h("div", {class: "hc-foot"}, "Night = the evening it starts (Sat 1 AM is late Saturday). Cells under 3 online hours are blank. " + m.nights.length + " Fri and Sat nights, " + (m.fri.rate).toFixed(2) + " Fri vs " + m.sat.rate.toFixed(2) + " Sat per hour.")), false);
      heat.style.gridColumn = "span 2";
      body.appendChild(heat);

      /* 2. Calendar x weather grid: separates the two effects */
      var mxM = Math.max.apply(null, m.matrix.reduce(function (a, r) { return a.concat(r.cells.map(function (c) { return c.n >= 3 ? c.rate : 0; })); }, []).concat([1]));
      var mt = h("div", {class: "wn-mx", style: "grid-template-columns:minmax(0,1.25fr) repeat(4,minmax(0,1fr))"});
      mt.appendChild(h("span"));
      TEMP_BANDS.forEach(function (b) { mt.appendChild(h("span", {class: "wn-mxh"}, b[0].replace(" and up", "+").replace("Below ", "< ").replace(" to ", "-"))); });
      m.matrix.forEach(function (r) {
        mt.appendChild(h("span", {class: "wn-mxl"}, h("i", {style: "background:" + PER_COL[r.key]}), r.label));
        r.cells.forEach(function (c) {
          var ok = c.n >= 3;
          mt.appendChild(h("div", {class: "wn-mxc" + (ok ? "" : " thin"), style: ok ? "background:" + wnColor(c.rate, mxM) + ";color:" + wnInk(c.rate, mxM) : "",
            title: r.label + ", " + c.label.replace(r.key + " ", "") + ": " + (c.n ? c.rate.toFixed(2) + " per hour over " + c.n + " nights" : "no nights")},
            h("b", null, ok ? c.rate.toFixed(2) : c.n ? "few" : ""), h("small", null, c.n ? c.n + (c.n === 1 ? " night" : " nights") : "none")));
        });
      });
      body.appendChild(mod("Calendar and weather together", null, null, h("div", {class: "wn-mxwrap"}, mt,
        h("div", {class: "hc-foot"}, "Read across a row: does cold still help inside the same part of the school year? Read down a column: does the semester still help at the same temperature? Cells with under 3 nights say few.")), false));

      /* 3. Every night plotted (drawn at the panel's real size so text isn't stretched) */
      var scBox = h("div", {class: "wn-scwrap"});
      function drawSc() { var w0 = scBox.clientWidth, h0 = scBox.clientHeight; if (w0 > 40 && h0 > 40) scBox.innerHTML = scatter(m, w0, h0); }
      requestAnimationFrame(function () { drawSc(); setTimeout(drawSc, 300); });
      body.appendChild(mod("Every night: temperature vs pace", null, h("span", {class: "hc-r"}, "r = " + m.r.toFixed(2)), h("div", {class: "wn-scbox"},
        scBox,
        h("div", {class: "wn-sckey"}, ["Spring semester", "Fall semester", "other"].map(function (k) { return h("span", null, h("i", {style: "background:" + PER_COL[k]}), k === "other" ? "Breaks and summer" : k); }),
          h("span", null, h("i", {class: "fit"}), "trend")),
        h("div", {class: "hc-foot"}, "Each dot is one night, 10 PM to 2 AM. Weather from Open-Meteo history for Potsdam. Semester dates approximate.")), false));

      /* 4. Month by month, then year by year */
      function cols(list, mxv) {
        return h("div", {class: "wn-cols"}, list.map(function (g) {
          var low = g.n < 5;
          return h("div", {class: "wn-col" + (low ? " low" : ""), title: g.label + ": " + (g.n ? g.rate.toFixed(2) + " per hour over " + g.n + " nights" : "no nights")},
            h("b", null, g.n ? g.rate.toFixed(1) : ""), h("div", {class: "wn-colb"}, h("i", {style: "height:" + (g.n ? Math.max(4, g.rate / mxv * 100) : 0).toFixed(1) + "%;background:" + wnColor(g.rate, mxv)})),
            h("span", null, /^\d{4}$/.test(g.label) ? g.label : g.label.charAt(0)), h("small", null, g.n ? String(g.n) : ""));
        }));
      }
      var mxC = Math.max.apply(null, m.months.concat(m.years).map(function (g) { return g.n >= 5 ? g.rate : 0; }).concat([1]));
      body.appendChild(mod("Month by month", null, h("span", {class: "hc-r"}, "faded = under 5 nights"), h("div", {class: "wn-mo"},
        cols(m.months, mxC),
        h("div", {class: "tx-sub"}, h("span", null, "By year"), h("span", null, "small number = nights")),
        cols(m.years, mxC),
        h("div", {class: "hc-foot"}, "Pace has fallen since 2022 (" + m.years[0].rate.toFixed(2) + " to " + m.years[4].rate.toFixed(2) + "). The export can't say whether that is more drivers or fewer riders.")), false));

      /* 5. Read-out */
      var bestMo = m.months.filter(function (g) { return g.n >= 5; }).sort(function (a, b) { return b.rate - a.rate; })[0];
      var spCold = m.matrix[0].cells[1], faCold = m.matrix[1].cells[1], faMild = m.matrix[1].cells[2];
      function rt(c) { return c.n ? c.rate.toFixed(2) : "n/a"; }
      function line(k, txt, tone) { return h("div", {class: "wn-ro " + tone}, h("i"), h("span", {class: "wn-rok"}, k), h("span", null, txt)); }
      body.appendChild(mod("Read-out", null, null, h("div", {class: "wn-ros"},
        line("Strong", "1 AM is the hour: " + (top ? top.d + " " + hrLabel(top.hr) + " " + top.rate.toFixed(2) : "") + " per hour, the run-up to 2 AM bar close.", "good"),
        line("Strong", "Spring semester runs " + (sp.rate / Math.max(fa.rate, 0.01)).toFixed(1) + "x fall (" + sp.n + " and " + fa.n + " nights)" + (bestMo ? "; best month " + bestMo.label + " at " + bestMo.rate.toFixed(2) : "") + ".", "good"),
        line("Likely", "Cold is a real driver: inside fall semester, 20 to 39 F nights run " + rt(faCold) + " vs " + rt(faMild) + " at 40 to 59 F.", "watch"),
        line("Likely", "At the same temperature the semesters are close (" + rt(spCold) + " spring vs " + rt(faCold) + " fall at 20 to 39 F), so much of spring's lead is colder nights.", "watch"),
        line("Weak", "Rain or snow " + wet.rate.toFixed(2) + " vs dry " + dry.rate.toFixed(2) + ", on only " + wet.n + " wet nights. Not reliable yet.", "low"))));
    }
    paint();
    wnLoad(api, paint);
    return page;
  };

  /* Information: every rides sheet in one place, Taxi Uber Taxi Data plus Uber Driver Data */
  function moneyCols(hdr) {
    return hdr.map(function (name, i) {
      var isDate = /time|date|^month$|night of/i.test(name), isMoney = /fare|tip|incentive|fee|net|earning|sales|\(\$\)|amount/i.test(name), isNum = isMoney || /miles|minutes|hours|trips|qty|count|temp|precip|snow|per online/i.test(name);
      return {label: name.replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }),
        sortVal: isDate ? function (r) { return ms(r[i]) || r[i]; } : isNum ? function (r) { return ubAmt(r[i]); } : function (r) { return r[i]; },
        render: isDate && /time/i.test(name) ? function (r) { var t = ubTime(r[i]); return t ? new Date(t).toLocaleString("en-US", {month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"}) : fmtCell(r[i]); }
          : isMoney ? function (r) { return r[i] === "" || r[i] == null ? "" : (ubAmt(r[i]) < 0 ? "-" : "") + fmtMoney(ubAmt(r[i])); }
          : isNum ? function (r) { var v = ubAmt(r[i]); return r[i] === "" || r[i] == null ? "" : String(Math.round(v * 100) / 100); }
          : function (r) { return fmtCell(r[i]); }};
    });
  }

  CC.views.UberTaxiData = infoPage(TAXI_DATA, [
    {id: "taxi-raw", label: "Taxi log", gid: "0", cols: function (hdr) {
      return ["event_time", "kind", "detail", "amount", "week_or_date"].map(function (name) {
        var i = col(hdr, name);
        return {label: name.replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }),
          sortVal: /time|date/.test(name) ? function (r) { return i != null ? ms(r[i]) : null; } : name === "amount" ? function (r) { return numAt(r, i); } : function (r) { return i != null ? r[i] : ""; },
          render: /time|date/.test(name) ? function (r) { return i != null ? fmtDate(r[i]) : ""; } : name === "amount" ? function (r) { var v = numAt(r, i); return v != null ? fmtMoney(v) : ""; } : function (r) { return i != null ? fmtCell(r[i]) : ""; }};
      });
    }},
    {id: "taxi-years", label: "Taxi One by year", gid: T1_GID},
    {id: "uber-manual", label: "Manual entry", gid: UB_MAN_GID, sheetId: UBER_DATA, cols: colsSkip(["rider", "group"])},
    {id: "uber-manual-nights", label: "Manual nights", gid: UB_MANO_GID, sheetId: UBER_DATA},
    {id: "uber-trips", label: "Uber trips", gid: UB_TRIPS_GID, sheetId: UBER_DATA, cap: 4000, cols: moneyCols},
    {id: "uber-monthly", label: "Uber monthly", gid: UB_MON_GID, sheetId: UBER_DATA, cols: moneyCols},
    {id: "uber-weekly", label: "Uber weekly pay", gid: "247108589", sheetId: UBER_DATA, cols: moneyCols},
    {id: "uber-hours", label: "Uber online hours", gid: "205057077", sheetId: UBER_DATA, cols: moneyCols},
    {id: "uber-other", label: "Uber other pay", gid: "1500097708", sheetId: UBER_DATA, cols: moneyCols},
    {id: "wk-nights", label: "Weekend nights", gid: UB_NIGHTS_GID, sheetId: UBER_DATA, cols: moneyCols},
    {id: "night-heat", label: "Night heat", gid: UB_HEAT_GID, sheetId: UBER_DATA, cols: moneyCols}
  ], "UberTaxiData");


  /* ═══════════════════════════════════════════════════════════════════
     6. PERSONAL (2026-11-27, JD's call: takes Faith's spot in the top 10.
     Faith still has no real sheet, so it nests inside Personal as a sub-section
     instead of keeping its own top-level tile — same folder-click pattern Admin
     uses for Routines/Task Queue, just one level.
     Source: Personal Data sheet (Orion rebuild, Luna's 11/27 1:33 AM handoff) —
     personal-side data Orion used to scatter across Items: messages, notes,
     photos, music, alarms, reminders, device status, network, location,
     upcoming events. Counts and status only on this dashboard — message text,
     photo locations and addresses stay in the sheet, never rendered here; this
     repo is public. ═══════════════════════════════════════════════════════ */
  CC.catPages.Personal = "personal";

  var PERS_SHEET = "1-eIlVRMm5-U5PvNhKPKGgltYvLHaqmQpcuo6pGHyJK8";
  var PERS_GID = {
    msgCounts: "0", notes: "2002112786", photos: "1805529459", music: "227571293",
    alarms: "98513294", reminders: "625820211", device: "2013735349",
    location: "689801000", network: "1229749398", events: "1828407225",
    messages: "1241492085", msgSummaries: "228050038"
  };
  var PC = {};
  Object.keys(PERS_GID).forEach(function (k) { PC[k] = {rows: null, header: null, err: null, loading: false}; });
  var PERS = {section: null}; // null = Personal landing, "faith" = nested Faith placeholder

  function dayKey2(t) { var d = new Date(t); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  /* Orion's sheets carry trailing fully-blank rows (confirmed live: Photos had 101 of 151
     rows blank, Upcoming Events 49 of 51) — an artifact of how the sync writes/pads ranges,
     not real entries. Every count and "latest row" lookup below runs through this first,
     or a tile reads an inflated total and "latest" picks up an empty row instead of the
     real last entry. */
  function realRows(rows) {
    if (!rows) return [];
    return rows.filter(function (r) { return r.some(function (c) { return c !== "" && c != null; }); });
  }
  /* Small self-contained bar row — no new CSS, just inline heights, matches the
     div-bar technique cc-body.js already uses for cardio/sleep. */
  function miniBars(vals, titles) {
    var mx = Math.max.apply(null, vals.concat([1]));
    return h("div", {style: "display:flex;align-items:flex-end;gap:3px;height:48px"}, vals.map(function (v, i) {
      return h("div", {title: titles ? titles[i] : String(v), style: "flex:1;min-width:2px;background:var(--accent);opacity:" + (v ? 0.9 : 0.15) + ";height:" + (v ? 10 + (v / mx) * 90 : 4) + "%;border-radius:2px 2px 0 0"});
    }));
  }


  /* ---------- Phone patterns (Dec 1, JD: "do better on the Orion information, more heat map stuff for the
     battery and the other phone stuff" and "for photos, the metadata like the location, not the amount") ----------
     One module, four tabs. Battery, Screen open and Messages are weekday-by-hour heat maps built from the
     Orion sheets already read for this page. Photos shows where and when photos were taken, from the
     photo metadata: places at town level (street addresses are not shown), camera or screenshot, and how
     many days ago each place was last visited. */
  var HEAT_DN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  function wdIdx(t) { return (new Date(t).getDay() + 6) % 7; }
  function heatGrid(cells, colorOf, titleOf) {
    /* cells[d][hr] = value or null */
    var g = h("div", {class: "ph-grid"});
    g.appendChild(h("span"));
    for (var hr = 0; hr < 24; hr++) g.appendChild(h("span", {class: "ph-hr"}, hr % 6 === 0 ? (hr === 0 ? "12a" : hr === 12 ? "12p" : hr > 12 ? (hr - 12) + "p" : hr + "a") : ""));
    for (var d = 0; d < 7; d++) {
      g.appendChild(h("span", {class: "ph-dn"}, HEAT_DN[d]));
      for (var k = 0; k < 24; k++) {
        var v = cells[d][k];
        g.appendChild(v == null ? h("i", {class: "ph-c nil", title: HEAT_DN[d] + " " + k + ":00, no reading"}) : h("i", {class: "ph-c", style: "background:" + colorOf(v), title: titleOf(HEAT_DN[d], k, v)}));
      }
    }
    return g;
  }
  function emptyCells() { var c = []; for (var d = 0; d < 7; d++) { c.push([]); for (var k = 0; k < 24; k++) c[d].push(null); } return c; }
  function phoneHeat(kind, deviceRows, msgRows) {
    var dh = PC.device.header || [], iS = col(dh, "slot_time"), iB = col(dh, "battery_level"), iL = col(dh, "device_locked_state"), sums = emptyCells(), ns = emptyCells(), lastT = null;
    if (kind === "Messages") {
      var mh = PC.messages.header || [], iT = col(mh, "time"), cnt = emptyCells();
      msgRows.forEach(function (r) { var t = iT != null ? ms(r[iT]) : null; if (t == null) return; var d = wdIdx(t), k = new Date(t).getHours(); cnt[d][k] = (cnt[d][k] || 0) + 1; if (!lastT || t > lastT) lastT = t; });
      var mx = 1; cnt.forEach(function (r) { r.forEach(function (v) { if (v > mx) mx = v; }); });
      return {grid: heatGrid(cnt, function (v) { return "color-mix(in srgb,var(--accent) " + Math.round(25 + 75 * v / mx) + "%,transparent)"; }, function (dn, k, v) { return dn + " " + k + ":00: " + v + (v === 1 ? " message" : " messages"); }), legend: "messages by weekday and hour, all time on file · darker = more", last: lastT, lastTxt: "Last message"};
    }
    deviceRows.forEach(function (r) {
      var t = iS != null ? ms(r[iS]) : null; if (t == null) return; var d = wdIdx(t), k = new Date(t).getHours(), v = null;
      if (kind === "Battery") v = iB != null ? numAt(r, iB) : null; else { var lk = iL != null ? String(r[iL] || "").toLowerCase() : ""; v = lk ? (/unlock|open|no|false/.test(lk) && !/^locked/.test(lk) ? 1 : 0) : null; }
      if (v == null) return; sums[d][k] = (sums[d][k] || 0) + v; ns[d][k] = (ns[d][k] || 0) + 1; if (!lastT || t > lastT) lastT = t;
    });
    var avg = emptyCells(); for (var d2 = 0; d2 < 7; d2++) for (var k2 = 0; k2 < 24; k2++) if (ns[d2][k2]) avg[d2][k2] = sums[d2][k2] / ns[d2][k2];
    if (kind === "Battery") return {grid: heatGrid(avg, function (v) { return v < 20 ? "var(--red)" : v < 40 ? "var(--amber)" : "color-mix(in srgb,var(--green) " + Math.round(45 + 55 * Math.min(1, (v - 40) / 60)) + "%,transparent)"; }, function (dn, k, v) { return dn + " " + k + ":00: battery averages " + Math.round(v) + "%"; }), legend: "average battery by weekday and hour · red under 20% · amber under 40% · green is healthy", last: lastT, lastTxt: "Last battery reading"};
    return {grid: heatGrid(avg, function (v) { return "color-mix(in srgb,var(--accent) " + Math.round(20 + 80 * v) + "%,transparent)"; }, function (dn, k, v) { return dn + " " + k + ":00: phone was unlocked " + Math.round(v * 100) + "% of readings"; }), legend: "share of readings with the phone unlocked · darker = in use more", last: lastT, lastTxt: "Last screen reading"};
  }
  function photoParse(s) { var t = Date.parse(String(s || "").replace(" at ", " ")); return isNaN(t) ? null : t; }
  function photoTown(loc) {
    var m = /(?:^|\s)([A-Z][A-Za-z.' -]+?)\s+([A-Z]{2})\s+\d{5}/.exec(String(loc || "").replace(/\(Lat\/Long:.*$/, "")); if (m) { var w = m[1].split(/\s+/); var town = w.slice(-1)[0]; return town + ", " + m[2]; }
    return null;
  }
  function photoModule(photoRows) {
    var ph = PC.photos.header || [], iT = col(ph, "photo_time"), iL = col(ph, "location"), iSc = col(ph, "screenshot"), iC = col(ph, "camera");
    var places = {}, none = 0, shots = 0, cam = {}, lastAny = null;
    photoRows.forEach(function (r) {
      var t = iT != null ? photoParse(r[iT]) : null, sc = iSc != null && /^yes/i.test(String(r[iSc] || "")), tn = iL != null ? photoTown(r[iL]) : null;
      if (t && (!lastAny || t > lastAny)) lastAny = t;
      if (sc) shots++; if (iC != null && r[iC]) cam[r[iC]] = (cam[r[iC]] || 0) + 1;
      if (!tn) { none++; return; }
      var p = places[tn] || (places[tn] = {n: 0, last: 0, first: Infinity}); p.n++; if (t) { if (t > p.last) p.last = t; if (t < p.first) p.first = t; }
    });
    var list = Object.keys(places).map(function (k) { return {k: k, p: places[k]}; }).sort(function (a, b) { return b.p.last - a.p.last; });
    var wrap = h("div", {class: "ph-photos"});
    function daysAgo(t) { var d = Math.floor((Date.now() - t) / 86400000); return d <= 0 ? "today" : d === 1 ? "1 day ago" : d + " days ago"; }
    if (!list.length) wrap.appendChild(h("div", {class: "hc-empty"}, "No photo locations on file"));
    list.slice(0, 8).forEach(function (x) {
      wrap.appendChild(h("div", {class: "ph-pl", title: x.k + ": last photo " + new Date(x.p.last).toLocaleString("en-US")},
        h("b", null, x.k), h("span", {class: "ph-pd"}, x.p.last ? "last " + daysAgo(x.p.last) + " · " + new Date(x.p.last).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) : ""),
        h("em", {class: "ph-pbar", "aria-hidden": "true"}, h("i", {style: "width:" + Math.max(6, Math.round(x.p.n / list.reduce(function (m, y) { return Math.max(m, y.p.n); }, 1) * 100)) + "%"}))));
    });
    var camName = Object.keys(cam).sort(function (a, b) { return cam[b] - cam[a]; })[0];
    return {grid: wrap, legend: "where photos were taken (town level) · " + (shots ? shots + " of them screenshots · " : "") + (none ? none + " have no location" : "every photo has a location") + (camName ? " · camera: " + camName : ""), last: lastAny, lastTxt: "Last photo taken"};
  }
  function heatModule(deviceRows, msgRows, photoRows) {
    var kinds = ["Battery", "Screen open", "Messages", "Photos"], box = h("div", {class: "ph-box"}), seg = h("span", {class: "hx-seg", role: "group"});
    function paint() {
      seg.innerHTML = ""; box.innerHTML = "";
      kinds.forEach(function (k) { seg.appendChild(h("button", {type: "button", class: PERS.heat === k ? "on" : "", "aria-pressed": PERS.heat === k ? "true" : "false", onclick: function () { PERS.heat = k; paint(); }}, k)); });
      var r;
      try { r = PERS.heat === "Photos" ? photoModule(photoRows) : phoneHeat(PERS.heat === "Screen open" ? "Screen" : PERS.heat, deviceRows, msgRows); } catch (e) { box.appendChild(h("div", {class: "hc-empty"}, "Couldn't draw this view")); return; }
      box.appendChild(r.grid);
      box.appendChild(h("div", {class: "ph-last"}, h("b", null, r.last ? r.lastTxt + ": " + (function () { var d = Math.floor((Date.now() - r.last) / 86400000); return d <= 0 ? "today" : d === 1 ? "1 day ago" : d + " days ago"; })() : r.lastTxt + ": none on file"), r.last ? h("span", null, new Date(r.last).toLocaleString("en-US", {weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"})) : null));
      box.appendChild(h("small", {class: "ph-leg"}, r.legend));
    }
    if (!PERS.heat) PERS.heat = "Battery";
    paint();
    return mod("Phone patterns", null, seg, box, false);
  }

  function phoneDays(devRows, netRows) {
    var dh = PC.device.header || [], iS = col(dh, "slot_time"), iL = col(dh, "device_locked_state"), iBr = col(dh, "screen_brightness"), iB = col(dh, "battery_level");
    var nh = PC.network.header || [], nS = col(nh, "slot_time"), nW = col(nh, "wifi_connected"), nN = col(nh, "wifi_network_name");
    var wifiAt = {}; netRows.forEach(function (r) { var t = nS != null ? ms(r[nS]) : null; if (t) wifiAt[Math.round(t / 60000)] = {on: /^yes$/i.test(String(r[nW] || "")), name: nN != null ? String(r[nN] || "") : ""}; });
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var days = []; for (var i = 0; i < 7; i++) days.push({t: d0.getTime() - i * 86400000, cells: {}, n: 0, open: 0, lockN: 0, wifi: 0, wifiN: 0, br: [], bat: []});
    var batPts = [];
    devRows.forEach(function (r) {
      var t = iS != null ? ms(r[iS]) : null; if (!t) return;
      var di = Math.floor((d0.getTime() + 86400000 - 1 - t) / 86400000); if (di < 0 || di > 6) return;
      var D = days[di], hr = new Date(t).getHours(), lk = iL != null ? String(r[iL] || "").trim() : "", br = iBr != null && r[iBr] !== "" ? Number(r[iBr]) : null;
      var w = wifiAt[Math.round(t / 60000)];
      D.n++;
      if (/^(yes|no)$/i.test(lk)) { D.lockN++; if (/^no$/i.test(lk)) D.open++; }
      if (w) { D.wifiN++; if (w.on) D.wifi++; }
      if (br != null && !isNaN(br)) D.br.push(br);
      var bat = iB != null ? numAt(r, iB) : null; if (bat != null) batPts.push({t: t, v: bat});
      D.cells[hr] = {lk: lk, br: br, w: w, t: t, bat: bat};
    });
    var COL = {open: "#e8925f", locked: "#56607a", unk: "#3a4152", wifi: "#4fbfb0", cell: "#e0b23e"};
    function pct(a, b) { return b ? Math.round(a / b * 100) : null; }
    var grid = h("div", {class: "pv2-grid"});
    grid.appendChild(h("span"));
    for (var hh = 0; hh < 24; hh++) grid.appendChild(h("i", {class: "pv2-hh"}, hh % 6 === 0 ? (hh === 0 ? "12a" : hh === 12 ? "12p" : (hh % 12) + (hh < 12 ? "a" : "p")) : ""));
    ["Open", "Wi-Fi", "Bright"].forEach(function (l) { grid.appendChild(h("i", {class: "pv2-mh"}, l)); });
    days.forEach(function (D) {
      var dt = new Date(D.t);
      grid.appendChild(h("span", {class: "pv2-day"}, dt.toLocaleDateString("en-US", {weekday: "short"}), h("small", null, String(dt.getDate()))));
      for (var hr = 0; hr < 24; hr++) {
        var c = D.cells[hr];
        if (!c) { grid.appendChild(h("u", {class: "pv2-c none"})); continue; }
        var st = /^no$/i.test(c.lk) ? "open" : /^yes$/i.test(c.lk) ? "locked" : "unk";
        var op = c.br != null ? 0.35 + 0.65 * Math.max(0, Math.min(1, c.br)) : 0.75;
        var tip = new Date(c.t).toLocaleString("en-US", {weekday: "short", hour: "numeric", minute: "2-digit"}) + ": " + (st === "open" ? "unlocked" : st === "locked" ? "locked" : "lock state not recorded") +
          (c.br != null ? ", brightness " + Math.round(c.br * 100) + "%" : "") + (c.w ? ", " + (c.w.on ? "Wi-Fi" + (c.w.name ? " (" + c.w.name + ")" : "") : "cellular") : "") + (c.bat != null ? ", battery " + c.bat + "%" : "");
        grid.appendChild(h("u", {class: "pv2-c", title: tip, style: "--cc:" + COL[st] + ";--op:" + op.toFixed(2)}, c.w ? h("b", {style: "background:" + (c.w.on ? COL.wifi : COL.cell)}) : null));
      }
      var po = pct(D.open, D.lockN), pw = pct(D.wifi, D.wifiN), pb = D.br.length ? Math.round(D.br.reduce(function (a, b) { return a + b; }, 0) / D.br.length * 100) : null;
      [[po, COL.open], [pw, COL.wifi], [pb, "#f9c74f"]].forEach(function (m) {
        grid.appendChild(h("span", {class: "pv2-m", title: m[0] == null ? "no readings" : m[0] + "%"}, m[0] == null ? h("em", null, "—") : [h("span", {class: "pv2-mt"}, h("u", {style: "width:" + m[0] + "%;background:" + m[1]})), h("b", null, m[0] + "%")]));
      });
    });
    /* battery line under the grid */
    var spark = null;
    var bp = batPts.filter(function (p) { return p.t >= d0.getTime() - 6 * 86400000; }).sort(function (a, b) { return a.t - b.t; });
    if (bp.length > 1) {
      var W = 600, H = 46, t0 = d0.getTime() - 6 * 86400000, t1 = d0.getTime() + 86400000;
      var pts = bp.map(function (p) { return ((p.t - t0) / (t1 - t0) * W).toFixed(1) + "," + (H - 3 - p.v / 100 * (H - 6)).toFixed(1); }).join(" ");
      var NS = "http://www.w3.org/2000/svg", sv = document.createElementNS(NS, "svg");
      sv.setAttribute("viewBox", "0 0 " + W + " " + H); sv.setAttribute("preserveAspectRatio", "none"); sv.setAttribute("class", "pv2-bat");
      var area = document.createElementNS(NS, "polygon"); area.setAttribute("points", "0," + H + " " + pts + " " + W + "," + H); area.setAttribute("fill", "rgba(107,191,89,.12)");
      var ln = document.createElementNS(NS, "polyline"); ln.setAttribute("points", pts); ln.setAttribute("fill", "none"); ln.setAttribute("stroke", "#6bbf59"); ln.setAttribute("stroke-width", "1.6"); ln.setAttribute("vector-effect", "non-scaling-stroke");
      var lo = document.createElementNS(NS, "line"); lo.setAttribute("x1", 0); lo.setAttribute("x2", W); var y20 = (H - 3 - 0.2 * (H - 6)).toFixed(1); lo.setAttribute("y1", y20); lo.setAttribute("y2", y20); lo.setAttribute("stroke", "rgba(255,107,122,.45)"); lo.setAttribute("stroke-dasharray", "4 4"); lo.setAttribute("vector-effect", "non-scaling-stroke");
      sv.appendChild(area); sv.appendChild(lo); sv.appendChild(ln);
      spark = h("div", {class: "pv2-batw"}, h("span", null, "Battery"), sv, h("b", null, bp[bp.length - 1].v + "%"));
    }
    var legend = h("div", {class: "pv2-leg"},
      h("span", null, h("i", {style: "background:" + COL.open}), "Open"), h("span", null, h("i", {style: "background:" + COL.locked}), "Locked"),
      h("span", null, h("i", {style: "background:" + COL.unk}), "Not recorded"), h("span", null, h("i", {class: "dot", style: "background:" + COL.wifi}), "Wi-Fi"),
      h("span", null, h("i", {class: "dot", style: "background:" + COL.cell}), "Cellular"), h("span", null, "Brighter cell = brighter screen"));
    return h("div", {class: "pv2"}, legend, grid, spark);
  }

  CC.views.Personal = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas pv2-page"});
    var headWrap = h("div", {class: "hp-head"});
    var tilesWrap = h("div", {class: "hp-tilesbar"});
    var body = canvasBody("1fr 1fr", "1fr 1fr", []);
    page.appendChild(headWrap); page.appendChild(tilesWrap); page.appendChild(body);

    function paintFaith() {
      if (CC.paintFaithPage) { CC.paintFaithPage(headWrap, tilesWrap, body, {api: api, back: function () { PERS.section = null; paint(); }}); return; }
      headWrap.innerHTML = "";
      headWrap.appendChild(h("button", {type: "button", class: "hp-next", "data-pers-btn": "1", onclick: function () { PERS.section = null; paint(); }}, "← Personal"));
      tilesWrap.innerHTML = "";
      tilesWrap.appendChild(tileGrid([
        tile("Sermons", "—", "connect a faith sheet to track"),
        tile("Bible Study", "—", "sessions this month"),
        tile("Prayer Journal", "—", "entries this week")
      ]));
      body.innerHTML = "";
      body.className = "hp-canvas-body"; body.style.gridTemplateColumns = "1fr 1fr"; body.style.gridTemplateRows = "1fr";
      body.appendChild(mod("Sermon Tracking", null, null, modPlaceholder("No sheet connected yet",
        "Date, topic, speaker and scripture references will list here once a Faith sheet exists.")));
      body.appendChild(mod("Prayer & Study", null, null, modPlaceholder("No sheet connected yet",
        "Bible study sessions and prayer journal entries will show here once connected.")));
    }

    /* Dec 9: the header buttons are hoisted into the crumb bar (index.html hoistHeadActions), so clearing
       headWrap does not remove them. Each repaint added another set (Faith, Information, Faith, Information).
       They carry data-pers-btn so every paint can clear the old ones first. */
    function persBtn(label, fn) { return h("button", {type: "button", class: "hp-next", "data-pers-btn": "1", onclick: fn}, label); }
    function clearPersBtns() { Array.prototype.slice.call(document.querySelectorAll("[data-pers-btn]")).forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); }
    function paint() {
      clearPersBtns();
      if (PERS.section === "faith") { paintFaith(); return; }
      headWrap.innerHTML = "";
      headWrap.appendChild(persBtn("Information →", function () { api.go("personal-data"); }));

      var tiles = [];
      var msgRows = realRows(PC.messages.rows), photoRows = realRows(PC.photos.rows),
          deviceRows = realRows(PC.device.rows), eventRows = realRows(PC.events.rows),
          reminderRows = realRows(PC.reminders.rows);

      /* MESSAGES — today's count vs yesterday */
      if (PC.messages.rows) {
        var mh = PC.messages.header, iT = col(mh, "time");
        var byDay = {};
        msgRows.forEach(function (r) { var t = iT != null ? ms(r[iT]) : null; if (t == null) return; var k = dayKey2(t); byDay[k] = (byDay[k] || 0) + 1; });
        var today = dayKey2(Date.now()), yest = dayKey2(Date.now() - 86400000);
        var tCount = byDay[today] || 0, yCount = byDay[yest] || 0;
        tiles.push(tile("Messages Today", tCount, yCount ? (tCount >= yCount ? "+" : "") + (tCount - yCount) + " vs yesterday" : "logged", null));
      } else if (PC.messages.err) tiles.push(tile("Messages", "!", PC.messages.err, "watch"));
      else tiles.push(tile("Messages", "…", "loading"));

      /* PHOTOS: Dec 1, JD does not want the amount; the tile says when the last photo was taken and where */
      if (PC.photos.rows) {
        var ph = PC.photos.header, iPt = col(ph, "photo_time"), iPl = col(ph, "location"), lastP = null, lastPl = "";
        photoRows.forEach(function (r) { var t = iPt != null ? photoParse(r[iPt]) : null; if (t && (!lastP || t > lastP)) { lastP = t; lastPl = iPl != null ? (photoTown(r[iPl]) || "") : ""; } });
        var dP = lastP ? Math.floor((Date.now() - lastP) / 86400000) : null;
        tiles.push(tile("Last photo", dP == null ? "—" : dP <= 0 ? "today" : dP === 1 ? "1 day ago" : dP + " days ago", lastP ? new Date(lastP).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) + (lastPl ? " · " + lastPl : "") : "", null));
      } else tiles.push(tile("Photos", PC.photos.err ? "!" : "…", PC.photos.err || "loading"));

      /* BATTERY — latest reading */
      if (deviceRows.length) {
        var dh = PC.device.header, iBat = col(dh, "battery_level"), iChg = col(dh, "charging_status"), iSlot = col(dh, "slot_time");
        var latestD = deviceRows[deviceRows.length - 1];
        var bat = iBat != null ? numAt(latestD, iBat) : null, chg = iChg != null ? String(latestD[iChg] || "").toLowerCase() === "yes" : false;
        tiles.push(tile("Battery", bat != null ? bat + "%" : "—", chg ? "charging" : (iSlot != null ? ago(ms(latestD[iSlot])) : ""), bat != null && bat < 20 && !chg ? "watch" : bat != null && (bat >= 50 || chg) ? "good" : null));
      } else tiles.push(tile("Battery", PC.device.err ? "!" : "…", PC.device.err || "loading"));

      /* UPCOMING — distinct events on file */
      if (PC.events.rows) tiles.push(tile("Upcoming", eventRows.length, eventRows.length === 1 ? "event on file" : "events on file", null));
      else tiles.push(tile("Upcoming", PC.events.err ? "!" : "…", PC.events.err || "loading"));

      /* REMINDERS — latest day's open count */
      if (reminderRows.length) {
        var rh = PC.reminders.header, iOpen = col(rh, "open_reminders");
        var latestR = reminderRows[reminderRows.length - 1];
        tiles.push(tile("Open Reminders", iOpen != null ? latestR[iOpen] : "—", "as of latest sync", null));
      } else tiles.push(tile("Open Reminders", PC.reminders.err ? "!" : "…", PC.reminders.err || "loading"));

      /* LAST SYNC — freshness of the Orion device read */
      if (deviceRows.length) {
        var dh2 = PC.device.header, iSlot2 = col(dh2, "slot_time");
        var t2 = iSlot2 != null ? ms(deviceRows[deviceRows.length - 1][iSlot2]) : null;
        tiles.push(tile("Last Synced", t2 ? ago(t2) : "—", "Orion device read", t2 && (Date.now() - t2) > 12 * 3600000 ? "watch" : "good"));
      } else tiles.push(tile("Last Synced", "…", "loading"));

      tilesWrap.innerHTML = ""; tilesWrap.appendChild(tileGrid(tiles));

      /* Messages module: daily volume, last 14 days — the trajectory JD likes */
      var msgBody;
      if (PC.messages.rows) {
        var mh2 = PC.messages.header, iT2 = col(mh2, "time"), byDay2 = {};
        msgRows.forEach(function (r) { var t = iT2 != null ? ms(r[iT2]) : null; if (t == null) return; var k = dayKey2(t); byDay2[k] = (byDay2[k] || 0) + 1; });
        var days = [], vals = [], titles = [];
        for (var i = 13; i >= 0; i--) { var dt = Date.now() - i * 86400000; var k2 = dayKey2(dt); days.push(k2); vals.push(byDay2[k2] || 0); titles.push(new Date(dt).toLocaleDateString("en-US", {month: "short", day: "numeric"}) + ": " + (byDay2[k2] || 0)); }
        msgBody = h("div", null, miniBars(vals, titles), h("div", {class: "rh-sub", style: "margin-top:6px"}, "last 14 days, " + vals.reduce(function (a, b) { return a + b; }, 0) + " total"));
      } else if (PC.messages.err) msgBody = modPlaceholder("Couldn't load messages", PC.messages.err);
      else msgBody = modPlaceholder(readingText("messages", PC.messages));

      /* Phone, day to day (Nov 29, JD: trends from the Orion data for open/close, Wi-Fi and brightness).
         One row per day, one cell per hour that has a reading. Cell colour = unlocked (open) or locked,
         its strength = screen brightness, the dot under it = Wi-Fi (teal) or cellular (amber). Each row
         ends with that day's share open, share on Wi-Fi and average brightness. Battery runs underneath. */
      var devBody;
      if (deviceRows.length) devBody = phoneDays(deviceRows, realRows(PC.network.rows));
      else if (PC.device.err) devBody = modPlaceholder("Couldn't load device status", PC.device.err);
      else devBody = modPlaceholder(readingText("device status", PC.device));

      /* Upcoming module: next few events by start time */
      var upBody;
      if (eventRows.length) {
        var eh = PC.events.header, iTitle = col(eh, "event_title"), iStart = col(eh, "start_time");
        var evRows = eventRows.slice(-8).reverse();
        upBody = h("div", {class: "cat-feed"}, evRows.map(function (r) {
          return h("div", {class: "cat-feed-item"}, h("span", {class: "cat-feed-user"}, iTitle != null ? fmtCell(r[iTitle]).slice(0, 48) : "—"), h("span", {class: "cat-feed-time"}, iStart != null ? fmtCell(r[iStart]) : ""));
        }));
      } else if (PC.events.err) upBody = modPlaceholder("Couldn't load events", PC.events.err);
      else upBody = modPlaceholder(readingText("events", PC.events));

      /* Faith folder — nested sub-section, one click in */
      var faithBody = h("div", {class: "hp-mod-ph", style: "cursor:pointer", onclick: function () { PERS.section = "faith"; paint(); }},
        h("b", null, "Faith"), h("span", null, "Sermon notes, scriptures, key points and recurring themes. Click to open →"));

      body.innerHTML = "";
      body.className = "hp-canvas-body pv2-body"; body.style.gridTemplateColumns = "0.9fr 1.45fr 1.15fr"; body.style.gridTemplateRows = "1fr 1fr";
      body.appendChild(mod("Messages", null, null, msgBody));
      body.appendChild(mod("Phone, day to day", null, h("span", {class: "pv2-sub"}, "Orion readings, last 7 days"), devBody, false));
      body.appendChild(mod("Upcoming", null, null, upBody));
      body.appendChild(heatModule(deviceRows, msgRows, photoRows));
      /* Order in the crumb bar: Faith, Job Leads, Documents, Education, Information. Job Leads is its own page (cc-jobs.js, lazy). */
      headWrap.insertBefore(persBtn("Education →", function () { api.go("education"); }), headWrap.firstChild);
      headWrap.insertBefore(persBtn("Documents →", function () { api.go("docs"); }), headWrap.firstChild);
      headWrap.insertBefore(persBtn("Job Leads →", function () { api.go("jobs"); }), headWrap.firstChild);
      headWrap.insertBefore(persBtn("Faith →", function () { PERS.section = "faith"; paint(); }), headWrap.firstChild);
      void faithBody;

      (function () {
        var eh = PC.events.header || [], iTi = col(eh, "event_title"), iSt = col(eh, "start_time"), nowT = Date.now(), nextE = null;
        eventRows.forEach(function (r) { var t = iSt != null ? ms(r[iSt]) : null; if (t && t >= nowT - 3600000 && (!nextE || t < nextE.t)) nextE = {t: t, ti: iTi != null ? fmtCell(r[iTi]) : ""}; });
        var dh3 = PC.device.header || [], iB3 = col(dh3, "battery_level"), iS3 = col(dh3, "slot_time"), lastD = deviceRows.length ? deviceRows[deviceRows.length - 1] : null;
        var b3 = lastD && iB3 != null ? numAt(lastD, iB3) : null, t3 = lastD && iS3 != null ? ms(lastD[iS3]) : null;
        var rh3 = PC.reminders.header || [], iO3 = col(rh3, "open_reminders"), rem = reminderRows.length && iO3 != null ? reminderRows[reminderRows.length - 1][iO3] : null;
        var wk = [], wl = [];
        for (var wi = 6; wi >= 0; wi--) { var wt = Date.now() - wi * 86400000; wk.push(byDay ? byDay[dayKey2(wt)] || 0 : 0); wl.push(new Date(wt).toLocaleDateString("en-US", {weekday: "narrow"})); }
        var lastMsg = null, lastPh = null;
        if (PC.messages.rows) { var iTm = col(PC.messages.header || [], "time"); msgRows.forEach(function (r) { var t = iTm != null ? ms(r[iTm]) : null; if (t && (!lastMsg || t > lastMsg)) lastMsg = t; }); }
        if (PC.photos.rows) { var iPh = col(PC.photos.header || [], "photo_time"); photoRows.forEach(function (r) { var t = iPh != null ? photoParse(r[iPh]) : null; if (t && (!lastPh || t > lastPh)) lastPh = t; }); }
        answers("Personal", [
          {w: "cal", q: "Next on the calendar", t: nextE ? nextE.t : null, a: nextE ? nextE.ti.slice(0, 60) : "Nothing coming up", sub: nextE ? whenTxt(nextE.t) : ""},
          {w: "stat", span: 1, icon: "msg", q: "Messages", a: PC.messages.rows ? String(byDay[today] || 0) : "—", sub: PC.messages.rows ? (byDay[dayKey2(Date.now() - 86400000)] || 0) + " yesterday" : ""},
          {w: "stat", span: 1, icon: "bell", q: "Reminders", a: rem != null && rem !== "" ? String(rem) : "—", sub: "reminders"},
          {w: "last", q: "Last time", items: [{l: "Message", t: lastMsg, target: 2}, {l: "Photo", t: lastPh, target: 7}, {l: "Battery read", t: t3, target: 1}]},
          {w: "bars", q: "Messages, last 7 days", values: PC.messages.rows ? wk : [], labels: wl, a: PC.messages.rows ? wk.reduce(function (x, y) { return x + y; }, 0) + " total" : "—"},
          {w: "meter", q: "Phone battery", a: b3 != null ? b3 + "%" : "—", pct: b3 || 0, sub: t3 ? "read " + ago(t3) : "", k: b3 == null ? null : b3 < 20 ? "bad" : b3 < 40 ? "warn" : "good"}
        ], CC.feedHealth(t3, 1, PC.device.err));
      })();
      if (CC.setCatSummary) {
        var sumT = PC.messages.rows ? (byDay[today] || 0) : null;
        /* Battery/upcoming only — never location or address fields here (the Wall tile is a
           glance surface, and parked_car_location etc. stay inside the Personal dashboard itself). */
        var battPct = deviceRows.length ? (function () { var ddh2 = PC.device.header, iB2 = col(ddh2, "battery_level"), v = deviceRows[deviceRows.length - 1][iB2]; return iB2 != null && v !== "" ? v + "%" : "—"; })() : "—";
        CC.setCatSummary("Personal", sumT != null ? sumT + " messages today" : "Reading Orion device data…", false, [
          {value: sumT != null ? String(sumT) : "—", label: "Messages today"},
          {value: battPct, label: "Phone battery"},
          {value: eventRows.length ? String(eventRows.length) : "—", label: "Upcoming events"}
        ]);
      }
    }
    paint();

    Object.keys(PERS_GID).forEach(function (k) {
      if (!PC[k].rows && !PC[k].err) loadSheet(PERS_SHEET, PERS_GID[k], api, PC[k], paint, 1500, k);
    });

    return page;
  };

  /* This repo is public — several tabs carry real private content the generic auto-column
     grid would otherwise render straight onto the page: Messages (text + sender), Photos
     (street-address location), and Location & Context (parked_car_location is a street
     address, confirmed against the live sheet; parked_car_notes is dropped too since it's
     unreviewed free text alongside that address). Custom column sets keep the drill-down
     to what's safe to show and drop the rest, same spirit as every other "counts and names
     only" rule in this repo. */
  function colsSkip(skip) {
    return function (header) {
      return autoColumns(header).filter(function (c, i) { return skip.indexOf(String(header[i]).toLowerCase()) < 0; });
    };
  }
  /* Dec 9 (JD): not everything is a table. Reminders, Network, Location, Device, Alarms and Events are drawn as
     widgets on one "At a glance" tab (cc-personal.js). Subscriptions stays a table, with category, frequency and
     colour. Certification Tracker is gone (it was a Clarkson staff roster). Expenses moved to Business as Business
     Expenses. The MBA funding plan is replaced by the Education page. */
  CC.views.PersonalData = infoPage(PERS_SHEET, [
    {id: "glance", label: "At a glance", gid: PERS_GID.reminders, render: "glance"},
    {id: "subs", label: "Subscriptions", gid: "1974662941", sheetId: "1HHZsMDO_QeSRGm5oJe6TxTlo1HRBnmwZzZU75TdQvFA", render: "subs"},
    {id: "messages", label: "Messages", gid: PERS_GID.messages, cols: colsSkip(["sender", "text"])},
    {id: "msgCounts", label: "Message Counts", gid: PERS_GID.msgCounts},
    {id: "msgSummaries", label: "Message Summaries", gid: PERS_GID.msgSummaries},
    {id: "notes", label: "Notes", gid: PERS_GID.notes},
    {id: "photos", label: "Photos", gid: PERS_GID.photos, cols: colsSkip(["location"])},
    {id: "music", label: "Music", gid: PERS_GID.music}
  ], "PersonalData");

  /* Nov 29 (JD): drone flight logs get a Business section (route business-data, opened from the Business page head). */
  var DRONE = {
    log2026: "1cHn4ho45cDoiSWn1rwi7fI-namUOVhIYjT7b3c_34Ao", y2017: "1yv54Trjumu81xPopQTY43x-u9QU-erxZDB3iTycNHMs",
    y2020: "1tuCeVmn-kNpicXiV-GljeEVM7_Ntt4qERs3o8k2uDbg", y2021: "1pBY-ET9iXBPA_wndHaXpUyTrlsnyp3as_TRVq-uj31Y",
    y2023: "1Q4gmhEwe0IwjcJvPSBUyeWpqjDfNn5k609c0qtC95DU", jd: "1pw3fvp_MCbrE-UFO2pjO6w6E65kCGc8Uc6Gvc2lmk18"
  };
  var BEXP = "1K7cbAiKJXZST-dWqTFbDI6BQ4-L-31GnhY-wY4eQoAM";
  CC.views.BusinessData = infoPage(DRONE.log2026, [
    /* Dec 9 (JD): Expenses moved here from Personal and is now Business Expenses (profit and loss). Private sheet, read live. */
    {id: "bexp", label: "Business Expenses", gid: "1284435507", sheetId: BEXP, render: "bexp"},
    {id: "bneed", label: "Needs Review", gid: "9101", sheetId: BEXP, render: "bneed"},
    {id: "d26", label: "Flight Log 2026", gid: "2100131996", sheetId: DRONE.log2026},
    {id: "dmini", label: "DJI Mini 5 (2026)", gid: "1292543474", sheetId: DRONE.log2026},
    {id: "dsum", label: "Stats & Summary", gid: "62553967", sheetId: DRONE.log2026},
    {id: "dmav", label: "Mavic Pro 2 (JD Meyers)", gid: "554368720", sheetId: DRONE.jd},
    {id: "dmini2", label: "Mini 5 (JD Meyers)", gid: "2022035639", sheetId: DRONE.jd},
    {id: "d23", label: "2023", gid: "813811253", sheetId: DRONE.y2023},
    {id: "d21", label: "2021", gid: "149103865", sheetId: DRONE.y2021},
    {id: "d20", label: "2020", gid: "1869932194", sheetId: DRONE.y2020},
    {id: "d17", label: "2017", gid: "1637083096", sheetId: DRONE.y2017}
  ], "BusinessData");


  /* ═══════════════════════════════════════════════════════════════════
     7. HUB CORE / ADMIN
     ═══════════════════════════════════════════════════════════════════ */
  /* Dec 4 2026 (JD): the Agents section replaces the Hub Core / Admin page and Wall tile. The lane keeps
     its name in the sheets; it now opens #agents, whose "Routines & tasks" tab holds this whole Admin view. */
  CC.catPages["Hub Core / Admin"] = "agents";

  /* Admin Data (personal Drive, COMMAND CENTER folder) is the source for routines. The Routines tab is the
     single master registry (one row per routine: A-H run state written by Muse each run, I-R the
     descriptive fields: id, category, description, frequency, feeds_hub, feeds_to, why_not_in_hub,
     runs_on, status, notes). RunLog holds per-run history. Health is computed here from last_run,
     cadence_min and last_status, so nothing has to be hand-maintained. The old Routine Guide tab is
     no longer read. Command Center Data's own Routines/RunLog tabs stay live only until each routine
     is repointed. */
  var ADMIN_DATA = "1_CstkGl_8mQStmX2r2dIZNJ29CHKFpQApFlS0kIJrxA";
  var GUIDE_GID = "320156294", ROUT_GID = "0", RUNLOG_GID = "783423352";
  var ROUT_CACHE = {rows: null, header: null, err: null, loading: false};
  var RUNLOG_CACHE = {rows: null, header: null, err: null, loading: false};
  /* Dec 3 (JD, switchboard #4): three-agent meter on the Admin landing. Usage tab rows carry a writer
     (muse = Luna, claude, argus), percent (Luna only), level (Claude: low/medium/high workload, no meter
     by JD's choice) and source (measured / estimate / not measured). */
  var USAGE_GID = "1498689954";
  var USAGE_CACHE = {rows: null, header: null, err: null, loading: false};
  var AGENTS = [
    {k: "claude", name: "Atlas", role: "Build and checks", usage: "claude-workload-log"},
    {k: "luna", name: "Luna", role: "Data pipes", usage: "usage-reading"},
    {k: "argus", name: "Argus", role: "Public side", usage: "argus-usage-report"}];
  function agentOf(v) {
    v = String(v || "").toLowerCase();
    if (/claude|atlas/.test(v)) return "claude";
    if (/argus|dots/.test(v)) return "argus";
    return "luna";
  }
  function usageRows(agent) {
    if (!USAGE_CACHE.rows) return [];
    var H = USAGE_CACHE.header, iT = colCI(H, "read_time"), iP = colCI(H, "percent"), iR = colCI(H, "reset_time"), iW = colCI(H, "writer"),
      iL = colCI(H, "level"), iS = colCI(H, "source"), iN = colCI(H, "note");
    return USAGE_CACHE.rows.map(function (r) {
      return {t: ms(r[iT]), pct: iP != null && r[iP] !== "" && r[iP] != null ? Number(r[iP]) : null, reset: iR != null ? ms(r[iR]) : null,
        who: agentOf(iW != null ? r[iW] : ""), level: iL != null ? String(r[iL] || "").toLowerCase() : "", src: iS != null ? String(r[iS] || "") : "", note: iN != null ? String(r[iN] || "") : ""};
    }).filter(function (u) { return u.t && u.who === agent; }).sort(function (a, b) { return b.t - a.t; });
  }
  var CATS = ["Business", "Social", "Finance", "Clarkson", "Uber / Taxi", "Hub Core / Admin", "Records & Files", "Personal", "Local / CENTCOM", "Health"];
  /* ADM.section: null = the Admin landing (folder picker), "routines" or "queue" once JD taps in. */
  var ADM = {cat: null, rid: null, section: null, open: {}};

  /* Task Queue: the "MOVED Task Queue" tab on Command Center Data — JD's running list of things he
     wants done, so tangents get logged instead of forgotten (see Messages log, Nov 22 2026). Same
     spreadsheet as CC_DATA below (1w9xuc3...), named directly here so this section doesn't depend on
     load order. 2026-11-26 pass: closed out 5 stale/duplicate rows on the sheet itself (Q-22, Q-34,
     Q-18, Q-20, Q-36 — superseded by work already shipped, see each row's Notes); everything still
     "Done"/"Merged" on the sheet is filtered out of this view by default so only live work shows. */
  var TQ_SHEET = "1w9xuc3IyVLkLRSyNTEVdaWlZQ54NCOVKyjW-E-xYGvY";
  var TQ_GID = "592375441";
  var TQ_CACHE = {rows: null, header: null, err: null, loading: false};
  var TQ = {q: "", f: "all", open: {}, qid: null};

  function colCI(hdr, name) {
    for (var i = 0; i < hdr.length; i++) if (String(hdr[i]).trim().toLowerCase() === name) return i;
    return null;
  }
  function eastern(t) {
    return new Date(t).toLocaleString("en-US", {timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});
  }
  function cadText(min) {
    if (!min) return "";
    if (min < 60) return "every " + min + " minutes";
    if (min === 60) return "hourly";
    if (min < 1440) return "every " + Math.round(min / 60) + " hours";
    if (min === 1440) return "daily";
    if (min === 10080) return "weekly";
    if (min >= 40000) return "monthly";
    return "every " + Math.round(min / 1440) + " days";
  }
  /* Dec 3 (JD): one set of health rules for everything: the Watchtower's. Late = last run older than the
     cadence plus max(30 min, cadence / 4). A routine with a cadence that has never reported is flagged too. */
  function admHealth(r) {
    if (/fail|error/i.test(r.status)) return {cls: "bad", text: "Failed last run"};
    if (r.cad && !r.t) return {cls: "warn", text: "Has never reported a run"};
    if (r.cad && Date.now() - r.t > (r.cad + Math.max(30, r.cad / 4)) * 60000) return {cls: "warn", text: "Late · last ran " + eastern(r.t)};
    return {cls: "good", text: r.t ? "On schedule" : "No schedule (on demand or one time)"};
  }
  /* Display name for a category (CENTCOM, not the internal "Local / CENTCOM" key the routines use). */
  function CL(c) { return (CC.catLabel && CC.catLabel[c]) || c; }
  function admRoutines() {
    if (!ROUT_CACHE.rows) return [];
    var H = ROUT_CACHE.header, ix = {};
    ["routine", "cadence_min", "last_run", "last_status", "last_output_count", "writer", "routine_id", "category", "description", "frequency",
     "tab", "module", "feeds_hub", "feeds_to", "why_not_in_hub", "runs_on", "status", "notes", "agent"].forEach(function (n) { ix[n] = colCI(H, n); });
    function g(row, n) { return ix[n] != null && row[ix[n]] != null ? String(row[ix[n]]).trim() : ""; }
    /* 2026-11-28: same hide rule as the main data API: merged, disabled, retired or done rows are left out. */
    /* Dec 1 (JD): Contacts Pro is not part of this dashboard, so its routines are left out everywhere. */
    var NOT_HERE = /contacts.?pro|north-country-circle|^daily-ten/i;
    return ROUT_CACHE.rows.filter(function (r) { return g(r, "routine") && !NOT_HERE.test([g(r, "category"), g(r, "routine_id"), g(r, "tab"), g(r, "module")].join(" ")) && ["merged", "disabled", "retired", "done"].indexOf(g(r, "status").toLowerCase()) < 0; }).map(function (r) {
      var o = {name: g(r, "routine"), id: g(r, "routine_id") || g(r, "routine").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        cat: g(r, "category") || "Unsorted", desc: g(r, "description"), freq: g(r, "frequency"), cad: Number(g(r, "cadence_min")) || 0,
        t: ms(g(r, "last_run")), status: g(r, "last_status"), outputs: g(r, "last_output_count"),
        feeds: g(r, "feeds_hub").toLowerCase(), feedsTo: g(r, "feeds_to"), whyNot: g(r, "why_not_in_hub"), runsOn: g(r, "runs_on"),
        life: g(r, "status"), notes: g(r, "notes"), agent: agentOf(g(r, "agent") || g(r, "writer"))};
      o.h = admHealth(o);
      return o;
    });
  }
  /* Nov 29 evening: the Option+Shift source check (cc-source.js) names the routines that write each
     category's data. It reads the Admin Data Routines tab once, quietly, the first time it is needed. */
  CC.routinesList = function () { return admRoutines(); };
  /* Dec 1: the rail meter jumps straight to one routine's detail sheet on the Admin page. */
  CC.admJump = function (rid) { ADM.jump = rid; if (CC.agentsTab) CC.agentsTab("admin"); else CC.go("agents"); };
  CC.routinesState = function () { return ROUT_CACHE.err ? "error" : ROUT_CACHE.rows ? "ready" : ROUT_CACHE.loading ? "loading" : "idle"; };
  CC.ensureRoutines = function (done) {
    if (ROUT_CACHE.rows || ROUT_CACHE.err || ROUT_CACHE.loading || !CC.api || !CC.api.data) return;
    loadSheet(ADMIN_DATA, ROUT_GID, CC.api, ROUT_CACHE, function () { if (done) done(); }, 300, "Routines", {quiet: true});
  };
  /* Wall v3: data-pipeline health per hub category, from the routines that feed it. On time (last
     run within 1.5 cadences, not failed) = full marks; within 3 cadences = half; later or failed = 0.
     Routines that have never run yet (scheduled) are left out. */
  CC.routineHealth = function (cat) {
    var R = admRoutines().filter(function (o) { return o.cat === cat && o.cad > 0 && o.t; });
    if (!R.length) return null;
    var now = Date.now(), score = 0, late = 0;
    R.forEach(function (o) { var age = (now - o.t) / 60000, sc = /fail|error/i.test(o.status) ? 0 : age <= o.cad * 1.5 ? 1 : age <= o.cad * 3 ? 0.5 : 0; score += sc; if (sc < 1) late++; });
    var pct = Math.round(score / R.length * 100);
    return {pct: pct, k: pct >= 80 ? "good" : pct >= 50 ? "warn" : "bad", note: (R.length - late) + " of " + R.length + " routines on time"};
  };
  function admRuns(o) {
    if (!RUNLOG_CACHE.rows) return [];
    var H = RUNLOG_CACHE.header, iN = colCI(H, "routine"), iT = colCI(H, "run_time"), iS = colCI(H, "status"), iO = colCI(H, "output_count"), iNote = colCI(H, "note"), iId = colCI(H, "routine_id");
    return RUNLOG_CACHE.rows.filter(function (r) {
      return (iId != null && r[iId] && r[iId] === o.id) || (iN != null && String(r[iN]).trim() === o.name);
    }).map(function (r) { return {t: ms(r[iT]), s: String(r[iS] || ""), n: iO != null ? r[iO] : "", note: iNote != null ? r[iNote] : ""}; })
      .sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  }
  /* Pattern: List / Index (scan and manage many records). One glass panel, grouped by hub category,
     compact rows, status strip + search + filter above, detail in a slide-over (not a new page). */
  function shortTime(t) {
    if (!t) return "never";
    var d = new Date(t), tz = {timeZone: "America/New_York"};
    var same = d.toLocaleDateString("en-US", tz) === new Date().toLocaleDateString("en-US", tz);
    return same ? d.toLocaleTimeString("en-US", {timeZone: "America/New_York", hour: "numeric", minute: "2-digit"})
                : d.toLocaleString("en-US", {timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});
  }
  /* Cadence band for colour-coding the frequency: faster cadences read cooler (cyan/indigo), daily
     green, weekly violet, monthly+ amber. Falls back to parsing the frequency text when no cadence. */
  function freqBand(o) {
    var c = o.cad;
    if (!c) { var f = (o.freq || "").toLowerCase();
      if (/30 min|hourly|every hour|every \d+ ?h/.test(f)) return "fast";
      if (/day|daily/.test(f)) return "day";
      if (/week/.test(f)) return "week";
      if (/month|drill|quarter|year/.test(f)) return "slow";
      return ""; }
    if (c <= 60) return "fast";
    if (c <= 720) return "hrs";
    if (c <= 1440) return "day";
    if (c <= 10080) return "week";
    return "slow";
  }
  /* Last-run freshness relative to how often the routine should run: on-time (green), getting old
     (amber) and past due (red), so a run drifting late shows colour before health flips to Overdue. */
  function lastBand(o) {
    if (!o.t) return "";
    var win = o.cad ? o.cad * 60000 : 86400000, r = (Date.now() - o.t) / win;
    if (r <= 0.75) return "fresh";
    if (r <= 1.5) return "ok";
    if (r <= 2) return "aging";
    return "stale";
  }
  function hubGlyph(o) {
    var m = {yes: ["✓", "Feeds the hub"], partial: ["~", "Partly feeds the hub"], no: ["✕", "Not in the hub"]}[o.feeds];
    return h("span", {class: "rt-hub " + (o.feeds || "unk"), title: m ? m[1] : "Not reviewed yet"}, m ? m[0] : "–");
  }
  /* Destination cell: which data sheet (if any) the routine's output lands in, coloured by whether
     it feeds the hub. Lets JD scan, per routine, where it goes and what still isn't wired in. */
  function destCell(o) {
    if (o.feeds === "no") return h("span", {class: "c-dest rt-dest no", title: o.whyNot || "Not in the hub"}, "not in hub");
    var txt = o.feedsTo || (o.feeds === "yes" || o.feeds === "partial" ? "hub (sheet not named)" : "not reviewed");
    return h("span", {class: "c-dest rt-dest " + (o.feeds || "unk"), title: txt}, h("i"), h("span", {class: "rt-dest-t"}, txt));
  }
  function runsIndex() {
    var idx = {};
    if (!RUNLOG_CACHE.rows) return idx;
    var H = RUNLOG_CACHE.header, iN = colCI(H, "routine"), iT = colCI(H, "run_time"), iS = colCI(H, "status"), iO = colCI(H, "output_count"), iNote = colCI(H, "note"), iId = colCI(H, "routine_id");
    RUNLOG_CACHE.rows.forEach(function (r) {
      var k = (iId != null && r[iId]) ? String(r[iId]).trim() : (iN != null ? String(r[iN]).trim() : "");
      if (!k) return;
      (idx[k] = idx[k] || []).push({t: iT != null ? ms(r[iT]) : null, s: String(r[iS] || ""), n: iO != null ? r[iO] : "", note: iNote != null ? r[iNote] : ""});
    });
    Object.keys(idx).forEach(function (k) { idx[k].sort(function (a, b) { return (b.t || 0) - (a.t || 0); }); });
    return idx;
  }

  /* Task Queue rows. Status values on the sheet: Ready/Open/Awaiting JD/Blocked (live work),
     Parked (deliberately deferred — not noise, just not now), Done/Merged (closed out, hidden by
     default). Priority is JD's own "1 Now"/"2 Next"/"3 Later" text; Rank is his manual sort order
     within that. */
  function tqPriBand(p) {
    if (/^1/.test(p || "")) return "now";
    if (/^2/.test(p || "")) return "next";
    return "later";
  }
  function tqStatusCls(s) {
    s = (s || "").toLowerCase();
    if (s === "done" || s === "merged") return "good";
    if (s === "blocked") return "bad";
    if (s === "awaiting jd") return "warn";
    if (s === "parked") return "parked";
    return "open";
  }
  function tqTasks() {
    if (!TQ_CACHE.rows) return [];
    var H = TQ_CACHE.header, ix = {};
    ["id", "task", "area", "priority", "status", "added", "source", "notes", "owner", "track", "rank", "next action", "unlocks", "blocked by", "updated"]
      .forEach(function (n) { ix[n] = colCI(H, n); });
    function g(row, n) { return ix[n] != null && row[ix[n]] != null ? String(row[ix[n]]).trim() : ""; }
    return TQ_CACHE.rows.filter(function (r) { return g(r, "task"); }).map(function (r) {
      return {
        id: g(r, "id"), task: g(r, "task"), area: g(r, "area") || "Other", pri: g(r, "priority"),
        status: g(r, "status") || "Open", added: g(r, "added"), source: g(r, "source"), notes: g(r, "notes"),
        owner: g(r, "owner"), track: g(r, "track"), rank: Number(g(r, "rank")) || 999,
        next: g(r, "next action"), unlocks: g(r, "unlocks"), blockedBy: g(r, "blocked by"), updated: g(r, "updated")
      };
    }).sort(function (a, b) { return a.rank - b.rank; });
  }

  CC.views.HubCoreAdmin = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas rt-page"});
    page.appendChild(catHead("Hub Core / Admin", "admin", api));

    /* ───── landing: two folders, nothing else. Routines used to open straight into the routine
       list; now Admin opens here and you tap in. ───── */
    var landing = h("div", {class: "adm-landing", hidden: true});
    var routinesWrap = h("div", {class: "rt-page-inner", hidden: true});
    var queueWrap = h("div", {class: "rt-page-inner", hidden: true});
    page.appendChild(landing); page.appendChild(routinesWrap); page.appendChild(queueWrap);

    function folderBack(title) {
      return h("div", {class: "adm-folder-head"},
        h("button", {type: "button", class: "adm-back", onclick: function () { showSection(null); }}, "‹ Overview"),
        h("span", {class: "adm-folder-t"}, title));
    }

    var bar = h("div", {class: "rt-bar"});
    var panel = h("div", {class: "rt-panel"});
    var sheet = h("aside", {class: "rt-sheet rt-portal", "aria-hidden": "true"});
    var scrim = h("div", {class: "rt-scrim rt-portal"});
    routinesWrap.appendChild(folderBack("Routines"));
    routinesWrap.appendChild(bar); routinesWrap.appendChild(panel);

    var tqBar = h("div", {class: "rt-bar"});
    var tqPanel = h("div", {class: "rt-panel"});
    var tqSheet = h("aside", {class: "rt-sheet rt-portal", "aria-hidden": "true"});
    var tqScrim = h("div", {class: "rt-scrim rt-portal"});
    queueWrap.appendChild(folderBack("Task Queue"));
    queueWrap.appendChild(tqBar); queueWrap.appendChild(tqPanel);

    /* Portal both detail drawers + scrims to <body> so they escape #app's stacking context and layer
       above the sticky top bar and rail. Clear any stale portal, and tear these down when the Admin
       view is unmounted (navigating away) so an open drawer never bleeds onto another page. */
    Array.prototype.forEach.call(document.querySelectorAll(".rt-portal"), function (e) { e.remove(); });
    document.body.appendChild(scrim); document.body.appendChild(sheet);
    document.body.appendChild(tqScrim); document.body.appendChild(tqSheet);
    ADM.q = ADM.q || ""; ADM.f = ADM.f || "all"; ADM.open = ADM.open || {};
    TQ.q = TQ.q || ""; TQ.f = TQ.f || "all"; TQ.open = TQ.open || {};
    ADM.section = null; // land on the folder picker every time Admin is opened fresh
    var idxCache = {n: -1, v: {}};
    function runsFor(o) {
      var n = RUNLOG_CACHE.rows ? RUNLOG_CACHE.rows.length : 0;
      if (idxCache.n !== n) idxCache = {n: n, v: runsIndex()};
      return idxCache.v[o.id] || idxCache.v[o.name] || [];
    }
    function close() { ADM.rid = null; paintSheet(); }
    function onKey(e) {
      if (e.key !== "Escape" || !page.isConnected) return;
      if (ADM.rid) close();
      if (TQ.qid) closeTq();
    }
    scrim.addEventListener("click", close);
    tqScrim.addEventListener("click", function () { closeTq(); });
    document.addEventListener("keydown", onKey);
    var teardown = new MutationObserver(function () {
      if (!page.isConnected) {
        scrim.remove(); sheet.remove(); tqScrim.remove(); tqSheet.remove();
        document.removeEventListener("keydown", onKey); teardown.disconnect();
      }
    });
    teardown.observe(document.documentElement, {childList: true, subtree: true});

    function showSection(s) {
      ADM.section = s;
      landing.hidden = !!s;
      routinesWrap.hidden = s !== "routines";
      queueWrap.hidden = s !== "queue";
      if (s === "routines") paint();
      else if (s === "queue") paintTq();
      else paintLanding();
    }

    function paintLanding() {
      landing.innerHTML = "";
      var R = admRoutines(), T = tqTasks().filter(function (o) { return tqStatusCls(o.status) !== "good" && !/archiv|cancel|won.?t/i.test(o.status); });
      reportAdmin(R);
      /* Admin v2 (Nov 28, JD): open straight to one dashboard with the most important facts of both
         layers. Routines on the left, Task Queue on the right; each has a link into its full list. */
      var good = R.filter(function (x) { return x.h.cls === "good"; }), warn = R.filter(function (x) { return x.h.cls === "warn"; }), bad = R.filter(function (x) { return x.h.cls === "bad"; });
      var attn = bad.concat(warn).sort(function (x, y) { return (x.t || 0) - (y.t || 0); });
      var recent = R.filter(function (x) { return x.t; }).sort(function (x, y) { return y.t - x.t; });
      var day = R.filter(function (x) { return x.t && Date.now() - x.t < 86400000; }).length;
      function seg(n, cls, label) { return n ? h("i", {class: "adm2-seg " + cls, style: "flex:" + n, title: n + " " + label}) : null; }
      function breakdown(title, all, flagged) {
        var c = {}, f = {}; all.forEach(function (k) { c[k] = (c[k] || 0) + 1; }); flagged.forEach(function (k) { f[k] = (f[k] || 0) + 1; });
        var ks = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; }).slice(0, 8), mx = Math.max.apply(null, ks.map(function (k) { return c[k]; }).concat([1]));
        return h("div", {class: "adm2-bd"}, h("h4", null, title), h("div", {class: "adm2-bdg"}, ks.map(function (k) {
          return h("div", {class: "adm2-bdr"}, h("span", null, k), h("div", {class: "adm2-bdt"}, h("u", {style: "width:" + (c[k] / mx * 100) + "%"}), f[k] ? h("em", {style: "width:" + (f[k] / mx * 100) + "%"}) : null), h("b", null, String(c[k])));
        })));
      }
      function kpi(v, l, cls) { return h("div", {class: "adm2-kpi" + (cls ? " " + cls : "")}, h("b", null, v), h("span", null, l)); }
      function row(main, sub, right, cls) { return h("div", {class: "adm2-row" + (cls ? " " + cls : "")}, h("i", {class: "adm2-dot"}), h("div", {class: "adm2-rm"}, h("b", null, main), sub ? h("small", null, sub) : null), right ? h("span", {class: "adm2-rr"}, right) : null); }
      var rPanel = h("section", {class: "adm2-panel"},
        h("div", {class: "adm2-ph"}, h("h3", null, "Routines"), h("button", {type: "button", class: "hp-next", onclick: function () { showSection("routines"); }}, "All " + (R.length || "") + " routines →")),
        R.length ? h("div", {class: "adm2-body"},
          h("div", {class: "adm2-kpis"}, kpi(good.length + " / " + R.length, "healthy", "good"), kpi(String(warn.length), "overdue", warn.length ? "warn" : ""), kpi(String(bad.length), "failed", bad.length ? "bad" : ""), kpi(String(day), "ran in 24 h")),
          h("div", {class: "adm2-bar"}, seg(good.length, "good", "healthy"), seg(warn.length, "warn", "overdue"), seg(bad.length, "bad", "failed")),
          h("div", {class: "adm2-cols"},
            h("div", {class: "adm2-list"}, h("h4", null, "Needs attention"), attn.length ? attn.slice(0, 7).map(function (x) { return row(x.name, x.h.text, CL(x.cat), x.h.cls); }) : h("div", {class: "adm2-empty"}, "Everything is on schedule.")),
            h("div", {class: "adm2-list"}, h("h4", null, "Last runs"), recent.slice(0, 7).map(function (x) { return row(x.name, CL(x.cat) + (x.status ? " · " + x.status : ""), ago(x.t), x.h.cls); }))),
          breakdown("Routines by category", R.map(function (x) { return CL(x.cat); }), R.filter(function (x) { return x.h.cls !== "good"; }).map(function (x) { return CL(x.cat); })))
          : h("div", {class: "hp-mod-ph"}, h("b", null, ROUT_CACHE.err ? "Couldn't load routines" : "Loading routines…"), ROUT_CACHE.err ? h("span", null, ROUT_CACHE.err) : null));
      var bands = {now: [], next: [], later: []}; T.forEach(function (o) { bands[tqPriBand(o.pri)].push(o); });
      var blocked = T.filter(function (o) { return tqStatusCls(o.status) === "bad"; }), awaiting = T.filter(function (o) { return tqStatusCls(o.status) === "warn"; });
      var tPanel = h("section", {class: "adm2-panel"},
        h("div", {class: "adm2-ph"}, h("h3", null, "Task Queue"), h("button", {type: "button", class: "hp-next", onclick: function () { showSection("queue"); }}, "Full queue →")),
        TQ_CACHE.rows ? h("div", {class: "adm2-body"},
          h("div", {class: "adm2-kpis"}, kpi(String(T.length), "open"), kpi(String(bands.now.length), "priority 1", bands.now.length ? "warn" : ""), kpi(String(awaiting.length), "awaiting you", awaiting.length ? "warn" : ""), kpi(String(blocked.length), "blocked", blocked.length ? "bad" : "")),
          h("div", {class: "adm2-bar"}, seg(bands.now.length, "bad", "priority 1"), seg(bands.next.length, "warn", "priority 2"), seg(bands.later.length, "muted", "later")),
          h("div", {class: "adm2-cols"},
            h("div", {class: "adm2-list"}, h("h4", null, "Up next"), bands.now.concat(bands.next).slice(0, 7).map(function (o) { return row(o.task, [o.area, o.owner, o.status].filter(Boolean).join(" · "), o.pri ? "P" + String(o.pri).charAt(0) : "", tqStatusCls(o.status)); })),
            h("div", {class: "adm2-list"}, h("h4", null, "Blocked or waiting on you"), blocked.concat(awaiting).length ? blocked.concat(awaiting).slice(0, 7).map(function (o) { return row(o.task, o.blockedBy ? "blocked by " + o.blockedBy : o.next || o.status, o.owner, tqStatusCls(o.status)); }) : h("div", {class: "adm2-empty"}, "Nothing blocked."))),
          breakdown("Open tasks by area", T.map(function (o) { return o.area; }), bands.now.map(function (o) { return o.area; })))
          : h("div", {class: "hp-mod-ph"}, h("b", null, TQ_CACHE.err ? "Couldn't load the task queue" : "Loading the task queue…"), TQ_CACHE.err ? h("span", null, TQ_CACHE.err) : null));
      landing.className = "adm2";
      landing.appendChild(agentsPanel(R));
      landing.appendChild(rPanel); landing.appendChild(tPanel);
    }

    /* Three columns, one per agent. Top: that agent's usage. Below: its routines, the usage report pinned
       first so a missed report can't hide. Header turns amber after 1 h without a report, red after 2 h
       (Luna and Argus; Claude logs a workload level per work session instead, so it never goes stale). */
    function agentsPanel(R) {
      var wrap = h("section", {class: "adm-agents"});
      AGENTS.forEach(function (a) {
        var mine = R.filter(function (x) { return x.agent === a.k; });
        var U = usageRows(a.k), last = U[0], stale = "";
        if (a.k !== "claude") {
          var age = last ? Date.now() - last.t : Infinity;
          stale = age > 7200000 ? "bad" : age > 3600000 ? "warn" : "";
        }
        var meter;
        if (a.k === "claude") {
          var day = new Date().toLocaleDateString("en-US", {timeZone: "America/New_York"}), rank = {low: 1, medium: 2, high: 3}, lv = 0;
          U.forEach(function (u) { if (new Date(u.t).toLocaleDateString("en-US", {timeZone: "America/New_York"}) === day) lv = Math.max(lv, rank[u.level] || 0); });
          meter = h("div", {class: "adm-ag-meter"},
            h("div", {class: "adm-ag-steps"}, [1, 2, 3].map(function (n) { return h("i", {class: n <= lv ? "on l" + lv : ""}); })),
            h("span", {class: "adm-ag-cap"}, "Workload today: " + (["none logged", "low", "medium", "high"][lv])));
        } else if (last && last.pct != null && !isNaN(last.pct)) {
          var pc = Math.max(0, Math.min(100, last.pct));
          meter = h("div", {class: "adm-ag-meter"},
            h("div", {class: "adm-ag-bar"}, h("u", {class: pc >= 85 ? "bad" : pc >= 65 ? "warn" : "", style: "width:" + pc + "%"})),
            h("span", {class: "adm-ag-cap"}, pc + "% of weekly limit" + (last.reset && last.reset > Date.now() ? " · resets " + relDays(last.reset) : "")));
        } else {
          meter = h("div", {class: "adm-ag-meter"},
            h("div", {class: "adm-ag-bar empty"}),
            h("span", {class: "adm-ag-cap"}, last ? "Usage not measured" + (last.note ? " · " + last.note : "") : "No usage report yet"));
        }
        var pin = mine.filter(function (x) { return x.id === a.usage; });
        var rest = mine.filter(function (x) { return x.id !== a.usage; }).sort(function (x, y) {
          var o = {bad: 0, warn: 1, good: 2}; return (o[x.h.cls] - o[y.h.cls]) || x.name.localeCompare(y.name); });
        var shown = rest.slice(0, 4), more = rest.length - shown.length;
        function li(x, pinned) {
          return h("div", {class: "adm-ag-row " + x.h.cls + (pinned ? " pin" : ""), title: x.h.text, onclick: function () { CC.admJump(x.id); }},
            h("i", {class: "adm-ag-ring"}), h("b", null, x.name), h("span", null, pinned ? "pinned" : cadText(x.cad) || x.freq));
        }
        var good = mine.filter(function (x) { return x.h.cls === "good"; }).length, warn = mine.filter(function (x) { return x.h.cls === "warn"; }).length, bad = mine.filter(function (x) { return x.h.cls === "bad"; }).length;
        wrap.appendChild(h("div", {class: "adm-ag" + (stale ? " " + stale : "")},
          h("div", {class: "adm-ag-head"}, h("h3", null, a.name), h("small", null, a.role),
            h("span", {class: "adm-ag-age"}, a.k === "claude" ? (last ? "logged " + ago(last.t) : "") : last ? "report " + ago(last.t) : "no report")),
          meter,
          h("div", {class: "adm-ag-list"}, pin.map(function (x) { return li(x, true); }), shown.map(function (x) { return li(x); }),
            more > 0 ? h("button", {type: "button", class: "adm-ag-more", onclick: function () { ADM.q = ""; ADM.f = "all"; showSection("routines"); }}, "+" + more + " more") : null,
            !mine.length ? h("div", {class: "adm2-empty"}, ROUT_CACHE.rows ? "No routines yet." : "Loading…") : null),
          h("div", {class: "adm-ag-foot"}, h("div", {class: "adm2-bar"}, good ? h("i", {class: "adm2-seg good", style: "flex:" + good}) : null, warn ? h("i", {class: "adm2-seg warn", style: "flex:" + warn}) : null, bad ? h("i", {class: "adm2-seg bad", style: "flex:" + bad}) : null),
            h("span", null, good + " healthy" + (warn ? " · " + warn + " overdue" : "") + (bad ? " · " + bad + " failed" : "")))));
      });
      return wrap;
    }

    function paintBar(R) {
      bar.innerHTML = "";
      var attn = R.filter(function (x) { return x.h.cls !== "good"; });
      bar.appendChild(h("button", {type: "button", class: "rt-verdict " + (attn.length ? (attn.some(function (x) { return x.h.cls === "bad"; }) ? "bad" : "warn") : "good"),
        onclick: function () { ADM.f = attn.length ? "attn" : "all"; paint(); }}, h("i"), attn.length ? attn.length + " need attention" : "All healthy"));
      if (!ADM.pulled && R.length) ADM.pulled = Date.now();
      bar.appendChild(h("span", {class: "rt-meta"}, R.length ? R.length + " routines · pulled " + shortTime(ADM.pulled) : ""));
      bar.appendChild(h("span", {class: "rt-gap"}));
      var q = h("input", {type: "search", class: "rt-search", placeholder: "Search routines", "aria-label": "Search routines", value: ADM.q});
      q.addEventListener("input", function () { ADM.q = q.value; paintPanel(R); });
      bar.appendChild(q);
      var seg = h("div", {class: "rt-seg", role: "group", "aria-label": "Filter"}, [["all", "All"], ["attn", "Needs attention"], ["nohub", "Not in hub"]].map(function (f) {
        return h("button", {type: "button", class: ADM.f === f[0] ? "on" : "", "aria-pressed": ADM.f === f[0] ? "true" : "false", onclick: function () { ADM.f = f[0]; paint(); }}, f[1]);
      }));
      bar.appendChild(seg);
    }

    function paintPanel(R) {
      panel.innerHTML = "";
      if (!R.length) {
        panel.appendChild(ROUT_CACHE.err
          ? h("div", {class: "hp-mod-ph"}, h("b", null, "Couldn't load routines"), h("span", null, ROUT_CACHE.err),
              h("button", {type: "button", class: "adm-retry", onclick: function () { ROUT_CACHE.err = null; ROUT_CACHE.rows = null; paint(); loadSheet(ADMIN_DATA, ROUT_GID, api, ROUT_CACHE, paint, 300, "Routines"); }}, "Try again"))
          : h("div", {class: "rt-skel"}, [1, 2, 3, 4, 5, 6, 7, 8].map(function () { return h("div", {class: "rt-skrow"}); })));
        return;
      }
      var q = ADM.q.trim().toLowerCase();
      var rows = R.filter(function (o) {
        if (ADM.f === "attn" && o.h.cls === "good") return false;
        if (ADM.f === "nohub" && !(o.feeds === "no" || o.feeds === "partial")) return false;
        return !q || (o.name + " " + o.cat + " " + o.desc).toLowerCase().indexOf(q) >= 0;
      });
      var groups = {};
      rows.forEach(function (o) { (groups[o.cat] = groups[o.cat] || []).push(o); });
      /* 2026-11-26, JD's call: every group starts collapsed — no auto-opening groups with attention
         items. ADM.open only gets set by an explicit click, so it stays collapsed across repaints
         until JD opens it himself. */
      var order = CATS.concat(Object.keys(groups).filter(function (c) { return CATS.indexOf(c) < 0; })).filter(function (c) { return groups[c]; });
      var head = h("div", {class: "rt-row rt-head", role: "row"},
        h("span", {class: "c-name"}, "Routine"),
        h("span", {class: "c-desc"}, "What it does"),
        h("span", {class: "c-every"}, "Every"),
        h("span", {class: "c-last"}, "Last run"),
        h("span", {class: "c-runs"}, "Runs"),
        h("span", {class: "c-health"}, "Health"),
        h("span", {class: "c-dest"}, "Feeds →"));
      panel.appendChild(head);
      var scroll = h("div", {class: "rt-scroll"});
      if (!order.length) scroll.appendChild(h("div", {class: "hp-mod-ph"}, h("b", null, "No routines match"), h("button", {type: "button", class: "adm-retry", onclick: function () { ADM.q = ""; ADM.f = "all"; paint(); }}, "Clear filters")));
      order.forEach(function (c) {
        var g = groups[c].slice().sort(function (a, b) { return ({bad: 0, warn: 1, good: 2})[a.h.cls] - ({bad: 0, warn: 1, good: 2})[b.h.cls] || a.name.localeCompare(b.name); });
        var open = q || ADM.f !== "all" ? true : !!ADM.open[c], att = g.filter(function (x) { return x.h.cls !== "good"; }).length, last = 0;
        g.forEach(function (x) { if (x.t > last) last = x.t; });
        scroll.appendChild(h("button", {type: "button", class: "rt-grp", "aria-expanded": open ? "true" : "false", onclick: function () { ADM.open[c] = !open; paintPanel(R); }},
          h("span", {class: "rt-chev" + (open ? " open" : "")}, "›"), h("b", null, CL(c)), h("span", {class: "rt-cnt"}, g.length),
          h("span", {class: "rt-seg3"}, g.map(function (x) { return h("i", {class: x.h.cls}); })),
          h("span", {class: "rt-gmeta"}, att ? att + " need attention" : "healthy" + (last ? " · last " + shortTime(last) : ""))));
        if (open) g.forEach(function (o) {
          var runs = runsFor(o).slice(0, 12).reverse();
          scroll.appendChild(h("button", {type: "button", class: "rt-row rt-item" + (ADM.rid === o.id ? " sel" : ""), role: "row", onclick: function () { ADM.rid = o.id; paintSheet(); paintPanel(R); }},
            h("span", {class: "c-name"}, o.name),
            h("span", {class: "c-desc", title: o.desc || ""}, o.desc || "—"),
            h("span", {class: "c-every fq fq-" + freqBand(o)}, o.freq || cadText(o.cad)),
            h("span", {class: "c-last lr-" + (lastBand(o) || "na")}, shortTime(o.t)),
            h("span", {class: "c-runs"}, h("span", {class: "rt-strip"}, runs.map(function (r) { return h("i", {class: /fail|error/i.test(r.s) ? "bad" : "good"}); }))),
            h("span", {class: "c-health rt-health " + o.h.cls}, h("i"), o.h.cls === "good" ? (/^Scheduled/.test(o.h.text) ? "Scheduled" : "Healthy") : o.h.cls === "bad" ? "Failed" : /^Never/.test(o.h.text) ? "Never run" : "Overdue"),
            destCell(o)));
        });
      });
      panel.appendChild(scroll);
    }

    function paintSheet() {
      var R = admRoutines(), o = ADM.rid ? R.filter(function (x) { return x.id === ADM.rid; })[0] : null;
      sheet.innerHTML = ""; sheet.classList.toggle("open", !!o); scrim.classList.toggle("open", !!o); sheet.setAttribute("aria-hidden", o ? "false" : "true");
      if (!o) return;
      var runs = runsFor(o).slice(0, 10), next = o.t && o.cad ? o.t + o.cad * 60000 : null;
      var rowNum = ROUT_CACHE.rows.findIndex(function (r) { return String(r[0]).trim() === o.name; }) + 2;
      var kv = function (k, v) { return v ? h("div", {class: "adm-kv"}, h("span", null, k), h("b", null, v)) : null; };
      var closeBtn = h("button", {type: "button", class: "rt-x", "aria-label": "Close", title: "Close (Esc)", onclick: close}, "✕");
      sheet.appendChild(h("header", null, h("div", null, h("small", null, CL(o.cat)), h("h3", null, o.name)), closeBtn));
      sheet.appendChild(h("div", {class: "rt-sbody"},
        o.desc ? h("p", {class: "adm-desc"}, o.desc) : null,
        h("div", {class: "rt-health lg " + o.h.cls}, h("i"), o.h.text, o.life && o.life !== "active" ? h("em", null, " · " + o.life) : null),
        h("div", {class: "adm-kvs"},
          kv("Last ran", o.t ? eastern(o.t) : "never"),
          kv("Next expected", next ? (next < Date.now() ? "due now" : eastern(next)) : ""),
          kv("Result", o.status ? o.status + (o.outputs !== "" ? " · " + o.outputs + " out" : "") : ""),
          kv("Feeds", o.feeds === "no" ? "Not in the hub" : o.feedsTo),
          kv("Why not in hub", o.whyNot),
          kv("Runs on", o.runsOn),
          kv("Notes", o.notes)),
        h("h4", null, "Recent runs"),
        runs.length ? runs.map(function (r) { return h("div", {class: "adm-run"}, h("span", {class: "rt-health " + (/fail|error/i.test(r.s) ? "bad" : "good")}, h("i"), r.s || "—"), h("b", null, r.t ? eastern(r.t) : "?"), h("small", null, (r.note || (r.n !== "" ? r.n + " out" : "")))); })
          : h("div", {class: "rt-none"}, RUNLOG_CACHE.rows ? "No runs logged" : "Loading history"),
        h("a", {class: "rt-open", href: "https://docs.google.com/spreadsheets/d/" + ADMIN_DATA + "/edit#gid=" + ROUT_GID + (rowNum > 1 ? "&range=A" + rowNum : ""), target: "_blank", rel: "noopener"}, "Open in Google Sheets")));
      closeBtn.focus({preventScroll: true});
    }

    function reportAdmin(R) {
      if (R.length) {
        var recent = R.filter(function (x) { return x.t; }).sort(function (a, b) { return b.t - a.t; }).slice(0, 5);
        var okN = R.filter(function (x) { return x.h.cls === "good"; }).length;
        var openT = tqTasks().filter(function (o) { return tqStatusCls(o.status) !== "good" && !/archiv|cancel|won.?t/i.test(o.status); }).length;
        answers("Hub Core / Admin", [
          {w: "stat", span: 1, icon: "check", q: "Healthy", a: okN + " / " + R.length, sub: Math.round(okN / R.length * 100) + "% on schedule", k: okN / R.length >= 0.85 ? "good" : "warn"},
          {w: "stat", span: 1, icon: "alert", q: "Needs you", a: String(R.length - okN), sub: openT + " open tasks", k: R.length - okN ? "warn" : "good"},
          {w: "list", rows: 2, q: "Last routines run", list: recent.map(function (x) {
            return {a: x.name, sub: ago(x.t) + (x.status ? " · " + x.status : ""), k: /fail|error/i.test(x.status) ? "bad" : x.h.cls === "good" ? "good" : "warn"};
          })}
        ], {pct: Math.round(okN / R.length * 100), k: okN / R.length >= 0.85 ? "good" : okN / R.length >= 0.6 ? "warn" : "bad", note: okN + " of " + R.length + " routines healthy"});
      }
    }
    function paint() {
      var R = admRoutines();
      paintBar(R); paintPanel(R); paintSheet();
      reportAdmin(R);
      if (CC.setCatSummary && R.length) {
        var gd = R.filter(function (x) { return x.h.cls === "good"; }).length, na = R.length - gd;
        var failed = R.filter(function (x) { return x.h.cls === "bad"; }).length;
        CC.setCatSummary("Hub Core / Admin", gd + "/" + R.length + " routines healthy" + (na ? " · " + na + " need attention" : ""), na > 0, [
          {value: gd + "/" + R.length, label: "Routines healthy"},
          {value: String(failed), label: "Failed"},
          {value: String(na), label: "Need attention"}
        ]);
      }
    }

    /* ───── Task Queue folder: same List/Index pattern as Routines, reading the "MOVED Task Queue"
       tab. Columns are repurposed onto the same 7-slot rt-row grid so it reads consistently and
       needs no new responsive CSS: Task | Area · Owner | Priority | Updated | Owner | Status | Next
       action. ───── */
    function closeTq() { TQ.qid = null; paintTqSheet(); }
    function tqRowsFiltered(T) {
      var q = TQ.q.trim().toLowerCase();
      return T.filter(function (o) {
        var cls = tqStatusCls(o.status);
        if (TQ.f === "done") { if (cls !== "good") return false; }
        else {
          if (cls === "good") return false;
          if (TQ.f === "now" && tqPriBand(o.pri) !== "now") return false;
          if (TQ.f === "parked" && cls !== "parked") return false;
        }
        return !q || (o.task + " " + o.area + " " + o.notes + " " + o.next).toLowerCase().indexOf(q) >= 0;
      });
    }
    function paintTqBar(T) {
      tqBar.innerHTML = "";
      var live = T.filter(function (o) { return tqStatusCls(o.status) !== "good"; });
      var now = live.filter(function (o) { return tqPriBand(o.pri) === "now"; });
      tqBar.appendChild(h("button", {type: "button", class: "rt-verdict " + (now.length ? "warn" : "good"),
        onclick: function () { TQ.f = now.length ? "now" : "all"; paintTq(); }}, h("i"), now.length ? now.length + " priority 1" : "Nothing urgent"));
      if (!TQ.pulled && T.length) TQ.pulled = Date.now();
      tqBar.appendChild(h("span", {class: "rt-meta"}, T.length ? live.length + " open · pulled " + shortTime(TQ.pulled) : ""));
      tqBar.appendChild(h("span", {class: "rt-gap"}));
      var q = h("input", {type: "search", class: "rt-search", placeholder: "Search tasks", "aria-label": "Search tasks", value: TQ.q});
      q.addEventListener("input", function () { TQ.q = q.value; paintTqPanel(T); });
      tqBar.appendChild(q);
      var seg = h("div", {class: "rt-seg", role: "group", "aria-label": "Filter"}, [["all", "Open"], ["now", "Priority 1"], ["parked", "Parked"], ["done", "Done"]].map(function (f) {
        return h("button", {type: "button", class: TQ.f === f[0] ? "on" : "", "aria-pressed": TQ.f === f[0] ? "true" : "false", onclick: function () { TQ.f = f[0]; paintTq(); }}, f[1]);
      }));
      tqBar.appendChild(seg);
    }
    function paintTqPanel(T) {
      tqPanel.innerHTML = "";
      if (!T.length) {
        tqPanel.appendChild(TQ_CACHE.err
          ? h("div", {class: "hp-mod-ph"}, h("b", null, "Couldn't load the task queue"), h("span", null, TQ_CACHE.err),
              h("button", {type: "button", class: "adm-retry", onclick: function () { TQ_CACHE.err = null; TQ_CACHE.rows = null; paintTq(); loadSheet(TQ_SHEET, TQ_GID, api, TQ_CACHE, onDataChange, 500, "Task Queue"); }}, "Try again"))
          : h("div", {class: "rt-skel"}, [1, 2, 3, 4, 5, 6].map(function () { return h("div", {class: "rt-skrow"}); })));
        return;
      }
      var rows = tqRowsFiltered(T);
      var groups = {};
      rows.forEach(function (o) { (groups[o.area] = groups[o.area] || []).push(o); });
      var order = Object.keys(groups).sort(function (a, b) { return groups[b].length - groups[a].length; });
      var head = h("div", {class: "rt-row rt-head", role: "row"},
        h("span", {class: "c-name"}, "Task"),
        h("span", {class: "c-desc"}, "Next action"),
        h("span", {class: "c-every"}, "Priority"),
        h("span", {class: "c-last"}, "Updated"),
        h("span", {class: "c-runs"}, "Owner"),
        h("span", {class: "c-health"}, "Status"),
        h("span", {class: "c-dest"}, "Blocked by"));
      tqPanel.appendChild(head);
      var scroll = h("div", {class: "rt-scroll"});
      if (!order.length) scroll.appendChild(h("div", {class: "hp-mod-ph"}, h("b", null, "Nothing matches"), h("button", {type: "button", class: "adm-retry", onclick: function () { TQ.q = ""; TQ.f = "all"; paintTq(); }}, "Clear filters")));
      var priFq = {now: "fast", next: "week", later: "slow"};
      order.forEach(function (c) {
        var g = groups[c].slice().sort(function (a, b) { return a.rank - b.rank; });
        var open = TQ.q || TQ.f !== "all" ? true : !!TQ.open[c];
        scroll.appendChild(h("button", {type: "button", class: "rt-grp", "aria-expanded": open ? "true" : "false", onclick: function () { TQ.open[c] = !open; paintTqPanel(T); }},
          h("span", {class: "rt-chev" + (open ? " open" : "")}, "›"), h("b", null, c), h("span", {class: "rt-cnt"}, g.length)));
        if (open) g.forEach(function (o) {
          var cls = tqStatusCls(o.status);
          scroll.appendChild(h("button", {type: "button", class: "rt-row rt-item" + (TQ.qid === o.id ? " sel" : ""), role: "row", onclick: function () { TQ.qid = o.id; paintTqSheet(); paintTqPanel(T); }},
            h("span", {class: "c-name"}, o.task),
            h("span", {class: "c-desc", title: o.next || ""}, o.next || "—"),
            h("span", {class: "c-every fq fq-" + (priFq[tqPriBand(o.pri)] || "slow")}, o.pri || "—"),
            h("span", {class: "c-last"}, o.updated || o.added || "—"),
            h("span", {class: "c-runs"}, o.owner || "—"),
            h("span", {class: "c-health rt-health " + cls}, h("i"), o.status),
            h("span", {class: "c-dest", title: o.blockedBy || ""}, o.blockedBy || "—")));
        });
      });
      tqPanel.appendChild(scroll);
    }
    function paintTqSheet() {
      var T = tqTasks(), o = TQ.qid ? T.filter(function (x) { return x.id === TQ.qid; })[0] : null;
      tqSheet.innerHTML = ""; tqSheet.classList.toggle("open", !!o); tqScrim.classList.toggle("open", !!o); tqSheet.setAttribute("aria-hidden", o ? "false" : "true");
      if (!o) return;
      var rowNum = TQ_CACHE.rows.findIndex(function (r) { return String(r[0]).trim() === o.id; }) + 2;
      var kv = function (k, v) { return v ? h("div", {class: "adm-kv"}, h("span", null, k), h("b", null, v)) : null; };
      var closeBtn = h("button", {type: "button", class: "rt-x", "aria-label": "Close", title: "Close (Esc)", onclick: closeTq}, "✕");
      tqSheet.appendChild(h("header", null, h("div", null, h("small", null, o.area + (o.id ? " · " + o.id : "")), h("h3", null, o.task)), closeBtn));
      tqSheet.appendChild(h("div", {class: "rt-sbody"},
        h("div", {class: "rt-health lg " + tqStatusCls(o.status)}, h("i"), o.status),
        h("div", {class: "adm-kvs"},
          kv("Priority", o.pri), kv("Owner", o.owner), kv("Track", o.track),
          kv("Next action", o.next), kv("Unlocks", o.unlocks), kv("Blocked by", o.blockedBy),
          kv("Added", o.added), kv("Updated", o.updated), kv("Source", o.source)),
        o.notes ? [h("h4", null, "Notes"), h("p", {class: "adm-desc"}, o.notes)] : null,
        h("a", {class: "rt-open", href: "https://docs.google.com/spreadsheets/d/" + TQ_SHEET + "/edit#gid=" + TQ_GID + (rowNum > 1 ? "&range=A" + rowNum : ""), target: "_blank", rel: "noopener"}, "Open in Google Sheets")));
      closeBtn.focus({preventScroll: true});
    }
    function paintTq() {
      var T = tqTasks();
      paintTqBar(T); paintTqPanel(T); paintTqSheet();
    }

    function onDataChange() {
      if (ADM.section === "routines") paint();
      else if (ADM.section === "queue") paintTq();
      else paintLanding();
    }

    showSection(null);
    if (ADM.jump) { var jp = ADM.jump; ADM.jump = null; showSection("routines"); ADM.rid = jp; paintSheet(); }
    if (!ROUT_CACHE.rows && !ROUT_CACHE.err) loadSheet(ADMIN_DATA, ROUT_GID, api, ROUT_CACHE, onDataChange, 300, "Routines");
    if (!TQ_CACHE.rows && !TQ_CACHE.err) loadSheet(TQ_SHEET, TQ_GID, api, TQ_CACHE, onDataChange, 500, "Task Queue");
    if (!USAGE_CACHE.rows && !USAGE_CACHE.err) loadSheet(ADMIN_DATA, USAGE_GID, api, USAGE_CACHE, onDataChange, 5000, "Usage", {quiet: true});
    function loadRuns() { if (!RUNLOG_CACHE.rows && !RUNLOG_CACHE.err) loadSheet(ADMIN_DATA, RUNLOG_GID, api, RUNLOG_CACHE, onDataChange, 1500, "RunLog"); }
    if (window.requestIdleCallback) requestIdleCallback(loadRuns, {timeout: 1500}); else setTimeout(loadRuns, 400);
    return page;
  };

  CC.views.HubCoreAdminData = infoPage(ADMIN_DATA, [
    {id: "routines", label: "Routines", gid: ROUT_GID},
    {id: "run-log", label: "Run Log", gid: RUNLOG_GID}
  ], "HubCoreAdminData");

  /* Command Center Data's own admin tabs (messages board, usage, problems, config) stay on that sheet */
  var CC_DATA = "1w9xuc3IyVLkLRSyNTEVdaWlZQ54NCOVKyjW-E-xYGvY";


  /* ═══════════════════════════════════════════════════════════════════
     8. RECORDS & FILES
     ═══════════════════════════════════════════════════════════════════ */
  CC.catPages["Records & Files"] = "records-files";

  var REC_REGISTRY = "10zFa9fDKeuJcot85RZgl78b7Dc4xJ486zK1gCCFOw_w";
  var REC_DATA = "1lmiEWnBCjW97riQDtskghHQbQQS9FSfFHugvPjMfLYk";
  var REC_ROOM = "17N3VA6MthdcQAhP6X0_LLZBg7VSurNIKi-q8HGkiov0";
  var REC_FILE = "1LQZsF518Lcx7GwyfFuwrX_2QMsPaJxdZn8DHffPkv8E";
  var REC_INV_CACHE = {rows: null, header: null, err: null, loading: false};

  CC.views.RecordsFiles = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas"});
    page.appendChild(catHead("Records & Files", "records-files", api));
    var tilesWrap = h("div", {class: "hp-tilesbar"});
    page.appendChild(tilesWrap);
    var body = canvasBody("1.1fr 1fr", "1fr", []);
    page.appendChild(body);

    function paint() {
      var tiles = [];
      var invCount = null;

      if (REC_INV_CACHE.rows) {
        invCount = REC_INV_CACHE.rows.length;
        tiles.push(tile("Inventory Items", invCount.toLocaleString(), "tracked in Records Data"));
      } else if (REC_INV_CACHE.err) {
        tiles.push(tile("Inventory", "!", REC_INV_CACHE.err, "watch"));
      } else {
        tiles.push(tile("Inventory", "…", "loading"));
      }
      tiles.push(tile("Room Inventory", "—", "tracked rooms & items"));
      tiles.push(tile("File Inventory", "—", "digital file registry"));
      tiles.push(tile("Records Registry", "—", "master records index"));
      tilesWrap.innerHTML = ""; tilesWrap.appendChild(tileGrid(tiles));

      var invBody;
      if (REC_INV_CACHE.rows && REC_INV_CACHE.rows.length) {
        var hdr = REC_INV_CACHE.header;
        var iName = col(hdr, "item") != null ? col(hdr, "item") : 0;
        invBody = h("div", {class: "cat-feed"}, REC_INV_CACHE.rows.slice(-12).reverse().map(function (r) {
          return h("div", {class: "cat-feed-item"}, h("span", {class: "cat-feed-user"}, fmtCell(r[iName])));
        }));
      } else if (REC_INV_CACHE.err) {
        invBody = modPlaceholder("Couldn't load inventory", REC_INV_CACHE.err);
      } else {
        invBody = modPlaceholder(readingText("inventory", REC_INV_CACHE));
      }

      body.innerHTML = "";
      body.appendChild(mod("Recent Inventory", null, null, invBody));
      body.appendChild(mod("Registries", null, null,
        modPlaceholder("Room, file & master registries", "Room Inventory, File Inventory, and the Records Registry are all one click away — see Information → for the full searchable tables.")));

      if (CC.setCatSummary) {
        var line = invCount != null ? invCount.toLocaleString() + " items tracked" : "Loading inventory…";
        var inv = {cats: [], places: 0, essential: 0, digital: 0, hard: []};
        if (REC_INV_CACHE.rows) {
          var ih = REC_INV_CACHE.header || [], cN = col(ih, "Name"), cC = col(ih, "Category"), cL = col(ih, "Location"), cD = col(ih, "DigitalCopy"), cK = col(ih, "Criticality"), cR = col(ih, "Replaceability");
          var cc = {}, pl = {};
          REC_INV_CACHE.rows.forEach(function (r) {
            var c = cC != null ? String(r[cC] || "").trim() : ""; if (c) cc[c] = (cc[c] || 0) + 1;
            var l = cL != null ? String(r[cL] || "").trim() : ""; if (l) pl[l] = 1;
            if (cK != null && /essential/i.test(String(r[cK]))) inv.essential++;
            if (cD != null && /^y/i.test(String(r[cD]))) inv.digital++;
            if (cR != null && /hard|irreplace/i.test(String(r[cR])) && cK != null && /essential/i.test(String(r[cK]))) inv.hard.push({name: cN != null ? String(r[cN] || "") : "", cat: c});
          });
          inv.cats = Object.keys(cc).map(function (k) { return {k: k.replace(/ & .*/, ""), n: cc[k]}; }).sort(function (a, b) { return b.n - a.n; });
          inv.places = Object.keys(pl).length;
        }
        answers("Records & Files", [
          {w: "stat", icon: "file", q: "Items tracked", a: invCount != null ? invCount.toLocaleString() : "—", sub: inv.cats.length ? inv.cats.length + " categories · " + inv.places + " storage spots" : "in the records inventory"},
          {w: "chips", q: "Biggest categories", chips: inv.cats.slice(0, 4).map(function (c) { return {l: c.k, v: String(c.n), pct: Math.round(c.n / Math.max(1, inv.cats[0].n) * 100)}; })},
          {w: "stat", span: 1, icon: "alert", q: "Essential", a: String(inv.essential), sub: "marked essential", k: "n"},
          {w: "stat", span: 1, icon: "file", q: "Digital copy", a: String(inv.digital), sub: invCount ? Math.round(inv.digital / invCount * 100) + "% scanned" : "", k: "n"},
          {w: "list", q: "Essential, hard to replace (" + inv.hard.length + ")", list: inv.hard.slice(0, 3).map(function (r) { return {a: r.name, sub: r.cat}; })}
        ], REC_INV_CACHE.err ? CC.feedHealth(null, 24, REC_INV_CACHE.err) : REC_INV_CACHE.rows ? {pct: 100, k: "good", note: "inventory read OK"} : null);
        CC.setCatSummary("Records & Files", line, false, [
          {value: invCount != null ? invCount.toLocaleString() : "—", label: "Inventory items"},
          {value: "—", label: "Room inventory (soon)"},
          {value: "—", label: "File registry (soon)"}
        ]);
      }
    }
    paint();

    if (!REC_INV_CACHE.rows && !REC_INV_CACHE.err)
      loadSheet(REC_DATA, "0", api, REC_INV_CACHE, paint, 2000, "Records Inventory");

    return page;
  };

  CC.views.RecordsFilesData = infoPage(REC_DATA, [
    {id: "inventory", label: "Inventory", gid: "0", sheetId: REC_DATA},
    {id: "room-inv", label: "Room Inventory", gid: "0", sheetId: REC_ROOM},
    {id: "file-inv", label: "File Inventory", gid: "0", sheetId: REC_FILE},
    {id: "registry", label: "Records Registry", gid: "887367417", sheetId: REC_REGISTRY}
  ], "RecordsFilesData");


  /* ═══════════════════════════════════════════════════════════════════
     9. LOCAL / CENTCOM
     2026-11-27: JD moved the real CENTCOM sheet (Apollo's dragnet pipeline) into the Command
     Center Drive folder, so this stopped being a placeholder. CENTCOM is its own spreadsheet with
     seven tabs: Posts (raw scrape, ~15.4k rows), Events (parsed out of Posts), Sources (the ~228
     accounts it watches), Checks (per-source verification log), Scanner (EMS/fire dispatch pulled
     from a Facebook scanner group), Chatter (general group chatter, barely started), and Feed — the
     enriched "packets" tab Apollo's job writes for display (see centcom.md: raw -> enrich -> Feed).
     Dashboard here reads Sources (coverage), Feed (the main list) and Scanner (safety watch) live;
     Posts/Events/Checks/Chatter are browse-only on the Information page, since they're either huge
     (Posts) or not meant to be read at a glance.
     Known data-quality issue (found 2026-11-27, flagged to JD for Apollo): Feed has duplicate rows
     under the same packet id (~33% of rows, up to 3x) — whatever writes Feed isn't checking if an
     id already exists before appending. DEDUPE_FEED below works around it client-side (keeps the
     most recently updated_at row per id) so the dashboard reads clean either way, but the sheet
     itself still needs a fix on Apollo's end. */
  CC.catPages["Local / CENTCOM"] = "local-centcom";
  /* Nov 29 evening: CENTCOM is two pages, Scanner (local-centcom, above) and Events (this one).
     index.html reads CC.subPages for routing, the page title and the Back button. */
  CC.subPages = CC.subPages || {};
  CC.subPages["local-centcom-events"] = {view: "LocalCENTCOMEvents", cat: "Local / CENTCOM", back: "local-centcom", label: "Events"};

  var CENTCOM_SHEET = "1cVQtcyfT5-1xRa1N4i5tsAgGBXzPoEKme-ijl73LFhc";
  var CENTCOM_FEED_GID = "2064150175";
  var CENTCOM_SCANNER_GID = "110003510";
  var CENTCOM_SOURCES_GID = "643627581";
  var CENTCOM_EVENTS_GID = "1272955197";
  var CENTCOM_POSTS_GID = "0";
  var CENTCOM_CHECKS_GID = "1055934024";
  var CENTCOM_CHATTER_GID = "1858170486";
  var CENTCOM_FEED_CACHE = {rows: null, header: null, err: null, loading: false};
  var CENTCOM_SCANNER_CACHE = {rows: null, header: null, err: null, loading: false};
  var CENTCOM_SOURCES_CACHE = {rows: null, header: null, err: null, loading: false};

  /* Collapse Feed's duplicate-id rows to one per id, keeping the most recently updated_at copy. */
  function dedupeFeed(rows, header) {
    var iId = col(header, "id"), iUpd = col(header, "updated_at");
    if (iId == null) return rows;
    var byId = {};
    rows.forEach(function (r) {
      var id = r[iId];
      if (!id) return;
      var t = iUpd != null ? ms(r[iUpd]) : null;
      var cur = byId[id];
      if (!cur || (t != null && (cur._t == null || t > cur._t))) { r._t = t; byId[id] = r; }
    });
    return Object.keys(byId).map(function (k) { return byId[k]; });
  }

  /* 2026-11-27, JD's call for CENTCOM: flatten a raw ISO datetime into a standardized, human
     format ("Oct 11, 2026", or "Oct 11, 2026 · 5:00 PM" when a real time is present). Every `when`
     value seen in Feed so far is midnight (no real time was ever parsed out), so this normally
     prints date-only — the format is ready for whenever Apollo's enrichment starts giving a time. */
  function fmtWhen(v) {
    var t = ms(v);
    if (!t) return fmtCell(v);
    var d = new Date(t);
    var dateStr = d.toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"});
    if (d.getHours() === 0 && d.getMinutes() === 0) return dateStr;
    var h12 = d.getHours() % 12; if (h12 === 0) h12 = 12;
    var mm = d.getMinutes();
    return dateStr + " · " + h12 + (mm ? ":" + (mm < 10 ? "0" : "") + mm : "") + " " + (d.getHours() < 12 ? "AM" : "PM");
  }

  /* Headline-ify a long enriched caption for the glance dashboard: cut at the first colon/
     semicolon (the usual "Hook: detail" or "Fact; fact" shape in Apollo's Feed titles) when that
     keeps a reasonable amount of text, else cut to a word boundary around 46 chars. Full title
     still shows as-is on the Information page — this is dashboard-only shorthand. */
  function shortTitle(title) {
    if (!title) return "";
    var cut = title.search(/[:;]/);
    if (cut > 3 && cut <= 44) return title.slice(0, cut).trim();
    if (title.length <= 46) return title;
    var slice = title.slice(0, 46);
    var sp = slice.lastIndexOf(" ");
    return (sp > 20 ? slice.slice(0, sp) : slice).trim() + "…";
  }

  /* Feed's `sources` column is Apollo's internal provenance note ("Events row 24
     (saintsathletics.com)"), not a byline — pull just the handle/name out of the parens so it
     reads like "who's posting this" instead of an internal row reference. */
  function sourceLabel(sources) {
    if (!sources) return "";
    var m = /\(([^)]+)\)/.exec(sources);
    var raw = (m ? m[1] : sources).replace(/^@/, "").trim();
    return /^[\w.]+$/.test(raw) ? "@" + raw : raw;
  }

  /* EMS/fire/police dispatch classifier for Scanner Watch — Scanner has no structured "agency"
     column, just free text ("Potsdam Rescue responded to...", "Fire alarm reported at..."), so
     this is a light keyword read, not a data field. Used only to color-code and label the feed. */
  function dispatchKind(text) {
    if (/\bpolice\b/i.test(text)) return {label: "POLICE", cls: "dk-police"};
    if (/\bfire\b/i.test(text)) return {label: "FIRE", cls: "dk-fire"};
    if (/\b(rescue|ems|ambulance)\b/i.test(text)) return {label: "EMS", cls: "dk-ems"};
    return {label: "DISPATCH", cls: "dk-other"};
  }

  CC.views.LocalCENTCOM = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas"});
    page.appendChild(catHead("Local / CENTCOM", "local-centcom", api));
    var tilesWrap = h("div", {class: "hp-tilesbar"});
    page.appendChild(tilesWrap);
    var body = canvasBody("1.3fr 1fr", "1fr", []);
    page.appendChild(body);

    /* 2026-11-27, JD's call: this page has 3 independent sheet loads (Sources/Feed/Scanner), each
       of which calls back once per page of rows it fetches — on a 3000-row Feed pull that's several
       repaint() calls in quick succession, each nuking and rebuilding the whole tiles+body DOM.
       That's the "flashes of reloading" he noticed. Coalescing bursts into one rAF-scheduled paint
       keeps the same live-as-it-loads behavior but renders once per frame instead of once per page. */
    var _raf = null;
    function schedulePaint() {
      if (_raf) return;
      _raf = requestAnimationFrame(function () { _raf = null; paint(); });
    }

    function paint() {
      var tiles = [];
      var feedCount = null, newWeek = null, scanner7 = null, sourcesN = null;

      if (CENTCOM_SOURCES_CACHE.rows) sourcesN = CENTCOM_SOURCES_CACHE.rows.length;
      tiles.push(tile("Sources Tracked", sourcesN != null ? sourcesN : "…", "accounts watched"));

      var feed = [];
      if (CENTCOM_FEED_CACHE.rows) {
        feed = dedupeFeed(CENTCOM_FEED_CACHE.rows, CENTCOM_FEED_CACHE.header);
        feedCount = feed.length;
        var now = Date.now(), WEEK = 7 * 86400000;
        newWeek = feed.filter(function (r) { return r._t != null && (now - r._t) < WEEK; }).length;
        tiles.push(tile("Feed Packets", feedCount.toLocaleString(), "deduped from " + CENTCOM_FEED_CACHE.rows.length.toLocaleString() + " rows"));
        tiles.push(tile("New This Week", newWeek, newWeek === 1 ? "packet" : "packets"));
      } else if (CENTCOM_FEED_CACHE.err) {
        tiles.push(tile("Feed", "!", CENTCOM_FEED_CACHE.err, "watch"));
      } else {
        tiles.push(tile("Feed Packets", "…", "loading"));
      }

      if (CENTCOM_SCANNER_CACHE.rows) {
        var sHdr = CENTCOM_SCANNER_CACHE.header, iCap = col(sHdr, "captured_at");
        var now2 = Date.now();
        scanner7 = CENTCOM_SCANNER_CACHE.rows.filter(function (r) { var t = iCap != null ? ms(r[iCap]) : null; return t && (now2 - t) < 7 * 86400000; }).length;
        tiles.push(tile("Scanner (7d)", scanner7, scanner7 === 1 ? "dispatch" : "dispatches", scanner7 > 5 ? "watch" : ""));
      } else {
        tiles.push(tile("Scanner (7d)", "…", "loading"));
      }

      tilesWrap.innerHTML = ""; tilesWrap.appendChild(tileGrid(tiles));

      /* Local Feed module — situational awareness, not an events calendar. JD's call, 2026-11-27:
         this is read for a general "this is happening, roughly who/when/where" sense, not to plan
         around, so (a) it only shows what's actually current — a 3-day-past-to-30-day-future window
         around `when`, which also quietly fixes two bugs at once: stale items from months ago drop
         out on their own, and the handful of recap posts whose `when` got mis-parsed a year out fall
         outside the window too, so they can't crowd the top; (b) titles are headlined down from
         Apollo's full caption, not shown verbatim; (c) who/when/where comes through as an accent
         color, a date pill and an inline place/source line — never a literal "Where:"/"When:" label. */
      var feedBody;
      if (CENTCOM_FEED_CACHE.rows) {
        var fHdr = CENTCOM_FEED_CACHE.header;
        var iTitle = col(fHdr, "title"), iPlace = col(fHdr, "place"), iWhen = col(fHdr, "when"),
            iLink = col(fHdr, "link"), iSources = col(fHdr, "sources"), iGrade = col(fHdr, "grade");
        var fnow = Date.now(), FDAY = 86400000;
        var windowed = iWhen == null ? [] : feed.filter(function (r) {
          var t = ms(r[iWhen]);
          return t != null && t > fnow - 3 * FDAY && t < fnow + 30 * FDAY;
        });
        var sorted = windowed.slice().sort(function (a, b) {
          return Math.abs(ms(a[iWhen]) - fnow) - Math.abs(ms(b[iWhen]) - fnow);
        }).slice(0, 20);
        feedBody = sorted.length ? h("div", {class: "cat-feed cc-centcom-feed"}, sorted.map(function (r) {
          var link = iLink != null ? r[iLink] : "";
          var place = iPlace != null ? fmtCell(r[iPlace]) : "";
          var src = iSources != null ? sourceLabel(r[iSources]) : "";
          var confirmed = iGrade != null && r[iGrade] === "Confirmed";
          var t = ms(r[iWhen]);
          var dnow = new Date(fnow), dt = t ? new Date(t) : null;
          var isToday = dt && dt.getFullYear() === dnow.getFullYear() && dt.getMonth() === dnow.getMonth() && dt.getDate() === dnow.getDate();
          var headline = h("span", {class: "cc-feed-title"}, iTitle != null ? shortTitle(fmtCell(r[iTitle])) : "—");
          return h("div", {class: "cat-feed-item cc-feed-item" + (confirmed ? " cc-grade-confirmed" : "")},
            h("div", {class: "cc-feed-main"},
              link ? h("a", {href: link, target: "_blank", rel: "noopener", class: "cc-feed-link"}, headline) : headline,
              h("div", {class: "cc-feed-byline"},
                place ? h("span", {class: "cc-feed-place"}, place) : null,
                place && src ? h("span", {class: "cc-feed-dot"}, "·") : null,
                src ? h("span", {class: "cc-feed-src"}, src) : null)),
            h("span", {class: "cc-date-pill" + (isToday ? " cc-date-today" : "")}, iWhen != null ? fmtWhen(r[iWhen]) : ""));
        })) : h("div", {class: "ov-empty"}, "Nothing current — nearby window is quiet.");
      } else if (CENTCOM_FEED_CACHE.err) {
        feedBody = modPlaceholder("Couldn't load the local feed", CENTCOM_FEED_CACHE.err);
      } else {
        feedBody = modPlaceholder(readingText("local feed", CENTCOM_FEED_CACHE));
      }

      /* Scanner Watch module — EMS/fire dispatch, most recent first. Color-coded by a light
         keyword read of the dispatch text (fire/EMS/police) since Scanner has no structured
         "agency" column — see dispatchKind(). */
      var scanBody;
      if (CENTCOM_SCANNER_CACHE.rows && CENTCOM_SCANNER_CACHE.rows.length) {
        var scHdr = CENTCOM_SCANNER_CACHE.header;
        var iTxt = col(scHdr, "text"), iCap2 = col(scHdr, "captured_at"), iLink2 = col(scHdr, "link");
        var recent = CENTCOM_SCANNER_CACHE.rows.slice().sort(function (a, b) {
          var ta = iCap2 != null ? ms(a[iCap2]) : null, tb = iCap2 != null ? ms(b[iCap2]) : null;
          return (tb || 0) - (ta || 0);
        }).slice(0, 12);
        scanBody = h("div", {class: "cat-feed"}, recent.map(function (r) {
          var link2 = iLink2 != null ? r[iLink2] : "";
          var txt = iTxt != null ? fmtCell(r[iTxt]) : "";
          var dk = dispatchKind(txt);
          var body2 = h("span", {class: "cat-feed-name"}, txt.slice(0, 90));
          return h("div", {class: "cat-feed-item cc-dk-item"},
            h("span", {class: "cc-dk-badge " + dk.cls}, dk.label),
            link2 ? h("a", {href: link2, target: "_blank", rel: "noopener", style: "color:inherit;text-decoration:none;flex:1"}, body2) : body2,
            h("span", {class: "cat-feed-time"}, iCap2 != null ? ago(ms(r[iCap2])) : ""));
        }));
      } else if (CENTCOM_SCANNER_CACHE.err) {
        scanBody = modPlaceholder("Couldn't load the scanner feed", CENTCOM_SCANNER_CACHE.err);
      } else {
        scanBody = modPlaceholder(readingText("scanner feed", CENTCOM_SCANNER_CACHE));
      }

      body.innerHTML = "";
      body.appendChild(mod("Local Feed", null, null, feedBody));
      body.appendChild(mod("Scanner Watch", null, null, scanBody));

      if (CENTCOM_FEED_CACHE.rows) (function () {
        var fh = CENTCOM_FEED_CACHE.header, iTi = col(fh, "title"), iPl = col(fh, "place"), iWh = col(fh, "when"), nowT = Date.now(), last = null, next = null;
        feed.forEach(function (r) {
          var t = iWh != null ? ms(r[iWh]) : null; if (t == null) return;
          if (t <= nowT && t > nowT - 30 * 86400000 && (!last || t > last.t)) last = {t: t, r: r};
          if (t > nowT && t < nowT + 60 * 86400000 && (!next || t < next.t)) next = {t: t, r: r};
        });
        function place(x) { return x && iPl != null && x.r[iPl] ? fmtCell(x.r[iPl]) : ""; }
        var rows = [
          {w: "ago", q: "Last reported", icon: "pin", t: last ? last.t : null, a: last ? shortTitle(fmtCell(last.r[iTi])) : "Nothing in 30 days", sub: last ? [fmtWhen(last.r[iWh]), place(last)].filter(Boolean).join(" · ") : ""},
          {w: "cal", q: "Next up", t: next ? next.t : null, a: next ? shortTitle(fmtCell(next.r[iTi])) : "Nothing on the calendar", sub: next ? [fmtWhen(next.r[iWh]), place(next)].filter(Boolean).join(" · ") : ""}
        ];
        if (CENTCOM_SCANNER_CACHE.rows && CENTCOM_SCANNER_CACHE.rows.length) {
          var sh = CENTCOM_SCANNER_CACHE.header, iX = col(sh, "text"), iC = col(sh, "captured_at"), ls = null, days = [], lbl = [], d0 = new Date(); d0.setHours(0, 0, 0, 0);
          for (var di = 13; di >= 0; di--) { days.push(0); var dd = new Date(d0.getTime() - di * 86400000); lbl.push(di % 2 ? "" : String(dd.getDate())); }
          CENTCOM_SCANNER_CACHE.rows.forEach(function (r) {
            var t = iC != null ? ms(r[iC]) : null; if (!t) return;
            if (!ls || t > ls.t) ls = {t: t, x: iX != null ? fmtCell(r[iX]) : ""};
            var idx = 13 - Math.floor((d0.getTime() + 86400000 - 1 - t) / 86400000); if (idx >= 0 && idx < 14) days[idx]++;
          });
          rows.push({w: "bars", q: "Scanner calls, last 14 days", values: days, labels: lbl, a: days.reduce(function (a, b) { return a + b; }, 0) + " calls"});
          if (ls) rows.push({w: "ago", q: "Last scanner call", icon: "radio", t: ls.t, a: ls.x.slice(0, 90), sub: dispatchKind(ls.x).label});
        }
        answers("Local / CENTCOM", rows);
      })();
      if (CC.setCatSummary) {
        var line = feedCount != null ? feedCount.toLocaleString() + " local packets" + (newWeek ? " · " + newWeek + " new this week" : "") : "Loading CENTCOM feed…";
        CC.setCatSummary("Local / CENTCOM", line, false, [
          {value: feedCount != null ? feedCount.toLocaleString() : "—", label: "Feed packets"},
          {value: scanner7 != null ? String(scanner7) : "—", label: "Scanner (7d)"},
          {value: sourcesN != null ? String(sourcesN) : "—", label: "Sources watched"}
        ]);
      }
    }
    paint();

    if (!CENTCOM_SOURCES_CACHE.rows && !CENTCOM_SOURCES_CACHE.err)
      loadSheet(CENTCOM_SHEET, CENTCOM_SOURCES_GID, api, CENTCOM_SOURCES_CACHE, schedulePaint, 500, "CENTCOM Sources");
    if (!CENTCOM_FEED_CACHE.rows && !CENTCOM_FEED_CACHE.err)
      loadSheet(CENTCOM_SHEET, CENTCOM_FEED_GID, api, CENTCOM_FEED_CACHE, schedulePaint, 3000, "CENTCOM Feed");
    if (!CENTCOM_SCANNER_CACHE.rows && !CENTCOM_SCANNER_CACHE.err)
      loadSheet(CENTCOM_SHEET, CENTCOM_SCANNER_GID, api, CENTCOM_SCANNER_CACHE, schedulePaint, 500, "CENTCOM Scanner");

    return page;
  };

  /* Nov 29: the Sentcom page (cc-sentcom.js) replaces the view above; it shares these caches and helpers. */
  CC._centcom = {sheet: CENTCOM_SHEET, gids: {feed: CENTCOM_FEED_GID, scanner: CENTCOM_SCANNER_GID, sources: CENTCOM_SOURCES_GID},
    caches: {feed: CENTCOM_FEED_CACHE, scanner: CENTCOM_SCANNER_CACHE, sources: CENTCOM_SOURCES_CACHE},
    loadSheet: loadSheet, dedupeFeed: dedupeFeed, sourceLabel: sourceLabel, fmtWhen: fmtWhen, shortTitle: shortTitle,
    catHead: catHead, mod: mod, canvasBody: canvasBody, modPlaceholder: modPlaceholder, readingText: readingText, col: col, ms: ms, fmtCell: fmtCell, answers: answers};

  /* Feed tab on the Information page: this is the archive/browse view, so unlike the dashboard it
     shows every row (no date window) and keeps the full title — but still drops the columns that
     were pure clutter (the raw id, and `kind`, which is "event" on every single row) and flattens
     the rest. 2026-11-27, JD's call: standardized date, a clean place string, a source that's also
     the link out when one exists, and a confidence badge off `grade` for a bit of color coding. */
  function centcomFeedCols(header) {
    var iTitle = col(header, "title"), iWhen = col(header, "when"), iPlace = col(header, "place"),
        iLink = col(header, "link"), iSources = col(header, "sources"), iGrade = col(header, "grade");
    return [
      {label: "Title", sortVal: function (r) { return iTitle != null ? r[iTitle] : ""; }, render: function (r) { return CC.noEmoji ? CC.noEmoji(fmtCell(iTitle != null ? r[iTitle] : "")) : fmtCell(iTitle != null ? r[iTitle] : ""); }},
      {label: "When", isDate: true, sortVal: function (r) { return iWhen != null ? goodTime(r[iWhen], 2015, 270) : null; }, render: function (r) { return iWhen == null ? "—" : goodTime(r[iWhen], 2015, 270) == null ? badDate(r[iWhen]) : fmtWhen(r[iWhen]); }},
      {label: "Place", sortVal: function (r) { return iPlace != null ? r[iPlace] : ""; }, render: function (r) { return (iPlace != null && r[iPlace]) ? fmtCell(r[iPlace]) : "—"; }},
      {
        label: "Source",
        sortVal: function (r) { return iSources != null ? sourceLabel(r[iSources]) : ""; },
        render: function (r) {
          var label = iSources != null ? sourceLabel(r[iSources]) : "";
          var link = iLink != null ? r[iLink] : "";
          if (!label) return "—";
          return link ? h("a", {href: link, target: "_blank", rel: "noopener", class: "cc-src-link"}, label) : h("span", null, label);
        }
      },
      {
        label: "Confidence",
        sortVal: function (r) { return iGrade != null ? r[iGrade] : ""; },
        render: function (r) {
          var g = iGrade != null ? fmtCell(r[iGrade]) : "";
          if (!g) return "—";
          return h("span", {class: "cc-grade-badge" + (g === "Confirmed" ? " cc-grade-confirmed-badge" : "")}, g);
        }
      }
    ];
  }

  CC.views.LocalCENTCOMData = infoPage(CENTCOM_SHEET, [
    {id: "feed", label: "Feed (packets)", gid: CENTCOM_FEED_GID, cap: 6000, cols: centcomFeedCols, dedupe: true},
    {id: "events", label: "Events", gid: CENTCOM_EVENTS_GID, cap: 3000},
    {id: "scanner", label: "Scanner", gid: CENTCOM_SCANNER_GID, cap: 1000},
    {id: "sources", label: "Sources", gid: CENTCOM_SOURCES_GID, cap: 500},
    {id: "checks", label: "Checks", gid: CENTCOM_CHECKS_GID, cap: 2000},
    {id: "posts", label: "Posts (raw)", gid: CENTCOM_POSTS_GID, cap: 2000},
    {id: "chatter", label: "Chatter", gid: CENTCOM_CHATTER_GID, cap: 500}
  ], "LocalCENTCOMData");


  /* ═══════════════════════════════════════════════════════════════════
     STYLES — shared across all category pages
     ═══════════════════════════════════════════════════════════════════ */
  var ST = document.createElement("style");
  ST.textContent =
    /* Loading animation */
    ".cat-loading{display:flex;align-items:center;gap:12px;padding:32px;color:var(--muted)}" +
    ".cat-spinner{width:24px;height:24px;border:3px solid var(--line,rgba(255,255,255,.12));border-top-color:var(--accent,#6bbf59);border-radius:50%;animation:cat-spin 0.8s linear infinite}" +
    "@keyframes cat-spin{to{transform:rotate(360deg)}}" +

    /* Section blocks */
    ".cat-section{margin-top:20px;padding:16px;border:1px solid var(--line,rgba(255,255,255,.1));border-radius:14px;background:var(--inset,rgba(255,255,255,.02))}" +
    ".cat-sec-title{margin:0 0 12px;font-size:15px;font-weight:700}" +
    ".cat-placeholder{color:var(--muted);font-size:13.5px;line-height:1.6}" +

    /* Feed list (unfollowers, events, routines) */
    ".cat-feed{display:flex;flex-direction:column;gap:6px}" +
    ".cat-feed-item{display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:10px;background:var(--inset,rgba(255,255,255,.03));font-size:13px;border:1px solid var(--line,rgba(255,255,255,.07))}" +
    ".cat-feed-item.cat-feed-warn{border-color:rgba(230,160,60,.35)}" +
    ".cat-feed-user{font-weight:700;min-width:100px}" +
    ".cat-feed-platform{color:var(--muted);font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;min-width:60px}" +
    ".cat-feed-name{color:var(--muted);font-size:12px;flex:1}" +
    ".cat-feed-time{color:var(--muted);font-size:11px;margin-left:auto;white-space:nowrap}" +
    ".cat-feed-status{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}" +
    ".cat-feed-status.good{color:#6bbf59}" +
    ".cat-feed-status.warn{color:#e0a53c}" +

    /* Faith section */
    ".cat-faith-section{text-align:center;padding:32px 20px}" +
    ".cat-faith-msg{font-size:14px;max-width:460px;margin:0 auto}" +

    /* CENTCOM section */
    ".cat-centcom{text-align:center;padding:32px 20px}" +

    /* Recent list heading alignment */
    ".cat-recent-list{margin-top:20px}" +
    ".cat-recent-list .cat-sec-title{margin-bottom:8px}" +

    /* CENTCOM Local Feed — 2026-11-27, JD's call: color + layout carry who/when/where instead of
       literal labels. A confirmed (multi-source) packet gets a green left accent; everything else
       keeps the plain card edge. The date pill is neutral by default and turns accent-green only
       for "happening today," so the one color signal that moves is the one that matters most. */
    ".cc-feed-item{align-items:flex-start;gap:12px}" +
    ".cc-feed-item.cc-grade-confirmed{border-left:3px solid var(--accent,#6bbf59)}" +
    ".cc-feed-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}" +
    ".cc-feed-title{font-size:13px;font-weight:600;color:var(--text,#eee)}" +
    "a.cc-feed-link{color:inherit;text-decoration:none}" +
    "a.cc-feed-link:hover .cc-feed-title{color:var(--accent,#6bbf59)}" +
    ".cc-feed-byline{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted)}" +
    ".cc-feed-dot{opacity:.6}" +
    ".cc-date-pill{flex:none;font-size:11px;font-weight:700;letter-spacing:.02em;white-space:nowrap;padding:4px 9px;border-radius:999px;background:var(--inset,rgba(255,255,255,.05));border:1px solid var(--line,rgba(255,255,255,.1));color:var(--muted)}" +
    ".cc-date-pill.cc-date-today{background:rgba(107,191,89,.14);border-color:rgba(107,191,89,.4);color:var(--accent,#6bbf59)}" +

    /* Scanner Watch dispatch-type badges — a light keyword read of the text (see dispatchKind()),
       not a real data column, so these stay small and muted rather than loud alert colors. */
    ".cc-dk-item{gap:10px}" +
    ".cc-dk-badge{flex:none;font-size:10px;font-weight:800;letter-spacing:.06em;padding:3px 7px;border-radius:6px;white-space:nowrap}" +
    ".cc-dk-badge.dk-fire{color:#e2654a;background:rgba(226,101,74,.12);border:1px solid rgba(226,101,74,.35)}" +
    ".cc-dk-badge.dk-ems{color:#5aa9e6;background:rgba(90,169,230,.12);border:1px solid rgba(90,169,230,.35)}" +
    ".cc-dk-badge.dk-police{color:#9b7fe0;background:rgba(155,127,224,.12);border:1px solid rgba(155,127,224,.35)}" +
    ".cc-dk-badge.dk-other{color:var(--muted);background:var(--inset,rgba(255,255,255,.05));border:1px solid var(--line,rgba(255,255,255,.1))}" +

    /* CENTCOM Information page — Feed tab source link + confidence badge */
    "a.cc-src-link{color:var(--accent,#6bbf59);text-decoration:none}" +
    "a.cc-src-link:hover{text-decoration:underline}" +
    ".cc-grade-badge{font-size:10.5px;font-weight:700;letter-spacing:.03em;padding:2px 8px;border-radius:999px;color:var(--muted);background:var(--inset,rgba(255,255,255,.05));border:1px solid var(--line,rgba(255,255,255,.1))}" +
    ".cc-grade-badge.cc-grade-confirmed-badge{color:var(--accent,#6bbf59);background:rgba(107,191,89,.12);border-color:rgba(107,191,89,.35)}" +
    "";
  document.head.appendChild(ST);

})();
