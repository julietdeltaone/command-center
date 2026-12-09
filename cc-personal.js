/* Command Center: Personal information widgets, Subscriptions and Business Expenses views. Dec 9 2026.

   JD (Dec 9): not everything has to be a table. Reminders, Network, Location, Device, Alarms and Events become
   widgets on one "At a glance" tab. Subscriptions stays a table but gets category, a frequency view, colour and
   readable amounts. Business Expenses (moved from Personal to Business) shows profit-and-loss style widgets above
   its rows. Every view only READS sheets at run time through the hub reader; no data is stored in this repo.

   Hooks: cc-categories.js infoPage calls CC.persWidgets[name](wrap, cache, api, tabDef) for tabs with render.
   Sheets: Personal Data (PERS), Subscriptions (SUBS), Business Expenses (BEXP). */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}};
  CC.persWidgets = CC.persWidgets || {};
  var PERS = "1-eIlVRMm5-U5PvNhKPKGgltYvLHaqmQpcuo6pGHyJK8";
  var BEXP = "1K7cbAiKJXZST-dWqTFbDI6BQ4-L-31GnhY-wY4eQoAM";
  var DAY = 86400000, HR = 3600000;

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else el.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
  }
  var NS = "http://www.w3.org/2000/svg";
  function sv(tag, attrs, kids) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function noEmoji(s) { return String(s == null ? "" : s).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ""); }
  function num(v) {
    var s = String(v == null ? "" : v).trim(); if (!s) return null;
    var neg = /^\(.*\)$/.test(s) || /\(\s*[\d,.]+\s*\)/.test(s) || /^-/.test(s.replace(/[$\s]/g, ""));
    var n = parseFloat(s.replace(/[^0-9.]/g, "")); if (isNaN(n)) return null; return neg ? -n : n;
  }
  function money(n, dec) { if (n == null) return ""; var a = Math.abs(n), t = a.toLocaleString("en-US", {minimumFractionDigits: dec == null ? (a % 1 ? 2 : 0) : dec, maximumFractionDigits: dec == null ? 2 : dec}); return (n < 0 ? "-$" : "$") + t; }
  function colIdx(header, name) {
    var H = (header || []).map(function (x) { return String(x || "").trim().toLowerCase(); });
    return H.indexOf(String(name).toLowerCase());
  }
  function loading(wrap, txt) { wrap.appendChild(h("div", {class: "cat-loading"}, h("div", {class: "cat-spinner"}), txt || "Reading...")); }
  function ring(pct, label, cls, size) {
    var s = size || 84, r = s / 2 - 7, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
    return h("div", {class: "pw-ring " + (cls || ""), style: "width:" + s + "px;height:" + s + "px"},
      sv("svg", {viewBox: "0 0 " + s + " " + s, width: s, height: s}, [
        sv("circle", {cx: s / 2, cy: s / 2, r: r, class: "pw-rt"}),
        sv("circle", {cx: s / 2, cy: s / 2, r: r, class: "pw-rv", "stroke-dasharray": (c * p) + " " + c, transform: "rotate(-90 " + s / 2 + " " + s / 2 + ")"})]),
      h("b", null, label));
  }
  function card(title, sub, body, cls) {
    return h("section", {class: "pw-card " + (cls || "")},
      h("div", {class: "pw-h"}, h("h3", null, title), sub ? h("span", null, sub) : null), h("div", {class: "pw-b"}, body));
  }
  function bars(vals, opts) {
    opts = opts || {};
    var max = Math.max.apply(null, vals.map(function (v) { return v.v; }).concat([1]));
    return h("div", {class: "pw-bars", style: "height:" + (opts.height || 70) + "px"}, vals.map(function (v, i) {
      return h("i", {class: (v.cls || "") + (i === vals.length - 1 && opts.last ? " now" : ""), title: v.t || "", style: "height:" + Math.max(4, Math.round(100 * v.v / max)) + "%"});
    }));
  }
  function spark(vals, w, hgt) {
    if (vals.length < 2) return h("div");
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), rg = mx - mn || 1, pts = vals.map(function (v, i) {
      return (i * (w - 4) / (vals.length - 1) + 2).toFixed(1) + "," + (hgt - 3 - (v - mn) / rg * (hgt - 6)).toFixed(1);
    });
    return sv("svg", {viewBox: "0 0 " + w + " " + hgt, width: "100%", height: hgt, preserveAspectRatio: "none", class: "pw-spark"}, [sv("polyline", {points: pts.join(" "), fill: "none"})]);
  }
  function ts(v) { var t = Date.parse(String(v || "").replace(" at ", " ")); return isNaN(t) ? null : t; }
  function table(header, rows) {
    return h("table", {class: "pw-t"}, h("thead", null, h("tr", null, header.map(function (x) { return h("th", null, x); }))),
      h("tbody", null, rows.map(function (r) { return h("tr", {class: r.cls || ""}, r.cells.map(function (c) { return h("td", null, c); })); })));
  }

  /* ───────────── At a glance ───────────── */
  var GL = null;
  var G_TABS = {reminders: "625820211", network: "1229749398", location: "689801000", device: "2013735349", alarms: "98513294", events: "1828407225"};
  CC.persWidgets.glance = function (wrap, cache, api) {
    function paint() {
      var done = Object.keys(G_TABS).every(function (k) { return GL[k].rows || GL[k].err; });
      wrap.innerHTML = "";
      if (!done) { loading(wrap, "Reading phone data..."); return; }
      wrap.appendChild(glanceBody());
    }
    if (!GL) { GL = {}; Object.keys(G_TABS).forEach(function (k) { GL[k] = {rows: null, header: null, err: null}; }); }
    paint();
    Object.keys(G_TABS).forEach(function (k) {
      if (!GL[k].rows && !GL[k].err && !GL[k].asked) {
        GL[k].asked = true;
        if (CC.loadSheet) CC.loadSheet(PERS, G_TABS[k], api, GL[k], function () { if (wrap.isConnected) paint(); }, 1500, k);
        else GL[k].err = "Sheet reader not loaded";
      }
    });
  };
  function recs(k) {
    var c = GL[k]; if (!c.rows) return [];
    var H = c.header.map(function (x) { return String(x || "").trim(); });
    return c.rows.map(function (r) { var o = {}; H.forEach(function (n, i) { if (n) o[n] = r[i] == null ? "" : r[i]; }); return o; })
      .filter(function (o) { return Object.keys(o).some(function (n) { return String(o[n]).trim() !== ""; }); });
  }
  function lastN(arr, n) { return arr.slice(Math.max(0, arr.length - n)); }
  function sortedByTime(arr, key) { return arr.map(function (o) { return {o: o, t: ts(o[key])}; }).filter(function (x) { return x.t != null; }).sort(function (a, b) { return a.t - b.t; }); }

  function glanceBody() {
    var grid = h("div", {class: "pw-grid"}), now = Date.now();

    /* Reminders: open count per day, last 14 days. */
    var rem = recs("reminders").map(function (o) { return {t: ts(o.date), v: num(o.open_reminders)}; }).filter(function (x) { return x.t != null && x.v != null; }).sort(function (a, b) { return a.t - b.t; });
    var remL = lastN(rem, 14), cur = remL.length ? remL[remL.length - 1].v : null;
    grid.appendChild(card("Reminders", remL.length ? "open each day, last " + remL.length + " days" : "", remL.length ? [
      h("div", {class: "pw-row"}, ring(Math.min(1, (cur || 0) / Math.max(5, Math.max.apply(null, remL.map(function (x) { return x.v; })))), String(cur), cur > 4 ? "warn" : "good", 92),
        h("div", {class: "pw-grow"}, bars(remL.map(function (x) { return {v: x.v + 0.4, t: new Date(x.t).toLocaleDateString("en-US", {month: "short", day: "numeric"}) + ": " + x.v}; }), {last: true, height: 64}),
          h("div", {class: "pw-axis"}, h("span", null, new Date(remL[0].t).toLocaleDateString("en-US", {month: "short", day: "numeric"})), h("span", null, "open now")))
      )] : h("div", {class: "pw-empty"}, "No reminder counts yet.")));

    /* Network: share of readings on Wi-Fi, last 7 days, plus the recent strip. */
    var net = sortedByTime(recs("network"), "slot_time"), n7 = net.filter(function (x) { return x.t > now - 7 * DAY; });
    var on = n7.filter(function (x) { return String(x.o.wifi_connected).toLowerCase() === "yes"; }).length;
    var carrier = ""; var ssid = "";
    net.slice().reverse().some(function (x) { if (!carrier && String(x.o.cellular_carrier).trim()) carrier = noEmoji(x.o.cellular_carrier); if (!ssid && String(x.o.wifi_network_name).trim()) ssid = noEmoji(x.o.wifi_network_name); return carrier && ssid; });
    var strip = lastN(net, 48);
    grid.appendChild(card("Network", "last 7 days", net.length ? [
      h("div", {class: "pw-row"}, ring(n7.length ? on / n7.length : 0, n7.length ? Math.round(100 * on / n7.length) + "%" : "-", "", 92),
        h("div", {class: "pw-grow"}, h("div", {class: "pw-lab"}, "readings on Wi-Fi"),
          h("div", {class: "pw-strip"}, strip.map(function (x) { return h("i", {class: String(x.o.wifi_connected).toLowerCase() === "yes" ? "on" : "off", title: new Date(x.t).toLocaleString()}); })),
          h("div", {class: "pw-chips"}, ssid ? h("span", {class: "pw-chip"}, ssid) : null, carrier ? h("span", {class: "pw-chip"}, carrier) : null)))
    ] : h("div", {class: "pw-empty"}, "No network readings.")));

    /* Location: home versus away, last 7 days. Place names are not drawn; only the split. */
    var loc = sortedByTime(recs("location"), "slot_time").filter(function (x) { return x.t > now - 7 * DAY && String(x.o.place).trim() !== ""; });
    var home = loc.filter(function (x) { return /home/i.test(String(x.o.place)); }).length;
    var lastLoc = loc.length ? loc[loc.length - 1].o : null;
    grid.appendChild(card("Home or away", "last 7 days", loc.length ? [
      h("div", {class: "pw-row"}, ring(home / loc.length, Math.round(100 * home / loc.length) + "%", "good", 92),
        h("div", {class: "pw-grow"}, h("div", {class: "pw-lab"}, "of readings at home"),
          h("div", {class: "pw-strip"}, lastN(loc, 48).map(function (x) { return h("i", {class: /home/i.test(String(x.o.place)) ? "on" : "away", title: new Date(x.t).toLocaleString()}); })),
          h("div", {class: "pw-chips"}, h("span", {class: "pw-chip " + (/home/i.test(String(lastLoc.place)) ? "g" : "a")}, /home/i.test(String(lastLoc.place)) ? "Home now" : "Away now"),
            String(lastLoc.focus_on).toLowerCase() === "on" ? h("span", {class: "pw-chip"}, "Focus on") : null)))
    ] : h("div", {class: "pw-empty"}, "No place readings in the last 7 days.")));

    /* Phone battery. */
    var dev = sortedByTime(recs("device"), "slot_time"), bat = dev.map(function (x) { return {t: x.t, v: num(x.o.battery_level), ch: String(x.o.charging_status).toLowerCase() === "yes"}; }).filter(function (x) { return x.v != null; });
    var b24 = bat.filter(function (x) { return x.t > now - 2 * DAY; }), bl = bat.length ? bat[bat.length - 1] : null;
    grid.appendChild(card("Phone battery", "last 2 days", bl ? [
      h("div", {class: "pw-row"}, ring(bl.v / 100, bl.v + "%", bl.v < 20 ? "bad" : bl.v < 40 ? "warn" : "good", 92),
        h("div", {class: "pw-grow"}, spark(b24.map(function (x) { return x.v; }), 220, 54),
          h("div", {class: "pw-chips"}, h("span", {class: "pw-chip " + (bl.ch ? "g" : "")}, bl.ch ? "Charging" : "On battery"), h("span", {class: "pw-chip"}, "read " + ago(bl.t)))))
    ] : h("div", {class: "pw-empty"}, "No battery readings.")));

    /* Alarms: newest snapshot. */
    var al = recs("alarms"), alT = sortedByTime(al, "slot_time"), newest = alT.length ? alT[alT.length - 1].t : null;
    var snap = alT.filter(function (x) { return x.t === newest; }).map(function (x) { return x.o; });
    var alOn = snap.filter(function (o) { return /^y/i.test(String(o.enabled)); }), alOff = snap.length - alOn.length;
    grid.appendChild(card("Alarms", snap.length ? alOn.length + " on, " + alOff + " off" : "", snap.length ? [
      alOn.length ? h("div", {class: "pw-alarms"}, alOn.map(function (o) { return h("span", {class: "pw-alarm"}, h("b", null, fixTime(o.time)), h("small", null, noEmoji(o.label))); })) : h("div", {class: "pw-empty"}, "Every alarm is off."),
      alOff ? h("div", {class: "pw-note"}, alOff + " more saved but switched off") : null
    ] : h("div", {class: "pw-empty"}, "No alarms."), "pw-wide"));

    /* Upcoming: newest snapshot, next six, as calendar pages. */
    var ev = recs("events"), evT = sortedByTime(ev, "slot_time"), newestE = evT.length ? evT[evT.length - 1].t : null;
    var ups = evT.filter(function (x) { return x.t === newestE; }).map(function (x) { return {t: ts(x.o.start_time), title: noEmoji(x.o.event_title)}; })
      .filter(function (x) { return x.t != null && x.t > now - 3 * HR; }).sort(function (a, b) { return a.t - b.t; }).slice(0, 6);
    grid.appendChild(card("Upcoming", ups.length ? "next " + ups.length : "", ups.length ? h("div", {class: "pw-ups"}, ups.map(function (x) {
      var d = new Date(x.t), days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate())) / DAY);
      return h("div", {class: "pw-up"}, h("div", {class: "pw-cal"}, h("small", null, d.toLocaleDateString("en-US", {month: "short"})), h("b", null, d.getDate())),
        h("div", {class: "pw-grow"}, h("div", {class: "pw-ut"}, x.title), h("div", {class: "pw-us"}, d.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"}))),
        h("span", {class: "pw-chip " + (days <= 0 ? "a" : "")}, days <= 0 ? "today" : days === 1 ? "tomorrow" : "in " + days + " days"));
    })) : h("div", {class: "pw-empty"}, "Nothing coming up in the last snapshot."), "pw-wide"));

    return h("div", {class: "pw"}, grid);
  }
  function ago(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? "now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; }
  function fixTime(v) { var m = /^(\d{1,2}):(\d{1,2})$/.exec(String(v || "").trim()); return m ? m[1] + ":" + (m[2].length < 2 ? "0" + m[2] : m[2]) : String(v || ""); }

  /* ───────────── Subscriptions ───────────── */
  var CAT = [
    ["Business", /squarespace|adobe|soundstripe|business/i, "#7aa7ff"],
    ["Car", /tesla/i, "#ff6b6b"],
    ["Storage", /google one|icloud|storage/i, "#2ee6a6"],
    ["AI and software", /chatgpt|claude|elevenlabs|openai/i, "#b58cff"],
    ["Protection", /applecare|warranty|insurance/i, "#ffb000"],
    ["Media", /youtube|apple tv|apple music|snapchat|spotify|netflix/i, "#ff7ac8"],
    ["Apps and tools", /vsco|fitnotes|flightradar|scanner|weather|apple /i, "#4fd1e8"],
    ["Shopping", /walmart|amazon/i, "#9bd16b"]
  ];
  function catOf(name, notes) {
    var s = name + " " + notes;
    for (var i = 0; i < CAT.length; i++) if (CAT[i][1].test(name)) return CAT[i];
    for (var j = 0; j < CAT.length; j++) if (CAT[j][1].test(s)) return CAT[j];
    return ["Other", null, "#8a93a6"];
  }
  var SUB = {view: "category", status: "active", sortKey: null, sortDir: 1};
  function nextCharge(r, now) {
    var d = ts(r.date); if (/^month/i.test(r.freq)) {
      var day = parseInt(String(r.monthly), 10) || (d != null ? new Date(d).getDate() : null); if (!day) return null;
      var n = new Date(now); var t = new Date(n.getFullYear(), n.getMonth(), day, 12).getTime(); if (t < now - HR * 12) t = new Date(n.getFullYear(), n.getMonth() + 1, day, 12).getTime(); return t;
    }
    if (d == null) return null; var x = new Date(d); while (x.getTime() < now - HR * 12) x.setFullYear(x.getFullYear() + 1); return x.getTime();
  }
  CC.persWidgets.subs = function (wrap, cache) {
    wrap.innerHTML = "";
    if (cache.err) { wrap.appendChild(h("div", {class: "ov-empty"}, cache.err)); return; }
    if (!cache.rows) { loading(wrap, "Reading subscriptions..."); return; }
    var H = cache.header, iS = colIdx(H, "service"), iA = colIdx(H, "charge amount $"), iD = colIdx(H, "date"), iC = colIdx(H, "cards"), iF = colIdx(H, "frequency"), iSt = colIdx(H, "status"), iN = colIdx(H, "notes"), iM = colIdx(H, "monthly date");
    var now = Date.now();
    var all = cache.rows.filter(function (r) { return String(r[iS] || "").trim(); }).map(function (r) {
      var o = {name: noEmoji(String(r[iS]).trim()), amt: num(r[iA]) || 0, date: r[iD], card: noEmoji(String(r[iC] || "").trim()), freq: String(r[iF] || "").trim(), active: /^active/i.test(String(r[iSt] || "")), status: String(r[iSt] || "").trim(), notes: noEmoji(String(r[iN] || "").replace(/\s+/g, " ").trim()), monthly: r[iM]};
      var mo = /^month/i.test(o.freq) ? o.amt : /^(annual|year)/i.test(o.freq) ? o.amt / 12 : o.amt; o.mo = mo; o.cat = catOf(o.name, o.notes); o.next = nextCharge(o, now); return o;
    });
    var shown = all.filter(function (o) { return SUB.status === "all" || o.active; });
    var act = all.filter(function (o) { return o.active; }), moTot = act.reduce(function (s, o) { return s + o.mo; }, 0);
    var page = h("div", {class: "pw"});
    var repaint = function () { CC.persWidgets.subs(wrap, cache); };

    /* top strip: monthly cost, share by category as one bar, renewals soon */
    var byCat = {}; act.forEach(function (o) { var k = o.cat[0]; (byCat[k] = byCat[k] || {mo: 0, col: o.cat[2], n: 0}); byCat[k].mo += o.mo; byCat[k].n++; });
    var cats = Object.keys(byCat).sort(function (a, b) { return byCat[b].mo - byCat[a].mo; });
    var soon = act.filter(function (o) { return o.next != null && o.next - now < 31 * DAY && o.amt > 0; }).sort(function (a, b) { return a.next - b.next; });
    page.appendChild(h("div", {class: "pw-subtop"},
      h("div", {class: "pw-kpi"}, h("small", null, "Every month"), h("b", null, money(moTot, 2)), h("small", null, money(moTot * 12, 0) + " a year across " + act.length + " active")),
      h("div", {class: "pw-share"}, h("small", null, "Where the money goes (monthly)"),
        h("div", {class: "pw-stack"}, cats.map(function (k) { return h("i", {style: "flex:" + byCat[k].mo + ";background:" + byCat[k].col, title: k + " " + money(byCat[k].mo, 2) + "/mo"}); })),
        h("div", {class: "pw-legend"}, cats.map(function (k) { return h("span", null, h("i", {style: "background:" + byCat[k].col}), k + " " + money(byCat[k].mo, 2)); }))),
      h("div", {class: "pw-kpi"}, h("small", null, "Next 30 days"), h("b", null, soon.length + " charges"), h("small", null, soon.length ? "next: " + soon[0].name + ", " + new Date(soon[0].next).toLocaleDateString("en-US", {month: "short", day: "numeric"}) : "none due"))));

    /* controls */
    function seg(opts, cur, set) { return h("div", {class: "pw-seg"}, opts.map(function (o) { return h("button", {type: "button", class: cur === o[0] ? "on" : "", onclick: function () { set(o[0]); repaint(); }}, o[1]); })); }
    page.appendChild(h("div", {class: "pw-ctl"}, seg([["category", "By category"], ["frequency", "By frequency"], ["all", "All, sortable"]], SUB.view, function (v) { SUB.view = v; }),
      seg([["active", "Active"], ["all", "Active and ended"]], SUB.status, function (v) { SUB.status = v; })));

    function row(o) {
      return {cls: (o.active ? "" : "off"), color: o.cat[2], cells: [
        h("span", {class: "pw-dot", style: "background:" + o.cat[2]}), h("div", null, h("b", null, o.name), o.notes ? h("small", null, o.notes) : null),
        h("span", {class: "pw-tag", style: "border-color:" + o.cat[2] + ";color:" + o.cat[2]}, o.cat[0]),
        h("div", {class: "pw-amt"}, h("b", null, money(o.amt, 2)), h("small", null, (/^month/i.test(o.freq) ? "a month" : /^(annual|year)/i.test(o.freq) ? "a year, " + money(o.mo, 2) + "/mo" : o.freq))),
        h("span", {class: "pw-tag fr " + (/^month/i.test(o.freq) ? "m" : "a")}, o.freq || "-"),
        o.active ? (o.next != null ? h("div", null, h("b", null, new Date(o.next).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"})), h("small", null, relDays(o.next, now))) : "-") : h("small", null, o.status || "Ended"),
        h("small", null, o.card.replace(/^Chase /, "").replace(/\s*\(?\d{4}\)?$/, function (m) { return " " + m.trim(); }))]};
    }
    var HEAD = ["", "Service", "Category", "Charge", "Frequency", "Next charge", "Card"];
    function tbl(list) { var t = table(HEAD, list.map(row)); t.classList.add("subs"); Array.prototype.forEach.call(t.querySelectorAll("tbody tr"), function (tr, i) { tr.style.setProperty("--rc", list[i].cat[2]); }); return t; }

    if (SUB.view === "category") {
      cats.concat(Object.keys(byCat).length ? [] : []);
      var order = {}; shown.forEach(function (o) { var k = o.cat[0]; (order[k] = order[k] || []).push(o); });
      Object.keys(order).sort(function (a, b) { return order[b].reduce(function (s, o) { return s + o.mo; }, 0) - order[a].reduce(function (s, o) { return s + o.mo; }, 0); }).forEach(function (k) {
        var list = order[k].sort(function (a, b) { return b.mo - a.mo; });
        page.appendChild(h("div", {class: "pw-group"}, h("div", {class: "pw-gh"}, h("i", {style: "background:" + list[0].cat[2]}), h("b", null, k), h("span", null, money(list.filter(function (o) { return o.active; }).reduce(function (s, o) { return s + o.mo; }, 0), 2) + " a month")), tbl(list)));
      });
    } else if (SUB.view === "frequency") {
      [["Monthly", /^month/i], ["Annual", /^(annual|year)/i]].forEach(function (g) {
        var list = shown.filter(function (o) { return g[1].test(o.freq); }).sort(function (a, b) { return (a.next || 9e15) - (b.next || 9e15); });
        if (!list.length) return;
        var sum = list.filter(function (o) { return o.active; }).reduce(function (s, o) { return s + o.amt; }, 0);
        page.appendChild(h("div", {class: "pw-group"}, h("div", {class: "pw-gh"}, h("i", {style: "background:" + (g[0] === "Monthly" ? "#7aa7ff" : "#ffb000")}), h("b", null, g[0]), h("span", null, money(sum, 2) + (g[0] === "Monthly" ? " each month" : " in a year, in renewal order"))), tbl(list)));
      });
    } else {
      var list = shown.slice(), key = SUB.sortKey;
      if (key) list.sort(function (a, b) { var x = key === "amt" ? a.amt : key === "next" ? (a.next || 9e15) : key === "name" ? a.name.toLowerCase() : key === "cat" ? a.cat[0] : a.freq; var y = key === "amt" ? b.amt : key === "next" ? (b.next || 9e15) : key === "name" ? b.name.toLowerCase() : key === "cat" ? b.cat[0] : b.freq; return (x < y ? -1 : x > y ? 1 : 0) * SUB.sortDir; });
      else list.sort(function (a, b) { return b.mo - a.mo; });
      var t = tbl(list), keys = [null, "name", "cat", "amt", "freq", "next", null];
      Array.prototype.forEach.call(t.querySelectorAll("th"), function (th, i) { if (!keys[i]) return; th.classList.add("sortable"); th.addEventListener("click", function () { if (SUB.sortKey === keys[i]) SUB.sortDir *= -1; else { SUB.sortKey = keys[i]; SUB.sortDir = keys[i] === "amt" ? -1 : 1; } repaint(); }); if (SUB.sortKey === keys[i]) th.classList.add(SUB.sortDir > 0 ? "asc" : "desc"); });
      page.appendChild(h("div", {class: "pw-group"}, t));
    }
    page.appendChild(h("div", {class: "pw-note"}, "Next charge is worked out from the last charge date and the frequency. Categories are assigned by service name, since the sheet has no category column."));
    wrap.appendChild(page);
  };
  function relDays(t, now) { var d = Math.round((t - now) / DAY); return d <= 0 ? "today" : d === 1 ? "tomorrow" : "in " + d + " days"; }

  /* ───────────── Business Expenses ───────────── */
  var BX = {all: false};
  var BXCOL = {"Audio": "#b58cff", "Camera/Lens": "#7aa7ff", "Cases/Bags": "#8a93a6", "Credentials/Legal": "#ffb000", "Drone": "#4fd1e8", "Filters/Optics": "#9bd16b", "Insurance/Warranty": "#ff6b6b", "Marketing/Branding": "#ff7ac8", "Monitors/Capture": "#2ee6a6", "Power/Batteries": "#ffd166", "Rigging/Support": "#c0a080", "Software/Subscriptions": "#6c8cff", "Stabilization / Slider": "#e08cff", "Storage Drive": "#5fc9a9", "Storage Media": "#7fb7e6"};
  function bxRows(cache) {
    return (cache.rows || []).filter(function (r) { return /^\d{2}\/\d{2}\/\d{4}$/.test(String(r[0] || "").trim()); }).map(function (r) {
      var p = String(r[0]).trim().split("/");
      return {t: new Date(+p[2], +p[0] - 1, +p[1], 12).getTime(), year: +p[2], vendor: noEmoji(r[1]), what: noEmoji(r[2]), cat: String(r[4] || "").trim(), type: String(r[5] || "").trim(), amt: num(r[6]) || 0, ref: noEmoji(r[8])};
    });
  }
  CC.persWidgets.bexp = function (wrap, cache) {
    wrap.innerHTML = "";
    if (cache.err) { wrap.appendChild(h("div", {class: "ov-empty"}, cache.err)); return; }
    if (!cache.rows) { loading(wrap, "Reading business expenses..."); return; }
    var rows = bxRows(cache), repaint = function () { CC.persWidgets.bexp(wrap, cache); };
    if (!rows.length) { wrap.appendChild(h("div", {class: "ov-empty"}, "No expense rows found.")); return; }
    var net = rows.reduce(function (s, r) { return s + r.amt; }, 0), yrs = {}, cats = {};
    rows.forEach(function (r) { yrs[r.year] = (yrs[r.year] || 0) + r.amt; cats[r.cat] = (cats[r.cat] || 0) + r.amt; });
    var thisY = new Date().getFullYear(), yKeys = []; for (var y = Math.min.apply(null, Object.keys(yrs).map(Number)); y <= thisY; y++) yKeys.push(y);
    var newest = rows.slice().sort(function (a, b) { return b.t - a.t; })[0], ageD = Math.round((Date.now() - newest.t) / DAY);
    var page = h("div", {class: "pw"});
    page.appendChild(h("div", {class: "pw-subtop"},
      h("div", {class: "pw-kpi"}, h("small", null, "Net expenses, all years"), h("b", null, money(net, 2)), h("small", null, rows.length + " rows, refunds included")),
      card("By year", "net spend", h("div", null, h("div", {class: "pw-bars tall"}, yKeys.map(function (y) { var v = Math.max(0, yrs[y] || 0), mx = Math.max.apply(null, yKeys.map(function (k) { return yrs[k] || 0; })); return h("i", {class: y === thisY ? "now" : "", style: "height:" + Math.max(3, Math.round(100 * v / mx)) + "%", title: y + ": " + money(yrs[y] || 0, 2)}); })),
        h("div", {class: "pw-axis"}, h("span", null, yKeys[0]), h("span", null, yKeys[yKeys.length - 1]))), "pw-flat"),
      h("div", {class: "pw-kpi " + (ageD > 60 ? "warn" : "")}, h("small", null, "Newest expense on file"), h("b", null, new Date(newest.t).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"})), h("small", null, ageD + " days ago. Is the ledger current? See Needs Review."))));
    var ck = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; }), cmax = Math.max.apply(null, ck.map(function (k) { return Math.abs(cats[k]); }));
    page.appendChild(card("By category", "net spend, largest first", h("div", {class: "pw-cats"}, ck.map(function (k) {
      return h("div", {class: "pw-cat"}, h("span", null, k), h("div", null, h("i", {style: "width:" + Math.max(2, Math.round(100 * Math.max(0, cats[k]) / cmax)) + "%;background:" + (BXCOL[k] || "#8a93a6")})), h("b", null, money(cats[k], 0)));
    })), "pw-flat"));
    var list = rows.slice().sort(function (a, b) { return b.t - a.t; }), cut = BX.all ? list : list.slice(0, 15);
    var t = table(["Date", "Vendor", "What", "Category", "Amount"], cut.map(function (r) {
      return {cls: (r.amt < 0 ? "refund " : "") + (/recurring/i.test(r.type) ? "recur" : ""), cells: [new Date(r.t).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}), r.vendor, h("div", null, r.what, r.ref ? h("small", null, r.ref) : null), h("span", {class: "pw-tag", style: "border-color:" + (BXCOL[r.cat] || "#8a93a6") + ";color:" + (BXCOL[r.cat] || "#8a93a6")}, r.cat), h("b", {class: "pw-num " + (r.amt < 0 ? "neg" : "")}, money(r.amt, 2))]};
    }));
    t.classList.add("bx");
    page.appendChild(h("div", {class: "pw-group"}, h("div", {class: "pw-gh"}, h("b", null, BX.all ? "Every expense" : "Newest 15"), h("button", {type: "button", class: "pw-link", onclick: function () { BX.all = !BX.all; repaint(); }}, BX.all ? "Show newest 15" : "Show all " + rows.length)), t));
    wrap.appendChild(page);
  };
  CC.persWidgets.bneed = function (wrap, cache) {
    wrap.innerHTML = "";
    if (cache.err) { wrap.appendChild(h("div", {class: "ov-empty"}, cache.err)); return; }
    if (!cache.rows) { loading(wrap, "Reading review list..."); return; }
    var items = cache.rows.filter(function (r) { return /^(open|question|done|not an expense)$/i.test(String(r[0] || "").trim()); });
    var open = items.filter(function (r) { return /^(open|question)$/i.test(String(r[0]).trim()); });
    var page = h("div", {class: "pw"}, h("div", {class: "pw-kpi"}, h("small", null, "To check"), h("b", null, open.length + " of " + items.length), h("small", null, "Each one is an expense that probably belongs in the ledger")));
    var g = h("div", {class: "pw-needs"});
    items.forEach(function (r) {
      var st = String(r[0]).trim().toLowerCase();
      g.appendChild(h("div", {class: "pw-need " + (st === "open" ? "open" : st === "question" ? "q" : "done")}, h("span", {class: "pw-chip"}, noEmoji(r[0])), h("div", {class: "pw-grow"}, h("b", null, noEmoji(r[1]) + ": " + noEmoji(r[2])), h("small", null, noEmoji(r[3])), h("small", null, "Where: " + noEmoji(r[4]))), r[5] ? h("div", {class: "pw-num"}, noEmoji(r[5])) : null));
    });
    page.appendChild(g); wrap.appendChild(page);
  };
})();
