/* CENTCOM (was Sentcom, before that Local / CENTCOM). Owner: Atlas (claude).
   Nov 29, 2026, JD's first brief: a smooth map of local happenings around Potsdam with small icons by type,
   incidents by type for the month, trends, a typical profile, every feed entry linking to its source with
   what / where / when / source, and never any duplicate entries.
   Nov 29 evening, JD's second brief: the name is always CENTCOM (all caps). Two pages with a tab bar:
     Scanner = dispatch calls (map, month by type, trend, typical call, towns, hour heatmap, live feed).
     Events  = local happenings with the same footprint (map, month by kind, per week, next up, towns,
               4-week calendar, activity feed with the date in the same spot on every card).
   Every feed card carries a liveness dot and its age; maps open on and snap back to Potsdam village.

   Data: CENTCOM sheet (Apollo's pipeline), read through the shared caches in cc-categories.js
   (CC._centcom). Scanner tab = dispatch posts. Feed tab = local happenings.
   Incident type, age, sex and town are a light text read of the dispatch sentence, not sheet columns.
   Event kind is a light text read of the title and source.
   Maps: Leaflet 1.9.4 (cdnjs) on Esri tiles, one map per page, created once and kept alive across
   repaints; only the marker layer changes.
   Places are matched against a small built-in gazetteer of North Country towns and Potsdam landmarks;
   anything we cannot place is counted, never guessed onto the map. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  if (!CC._centcom) return;
  var X = CC._centcom, col = X.col, ms = X.ms, fmtCell = X.fmtCell;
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
  var EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]/gu;
  function clean(v) { return v == null ? "" : String(v).replace(EMOJI_RE, "").replace(/\s{2,}/g, " ").trim(); }
  var DAY = 86400000;

  /* ---------- date sanity (shared) ----------
     Rejects dates that cannot be right for a live feed: before 2015 (1844, 1944 ... from bad parsing of
     anniversaries and history posts) or more than `aheadDays` in the future (past dates parsed into
     next year). Returns the time or null. */
  CC.saneTime = function (v, aheadDays) {
    var t = typeof v === "number" ? v : ms(v);
    if (t == null) return null;
    var y = new Date(t).getFullYear();
    if (y < 2015) return null;
    if (t > Date.now() + (aheadDays == null ? 400 : aheadDays) * DAY) return null;
    return t;
  };

  /* ---------- incident types ---------- */
  var TYPES = [
    {k: "mva", l: "Car accident", c: "#ffd23f", re: /\bmva\b|motor vehicle|car (?:into|vs|versus)|crash|rollover|vehicle accident|collision|pedestrian struck/i,
      d: "M5 16.5h14 M6.5 16.5V19 M17.5 16.5V19 M4 16.5v-4l2-5.5h12l2 5.5v4 M4.5 12h15"},
    {k: "fire", l: "Fire", c: "#ff3b30", re: /on fire|structure fire|house fire|chimney|brush fire|vehicle fire|smoke (?:showing|in|from)|arcing|flames|working fire/i,
      d: "M12 21c-4 0-6.5-2.6-6.5-6.2 0-3.4 2.6-5.3 3.6-8.3 1.6 1.5 2 3 2 4.4C12.6 9 14 6.6 13.6 3c3.3 2.3 4.9 6.2 4.9 9.6 0 5-2.6 8.4-6.5 8.4z"},
    {k: "alarm", l: "Fire alarm", c: "#ff8a2a", re: /alarm/i,
      d: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z M10 20.5h4"},
    {k: "cardiac", l: "Unresponsive", c: "#ff4fa3", re: /unresponsive|unconscious|\bcpr\b|cardiac|chest pain|not breathing|overdose/i,
      d: "M3 12h4l2-5 3 10 2-5h7"},
    {k: "fall", l: "Fall", c: "#9b6dff", re: /\bfall|fallen|\bfell\b|lift assist|lifeline/i,
      d: "M13 4.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M9 21l2-7-3-3 2-4 4 3h3 M4 21h16"},
    {k: "sick", l: "Sick call", c: "#3ea8ff", re: /sick|abdominal|altered|faint|syncop|seizure|breathing|medical|pain|injur|bleed|stroke|diabet|nause|weak/i,
      d: "M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"},
    {k: "police", l: "Police", c: "#2ee6a6", re: /\bpolice\b|trooper|sheriff|arrest/i,
      d: "M12 3l7 3v5c0 5-3.2 8.4-7 10-3.8-1.6-7-5-7-10V6z"},
    {k: "other", l: "Other call", c: "#8a93a6", re: /./, d: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"}
  ];
  var EVT = {k: "event", l: "Happening", c: "#4fbfb0", d: "M4 6.5h16v13.5H4z M4 10.5h16 M8.5 4v4 M15.5 4v4"};
  var TYPE_BY = {}; TYPES.forEach(function (t) { TYPE_BY[t.k] = t; }); TYPE_BY.event = EVT;
  function classify(text) {
    var s = String(text || "");
    for (var i = 0; i < TYPES.length; i++) {
      var t = TYPES[i];
      if (t.k === "alarm" && TYPES[1].re.test(s)) continue; // "alarm ... on fire" is a fire
      if (t.re.test(s)) return t;
    }
    return TYPE_BY.other;
  }
  function icon(d, size) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", size || 14); s.setAttribute("height", size || 14); s.setAttribute("aria-hidden", "true");
    var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "2"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
    s.appendChild(p); return s;
  }
  function iconHtml(d, size) { return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }

  /* ---------- event kinds (Events page) ---------- */
  var ETYPES = [
    {k: "sport", l: "Sports", c: "#3ea8ff", re: /hockey|soccer|basketball|volleyball|golf|football|lacrosse|softball|baseball|athlet|\bvs\.?\b|tournament|\bmsoc\b|\bwsoc\b|\bwvb\b|\bmgolf\b|swim|\btrack\b|\bski|curling|wrestl|\bgame\b/i,
      d: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9 M12 3c-2.5 2.6-3.8 5.6-3.8 9s1.3 6.4 3.8 9 M3.5 9h17 M3.5 15h17"},
    {k: "arts", l: "Music and arts", c: "#9b6dff", re: /concert|music|\bband\b|theat|\bart\b|arts\b|gallery|film|movie|\bshow\b|crane|choir|perform|dance|recital|orchestra|open mic|comedy/i,
      d: "M9 18V5l11-2v13 M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"},
    {k: "food", l: "Food and markets", c: "#ffd23f", re: /market|farmers|\bfood\b|dinner|breakfast|brunch|lunch|bake|tasting|brew|wine|vendor|pancake|supper|potluck|cafe/i,
      d: "M4 3v7a3 3 0 0 0 6 0V3 M7 3v18 M17 21V3c-2 1.5-3 4-3 7s1 4 3 4"},
    {k: "community", l: "Community", c: "#2ee6a6", re: /library|church|fundraiser|benefit|meeting|volunteer|parade|festival|holiday|santa|tree lighting|craft|\bfair\b|reopen|museum|history|club|drive\b|blood|workshop|story ?time/i,
      d: "M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M21 21v-2a4 4 0 0 0-3-3.9 M15 3.1a4 4 0 0 1 0 7.8"},
    {k: "campus", l: "Campus", c: "#ff5fa2", re: /clarkson|suny|\bslu\b|student|campus|semester|class(?:es)?\b|career|alumni|graduat|commencement|finals/i,
      d: "M2 9l10-5 10 5-10 5z M6 11v5c3 2 9 2 12 0v-5 M22 9v6"},
    {k: "other", l: "Other", c: "#8a93a6", re: /./, d: EVT.d}
  ];
  var ETYPE_BY = {}; ETYPES.forEach(function (t) { ETYPE_BY[t.k] = t; });
  function classifyEvent(text) {
    var s = String(text || "");
    for (var i = 0; i < ETYPES.length; i++) if (ETYPES[i].re.test(s)) return ETYPES[i];
    return ETYPE_BY.other;
  }

  /* ---------- places ---------- */
  var PLACES = [
    /* Potsdam landmarks first (most specific wins) */
    ["Clarkson University", 44.6640, -74.9990, /clarkson (?:quad|university|hill|campus)|\bclarkson\b(?!.*online)|cubbly|cheel/i],
    ["SUNY Potsdam", 44.6727, -74.9896, /suny potsdam|pierrepont ave|crane school|potsdam state/i],
    ["SUNY Canton", 44.6052, -75.1830, /suny canton/i],
    ["St. Lawrence University", 44.5893, -75.1607, /st\.? lawrence university|\bslu\b/i],
    ["Downtown Potsdam", 44.6697, -74.9817, /market st|downtown potsdam|raymond st|main st(?:reet)?,? potsdam|ives park|elm st/i],
    ["Maple St, Potsdam", 44.6745, -74.9720, /maple st/i],
    ["Mayfield Dr, Potsdam", 44.6765, -74.9655, /mayfield/i],
    ["Munson St, Potsdam", 44.6660, -74.9790, /munson/i],
    ["Potsdam Hospital", 44.6596, -74.9776, /canton-potsdam hospital|leroy st/i],
    /* towns */
    ["Potsdam", 44.6698, -74.9813, /potsdam/i], ["Canton", 44.5956, -75.1691, /canton/i], ["Norwood", 44.7509, -74.9946, /norwood/i],
    ["Norfolk", 44.8006, -74.9916, /norfolk/i], ["Pierrepont", 44.5395, -75.0060, /pierrepont/i], ["Hannawa Falls", 44.6131, -74.9724, /hannawa/i],
    ["Parishville", 44.6278, -74.8141, /parishville/i], ["Colton", 44.5559, -74.9405, /\bcolton/i], ["Madrid", 44.7509, -75.1310, /madrid/i],
    ["Massena", 44.9281, -74.8919, /massena/i], ["Ogdensburg", 44.6942, -75.4863, /ogdensburg/i], ["Waddington", 44.8656, -75.2027, /waddington/i],
    ["Louisville", 44.8800, -74.9800, /louisville/i], ["Brasher Falls", 44.8095, -74.7768, /brasher/i], ["Winthrop", 44.7967, -74.8124, /winthrop|stockholm/i],
    ["Gouverneur", 44.3367, -75.4633, /gouverneur/i], ["Lisbon", 44.7262, -75.3216, /lisbon/i], ["Russell", 44.4270, -75.1521, /russell/i],
    ["Hermon", 44.4670, -75.2313, /hermon/i], ["DeKalb", 44.4634, -75.3471, /de ?kalb/i], ["Heuvelton", 44.6170, -75.4047, /heuvelton/i],
    ["Malone", 44.8486, -74.2949, /malone/i], ["Tupper Lake", 44.2237, -74.4643, /tupper/i], ["Saranac Lake", 44.3295, -74.1313, /saranac/i],
    ["Lake Placid", 44.2795, -73.9799, /lake placid/i], ["Watertown", 43.9748, -75.9108, /watertown|thompson park/i], ["Clayton", 44.2395, -76.0857, /clayton/i],
    ["Alexandria Bay", 44.3359, -75.9180, /alexandria bay/i], ["Plattsburgh", 44.6995, -73.4529, /plattsburgh/i], ["Lowville", 43.7867, -75.4924, /lowville/i],
    ["Philadelphia", 44.1542, -75.7088, /philadelphia,? ny|martin's greenhouse/i]
  ];

  /* ---------- street-address geocoding (Dec 1, JD: "435 Sweeney Rd" was pinned in the wrong Sweeney Road) ----------
     A street address in a dispatch line used to be pinned at its town's centre with a small random offset,
     which made it look exact when it was not. Now each address is looked up on OpenStreetMap (Nominatim),
     limited to St. Lawrence County and its neighbours, one lookup per 1.2 s, and the answer is kept in this
     browser. The result must land within 12 km of the town the dispatch names; otherwise it is rejected.
     Until an address is found (or if it cannot be found) the pin stays at the town centre and the popup
     says so, instead of implying a street-level spot. */
  var GEO = {c: {}, q: [], busy: false, cb: null, N: 0};
  try { GEO.c = JSON.parse(localStorage.getItem("cc_geo_v2") || "{}") || {}; } catch (e) {}
  function geoSave() { try { localStorage.setItem("cc_geo_v2", JSON.stringify(GEO.c)); } catch (e) {} }
  function km(a, b, c, d) { var R = 6371, dl = (c - a) * Math.PI / 180, dn = (d - b) * Math.PI / 180, x = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a * Math.PI / 180) * Math.cos(c * Math.PI / 180) * Math.sin(dn / 2) * Math.sin(dn / 2); return 2 * R * Math.asin(Math.sqrt(x)); }
  function geoTown(name) { return String(name || "").replace(/^.*, /, "").replace(/^(Downtown|Clarkson University|SUNY Potsdam|Potsdam Hospital)$/i, "Potsdam").replace(/^(Maple|Mayfield|Munson) (St|Dr)$/i, "Potsdam"); }
  function geoLookup(addr, town, centre) {
    var key = (addr + "|" + town).toLowerCase(), hit = GEO.c[key];
    if (hit !== undefined) return hit;           /* object = found, false = looked up and not found */
    if (GEO.q.some(function (j) { return j.key === key; })) return undefined;
    GEO.q.push({key: key, addr: addr, town: town, centre: centre}); geoRun(); return undefined;
  }
  function geoRun() {
    if (GEO.busy || !GEO.q.length) return;
    GEO.busy = true; var j = GEO.q.shift();
    var u = "https://nominatim.openstreetmap.org/search?format=json&limit=3&countrycodes=us&bounded=1&viewbox=-75.75,45.12,-74.3,44.2&q=" + encodeURIComponent(j.addr + ", " + j.town + ", NY");
    fetch(u, {headers: {"Accept": "application/json"}}).then(function (r) { return r.json(); }).then(function (a) {
      var best = null;
      (a || []).forEach(function (r) { var la = +r.lat, ln = +r.lon, d = km(j.centre[0], j.centre[1], la, ln); if (d <= 12 && (!best || d < best.d)) best = {lat: la, lng: ln, d: d}; });
      GEO.c[j.key] = best ? {lat: best.lat, lng: best.lng} : false; geoSave();
    }).catch(function () { /* network trouble: leave unresolved, retry on a later paint */ }).then(function () {
      setTimeout(function () { GEO.busy = false; if (GEO.cb) GEO.cb(); geoRun(); }, 1200);
    });
  }
  function PCENTRE(town, pl) { for (var i = 0; i < PLACES.length; i++) if (PLACES[i][0] === town) return [PLACES[i][1], PLACES[i][2]]; return [pl.lat, pl.lng]; }
  function hash(s) { var x = 0; s = String(s); for (var i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return x; }
  /* Agency names ("Potsdam Rescue", "Canton Fire") say who answered, not where it happened, so they
     are taken out before matching a town. If no town is left, the answering agency's home town is used. */
  var AGENCY_RE = /\b(Potsdam|Canton|Norfolk|Norwood|Massena|Madrid|Parishville|Colton|Hannawa)\s+(?:Volunteer\s+)?(?:Rescue|Fire|ALS|EMS|Police|PD|Ambulance)(?:\s+(?:and|&)\s+(?:Fire|Rescue|EMS))?(?:\s+(?:Dept|Department))?/gi;
  function placeOf(text, key) {
    var raw = String(text || ""), agency = null;
    var s = raw.replace(AGENCY_RE, function (m, town) { if (!agency) agency = town; return " "; }).replace(/mutual aid (?:to|for)\s+/i, " ");
    var hit = placeMatch(s, key);
    if (hit || !agency) return hit;
    hit = placeMatch(agency, key); if (hit) hit.approx = true;
    return hit;
  }
  function placeMatch(s, key) {
    for (var i = 0; i < PLACES.length; i++) {
      var p = PLACES[i];
      if (p[3].test(s)) {
        /* small, stable offset so several pins in one town do not sit on top of each other */
        var hh = hash(key || s), town = i >= 9, sp = town ? 0.006 : 0.0015;
        return {name: p[0], lat: p[1] + ((hh & 255) / 255 - 0.5) * sp, lng: p[2] + (((hh >> 8) & 255) / 255 - 0.5) * sp * 1.4};
      }
    }
    return null;
  }

  /* ---------- models ---------- */
  function scannerModel() {
    var c = X.caches.scanner; if (!c.rows) return null;
    var H = c.header, iT = col(H, "text"), iC = col(H, "captured_at"), iL = col(H, "link"), iS = col(H, "source");
    var seen = {}, out = [];
    c.rows.forEach(function (r) {
      var t = CC.saneTime(r[iC], 1), txt = clean(fmtCell(r[iT]));
      if (!t || !txt) return;
      var key = (iL != null && r[iL]) || txt.toLowerCase().slice(0, 80);
      if (seen[key]) return; seen[key] = 1;
      var ty = classify(txt), age = /(\d{1,3})[- ]year[- ]old/i.exec(txt), sex = /\b(female|woman|girl|lady)\b/i.test(txt) ? "F" : /\b(male|man|boy|gentleman)\b/i.test(txt) ? "M" : null;
      var pl = placeOf(txt, key), addr = /\b(\d{1,5} [A-Z][\w.]*(?: [A-Z][\w.]*){0,3} (?:St|Street|Rd|Road|Ave|Avenue|Dr|Drive|Highway|Route|Ln|Lane|Way|Pl|Place)\b\.?)/.exec(txt);
      out.push({t: t, text: txt, type: ty, age: age ? +age[1] : null, sex: sex, place: pl, addr: addr ? addr[1] : "", link: iL != null ? r[iL] : "", src: iS != null ? clean(r[iS]) : "Scanner"});
    });
    return out.sort(function (a, b) { return b.t - a.t; });
  }
  /* Events: one row per id, then one row per (title, day). Titles that only differ after a shared
     "Label:" prefix from one source on one day ("VENDOR SPOTLIGHT: Curated Calm", "VENDOR SPOTLIGHT:
     Mema's Chalk Magic" ...) collapse into one series row, so the list never shows a wall of near
     copies. This is the guard JD asked for: whatever the sheet holds, the page shows each thing once. */
  function feedModel() {
    var c = X.caches.feed; if (!c.rows) return null;
    var rows = X.dedupeFeed(c.rows, c.header), H = c.header;
    var iTi = col(H, "title"), iW = col(H, "when"), iP = col(H, "place"), iL = col(H, "link"), iS = col(H, "sources"), iG = col(H, "grade"), iK = col(H, "kind"), iU = col(H, "updated_at");
    var byKey = {}, list = [], bad = 0;
    rows.forEach(function (r) {
      if (iK != null && /scanner/i.test(r[iK])) return; // dispatch rows come from the Scanner tab already
      var title = clean(fmtCell(r[iTi])); if (!title) return;
      var t = CC.saneTime(r[iW], 270); if (!t) { bad++; return; }
      var day = new Date(t).toDateString(), k = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + "|" + day;
      if (byKey[k]) return; byKey[k] = 1;
      var src = X.sourceLabel(fmtCell(r[iS])), place = clean(fmtCell(r[iP]));
      var d = new Date(t), upd = iU != null ? CC.saneTime(r[iU], 1) : null;
      list.push({t: t, title: title, place: place, link: iL != null ? r[iL] : "", src: src, grade: iG != null ? r[iG] : "", day: day,
        hasTime: !!(d.getHours() || d.getMinutes()), upd: upd, type: classifyEvent(title + " " + place + " " + src),
        pl: placeOf(place + " " + title + " " + src, r[0] || title)});
    });
    var series = {}, outL = [];
    list.forEach(function (e) {
      var m = /^([A-Za-z][A-Za-z '&-]{2,28}):\s*(.+)$/.exec(e.title);
      if (!m) { outL.push(e); return; }
      var sk = m[1].toLowerCase() + "|" + e.src + "|" + e.day;
      if (!series[sk]) { series[sk] = {head: m[1], items: [], first: e}; outL.push(e); e._series = series[sk]; }
      series[sk].items.push(m[2]);
    });
    outL.forEach(function (e) {
      var s = e._series;
      if (s && s.items.length > 1) {
        var hd = s.head.charAt(0).toUpperCase() + s.head.slice(1).toLowerCase();
        e.title = hd + ": " + s.items.length + " (" + s.items.slice(0, 3).join(", ") + (s.items.length > 3 ? ", ..." : "") + ")";
      }
    });
    return {list: outL.sort(function (a, b) { return a.t - b.t; }), bad: bad, raw: c.rows.length, uniq: rows.length};
  }

  /* ---------- Leaflet (loaded once, on first visit) ---------- */
  var LEAF = {state: "idle", cbs: []};
  function withLeaflet(cb) {
    if (window.L && window.L.map) { cb(); return; }
    LEAF.cbs.push(cb);
    if (LEAF.state !== "idle") return;
    LEAF.state = "loading";
    var css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"; document.head.appendChild(css);
    var js = document.createElement("script"); js.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
    js.onload = function () { LEAF.state = "ready"; var q = LEAF.cbs; LEAF.cbs = []; q.forEach(function (f) { try { f(); } catch (e) { console.warn("[cntcom] map", e); } }); };
    js.onerror = function () { LEAF.state = "failed"; };
    document.head.appendChild(js);
  }

  /* Nov 29 (JD): the map always opens on, and snaps back to, the village of Potsdam at street level.
     It no longer flies to fit the pins; pins outside the view are still there when you zoom out.
     The crosshair button snaps back at once, and after two quiet minutes the map snaps back by itself. */
  var HOME_VIEW = {c: [44.6695, -74.9845], z: 13};
  var IDLE_SNAP_MS = 120000;
  var COUNTY = [[44.12, -75.5], [45.02, -74.45]];
  var COUNTY_ICON = "M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z M9 4v13 M15 7v13";
  var EXPAND = "M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5";
  var COMPRESS = "M9 4v5H4 M15 4v5h5 M9 20v-5H4 M15 20v-5h5";
  var HOUSE = "M3 11l9-8 9 8 M5 10v10h5v-6h4v6h5V10";
  var CROSS = "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z";
  function makeMap(name) { return {name: name, hidden: {}, el: null, map: null, layer: null, lastSig: "", moved: false, idleT: null}; }
  var MAPS = {scanner: makeMap("scanner"), events: makeMap("events")};
  CC._cntMaps = MAPS; /* for checks from the console: CC._cntMaps.scanner.map.getCenter() */
  function mapEl(M) {
    if (M.el) return M.el;
    M.el = h("div", {class: "sc-map"}, h("div", {class: "sc-map-ph"}, "Loading map"));
    return M.el;
  }
  function homeView(M, animate) {
    var m = M.map, el = M.el; if (!m) return;
    if (!el.isConnected || el.clientWidth < 10 || el.clientHeight < 10) { M.needHome = true; return; }
    M.needHome = false; M.moved = false;
    try {
      m.invalidateSize({pan: false});
      if (animate) m.flyTo(HOME_VIEW.c, HOME_VIEW.z, {duration: 0.5}); else m.setView(HOME_VIEW.c, HOME_VIEW.z, {animate: false});
    } catch (e) { console.warn("[cntcom] view", e); }
  }
  function ensureMap(M) {
    if (M.map || !window.L) return;
    var el = M.el; el.innerHTML = "";
    var light = document.documentElement.getAttribute("data-theme") === "light";
    var m = L.map(el, {center: HOME_VIEW.c, zoom: HOME_VIEW.z, zoomSnap: 0.25, zoomDelta: 0.5, wheelPxPerZoomLevel: 120, attributionControl: true, zoomControl: true, fadeAnimation: true, zoomAnimation: true, markerZoomAnimation: true, worldCopyJump: false, maxBounds: [[43.2, -76.8], [45.4, -73.0]], minZoom: 8, maxZoom: 16});
    /* Esri canvas tiles (no key needed): a dark grey base plus a separate label layer on top. */
    var ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/" + (light ? "World_Light_Gray_" : "World_Dark_Gray_");
    var topt = {maxZoom: 16, maxNativeZoom: 16, updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 4};
    L.tileLayer(ESRI + "Base/MapServer/tile/{z}/{y}/{x}", Object.assign({attribution: 'Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'}, topt)).addTo(m);
    L.tileLayer(ESRI + "Reference/MapServer/tile/{z}/{y}/{x}", Object.assign({pane: "overlayPane", opacity: 0.9}, topt)).addTo(m);
    /* Heat canvas sits under the label tiles so street names stay readable on top of the colour. */
    m.createPane("heat"); var hp = m.getPane("heat"); hp.style.zIndex = 250; hp.style.pointerEvents = "none";
    M.cv = document.createElement("canvas"); M.cv.className = "sc-heat-cv"; hp.appendChild(M.cv);
    var Tools = L.Control.extend({options: {position: "topleft"}, onAdd: function () {
      var bar = L.DomUtil.create("div", "leaflet-bar sc-snap-bar");
      function btn(title, d, fn, cls) {
        var b = L.DomUtil.create("a", "sc-snap leaflet-bar-part " + (cls || ""), bar); b.href = "#"; b.title = title; b.setAttribute("role", "button"); b.setAttribute("aria-label", title);
        b.innerHTML = iconHtml(d, 15);
        L.DomEvent.on(b, "click", function (e) { L.DomEvent.preventDefault(e); L.DomEvent.stopPropagation(e); fn(); });
        L.DomEvent.disableClickPropagation(b); return b;
      }
      btn("Snap back to Potsdam", CROSS, function () { homeView(M, true); });
      btn("Show the whole county", COUNTY_ICON, function () { countyView(M); });
      M.fsBtn = btn("Full screen", EXPAND, function () { setFull(M, !M.full); }, "sc-fs-btn");
      return bar;
    }});
    m.addControl(new Tools());
    M.map = m; M.layer = L.layerGroup().addTo(m); M.homeLayer = L.layerGroup().addTo(m);
    m.on("moveend zoomend resize", function () { drawHeat(M); });
    m.on("click", function (e) { if (M.pick) M.pick(e.latlng); });
    /* Any pan or zoom by hand starts the quiet timer; when it runs out the map snaps home. */
    function touched() {
      M.moved = true; if (M.idleT) clearTimeout(M.idleT);
      M.idleT = setTimeout(function () { M.idleT = null; if (M.moved && !el.querySelector(".leaflet-popup")) homeView(M, true); }, IDLE_SNAP_MS);
    }
    M.touch = touched;
    m.on("dragstart", touched); m.on("zoomstart", function (e) { if (!M._prog) touched(); });
    el.addEventListener("wheel", touched, {passive: true});
    /* Keep the map sized to its box when the window or layout changes (no grey strips). */
    if (window.ResizeObserver) new ResizeObserver(function () { if (!M.map) return; if (M.needHome) homeView(M, false); else if (el.clientWidth > 10) M.map.invalidateSize({pan: false}); }).observe(el);
    homeView(M, false); drawHeat(M);
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }
  function whenStr(t, dateOnly) {
    var d = new Date(t), ds = d.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"});
    return dateOnly || (!d.getHours() && !d.getMinutes()) ? ds : ds + ", " + d.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"});
  }
  function timeStr(t) { return new Date(t).toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"}); }
  /* Heat map: one soft layer of colour per type. The most common type is painted first (underneath) and
     rarer types on top with a stronger glow, so a single fire still shows through a field of sick calls.
     Every incident also gets a small solid dot in its type colour with a dark rim, so each hue stays
     readable where layers overlap, and the dot opens the details. */
  function rgbOf(hex) { var n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function drawHeat(M) {
    var m = M.map, cv = M.cv; if (!m || !cv) return;
    var sz = m.getSize(), dpr = window.devicePixelRatio || 1;
    if (sz.x < 2 || sz.y < 2) return;
    if (cv.width !== Math.round(sz.x * dpr) || cv.height !== Math.round(sz.y * dpr)) { cv.width = Math.round(sz.x * dpr); cv.height = Math.round(sz.y * dpr); cv.style.width = sz.x + "px"; cv.style.height = sz.y + "px"; }
    L.DomUtil.setPosition(cv, m.containerPointToLayerPoint([0, 0]));
    var g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, sz.x, sz.y);
    var pts = M.heatPts || []; if (!pts.length) return;
    /* True density heat map. Per type, every incident adds a soft gaussian-shaped puff to an alpha field (half resolution,
       so it is smooth and cheap); overlapping puffs add up, so busy areas get deeper. The field is then coloured: faint
       density fades out along an irregular contour, the dense core runs lighter. Contours follow where incidents
       really cluster, so the shapes are organic, not circles. Common types are painted first, rare ones on top. */
    var K = 0.5, w = Math.max(2, Math.round(sz.x * K)), hh = Math.max(2, Math.round(sz.y * K));
    var r = Math.max(24, Math.min(90, 40 * Math.pow(2, (m.getZoom() - 13) * 0.6))) * K;
    var fa = M.fa || (M.fa = document.createElement("canvas")), fc = fa.getContext("2d", {willReadFrequently: true});
    if (fa.width !== w || fa.height !== hh) { fa.width = w; fa.height = hh; }
    var by = {}; pts.forEach(function (p) { (by[p.type.k] = by[p.type.k] || {t: p.type, a: []}).a.push(p); });
    Object.keys(by).sort(function (a, b) { return by[b].a.length - by[a].a.length; }).forEach(function (k) {
      fc.clearRect(0, 0, w, hh);
      by[k].a.forEach(function (p) {
        var q = m.latLngToContainerPoint([p.lat, p.lng]), x = q.x * K, y = q.y * K; if (x < -r || y < -r || x > w + r || y > hh + r) return;
        var gr = fc.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, "rgba(0,0,0,0.30)"); gr.addColorStop(0.2, "rgba(0,0,0,0.24)"); gr.addColorStop(0.4, "rgba(0,0,0,0.12)"); gr.addColorStop(0.65, "rgba(0,0,0,0.035)"); gr.addColorStop(1, "rgba(0,0,0,0)");
        fc.fillStyle = gr; fc.fillRect(x - r, y - r, r * 2, r * 2);
      });
      var img = fc.getImageData(0, 0, w, hh), d = img.data, c = rgbOf(by[k].t.c);
      for (var i = 0; i < d.length; i += 4) {
        var v = d[i + 3] / 255; if (v < 0.04) { d[i + 3] = 0; continue; }
        var e = Math.min(1, (v - 0.04) / 0.5), lift = Math.max(0, (v - 0.55)) * 0.9;
        d[i] = c[0] + (255 - c[0]) * lift; d[i + 1] = c[1] + (255 - c[1]) * lift; d[i + 2] = c[2] + (255 - c[2]) * lift;
        d[i + 3] = Math.round(255 * 0.88 * Math.pow(e, 0.85));
      }
      fc.putImageData(img, 0, 0);
      g.imageSmoothingEnabled = true; g.drawImage(fa, 0, 0, w, hh, 0, 0, sz.x, sz.y);
    });
  }
  function drawMarkers(M, points, winKey) {
    if (!M.map) return;
    M.heatPts = points;
    var sig = points.map(function (p) { return p.id; }).join("|") + "|" + winKey;
    if (sig !== M.lastSig) {
      M.lastSig = sig; M.layer.clearLayers();
      points.forEach(function (p) {
        var mk = L.circleMarker([p.lat, p.lng], {radius: 3, color: "#0b0d12", weight: 1, opacity: 0.7, fillColor: p.type.c, fillOpacity: 0.95, keyboard: true, title: p.type.l + ": " + p.what});
        mk.bindPopup('<div class="sc-pop"><b style="color:' + p.type.c + '">' + esc(p.type.l) + "</b><p>" + esc(p.what) + "</p><dl><dt>Where</dt><dd>" + esc(p.where) + "</dd><dt>When</dt><dd>" + esc(p.when) +
          "</dd><dt>Source</dt><dd>" + (p.link ? '<a href="' + esc(p.link) + '" target="_blank" rel="noopener">' + esc(p.src || "Open source") + "</a>" : esc(p.src || "Not given")) + "</dd></dl></div>", {maxWidth: 280, autoPanPadding: [20, 20]});
        mk.addTo(M.layer);
      });
    }
    drawHeat(M);
  }
  function countyView(M) {
    if (!M.map) return; M.moved = true;
    try { M.map.invalidateSize({pan: false}); M.map.fitBounds(COUNTY, {padding: [6, 6], animate: true}); } catch (e) {}
    if (M.touch) M.touch();
  }
  /* Full screen: the map box fills the window (works on phones too, where element fullscreen is not offered). Esc leaves. */
  function setFull(M, on) {
    if (!M.box) return; on = !!on; if (on === !!M.full) return; M.full = on;
    /* The box moves to <body> while full, so no page container can crop or offset it; a marker holds its place. */
    if (on) { M.ph = document.createComment("sc-fs"); M.box.parentNode.insertBefore(M.ph, M.box); document.body.appendChild(M.box); }
    else if (M.ph && M.ph.parentNode) { M.ph.parentNode.insertBefore(M.box, M.ph); M.ph.remove(); M.ph = null; }
    else if (M.box.parentNode === document.body) M.box.remove();
    M.box.classList.toggle("sc-fs", on);
    if (M.fsBtn) { M.fsBtn.innerHTML = iconHtml(on ? COMPRESS : EXPAND, 15); M.fsBtn.title = on ? "Exit full screen" : "Full screen"; M.fsBtn.setAttribute("aria-label", M.fsBtn.title); }
    [60, 300].forEach(function (d) { setTimeout(function () { if (M.map) { M.map.invalidateSize({pan: false}); drawHeat(M); } }, d); });
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") Object.keys(MAPS).forEach(function (k) { if (MAPS[k].full) setFull(MAPS[k], false); }); });

  /* ---------- liveness ----------
     Every feed card carries a dot and an age, so stale data is obvious at a glance.
     Scanner: age of the dispatch post. Live under 2 h, recent under 24 h, older after that.
     Events: age of the row's last update in the sheet. Fresh under 12 h, current under 3 days, stale after.
     The ages are written into data-ago attributes and kept current in place by CC.tickAgo (index.html),
     so nothing has to be rebuilt to keep them honest. */
  function agoS(t) { var m = (Date.now() - t) / 60000; return m < 1 ? "now" : m < 60 ? Math.max(1, Math.round(m)) + "m" : m < 2880 ? Math.round(m / 60) + "h" : Math.round(m / 1440) + "d"; }
  function agoL(t) { var s = agoS(t); return s === "now" ? "just now" : s + " ago"; }
  function liveLevel(t, liveMs, okMs) { if (!t) return "none"; var a = Date.now() - t; return a < liveMs ? "live" : a < okMs ? "ok" : "stale"; }
  function liveTag(t, liveMs, okMs, prefix) {
    var lv = liveLevel(t, liveMs, okMs);
    var words = {live: "Live", ok: "Recent", stale: "Stale", none: "No stamp"};
    return h("span", {class: "sc-lv sc-lv-" + lv, "data-live": t ? t + "," + liveMs + "," + okMs : null,
      title: t ? (prefix || "Updated") + " " + new Date(t).toLocaleString("en-US", {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}) + " (" + words[lv] + ")" : "The sheet has no update time for this row"},
      h("i"), h("span", {"data-ago": t || null, "data-ago-suffix": t ? " ago" : null}, t ? agoL(t) : "no stamp"));
  }
  /* Sheet read stamp for a box header: when this page last read the tab from Google Sheets. */
  function readTag(cache) {
    var t = cache && cache.ts;
    return h("span", {class: "sc-read"}, liveTag(t, 10 * 60000, 60 * 60000, "Sheet read"));
  }


  /* ---------- currency audit ----------
     Every box carries a small indicator in its header that answers "is this section up to date?".
     It checks three things and shows the worst: (1) when this page last read the sheet tab (the page re-reads every
     5 minutes, so over 10 minutes is a warning and over 30 is stale), (2) how old the newest item behind the box is
     (Scanner: live under 2 h, recent under 24 h; Events: live under 12 h, recent under 3 days), and (3) whether
     any address is still being located. A dot beside the age shows the newest item on its own. Hover for the full reading.
     The page header gets one chip that rolls all boxes up, so one glance says whether anything needs a look. */
  var LV_RANK = {live: 0, ok: 1, none: 2, stale: 3}, LV_COL = {live: "#2ee6a6", ok: "#ffb000", stale: "#ff3b30", none: "#8a93a6"};
  function stampBox(box, cache, newestT, liveMs, okMs, pending, noun) {
    var rt = cache && cache.ts, rl = liveLevel(rt, 10 * 60000, 30 * 60000), nl = liveLevel(newestT, liveMs, okMs), lv = nl;
    if (LV_RANK[rl] > LV_RANK[lv]) lv = rl;
    var words = {live: "current", ok: "recent", stale: "stale", none: "no reading"}, tip = [];
    tip.push("Sheet read " + (rt ? agoL(rt) : "not yet") + " (" + words[rl] + ")");
    tip.push("Newest " + (noun || "item") + " " + (newestT ? agoL(newestT) : "unknown") + " (" + words[nl] + ")");
    if (pending) { tip.push(pending + " street " + (pending === 1 ? "address" : "addresses") + " still being located"); if (LV_RANK[lv] < 1) lv = "ok"; }
    box._lv = lv;
    box._f.replaceChildren(h("span", {class: "sc-lv sc-lv-" + lv, title: tip.join(". ") + ".", "data-live": rt ? rt + ",600000,1800000" : null}, h("i"), h("span", {"data-ago": rt || null}, rt ? agoS(rt) : "...")));
    return lv;
  }
  function rollup(boxes) {
    var bad = boxes.filter(function (b) { return LV_RANK[b._lv || "none"] >= 2; }).length, warn = boxes.filter(function (b) { return b._lv === "ok"; }).length;
    var worst = bad ? "stale" : warn ? "ok" : "live";
    return chip("Sections", bad ? bad + " of " + boxes.length + " need a look" : warn ? "all current, " + warn + " recent" : "all " + boxes.length + " current", LV_COL[worst]);
  }

  /* ---------- small chart helpers ---------- */
  function hbars(rows, total) {
    var mx = Math.max.apply(null, rows.map(function (r) { return r.v; }).concat([1]));
    return h("div", {class: "sc-hbars"}, rows.map(function (r) {
      return h("div", {class: "sc-hb", title: r.l + ": " + r.v + (total ? " (" + Math.round(r.v / total * 100) + "%)" : "")},
        h("span", {class: "sc-hb-ic", style: "color:" + r.c}, r.d ? icon(r.d, 13) : null),
        h("span", {class: "sc-hb-l"}, r.l),
        h("span", {class: "sc-hb-t"}, h("u", {style: "width:" + (r.v / mx * 100) + "%;background:" + r.c})),
        h("b", null, String(r.v)));
    }));
  }
  function setKids(el, kids) { el.replaceChildren.apply(el, kids.filter(Boolean)); }
  /* Sources roster quality: Luna's Dec 17 scoring pass added Score (0-100) and Score basis columns to CENTCOM Sources.
     Returns {n, scored, avg} so the header can show how many sources are followed and how well they score. */
  function sourceStats() {
    var c = X.caches.sources; if (!c.rows) return null;
    var iS = col(c.header, "Score"), sum = 0, k = 0;
    if (iS != null) c.rows.forEach(function (r) { var v = parseFloat(r[iS]); if (isFinite(v)) { sum += v; k++; } });
    return {n: c.rows.length, scored: k, avg: k ? Math.round(sum / k) : null};
  }
  function sourceChips() {
    var st = sourceStats(), out = [chip("Sources", st ? String(st.n) : "\u2026", "#8a93a6")];
    if (st && st.avg != null) out.push(chip("Source score", st.avg + " of 100", st.avg >= 60 ? "#4fbf8a" : st.avg >= 40 ? "#e0b23e" : "#c96a6a"));
    return out;
  }

  function chip(label, value, color, agoT) {
    return h("span", {class: "sc-chip"}, h("i", {style: color ? "background:" + color : ""}), h("span", null, label),
      h("b", agoT ? {"data-ago": agoT, "data-ago-suffix": " ago"} : null, value));
  }

  /* ---------- page frame shared by Scanner and Events ----------
     Both pages have the same footprint: a header with the Scanner / Events tabs on the left and summary
     chips on the right, then the same seven-box grid (map, two stat boxes, three charts, feed). */
  var PAGES = {scanner: "local-centcom", events: "local-centcom-events"};
  var RADIO = "M4.9 19.1a10 10 0 0 1 0-14.2 M19.1 4.9a10 10 0 0 1 0 14.2 M7.8 16.2a6 6 0 0 1 0-8.4 M16.2 7.8a6 6 0 0 1 0 8.4 M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z";
  function tabsBar(active, api) {
    var nav = h("nav", {class: "sc-tabs crumb-left", "aria-label": "CENTCOM pages"});
    [["scanner", "Scanner", RADIO], ["events", "Events", EVT.d]].forEach(function (t) {
      nav.appendChild(h("button", {type: "button", class: "sc-tab" + (active === t[0] ? " on" : ""), "aria-current": active === t[0] ? "page" : null,
        onclick: function () { if (active !== t[0]) api.go(PAGES[t[0]]); }}, icon(t[2], 15), h("span", null, t[1])));
    });
    return nav;
  }
  function frame(active, api) {
    var page = h("div", {class: "hp-wrap hp-canvas sc sc-" + active});
    var sum = h("div", {class: "sc-sum"});
    var head = h("div", {class: "hp-head", "aria-label": "CENTCOM " + active}, tabsBar(active, api), sum,
      h("button", {type: "button", class: "hp-next", onclick: function () { api.go("local-centcom-data"); }}, "Information →"));
    page.appendChild(head);
    var grid = h("div", {class: "sc-grid"});
    page.appendChild(grid);
    function box(cls, title, right) {
      var r = h("div", {class: "sc-box-r"}, right || null), b = h("div", {class: "sc-box-b"});
      /* Option+Shift source check: every box names its exact tab */
      var gid = active === "scanner" ? X.gids.scanner : X.gids.feed;
      var el = h("section", {class: "hp-mod sc-box " + cls, "data-src": "https://docs.google.com/spreadsheets/d/" + X.sheet + "/edit#gid=" + gid,
        "data-src-label": "CENTCOM › " + (active === "scanner" ? "Scanner" : "Feed")}, h("div", {class: "sc-box-h"}, h("span", null, title), r), b);
      var f = h("span", {class: "sc-fresh"}); el.firstChild.appendChild(f);
      el._b = b; el._r = r; el._f = f; grid.appendChild(el); return el;
    }
    function seg(label, opts, get, set) {
      var s = h("div", {class: "sc-seg", role: "group", "aria-label": label});
      opts.forEach(function (o) {
        s.appendChild(h("button", {type: "button", class: get() === o[0] ? "on" : "", onclick: function (e) {
          e.stopPropagation(); set(o[0]); Array.prototype.forEach.call(s.children, function (b) { b.className = ""; }); this.className = "on";
        }}, o[1]));
      });
      return s;
    }
    return {page: page, sum: sum, box: box, seg: seg};
  }

  /* Re-read the CENTCOM tabs every 5 minutes while one of these pages is open, quietly, in place:
     the page keeps showing what it has and only the changed boxes repaint. */
  var REREAD_MS = 5 * 60000;
  function startRereads(page, api, paint) {
    var C = X.caches, G = X.gids;
    var tm = setInterval(function () {
      if (!page.isConnected) { clearInterval(tm); return; }
      if (document.hidden) return;
      [["scanner", 1000, "CENTCOM Scanner"], ["feed", 6000, "CENTCOM Feed"]].forEach(function (k) {
        var c = C[k[0]]; if (c.loading) return;
        X.loadSheet(X.sheet, G[k[0]], api, c, paint, k[1], k[2], {force: true, quiet: true});
      });
    }, REREAD_MS);
  }
  function loadAll(api, schedule) {
    var C = X.caches, G = X.gids;
    if (!C.sources.rows && !C.sources.err) X.loadSheet(X.sheet, G.sources, api, C.sources, schedule, 1200, "CENTCOM Sources");
    if (!C.feed.rows && !C.feed.err) X.loadSheet(X.sheet, G.feed, api, C.feed, schedule, 6000, "CENTCOM Feed");
    if (!C.scanner.rows && !C.scanner.err) X.loadSheet(X.sheet, G.scanner, api, C.scanner, schedule, 1000, "CENTCOM Scanner");
  }
  function loading(c, what) { return X.modPlaceholder(c.err ? "Couldn't load the " + what : X.readingText(what, c), c.err || null); }
  function mountMap(M, box, paint) {
    if (M.full) setFull(M, false);
    M.box = box; M.pick = null;
    box._b.insertBefore(mapEl(M), box._b.firstChild);
    withLeaflet(function () { ensureMap(M); M.lastSig = ""; paint(); setTimeout(function () { if (!M.moved) homeView(M, false); }, 80); });
    setTimeout(function () { if (LEAF.state === "failed" && M.el) M.el.innerHTML = '<div class="sc-map-ph">Map library could not load. The feed and stats still work.</div>'; }, 8000);
    /* coming back to the page always lands on the home view */
    if (M.map && !M.moved) setTimeout(function () { homeView(M, false); }, 0);
  }
  function scheduler(paint) {
    var raf = null;
    return function () { if (raf) return; raf = requestAnimationFrame(function () { raf = null; paint(); }); };
  }
  function legend(note, pts, byKey, inc, fm, unplaced, M, repaint) {
    var counts = {}; pts.forEach(function (p) { counts[p.type.k] = (counts[p.type.k] || 0) + 1; });
    note.replaceChildren();
    Object.keys(byKey).forEach(function (k) {
      if (!counts[k]) return; var t = byKey[k], off = M.hidden[k];
      note.appendChild(h("button", {type: "button", class: "sc-lg tg" + (off ? " off" : ""), "aria-pressed": off ? "false" : "true", title: (off ? "Show " : "Hide ") + t.l,
        onclick: function () { M.hidden[k] = !M.hidden[k]; repaint(); }}, h("i", {class: "sc-sw", style: "background:" + t.c}), t.l + " " + counts[k]));
    });
    if (!pts.length) note.appendChild(h("span", {class: "sc-lg muted"}, inc && fm ? "Nothing placed in this window" : "Reading the feeds"));
    if (unplaced) note.appendChild(h("span", {class: "sc-lg muted"}, unplaced + " more without a place"));
  }
  /* Keep the feed list's scroll position across repaints. */
  function fillFeed(box, node) {
    var old = box._b.querySelector(".sc-feed"), top = old ? old.scrollTop : 0;
    box._b.replaceChildren(node);
    var nw = box._b.querySelector(".sc-feed"); if (nw && top) nw.scrollTop = top;
  }

  /* ---------- Near home (Scanner) ----------
     Privacy: the house is never written into this code, the sheet or any request. The person drops a pin on
     the map by hand; the pin lives only in this browser (localStorage) and every distance is worked out here.
     Strict rule: only incidents whose street address was confirmed on the map (a street-level match, not a town
     centre) are counted. Everything else is left out and the box says how many. */
  var HOME_KEY = "cc_home_v1", CLARKSON = [44.6640, -74.9990], MI = 1.609344;
  function homeGet() { try { var o = JSON.parse(localStorage.getItem(HOME_KEY) || "null"); return o && isFinite(o.lat) && isFinite(o.lng) ? o : null; } catch (e) { return null; } }
  function homeSet(o) { try { if (o) localStorage.setItem(HOME_KEY, JSON.stringify(o)); else localStorage.removeItem(HOME_KEY); } catch (e) {} }
  function drawHome(M) {
    if (!M.map || !M.homeLayer) return; M.homeLayer.clearLayers();
    var hm = homeGet(); if (!hm) return;
    L.marker([hm.lat, hm.lng], {interactive: false, keyboard: false, icon: L.divIcon({className: "sc-pin-wrap", html: '<span class="sc-home">' + iconHtml(HOUSE, 15) + "</span>", iconSize: [28, 28], iconAnchor: [14, 14]})}).addTo(M.homeLayer);
  }
  function endPick(M) { M.pick = null; if (M.el) M.el.classList.remove("picking"); var b = M.el && M.el.querySelector(".sc-pickbar"); if (b) b.remove(); }
  function startPick(M, repaint) {
    if (!M.map) return; endPick(M);
    var bar = h("div", {class: "sc-pickbar"}, h("span", null, "Tap your house on the map"), h("button", {type: "button", onclick: function (e) { e.stopPropagation(); endPick(M); }}, "Cancel"));
    M.el.appendChild(bar); M.el.classList.add("picking");
    L.DomEvent.disableClickPropagation(bar);
    M.moved = true; M.map.setView(CLARKSON, 15, {animate: true});
    M.pick = function (ll) { homeSet({lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6)}); endPick(M); drawHome(M); repaint(); };
  }
  function proximity(box, pts, windowN, M, repaint) {
    var hm = homeGet(), exact = pts.filter(function (p) { return p.exact; }), left = windowN - exact.length;
    var win = SC.win === 24 ? "24 hours" : SC.win === 168 ? "7 days" : "30 days";
    box.querySelector(".sc-box-h span").textContent = "Near home, " + win;
    var act = [];
    if (hm) act.push(h("button", {type: "button", class: "sc-mini", onclick: function () { startPick(M, repaint); }}, "Move pin"), h("button", {type: "button", class: "sc-mini", onclick: function () { homeSet(null); drawHome(M); repaint(); }}, "Remove"));
    box._r.replaceChildren.apply(box._r, act);
    var onBag = exact.filter(function (p) { return /bagh?dad/i.test(p.addr || ""); });
    var side = exact.filter(function (p) { return /bagh?dad/i.test(p.addr || "") || km(CLARKSON[0], CLARKSON[1], p.lat, p.lng) <= 2.5; });
    var note = h("div", {class: "sc-note"}, "Confirmed addresses only. " + left + " left out.");
    if (!hm) {
      box._b.replaceChildren(h("div", {class: "sc-prox-empty"},
        h("span", {class: "sc-prox-ic"}, icon(HOUSE, 26)),
        h("p", null, "Drop a pin on your house. It stays in this browser only and is never saved to a sheet or sent anywhere."),
        h("button", {type: "button", class: "sc-cta", onclick: function () { startPick(M, repaint); }}, icon(HOUSE, 14), "Place home pin"),
        h("div", {class: "sc-prox-bag"}, chipRow(onBag.length, side.length))), note);
      return;
    }
    var near = exact.map(function (p) { var d = km(hm.lat, hm.lng, p.lat, p.lng); return {p: p, d: d}; }).sort(function (a, b) { return a.d - b.d; });
    var R = [0.25, 0.5, 1].map(function (mi) { return near.filter(function (n) { return n.d <= mi * MI; }).length; });
    var S = 200, c = S / 2, rad = 92, svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 " + S + " " + S); svg.setAttribute("class", "sc-radar"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Incidents within one mile of home, drawn by distance and direction");
    var html = "";
    [0.25, 0.5, 1].forEach(function (mi) { html += '<circle cx="' + c + '" cy="' + c + '" r="' + (rad * mi) + '" class="rg"/><text x="' + c + '" y="' + (c - rad * mi + 9) + '" class="rl" text-anchor="middle">' + (mi === 1 ? "1 mi" : mi === 0.5 ? "1/2" : "1/4") + "</text>"; });
    html += '<path d="M' + c + " " + (c - rad) + "V" + (c + rad) + "M" + (c - rad) + " " + c + "H" + (c + rad) + '" class="rx"/>';
    near.filter(function (n) { return n.d <= MI; }).forEach(function (n) {
      var dx = (n.p.lng - hm.lng) * Math.cos(hm.lat * Math.PI / 180) * 111.32, dy = (n.p.lat - hm.lat) * 110.57, k = rad / MI;
      html += '<circle cx="' + (c + dx * k).toFixed(1) + '" cy="' + (c - dy * k).toFixed(1) + '" r="5" fill="' + n.p.type.c + '" class="rd"><title>' + esc(n.p.type.l + ", " + (n.d / MI).toFixed(2) + " mi, " + n.p.when) + "</title></circle>";
    });
    html += '<circle cx="' + c + '" cy="' + c + '" r="6" class="rh"/>';
    svg.innerHTML = html;
    var rows = [["1/4 mile", R[0], "#7aa7ff"], ["1/2 mile", R[1], "#7aa7ff"], ["1 mile", R[2], "#7aa7ff"], ["Bagdad Rd", onBag.length, "#ffd23f"], ["Clarkson side", side.length, "#2ee6a6"]], mx = Math.max.apply(null, rows.map(function (r) { return r[1]; }).concat([1]));
    var list = h("div", {class: "sc-pl"}, rows.map(function (r) {
      return h("div", {class: "sc-pl-r", title: r[0] + ": " + r[1]}, h("span", null, r[0]), h("span", {class: "sc-pl-t"}, h("u", {style: "width:" + (r[1] / mx * 100) + "%;background:" + r[2]})), h("b", null, String(r[1])));
    }));
    var nr = near[0], nearest = nr ? h("div", {class: "sc-prox-near"}, h("i", {style: "background:" + nr.p.type.c}), h("span", null, "Nearest " + (nr.d / MI).toFixed(2) + " mi, " + nr.p.type.l.toLowerCase() + ", " + agoL(nr.p.t))) : h("div", {class: "sc-prox-near muted"}, "None confirmed nearby");
    box._b.replaceChildren(h("div", {class: "sc-prox"}, svg, h("div", {class: "sc-prox-r"}, list, nearest)), note);
  }
  function chipRow(a, b) { return h("span", {class: "sc-lg muted"}, "Bagdad Rd " + a + ", Clarkson side " + b); }

  /* ================= Scanner page ================= */
  var SC = {win: 168};
  CC.views.LocalCENTCOM = function (api) {
    var F = frame("scanner", api), M = MAPS.scanner;
    var winBtns = F.seg("Map window", [[24, "24 h"], [168, "7 days"], [720, "30 days"]], function () { return SC.win; }, function (v) { SC.win = v; paint(); });
    var bMap = F.box("sc-b-map", "Heat map, last 7 days", winBtns);
    var mapNote = h("div", {class: "sc-map-legend"}); bMap._b.appendChild(mapNote);
    var bType = F.box("sc-b-type", "Incidents this month");
    var bTrend = F.box("sc-b-trend", "Trend, last 8 weeks");
    var bProf = F.box("sc-b-prof", "Typical call");
    var bWhere = F.box("sc-b-where", "Near home");
    var bClock = F.box("sc-b-clock", "When calls come in");
    var bFeed = F.box("sc-b-feed", "Live feed");
    var schedule = scheduler(paint);
    GEO.cb = schedule;
    mountMap(M, bMap, paint);

    function paint() {
      var now = Date.now(), inc = scannerModel(), fm = feedModel(), d0 = new Date(); d0.setHours(0, 0, 0, 0);
      var monthStart = new Date(d0.getFullYear(), d0.getMonth(), 1).getTime();
      var monthName = d0.toLocaleDateString("en-US", {month: "long"});

      /* ---- map: incidents only ---- */
      bMap.querySelector(".sc-box-h span").textContent = "Heat map, last " + (SC.win === 24 ? "24 hours" : SC.win === 168 ? "7 days" : "30 days");
      var pts = [], unplaced = 0, since = now - SC.win * 3600000;
      (inc || []).forEach(function (x, i) {
        if (x.t < since) return;
        if (!x.place) { unplaced++; return; }
        var lat = x.place.lat, lng = x.place.lng, wh = x.place.name, exact = false;
        if (x.addr) {
          var tn = geoTown(x.place.name), g = geoLookup(x.addr, tn, PCENTRE(tn, x.place));
          if (g) { lat = g.lat; lng = g.lng; wh = x.addr + ", " + tn; exact = true; }
          else wh = x.addr + ", " + tn + (g === false ? " (address not found on the map, pinned at the town centre)" : " (locating the address, pinned at the town centre for now)");
        }
        pts.push({id: "s" + x.t + i + (exact ? "x" : ""), t: x.t, exact: exact, addr: x.addr, lat: lat, lng: lng, type: x.type, what: x.text, where: wh, when: whenStr(x.t), src: x.src, link: x.link});
      });
      var shown = pts.filter(function (p) { return !M.hidden[p.type.k]; });
      try { drawMarkers(M, shown, "s" + SC.win + Object.keys(M.hidden).filter(function (k) { return M.hidden[k]; }).join("")); drawHome(M); } catch (e) { console.warn("[cntcom] markers", e); }
      legend(mapNote, pts, TYPE_BY, inc, true, unplaced, M, paint);

      /* ---- incidents by type, this month ---- */
      var month = (inc || []).filter(function (x) { return x.t >= monthStart; });
      bType.querySelector(".sc-box-h span").textContent = "Incidents in " + monthName;
      if (inc) {
        var byT = {}; month.forEach(function (x) { byT[x.type.k] = (byT[x.type.k] || 0) + 1; });
        var rows = TYPES.filter(function (t) { return byT[t.k] || t.k === "mva" || t.k === "fire" || t.k === "sick"; }).map(function (t) { return {l: t.l, v: byT[t.k] || 0, c: t.c, d: t.d}; }).sort(function (a, b) { return b.v - a.v; });
        bType._r.textContent = month.length + " total";
        bType._b.replaceChildren(hbars(rows, month.length));
      } else bType._b.replaceChildren(loading(X.caches.scanner, "scanner feed"));

      /* ---- weekly trend, stacked by type ---- */
      if (inc) {
        var wks = [], labels = [];
        for (var w = 7; w >= 0; w--) {
          var a = d0.getTime() - (w * 7 + 6) * DAY, z = d0.getTime() + DAY - w * 7 * DAY, seg = {};
          inc.forEach(function (x) { if (x.t >= a && x.t < z) seg[x.type.k] = (seg[x.type.k] || 0) + 1; });
          wks.push(seg); labels.push(w === 0 ? "this wk" : new Date(a).toLocaleDateString("en-US", {month: "numeric", day: "numeric"}));
        }
        var tot = wks.map(function (s) { return Object.keys(s).reduce(function (q, k) { return q + s[k]; }, 0); }), mxw = Math.max.apply(null, tot.concat([1]));
        var thisWk = tot[7], lastWk = tot[6];
        bTrend._r.textContent = thisWk + " this week" + (lastWk || thisWk ? " · " + (thisWk >= lastWk ? "+" : "") + (thisWk - lastWk) + " vs last" : "");
        bTrend._b.replaceChildren(h("div", {class: "sc-cols"}, wks.map(function (s, i) {
          var segs = TYPES.filter(function (t) { return s[t.k]; });
          return h("div", {class: "sc-col", title: labels[i] + ": " + tot[i] + (segs.length ? " (" + segs.map(function (t) { return t.l + " " + s[t.k]; }).join(", ") + ")" : "")},
            h("b", null, tot[i] ? String(tot[i]) : ""),
            h("span", {class: "sc-col-p"}, tot[i] ? h("span", {class: "sc-col-s", style: "height:" + (tot[i] / mxw * 100) + "%"}, segs.map(function (t) { return h("u", {style: "flex:" + s[t.k] + ";background:" + t.c}); })) : h("u", {class: "zero"})),
            h("i", null, labels[i]));
        })), h("div", {class: "sc-note"}, "Scanner log starts " + whenStr(inc.length ? inc[inc.length - 1].t : now, true) + ". Weeks before that read as zero, not as quiet."));
      } else bTrend._b.replaceChildren(loading(X.caches.scanner, "scanner feed"));

      /* ---- typical profile ---- */
      if (inc && inc.length) {
        var ages = inc.map(function (x) { return x.age; }).filter(function (v) { return v != null; }).sort(function (a, b) { return a - b; });
        var med = ages.length ? ages[Math.floor(ages.length / 2)] : null, fN = inc.filter(function (x) { return x.sex === "F"; }).length, mN = inc.filter(function (x) { return x.sex === "M"; }).length;
        var hrs = [0, 0, 0, 0]; inc.forEach(function (x) { hrs[Math.floor(new Date(x.t).getHours() / 6)]++; });
        var hrL = ["overnight", "morning", "afternoon", "evening"], hi = hrs.indexOf(Math.max.apply(null, hrs));
        var tc = {}; inc.forEach(function (x) { tc[x.type.k] = (tc[x.type.k] || 0) + 1; }); var topT = Object.keys(tc).sort(function (a, b) { return tc[b] - tc[a]; })[0];
        var town = {}; inc.forEach(function (x) { var n = x.place ? x.place.name.replace(/^.*, /, "") : null; if (n) town[n] = (town[n] || 0) + 1; }); var topTown = Object.keys(town).sort(function (a, b) { return town[b] - town[a]; })[0];
        var sx = fN + mN, medN = inc.filter(function (x) { return /sick|fall|cardiac/.test(x.type.k); }).length;
        bProf._r.textContent = inc.length + " calls read";
        bProf._b.replaceChildren(h("div", {class: "sc-prof"},
          h("div", {class: "sc-prof-hero"},
            h("span", {class: "sc-prof-ic", style: "color:" + TYPE_BY[topT].c}, icon(TYPE_BY[topT].d, 22)),
            h("div", null, h("b", null, (sx ? (fN >= mN ? "Woman" : "Man") : "Person") + (med != null ? ", about " + med : "")),
              h("small", null, TYPE_BY[topT].l.toLowerCase() + ", " + hrL[hi] + (topTown ? ", " + topTown : "")))),
          h("div", {class: "sc-prof-row"}, h("span", null, "Sex"), sx ? h("span", {class: "sc-split"}, h("u", {style: "flex:" + fN + ";background:#d583c9", title: "Female " + fN}), h("u", {style: "flex:" + mN + ";background:#5b9bd5", title: "Male " + mN})) : h("small", null, "not stated"), h("b", null, sx ? Math.round(fN / sx * 100) + "% F" : "")),
          h("div", {class: "sc-prof-row"}, h("span", null, "Age"), ages.length ? h("span", {class: "sc-agebar"}, h("u", {style: "left:" + Math.min(100, ages[0]) + "%;width:" + Math.max(1, Math.min(100, ages[ages.length - 1]) - ages[0]) + "%"}), h("i", {style: "left:" + Math.min(100, med) + "%"})) : h("small", null, "not stated"), h("b", null, ages.length ? ages[0] + " to " + ages[ages.length - 1] : "")),
          h("div", {class: "sc-prof-row"}, h("span", null, "Medical"), h("span", {class: "sc-split"}, h("u", {style: "flex:" + medN + ";background:#5aa9e6"}), h("u", {style: "flex:" + (inc.length - medN) + ";background:var(--line)"})), h("b", null, Math.round(medN / inc.length * 100) + "%"))));
      } else bProf._b.replaceChildren(inc ? X.modPlaceholder("No calls logged yet") : loading(X.caches.scanner, "scanner feed"));

      /* ---- near home: confirmed street addresses only ---- */
      if (inc) proximity(bWhere, pts, inc.filter(function (x) { return x.t >= since; }).length, M, paint);
      else bWhere._b.replaceChildren(loading(X.caches.scanner, "scanner feed"));

      /* ---- clock: hour of day x day of week ---- */
      if (inc) {
        var cells = []; for (var dI = 0; dI < 7; dI++) { cells.push([0, 0, 0, 0, 0, 0, 0, 0]); }
        inc.forEach(function (x) { var d = new Date(x.t); cells[d.getDay()][Math.floor(d.getHours() / 3)]++; });
        var mxc = Math.max.apply(null, cells.map(function (r) { return Math.max.apply(null, r); }).concat([1]));
        var DN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], HL = ["12a", "3a", "6a", "9a", "12p", "3p", "6p", "9p"];
        bClock._b.replaceChildren(h("div", {class: "sc-heat"},
          h("span"), HL.map(function (l) { return h("i", null, l); }),
          [1, 2, 3, 4, 5, 6, 0].map(function (di) {
            return [h("i", null, DN[di])].concat(cells[di].map(function (v, k) { return h("u", {style: v ? "background:color-mix(in srgb,#c96a6a " + Math.round(25 + 75 * v / mxc) + "%,transparent)" : "", title: DN[di] + " " + HL[k] + ": " + v + (v === 1 ? " call" : " calls")}, v ? String(v) : ""); }));
          })));
      } else bClock._b.replaceChildren(loading(X.caches.scanner, "scanner feed"));

      /* ---- live feed: dispatch calls only, newest first. Time sits in a fixed column on the right
         with a liveness dot and the age of the post under it. ---- */
      bFeed._r.replaceChildren();
      if (!inc) bFeed._b.replaceChildren(loading(X.caches.scanner, "scanner feed"));
      else fillFeed(bFeed, inc.length ? h("div", {class: "sc-feed"}, inc.slice(0, 60).map(function (x) {
        var where = x.addr ? x.addr + (x.place ? ", " + x.place.name.replace(/^.*, /, "") : "") : x.place ? x.place.name : "Place not stated";
        var inner = [h("span", {class: "sc-f-ic", style: "--pc:" + x.type.c, title: x.type.l}, icon(x.type.d, 14)),
          h("span", {class: "sc-f-m"},
            h("b", null, x.text),
            h("span", {class: "sc-f-meta"}, h("span", {class: "sc-f-where"}, where), h("span", {class: "sc-f-src", title: x.src || ""}, x.src || "Source not given"))),
          h("span", {class: "sc-f-t"},
            h("b", {style: "color:" + x.type.c}, timeStr(x.t)),
            h("small", null, new Date(x.t).toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"})),
            liveTag(x.t, 2 * 3600000, DAY, "Posted"))];
        return x.link ? h("a", {class: "sc-f", href: x.link, target: "_blank", rel: "noopener", title: "Open the source post"}, inner) : h("div", {class: "sc-f nolink", title: "This entry has no source link in the sheet"}, inner);
      })) : X.modPlaceholder("No calls logged yet"));

      /* ---- header chips ---- */
      var day24 = (inc || []).filter(function (x) { return x.t > now - DAY; }).length, lastInc = inc && inc[0];
      F.sum.replaceChildren(
        chip("Last 24 h", inc ? String(day24) : "…", "#c96a6a"),
        chip(monthName, inc ? String(month.length) : "…", "#e0b23e"),
        chip("Last call", lastInc ? agoL(lastInc.t) : "…", lastInc ? lastInc.type.c : null, lastInc ? lastInc.t : null));
      sourceChips().forEach(function (c) { F.sum.appendChild(c); });
      var sBoxes = [bMap, bType, bTrend, bProf, bWhere, bClock, bFeed], pend = GEO.q.length + (GEO.busy ? 1 : 0);
      sBoxes.forEach(function (b) { stampBox(b, X.caches.scanner, lastInc ? lastInc.t : null, 2 * 3600000, DAY, b === bMap || b === bWhere ? pend : 0, "incident"); });
      F.sum.appendChild(rollup(sBoxes));

      wallCard(inc, fm, month, monthName);
    }

    paint();
    loadAll(api, schedule);
    startRereads(F.page, api, schedule);
    return F.page;
  };

  /* ================= Events page ================= */
  var EV = {win: 7, list: "up"};
  CC.views.LocalCENTCOMEvents = function (api) {
    var F = frame("events", api), M = MAPS.events;
    var winBtns = F.seg("Map window", [[1, "Today"], [7, "7 days"], [30, "30 days"]], function () { return EV.win; }, function (v) { EV.win = v; paint(); });
    var bMap = F.box("sc-b-map", "Heat map by kind, next 7 days", winBtns);
    var mapNote = h("div", {class: "sc-map-legend"}); bMap._b.appendChild(mapNote);
    var bType = F.box("sc-b-type", "Next 30 days by kind");
    var bTrend = F.box("sc-b-trend", "Events per week");
    var bProf = F.box("sc-b-prof", "Next up");
    var bWhere = F.box("sc-b-where", "Where events are");
    var bClock = F.box("sc-b-clock", "Next 4 weeks");
    var listSeg = F.seg("Feed window", [["up", "Upcoming"], ["past", "Past week"]], function () { return EV.list; }, function (v) { EV.list = v; paint(); });
    var bFeed = F.box("sc-b-feed", "Activity feed", listSeg);
    var schedule = scheduler(paint);
    mountMap(M, bMap, paint);

    function paint() {
      var now = Date.now(), fm = feedModel(), d0 = new Date(); d0.setHours(0, 0, 0, 0);
      var t0 = d0.getTime(), monthStart = new Date(d0.getFullYear(), d0.getMonth(), 1).getTime(), monthEnd = new Date(d0.getFullYear(), d0.getMonth() + 1, 1).getTime();
      var monthName = d0.toLocaleDateString("en-US", {month: "long"});
      var list = fm ? fm.list : [];
      var upcoming = list.filter(function (e) { return e.t >= t0; });

      /* ---- map: events from today through the window ---- */
      bMap.querySelector(".sc-box-h span").textContent = "Heat map by kind, " + (EV.win === 1 ? "today" : "next " + EV.win + " days");
      var pts = [], unplaced = 0, until = t0 + EV.win * DAY;
      upcoming.forEach(function (e, i) {
        if (e.t >= until) return;
        if (!e.pl) { unplaced++; return; }
        pts.push({id: "e" + i + e.title.slice(0, 12), lat: e.pl.lat, lng: e.pl.lng, type: e.type, what: e.title, where: e.place || e.pl.name, when: whenStr(e.t), src: e.src, link: e.link});
      });
      var shown = pts.filter(function (p) { return !M.hidden[p.type.k]; });
      try { drawMarkers(M, shown, "e" + EV.win + Object.keys(M.hidden).filter(function (k) { return M.hidden[k]; }).join("")); } catch (e) { console.warn("[cntcom] markers", e); }
      legend(mapNote, pts, ETYPE_BY, true, fm, unplaced, M, paint);

      /* ---- next 30 days by kind ---- */
      if (fm) {
        var month = upcoming.filter(function (e) { return e.t < t0 + 30 * DAY; }), byT = {};
        month.forEach(function (e) { byT[e.type.k] = (byT[e.type.k] || 0) + 1; });
        var rows = ETYPES.filter(function (t) { return byT[t.k]; }).map(function (t) { return {l: t.l, v: byT[t.k], c: t.c, d: t.d}; }).sort(function (a, b) { return b.v - a.v; });
        bType._r.textContent = month.length + " total";
        bType._b.replaceChildren(rows.length ? hbars(rows, month.length) : X.modPlaceholder("Nothing listed in the next 30 days"));
      } else bType._b.replaceChildren(loading(X.caches.feed, "local feed"));

      /* ---- per week: 4 weeks back, this week, 3 ahead ---- */
      if (fm) {
        var wkStart = t0 - ((d0.getDay() + 6) % 7) * DAY, wks = [], labels = [];
        for (var w = -4; w <= 3; w++) {
          var a = wkStart + w * 7 * DAY, z = a + 7 * DAY, seg = {};
          list.forEach(function (e) { if (e.t >= a && e.t < z) seg[e.type.k] = (seg[e.type.k] || 0) + 1; });
          wks.push(seg); labels.push(w === 0 ? "this wk" : new Date(a).toLocaleDateString("en-US", {month: "numeric", day: "numeric"}));
        }
        var tot = wks.map(function (s) { return Object.keys(s).reduce(function (q, k) { return q + s[k]; }, 0); }), mxw = Math.max.apply(null, tot.concat([1]));
        bTrend._r.textContent = tot[4] + " this week" + (tot[5] ? " · " + tot[5] + " next" : "");
        bTrend._b.replaceChildren(h("div", {class: "sc-cols"}, wks.map(function (s, i) {
          var segs = ETYPES.filter(function (t) { return s[t.k]; });
          return h("div", {class: "sc-col" + (i === 4 ? " now" : i > 4 ? " ahead" : ""), title: labels[i] + ": " + tot[i] + (segs.length ? " (" + segs.map(function (t) { return t.l + " " + s[t.k]; }).join(", ") + ")" : "")},
            h("b", null, tot[i] ? String(tot[i]) : ""),
            h("span", {class: "sc-col-p"}, tot[i] ? h("span", {class: "sc-col-s", style: "height:" + (tot[i] / mxw * 100) + "%"}, segs.map(function (t) { return h("u", {style: "flex:" + s[t.k] + ";background:" + t.c}); })) : h("u", {class: "zero"})),
            h("i", null, labels[i]));
        })), h("div", {class: "sc-note"}, "Weeks ahead fill in as venues post. Faded bars are still to come."));
      } else bTrend._b.replaceChildren(loading(X.caches.feed, "local feed"));

      /* ---- next up: countdown to the next event, then the two after it ---- */
      if (fm) {
        var nx = upcoming.slice(0, 3);
        bProf._r.textContent = upcoming.length + " ahead";
        if (!nx.length) bProf._b.replaceChildren(X.modPlaceholder("Nothing listed ahead"));
        else {
          var e0 = nx[0], days = Math.round((new Date(e0.t).setHours(0, 0, 0, 0) - t0) / DAY);
          var cd = days === 0 ? (e0.hasTime && e0.t > now ? "in " + agoUntil(e0.t) : "Today") : days === 1 ? "Tomorrow" : "in " + days + " days";
          bProf._b.replaceChildren(h("div", {class: "sc-next"},
            h("div", {class: "sc-next-hero"}, calPage(e0, "lg"),
              h("div", {class: "sc-next-m"}, h("em", {style: "color:" + e0.type.c}, cd), h("b", null, e0.title), h("small", null, (e0.place || (e0.pl ? e0.pl.name : "Place not given")) + (e0.hasTime ? " · " + timeStr(e0.t) : "")))),
            nx.slice(1).map(function (e) {
              var dd = Math.round((new Date(e.t).setHours(0, 0, 0, 0) - t0) / DAY);
              return h("div", {class: "sc-next-row"}, h("span", {class: "sc-next-d"}, dd === 0 ? "Today" : dd === 1 ? "Tmrw" : new Date(e.t).toLocaleDateString("en-US", {month: "short", day: "numeric"})),
                h("span", {class: "sc-next-dot", style: "background:" + e.type.c}), h("span", {class: "sc-next-t"}, e.title));
            })));
        }
      } else bProf._b.replaceChildren(loading(X.caches.feed, "local feed"));

      /* ---- where ---- */
      if (fm) {
        var pool = list.filter(function (e) { return e.t >= t0 - 30 * DAY && e.t < t0 + 30 * DAY; }), tw = {};
        pool.forEach(function (e) { var n = e.pl ? (/Potsdam|Clarkson|SUNY Potsdam|Downtown/.test(e.pl.name) ? "Potsdam" : e.pl.name.replace(/^.*, /, "")) : "Not stated"; tw[n] = (tw[n] || 0) + 1; });
        var trows = Object.keys(tw).sort(function (a, b) { return (a === "Not stated") - (b === "Not stated") || tw[b] - tw[a]; }).slice(0, 6).map(function (k, i) { return {l: k, v: tw[k], c: k === "Not stated" ? "var(--muted)" : ["#4fbfb0", "#5b9bd5", "#8d6fd1", "#e0b23e", "#d98c5f", "#6bbf59"][i % 6]}; });
        bWhere._r.textContent = "30 days either side";
        bWhere._b.replaceChildren(trows.length ? hbars(trows, pool.length) : X.modPlaceholder("No events in range"));
      } else bWhere._b.replaceChildren(loading(X.caches.feed, "local feed"));

      /* ---- next 4 weeks as a calendar, Monday first, today outlined ---- */
      if (fm) {
        var cStart = t0 - ((d0.getDay() + 6) % 7) * DAY, cnt = {}, mxd = 1;
        list.forEach(function (e) { var k = new Date(e.t).toDateString(); cnt[k] = (cnt[k] || 0) + 1; });
        Object.keys(cnt).forEach(function (k) { mxd = Math.max(mxd, cnt[k]); });
        var cellsC = [];
        for (var c = 0; c < 28; c++) {
          var dt = new Date(cStart + c * DAY + 3600000), k = dt.toDateString(), v = cnt[k] || 0, past = dt.getTime() < t0, today = k === d0.toDateString();
          cellsC.push(h("u", {class: (past ? "past" : "") + (today ? " today" : ""), style: v && !past ? "background:color-mix(in srgb,#4fbfb0 " + Math.round(25 + 75 * v / mxd) + "%,transparent)" : "",
            title: dt.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"}) + ": " + v + (v === 1 ? " event" : " events")}, h("small", null, String(dt.getDate())), v && !past ? h("b", null, String(v)) : null));
        }
        bClock._r.textContent = new Date(cStart).toLocaleDateString("en-US", {month: "short", day: "numeric"}) + " to " + new Date(cStart + 27 * DAY).toLocaleDateString("en-US", {month: "short", day: "numeric"});
        bClock._b.replaceChildren(h("div", {class: "sc-cal"}, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(function (l) { return h("i", null, l); }), cellsC));
      } else bClock._b.replaceChildren(loading(X.caches.feed, "local feed"));

      /* ---- activity feed: the date always sits in the same calendar block on the left; liveness and
         last update sit in a fixed column on the right. ---- */
      bFeed._r.replaceChildren(listSeg);
      bFeed.querySelector(".sc-box-h span").textContent = EV.list === "up" ? "Activity feed" : "Activity feed, past week";
      if (!fm) bFeed._b.replaceChildren(loading(X.caches.feed, "local feed"));
      else {
        var items = EV.list === "up" ? upcoming.filter(function (e) { return e.t < t0 + 45 * DAY; }).slice(0, 60)
          : list.filter(function (e) { return e.t < t0 && e.t >= t0 - 7 * DAY; }).reverse().slice(0, 60);
        fillFeed(bFeed, items.length ? h("div", {class: "sc-feed sc-evfeed"}, items.map(function (e) {
          var dd = Math.round((new Date(e.t).setHours(0, 0, 0, 0) - t0) / DAY);
          var st = dd === 0 ? ["Today", "now"] : dd > 0 ? [dd === 1 ? "Tomorrow" : "In " + dd + " days", "ahead"] : [(-dd === 1 ? "Yesterday" : -dd + " days ago"), "past"];
          var inner = [calPage(e),
            h("span", {class: "sc-f-m"},
              h("b", null, e.title),
              h("span", {class: "sc-f-meta"}, h("span", {class: "sc-f-kind", style: "color:" + e.type.c}, icon(e.type.d, 11), e.type.l), h("span", {class: "sc-f-where"}, e.place || (e.pl ? e.pl.name : "Place not given")), h("span", {class: "sc-f-src", title: e.src || ""}, e.src || "Source not given"))),
            h("span", {class: "sc-f-t"},
              h("span", {class: "sc-st sc-st-" + st[1]}, st[0]),
              liveTag(e.upd, 12 * 3600000, 3 * DAY, "Row updated"))];
          return e.link ? h("a", {class: "sc-f", href: e.link, target: "_blank", rel: "noopener", title: "Open the source post"}, inner) : h("div", {class: "sc-f nolink", title: "This entry has no source link in the sheet"}, inner);
        })) : X.modPlaceholder(EV.list === "up" ? "Nothing listed ahead" : "Nothing in the past week"));
      }

      /* ---- header chips ---- */
      var todayN = fm ? list.filter(function (e) { return e.day === d0.toDateString(); }).length : null;
      var weekN = fm ? upcoming.filter(function (e) { return e.t < t0 + 7 * DAY; }).length : null;
      var newest = fm ? list.reduce(function (m, e) { return e.upd && e.upd > m ? e.upd : m; }, 0) : 0;
      setKids(F.sum, [
        chip("Today", todayN != null ? String(todayN) : "…", "#4fbfb0"),
        chip("Next 7 days", weekN != null ? String(weekN) : "…", "#5b9bd5"),
        chip("Newest update", newest ? agoL(newest) : "…", "#8d6fd1", newest || null),
        fm && fm.bad ? chip("Held back", fm.bad + (fm.bad === 1 ? " bad date" : " bad dates"), "#8a93a6") : null].concat(sourceChips()));
      var eBoxes = [bMap, bType, bTrend, bProf, bWhere, bClock, bFeed];
      eBoxes.forEach(function (b) { stampBox(b, X.caches.feed, newest || null, 12 * 3600000, 3 * DAY, 0, "update"); });
      F.sum.appendChild(rollup(eBoxes));

      if (fm && X.caches.scanner.rows) { var inc = scannerModel(), mS = monthStart; wallCard(inc, fm, inc.filter(function (x) { return x.t >= mS; }), monthName); }
    }
    function agoUntil(t) { var m = (t - Date.now()) / 60000; return m < 60 ? Math.max(1, Math.round(m)) + " min" : Math.round(m / 60) + " h"; }

    paint();
    loadAll(api, schedule);
    startRereads(F.page, api, schedule);
    return F.page;
  };
  /* Calendar page: month on top (tinted by kind), day number, weekday, and the time when the row has one.
     Same size and place on every card, so dates line up down the feed. */
  function calPage(e, size) {
    var d = new Date(e.t);
    return h("span", {class: "sc-calp" + (size ? " " + size : ""), style: "--pc:" + e.type.c, title: whenStr(e.t)},
      h("i", null, d.toLocaleDateString("en-US", {month: "short"})),
      h("b", null, String(d.getDate())),
      h("small", null, e.hasTime ? timeStr(e.t).replace(":00", "").replace(" ", "").toLowerCase() : d.toLocaleDateString("en-US", {weekday: "short"})));
  }

  /* Home wall card: last incident, this month by type, a calm 14-day chart stacked by type, next happening. */
  function wallCard(inc, fm, month, monthName) {
    if (!inc || !fm) return; // wait for both so the card does not draw half-filled
    var rows = [], d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var last = inc[0];
    rows.push({w: "ago", q: "Last incident", icon: "radio", t: last ? last.t : null, a: last ? last.type.l + (last.place ? ", " + last.place.name.replace(/^.*, /, "") : "") : "No calls logged", sub: last ? last.text : ""});
    var byT = {}; month.forEach(function (x) { byT[x.type.k] = (byT[x.type.k] || 0) + 1; });
    var mx = Math.max.apply(null, ["sick", "mva", "fire", "alarm"].map(function (k) { return byT[k] || 0; }).concat([1]));
    rows.push({w: "chips", q: monthName + ": " + month.length + " calls", chips: [["sick", "Sick"], ["fall", "Falls"], ["mva", "Crashes"], ["alarm", "Alarms"]].map(function (k) { return {l: k[1], v: String(byT[k[0]] || 0), pct: (byT[k[0]] || 0) / mx * 100}; })});
    var vals = [], lbl = [], stacks = [], tips = [];
    for (var i = 13; i >= 0; i--) {
      var a = d0.getTime() - i * DAY, z = a + DAY, s = {};
      inc.forEach(function (x) { if (x.t >= a && x.t < z) s[x.type.k] = (s[x.type.k] || 0) + 1; });
      var n = Object.keys(s).reduce(function (q, k) { return q + s[k]; }, 0);
      vals.push(n); stacks.push(TYPES.filter(function (t) { return s[t.k]; }).map(function (t) { return {v: s[t.k], c: t.c}; }));
      lbl.push(i % 3 === 0 ? String(new Date(a).getDate()) : "");
      tips.push(new Date(a).toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"}) + ": " + n + (n === 1 ? " call" : " calls"));
    }
    rows.push({w: "bars", q: "Calls per day, 14 days", values: vals, labels: lbl, stacks: stacks, tips: tips, a: vals.reduce(function (q, v) { return q + v; }, 0) + " calls"});
    var next = fm.list.filter(function (e) { return e.t >= d0.getTime(); })[0];
    rows.push({w: "cal", q: "Next event", dayOnly: true, t: next ? next.t : null, a: next ? next.title : "Nothing listed", sub: next ? (next.place || next.src) : ""});
    X.answers("Local / CENTCOM", rows);
    if (CC.setCatSummary) CC.setCatSummary("Local / CENTCOM", inc.length + " calls logged", false, []);
  }
})();
