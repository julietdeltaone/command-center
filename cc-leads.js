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
  function leads(api) {
    var all = (api.data && api.data.items || []).filter(function (i) { return i.tab === "Business"; });
    var by = {};
    function take(rows, tag) {
      newest(rows).forEach(function (r) {
        var f = fields(r.text), k = key(f.name); if (!k) return;
        var o = by[k] || (by[k] = {name: f.name, srcs: {}});
        Object.keys(f).forEach(function (x) { if (f[x] !== "" && (tag === "inq" || o[x] == null)) o[x] = f[x]; });
        o.srcs[tag] = 1; var lt = ms(f.last_touch); if (lt != null) o.lastTouch = Math.max(o.lastTouch || 0, lt); o.rowTime = Math.max(o.rowTime || 0, ms(r.time) || 0);
      });
    }
    take(all.filter(function (i) { return (i.module || i.mod) === "Nurturing"; }), "nur");
    take(all.filter(function (i) { return (i.module || i.mod) === "Inquiry"; }), "inq");
    var t = now(), out = [];
    Object.keys(by).forEach(function (k) {
      var o = by[k];
      if (/^(closed|lost|booked and done)/i.test(o.stage || "")) return;
      o.stageIx = Math.max(0, STAGES.map(function (s) { return s.toLowerCase(); }).indexOf(String(o.stage || "Inquiry").toLowerCase().split(" ")[0]));
      o.received = ms(o.received); o.firstReply = ms(o.first_reply); o.last = ms(o.last_contact);
      var w = String(o.waiting || "").toLowerCase();
      o.who = /^(you|jd|me)/.test(w) ? "you" : /^(client|them|lead)/.test(w) ? "client" : !o.firstReply && o.received ? "first" : "other";
      o.since = ms(o.since) || (o.who === "first" ? o.received : o.firstReply || o.last || o.received) || o.rowTime || null;
      o.age = o.since ? Math.max(0, t - o.since) : null;
      o.replyMin = o.received && o.firstReply ? Math.max(0, Math.round((o.firstReply - o.received) / 60000)) : null;
      o.next = String(o.next || "").split(/;\s*/).filter(Boolean);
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

  /* ───────── visuals ───────── */
  function ring(pct, cls, label) {
    var r = 26, c = 2 * Math.PI * r;
    return sv("svg", {viewBox: "0 0 64 64", width: "64", height: "64", class: "ld-ring " + cls, role: "img", "aria-label": label}, [
      sv("circle", {cx: 32, cy: 32, r: r, class: "ld-rt"}),
      sv("circle", {cx: 32, cy: 32, r: r, class: "ld-rv", "stroke-dasharray": (c * Math.max(0, Math.min(100, pct)) / 100) + " " + c, transform: "rotate(-90 32 32)"})]);
  }
  /* Staleness rings: days since JD's last touch. Touch = Last contact, else First reply, else Received
     (no reply yet means the clock runs from when it came in). An explicit "Last touch: ISO" (newest valid across the Inquiry and Nurturing rows, either direction) wins over all of these. "Since" is not used: when a client is
     the one who last wrote, Since marks their move, not JD's. Green at 0 days, amber near 3, red from 7. */
  var STALE_DAYS = 7;
  function touch(l) { return l.lastTouch || l.last || l.firstReply || l.received || null; }
  function ringColor(d) { var f = Math.max(0, Math.min(1, d / STALE_DAYS)); return "hsl(" + Math.round(145 - 145 * f) + ",62%,52%)"; }
  function rings(ls) {
    var t = now(), rows = ls.map(function (l) { var tt = touch(l); return {l: l, tt: tt, d: tt ? Math.max(0, Math.floor((t - tt) / DAY)) : null}; })
      .sort(function (a, b) { return (a.d == null) - (b.d == null) || (b.d || 0) - (a.d || 0); }).slice(0, 14);
    return h("div", {class: "ld-rings"}, h("div", {class: "ld-rh"}, h("span", {class: "ld-lab"}, "Days since last contact"),
      h("span", {class: "ld-key", "aria-hidden": "true"}, h("small", null, "fresh"), h("i"), h("small", null, "stale"))),
      h("div", {class: "ld-rr"}, rows.map(function (r) {
        var d = r.d, c = d == null ? "var(--muted)" : ringColor(d), pct = d == null ? 0 : Math.max(6, Math.min(100, d / STALE_DAYS * 100)), R = 24, C = 2 * Math.PI * R;
        var svg = sv("svg", {viewBox: "0 0 60 60", width: "60", height: "60", class: "ld-ring", role: "img", "aria-label": r.l.name + ": " + (d == null ? "no touch date" : d + " days since last contact")}, [
          sv("circle", {cx: 30, cy: 30, r: R, class: "ld-rt"}),
          sv("circle", {cx: 30, cy: 30, r: R, class: "ld-rv", style: "stroke:" + c, "stroke-dasharray": (C * pct / 100) + " " + C, transform: "rotate(-90 30 30)"})]);
        return h("div", {class: "ld-rg", title: r.l.name + (r.tt ? " · last contact " + etDay(r.tt) : " · no touch date")},
          h("div", {class: "ld-rw"}, svg, h("b", {style: "color:" + c}, d == null ? "n/a" : String(d))),
          h("span", null, r.l.name));
      })));
  }
  function pips(n, cls) { var a = []; for (var i = 0; i < Math.min(n, 14); i++) a.push(h("i", {class: cls})); return h("div", {class: "ld-pips"}, a); }
  function track(l) {
    return h("div", {class: "ld-track", role: "img", "aria-label": "Stage: " + STAGES[l.stageIx]}, STAGES.map(function (s, i) {
      return h("div", {class: i < l.stageIx ? "past" : i === l.stageIx ? "now" : ""}, h("i"), h("span", null, s));
    }));
  }
  function meter(l) {
    var goal = l.who === "first" ? FIRST_GOAL_MIN * 60000 : STALE_H * HOUR;
    var pct = l.age == null ? 0 : Math.min(100, l.age / goal * 100);
    return h("div", {class: "ld-meter" + (pct >= 100 ? " over" : pct >= 60 ? " warn" : ""), title: l.who === "first" ? "Goal: first reply within " + FIRST_GOAL_MIN / 60 + " hours" : "Marker: " + STALE_H + " hours without a move"},
      h("u", {style: "width:" + pct + "%"}));
  }

  function card(l) {
    var wait = l.age == null ? "Not available yet" : span(l.age);
    var verb = l.who === "first" ? "Waiting for your first reply" : l.who === "you" ? "You owe the next move" : l.who === "client" ? "Waiting on them" : "Owner not set";
    return h("div", {class: "ld-card " + l.who + (l.late ? " late" : "")},
      h("div", {class: "ld-ct"}, h("b", null, l.name), l.source ? h("span", {class: "ld-src"}, noEmoji(l.source)) : null),
      l.event ? h("div", {class: "ld-ev"}, noEmoji(l.event)) : null,
      h("div", {class: "ld-wait"}, h("span", null, verb), h("b", null, wait)),
      meter(l),
      h("div", {class: "ld-times"},
        l.received ? h("span", null, "Came in ", etDay(l.received) + " " + etTime(l.received)) : null,
        l.firstReply ? h("span", null, "Replied ", etTime(l.firstReply), l.replyMin != null ? " (" + span(l.replyMin * 60000) + ")" : "") : null,
        !l.received && l.last ? h("span", null, "Last contact ", etDay(l.last)) : null),
      track(l),
      l.next.length ? h("div", {class: "ld-next"}, h("small", null, "Next"), l.next.map(function (t) { return h("span", null, noEmoji(t)); })) : null);
  }

  function top(S) {
    var med = S.med, medPct = med == null ? 0 : Math.min(100, med / FIRST_GOAL_MIN * 100);
    var o = S.oldest;
    return h("div", {class: "ld-top"},
      h("div", {class: "ld-tile"}, h("span", {class: "ld-lab"}, "Open leads"), pips(S.total, "n"), h("small", null, S.total ? S.total + (S.total === 1 ? " lead in play" : " leads in play") : "None open")),
      h("div", {class: "ld-tile" + (S.by.first.length ? " bad" : "")}, h("span", {class: "ld-lab"}, "Needs a first reply"),
        S.by.first.length ? pips(S.by.first.length, "bad") : h("em", null, "Everyone has an answer"), S.by.first.length ? h("small", null, S.by.first.length + (S.by.first.length === 1 ? " inquiry unanswered" : " inquiries unanswered")) : null),
      h("div", {class: "ld-tile" + (S.by.you.length ? " warn" : "")}, h("span", {class: "ld-lab"}, "Waiting on you"),
        S.by.you.length ? pips(S.by.you.length, "warn") : h("em", null, "Nothing owed"), S.by.you.length ? h("small", null, S.by.you.length + " to move") : null),
      h("div", {class: "ld-tile"}, h("span", {class: "ld-lab"}, "Waiting on client"), S.by.client.length ? pips(S.by.client.length, "n") : h("em", null, "None"), S.by.client.length ? h("small", null, S.by.client.length + " with them") : null),
      h("div", {class: "ld-tile ld-hero"}, ring(med == null ? 0 : 100 - medPct, med == null ? "n" : med <= FIRST_GOAL_MIN ? "good" : "bad", "Median first reply"),
        h("div", null, h("b", null, med == null ? "Not available yet" : span(med * 60000)), h("span", null, med == null ? "No replies timed yet" : "median first reply, goal under " + FIRST_GOAL_MIN / 60 + " h"))),
      o ? h("div", {class: "ld-tile ld-old"}, h("span", {class: "ld-lab"}, "Longest wait"), h("b", null, o.name), h("small", null, span(o.age) + " since " + ({first: "it came in", you: "your last move", client: "your last reply", other: "the last contact"})[o.who]))
        : h("div", {class: "ld-tile ld-old"}, h("span", {class: "ld-lab"}, "Longest wait"), h("em", null, "Nothing waiting")));
  }

  function board(ls, S) {
    return h("div", {class: "ld-board"}, LANES.map(function (L) {
      var rows = S.by[L.k].slice().sort(function (a, b) { return (b.age || 0) - (a.age || 0); });
      if (L.k === "other" && !rows.length) return null;
      return h("section", {class: "ld-lane " + L.k},
        h("div", {class: "ld-lh"}, h("i", {class: "ld-ld"}), h("div", null, h("h3", null, L.title), h("small", null, L.sub)), h("span", {class: "ld-lc"}, String(rows.length))),
        h("div", {class: "ld-lb"}, rows.length ? rows.map(card) : h("div", {class: "ld-empty"}, L.k === "first" ? "Every inquiry has a reply" : L.k === "you" ? "Nothing waiting on you" : "Nothing waiting on a client")));
    }));
  }

  function paint() {
    if (!root) return;
    var body = root.querySelector(".ld-body"); body.textContent = "";
    var ls = leads(API), S = stats(ls);
    if (!ls.length) { body.appendChild(h("div", {class: "ld-empty big"}, "No open leads. Luna's hourly lead check fills this page from Nurturing and Inquiry rows.")); return; }
    add(body, [rings(ls), top(S), board(ls, S)]);
    var st = root.querySelector(".ld-stamp"); if (st) st.textContent = "Updated " + etTime(now()) + " ET";
  }

  CC.views.Leads = function (api) {
    API = api;
    root = h("div", {class: "ld"},
      h("div", {class: "hp-head"},
        h("div", {class: "ld-sub crumb-left"}, "Business · fed by Luna's inquiry ingest and lead check"),
        h("span", {class: "ld-stamp"}),
        CC.crm && api.go ? h("button", {type: "button", class: "hp-next", onclick: function () { api.go("business"); }}, "Back to Business") : null),
      h("div", {class: "ld-body"}));
    paint();
    clearInterval(timer);
    timer = setInterval(function () { if (!root || !root.isConnected) { clearInterval(timer); timer = null; return; } paint(); }, 60000);
    return root;
  };
  CC.leads = {count: function (api) { API = API || api; return leads(api).length; }, list: leads};
})();
