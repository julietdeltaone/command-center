/* CC Queue Writer. Owner: Atlas (claude). Dec 4 2026.

   Lets the Command Center's Growth Queue page change the Marketing sheet's Action Tracker tab.
   The hub's normal reader is read-only, so edits from the page come here.

   Install: bind this to the Marketing sheet (Extensions > Apps Script), set the Script Property
   QUEUE_KEY to a long random string, then Deploy > New deployment > Web app,
   Execute as: Me, Who has access: Anyone. Paste the /exec URL and the key into the
   Command Center Data sheet's Config tab as queue_write_url and queue_write_key.

   No secrets live in this file. Every request must carry QUEUE_KEY.
   Easiest install: deploy as a web app, then run setup() once from the editor. It makes a random
   QUEUE_KEY (if none exists) and writes queue_write_url and queue_write_key into the Command Center
   Data sheet's Config tab, so nobody has to copy the key by hand.

   Requests (POST, body is JSON sent as text/plain so the browser skips the CORS preflight):
     {key, op: "ping"}
     {key, op: "update", n: <value in the # column>, action: <current Action text, optional safety check>,
      set: {status, notes, due: "YYYY-MM-DD" | "", area, action, owner}}
     {key, op: "add", set: {action, area, due, status, notes, owner}}
   Answers: {ok: true, row: <sheet row>, values: {header: value}} or {ok: false, error}.

   Rules:
     - Rows are found by the # column, never by position, so sorting the sheet is safe.
     - Status must be one of STATUSES (the tab's own dropdown list).
     - Status set to Done fills "Done on" with today if empty; any other status clears it.
     - "Days left" is a formula column and is never written, except that a new row gets the formula.
     - An "Owner" column is written only if the tab has one. */

var TAB = "Action Tracker";
var STATUSES = ["Not started", "In progress", "Done", "Blocked", "Dropped", "Ongoing"];
var EDITABLE = {status: "Status", notes: "Notes", due: "Due", area: "Area", action: "Action", owner: "Owner"};

function doGet(e) {
  return out_({ok: true, app: "CC Queue Writer", tab: TAB, note: "POST only for changes"});
}

function doPost(e) {
  var req;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || "{}"); }
  catch (err) { return out_({ok: false, error: "Bad JSON"}); }
  var want = PropertiesService.getScriptProperties().getProperty("QUEUE_KEY");
  if (!want || req.key !== want) return out_({ok: false, error: "Wrong or missing key"});

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return out_({ok: false, error: "Sheet busy, try again"});
  try {
    if (req.op === "ping") return out_({ok: true, tab: TAB, tabs: [TAB, PARTNERS_TAB]});
    if (req.op === "partner_update") return out_(partnerUpdate_(req));
    if (req.op === "partner_add") return out_(partnerAdd_(req));
    if (req.op === "update") return out_(update_(req));
    if (req.op === "add") return out_(add_(req));
    return out_({ok: false, error: "Unknown op"});
  } catch (err) {
    return out_({ok: false, error: String(err && err.message || err)});
  } finally {
    lock.releaseLock();
  }
}

function sheet_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB);
  if (!sh) throw new Error("Tab not found: " + TAB);
  return sh;
}

function header_(sh) {
  var hd = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
  var col = {};
  hd.forEach(function (name, i) { if (name) col[name] = i + 1; });
  ["#", "Action", "Status"].forEach(function (k) { if (!col[k]) throw new Error("Missing column: " + k); });
  return {names: hd, col: col};
}

function findRow_(sh, H, n) {
  var last = sh.getLastRow(); if (last < 2) return 0;
  var ids = sh.getRange(2, H.col["#"], last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === String(n).trim()) return i + 2;
  return 0;
}

function cleanText_(v, max) {
  /* Command Center rule: no emojis anywhere. Strip pictographs and keep it to one line-ish size. */
  var s = String(v == null ? "" : v).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "").trim();
  return s.length > max ? s.slice(0, max) : s;
}

function dateVal_(v) {
  if (v === "" || v == null) return "";
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
  if (!m) throw new Error("Due must be YYYY-MM-DD");
  return new Date(+m[1], +m[2] - 1, +m[3]);
}

function today_() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

