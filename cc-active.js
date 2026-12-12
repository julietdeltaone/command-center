/* Command Center Business page, v6: Projects & Ledger + Competitor Watch + Website & Listings Watch.
   Owner: Atlas (claude).
   2026-11-24 (v5): JD's call — the Ledger dashboard is the one CRM from here on. This page never shows
   a per-client table, a drill-down, or anything echoing Ledger detail. Counts, a few totals and
   "days since", then two links straight to the real thing. (History of the retired v3 page and the
   four dead files: Messages log 2026-11-24 / 2026-11-26.)
   2026-11-28 (v6, JD's Nov 27 round):
     · "Business at a glance" is ledger-only now and is labelled "Projects & Ledger". The competitor
       count moved out of it.
     · Competitor Watch: its own card, reading the Competitor Watch sheet (Business Data folder,
       tabs Roster + Moves). Until that sheet is registered in Connected Sheets the card falls back to
       the Items rows (tab Business, module Competitors) the sheet was seeded from, and says so.
     · Website & Listings Watch: days since the last post per channel and since the last website
       update, read from the Website & Listings Watch sheet (tabs Channels + Website). Same fallback
       idea: a seeded snapshot, labelled as such, until the sheet is registered.
     · Every tile carries a visual (CC.viz), coloured by state. Competitor dollar figures are masked
       ("[price]"): no dollar amounts from other businesses on the Command Center. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  if (!CC.crm || !CC.nurture) return;
  var DAY = 86400000;
  function V() { return CC.viz; }
  function h(tag, props) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === "class") e.className = v; else if (k === "style") e.setAttribute("style", v);
      else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v);
    });
    Array.prototype.slice.call(arguments, 2).forEach(function add(c) {
      if (c == null || c === false) return; if (Array.isArray(c)) return c.forEach(add);
      e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    });
    return e;
  }
  function ms(x) { if (!x) return null; var s = String(x); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += "T12:00:00"; var t = Date.parse(s); return isNaN(t) ? null : t; }
  function usd(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function sod(t) { return new Date(new Date(t).toDateString()).getTime(); }
  function dayDelta(t, now) { return Math.round((sod(t) - sod(now)) / DAY); }
  function nowOf(api) { return api.nowMs ? api.nowMs() : Date.now(); }
  function items(api, mod) { return (api.data && api.data.items || []).filter(function (i) { return i.tab === "Business" && (!mod || i.module === mod); }); }
  function cfg(api, k) { try { return api.cfgVal(k) || ""; } catch (e) { return ""; } }
  function sheetsUrl(api) {
    var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0];
    return r && r.value ? String(r.value) : "";
  }
  function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }

  /* ---------- sheets (ids are not secrets; the reader URL with its key stays in Config) ---------- */
  var COMP_SHEET = "1qoVocRUbWy10aXwubXrS6YI6NZaQk_QaDA_QKv523nk", COMP_ROSTER_GID = "664165850", COMP_MOVES_GID = "1641812027";
  var SOCW_SHEET = "1feWx7EtthSFXvQhYej6-vOvowNAvbf58rjCl1nlwZ4g", SOCW_CHANNELS_GID = "0", SOCW_WEBSITE_GID = "787349516"; /* Luna's rebuilt sheet, Nov 30 */
  function sheetLink(id, gid) { return "https://docs.google.com/spreadsheets/d/" + id + "/edit#gid=" + gid; }
  var IGP_GID = "702030911"; /* Business Pulse sheet, IG Posts tab: one row per competitor post, with its permalink */
  var C_MOVES = {}, C_ROSTER = {}, S_CH = {}, S_WEB = {}, IGP = {};
  /* Dec 8 2026 fix: these caches used to be read once per browser session and never again, and a failed read
     stuck for the whole session. A cache older than 10 minutes is now re-read, a failed one is retried after 5. */
  var REREAD_MS = 600000, RETRY_MS = 300000;
  function load(api, id, gid, cache, cb, cap) {
    var t = Date.now(), stale = !!(cache.rows && cache.ts && t - cache.ts > REREAD_MS);
    if (cache.err && cache._try && t - cache._try > RETRY_MS) cache.err = null;
    if ((cache.rows && !stale) || cache.err) { cb(); return; }
    if (!CC.fetchSheetPaginated || !sheetsUrl(api)) { cache.err = "Sheet reader not configured"; cache._try = t; cb && cb(); return; }
    cache._try = t;
    CC.fetchSheetPaginated({sheetId: id, gid: gid, cap: cap || 1000, cache: cache, onDone: cb, sheetsUrl: sheetsUrl(api), errLabel: "Could not read sheet", force: stale, quiet: stale});
  }
  function asObjects(cache) {
    if (!cache.rows || !cache.header) return null;
    var hd = cache.header.map(function (x) { return String(x || "").trim().toLowerCase(); });
    return cache.rows.map(function (r) { var o = {}; hd.forEach(function (k, i) { o[k] = r[i]; }); return o; });
  }

  /* ---------- ledger counts (unchanged logic from v5; nothing here renders a client's name) ---------- */
  function counts(api) {
    var now = nowOf(api), led = CC.crm.list(api), leads = CC.nurture.list(api);
    var you = 0, client = 0, sched = 0, owed = 0, toCollect = 0, nextD = null, nextT = null, done = 0;
    led.forEach(function (p) {
      if (p.cancelled) return;
      if (p.fulfilled) { if (!p.delivered) owed++; else done++; return; }
      toCollect += p.balance > 0 ? p.balance : 0;
      var d = p.dateMs != null ? dayDelta(p.dateMs, now) : null;
      if (d != null && (nextD == null || d < nextD) && d >= 0) { nextD = d; nextT = p.dateMs; }
      if (d != null && d <= 0) you++;
      else if (/not started|negotiat|contract sent|inquiry|unsigned|preparing contract/i.test(String(p.status || "") + " " + String(p.payment || ""))) client++;
      else if (p.balance > 0 && d != null && d <= 14) you++;
      else sched++;
    });
    leads.forEach(function (n) {
      var open = n.next.concat(n.need), w = String(n.waiting || "");
      if (/^you/i.test(w) || (!/^client/i.test(w) && open.length)) you++; else client++;
    });
    return {you: you, client: client, sched: sched, owed: owed, done: done, toCollect: toCollect, nextD: nextD, nextT: nextT, open: you + client + sched};
  }

  function ledgerTiles(api) {
    var c = counts(api), V_ = V(), now = nowOf(api);
    var fetchedAt = CC.crm.cache && CC.crm.cache.fetchedAt;
    var since = fetchedAt ? Math.max(0, dayDelta(now, fetchedAt)) : null;
    var open = c.open || 0, share = function (n) { return open ? n / open * 100 : 0; };
    var nd = c.nextD;
    return {c: c, tiles: [
      {l: "On you", v: c.you, s: open ? Math.round(share(c.you)) + "% of open" : "nothing open", k: c.you ? "bad" : "good", go: "leads", goL: "Open Leads", next: c.you ? "Reply to the oldest first" : "Nothing owed",
        viz: V_.ring(share(c.you), c.you ? "bad" : "good", {label: c.you, size: 54})},
      {l: "Waiting on client", v: c.client, s: open ? Math.round(share(c.client)) + "% of open" : "nothing open", k: c.client ? "warn" : "good", go: "leads", goL: "See who to nudge", next: c.client ? "Nudge anyone quiet 5+ days" : "No one to chase",
        viz: V_.ring(share(c.client), c.client ? "warn" : "good", {label: c.client, size: 54})},
      {l: "Scheduled", v: c.sched, s: "booked, not shot", k: "n", go: "ledger", goL: "Open Ledger", next: c.sched ? "Check dates and deposits" : "Nothing booked",
        viz: V_.stack([{v: c.you, c: "bad", l: "On you"}, {v: c.client, c: "warn", l: "Waiting on client"}, {v: c.sched, c: "n", l: "Scheduled"}])},
      {l: "Shot, not delivered", v: c.owed, s: c.owed ? "owed" : "all delivered", k: c.owed ? "bad" : "good", go: "ledger", goL: "Open Ledger", next: c.owed ? "Deliver and mark done" : "All delivered",
        viz: V_.ring(c.owed + c.done ? c.done / (c.owed + c.done) * 100 : 100, c.owed ? "bad" : "good", {label: c.owed + c.done ? Math.round(c.done / (c.owed + c.done) * 100) + "%" : "—", sub: "done", size: 54})},
      {l: "To collect", v: usd(c.toCollect), s: "open balances", k: c.toCollect ? "warn" : "good", go: "ledger", goL: "Open Ledger", next: c.toCollect ? "Send balance reminders" : "Nothing outstanding", viz: null, ph: "ring"},
      {l: "Next shoot", v: nd == null ? "none" : nd === 0 ? "today" : nd === 1 ? "1 day" : nd + " days", s: "ring = 14-day window",
        k: nd == null ? "off" : nd <= 2 ? "warn" : "n", go: "ledger", goL: "Open Ledger", next: nd == null ? "Book the next date" : nd <= 2 ? "Confirm time and gear" : "Review the plan",
        viz: V_.ring(nd == null ? 0 : Math.max(0, 14 - Math.min(14, nd)) / 14 * 100, nd == null ? "off" : nd <= 2 ? "warn" : "n", {label: nd == null ? "—" : nd, sub: "days", size: 54})},
      {l: "Ledger read", v: since == null ? "—" : since === 0 ? "today" : plural(since, "day") + " ago", s: "Ledger freshness", k: since == null ? "off" : since >= 1 ? "warn" : "good", go: "sheet", goL: "Open sheet", next: since == null ? "Not read yet" : since >= 1 ? "Open it, data may be behind" : "Current",
        viz: V_.ring(since == null ? 0 : since === 0 ? 100 : Math.max(8, 100 - since * 30), since == null ? "off" : since >= 1 ? "warn" : "good", {size: 54})}
    ]};
  }

  /* ---------- competitor watch ---------- */
  var KINDS = [
    {k: "Pricing", c: "var(--amber)"}, {k: "Website", c: "var(--red)"}, {k: "AI search", c: "var(--accent)"},
    {k: "Social", c: "#a78bfa"}, {k: "Reviews", c: "var(--green)"}, {k: "Other", c: "var(--muted)"}];
  function kindCol(k) { var f = KINDS.filter(function (x) { return x.k === k; })[0]; return f ? f.c : "var(--muted)"; }
  function classify(t) {
    var l = String(t || "").toLowerCase();
    if (/scored \d|chatgpt score \d/.test(l)) return "AI search";
    if (/business pulse|doctor|blocked|gemini|sync|audit is late|stalled|deep-dive|batch|leg failed|corroborated/.test(l)) return "System";
    if (/follower|instagram|new posts?|facebook|tiktok/.test(l)) return "Social";
    if (/domain|no longer resolves|parking page|is down|unreachable|redesigned its website/.test(l)) return "Website";
    if (/review/.test(l)) return "Reviews";
    if (/price|pricing|\$|package/.test(l)) return "Pricing";
    return "Other";
  }
  /* Competitor dollar figures never reach the Command Center. Also catches the ",700" fragments the
     Items feed leaves where a "$2" got eaten upstream. */
  function maskMoney(t) {
    return String(t || "").replace(/\$\s?\d[\d,]*(\.\d+)?(\s?(-|–|to)\s?\$?\d[\d,]*(\.\d+)?)?/g, "[price]").replace(/(^|\s),\d{3}\b/g, "$1[price]");
  }
  function compModel(api) {
    var src = "sheet", moves = asObjects(C_MOVES), roster = asObjects(C_ROSTER);
    if (!moves) {
      src = C_MOVES.err ? "items" : (C_MOVES.loading ? "loading" : "items");
      moves = items(api, "Competitors").map(function (i) { return {time: i.time, kind: classify(i.text), business: "", text: i.text, link: i.link, grade: i.grade}; });
      var m = /scored (\d)/;
      moves.forEach(function (x) { var r = m.exec(x.text || ""); x.ai_score = r ? r[1] : ""; x.business = (/^([A-Z][^:;,]{2,55}?) scored/.exec(x.text || "") || [])[1] || ""; });
    } else {
      /* 2026-11-28 (JD approved): the sheet was seeded once from Items, so Items rows newer than the
         sheet's newest Moves row are added too, skipping any whose id the sheet already carries. */
      var have = {}, newest = 0;
      moves.forEach(function (x) { if (x.item_id) have[x.item_id] = 1; var t = ms(x.time); if (t && t > newest) newest = t; });
      items(api, "Competitors").forEach(function (i) {
        var t = ms(i.time);
        if (!i.text || !t || t <= newest || (i.id && have[i.id])) return;
        var r = /scored (\d)/.exec(i.text);
        moves.push({time: i.time, kind: classify(i.text), business: (/^([A-Z][^:;,]{2,55}?) scored/.exec(i.text) || [])[1] || "", ai_score: r ? r[1] : "", text: i.text, link: i.link, item_id: i.id, grade: i.grade});
      });
    }
    moves = moves.filter(function (x) { return x && x.text; }).map(function (x) { return {t: ms(x.time), kind: x.kind || classify(x.text), biz: x.business || "", score: x.ai_score === "" || x.ai_score == null ? null : Number(x.ai_score), text: maskMoney(x.text), link: x.link || "", grade: String(x.grade || "")}; })
      .sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    var now = nowOf(api), wk = moves.filter(function (x) { return x.t && now - x.t < 7 * DAY && x.kind !== "System"; });
    /* AI ladder: latest score per business */
    var seen = {}, ladder = [0, 0, 0, 0, 0], mine = null;
    var scoreRows = roster ? roster.map(function (r) { return {biz: r.business, score: r.ai_score === "" || r.ai_score == null ? null : Number(r.ai_score)}; }) : moves;
    scoreRows.forEach(function (x) {
      if (x.score == null || isNaN(x.score) || !x.biz || seen[x.biz]) return; seen[x.biz] = 1;
      if (/jd meyers/i.test(x.biz)) mine = x.score;
      ladder[Math.max(0, Math.min(4, x.score))]++;
    });
    var sys = moves.filter(function (x) { return x.kind === "System"; });
    var issue = sys.filter(function (x) { return /blocked|failed|late|stalled|truncated/i.test(x.text) && x.t && now - x.t < 3 * DAY; })[0] || null;
    return {src: src, moves: moves, week: wk, ladder: ladder, mine: mine, rated: Object.keys(seen).length, roster: roster ? roster.length : null, issue: issue,
      latest: moves.filter(function (x) { return x.kind !== "System"; })[0] || null};
  }
  function agoShort(t, now) { if (!t) return ""; var d = dayDelta(now, t); return d <= 0 ? "today" : d === 1 ? "1d" : d + "d"; }

  /* ---------- Market pulse (v7, Nov 28: JD's call) ----------
     Replaces the Competitor Watch card with three pieces of Business Pulse, rebuilt here in the
     Command Center's own classes and tokens (no iframe, no Pulse CSS), so a reskin of the hub
     reskins this too:
       1. Instagram posting heat map, one row per tracked account. A square with a post is a link:
          to the post itself when Business Pulse has its permalink (PULSE_DATA.igPosts), otherwise
          to the account's profile, where the newest posts sit at the top.
       2. Leaders: top three for most posts (30 days), largest following, fastest growing (30 days).
       3. Activity outside Instagram: pricing, website, reviews, Facebook and other moves from the
          Business Pulse sheet's Moves tab, dollar figures masked as before.
     Data: Business Pulse's own published data file (data/data.js, written by the Pulse Publisher
     from the Business Pulse sheet), so both dashboards show the same numbers. Counting follows
     Business Pulse exactly: posts from the change in each profile's post total between daily
     pulls, followers from the latest live pull, growth against the pull 30 days back. */
  var PULSE_JS = "https://julietdeltaone.github.io/business-pulse/data/data.js";
  var PULSE_SITE = "https://julietdeltaone.github.io/business-pulse/";
  var JD_ID = "jd-meyers-productions", STRIP = 30;
  var PULSE = {data: null, err: null, loading: false, cbs: []};
  function loadPulse(cb) {
    var t0 = Date.now();
    if (PULSE.data && PULSE.at && t0 - PULSE.at > 1800000) { PULSE.at = t0; PULSE.loading = false; PULSE.stale = true; } /* re-read the file every 30 minutes */
    else if (PULSE.err && PULSE.errAt && t0 - PULSE.errAt > RETRY_MS) { PULSE.err = null; }
    else if (PULSE.data || PULSE.err) { cb(); return; }
    PULSE.cbs.push(cb); if (PULSE.loading) return; PULSE.loading = true;
    var s = document.createElement("script");
    s.src = PULSE_JS + "?t=" + Math.floor(Date.now() / 300000); s.async = true;
    function done() { PULSE.loading = false; var c = PULSE.cbs; PULSE.cbs = []; c.forEach(function (f) { f(); }); }
    s.onload = function () { PULSE.data = window.PULSE_DATA || PULSE.data || null; PULSE.at = Date.now(); if (!PULSE.data) { PULSE.err = "Business Pulse data file was empty"; PULSE.errAt = Date.now(); } done(); };
    s.onerror = function () { if (!PULSE.data) { PULSE.err = "Could not load Business Pulse data"; PULSE.errAt = Date.now(); } PULSE.at = Date.now(); done(); };
    document.head.appendChild(s);
  }
  function etIso(t) { try { return new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date(t)); } catch (e) { return new Date(t).toISOString().slice(0, 10); } }
  function dnum(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ""); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY : null; }
  function diso(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
  var MONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dshort(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ""); return m ? MONS[+m[2] - 1] + " " + (+m[3]) : ""; }
  function cleanName(s) { return String(s || "").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim(); }
  CC.pulse = {load: function (cb) { loadPulse(cb); }, me: function (api) { var pm = pulseModel(api); return pm ? pm.list.filter(function (b) { return b.me; })[0] || null : null; }};
  /* Dec 8 2026 root cause of the stale heat map: the Pulse Publisher never read the IG Posts tab, so
     PULSE_DATA.igPosts stayed frozen at the Nov 28 snapshot while the sheet kept filling every morning.
     The page now reads the IG Posts tab itself and lets it win per account over the Publisher's copy. */
  function igPostsMap(D) {
    var rows = asObjects(IGP), out = {}, seen = {}, any = false;
    Object.keys((D && D.igPosts) || {}).forEach(function (k) { out[k] = D.igPosts[k]; });
    if (!rows) return {map: out, sheet: false, newest: null, captured: null};
    var fresh = {}, newest = null, captured = null;
    rows.forEach(function (r) {
      var hnd = String(r.handle || "").trim(), d = String(r.date || "").slice(0, 10), pl = String(r.permalink || "").trim();
      if (!hnd || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      var k = pl || hnd + d + (r.likes || "") + (r.comments || ""); if (seen[k]) return; seen[k] = 1; any = true;
      (fresh[hnd] = fresh[hnd] || []).push({date: d, permalink: pl, type: r.type, likes: Number(r.likes) || 0, comments: Number(r.comments) || 0});
      if (!newest || d > newest) newest = d;
      var c = ms(r.captured_at); if (c && (!captured || c > captured)) captured = c;
    });
    if (!any) return {map: out, sheet: false, newest: null, captured: null};
    Object.keys(fresh).forEach(function (k) { fresh[k].sort(function (a, b) { return a.date < b.date ? 1 : -1; }); out[k] = fresh[k]; });
    return {map: out, sheet: true, newest: newest, captured: captured};
  }
  function pulseModel(api) {
    var D = PULSE.data; if (!D) return null;
    var asof = dnum(etIso(nowOf(api))), age = function (s) { var n = dnum(s); return n == null ? null : asof - n; };
    var rows = {}; (D.igActivity || []).forEach(function (r) { (rows[r.handle] = rows[r.handle] || []).push(r); });
    var ipm = igPostsMap(D), posts = ipm.map, list = [];
    (D.competitors || []).forEach(function (c) {
      var hnd = c.ig_handle, rs = hnd && rows[hnd]; if (!rs) return;
      rs.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var live = rs.filter(function (r) { return !/pull failed|carried|not pulled/i.test(r.activity || "") && r.followers != null; });
      /* Dec 12 2026: when the followers feed stalls (the Dec 11 publish rolled igActivity back to Nov 28), an account
         with fresh posts in the IG Posts list stays on the posting boards; only its follower numbers go blank. */
      var last = live[live.length - 1], stale = !last || age(last.date) > 4;
      if (stale && !(posts[hnd] && posts[hnd].length)) return;
      if (!last) last = rs[rs.length - 1];
      var f30 = null; live.forEach(function (x) { if (age(x.date) >= 30) f30 = x; });
      var mc = rs.filter(function (r) { return r.media_count != null; }), days = {}, links = {}, lp = posts[hnd];
      if (lp && lp.length) lp.forEach(function (p) { if (p.date) { days[p.date] = (days[p.date] || 0) + 1; if (p.permalink && !links[p.date]) links[p.date] = p.permalink; } });
      else for (var i = 1; i < mc.length; i++) { var d = mc[i].media_count - mc[i - 1].media_count; if (d > 0) days[mc[i].date] = d; }
      var span = mc.length > 1 ? dnum(mc[mc.length - 1].date) - dnum(mc[0].date) : (lp && lp.length ? 90 : 0);
      var p30 = span >= 28 ? Object.keys(days).reduce(function (t, d) { var a = age(d); return t + (a < 30 && a >= 0 ? days[d] : 0); }, 0) : null;
      list.push({id: c.id, me: c.id === JD_ID, name: cleanName(c.name), handle: hnd, url: "https://www.instagram.com/" + encodeURIComponent(hnd) + "/",
        followers: stale ? null : last.followers, g30: f30 && !stale ? last.followers - f30.followers : null, posts30: p30, days: days, links: links,
        from: mc.length ? dnum(mc[0].date) : asof, lastPost: [(mc[mc.length - 1] || {}).last_media_date, lp && lp.length ? lp[0].date : null].filter(Boolean).sort().pop() || null});
    });
    function top(key) {
      var r = list.filter(function (b) { return b[key] != null; }).sort(function (a, b) { return b[key] - a[key] || a.name.localeCompare(b.name); });
      var me = null; r.forEach(function (b, i) { if (b.me) me = {place: i + 1, of: r.length, v: b[key]}; });
      return {top: r.slice(0, 3), me: me, n: r.length};
    }
    var actNewest = null; (D.igActivity || []).forEach(function (r) { if (r.date && (!actNewest || r.date > actNewest)) actNewest = r.date; });
    var fbNewest = null; (D.fbActivity || []).forEach(function (r) { if (r.date && (!fbNewest || r.date > fbNewest)) fbNewest = r.date; });
    return {asof: asof, list: list, perma: Object.keys(posts).length > 0, posts: posts, names: (D.competitors || []).reduce(function (a, c) { if (c.ig_handle) a[c.ig_handle] = {name: cleanName(c.name), me: c.id === JD_ID}; return a; }, {}),
      stamps: {postsThrough: ipm.newest, postsPulled: ipm.captured, postsFromSheet: ipm.sheet, followersThrough: actNewest, fbThrough: fbNewest, built: ms(D.meta && D.meta.generated_at)},
      boards: [{k: "posts30", t: "Most posts", s: "last 30 days", f: function (v) { return v + (v === 1 ? " post" : " posts"); }},
        {k: "followers", t: "Largest following", s: "Instagram followers", f: function (v) { return v.toLocaleString("en-US"); }},
        {k: "g30", t: "Fastest growing", s: "followers gained, 30 days", f: function (v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toLocaleString("en-US"); }}]
        .map(function (b) { var r = top(b.k); b.top = r.top; b.me = r.me; b.n = r.n; return b; })};
  }
  /* ---------- v8 layout pieces (Nov 28, JD: "all-new design", activity as a true sidebar, stats not
     descriptions, nothing truncated, no rings cutting text) ---------- */
  /* Freshness stamps (Dec 8 2026, JD: "more stamps for how current each piece is"). Each says what the
     data is, when it is as of, and goes amber after warnD days and red after badD. */
  function agoText(t, now) {
    var d = Math.max(0, now - t), m = Math.round(d / 60000);
    if (m < 2) return "just now"; if (m < 60) return m + " min ago";
    var hr = Math.floor(m / 60); if (hr < 36) return hr + " h ago";
    return Math.round(hr / 24) + " d ago";
  }
  function stamp(label, t, now, warnD, badD, text, href) {
    var age = t == null ? null : (now - t) / DAY, k = age == null ? "off" : age > badD ? "bad" : age > warnD ? "warn" : "good";
    var inner = [h("i"), h("span", null, label), h("b", null, t == null ? "no date" : (text || agoText(t, now)))];
    return href ? h("a", {class: "b4-stamp " + k, href: href, target: "_blank", rel: "noopener", title: label + (t == null ? ": no date on file" : ": " + new Date(t).toLocaleString("en-US", {timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}) + " ET") + " · opens the source"}, inner)
      : h("span", {class: "b4-stamp " + k, title: label + (t == null ? ": no date on file" : ": " + new Date(t).toLocaleString("en-US", {timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}) + " ET")}, inner);
  }
  function dayMs(d) { return d ? ms(d) : null; }
  function stampRow(m, now) {
    var S = m.stamps, src = "https://docs.google.com/spreadsheets/d/" + COMP_SHEET + "/edit#gid=";
    return h("div", {class: "b4-stamps"},
      stamp("Newest post", dayMs(S.postsThrough), now, 1.5, 3, S.postsThrough ? dshort(S.postsThrough) : null, src + IGP_GID),
      stamp("Post list pulled", S.postsPulled, now, 1.5, 3, null, src + IGP_GID),
      stamp("Followers as of", dayMs(S.followersThrough), now, 1.5, 3, S.followersThrough ? dshort(S.followersThrough) : null, src + "570304817"),
      stamp("Publisher ran", S.built, now, 1.5, 3, null, PULSE_SITE));
  }
  function heatMap(m) {
    var start = m.asof - STRIP + 1;
    /* Dec 1 (JD): only accounts that actually posted in the last 30 days, plus you. Checked against the
       Business Pulse data: the accounts left out have an unchanged post total and an old last-post date. */
    var shown = m.list.filter(function (b) { return b.me || (b.posts30 != null && b.posts30 > 0); });
    var list = shown.sort(function (a, b) { return (b.me - a.me) || ((b.posts30 == null ? -1 : b.posts30) - (a.posts30 == null ? -1 : a.posts30)) || a.name.localeCompare(b.name); });
    var g = h("div", {class: "b4-heat", style: "--n:" + STRIP});
    g.appendChild(h("span"));
    for (var n = start; n <= m.asof; n++) { var dd = new Date(n * DAY); g.appendChild(h("span", {class: "b4-wk"}, dd.getUTCDay() === 1 && n <= m.asof - 3 ? dshort(diso(n)) : "")); }
    g.appendChild(h("span", {class: "b4-wk b4-num"}, "30d"));
    list.forEach(function (b, ri) {
      var me = b.me ? " me" : "", first = g.children.length;
      g.appendChild(h("a", {class: "b4-name" + me, href: b.url, target: "_blank", rel: "noopener", title: b.name + " on Instagram"}, b.me ? "You" : b.name));
      for (var n2 = start; n2 <= m.asof; n2++) {
        var d = diso(n2), k = b.days[d] || 0, na = n2 < b.from;
        var tip = (b.me ? "You" : b.name) + " · " + dshort(d) + ": " + (na ? "not tracked yet" : k ? k + (k === 1 ? " new post" : " new posts") : "no new post");
        g.appendChild(k ? h("a", {class: "b4-c t" + Math.min(k, 3) + me, href: b.links[d] || b.url, target: "_blank", rel: "noopener", title: tip + (b.links[d] ? " · opens the post" : " · opens the profile")})
          : h("i", {class: "b4-c t0" + (na ? " na" : "") + me, title: tip}));
      }
      g.appendChild(h("b", {class: "b4-num" + me}, b.posts30 == null ? "…" : String(b.posts30)));
      Array.prototype.slice.call(g.children, first).forEach(function (c) { c.setAttribute("data-r", ri); });
    });
    g._rows = list.length;
    return g;
  }
  function igStats(m) {
    var tr = m.list.filter(function (b) { return b.posts30 != null; }), peers = tr.filter(function (b) { return !b.me; });
    var srt = peers.map(function (b) { return b.posts30; }).sort(function (a, b) { return a - b; });
    var med = srt.length ? (srt.length % 2 ? srt[srt.length >> 1] : (srt[srt.length / 2 - 1] + srt[srt.length / 2]) / 2) : null;
    var top = tr.slice().sort(function (a, b) { return b.posts30 - a.posts30; })[0];
    var me = m.list.filter(function (b) { return b.me; })[0];
    var lastAge = me && me.lastPost ? m.asof - dnum(me.lastPost) : null;
    var quiet = tr.filter(function (b) { return b.posts30 === 0; }).length;
    function st(l, v, s, k) { return h("div", {class: "b4-ig-st " + (k || "")}, h("span", null, l), h("b", null, v), h("small", null, s)); }
    return h("div", {class: "b4-ig-stats"},
      st("Most active", top ? top.posts30 + " posts" : "—", top ? top.name : "", ""),
      st("Typical", med != null ? (Math.round(med * 10) / 10) + " posts" : "—", "median, 30 days", ""),
      st("You", me && me.posts30 != null ? me.posts30 + (me.posts30 === 1 ? " post" : " posts") : "—", lastAge != null ? "last post " + lastAge + "d ago" : "", me && med != null && me.posts30 != null ? (me.posts30 >= med ? "good" : me.posts30 > 0 ? "warn" : "bad") : ""),
      st("Silent", quiet + " of " + tr.length, "no post in 30 days", ""));
  }
  /* Dec 1 (JD: "those should be more like widget stuff"): one tile per board, the leader in big type, the
     top three as bars scaled to the leader, and a rank chip for you. */
  function leaderList(m) {
    return h("div", {class: "b4-lead"}, m.boards.map(function (b) {
      var mx = Math.max.apply(null, b.top.map(function (x) { return Math.abs(x[b.k]); }).concat([1])), lead = b.top[0];
      return h("div", {class: "b4-board"},
        h("div", {class: "b4-eb"}, b.t, h("small", null, b.s)),
        lead ? h("div", {class: "b4-bigv"}, h("b", null, b.f(lead[b.k])), h("a", {href: lead.url, target: "_blank", rel: "noopener"}, lead.me ? "You" : lead.name)) : h("div", {class: "b4-bigv"}, h("b", null, "—")),
        h("ol", null, b.top.map(function (x, i) {
          return h("li", {class: x.me ? "me" : "", title: (x.me ? "You" : x.name) + ": " + b.f(x[b.k])}, h("span", {class: "b4-pl p" + (i + 1)}, String(i + 1)),
            h("a", {href: x.url, target: "_blank", rel: "noopener"}, x.me ? "You" : x.name),
            h("em", {class: "b4-lbar"}, h("i", {style: "width:" + Math.max(4, Math.round(Math.abs(x[b.k]) / mx * 100)) + "%"})));
        })),
        h("div", {class: "b4-you" + (b.me && b.me.place <= 3 ? " top" : "")}, b.me ? (b.me.place <= 3 ? "You're in the top three" : "You: " + b.me.place + " of " + b.me.of + ", " + b.f(b.me.v)) : (!b.top.length && b.k !== "posts30" && m.stamps.followersThrough ? "Followers pull stalled since " + dshort(m.stamps.followersThrough) : "You: not ranked")));
    }));
  }
  function igCard(api) {
    var m = pulseModel(api);
    var link = h("a", {href: PULSE_SITE, target: "_blank", rel: "noopener", class: "b4-open", title: "Open Business Pulse"}, "Pulse ↗");
    if (!m) return h("section", {class: "hc b4-ig"}, h("div", {class: "hc-empty"}, PULSE.err || "Reading Business Pulse…"));
    var heat = heatMap(m), roll = h("span", {class: "b4-roll"}, "Rolling last 30 days, today at the right");
    var card = h("section", {class: "hc b4-ig", "data-src": "https://docs.google.com/spreadsheets/d/" + COMP_SHEET + "/edit#gid=570304817"},
      h("div", {class: "b4-ig-top"}, igStats(m), link),
      h("div", {class: "b4-heat-w"}, heat,
        h("div", {class: "b4-leg"}, roll, h("i", {class: "b4-c t0"}), "none", h("i", {class: "b4-c t1"}), "1", h("i", {class: "b4-c t2"}), "2", h("i", {class: "b4-c t3"}), "3+",
          h("em", null, m.perma ? "click a square for the post" : "click a square for the account")),
        stampRow(m, nowOf(api))));
    /* No inner scroll (JD, Dec 12): the grid shows the busiest accounts that fit (you first); the legend says how many. */
    var busy = false;
    function fitHeat() {
      if (busy || !card.isConnected) return; busy = true;
      var n = heat._rows; Array.prototype.forEach.call(heat.querySelectorAll("[data-r]"), function (c) { c.style.display = ""; });
      var guard = 0;
      while (n > 1 && card.scrollHeight > card.clientHeight + 1 && guard++ < 200) {
        n--; Array.prototype.forEach.call(heat.querySelectorAll('[data-r="' + n + '"]'), function (c) { c.style.display = "none"; });
      }
      roll.textContent = n < heat._rows ? "Busiest " + n + " of " + heat._rows + " accounts, last 30 days" : "Rolling last 30 days, today at the right";
      busy = false;
    }
    requestAnimationFrame(function () { requestAnimationFrame(fitHeat); });
    if (window.ResizeObserver) new ResizeObserver(function () { requestAnimationFrame(fitHeat); }).observe(card);
    return card;
  }
  function leadCard(api) {
    var m = pulseModel(api);
    return m ? h("section", {class: "hc b4-leadcard"}, leaderList(m)) : null;
  }
  /* Accuracy bar (Dec 8 2026, JD: "only really useful, verified things, always a link to the source").
     An item is shown only when it has a source link AND its grade is Exact, Confirmed or Corroborated.
     Items built here from Business Pulse's own pulls (a Facebook page's newest post date, an Instagram
     post from the IG Posts tab) are Exact and carry the page or post link. Everything else is hidden and
     counted, never silently dropped. */
  var VERIFIED = /^(exact|confirmed|corroborated)/i;
  function socialEvents(api, m) {
    var out = [], now = nowOf(api), cut = now - 10 * DAY, D = PULSE.data;
    if (!D || !m) return out;
    var seenFb = {};
    (D.fbActivity || []).forEach(function (r) {
      var t = ms(r.last_post_date); if (!t || t < cut || !r.fb_url || r.kind === "own" || r.id === JD_ID) return;
      var k = r.id + r.last_post_date; if (seenFb[k]) return; seenFb[k] = 1;
      out.push({t: t, kind: "Facebook", biz: cleanName(r.name), text: cleanName(r.name) + " posted on Facebook.", link: r.fb_url, grade: "Exact", src: "Facebook page pull"});
    });
    Object.keys(m.posts || {}).forEach(function (hnd) {
      var who = m.names[hnd]; if (!who || who.me) return;
      (m.posts[hnd] || []).forEach(function (p) {
        var t = ms(p.date); if (!t || t < cut || !p.permalink) return;
        out.push({t: t, kind: "Instagram", biz: who.name, text: who.name + " posted " + (/VIDEO/i.test(p.type || "") ? "a reel" : /CAROUSEL/i.test(p.type || "") ? "a carousel" : "a photo") + " on Instagram.", link: p.permalink, grade: "Exact", src: "IG Posts tab"});
      });
    });
    return out;
  }
  function feedModel(api) {
    var now = nowOf(api), cm = compModel(api), m = pulseModel(api);
    var all = cm.moves.filter(function (x) { return x.kind !== "System" && x.kind !== "AI search" && !/instagram|\big\b/i.test(x.text); });
    var ok = [], hidden = {nolink: 0, grade: 0};
    all.forEach(function (x) { if (!x.link) hidden.nolink++; else if (!VERIFIED.test(x.grade || "")) hidden.grade++; else { x.src = "Competitor Watch"; ok.push(x); } });
    var soc = socialEvents(api, m).sort(function (a, b) { return b.t - a.t; });
    var rows = ok.concat(soc).sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    var newestMove = cm.moves.length ? cm.moves[0].t : null;
    return {rows: rows, hidden: hidden, nHidden: hidden.nolink + hidden.grade, cm: cm, newest: rows.length ? rows[0].t : null, newestMove: newestMove, nSoc: soc.length};
  }
  var FEED = {start: 0, per: 0};
  function feedCard(api) {
    var now = nowOf(api), fm = feedModel(api), cm = fm.cm, rows = fm.rows.slice(0, window.innerWidth <= 1100 ? 20 : 60);
    var counts = {}; fm.rows.forEach(function (x) { if (x.t && now - x.t < 7 * DAY) counts[x.kind] = (counts[x.kind] || 0) + 1; });
    var KC = {Facebook: "#60a5fa", Instagram: "#f472b6"};
    if (FEED.start >= rows.length) FEED.start = 0;
    var list = h("div", {class: "b4-feed"}, rows.slice(FEED.start).map(function (x) {
      return h("div", {class: "b4-fi"},
        h("div", {class: "b4-fh"}, h("i", {style: "background:" + (KC[x.kind] || kindCol(x.kind))}), h("b", null, x.kind), h("span", {title: x.t ? new Date(x.t).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) : ""}, x.t ? dshort(etIso(x.t)) + " \u00b7 " + agoShort(x.t, now) : "")),
        h("div", {class: "b4-ft"}, h("a", {href: x.link, target: "_blank", rel: "noopener", title: "Source: " + (x.src || "link") + " \u00b7 " + (x.grade || "")}, x.text), h("small", {class: "b4-src"}, x.src || "", x.grade ? " \u00b7 " + x.grade : "")));
    }));
    if (!rows.length) list.appendChild(h("div", {class: "hc-empty", "data-nofit": "1"}, cm.src === "loading" ? "Reading activity\u2026" : "No verified activity yet."));
    /* Paged, never scrolled: the list shows the items that fit; Newer / Older step through the rest. */
    var pager = h("div", {class: "b4-pager"});
    function page(shown) {
      FEED.per = shown;
      pager.innerHTML = "";
      if (!rows.length || (shown >= rows.length && FEED.start === 0)) return;
      var from = FEED.start + 1, to = Math.min(rows.length, FEED.start + shown);
      pager.appendChild(h("button", {type: "button", class: "b4-pg", "aria-label": "Newer items", disabled: FEED.start === 0 ? "" : null, onclick: function () { FEED.start = Math.max(0, FEED.start - Math.max(1, FEED.per)); repaintFeed(); }}, "\u2039 Newer"));
      pager.appendChild(h("span", {class: "b4-pgn"}, from + "\u2013" + to + " of " + rows.length));
      pager.appendChild(h("button", {type: "button", class: "b4-pg", "aria-label": "Older items", disabled: to >= rows.length ? "" : null, onclick: function () { FEED.start = Math.min(rows.length - 1, FEED.start + Math.max(1, FEED.per)); repaintFeed(); }}, "Older \u203a"));
    }
    var foot = h("div", {class: "b4-feedfoot"},
      stamp("Newest item", fm.newest, now, 1.5, 3),
      stamp("Moves tab written", fm.newestMove, now, 3, 7, null, "https://docs.google.com/spreadsheets/d/" + COMP_SHEET + "/edit#gid=" + COMP_MOVES_GID),
      fm.nHidden ? h("span", {class: "b4-hid", title: "Hidden: " + fm.hidden.nolink + " with no source link, " + fm.hidden.grade + " not Exact, Confirmed or Corroborated"}, fm.nHidden + " hidden: not verified") : null);
    var sec = h("section", {class: "hc b4-side", "data-src": "https://docs.google.com/spreadsheets/d/" + COMP_SHEET + "/edit#gid=" + COMP_MOVES_GID},
      h("div", {class: "hc-h"}, h("h3", null, "Activity"), h("span", {class: "hc-r"}, Object.keys(counts).length ? Object.keys(counts).map(function (k) { return counts[k] + " " + k.toLowerCase(); }).join(" \u00b7 ") + " this week" : "")),
      list, pager, foot);
    var run = CC.fitList ? CC.fitList(list, page) : null;
    function repaintFeed() { if (!sec.isConnected) return; var n = feedCard(api); sec.replaceWith(n); }
    return sec;
  }
  function ledgerStrip(api) {
    var L = ledgerTiles(api), ldUrl = cfg(api, "ledger_dashboard_url"), lsUrl = cfg(api, "ledger_sheet_url");
    var strip = h("div", {class: "b4-led"}, L.tiles.map(function (t) {
      var inner = [h("span", null, t.l), h("b", null, t.v == null ? "—" : String(t.v)), h("small", null, t.s || ""),
        h("em", {class: "b4-nx"}, t.next || ""), h("u", {class: "b4-go"}, (t.goL || "") + " →")];
      var cls = "b4-ls b4-lsl " + (t.k || "n"), tip = (t.s || "") + " · " + (t.next || "") + " · " + (t.goL || "");
      var href = t.go === "ledger" ? ldUrl : t.go === "sheet" ? lsUrl : "";
      if (t.go === "leads" && api.go && CC.views.Leads) return h("button", {type: "button", class: cls, title: tip, onclick: function () { api.go("leads"); }}, inner);
      if (href) return h("a", {class: cls, href: href, target: "_blank", rel: "noopener", title: tip}, inner);
      return h("div", {class: "b4-ls " + (t.k || "n"), title: t.s || ""}, inner.slice(0, 3), h("em", {class: "b4-nx"}, t.next || ""));
    }));
    return {node: strip, L: L};
  }

  /* ---------- website & listings watch (renamed from Social & Website Watch, Dec 3 2026) ---------- */
  /* Seed snapshot (Nov 28): used only until the sheet is registered. LinkedIn date comes from Buffer's
     sent posts; the website date is the last known mention of a site update, marked as a guess. */
  var SOCW_SEED = {
    channels: [
      {channel: "LinkedIn", last_post: "2026-11-29", target_days: 7, source: "Buffer sent posts", checked: "2026-12-07"},
      {channel: "Instagram", last_post: "", target_days: 7, source: "not wired"},
      {channel: "Facebook", last_post: "", target_days: 14, source: "not wired"},
      {channel: "Google Business Profile", last_post: "", target_days: 14, source: "not wired"}],
    website: [{site: "Main site", last_update: "2026-03-19", target_days: 30, source: "guess"}]
  };
  function ageState(d, target) { if (d == null) return "off"; return d <= target ? "good" : d <= target * 2 ? "warn" : "bad"; }
  function socwModel(api) {
    var ch = asObjects(S_CH), web = asObjects(S_WEB), src = ch ? "sheet" : "seed", now = nowOf(api);
    ch = (ch || SOCW_SEED.channels).filter(function (r) { return r.channel; });
    /* Dec 12 2026 (JD: "the Instagram post is stale, I've posted"): the Channels tab date for Instagram is typed by hand. The
       newest of that and the Business Pulse IG Posts list for your own account wins, so a post shows up as soon as the daily pull sees it. */
    try {
      var pm = pulseModel(api), mine = pm && pm.list.filter(function (b) { return b.me; })[0];
      if (mine && mine.lastPost) ch = ch.map(function (r) {
        if (!/^instagram$/i.test(String(r.channel).trim()) || String(r.last_post || "").slice(0, 10) >= mine.lastPost) return r;
        var o = {}; Object.keys(r).forEach(function (k) { o[k] = r[k]; });
        o.last_post = mine.lastPost; o.source = "Business Pulse IG Posts"; o.checked = pm.stamps.postsPulled ? etIso(pm.stamps.postsPulled) : o.checked; return o;
      });
    } catch (e) {}
    web = (web || SOCW_SEED.website).filter(function (r) { return r.site; });
    /* The Website tab is an append-only change log: show the newest date for each site, not every row. */
    var newestBy = {}; web.forEach(function (r) { var k = r.site, t = ms(r.last_update) || 0; if (!newestBy[k] || t > newestBy[k].t) newestBy[k] = {t: t, r: r}; });
    web = Object.keys(newestBy).map(function (k) { return newestBy[k].r; });
    function row(name, date, target, source, kind, checked) {
      var real = source;
      var t = ms(date), d = t ? Math.max(0, dayDelta(now, t)) : null, tg = Number(target) || 7;
      return {name: name, d: d, target: tg, k: ageState(d, tg), src: source || "", kind: kind, date: date || "", checked: checked || "", real: real || ""};
    }
    return {src: src,
      channels: ch.map(function (r) { return row(r.channel, r.last_post, r.target_days, r.source, "post", r.checked); }),
      website: web.map(function (r) { return row(r.site, r.last_update, r.target_days, r.source, "update", r.checked); })};
  }
  function socwRow(r) {
    var V_ = V(), cap = r.target * 3;
    return h("div", {class: "bz3-sw " + r.k},
      h("div", {class: "bz3-sw-n"}, h("b", null, r.name), h("small", null, r.d == null ? "No date on file" + (r.src === "not wired" ? ", not wired yet" : "") : dshort(String(r.date).slice(0, 10)) + " · goal every " + r.target + " d" + (r.src === "guess" ? " · date is a guess" : "")),
        h("small", {class: "bz3-sw-chk", title: r.real || ""}, (r.checked ? "checked " + dshort(String(r.checked).slice(0, 10)) : "check date missing") + (r.real ? " · " + String(r.real).replace(/\s*\(.*$/, "").slice(0, 38) : ""))),
      h("div", {class: "bz3-sw-m"}, r.d == null ? V_.placeholder("meter") : V_.meter(Math.min(r.d, cap), cap, r.k, {target: r.target})),
      h("div", {class: "bz3-sw-v", style: "color:" + V_.col(r.k)}, r.d == null ? "—" : String(r.d), h("span", null, r.d == null ? "" : r.d === 1 ? " day" : " days")));
  }
  function socwCard(api) {
    var m = socwModel(api);
    var right = h("span", null, m.src === "sheet" ? "" : "Snapshot (sheet not read) · ",
      h("a", {href: sheetLink(SOCW_SHEET, SOCW_CHANNELS_GID), target: "_blank", rel: "noopener", class: "bz3-link"}, "Open sheet ↗"));
    var worst = m.channels.concat(m.website).filter(function (r) { return r.d != null; }).sort(function (a, b) { return b.d / b.target - a.d / a.target; })[0];
    /* The Website tab can hold a dozen items: show the three furthest past their goal, the rest stay in the sheet (no scrolling, no overprint). */
    var webShown = m.website.slice().sort(function (a, b) { return (b.d == null ? -1 : b.d / b.target) - (a.d == null ? -1 : a.d / a.target); }).slice(0, 3);
    var body = h("div", {class: "bz3-socw"},
      h("div", {class: "bz3-eb"}, "Days since last post"),
      m.channels.map(socwRow),
      h("div", {class: "bz3-eb"}, "Days since last website update"),
      webShown.map(socwRow),
      m.website.length > webShown.length ? h("div", {class: "bz3-more"}, "+" + (m.website.length - webShown.length) + " more site changes in the sheet") : null,
      h("div", {class: "hc-legend"}, h("span", null, h("i", {class: "sw", style: "background:var(--green)"}), "on schedule"), h("span", null, h("i", {class: "sw", style: "background:var(--amber)"}), "up to 2× late"), h("span", null, h("i", {class: "sw", style: "background:var(--red)"}), "more than 2× late"), h("span", null, h("i", {class: "sw dash"}), "no data yet")),
      worst && worst.k === "bad" ? h("div", {class: "hc-alarm bad"}, h("i"), h("span", null, worst.name + " has gone " + worst.d + " days without a" + (worst.kind === "post" ? " post" : "n update") + " (goal: every " + worst.target + ").")) : null);
    var node = card("Website & Listings Watch", right, body, "bz3-c-socw");
    if (CC.fitList) CC.fitList(body);
    return {node: node, model: m};
  }

  function card(title, right, body, cls) {
    return h("section", {class: "hc " + (cls || "")}, h("div", {class: "hc-h"}, h("h3", null, title), right ? h("div", {class: "hc-r"}, right) : null), h("div", {class: "hc-b"}, body));
  }

  CC.views.Business = function (api) {
    var ldUrl = cfg(api, "ledger_dashboard_url"), lsUrl = cfg(api, "ledger_sheet_url");
    var page = h("div", {class: "hp-wrap hp-canvas bz3 b4"});
    page.appendChild(h("div", {class: "hp-head", "aria-label": "Business"},
      CC.views.Leads ? h("button", {type: "button", class: "hp-next", onclick: function () { api.go("leads"); }}, "Leads →") : null,
      CC.views.GrowthQueue ? h("button", {type: "button", class: "hp-next", onclick: function () { api.go("queue"); }}, "Growth Queue →") : null,
      CC.views.Partners ? h("button", {type: "button", class: "hp-next", onclick: function () { api.go("partners"); }}, "Partners →") : null,
      h("button", {type: "button", class: "hp-next", onclick: function () { CC.infoStart = CC.infoStart || {}; CC.infoStart.BusinessData = "bexp"; api.go("business-data"); }}, "Expenses →"),
      h("button", {type: "button", class: "hp-next", onclick: function () { CC.infoStart = CC.infoStart || {}; CC.infoStart.BusinessData = "d26"; api.go("business-data"); }}, "Flight logs →"),
      ldUrl ? h("a", {href: ldUrl, target: "_blank", rel: "noopener", class: "hp-next"}, "Open Ledger ↗") : null,
      lsUrl ? h("a", {href: lsUrl, target: "_blank", rel: "noopener", class: "hp-next"}, "Ledger sheet ↗") : null));
    var body = h("div", {class: "b4-grid"});
    page.appendChild(body);
    function paint() {
      var ls = ledgerStrip(api), L = ls.L;
      var sw = socwCard(api);
      body.innerHTML = "";
      body.appendChild(h("div", {class: "b4-main"}, ls.node,
        h("div", {class: "b4-row3"},
          h("div", {class: "b4-colA"}, igCard(api), CC.partners ? CC.partners.card(api) : null),
          leadCard(api),
          sw.node)));
      body.appendChild(feedCard(api));
      /* Wall v3: last competitor post, waiting on you, channel ages, next shoot */
      if (CC.setCatAnswers) (function () {
        var pm = pulseModel(api), lastC = null;
        if (pm) pm.list.forEach(function (b) { if (b.me || !b.lastPost) return; if (!lastC || b.lastPost > lastC.d) lastC = {d: b.lastPost, n: b.name}; });
        var short = {"LinkedIn": "LinkedIn", "Instagram": "Instagram", "Facebook": "Facebook", "Google Business Profile": "Google"};
        var nd = L.c.nextD;
        var lastT = null; if (lastC) { var mm = /^(\d{4})-(\d{2})-(\d{2})/.exec(lastC.d); if (mm) lastT = new Date(+mm[1], +mm[2] - 1, +mm[3], 12).getTime(); }
        CC.setCatAnswers("Business", {answers: [
          {w: "stat", span: 1, icon: "inbox", q: "Waiting on you", a: String(L.c.you), sub: L.c.you === 1 ? "client" : "clients", k: L.c.you ? "bad" : "good"},
          {w: "stat", span: 1, icon: "send", q: "With clients", a: String(L.c.client), sub: L.c.client === 1 ? "client" : "clients", k: "n"},
          {w: "cal", q: "Next shoot", t: L.c.nextT, a: L.c.nextT ? new Date(L.c.nextT).toLocaleDateString([], {weekday: "long", month: "long", day: "numeric", year: "numeric"}) : "None booked", k: L.c.nextD != null && L.c.nextD <= 2 ? "warn" : null},
          {w: "chips", q: "Days since your last post", chips: sw.model.channels.map(function (r) { return {l: short[r.name] || r.name, v: r.d == null ? "—" : r.d + "d", k: r.k, pct: r.d == null ? 0 : Math.min(100, r.d / ((r.target || 7) * 3) * 100)}; })},
          {w: "ago", q: "Last competitor post", icon: "trend", t: lastT, a: lastC ? lastC.n : (PULSE.err ? "Couldn't read Pulse" : "Reading…"), sub: lastC ? "on Instagram · " + dshort(lastC.d) : ""}
        ]});
      })();
      if (CC.setCatSummary) {
        var li = sw.model.channels.filter(function (r) { return r.d != null; })[0];
        var postTile = li ? {l: "Since " + li.name + " post", v: li.d + "d", k: li.k, viz: V().ring(Math.min(100, li.d / (li.target * 3) * 100), li.k, {size: 56, label: li.d, sub: "days"})} : null;
        CC.setCatSummary("Business", L.c.you + " on you · " + L.c.client + " waiting on client", false, [
          {value: String(L.c.sched), label: "Scheduled", k: "n"},
          {value: L.tiles[5].v, label: "Next shoot", k: L.tiles[5].k},
          li ? {value: li.d + "d", label: "Since " + li.name + " post", k: li.k} : {value: "—", label: "Since last post"}
        ], function () { var T = ledgerTiles(api).tiles; return V().heroTiles([T[0], T[1], postTile || T[5]]); });
      }
    }
    paint();
    CC.crm.load(api, paint);
    loadPulse(paint);
    load(api, COMP_SHEET, COMP_MOVES_GID, C_MOVES, paint, 2000);
    load(api, COMP_SHEET, COMP_ROSTER_GID, C_ROSTER, paint, 500);
    load(api, SOCW_SHEET, SOCW_CHANNELS_GID, S_CH, paint, 200);
    load(api, SOCW_SHEET, SOCW_WEBSITE_GID, S_WEB, paint, 200);
    load(api, COMP_SHEET, IGP_GID, IGP, paint, 4000);
    return page;
  };
  CC.biz = {COMP_SHEET: COMP_SHEET, SOCW_SHEET: SOCW_SHEET, maskMoney: maskMoney};
})();
