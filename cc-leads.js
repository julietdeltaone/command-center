/* Command Center: Leads page (reached from Business). Owner: Atlas (claude). Dec 4 2026.

   JD (Dec 4, Switchboard #25): inquiries and leads need their own page, reached from Business. It
   answers three questions at a glance: who is waiting on a first reply, who owes the next move,
   and how long each lead has been waiting.

   Feed (no new plumbing): the hub already reads Items rows. Two modules feed this page, newest row per id wins.
     1. Business / Nurturing  (existing, Luna). "Name | Stage: Talking | Event: ... | Last contact: 2026-12-04 | Waiting: Client | Next: ...; ..."
        The optional "Waiting:" field says who owes the next move ("You" or "Client").
     2. Business / Inquiry    (new, Luna's form-inquiry-ingest and hourly lead check). Id lead-<short name>.
        "Name | Source: Website form | Event: Wedding videography, Oct 16 2027 | Received: 2026-12-04T13:58:00-05:00 |
         First reply: 2026-12-04T14:03:00-05:00 | Waiting: Client | Since: 2026-12-04T14:03:00-05:00 | Stage: Inquiry"
        Leave "First reply" empty until JD answers. Closing a lead = a row with "Stage: Closed".
   Rows from both modules for the same name are merged, Inquiry fields winning. Read only: the sheet is
   the source, and the page shows "Not available yet" for anything a row does not say. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}};
  CC.catLabel = CC.catLabel || {};
  CC.catLabel["Leads"] = "Leads";
  CC.subPages = CC.subPages || {};
  CC.subPages.leads = {view: "Leads", cat: "Leads", back: "business", label: ""};

  var HOUR = 3600000, DAY = 24 * HOUR, FIRST_GOAL_MIN = 120, STALE_H = 24, TZ = "America/New_York";
  var STAGES = ["Inquiry", "Talking", "Contract", "Deposit", "Booked"];
  var LANES = [
    {k: "first", title: "Needs a first reply", sub: "Nobody has answered yet"},
    {k: "you", title: "Waiting on you", sub: "You owe the next move"},
    {k: "client", title: "Waiting on client", sub: "They owe the next move"},
    {k: "other", title: "No owner set", sub: "Waiting field is empty"}
  ];
  var root = null, timer = null, API = null;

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
  var NS = "http://www.w3.org/2000/svg";
  function sv(tag, attrs, kids) { var e = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); (kids || []).forEach(function (c) { if (c) e.appendChild(c); }); return e; }
  function noEmoji(s) { return String(s == null ? "" : s).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "").trim(); }
  function now() { return API && API.nowMs ? API.nowMs() : Date.now(); }
  function ms(x) { if (!x) return null; var s = String(x).trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += "T12:00:00"; var t = Date.parse(s); return isNaN(t) ? null : t; }
  function key(n) { return String(n || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  function etTime(t) { try { return new Intl.DateTimeFormat("en-US", {timeZone: TZ, hour: "numeric", minute: "2-digit"}).format(new Date(t)); } catch (e) { return ""; } }
  function etDay(t) { try { return new Intl.DateTimeFormat("en-US", {timeZone: TZ, month: "short", day: "numeric"}).format(new Date(t)); } catch (e) { return ""; } }
  function span(t) {
    var m = Math.max(0, Math.round(t / 60000));
    if (m < 60) return m + " min";
    var hr = Math.floor(m / 60); if (hr < 48) return hr + " h" + (m % 60 && hr < 10 ? " " + (m % 60) + " min" : "");
    return Math.floor(hr / 24) + " d";
  }

  /* ───────── model ───────── */
  function fields(text) {
    var parts = String(text || "").split("|").map(function (s) { return s.trim(); }), o = {name: noEmoji(parts[0]) || "Lead"};
    parts.slice(1).forEach(function (p) { var m = /^([A-Za-z ]+):\s*(.*)$/.exec(p); if (m) o[m[1].toLowerCase().replace(/\s+/g, "_")] = m[2]; });
    return o;
  }
  function newest(rows) {
    var seen = {}, out = [];
    rows.slice().sort(function (a, b) { return (ms(b.time) || 0) - (ms(a.time) || 0); }).forEach(function (r) { var k = r.id || r.text; if (seen[k]) return; seen[k] = 1; out.push(r); });
    return out;
  }
  /* Nudge rule (JD, Dec 8): how long since the last message either way, against a nudge point.
     Waiting on the client: nudge after 5 days of silence (7 days once a quote, contract or deposit is out).
     Waiting on you: no nudge, the reply is yours (red after 24 hours). Nobody replied yet: first reply goal 2 hours. */
  var NUDGE_H = 120, NUDGE_H_LATE = 168;
  function nudgeOf(l) {
    var t = now(), lm = l.lastMsg, sil = lm ? Math.max(0, t - lm) : null;
    var late = /contract|deposit/i.test(String(l.stage || "")) || /\b(quote|proposal|contract (sent|out))\b/i.test([l.lastText, l.why, l.package].join(" ")), pointH = late ? NUDGE_H_LATE : NUDGE_H;
    var n = {sil: sil, lastMsg: lm, pointH: pointH, point: pointH * HOUR, k: "none", label: "No message date", pct: 0, rule: ""};
    if (sil == null) return n;
    if (l.who === "first") { n.point = FIRST_GOAL_MIN * 60000; n.pct = Math.min(100, sil / n.point * 100); n.k = sil > n.point ? "due" : "mine"; n.label = sil > n.point ? "First reply overdue" : "First reply due"; n.rule = "First reply goal is " + (FIRST_GOAL_MIN / 60) + " hours."; return n; }
    if (l.who === "you") { n.point = STALE_H * HOUR; n.pct = Math.min(100, sil / n.point * 100); n.k = sil > n.point ? "due" : "mine"; n.label = sil > n.point ? "You owe a reply" : "Your move"; n.rule = "Their message is waiting on you. Reply within 24 hours."; return n; }
    n.pct = Math.min(100, sil / n.point * 100); n.rule = "Nudge after " + pointH / 24 + " days of silence" + (late ? " (a quote, contract or deposit is out)." : ".");
    if (l.who !== "client") { n.k = "none"; n.label = "Set who owes the move"; return n; }
    var left = n.point - sil;
    if (left <= 0) { n.k = "due"; n.label = "Nudge now"; n.over = -left; }
    else if (n.pct >= 66) { n.k = "soon"; n.label = "Nudge in " + span(left); n.left = left; }
    else { n.k = "ok"; n.label = "Nudge in " + span(left); n.left = left; }
    return n;
  }
  function leads(api) {
    var all = (api.data && api.data.items || []).filter(function (i) { return i.tab === "Business"; });
    var by = {};
    function take(rows, tag) {
      newest(rows).forEach(function (r) {
        var f = fields(r.text), k = key(f.name); if (!k) return;
        var o = by[k] || (by[k] = {name: f.name, srcs: {}});
        Object.keys(f).forEach(function (x) { if (f[x] !== "" && (tag === "inq" || o[x] == null)) o[x] = f[x]; });
        o.srcs[tag] = 1; if (r.source && (tag === "inq" || !o.srcName)) o.srcName = String(r.source); if (r.link && !o.srcLink) o.srcLink = String(r.link); var lt = ms(f.last_touch); if (lt != null) o.lastTouch = Math.max(o.lastTouch || 0, lt); o.rowTime = Math.max(o.rowTime || 0, ms(r.time) || 0);
      });
    }
    take(all.filter(function (i) { return (i.module || i.mod) === "Nurturing"; }), "nur");
    take(all.filter(function (i) { return (i.module || i.mod) === "Inquiry"; }), "inq");
    var t = now(), out = [];
    Object.keys(by).forEach(function (k) {
      var o = by[k];
      if (/^(closed|lost|booked and done)/i.test(o.stage || "")) return;
      o.stageIx = Math.max(0, STAGES.map(function (s) { return s.toLowerCase(); }).indexOf(String(o.stage || "Inquiry").toLowerCase().split(" ")[0]));
      o.lastText = String(o.last || ""); o.received = ms(o.received); o.firstReply = ms(o.first_reply); o.last = ms(o.last_contact);
      o.lastMsg = ms(o.last_at) || o.lastTouch || o.last || o.firstReply || o.received || null;
      var w = String(o.waiting || "").toLowerCase();
      o.who = /^(you|jd|me)/.test(w) ? "you" : /^(client|them|lead)/.test(w) ? "client" : !o.firstReply && o.received ? "first" : "other";
      o.since = ms(o.since) || (o.who === "first" ? o.received : o.firstReply || o.last || o.received) || o.rowTime || null;
      o.age = o.since ? Math.max(0, t - o.since) : null;
      o.replyMin = o.received && o.firstReply ? Math.max(0, Math.round((o.firstReply - o.received) / 60000)) : null;
      o.next = String(o.next || "").split(/;\s*/).filter(Boolean);
      o.nudge = nudgeOf(o);
      o.late = o.age != null && o.age > STALE_H * HOUR && o.who !== "client" || o.who === "first" && o.age != null && o.age > FIRST_GOAL_MIN * 60000;
      out.push(o);
    });
    return out;
  }
  function stats(ls) {
    var by = {first: [], you: [], client: [], other: []};
    ls.forEach(function (l) { by[l.who].push(l); });
    var oldest = ls.filter(function (l) { return l.age != null; }).sort(function (a, b) { return b.age - a.age; })[0] || null;
    var reps = ls.filter(function (l) { return l.replyMin != null; }).map(function (l) { return l.replyMin; }).sort(function (a, b) { return a - b; });
    var med = reps.length ? reps[Math.floor((reps.length - 1) / 2)] : null;
    return {by: by, total: ls.length, oldest: oldest, med: med, nRep: reps.length};
  }

  /* ───────── event dates ───────── */
  var MON = {jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11};
  var MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function utc(y, m, d) { return Date.UTC(y, m, d, 12); }
  /* Finds the first date in free text ("Wedding videography, Oct 16 2027", "10/16/2027", "2027-10-16",
     "Oct 16-17"). No year means the next time that day comes round. Month and year only ("Oct 2027") is
     kept as approximate (mid-month). Returns {t, end, approx, rest} or null; rest = text without the date. */
  function eventDate(text) {
    var s = String(text || ""), t0 = now(), m, y, mo, d, end = null, approx = false, hit;
    function yr(v) { v = +v; return v < 100 ? 2000 + v : v; }
    if ((m = /(\d{4})-(\d{2})-(\d{2})/.exec(s))) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; hit = m[0]; }
    else if ((m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?!\d)(?:st|nd|rd|th)?(?:\s*[-–]\s*(\d{1,2})(?!\d)(?:st|nd|rd|th)?)?(?:,?\s*(\d{4}))?/i.exec(s))) {
      mo = MON[m[1].toLowerCase()]; d = +m[2]; if (m[3]) end = +m[3]; y = m[4] ? +m[4] : null; hit = m[0];
    } else if ((m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(s))) { mo = +m[1] - 1; d = +m[2]; y = m[3] ? yr(m[3]) : null; hit = m[0]; }
    else if ((m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/i.exec(s))) { mo = MON[m[1].toLowerCase()]; y = +m[2]; d = 15; approx = true; hit = m[0]; }
    else return null;
    if (mo < 0 || mo > 11 || d < 1 || d > 31) return null;
    if (y == null) { var ny = new Date(t0).getUTCFullYear(); y = ny; if (utc(y, mo, d) < t0 - 30 * DAY) y++; }
    var t = utc(y, mo, d), e = end && end >= d ? utc(y, mo, end) : t;
    return {t: t, end: e, approx: approx, rest: noEmoji(s.replace(hit, "").replace(/\s{2,}/g, " ").replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g, ""))};
  }
  function dated(ls) {
    var out = [], none = [];
    ls.forEach(function (l) {
      var d = eventDate(l.event_date) || eventDate(l.event);
      if (!d) { none.push(l); return; }
      l.ev = d; l.kind = noEmoji(l.event_date ? l.event : d.rest) || "Event"; out.push(l);
    });
    out.sort(function (a, b) { return a.ev.t - b.ev.t || a.name.localeCompare(b.name); });
    /* two events clash when their day spans touch or fall within a day of each other */
    var pairs = [];
    for (var i = 0; i < out.length; i++) for (var j = i + 1; j < out.length; j++) {
      if (out[j].ev.t - out[i].ev.end > 1 * DAY) break;
      out[i].clash = out[j].clash = true; pairs.push([out[i], out[j]]);
    }
    return {rows: out, none: none, pairs: pairs, all: out.concat(none)};
  }

  /* ───────── visuals ───────── */
  var STAGE_COL = ["var(--muted)", "var(--accent)", "var(--violet)", "var(--amber)", "var(--green)"];
  var offset = 0; /* months from the current month; the page shows a 12 month window */
  function winStart() { var d = new Date(now()); return utc(d.getUTCFullYear(), d.getUTCMonth() + offset, 1); }
  function winEnd(s) { var d = new Date(s); return utc(d.getUTCFullYear(), d.getUTCMonth() + 12, 1); }
  function pct(t, s, e) { return (t - s) / (e - s) * 100; }
  function dayLabel(t) { var d = new Date(t); return MN[d.getUTCMonth()] + " " + d.getUTCDate(); }
  function calIcon(t, cls) {
    var d = new Date(t);
    return h("div", {class: "ld-cal " + (cls || ""), "aria-hidden": "true"}, h("small", null, MN[d.getUTCMonth()]), h("b", null, String(d.getUTCDate())));
  }
  function until(t, end) {
    if (end != null && t < now() - DAY / 2 && end >= now() - DAY / 2) return "Happening now";
    var n = Math.round((t - now()) / DAY);
    return n < 0 ? "Past" : n === 0 ? "Today" : n === 1 ? "Tomorrow" : n < 60 ? n + " days away" : Math.round(n / 30.4) + " months away";
  }
  function waitTag(l) { return l.who === "first" ? ["Reply due", "first"] : l.who === "you" ? ["Your move", "you"] : l.who === "client" ? ["Their move", "client"] : null; }

  var selected = null;
  var NDL = {due: "Send a nudge now", soon: "Nudge soon", ok: "On track", mine: "Your reply", none: "Unknown"};
  function nudgeCell(l) {
    var n = l.nudge;
    var tip = (n.lastMsg ? "Last message " + etDay(n.lastMsg) + ", " + etTime(n.lastMsg) + " ET. " : "No last-message date on file. ") + n.rule;
    return h("div", {class: "ld-nd n-" + n.k, title: tip},
      h("div", {class: "ld-nd-t"}, h("b", null, n.sil == null ? "No date" : span(n.sil)), h("span", null, n.sil == null ? "" : "quiet")),
      h("div", {class: "ld-nd-m"}, h("u", {style: "width:" + Math.max(n.sil == null ? 0 : 4, n.pct) + "%"})),
      h("em", null, n.label + (n.over ? ", " + span(n.over) + " over" : "")));
  }
  function select(l) { selected = l && selected === key(l.name) ? null : l ? key(l.name) : null; paint(); }

  function summary(D) {
    var t = now(), up = D.rows.filter(function (l) { return l.ev.end >= t - DAY; })[0];
    var clashes = D.pairs.length;
    var legend = h("div", {class: "ld-tile ld-legend"}, h("span", {class: "ld-lab"}, "Stage"),
      h("div", null, STAGES.map(function (s, i) { return h("span", {class: "ld-lg"}, h("i", {style: "background:" + STAGE_COL[i]}), s); })));
    var nx = up ? h("div", {class: "ld-tile ld-next-up"}, calIcon(up.ev.t, "big"),
      h("div", null, h("span", {class: "ld-lab"}, "Next event"), h("b", null, up.name), h("small", null, until(up.ev.t, up.ev.end))),
      h("div", {class: "ld-count", title: until(up.ev.t)}, h("u", {style: "width:" + Math.max(4, 100 - Math.min(100, Math.max(0, (up.ev.t - t) / DAY) / 365 * 100)) + "%"})))
      : h("div", {class: "ld-tile ld-next-up"}, h("div", null, h("span", {class: "ld-lab"}, "Next event"), h("em", null, "No dated events")));
    var cl = clashes ? h("div", {class: "ld-tile bad ld-clash-tile"}, h("span", {class: "ld-lab"}, "Overlapping dates"),
      D.pairs.slice(0, 3).map(function (p) { return h("div", {class: "ld-cp"}, calIcon(p[0].ev.t, "sm"), h("span", null, p[0].name, h("i", null, " and "), p[1].name)); }),
      D.pairs.length > 3 ? pips(D.pairs.length - 3, "bad") : null)
      : h("div", {class: "ld-tile ld-ok"}, h("span", {class: "ld-lab"}, "Overlapping dates"), h("em", null, "No two events fall together"));
    var un = h("div", {class: "ld-tile" + (D.none.length ? " warn" : "")}, h("span", {class: "ld-lab"}, "No date yet"),
      D.none.length ? [pips(D.none.length, "warn"), h("small", null, D.none.map(function (l) { return l.name; }).join(", "))] : h("em", null, "Every lead has a date"));
    var due = D.all.filter(function (l) { return l.nudge.k === "due" && l.who === "client"; }), soon = D.all.filter(function (l) { return l.nudge.k === "soon"; });
    var mine = D.all.filter(function (l) { return l.who === "you" || l.who === "first"; });
    var nd = h("div", {class: "ld-tile ld-nudge-tile" + (due.length ? " bad" : soon.length || mine.length ? " warn" : "")},
      h("span", {class: "ld-lab"}, "Nudge board"),
      h("div", {class: "ld-nb"},
        h("div", {class: "ld-nbc bad"}, h("b", null, String(due.length)), h("small", null, "nudge now")),
        h("div", {class: "ld-nbc warn"}, h("b", null, String(soon.length)), h("small", null, "nudge soon")),
        h("div", {class: "ld-nbc mine"}, h("b", null, String(mine.length)), h("small", null, "your reply"))),
      h("div", {class: "ld-nn"}, due.concat(soon).slice(0, 4).map(function (l) { return h("button", {type: "button", class: "ld-chip n-" + l.nudge.k, onclick: function () { select(l); }}, l.name + " · " + span(l.nudge.sil)); }),
        !due.length && !soon.length ? h("em", null, mine.length ? "No client is due a nudge. Replies are on you." : "No nudges due") : null));
    return h("div", {class: "ld-top"}, nd, nx, cl, un, legend);
  }
  function pips(n, cls) { var a = []; for (var i = 0; i < Math.min(n, 14); i++) a.push(h("i", {class: cls})); return h("div", {class: "ld-pips"}, a); }

  function timeline(D) {
    var s = winStart(), e = winEnd(s), t = now();
    var head = h("div", {class: "ld-ml"}), grid = h("div", {class: "ld-grid"}), s0 = new Date(s);
    for (var i = 0; i < 12; i++) {
      var a = utc(s0.getUTCFullYear(), s0.getUTCMonth() + i, 1), b = utc(s0.getUTCFullYear(), s0.getUTCMonth() + i + 1, 1), dt = new Date(a);
      var st = "left:" + pct(a, s, e) + "%;width:" + pct(b, s, e) + "%";
      st = "left:" + pct(a, s, e) + "%;width:" + (pct(b, s, e) - pct(a, s, e)) + "%";
      head.appendChild(h("div", {class: "ld-m" + (dt.getUTCMonth() === 0 ? " yr" : ""), style: st}, h("b", null, MN[dt.getUTCMonth()]), dt.getUTCMonth() === 0 || i === 0 ? h("small", null, String(dt.getUTCFullYear())) : null));
      grid.appendChild(h("i", {class: "ld-gl" + (dt.getUTCMonth() === 0 ? " yr" : ""), style: "left:" + pct(a, s, e) + "%"}));
    }
    var inWin = D.rows.filter(function (l) { return l.ev.end >= s && l.ev.t < e; });
    D.pairs.forEach(function (p) {
      var a = Math.min(p[0].ev.t, p[1].ev.t) - DAY, b = Math.max(p[0].ev.end, p[1].ev.end) + 2 * DAY;
      if (b < s || a > e) return;
      grid.appendChild(h("i", {class: "ld-band", style: "left:" + pct(a, s, e) + "%;width:" + Math.max(0.8, pct(b, s, e) - pct(a, s, e)) + "%"}));
    });
    if (t >= s && t < e) grid.appendChild(h("i", {class: "ld-today", style: "left:" + pct(t, s, e) + "%", title: "Today"}, h("small", null, "Today " + dayLabel(t))));
    var rows = inWin.map(function (l) {
      var c = STAGE_COL[l.stageIx], x0 = Math.max(0, pct(Math.max(t, s), s, e)), x1 = pct(l.ev.t, s, e), w1 = Math.max(0.9, pct(l.ev.end + DAY, s, e) - x1);
      x0 = Math.min(x0, x1);
      var tg = waitTag(l);
      var lab = h("div", {class: "ld-rl"}, calIcon(l.ev.t, l.clash ? "clash" : ""),
        h("div", null, h("b", null, l.name), h("span", null, l.kind + (l.ev.approx ? " (month only)" : "") + " · " + dayLabel(l.ev.t) + (l.ev.end > l.ev.t ? " to " + dayLabel(l.ev.end) : ""))),
        tg ? h("em", {class: "ld-wt " + tg[1], title: "Waiting on: " + tg[0]}, tg[0]) : null);
      var lane = h("div", {class: "ld-rt2"},
        h("i", {class: "ld-lead", style: "left:" + x0 + "%;width:" + Math.max(0, x1 - x0) + "%;background:" + c}),
        h("i", {class: "ld-ev2" + (l.ev.approx ? " approx" : "") + (l.clash ? " clash" : ""), style: "left:" + x1 + "%;width:" + w1 + "%;background:" + c,
          title: l.name + " · " + l.kind + " · " + dayLabel(l.ev.t) + " · " + l.stage_label})
      );
      var edge = x1 + w1 > 86, dl = dayLabel(l.ev.t) + (l.ev.end > l.ev.t ? " to " + dayLabel(l.ev.end) : "");
      lane.appendChild(h("span", {class: "ld-evd" + (edge ? " left" : ""), style: edge ? "right:calc(" + (100 - x1) + "% + 9px)" : "left:calc(" + (x1 + w1) + "% + 9px)"}, dl + (l.ev.approx ? " (month)" : "")));
      var sel = selected === key(l.name);
      return h("div", {class: "ld-row" + (l.clash ? " clash" : "") + (sel ? " sel" : ""), tabindex: "0", role: "button", "aria-pressed": sel ? "true" : "false", "aria-label": l.name + ", open details",
        onclick: function () { select(l); }, onkeydown: function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(l); } }}, lab, nudgeCell(l), lane);
    });
    D.none.forEach(function (l) {
      var tg = waitTag(l), sel = selected === key(l.name);
      var lab = h("div", {class: "ld-rl"}, h("div", {class: "ld-cal none", "aria-hidden": "true"}, h("b", null, "?")),
        h("div", null, h("b", null, l.name), h("span", null, noEmoji(l.event) || "No event date yet")),
        tg ? h("em", {class: "ld-wt " + tg[1]}, tg[0]) : null);
      rows.push(h("div", {class: "ld-row undated" + (sel ? " sel" : ""), tabindex: "0", role: "button", "aria-pressed": sel ? "true" : "false", "aria-label": l.name + ", open details",
        onclick: function () { select(l); }, onkeydown: function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(l); } }},
        lab, nudgeCell(l), h("div", {class: "ld-rt2"}, h("span", {class: "ld-evd none", style: "left:3%"}, "Event date not set. Ask for it."))));
    });
    var out = D.rows.length - inWin.length;
    var bar = h("div", {class: "ld-nav"},
      h("button", {type: "button", class: "hp-next", onclick: function () { offset -= 12; paint(); }, "aria-label": "Show the 12 months before"}, "Earlier"),
      h("b", null, MN[s0.getUTCMonth()] + " " + s0.getUTCFullYear() + " to " + MN[new Date(e - DAY).getUTCMonth()] + " " + new Date(e - DAY).getUTCFullYear()),
      offset !== 0 ? h("button", {type: "button", class: "hp-next", onclick: function () { offset = 0; paint(); }}, "Today") : null,
      h("button", {type: "button", class: "hp-next", onclick: function () { offset += 12; paint(); }, "aria-label": "Show the next 12 months"}, "Later"),
      out ? h("span", {class: "ld-out"}, out + (out === 1 ? " more event sits outside this year" : " more events sit outside this year")) : null);
    return h("div", {class: "ld-tl"}, bar,
      h("div", {class: "ld-frame"},
        h("div", {class: "ld-hd"}, h("div", {class: "ld-hl"}, "Lead and event"), h("div", {class: "ld-hl"}, "Since last message"), head),
        h("div", {class: "ld-rows"}, h("div", {class: "ld-gridwrap"}, h("div", {class: "ld-gl-sp"}), grid),
          rows.length ? rows : h("div", {class: "ld-empty big"}, "No event dates fall in this year. Use Earlier or Later."))));
  }


  /* ───────── side panel ───────── */
  var SW_KEY = "cc_leads_panel_w";
  function panelW() { var v = 0; try { v = +localStorage.getItem(SW_KEY) || 0; } catch (e) {} return v; }
  function setPanelW(px) { var max = Math.min(760, window.innerWidth * 0.6); px = Math.max(300, Math.min(max, px)); try { localStorage.setItem(SW_KEY, String(Math.round(px))); } catch (e) {} if (root) root.style.setProperty("--sw", px + "px"); }
  function fact(label, val, sub) { return val == null || val === "" ? null : h("div", {class: "ld-f"}, h("span", null, label), h("b", null, val), sub ? h("small", null, sub) : null); }
  function stampChip(label, t, warnD, badD) {
    var age = t ? (now() - t) / DAY : null, k = age == null ? "off" : age > badD ? "bad" : age > warnD ? "warn" : "good";
    return h("span", {class: "ld-sc " + k, title: t ? new Date(t).toLocaleString("en-US", {timeZone: TZ}) + " ET" : "no date on file"}, h("i"), label, h("b", null, t ? span(now() - t) + " ago" : "no date"));
  }
  function panel(l) {
    var n = l.nudge, t = now();
    var track = h("div", {class: "ld-stg"}, STAGES.map(function (st, i) { return h("div", {class: "ld-sg" + (i < l.stageIx ? " done" : i === l.stageIx ? " now" : "")}, h("i", {style: i <= l.stageIx ? "background:" + STAGE_COL[i] : ""}), h("small", null, st)); }));
    var tg = waitTag(l);
    return h("aside", {class: "ld-side", "aria-label": l.name + " details"},
      h("div", {class: "ld-grip", role: "separator", "aria-orientation": "vertical", "aria-label": "Resize panel", tabindex: "0", title: "Drag to resize",
        onkeydown: function (e) { var w = root.querySelector(".ld-side").getBoundingClientRect().width; if (e.key === "ArrowLeft") { e.preventDefault(); setPanelW(w + 30); } if (e.key === "ArrowRight") { e.preventDefault(); setPanelW(w - 30); } },
        onpointerdown: function (e) {
          e.preventDefault(); var g = e.currentTarget; try { g.setPointerCapture(e.pointerId); } catch (x) {}
          function mv(ev) { var box = root.querySelector(".ld-split").getBoundingClientRect(); setPanelW(box.right - ev.clientX); }
          function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); }
          g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up);
        }}),
      h("div", {class: "ld-sh"}, h("div", null, h("b", null, l.name), h("span", null, noEmoji(l.ev ? l.kind : l.event) || "Event date not set")),
        h("button", {type: "button", class: "hp-next", onclick: function () { select(null); }, "aria-label": "Close details"}, "Close")),
      h("div", {class: "ld-sb"},
        h("div", {class: "ld-nbox n-" + n.k},
          h("span", {class: "ld-lab"}, "Since last message"),
          h("div", {class: "ld-nbig"}, h("b", null, n.sil == null ? "No date" : span(n.sil)), h("em", null, n.label + (n.over ? ", " + span(n.over) + " over" : ""))),
          h("div", {class: "ld-nd-m big"}, h("u", {style: "width:" + Math.max(n.sil == null ? 0 : 4, n.pct) + "%"})),
          h("small", null, n.lastMsg ? "Last message " + etDay(n.lastMsg) + ", " + etTime(n.lastMsg) + " ET" : "No last-message date on file", n.rule ? " · " + n.rule : ""),
          l.lastText ? h("p", {class: "ld-lastmsg"}, noEmoji(l.lastText)) : null),
        h("div", {class: "ld-pn"}, tg ? h("em", {class: "ld-wt " + tg[1]}, tg[0]) : null, l.ev ? h("span", null, calIcon(l.ev.t, l.clash ? "clash" : "sm"), h("b", null, dayLabel(l.ev.t)), " · " + until(l.ev.t, l.ev.end)) : null),
        track,
        l.next.length ? h("div", {class: "ld-fl"}, h("span", {class: "ld-lab"}, "Next step"), h("ul", null, l.next.map(function (x) { return h("li", null, noEmoji(x)); }))) : null,
        l.need ? h("div", {class: "ld-fl"}, h("span", {class: "ld-lab"}, "Still needed"), h("p", null, noEmoji(l.need))) : null,
        l.why ? h("div", {class: "ld-fl"}, h("span", {class: "ld-lab"}, "Why"), h("p", null, noEmoji(l.why))) : null,
        h("div", {class: "ld-facts"},
          fact("Received", l.received ? etDay(l.received) + ", " + etTime(l.received) : null),
          fact("First reply", l.firstReply ? etDay(l.firstReply) + ", " + etTime(l.firstReply) : l.received ? "Not yet" : null, l.replyMin != null ? "after " + span(l.replyMin * 60000) : null),
          fact("Waiting since", l.since && (!l.lastMsg || l.since >= l.lastMsg) ? etDay(l.since) + ", " + etTime(l.since) : null, l.age != null ? span(l.age) : null),
          fact("Package", noEmoji(l.package)), fact("Guests", l.guests), fact("Source", noEmoji(l.source || l.srcName))),
        h("div", {class: "ld-fl"}, h("span", {class: "ld-lab"}, "How current is this"),
          h("div", {class: "ld-scs"}, stampChip("Last message", l.lastMsg, 3, 7), stampChip("Row written", l.rowTime, 1.5, 4), stampChip("Page read", t, 0.02, 0.1)),
          l.srcLink ? h("a", {href: l.srcLink, target: "_blank", rel: "noopener", class: "ld-src"}, "Open source ↗") : h("small", {class: "ld-nosrc"}, "Source: Luna's lead check (Business Nurturing and Inquiry rows in the Items sheet)"))));
  }

  function paint() {
    if (!root) return;
    var body = root.querySelector(".ld-body"); body.textContent = "";
    var ls = leads(API);
    ls.forEach(function (l) { l.stage_label = STAGES[l.stageIx]; });
    var D = dated(ls);
    if (!ls.length) { body.appendChild(h("div", {class: "ld-empty big"}, "No open leads. Luna's hourly lead check fills this page from Nurturing and Inquiry rows.")); return; }
    var selL = selected && D.all.filter(function (l) { return key(l.name) === selected; })[0];
    if (selected && !selL) selected = null;
    var split = h("div", {class: "ld-split" + (selL ? " open" : "")}, h("div", {class: "ld-main"}, summary(D), timeline(D)), selL ? panel(selL) : null);
    add(body, split);
    var times = ls.map(function (l) { return l.rowTime; }).filter(Boolean), lm = ls.map(function (l) { return l.lastMsg; }).filter(Boolean);
    var chips = root.querySelector(".ld-stamps"); if (chips) { chips.textContent = ""; add(chips, [stampChip("Newest lead row", times.length ? Math.max.apply(null, times) : null, 1, 3), stampChip("Oldest lead row", times.length ? Math.min.apply(null, times) : null, 3, 7), stampChip("Newest message", lm.length ? Math.max.apply(null, lm) : null, 1, 3)]); }
    var st = root.querySelector(".ld-stamp"); if (st) st.textContent = "Page read " + etTime(now()) + " ET";
  }

  CC.views.Leads = function (api) {
    API = api;
    root = h("div", {class: "ld"},
      h("div", {class: "hp-head"},
        h("div", {class: "ld-sub crumb-left"}, "Business · Leads by event date"),
        h("div", {class: "ld-stamps"}),
        h("span", {class: "ld-stamp"}),
        CC.crm && api.go ? h("button", {type: "button", class: "hp-next", onclick: function () { api.go("business"); }}, "Back to Business") : null),
      h("div", {class: "ld-body"}));
    var pw = panelW(); if (pw) setPanelW(pw);
    root.addEventListener("keydown", function (e) { if (e.key === "Escape" && selected) { selected = null; paint(); } });
    paint();
    clearInterval(timer);
    timer = setInterval(function () { if (!root || !root.isConnected) { clearInterval(timer); timer = null; return; } paint(); }, 60000);
    return root;
  };
  CC.leads = {count: function (api) { API = API || api; return leads(api).length; }, list: leads};
})();
