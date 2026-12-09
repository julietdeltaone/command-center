/* Command Center: Film Partners card (Business page). Owner: Atlas (claude). Dec 8 2026.

   JD (Dec 8): a light membership tracker for the Wedding Film Partnership: who the partners are and
   whether they are signed. No wedding, payment or revenue tracking.

   Sheet: Marketing (1IGZJ67j...), tab Film Partners (gid 3000061), one row per photographer, newest at top.
     Columns: Partner | Business | Contact | Phone | Status | Contacted | Agreement sent | Start | Ends (formula) | Days left (formula) | Notes
   Status dropdown: Contacted, Interested, Sent, Signed, Expiring, Expired, Declined, Ended.
   Expiring and Expired are automatic: a Signed (or Expiring) row turns Expiring at 30 days or less left and
   Expired once past its end date, so the sheet's dropdown value never has to be touched for those two.

   Card: counts for Signed, Waiting (Sent) and Expiring; list ordered Expiring, Sent, Signed, Interested,
   Contacted; Expired, Declined and Ended hidden until "Show closed" is pressed. Tap a partner for contact
   and dates. Editing goes through the CC Queue Writer (same Config rows as the Growth Queue), op
   partner_update / partner_add; without them the panel is view only and links to the row in the sheet.
   Dec 8 change (JD): the one-time sign-up is a simple ask to be on the books for JD's bookkeeping, not a terms
   agreement. Signed = said yes to being on the books. Detailed terms are set per booking, later. Statuses unchanged.
   Rules (JD): Luna may add a row as Contacted after JD approves and the message is sent; only JD marks a
   partner Signed, Declined or Ended. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  var SHEET = "1IGZJ67jDmd9nA3isiAdZwfWl1cD0X_D-LoO4nBPPWlw", GID = "3000061", CAP = 500, DAY = 86400000;
  var STATUSES = ["Contacted", "Interested", "Sent", "Signed", "Expiring", "Expired", "Declined", "Ended"];
  var ORDER = ["Expiring", "Sent", "Signed", "Interested", "Contacted"];
  var CLOSED = ["Expired", "Declined", "Ended"];
  var C = {rows: null, header: null, err: null}, API = null, repaintCb = null;
  var pageEl = null, FILTER = "open", SHOW_CLOSED = false, OPEN = null, BUSY = false, FLASH = null, LAYER = null, leaveT = null, cardEl = null;

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v; else el.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { add(el, x); }); else el.appendChild(typeof c === "object" ? c : document.createTextNode(String(c))); }
  function noEmoji(s) { return String(s == null ? "" : s).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ""); }
  function cfg(k) { try { return (API && API.cfgVal && API.cfgVal(k)) || ""; } catch (e) { return ""; } }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function writer() { var u = String(cfg("queue_write_url") || "").trim(), k = String(cfg("queue_write_key") || "").trim(); return u && k ? {url: u, key: k} : null; }
  function sheetLink(row) { return "https://docs.google.com/spreadsheets/d/" + SHEET + "/edit#gid=" + GID + (row ? "&range=A" + row : ""); }
  function now() { return API && API.nowMs ? API.nowMs() : Date.now(); }
  function sod(t) { var d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function noon(y, m, d) { return new Date(y, m, d, 12).getTime(); }
  function parseDate(v) {
    if (v == null || v === "") return null;
    var s = String(v).trim(), m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return noon(+m[1], +m[2] - 1, +m[3]);
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s))) return noon(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2]);
    if (/^\d{5}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + (+s) * DAY + 12 * 3600000).getTime();
    var t = Date.parse(s); return isNaN(t) ? null : sod(t) + 12 * 3600000;
  }
  function iso(t) { if (t == null) return ""; var d = new Date(t); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function fmt(t) { return t == null ? "Not set" : new Date(t).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}); }
  function short(t) { return t == null ? "" : new Date(t).toLocaleDateString("en-US", {month: "short", day: "numeric"}); }
  function plusYear(t) { var d = new Date(t); return noon(d.getFullYear() + 1, d.getMonth(), d.getDate()); }
  function dLeft(t) { return t == null ? null : Math.round((sod(t) - sod(now())) / DAY); }

  /* ---------- model ---------- */
  function partners() {
    if (!C.rows || !C.header) return null;
    var hd = C.header.map(function (x) { return String(x || "").trim().toLowerCase(); });
    function col(n) { return hd.indexOf(n); }
    var ix = {name: col("partner"), biz: col("business"), contact: col("contact"), phone: col("phone"), status: col("status"), contacted: col("contacted"),
      sent: col("agreement sent") >= 0 ? col("agreement sent") : col("ask sent, no reply yet"), start: col("start"), ends: col("ends"), notes: col("notes")};
    function g(r, k) { return ix[k] >= 0 && r[ix[k]] != null ? String(r[ix[k]]).trim() : ""; }
    var out = [];
    C.rows.forEach(function (r, i) {
      var name = noEmoji(g(r, "name")), biz = noEmoji(g(r, "biz"));
      if (!name && !biz) return;
      var st = g(r, "status"); if (STATUSES.indexOf(st) < 0) st = "Contacted";
      var start = parseDate(g(r, "start")), ends = parseDate(g(r, "ends")); if (ends == null && start != null) ends = plusYear(start);
      var d = dLeft(ends), eff = st;
      if ((st === "Signed" || st === "Expiring" || st === "Expired") && d != null) eff = d < 0 ? "Expired" : d <= 30 ? "Expiring" : "Signed";
      out.push({row: i + 2, order: i, name: name || biz, rawName: g(r, "name"), biz: biz, contact: noEmoji(g(r, "contact")), phone: g(r, "phone"), st: st, eff: eff,
        contacted: parseDate(g(r, "contacted")), sent: parseDate(g(r, "sent")), start: start, ends: ends, d: d, notes: noEmoji(g(r, "notes"))});
    });
    return out;
  }
  function counts(list) {
    var c = {Signed: 0, Sent: 0, Expiring: 0};
    list.forEach(function (p) { if (c[p.eff] != null) c[p.eff]++; });
    return c;
  }
  function visible(list) {
    var shown = list.filter(function (p) { return SHOW_CLOSED || CLOSED.indexOf(p.eff) < 0; });
    shown.sort(function (a, b) {
      var oa = ORDER.indexOf(a.eff), ob = ORDER.indexOf(b.eff);
      if (oa < 0) oa = 99; if (ob < 0) ob = 99;
      if (oa !== ob) return oa - ob;
      if (a.ends != null && b.ends != null && a.ends !== b.ends) return a.ends - b.ends;
      return a.order - b.order;
    });
    return shown;
  }

  /* ---------- load and save ---------- */
  function load(force) {
    if (!API || !CC.fetchSheetPaginated || !sheetsUrl(API)) { C.err = "Sheet reader not configured"; return; }
    CC.fetchSheetPaginated({sheetId: SHEET, gid: GID, cap: CAP, cache: C, force: force, quiet: !!force, sheetsUrl: sheetsUrl(API), errLabel: "Could not read Film Partners",
      onDone: function () { repaintCb && repaintCb(); }});
  }
  function dropCache() { try { localStorage.removeItem("cc_sheetcache_v1_" + SHEET + "_" + GID + "_" + CAP); } catch (e) {} }
  function post(body) {
    var w = writer(); if (!w) return Promise.reject(new Error("Editing is not switched on yet"));
    body.key = w.key; body.tab = "Film Partners";
    return fetch(w.url, {method: "POST", body: JSON.stringify(body), redirect: "follow"})
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j || !j.ok) throw new Error((j && j.error) || "The sheet did not accept the change"); return j; });
  }
  function save(p, set) {
    BUSY = true; paintPanel();
    post(p ? {op: "partner_update", row: p.row, partner: p.rawName, set: set} : {op: "partner_add", set: set}).then(function () {
      BUSY = false; OPEN = null; dropCache(); FLASH = {k: "good", t: p ? "Saved to the sheet" : "Added to the sheet"};
      paintPanel(); load(true);
    }).catch(function (e) {
      BUSY = false; FLASH = {k: "bad", t: "Not saved: " + e.message + ". Nothing changed in the sheet."}; paintPanel();
    });
  }

  /* ---------- visuals ---------- */
  function chip(st) { return h("span", {class: "fp-st fp-" + st.toLowerCase()}, h("i"), st); }
  function endTxt(p) {
    if (p.eff === "Expired") return p.ends != null ? "Ended " + short(p.ends) : "Expired";
    if (p.ends == null) return p.eff === "Signed" || p.eff === "Expiring" ? "No start date" : "";
    return "Ends " + short(p.ends) + (p.d != null && p.d >= 0 && p.eff === "Expiring" ? " · " + p.d + "d" : "");
  }
  function meter(p) {
    /* year bar: how much of the signed year is left */
    if (p.ends == null || p.d == null || (p.eff !== "Signed" && p.eff !== "Expiring")) return h("span");
    var pct = Math.max(0, Math.min(100, p.d / 365 * 100));
    return h("span", {class: "fp-meter", title: p.d + " days left"}, h("u", {style: "width:" + pct + "%"}));
  }
  function stat(label, n, cls, sub) {
    return h("div", {class: "fp-stat " + cls + (n ? " on" : "")}, h("span", null, label), h("b", null, String(n)), h("small", null, sub));
  }
  function row(p) {
    return h("button", {type: "button", class: "fp-row fp-" + p.eff.toLowerCase(), onclick: function () { OPEN = {row: p.row}; paintPanel(); }},
      h("span", {class: "fp-n"}, h("b", null, p.name), p.biz && p.biz !== p.name ? h("small", null, p.biz) : null),
      meter(p), h("span", {class: "fp-e"}, endTxt(p)), chip(p.eff));
  }

  /* ---------- card ---------- */
  function paint() {
    if (!cardEl) return;
    var body = cardEl.querySelector(".fp-body"), list = partners();
    body.innerHTML = "";
    if (!list) { body.appendChild(h("div", {class: "fp-empty"}, C.err ? "Could not read Film Partners. " + C.err : "Reading Film Partners")); return; }
    var c = counts(list), shown = visible(list), closed = list.filter(function (p) { return CLOSED.indexOf(p.eff) > -1; }).length;
    add(body, [
      h("div", {class: "fp-stats"}, stat("Signed", c.Signed, "good", "on the books"), stat("Waiting", c.Sent, "warn", "ask sent, no reply yet"), stat("Expiring", c.Expiring, "bad", "30 days or less")),
      h("div", {class: "fp-list"}, shown.length ? shown.map(row) : h("div", {class: "fp-empty"}, list.length ? "Nothing open. Closed partners are hidden." : "No partners yet. Add the first one in the sheet.")),
      h("div", {class: "fp-foot"}, "Signed means a partner said yes to being on the books. Terms are set per booking."),
      closed ? h("button", {type: "button", class: "fp-toggle", onclick: function () { SHOW_CLOSED = !SHOW_CLOSED; paint(); }}, SHOW_CLOSED ? "Hide closed (" + closed + ")" : "Show closed (" + closed + ")") : null
    ]);
  }

  /* ---------- detail / edit panel ---------- */
  function layer() { if (!LAYER || !LAYER.isConnected) { LAYER = h("div", {class: "fp-layer"}); document.body.appendChild(LAYER); } return LAYER; }
  function watchLeave() {
    clearInterval(leaveT);
    if (!OPEN && !FLASH) return;
    leaveT = setInterval(function () { if ((!cardEl || !cardEl.isConnected) && (!pageEl || !pageEl.isConnected)) { OPEN = null; FLASH = null; if (LAYER) LAYER.innerHTML = ""; clearInterval(leaveT); } }, 400);
  }
  function contactLink(v) {
    if (!v) return h("span", {class: "fp-mut"}, "Not set");
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return h("a", {href: "mailto:" + v}, v);
    var m = /^@?([A-Za-z0-9._]+)$/.exec(v);
    if (m) return h("a", {href: "https://instagram.com/" + m[1], target: "_blank", rel: "noopener"}, "@" + m[1]);
    if (/^https?:\/\//.test(v)) return h("a", {href: v, target: "_blank", rel: "noopener"}, v);
    return h("span", null, v);
  }
  function fld(label, node) { return h("label", {class: "fp-fl"}, h("span", null, label), node); }
  function panel(list) {
    if (!OPEN) return null;
    var p = OPEN.row === "new" ? null : list.filter(function (x) { return x.row === OPEN.row; })[0];
    if (OPEN.row !== "new" && !p) { OPEN = null; return null; }
    var w = writer(), ro = !w, isNew = !p;
    function inp(type, val, extra) { var e = h("input", {class: "fp-in", type: type, disabled: ro, value: val || ""}); if (extra) Object.keys(extra).forEach(function (k) { e.setAttribute(k, extra[k]); }); return e; }
    var fName = inp("text", p ? p.rawName : "", {maxlength: "80"}), fBiz = inp("text", p ? p.biz : "", {maxlength: "80"});
    var fContact = inp("text", p ? p.contact : "", {maxlength: "120"}), fPhone = inp("tel", p ? p.phone : "", {maxlength: "40"});
    var fCon = inp("date", p ? iso(p.contacted) : (isNew ? iso(now()) : "")), fSent = inp("date", p ? iso(p.sent) : ""), fStart = inp("date", p ? iso(p.start) : "");
    var fNotes = h("textarea", {class: "fp-in", rows: "3", maxlength: "300", disabled: ro}); fNotes.value = p ? p.notes : "";
    var fSt = h("select", {class: "fp-in", disabled: ro}, STATUSES.map(function (s) { return h("option", {value: s}, s); }));
    fSt.value = p ? p.st : "Contacted";
    var err = h("div", {class: "fp-err", role: "alert"});
    function submit() {
      var set = {}, nm = fName.value.trim();
      if (!nm) { err.textContent = "Add the partner's name."; fName.focus(); return; }
      function chg(k, v, old) { if (isNew || v !== old) set[k] = v; }
      chg("partner", nm, p ? p.rawName : ""); chg("business", fBiz.value.trim(), p ? p.biz : ""); chg("contact", fContact.value.trim(), p ? p.contact : "");
      chg("phone", fPhone.value.trim(), p ? p.phone : ""); chg("status", fSt.value, p ? p.st : "");
      chg("contacted", fCon.value, p ? iso(p.contacted) : ""); chg("sent", fSent.value, p ? iso(p.sent) : ""); chg("start", fStart.value, p ? iso(p.start) : "");
      chg("notes", fNotes.value.trim(), p ? p.notes : "");
      if (!Object.keys(set).length) { OPEN = null; paintPanel(); return; }
      save(p, set);
    }
    function close() { OPEN = null; paintPanel(); }
    return h("div", {class: "fp-scrim", onclick: function (e) { if (e.target === e.currentTarget) close(); }, onkeydown: function (e) { if (e.key === "Escape") close(); }},
      h("aside", {class: "fp-panel", role: "dialog", "aria-modal": "true", "aria-label": isNew ? "Add a partner" : p.name},
        h("div", {class: "fp-ph"}, h("h3", null, isNew ? "Add a partner" : p.name), p ? chip(p.eff) : null,
          h("button", {type: "button", class: "fp-x", "aria-label": "Close", onclick: close}, "×")),
        p ? h("div", {class: "fp-det"},
          p.biz ? h("div", null, h("span", null, "Business"), h("b", null, p.biz)) : null,
          h("div", null, h("span", null, "Contact"), contactLink(p.contact)),
          p.phone ? h("div", null, h("span", null, "Phone"), h("a", {href: "tel:" + p.phone.replace(/[^\d+]/g, "")}, p.phone)) : null,
          h("div", null, h("span", null, "Contacted"), h("b", null, fmt(p.contacted))),
          h("div", null, h("span", null, "Agreement sent"), h("b", null, fmt(p.sent))),
          h("div", null, h("span", null, "Start"), h("b", null, fmt(p.start))),
          h("div", null, h("span", null, "Ends"), h("b", null, fmt(p.ends) + (p.d != null ? (p.d >= 0 ? " · " + p.d + " days left" : " · " + Math.abs(p.d) + " days ago") : ""))),
          p.notes ? h("div", {class: "fp-notes"}, h("span", null, "Notes"), h("em", null, p.notes)) : null) : null,
        ro ? h("div", {class: "fp-note"}, "View only. Editing here turns on once the writer is updated. Until then, change this partner in the sheet.") : h("div", {class: "fp-ed"},
          h("div", {class: "fp-eb"}, p ? "Edit" : "Details"),
          fld("Partner", fName), fld("Business", fBiz), h("div", {class: "fp-r2"}, fld("Contact", fContact), fld("Phone", fPhone)),
          fld("Status", fSt),
          h("div", {class: "fp-r3"}, fld("Contacted", fCon), fld("Agreement sent", fSent), fld("Start", fStart)),
          fld("Notes (replaces the old note)", fNotes)),
        err,
        h("div", {class: "fp-pf"},
          p ? h("a", {class: "fp-lnk", href: sheetLink(p.row), target: "_blank", rel: "noopener"}, "Open row in sheet ↗") : h("span"),
          h("button", {type: "button", class: "fp-btn ghost", onclick: close}, ro ? "Close" : "Cancel"),
          ro ? null : h("button", {type: "button", class: "fp-btn", disabled: BUSY, onclick: submit}, BUSY ? "Saving" : isNew ? "Add partner" : "Save changes"))));
  }
  function paintPanel() {
    var L = layer(); L.innerHTML = "";
    if (FLASH) {
      var fl = h("div", {class: "fp-flash " + FLASH.k, role: "status"}, FLASH.t); L.appendChild(fl);
      var t = FLASH; setTimeout(function () { if (FLASH === t) { FLASH = null; if (fl.parentNode) fl.parentNode.removeChild(fl); } }, t.k === "bad" ? 9000 : 3500);
    }
    var list = partners() || [], pn = panel(list); if (pn) L.appendChild(pn);
    watchLeave();
  }

  /* api: the view api; repaint: called when data lands. Returns the card element. */
  function card(api, repaint) {
    API = api; repaintCb = function () { paint(); pagePaint(); if (OPEN) paintPanel(); repaint && repaint(); };
    var w = writer();
    cardEl = h("section", {class: "hc fp-card", "aria-label": "Film Partners"},
      h("div", {class: "hc-h"}, h("h3", null, "Film Partners"),
        h("div", {class: "hc-r fp-hr"},
          h("button", {type: "button", class: "fp-add", onclick: function () { if (writer()) { OPEN = {row: "new"}; paintPanel(); } else window.open(sheetLink(null), "_blank", "noopener"); }}, w ? "Add" : "Add in sheet ↗"),
          h("a", {href: sheetLink(null), target: "_blank", rel: "noopener", class: "bz3-link"}, "Open sheet ↗"))),
      h("div", {class: "hc-b fp-body"}));
    paint();
    ensureLoad();
    return cardEl;
  }
  function ensureLoad() {
    var t = Date.now(), stale = !!(C.rows && C.ts && t - C.ts > 600000);
    if (C.err && C._try && t - C._try > 300000) C.err = null;
    if (!C.rows ? !C.err : stale) { C._try = t; load(stale); }
  }

  /* ---------- Partners page (Business > Partners) ----------
     Dec 9 (JD): a table of partners, enriched with stats. Same data and same detail panel as the card.
     Joining is a verbal yes in chat: Signed means "said yes to being listed", nothing is signed.
     Expiring and Expired only appear when a row has a Start date; with no contract term most rows never will. */
  var NUDGE_DAYS = 7;
  function ago(t) { var d = t == null ? null : Math.round((sod(now()) - sod(t)) / DAY); return d; }
  function agoTxt(d) { return d == null ? "" : d <= 0 ? "Today" : d === 1 ? "Yesterday" : d + " days ago"; }
  function nudgeDue(p) { var d = ago(p.contacted); return p.eff === "Contacted" && d != null && d >= NUDGE_DAYS; }
  function tally(list) {
    var c = {total: list.length, books: 0, interested: 0, waiting: 0, closed: 0, nudge: 0, Contacted: 0, Interested: 0, Sent: 0, Signed: 0};
    list.forEach(function (p) {
      if (p.eff === "Contacted" || p.eff === "Interested" || p.eff === "Sent") c[p.eff]++;
      if (p.eff === "Signed" || p.eff === "Expiring") { c.books++; c.Signed++; }
      else if (p.eff === "Interested") c.interested++;
      else if (p.eff === "Contacted" || p.eff === "Sent") c.waiting++;
      else c.closed++;
      if (nudgeDue(p)) c.nudge++;
    });
    var asked = list.filter(function (p) { return p.eff !== "Contacted" || p.contacted != null; }).length;
    var replied = list.filter(function (p) { return p.eff !== "Contacted"; }).length;
    c.reply = asked ? Math.round(replied / asked * 100) : null;
    return c;
  }
  function ring(pct) {
    var R = 26, L = 2 * Math.PI * R, on = pct == null ? 0 : L * pct / 100;
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "0 0 64 64"); svg.setAttribute("class", "fpp-ring"); svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = '<circle cx="32" cy="32" r="' + R + '" fill="none" stroke="var(--line)" stroke-width="7"/><circle cx="32" cy="32" r="' + R + '" fill="none" stroke="var(--accent)" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + on.toFixed(1) + " " + L.toFixed(1) + '" transform="rotate(-90 32 32)"/>';
    return svg;
  }
  function tile(label, n, sub, cls, share) {
    return h("div", {class: "fpp-tile " + cls + (n ? " on" : "")}, h("span", null, label), h("b", null, String(n)), h("small", null, sub),
      h("span", {class: "fpp-bar", "aria-hidden": "true"}, h("u", {style: "width:" + Math.round((share || 0) * 100) + "%"})));
  }
  var FILTERS = [["open", "Open"], ["Signed", "On the books"], ["Interested", "Interested"], ["waiting", "Waiting"], ["closed", "Closed"], ["all", "All"]];
  function inFilter(p, f) {
    if (f === "all") return true;
    if (f === "open") return CLOSED.indexOf(p.eff) < 0;
    if (f === "Signed") return p.eff === "Signed" || p.eff === "Expiring";
    if (f === "Interested") return p.eff === "Interested";
    if (f === "waiting") return p.eff === "Contacted" || p.eff === "Sent";
    return CLOSED.indexOf(p.eff) > -1;
  }
  function trow(p) {
    var d = ago(p.contacted), due = nudgeDue(p), wait = (p.eff === "Contacted" || p.eff === "Sent") && d != null;
    var tr = h("tr", {class: "fpp-r fp-" + p.eff.toLowerCase(), tabindex: "0", onclick: function () { OPEN = {row: p.row}; paintPanel(); },
      onkeydown: function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); OPEN = {row: p.row}; paintPanel(); } }},
      h("td", {class: "fpp-c-n"}, h("b", null, p.name), p.biz && p.biz !== p.name ? h("small", null, p.biz) : null),
      h("td", null, chip(p.eff), due ? h("span", {class: "fpp-due"}, "Nudge due") : null),
      h("td", {class: "fpp-c-d"}, p.contacted != null ? h("b", null, short(p.contacted)) : h("span", {class: "fp-mut"}, "Not set"), p.contacted != null ? h("small", null, agoTxt(d)) : null),
      h("td", {class: "fpp-c-w"}, wait ? h("span", {class: "fp-meter" + (due ? " due" : ""), title: d + " days since the message"}, h("u", {style: "width:" + Math.min(100, d / NUDGE_DAYS * 100) + "%"})) : h("span", {class: "fp-mut"}, "")),
      h("td", {class: "fpp-c-c"}, contactLink(p.contact)),
      h("td", {class: "fpp-c-p"}, p.phone ? p.phone : h("span", {class: "fp-mut"}, "")),
      h("td", {class: "fpp-c-t"}, p.notes || ""));
    return tr;
  }
  function pagePaint() {
    if (!pageEl) return;
    var body = pageEl.querySelector(".fpp-body"), list = partners();
    body.innerHTML = "";
    if (!list) { body.appendChild(h("div", {class: "fp-empty"}, C.err ? "Could not read Film Partners. " + C.err : "Reading Film Partners")); return; }
    var c = tally(list), tot = Math.max(1, c.total);
    var funnel = [["Contacted", c.Contacted, "var(--muted)"], ["Interested", c.Interested, "var(--accent)"], ["Sent", c.Sent, "var(--amber)"], ["Signed", c.Signed, "var(--green)"]];
    var fsum = funnel.reduce(function (a, f) { return a + f[1]; }, 0);
    var shown = list.filter(function (p) { return inFilter(p, FILTER); });
    shown.sort(function (a, b) {
      var oa = ORDER.indexOf(a.eff), ob = ORDER.indexOf(b.eff); if (oa < 0) oa = 99; if (ob < 0) ob = 99;
      if (oa !== ob) return oa - ob;
      return a.order - b.order;
    });
    add(body, [
      h("div", {class: "fpp-tiles"},
        tile("On the books", c.books, "said yes to being listed", "good", c.books / tot),
        tile("Interested", c.interested, "replied with interest", "acc", c.interested / tot),
        tile("Waiting", c.waiting, c.nudge ? c.nudge + " due a nudge after " + NUDGE_DAYS + " days" : "no reply yet", "warn", c.waiting / tot),
        tile("Closed", c.closed, "declined or ended", "mut", c.closed / tot),
        h("div", {class: "fpp-tile fpp-rate" + (c.reply != null ? " on" : "")}, h("div", null, h("span", null, "Reply rate"), h("b", null, c.reply == null ? "None yet" : c.reply + "%"), h("small", null, "of partners messaged")), ring(c.reply))),
      h("div", {class: "fpp-funnel"},
        h("div", {class: "fpp-fh"}, h("span", null, "Where open partners stand")),
        h("div", {class: "fpp-fbar", role: "img", "aria-label": funnel.map(function (f) { return f[0] + " " + f[1]; }).join(", ")},
          fsum ? funnel.filter(function (f) { return f[1]; }).map(function (f) { return h("i", {style: "flex:" + f[1] + ";background:" + f[2]}); }) : h("i", {style: "flex:1;background:var(--line)"})),
        h("div", {class: "fpp-fleg"}, funnel.map(function (f) { return h("span", null, h("i", {style: "background:" + f[2]}), f[0] === "Sent" ? "Sent (ask out)" : f[0] === "Signed" ? "On the books" : f[0], " ", h("b", null, String(f[1]))); }))),
      h("div", {class: "fpp-filters", role: "tablist"}, FILTERS.map(function (f) {
        var n = list.filter(function (p) { return inFilter(p, f[0]); }).length;
        return h("button", {type: "button", class: "fpp-chip" + (FILTER === f[0] ? " on" : ""), "aria-pressed": String(FILTER === f[0]), onclick: function () { FILTER = f[0]; pagePaint(); }}, f[1] + " ", h("b", null, String(n)));
      })),
      shown.length ? h("div", {class: "fpp-tw"}, h("table", {class: "fpp-t"},
        h("thead", null, h("tr", null, ["Partner", "Status", "Contacted", "Reply wait", "Contact", "Phone", "Notes"].map(function (x, i) { return h("th", {class: ["fpp-c-n", "", "fpp-c-d", "fpp-c-w", "fpp-c-c", "fpp-c-p", "fpp-c-t"][i]}, x); }))),
        h("tbody", null, shown.map(trow))))
        : h("div", {class: "fpp-empty"}, h("b", null, list.length ? "Nothing in this view" : "No partners yet"),
            h("span", null, list.length ? "Pick another filter above." : "A photographer goes on this list when they say yes to JD's message. Luna adds the first row after JD approves a message and it is sent.")),
      h("div", {class: "fp-foot"}, "On the books means a partner said yes to being listed. Nothing is signed to join. A short contract is made per wedding, when one books.")
    ]);
  }
  CC.views.Partners = function (api) {
    API = api; repaintCb = function () { paint(); pagePaint(); if (OPEN) paintPanel(); };
    var w = writer();
    pageEl = h("div", {class: "hp-wrap hp-canvas fpp"},
      h("div", {class: "hp-head"},
        h("div", {class: "crumb-left"}, "Business · Film Partners"),
        h("button", {type: "button", class: "hp-next", onclick: function () { if (writer()) { OPEN = {row: "new"}; paintPanel(); } else window.open(sheetLink(null), "_blank", "noopener"); }}, w ? "Add partner" : "Add in sheet ↗"),
        h("a", {href: sheetLink(null), target: "_blank", rel: "noopener", class: "hp-next"}, "Open sheet ↗"),
        api.go ? h("button", {type: "button", class: "hp-next", onclick: function () { api.go("business"); }}, "Back to Business") : null),
      h("div", {class: "fpp-body"}));
    pagePaint(); ensureLoad();
    return pageEl;
  };
  CC.catLabel = CC.catLabel || {}; CC.catLabel["Partners"] = "Partners";
  CC.subPages = CC.subPages || {}; CC.subPages.partners = {view: "Partners", cat: "Partners", back: "business", label: ""};
  CC.partners = {card: card, list: function () { return partners(); }, counts: function () { var l = partners(); return l ? counts(l) : null; }, _parse: parseDate};
})();