function apply_(sh, H, row, set) {
  Object.keys(set || {}).forEach(function (k) {
    var name = EDITABLE[k]; if (!name || !H.col[name]) return;
    var v = set[k], cell = sh.getRange(row, H.col[name]);
    if (k === "status") {
      if (STATUSES.indexOf(v) < 0) throw new Error("Status must be one of: " + STATUSES.join(", "));
      cell.setValue(v);
      if (H.col["Done on"]) {
        var done = sh.getRange(row, H.col["Done on"]);
        if (v === "Done") { if (!done.getValue()) done.setValue(today_()).setNumberFormat("mmm d, yyyy"); }
        else done.clearContent();
      }
    } else if (k === "due") {
      var dv = dateVal_(v);
      if (dv === "") cell.clearContent(); else cell.setValue(dv).setNumberFormat("mmm d, yyyy");
    } else {
      cell.setValue(cleanText_(v, k === "notes" ? 500 : 200));
    }
  });
}

function rowOut_(sh, H, row) {
  var vals = sh.getRange(row, 1, 1, H.names.length).getDisplayValues()[0], o = {};
  H.names.forEach(function (name, i) { if (name) o[name] = vals[i]; });
  return {ok: true, row: row, values: o};
}

function update_(req) {
  var sh = sheet_(), H = header_(sh);
  var row = findRow_(sh, H, req.n);
  if (!row) return {ok: false, error: "No row with # " + req.n};
  if (req.action) {
    var cur = String(sh.getRange(row, H.col["Action"]).getValue()).trim();
    if (cur.slice(0, 40) !== String(req.action).trim().slice(0, 40)) return {ok: false, error: "Row " + req.n + " changed in the sheet. Reload and try again."};
  }
  apply_(sh, H, row, req.set);
  SpreadsheetApp.flush();
  return rowOut_(sh, H, row);
}

function add_(req) {
  var set = req.set || {};
  if (!cleanText_(set.action, 200)) return {ok: false, error: "Action is required"};
  var sh = sheet_(), H = header_(sh);
  var last = sh.getLastRow(), maxN = 0;
  if (last >= 2) sh.getRange(2, H.col["#"], last - 1, 1).getValues().forEach(function (r) { var x = parseInt(r[0], 10); if (x > maxN) maxN = x; });
  var row = last + 1;
  /* Copy the row above so the dropdown, formats and Days left formula come along. */
  if (last >= 2) sh.getRange(last, 1, 1, H.names.length).copyTo(sh.getRange(row, 1, 1, H.names.length));
  H.names.forEach(function (name, i) { if (name && name !== "Days left") sh.getRange(row, i + 1).clearContent(); });
  sh.getRange(row, H.col["#"]).setValue(maxN + 1);
  if (!set.status) set.status = "Not started";
  apply_(sh, H, row, set);
  SpreadsheetApp.flush();
  return rowOut_(sh, H, row);
}

/* ---- Film Partners tab (Dec 8 2026) ----
   Requests: {key, tab: "Film Partners", op: "partner_update", row: <sheet row>, partner: <current Partner text, safety check>,
              set: {partner, business, contact, phone, status, contacted, sent, start, notes}}
             {key, op: "partner_add", set: {...}}   (inserts the new row at the top, row 2: newest first)
   Dates are "YYYY-MM-DD" or "". Ends and Days left are formulas and are never written. Expiring and Expired are
   automatic from the dates, but the dropdown still accepts all eight values. Notes replace the old note. */
var PARTNERS_TAB = "Film Partners";
var PARTNER_STATUSES = ["Contacted", "Interested", "Partnered", "Declined", "Ended", "Sent", "Signed", "Expiring", "Expired"]; /* last four are old values, still accepted */
var PARTNER_TEXT = {partner: ["Partner", 80], business: ["Business", 80], contact: ["Contact", 120], phone: ["Phone", 40], notes: ["Notes", 300]};
var PARTNER_DATES = {contacted: "Contacted", sent: "Agreement sent", start: "Start"};

function pSheet_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PARTNERS_TAB);
  if (!sh) throw new Error("Tab not found: " + PARTNERS_TAB);
  var hd = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); }), col = {};
  hd.forEach(function (n, i) { if (n) col[n] = i + 1; });
  ["Partner", "Status"].forEach(function (k) { if (!col[k]) throw new Error("Missing column: " + k); });
  return {sh: sh, names: hd, col: col};
}

