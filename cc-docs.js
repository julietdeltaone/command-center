/* Command Center: Documents page (Personal > Documents). Dec 9 2026.
   Private data: Google Sheet "Personal Documents Data" (1JW6_vKDwD8KbTkZQ_r1YZ6mvgpNBiehEWFpG9ogsfM8), folder COMMAND CENTER.
   Tab 1 (gid 0): Document, Type, Issuer, Issued, Expires, Days Left, Status, ID Last 4, Source.
   Only expiry dates, type and status live in the sheet. Never full document numbers (last 4 at most).
   Nothing from the sheet is stored in this repo. Read only, through the hub's sheets reader like every other page. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}};
  CC.catLabel = CC.catLabel || {};
  CC.catLabel["Documents"] = "Documents";
  CC.subPages = CC.subPages || {};
  CC.subPages.docs = {view: "Documents", cat: "Documents", back: "personal", label: ""};

  var SHEET = "1JW6_vKDwD8KbTkZQ_r1YZ6mvgpNBiehEWFpG9ogsfM8", GID = "0", DAY = 86400000, TZ = "America/New_York";
  var C = {rows: null, header: null, err: null}, root = null, timer = null, API = null;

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
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function now() { return API && API.nowMs ? API.nowMs() : Date.now(); }
  function dayStart(t) { var d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function parseDay(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v == null ? "" : v).trim()); if (m) return new Date(+m[1], +m[2] - 1, +m[3]).getTime(); var t = Date.parse(String(v || "")); return isNaN(t) ? null : dayStart(t); }
  function fmt(t) { return t == null ? "" : new Date(t).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}); }
  function etTime(t) { try { return new Intl.DateTimeFormat("en-US", {timeZone: TZ, hour: "numeric", minute: "2-digit"}).format(new Date(t)); } catch (e) { return ""; } }

  /* Status is recomputed here from the expiry date so it never goes stale between sheet recalcs. */
  function kind(days) { return days < 0 ? "bad" : days <= 60 ? "warn" : days <= 180 ? "watch" : "good"; }
  function word(days) { return days < 0 ? "Expired" : days <= 60 ? "Due soon" : days <= 180 ? "Watch" : "OK"; }
  function span(days) {
    if (days === 0) return "today";
    var a = Math.abs(days);
    if (a < 60) return a + (a === 1 ? " day" : " days");
    if (a < 730) return Math.round(a / 30.4) + " months";
    return (a / 365.25).toFixed(1).replace(/\.0$/, "") + " years";
  }
  function docs() {
    if (!C.rows || !C.header) return null;
    var hd = C.header.map(function (x) { return String(x || "").trim().toLowerCase(); });
    function ix(n) { return hd.indexOf(n); }
    var today = dayStart(now()), out = [];
    C.rows.forEach(function (r) {
      var name = String(r[ix("document")] || "").trim(); if (!name) return;
      var exp = parseDay(r[ix("expires")]), iss = parseDay(r[ix("issued")]);
      var days = exp == null ? null : Math.round((exp - today) / DAY);
      out.push({name: name, type: String(r[ix("type")] || ""), issuer: String(r[ix("issuer")] || ""), iss: iss, exp: exp, days: days, last4: String(r[ix("id last 4")] || "").trim()});
    });
    return out.sort(function (a, b) { return (a.days == null ? 1e9 : a.days) - (b.days == null ? 1e9 : b.days); });
  }

  function meter(d) {
    /* Fill = share of the validity period still left. Expired shows an empty bar. */
    var total = d.iss != null && d.exp != null ? Math.max(1, (d.exp - d.iss) / DAY) : 365;
    var p = d.days == null ? 0 : Math.max(0, Math.min(1, d.days / total));
    return h("div", {class: "dc-meter " + kind(d.days), role: "img", "aria-label": word(d.days) + ", " + span(d.days)}, h("u", {style: "width:" + (p * 100).toFixed(1) + "%"}));
  }
  function tile(label, big, sub, cls) { return h("div", {class: "dc-tile " + (cls || "")}, h("div", {class: "dc-lab"}, label), h("div", {class: "dc-big"}, big), h("small", null, sub)); }
  function top(list) {
    var live = list.filter(function (d) { return d.days != null; });
    var exp = live.filter(function (d) { return d.days < 0; }), soon = live.filter(function (d) { return d.days >= 0 && d.days <= 60; });
    var next = live.filter(function (d) { return d.days >= 0; })[0];
    return h("div", {class: "dc-top"},
      tile("Next to expire", next ? span(next.days) : "-", next ? next.name + ", " + fmt(next.exp) : "Nothing upcoming", next ? kind(next.days) : ""),
      tile("Expired", String(exp.length), exp.length ? exp.map(function (d) { return d.name; }).join(", ") : "None", exp.length ? "bad" : "good"),
      tile("Due in 60 days", String(soon.length), soon.length ? soon.map(function (d) { return d.name; }).join(", ") : "None", soon.length ? "warn" : "good"),
      tile("Tracked", String(list.length), "documents"));
  }
  function row(d) {
    return h("div", {class: "dc-row"},
      h("span", {class: "dc-who"}, h("b", null, d.name), h("small", null, d.type + (d.issuer ? " · " + d.issuer : "") + (d.last4 ? " · ending " + d.last4 : ""))),
      meter(d),
      h("span", {class: "dc-when"}, h("b", null, d.exp ? fmt(d.exp) : "No date"), h("small", null, d.days == null ? "" : d.days < 0 ? "expired " + span(d.days) + " ago" : "in " + span(d.days))),
      h("span", {class: "dc-chip " + kind(d.days)}, word(d.days)));
  }

  function paint() {
    if (!root) return;
    var body = root.querySelector(".dc-body"); body.innerHTML = "";
    var list = docs();
    if (!list) { body.appendChild(h("div", {class: "dc-empty"}, C.err ? C.err : "Reading Personal Documents Data...")); return; }
    add(body, [top(list), h("div", {class: "dc-table"}, list.map(row))]);
    var st = root.querySelector(".dc-stamp"); if (st) st.textContent = C.ts ? "Read " + etTime(C.ts) + " ET" : "";
  }
  function load(force) {
    if (!API || !CC.fetchSheetPaginated) return;
    CC.fetchSheetPaginated({sheetId: SHEET, gid: GID, cap: 200, cache: C, force: force, quiet: !!force, sheetsUrl: sheetsUrl(API), errLabel: "Could not read Personal Documents Data",
      onDone: function () { if (root && root.isConnected) paint(); }});
  }

  CC.views.Documents = function (api) {
    API = api;
    root = h("div", {class: "dc"},
      h("div", {class: "hp-head"},
        h("div", {class: "dc-sub crumb-left"}, "Personal Documents Data sheet · expiry dates only, no document numbers"),
        h("span", {class: "dc-stamp"}),
        h("a", {class: "hp-next", href: "https://docs.google.com/spreadsheets/d/" + SHEET + "/edit", target: "_blank", rel: "noopener"}, "Open sheet ↗")),
      h("div", {class: "dc-body"}));
    paint(); load(false);
    clearInterval(timer);
    timer = setInterval(function () { if (!root || !root.isConnected) { clearInterval(timer); timer = null; return; } if (!document.hidden) load(true); }, 30 * 60 * 1000);
    return root;
  };
})();
