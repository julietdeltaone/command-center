/* Sentcom (was Local / CENTCOM). Owner: Atlas (claude). Nov 29, 2026, JD's brief:
   "6 or 8 little widgets", a smooth map of local events from the last 24 hours with small icons by type
   around Potsdam, incidents by type for the month (car accidents, fires, sick calls...), trends, a
   typical profile, every feed entry linking to its source with what / where / when / source, the
   empty title space used for summary items, and never any duplicate entries.

   Data: CENTCOM sheet (Apollo's pipeline), read through the shared caches in cc-categories.js
   (CC._centcom). Scanner = dispatch posts (incidents). Feed = local happenings (events).
   Incident type, age, sex and town are a light text read of the dispatch sentence, not sheet columns.
   Map: Leaflet 1.9.4 (cdnjs) with CARTO tiles, created once and kept alive across repaints; only the
   marker layer changes, so loading data or switching the window never rebuilds the map.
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
    {k: "mva", l: "Car accident", c: "#e0b23e", re: /\bmva\b|motor vehicle|car (?:into|vs|versus)|crash|rollover|vehicle accident|collision|pedestrian struck/i,
      d: "M5 16.5h14 M6.5 16.5V19 M17.5 16.5V19 M4 16.5v-4l2-5.5h12l2 5.5v4 M4.5 12h15"},
    {k: "fire", l: "Fire", c: "#e2654a", re: /on fire|structure fire|house fire|chimney|brush fire|vehicle fire|smoke (?:showing|in|from)|arcing|flames|working fire/i,
      d: "M12 21c-4 0-6.5-2.6-6.5-6.2 0-3.4 2.6-5.3 3.6-8.3 1.6 1.5 2 3 2 4.4C12.6 9 14 6.6 13.6 3c3.3 2.3 4.9 6.2 4.9 9.6 0 5-2.6 8.4-6.5 8.4z"},
    {k: "alarm", l: "Fire alarm", c: "#d98c5f", re: /alarm/i,
      d: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z M10 20.5h4"},
    {k: "cardiac", l: "Unresponsive", c: "#d65a8f", re: /unresponsive|unconscious|\bcpr\b|cardiac|chest pain|not breathing|overdose/i,
      d: "M3 12h4l2-5 3 10 2-5h7"},
    {k: "fall", l: "Fall", c: "#8d6fd1", re: /\bfall|fallen|\bfell\b|lift assist|lifeline/i,
      d: "M13 4.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M9 21l2-7-3-3 2-4 4 3h3 M4 21h16"},
    {k: "sick", l: "Sick call", c: "#5aa9e6", re: /sick|abdominal|altered|faint|syncop|seizure|breathing|medical|pain|injur|bleed|stroke|diabet|nause|weak/i,
      d: "M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"},
    {k: "police", l: "Police", c: "#9b7fe0", re: /\bpolice\b|trooper|sheriff|arrest/i,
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
    var iTi = col(H, "title"), iW = col(H, "when"), iP = col(H, "place"), iL = col(H, "link"), iS = col(H, "sources"), iG = col(H, "grade"), iK = col(H, "kind");
    var byKey = {}, list = [], bad = 0;
    rows.forEach(function (r) {
      if (iK != null && /scanner/i.test(r[iK])) return; // dispatch rows come from the Scanner tab already
      var title = clean(fmtCell(r[iTi])); if (!title) return;
      var t = CC.saneTime(r[iW], 270); if (!t) { bad++; return; }
      var day = new Date(t).toDateString(), k = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + "|" + day;
      if (byKey[k]) return; byKey[k] = 1;
      var src = X.sourceLabel(fmtCell(r[iS])), place = clean(fmtCell(r[iP]));
      list.push({t: t, title: title, place: place, link: iL != null ? r[iL] : "", src: src, grade: iG != null ? r[iG] : "", day: day,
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
    js.onload = function () { LEAF.state = "ready"; var q = LEAF.cbs; LEAF.cbs = []; q.forEach(function (f) { try { f(); } catch (e) { console.warn("[sentcom] map", e); } }); };
    js.onerror = function () { LEAF.state = "failed"; };
    document.head.appendChild(js);
  }
  var MAP = {el: null, map: null, layer: null, win: 24, lastSig: ""};
  function mapEl() {
    if (MAP.el) return MAP.el;
    MAP.el = h("div", {class: "sc-map"}, h("div", {class: "sc-map-ph"}, "Loading map"));
    return MAP.el;
  }
  function ensureMap() {
    if (MAP.map || !window.L) return;
    var el = MAP.el; el.innerHTML = "";
    var light = document.documentElement.getAttribute("data-theme") === "light";
    var m = L.map(el, {center: [44.669, -74.985], zoom: 11, zoomSnap: 0.25, zoomDelta: 0.5, wheelPxPerZoomLevel: 120, preferCanvas: false, attributionControl: true, zoomControl: true, fadeAnimation: true, zoomAnimation: true, markerZoomAnimation: true, worldCopyJump: false, maxBounds: [[43.2, -76.8], [45.4, -73.0]], minZoom: 8, maxZoom: 16});
    /* Esri canvas tiles (no key needed): a dark grey base plus a separate label layer on top. */
    var ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/" + (light ? "World_Light_Gray_" : "World_Dark_Gray_");
    var topt = {maxZoom: 16, maxNativeZoom: 16, updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 4};
    L.tileLayer(ESRI + "Base/MapServer/tile/{z}/{y}/{x}", Object.assign({attribution: 'Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'}, topt)).addTo(m);
    L.tileLayer(ESRI + "Reference/MapServer/tile/{z}/{y}/{x}", Object.assign({pane: "overlayPane", opacity: 0.9}, topt)).addTo(m);
    MAP.map = m; MAP.layer = L.layerGroup().addTo(m);
    /* Keep the map sized to its box when the window or layout changes (no grey strips). */
    if (window.ResizeObserver) new ResizeObserver(function () { if (!MAP.map) return; if (MAP.needFit) fitMap(false); else if (el.clientWidth > 10) MAP.map.invalidateSize({pan: false}); }).observe(el);
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }
  function whenStr(t, dateOnly) {
    var d = new Date(t), ds = d.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"});
    return dateOnly || (!d.getHours() && !d.getMinutes()) ? ds : ds + ", " + d.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"});
  }
  function drawMarkers(points) {
    if (!MAP.map) return;
    var sig = points.map(function (p) { return p.id; }).join("|") + "|" + MAP.win;
    if (sig === MAP.lastSig) return; MAP.lastSig = sig;
    MAP.layer.clearLayers();
    var b = [];
    points.forEach(function (p) {
      var ic = L.divIcon({className: "sc-pin-wrap", html: '<span class="sc-pin" style="--pc:' + p.type.c + '">' + iconHtml(p.type.d, 13) + "</span>", iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12]});
      var mk = L.marker([p.lat, p.lng], {icon: ic, keyboard: true, title: p.type.l + ": " + p.what, riseOnHover: true});
      mk.bindPopup('<div class="sc-pop"><b style="color:' + p.type.c + '">' + esc(p.type.l) + "</b><p>" + esc(p.what) + "</p><dl><dt>Where</dt><dd>" + esc(p.where) + "</dd><dt>When</dt><dd>" + esc(p.when) +
        "</dd><dt>Source</dt><dd>" + (p.link ? '<a href="' + esc(p.link) + '" target="_blank" rel="noopener">' + esc(p.src || "Open source") + "</a>" : esc(p.src || "Not given")) + "</dd></dl></div>", {maxWidth: 280, autoPanPadding: [20, 20]});
      mk.addTo(MAP.layer); b.push([p.lat, p.lng]);
    });
    MAP.bounds = b; fitMap(true);
  }
  /* Only move the camera when the map box is on screen with a real size (a page warmed off-screen
     has a 0 x 0 box, and animating there throws). The ResizeObserver calls this again once it shows. */
  function fitMap(animate) {
    var el = MAP.el, m = MAP.map; if (!m || !el || !el.isConnected || el.clientWidth < 10 || el.clientHeight < 10) { MAP.needFit = true; return; }
    MAP.needFit = false;
    try {
      m.invalidateSize({pan: false});
      var b = MAP.bounds || [];
      if (b.length) { var bb = L.latLngBounds(b).pad(0.35); if (animate) m.flyToBounds(bb, {maxZoom: 13, duration: 0.6}); else m.fitBounds(bb, {maxZoom: 13, animate: false}); }
      else if (animate) m.flyTo([44.669, -74.985], 11, {duration: 0.6}); else m.setView([44.669, -74.985], 11, {animate: false});
    } catch (e) { console.warn("[sentcom] fit", e); }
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
  function chip(label, value, color) { return h("span", {class: "sc-chip"}, h("i", {style: color ? "background:" + color : ""}), h("span", null, label), h("b", null, value)); }

  var FILTER = {feed: "all"};
  var SUM = {el: null};

  CC.views.LocalCENTCOM = function (api) {
    var page = h("div", {class: "hp-wrap hp-canvas sc"});
    var head = X.catHead("Sentcom", "local-centcom", api);
    SUM.el = h("div", {class: "sc-sum"});
    head.insertBefore(SUM.el, head.firstChild);
    page.appendChild(head);
    var grid = h("div", {class: "sc-grid"});
    page.appendChild(grid);

    /* persistent boxes; paint() only refills their bodies */
    function box(cls, title, right) {
      var r = h("div", {class: "sc-box-r"}, right || null), b = h("div", {class: "sc-box-b"});
      var el = h("section", {class: "hp-mod sc-box " + cls}, h("div", {class: "sc-box-h"}, h("span", null, title), r), b);
      el._b = b; el._r = r; grid.appendChild(el); return el;
    }
    var winBtns = h("div", {class: "sc-seg", role: "group", "aria-label": "Map window"});
    [[24, "24 h"], [168, "7 days"], [720, "30 days"]].forEach(function (w) {
      winBtns.appendChild(h("button", {type: "button", class: MAP.win === w[0] ? "on" : "", onclick: function (e) {
        e.stopPropagation(); MAP.win = w[0]; Array.prototype.forEach.call(winBtns.children, function (b) { b.className = ""; }); this.className = "on"; paint();
      }}, w[1]));
    });
    var bMap = box("sc-b-map", "Map, last 24 hours", winBtns);
    bMap._b.appendChild(mapEl()); var mapNote = h("div", {class: "sc-map-legend"}); bMap._b.appendChild(mapNote);
    var bType = box("sc-b-type", "Incidents this month");
    var bTrend = box("sc-b-trend", "Trend, last 8 weeks");
    var bProf = box("sc-b-prof", "Typical call");
    var bWhere = box("sc-b-where", "Where calls come from");
    var bClock = box("sc-b-clock", "When calls come in");
    var feedSeg = h("div", {class: "sc-seg", role: "group", "aria-label": "Feed filter"});
    var bFeed = box("sc-b-feed", "Live feed", feedSeg);
    [["all", "All"], ["inc", "Incidents"], ["evt", "Happenings"]].forEach(function (f) {
      feedSeg.appendChild(h("button", {type: "button", class: FILTER.feed === f[0] ? "on" : "", onclick: function () {
        FILTER.feed = f[0]; Array.prototype.forEach.call(feedSeg.children, function (b) { b.className = ""; }); this.className = "on"; paint();
      }}, f[1]));
    });

    withLeaflet(function () { ensureMap(); MAP.lastSig = ""; paint(); setTimeout(function () { fitMap(false); }, 80); });
    setTimeout(function () { if (LEAF.state === "failed" && MAP.el) MAP.el.innerHTML = '<div class="sc-map-ph">Map library could not load. The feed and stats still work.</div>'; }, 8000);

    var _raf = null;
    function schedule() { if (_raf) return; _raf = requestAnimationFrame(function () { _raf = null; paint(); }); }

    function loading(c, what) { return X.modPlaceholder(c.err ? "Couldn't load the " + what : X.readingText(what, c), c.err || null); }

    function paint() {
      var now = Date.now(), inc = scannerModel(), fm = feedModel(), d0 = new Date(); d0.setHours(0, 0, 0, 0);
      var monthStart = new Date(d0.getFullYear(), d0.getMonth(), 1).getTime();
      var monthName = d0.toLocaleDateString("en-US", {month: "long"});

      /* ---- map ---- */
      bMap.querySelector(".sc-box-h span").textContent = "Map, last " + (MAP.win === 24 ? "24 hours" : MAP.win === 168 ? "7 days" : "30 days");
      var pts = [], unplaced = 0, since = now - MAP.win * 3600000;
      (inc || []).forEach(function (x, i) {
        if (x.t < since) return;
        if (!x.place) { unplaced++; return; }
        pts.push({id: "s" + x.t + i, lat: x.place.lat, lng: x.place.lng, type: x.type, what: x.text, where: (x.addr ? x.addr + ", " : "") + x.place.name, when: whenStr(x.t), src: x.src, link: x.link});
      });
      (fm ? fm.list : []).forEach(function (e, i) {
        /* events carry a date, not a time: count a day as inside the window if it overlaps it */
        if (e.t + DAY <= since || e.t > now) return;
        if (!e.pl) { unplaced++; return; }
        pts.push({id: "e" + i + e.title.slice(0, 12), lat: e.pl.lat, lng: e.pl.lng, type: EVT, what: e.title, where: e.place || e.pl.name, when: whenStr(e.t, true), src: e.src, link: e.link});
      });
      try { drawMarkers(pts); } catch (e) { console.warn("[sentcom] markers", e); }
      var legendTypes = {}; pts.forEach(function (p) { legendTypes[p.type.k] = (legendTypes[p.type.k] || 0) + 1; });
      mapNote.innerHTML = "";
      Object.keys(legendTypes).forEach(function (k) { var t = TYPE_BY[k]; mapNote.appendChild(h("span", {class: "sc-lg"}, h("i", {style: "color:" + t.c}, icon(t.d, 11)), t.l + " " + legendTypes[k])); });
      if (!pts.length) mapNote.appendChild(h("span", {class: "sc-lg muted"}, inc && fm ? "Nothing placed in this window" : "Reading the feeds"));
      if (unplaced) mapNote.appendChild(h("span", {class: "sc-lg muted"}, unplaced + " more without a place"));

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
        var sx = fN + mN;
        bProf._r.textContent = inc.length + " calls read";
        bProf._b.replaceChildren(h("div", {class: "sc-prof"},
          h("div", {class: "sc-prof-hero"},
            h("span", {class: "sc-prof-ic", style: "color:" + TYPE_BY[topT].c}, icon(TYPE_BY[topT].d, 22)),
            h("div", null, h("b", null, (sx ? (fN >= mN ? "Woman" : "Man") : "Person") + (med != null ? ", about " + med : "")),
              h("small", null, TYPE_BY[topT].l.toLowerCase() + ", " + hrL[hi] + (topTown ? ", " + topTown : "")))),
          h("div", {class: "sc-prof-row"}, h("span", null, "Sex"), sx ? h("span", {class: "sc-split"}, h("u", {style: "flex:" + fN + ";background:#d583c9", title: "Female " + fN}), h("u", {style: "flex:" + mN + ";background:#5b9bd5", title: "Male " + mN})) : h("small", null, "not stated"), h("b", null, sx ? Math.round(fN / sx * 100) + "% F" : "")),
          h("div", {class: "sc-prof-row"}, h("span", null, "Age"), ages.length ? h("span", {class: "sc-agebar"}, h("u", {style: "left:" + Math.min(100, ages[0]) + "%;width:" + Math.max(1, Math.min(100, ages[ages.length - 1]) - ages[0]) + "%"}), h("i", {style: "left:" + Math.min(100, med) + "%"})) : h("small", null, "not stated"), h("b", null, ages.length ? ages[0] + " to " + ages[ages.length - 1] : "")),
          h("div", {class: "sc-prof-row"}, h("span", null, "Medical"), h("span", {class: "sc-split"}, h("u", {style: "flex:" + inc.filter(function (x) { return /sick|fall|cardiac/.test(x.type.k); }).length + ";background:#5aa9e6"}), h("u", {style: "flex:" + inc.filter(function (x) { return !/sick|fall|cardiac/.test(x.type.k); }).length + ";background:var(--line)"})), h("b", null, Math.round(inc.filter(function (x) { return /sick|fall|cardiac/.test(x.type.k); }).length / inc.length * 100) + "%"))));
      } else bProf._b.replaceChildren(inc ? X.modPlaceholder("No calls logged yet") : loading(X.caches.scanner, "scanner feed"));

      /* ---- where ---- */
      if (inc) {
        var tw = {}; inc.forEach(function (x) { var n = x.place ? (x.place.name.indexOf("Potsdam") > -1 || /Clarkson|SUNY Potsdam|Downtown/.test(x.place.name) ? "Potsdam" : x.place.name) : "Not stated"; tw[n] = (tw[n] || 0) + 1; });
        var trows = Object.keys(tw).sort(function (a, b) { return tw[b] - tw[a]; }).slice(0, 6).map(function (k, i) { return {l: k, v: tw[k], c: k === "Not stated" ? "var(--muted)" : ["#c96a6a", "#d98c5f", "#e0b23e", "#6bbf59", "#4fbfb0", "#5b9bd5"][i % 6]}; });
        bWhere._r.textContent = Object.keys(tw).filter(function (k) { return k !== "Not stated"; }).length + " towns";
        bWhere._b.replaceChildren(hbars(trows, inc.length));
      } else bWhere._b.replaceChildren(loading(X.caches.scanner, "scanner feed"));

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

      /* ---- live feed: what / where / when / source, every row links out ---- */
      var items = [];
      if (FILTER.feed !== "evt" && inc) inc.slice(0, 40).forEach(function (x) { items.push({t: x.t, ty: x.type, what: x.text, where: x.addr ? x.addr + (x.place ? ", " + x.place.name.replace(/^.*, /, "") : "") : x.place ? x.place.name : "Place not stated", when: whenStr(x.t), src: x.src, link: x.link, inc: true}); });
      if (FILTER.feed !== "inc" && fm) fm.list.filter(function (e) { return e.t > now - 2 * DAY && e.t < now + 14 * DAY; }).forEach(function (e) { items.push({t: e.t, ty: EVT, what: e.title, where: e.place || (e.pl ? e.pl.name : "Place not given"), when: whenStr(e.t, true), src: e.src, link: e.link, conf: e.grade === "Confirmed"}); });
      items.sort(function (a, b) {
        /* incidents newest first; happenings by how close they are to now */
        return Math.abs(a.t - now) * (a.inc ? 1 : 1.5) - Math.abs(b.t - now) * (b.inc ? 1 : 1.5);
      });
      if (!inc && !fm) bFeed._b.replaceChildren(loading(X.caches.feed, "local feed"));
      else bFeed._b.replaceChildren(items.length ? h("div", {class: "sc-feed"}, items.slice(0, 60).map(function (it) {
        var inner = [h("span", {class: "sc-f-ic", style: "--pc:" + it.ty.c}, icon(it.ty.d, 14)),
          h("span", {class: "sc-f-m"},
            h("b", null, it.what),
            h("span", {class: "sc-f-meta"}, h("span", {class: "sc-f-where"}, it.where), h("span", {class: "sc-f-when", style: "color:" + it.ty.c}, it.when), h("span", {class: "sc-f-src"}, it.src || "Source not given")))];
        return it.link ? h("a", {class: "sc-f", href: it.link, target: "_blank", rel: "noopener", title: "Open the source post"}, inner) : h("div", {class: "sc-f nolink", title: "This entry has no source link in the sheet"}, inner);
      })) : X.modPlaceholder("Nothing in this window"));

      /* ---- title strip summary ---- */
      var day24 = (inc || []).filter(function (x) { return x.t > now - DAY; }).length;
      var lastInc = inc && inc[0], todayEv = fm ? fm.list.filter(function (e) { return e.day === d0.toDateString(); }).length : null;
      SUM.el.replaceChildren(
        chip("Last 24 h", inc ? String(day24) : "…", "#c96a6a"),
        chip(monthName, inc ? String(month.length) : "…", "#e0b23e"),
        chip("Last call", lastInc ? agoS(lastInc.t) + " ago" : "…", lastInc ? lastInc.type.c : null),
        chip("Today", todayEv != null ? todayEv + " happenings" : "…", "#4fbfb0"),
        chip("Sources", X.caches.sources.rows ? String(X.caches.sources.rows.length) : "…", "#8a93a6"),
        fm && fm.bad ? chip("Held back", fm.bad + (fm.bad === 1 ? " bad date" : " bad dates"), "#8a93a6") : null);

      wallCard(inc, fm, month, monthName);
    }
    function agoS(t) { var m = (Date.now() - t) / 60000; return m < 60 ? Math.max(1, Math.round(m)) + "m" : m < 2880 ? Math.round(m / 60) + "h" : Math.round(m / 1440) + "d"; }

    paint();
    var C = X.caches, G = X.gids;
    if (!C.sources.rows && !C.sources.err) X.loadSheet(X.sheet, G.sources, api, C.sources, schedule, 1200, "CENTCOM Sources");
    if (!C.feed.rows && !C.feed.err) X.loadSheet(X.sheet, G.feed, api, C.feed, schedule, 6000, "CENTCOM Feed");
    if (!C.scanner.rows && !C.scanner.err) X.loadSheet(X.sheet, G.scanner, api, C.scanner, schedule, 1000, "CENTCOM Scanner");
    return page;
  };

  /* Home wall card: last incident, this month by type, a calm 14-day chart stacked by type, next happening. */
  function wallCard(inc, fm, month, monthName) {
    if (!inc && !fm) return;
    if (!inc || !fm) return; // wait for both so the card does not draw half-filled
    var rows = [], now = Date.now(), d0 = new Date(); d0.setHours(0, 0, 0, 0);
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
    rows.push({w: "cal", q: "Next happening", dayOnly: true, t: next ? next.t : null, a: next ? next.title : "Nothing listed", sub: next ? (next.place || next.src) : ""});
    X.answers("Local / CENTCOM", rows);
    if (CC.setCatSummary) CC.setCatSummary("Local / CENTCOM", inc.length + " calls logged", false, []);
  }
})();