function pApply_(P, row, set) {
  Object.keys(set || {}).forEach(function (k) {
    if (PARTNER_TEXT[k]) {
      var c = P.col[PARTNER_TEXT[k][0]]; if (c) P.sh.getRange(row, c).setValue(cleanText_(set[k], PARTNER_TEXT[k][1]));
    } else if (PARTNER_DATES[k]) {
      var dc = P.col[PARTNER_DATES[k]]; if (!dc) return;
      var dv = dateVal_(set[k]), cell = P.sh.getRange(row, dc);
      if (dv === "") cell.clearContent(); else cell.setValue(dv).setNumberFormat("mmm d, yyyy");
    } else if (k === "status") {
      if (PARTNER_STATUSES.indexOf(set[k]) < 0) throw new Error("Status must be one of: " + PARTNER_STATUSES.join(", "));
      P.sh.getRange(row, P.col["Status"]).setValue(set[k]);
    }
  });
}

function pOut_(P, row) {
  var vals = P.sh.getRange(row, 1, 1, P.names.length).getDisplayValues()[0], o = {};
  P.names.forEach(function (n, i) { if (n) o[n] = vals[i]; });
  return {ok: true, row: row, values: o};
}

function partnerUpdate_(req) {
  var P = pSheet_(), row = parseInt(req.row, 10);
  if (!row || row < 2 || row > P.sh.getLastRow()) return {ok: false, error: "Row not found"};
  var cur = String(P.sh.getRange(row, P.col["Partner"]).getValue()).trim();
  if (String(req.partner || "").trim() !== cur) return {ok: false, error: "That row changed in the sheet. Reload and try again."};
  pApply_(P, row, req.set);
  SpreadsheetApp.flush();
  return pOut_(P, row);
}

function partnerAdd_(req) {
  var set = req.set || {};
  if (!cleanText_(set.partner, 80)) return {ok: false, error: "Partner name is required"};
  var P = pSheet_();
  P.sh.insertRowBefore(2);
  /* After the insert the old row 2 is row 3: copy it over the new row so the dropdown, formats and the Ends / Days left formulas come along. */
  P.sh.getRange(3, 1, 1, P.names.length).copyTo(P.sh.getRange(2, 1, 1, P.names.length));
  P.names.forEach(function (n, i) {
    if (n && n !== "Ends" && n !== "Days left") P.sh.getRange(2, i + 1).clearContent();
  });
  if (!set.status) set.status = "Contacted";
  pApply_(P, 2, set);
  SpreadsheetApp.flush();
  return pOut_(P, 2);
}

/* Run once after deploying. Makes the key if missing and fills the two Config rows (adds or updates). */
var CC_DATA = "1w9xuc3IyVLkLRSyNTEVdaWlZQ54NCOVKyjW-E-xYGvY";
var EXEC_URL = "https://script.google.com/macros/s/AKfycbxzyc85BSHhnHpQVGu151B0kbb27vp7uET62CNSagoaqD5AlA5t4I9VNpwdpLVx2GVq/exec";
function setup() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty("QUEUE_KEY");
  if (!key) { key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ""); props.setProperty("QUEUE_KEY", key); }
  /* Run from the editor, getUrl() gives the /dev address, which only editors can open. Put the /exec
     address from Deploy > Manage deployments in EXEC_URL (it is not a secret). */
  var url = EXEC_URL || ScriptApp.getService().getUrl();
  if (!url) throw new Error("Deploy as a web app first, then run setup again.");
  var cfg = SpreadsheetApp.openById(CC_DATA).getSheetByName("Config");
  var vals = cfg.getRange(1, 1, Math.max(cfg.getLastRow(), 1), 2).getValues();
  [["queue_write_url", url], ["queue_write_key", key]].forEach(function (kv) {
    for (var i = 0; i < vals.length; i++) if (String(vals[i][0]).trim() === kv[0]) { cfg.getRange(i + 1, 2).setValue(kv[1]); return; }
    cfg.appendRow(kv);
  });
  Logger.log("Config updated. Web app: " + url);
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
