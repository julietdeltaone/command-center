/* Command Center: Growth Queue (rail button). Owner: Atlas (claude). Dec 4 2026.

   JD (Dec 4): the December initiative tracker gets its own queue, hooked to a sheet, with a page
   where he can view it, edit it and clearly see the status of every item. It is separate from the
   Task Queue on the Command Center Data sheet.

   Sheet: Marketing (1IGZJ67j...), tab Action Tracker (gid 3000001).
     Columns: # | Action | Area | Due | Status | Done on | Notes | Days left (formula) [| Owner, optional]
   Reading: the hub's sheets reader (sheets_url), like every other page. Same cache key as the
   Business page's "Growth action plan" card, so both stay in step.
   Editing: the reader is read-only, so changes go to the CC Queue Writer, a small Apps Script bound
   to the Marketing sheet (tools/queue-writer/Code.gs). Its URL and key come from Config rows
   queue_write_url and queue_write_key. Without them the page is view only and every item links to
   its row in the sheet.

   Layout: a status board (Not started, In progress, Blocked, Done; Ongoing and Dropped share a
   narrow lane). Click a card to edit it in a side panel, or drag it to another lane to change its
   status. The visible name is CC.queueName, so a rename is one line. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}};
  CC.queueName = "Growth Queue";
  CC.catLabel = CC.catLabel || {};
  CC.catLabel["GrowthQueue"] = CC.queueName;
  CC.subPages = CC.subPages || {};
  CC.subPages.queue = {view: "GrowthQueue", cat: "GrowthQueue", back: "business", label: ""};

  var SHEET = "1IGZJ67jDmd9nA3isiAdZwfWl1cD0X_D-LoO4nBPPWlw", GID = "3000001", CAP = 1000;
  var STATUSES = ["Not started", "In progress", "Blocked", "Done", "Ongoing", "Dropped"];
  var LANES = [
    {k: "todo", title: "Not started", sts: ["Not started"]},
    {k: "doing", title: "In progress", sts: ["In progress"]},
    {k: "blocked", title: "Blocked", sts: ["Blocked"]},
    {k: "done", title: "Done", sts: ["Done"]},
    {k: "side", title: "Ongoing and dropped", sts: ["Ongoing", "Dropped"]}
  ];
  var ST_CLS = {"Not started": "todo", "In progress": "doing", "Blocked": "blocked", "Done": "done", "Ongoing": "ongoing", "Dropped": "dropped"};
  var DAY = 86400000, TZ = "America/New_York";
  var C = {rows: null, header: null, err: null}, root = null, timer = null, API = null;
  var F = {area: "", q: ""}, OPEN = null, BUSY = {}, FLASH = null;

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
  var NS = "http://www.w3.org/2000/svg";
  function sv(tag, attrs, kids) { var e = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); (kids || []).forEach(function (c) { if (c) e.appendChild(c); }); return e; }

  function cfg(k) { try { return (API && API.cfgVal && API.cfgVal(k)) || ""; } catch (e) { return ""; } }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function writer() { var u = String(cfg("queue_write_url") || "").trim(), k = String(cfg("queue_write_key") || "").trim(); return u && k ? {url: u, key: k} : null; }
  function sheetLink(row) { return "https://docs.google.com/spreadsheets/d/" + SHEET + "/edit#gid=" + GID + (row ? "&range=A" + row : ""); }
  function now() { return API && API.nowMs ? API.nowMs() : Date.now(); }
  function sod(t) { var d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function parseDue(v) {
    if (v == null || v === "") return null;
    var s = String(v).trim(), m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12).getTime();
    if (/^\d{5}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + (+s) * DAY + 12 * 3600000).getTime();
    var t = Date.parse(s); return isNaN(t) ? null : sod(t) + 12 * 3600000;
  }
  function iso(t) { if (t == null) return ""; var d = new Date(t); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function dLeft(t) { return t == null ? null : Math.round((sod(t) - sod(now())) / DAY); }
  function dueTxt(d) { return d == null ? "No date" : d < 0 ? Math.abs(d) + "d late" : d === 0 ? "Due today" : d === 1 ? "Tomorrow" : "In " + d + "d"; }
  function mon(t) { return new Date(t).toLocaleDateString("en-US", {month: "short"}).toUpperCase(); }
  function etTime(t) { try { return new Intl.DateTimeFormat("en-US", {timeZone: TZ, hour: "numeric", minute: "2-digit"}).format(new Date(t)); } catch (e) { return ""; } }
  function noEmoji(s) { return String(s == null ? "" : s).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ""); }

  /* ───────── model ───────── */
  function items() {
    if (!C.rows || !C.header) return null;
    var hd = C.header.map(function (x) { return String(x || "").trim().toLowerCase(); });
    function col(n) { return hd.indexOf(n); }
    var ix = {n: col("#"), action: col("action"), area: col("area"), due: col("due"), status: col("status"), doneOn: col("done on"), notes: col("notes"), owner: col("owner")};
    var out = [];
    C.rows.forEach(function (r, i) {
      var action = ix.action >= 0 ? String(r[ix.action] || "").trim() : "";
      if (!action) return;
      var st = ix.status >= 0 ? String(r[ix.status] || "").trim() : "";
      if (STATUSES.indexOf(st) < 0) st = "Not started";
      var due = ix.due >= 0 ? parseDue(r[ix.due]) : null;
      out.push({n: ix.n >= 0 ? String(r[ix.n]) : String(i + 1), row: i + 2, action: noEmoji(action), area: ix.area >= 0 ? String(r[ix.area] || "").trim() : "",
        due: due, d: dLeft(due), st: st, doneOn: ix.doneOn >= 0 ? String(r[ix.doneOn] || "") : "", notes: ix.notes >= 0 ? noEmoji(r[ix.notes] || "") : "",
        owner: ix.owner >= 0 ? String(r[ix.owner] || "").trim() : "", hasOwner: ix.owner >= 0});
    });
    return out;
  }
  function stats(list) {
    var scored = list.filter(function (x) { return x.st !== "Ongoing" && x.st !== "Dropped"; });
    var open = scored.filter(function (x) { return x.st !== "Done"; });
    var by = {}; STATUSES.forEach(function (s) { by[s] = 0; }); list.forEach(function (x) { by[x.st]++; });
    var late = open.filter(function (x) { return x.d != null && x.d < 0; });
    var week = open.filter(function (x) { return x.d != null && x.d >= 0 && x.d <= 7; });
    var next = open.filter(function (x) { return x.d != null && x.d >= 0; }).sort(function (a, b) { return a.due - b.due; })[0] || null;
    return {total: scored.length, done: by["Done"], by: by, late: late, week: week, next: next};
  }

  /* ───────── load and save ───────── */
  function load(force) {
    if (!API || !CC.fetchSheetPaginated) return;
    CC.fetchSheetPaginated({sheetId: SHEET, gid: GID, cap: CAP, cache: C, force: force, quiet: !!force, sheetsUrl: sheetsUrl(API), errLabel: "Could not read the Action Tracker",
      onDone: function () { if (root && root.isConnected) paint(); }});
  }
  function dropCache() { try { localStorage.removeItem("cc_sheetcache_v1_" + SHEET + "_" + GID + "_" + CAP); } catch (e) {} }
  function applyRow(res) {
    if (!res || !res.values || !C.header) return;
    var vals = res.values, idx = res.row - 2;
    var row = C.header.map(function (name) { var v = vals[String(name).trim()]; return v == null ? "" : v; });
    if (idx >= 0 && idx < C.rows.length) C.rows[idx] = row; else { while (C.rows.length < idx) C.rows.push([]); C.rows.push(row); }
    C.ts = Date.now(); dropCache();
  }
  function post(body) {
    var w = writer(); if (!w) return Promise.reject(new Error("Editing is not switched on yet"));
    body.key = w.key;
    return fetch(w.url, {method: "POST", body: JSON.stringify(body), redirect: "follow"})
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j || !j.ok) throw new Error((j && j.error) || "The sheet did not accept the change"); return j; });
  }
  function save(it, set, done) {
    var key = it ? it.n : "new";
    BUSY[key] = true; paint();
    var body = it ? {op: "update", n: it.n, action: it.action, set: set} : {op: "add", set: set};
    post(body).then(function (res) {
      applyRow(res); delete BUSY[key];
      FLASH = {k: "good", t: it ? "Saved to the sheet" : "Added to the sheet"};
      if (done) done(true, res); paint();
    }).catch(function (e) {
      delete BUSY[key];
      FLASH = {k: "bad", t: "Not saved: " + e.message + ". Nothing changed in the sheet."};
      if (done) done(false); paint();
    });
  }

  /* ───────── visuals ───────── */
  function ring(pct, cls) {
    var r = 26, c = 2 * Math.PI * r;
    return sv("svg", {viewBox: "0 0 64 64", width: "64", height: "64", class: "gq-ring " + cls}, [
      sv("circle", {cx: 32, cy: 32, r: r, class: "gq-rt"}),
      sv("circle", {cx: 32, cy: 32, r: r, class: "gq-rv", "stroke-dasharray": (c * pct / 100) + " " + c, transform: "rotate(-90 32 32)"})]);
  }
  function calPage(t) { return h("div", {class: "gq-cal"}, h("i", null, mon(t)), h("b", null, new Date(t).getDate())); }
  function stChip(st) { return h("span", {class: "gq-st " + ST_CLS[st]}, h("i"), st); }
  function dueChip(x) {
    var cls = x.st === "Done" || x.st === "Dropped" ? "off" : x.d == null ? "off" : x.d < 0 ? "bad" : x.d <= 3 ? "warn" : "n";
    var txt = x.st === "Done" ? (x.doneOn ? "Done " + x.doneOn.replace(/, \d{4}$/, "") : "Done") : x.st === "Ongoing" ? "Standing" : dueTxt(x.d);
    return h("span", {class: "gq-due " + cls}, svgCal(), txt);
  }
  function svgCal() { return sv("svg", {viewBox: "0 0 16 16", width: "11", height: "11", "aria-hidden": "true"}, [sv("rect", {x: 2, y: 3, width: 12, height: 11, rx: 2, fill: "none", stroke: "currentColor", "stroke-width": "1.5"}), sv("path", {d: "M2 7h12M5 1.5v3M11 1.5v3", stroke: "currentColor", "stroke-width": "1.5"})]); }

  function top(list, S) {
    var pct = S.total ? Math.round(S.done / S.total * 100) : 0;
    var seg = ["Done", "In progress", "Blocked", "Not started"].map(function (s) { return {s: s, v: S.by[s]}; });
    var sum = seg.reduce(function (a, b) { return a + b.v; }, 0) || 1;
    var w = writer();
    return h("div", {class: "gq-top"},
      h("div", {class: "gq-tile gq-hero"}, ring(pct, S.late.length ? "bad" : pct >= 50 ? "good" : "n"),
        h("div", null, h("b", null, S.done + " of " + S.total), h("span", null, "items done"))),
      h("div", {class: "gq-tile gq-mix"},
        h("span", {class: "gq-lab"}, "Where everything stands"),
        h("div", {class: "gq-bar"}, seg.map(function (x) { return x.v ? h("u", {class: ST_CLS[x.s], style: "width:" + (x.v / sum * 100) + "%", title: x.s + ": " + x.v}) : null; })),
        h("div", {class: "gq-legend"}, seg.map(function (x) { return h("span", {class: ST_CLS[x.s]}, h("i"), x.s + " " + x.v); }))),
      h("div", {class: "gq-tile gq-kpi" + (S.late.length ? " bad" : "")},
        h("span", {class: "gq-lab"}, "Overdue"),
        h("div", {class: "gq-pips"}, S.late.length ? S.late.slice(0, 12).map(function () { return h("i", {class: "bad"}); }) : h("em", null, "Nothing late")),
        S.late.length ? h("small", null, S.late.length + (S.late.length === 1 ? " item past due" : " items past due")) : null),
      h("div", {class: "gq-tile gq-kpi" + (S.week.length ? " warn" : "")},
        h("span", {class: "gq-lab"}, "Due in the next 7 days"),
        h("div", {class: "gq-pips"}, S.week.length ? S.week.slice(0, 12).map(function () { return h("i", {class: "warn"}); }) : h("em", null, "Clear week")),
        S.week.length ? h("small", null, S.week.length + (S.week.length === 1 ? " item" : " items")) : null),
      S.next ? h("button", {type: "button", class: "gq-tile gq-next", onclick: function () { openEdit(S.next); }},
        calPage(S.next.due), h("div", null, h("span", {class: "gq-lab"}, "Next due · " + dueTxt(S.next.d).toLowerCase()), h("b", null, S.next.action))) :
        h("div", {class: "gq-tile gq-next"}, h("div", null, h("span", {class: "gq-lab"}, "Next due"), h("b", null, "Nothing dated is open"))),
      h("div", {class: "gq-tile gq-mode " + (w ? "on" : "off")},
        h("i"), h("div", null, h("b", null, w ? "Editing on" : "View only"),
          h("span", null, w ? "Changes save straight to the sheet" : "Edits open the row in the sheet until the writer is installed"))));
  }

  function filters(list) {
    var areas = {}; list.forEach(function (x) { if (x.area) areas[x.area] = (areas[x.area] || 0) + 1; });
    var names = Object.keys(areas).sort();
    return h("div", {class: "gq-filters"},
      h("button", {type: "button", class: "gq-f" + (!F.area ? " on" : ""), onclick: function () { F.area = ""; paint(); }}, "All areas"),
      names.map(function (a) { return h("button", {type: "button", class: "gq-f" + (F.area === a ? " on" : ""), onclick: function () { F.area = F.area === a ? "" : a; paint(); }}, a, h("small", null, areas[a])); }),
      h("input", {class: "gq-search", type: "search", placeholder: "Search items", "aria-label": "Search items", value: F.q,
        oninput: function (e) { F.q = e.target.value; var pos = e.target.selectionStart; paint(); var s = root && root.querySelector(".gq-search"); if (s) { s.focus(); try { s.setSelectionRange(pos, pos); } catch (er) {} } }}));
  }

  function card(x) {
    var busy = BUSY[x.n];
    var el = h("button", {type: "button", class: "gq-card " + ST_CLS[x.st] + (x.d != null && x.d < 0 && x.st !== "Done" && x.st !== "Dropped" ? " late" : "") + (busy ? " busy" : ""),
      draggable: writer() ? "true" : null, "data-n": x.n, onclick: function () { openEdit(x); }},
      h("span", {class: "gq-ct"}, h("small", null, "#" + x.n), x.action),
      h("span", {class: "gq-cm"}, x.area ? h("span", {class: "gq-area"}, x.area) : null, x.owner ? h("span", {class: "gq-area own"}, x.owner) : null, dueChip(x)),
      x.notes ? h("span", {class: "gq-cn"}, x.notes) : null,
      busy ? h("span", {class: "gq-saving"}, "Saving") : null);
    el.addEventListener("dragstart", function (e) { try { e.dataTransfer.setData("text/plain", x.n); e.dataTransfer.effectAllowed = "move"; } catch (er) {} el.classList.add("drag"); });
    el.addEventListener("dragend", function () { el.classList.remove("drag"); });
    return el;
  }

  function board(list) {
    var q = F.q.trim().toLowerCase();
    var shown = list.filter(function (x) { return (!F.area || x.area === F.area) && (!q || (x.action + " " + x.notes + " " + x.area + " " + x.owner).toLowerCase().indexOf(q) > -1); });
    return h("div", {class: "gq-board"}, LANES.map(function (L) {
      var inLane = shown.filter(function (x) { return L.sts.indexOf(x.st) > -1; });
      inLane.sort(function (a, b) {
        if (L.k === "done") return (parseDue(b.doneOn) || 0) - (parseDue(a.doneOn) || 0);
        return (a.due == null ? 9e15 : a.due) - (b.due == null ? 9e15 : b.due) || (+a.n - +b.n);
      });
      var lane = h("section", {class: "gq-lane " + L.k},
        h("div", {class: "gq-lh"}, h("i", {class: "gq-ld " + L.k}), h("h3", null, L.title), h("span", {class: "gq-lc"}, String(inLane.length))),
        h("div", {class: "gq-lb"}, inLane.length ? inLane.map(card) : h("div", {class: "gq-empty"}, L.k === "blocked" ? "Nothing blocked" : L.k === "doing" ? "Nothing in progress yet" : L.k === "done" ? "Nothing done yet" : "Empty")));
      if (writer()) {
        lane.addEventListener("dragover", function (e) { e.preventDefault(); lane.classList.add("over"); });
        lane.addEventListener("dragleave", function () { lane.classList.remove("over"); });
        lane.addEventListener("drop", function (e) {
          e.preventDefault(); lane.classList.remove("over");
          var n = ""; try { n = e.dataTransfer.getData("text/plain"); } catch (er) {}
          var it = (items() || []).filter(function (x) { return x.n === n; })[0];
          var to = L.sts[0]; if (!it || L.sts.indexOf(it.st) > -1) return;
          save(it, {status: to});
        });
      }
      return lane;
    }));
  }

  /* ───────── edit panel ───────── */
  function openEdit(x) { OPEN = x ? {n: x.n} : {n: null}; paint(); setTimeout(function () { var f = LAYER && LAYER.querySelector(".gq-panel [data-first]"); if (f) f.focus(); }, 30); }
  function closeEdit() { OPEN = null; paint(); }
  function panel(list) {
    if (!OPEN) return null;
    var x = OPEN.n == null ? null : list.filter(function (i) { return i.n === OPEN.n; })[0];
    if (OPEN.n != null && !x) { OPEN = null; return null; }
    var w = writer(), ro = !w, isNew = !x;
    var st = x ? x.st : "Not started";
    var areas = {}; list.forEach(function (i) { if (i.area) areas[i.area] = 1; });
    var fAction = h("textarea", {class: "gq-in", rows: "3", "data-first": true, disabled: ro, maxlength: "200"}); fAction.value = x ? x.action : "";
    var fArea = h("input", {class: "gq-in", list: "gq-areas", disabled: ro, maxlength: "40", value: x ? x.area : (F.area || "")});
    var fDue = h("input", {class: "gq-in", type: "date", disabled: ro, value: x ? iso(x.due) : ""});
    var fOwner = x && x.hasOwner || (!x && list.length && list[0].hasOwner) ? h("input", {class: "gq-in", disabled: ro, maxlength: "40", value: x ? x.owner : ""}) : null;
    var fNotes = h("textarea", {class: "gq-in", rows: "4", disabled: ro, maxlength: "500"}); fNotes.value = x ? x.notes : "";
    var pick = {v: st};
    var seg = h("div", {class: "gq-seg", role: "radiogroup", "aria-label": "Status"}, STATUSES.map(function (s) {
      return h("button", {type: "button", role: "radio", "aria-checked": String(s === st), class: "gq-sb " + ST_CLS[s] + (s === st ? " on" : ""), disabled: ro,
        onclick: function (e) { pick.v = s; Array.prototype.forEach.call(seg.children, function (b) { b.classList.remove("on"); b.setAttribute("aria-checked", "false"); }); e.currentTarget.classList.add("on"); e.currentTarget.setAttribute("aria-checked", "true"); }}, h("i"), s);
    }));
    var err = h("div", {class: "gq-err", role: "alert"});
    function submit() {
      var set = {}, a = fAction.value.trim();
      if (!a) { err.textContent = "Add a short description of the action."; fAction.focus(); return; }
      if (isNew || a !== x.action) set.action = a;
      if (isNew || fArea.value.trim() !== x.area) set.area = fArea.value.trim();
      if (isNew || fDue.value !== iso(x.due)) set.due = fDue.value;
      if (isNew || pick.v !== x.st) set.status = pick.v;
      if (isNew || fNotes.value.trim() !== x.notes.trim()) set.notes = fNotes.value.trim();
      if (fOwner && (isNew || fOwner.value.trim() !== x.owner)) set.owner = fOwner.value.trim();
      if (!Object.keys(set).length) { closeEdit(); return; }
      OPEN = null; save(x, set);
    }
    var busy = BUSY[x ? x.n : "new"];
    return h("div", {class: "gq-scrim", onclick: function (e) { if (e.target === e.currentTarget) closeEdit(); }, onkeydown: function (e) { if (e.key === "Escape") closeEdit(); }},
      h("aside", {class: "gq-panel", role: "dialog", "aria-modal": "true", "aria-label": isNew ? "Add an item" : "Edit item " + x.n},
        h("div", {class: "gq-ph"}, h("h3", null, isNew ? "Add an item" : "Item #" + x.n), x ? stChip(x.st) : null,
          h("button", {type: "button", class: "gq-x", "aria-label": "Close", onclick: closeEdit}, "×")),
        ro ? h("div", {class: "gq-note"}, "View only. Editing here turns on once the queue writer is installed. Until then, change this item in the sheet.") : null,
        h("label", {class: "gq-fl"}, h("span", null, "Action"), fAction),
        h("div", {class: "gq-fl"}, h("span", null, "Status"), seg),
        h("div", {class: "gq-row2"},
          h("label", {class: "gq-fl"}, h("span", null, "Due date"), fDue),
          h("label", {class: "gq-fl"}, h("span", null, "Area"), fArea)),
        h("datalist", {id: "gq-areas"}, Object.keys(areas).sort().map(function (a) { return h("option", {value: a}); })),
        fOwner ? h("label", {class: "gq-fl"}, h("span", null, "Owner"), fOwner) : null,
        h("label", {class: "gq-fl"}, h("span", null, "Notes"), fNotes),
        x && x.doneOn ? h("div", {class: "gq-meta"}, "Marked done " + x.doneOn) : null,
        err,
        h("div", {class: "gq-pf"},
          x ? h("a", {class: "gq-link", href: sheetLink(x.row), target: "_blank", rel: "noopener"}, "Open row in sheet ↗") : h("span"),
          h("button", {type: "button", class: "gq-btn ghost", onclick: closeEdit}, "Cancel"),
          ro ? null : h("button", {type: "button", class: "gq-btn", disabled: busy, onclick: submit}, isNew ? "Add item" : "Save changes"))));
  }

  /* ───────── paint ───────── */
  function paint() {
    if (!root) return;
    var body = root.querySelector(".gq-body"); if (!body) return;
    var list = items();
    body.innerHTML = "";
    if (!list) {
      body.appendChild(h("div", {class: "gq-empty big"}, C.err ? "Could not read the Action Tracker. " + C.err : "Reading the Action Tracker"));
      return;
    }
    var S = stats(list);
    add(body, [top(list, S), filters(list), board(list)]);
    var stamp = root.querySelector(".gq-stamp"); if (stamp) stamp.textContent = C.ts ? "Read " + etTime(C.ts) + " ET" : "";
    /* The panel and the save note sit on a layer on <body>: page wrappers use transforms, which would
       pin position:fixed children to the page instead of the screen. */
    var L = layer(); L.innerHTML = "";
    if (FLASH) {
      var fl = h("div", {class: "gq-flash " + FLASH.k, role: "status"}, FLASH.t); L.appendChild(fl);
      var t = FLASH; setTimeout(function () { if (FLASH === t) { FLASH = null; if (fl.parentNode) fl.parentNode.removeChild(fl); } }, t.k === "bad" ? 9000 : 3500);
    }
    var p = panel(list); if (p) L.appendChild(p);
    watchLeave();
  }
  var LAYER = null, leaveT = null;
  function layer() { if (!LAYER || !LAYER.isConnected) { LAYER = h("div", {class: "gq gq-layer"}); document.body.appendChild(LAYER); } return LAYER; }
  function watchLeave() {
    clearInterval(leaveT);
    if (!OPEN && !FLASH) return;
    leaveT = setInterval(function () { if (!root || !root.isConnected) { OPEN = null; FLASH = null; if (LAYER) LAYER.innerHTML = ""; clearInterval(leaveT); } }, 400);
  }

  CC.views.GrowthQueue = function (api) {
    API = api;
    var w = writer();
    root = h("div", {class: "gq"},
      h("div", {class: "hp-head"},
        h("div", {class: "gq-sub crumb-left"}, "December initiative · Marketing sheet, Action Tracker"),
        h("span", {class: "gq-stamp"}),
        h("button", {type: "button", class: "hp-next", onclick: function () { if (writer()) openEdit(null); else window.open(sheetLink(null), "_blank", "noopener"); }}, w ? "Add item" : "Add in sheet ↗"),
        h("a", {class: "hp-next", href: sheetLink(null), target: "_blank", rel: "noopener"}, "Open sheet ↗")),
      h("div", {class: "gq-body"}));
    paint(); load(false);
    clearInterval(timer);
    timer = setInterval(function () { if (!root || !root.isConnected) { clearInterval(timer); timer = null; return; } if (!document.hidden && !OPEN && !Object.keys(BUSY).length) load(true); }, 5 * 60 * 1000);
    return root;
  };
  CC.views.GrowthQueueData = function () { return h("div", {class: "gq"}, h("div", {class: "gq-empty big"}, "The queue lives in the Marketing sheet, tab Action Tracker. Open it from the Growth Queue page.")); };
})();
