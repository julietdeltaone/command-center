/* Health: Food and Weight goal (Dec 1, built from Luna's handoffs muse-msg-432 and 433).
   Reads the private Health Data workbook's Food Log tab through the keyed sheet reader at run time, so no
   food or weight data sits in this public repo. Luna writes the tab as JD sends label photos.
     Food log columns: date, time, item, calories, protein_g, carbs_g, fat_g
     Weight plan block (columns I to K, same tab): label / value / date, for example
       Start weight | 184-186 lb | Nov 30, 2026      Goal weight | 175 lb      Pace | ~1 lb per week
       Target date | ~mid-Feb 2027      Daily calorie budget | 2200      Protein target | 150 g+
     A "Current weight" row (value like "183.4 lb", date in the next cell) moves the weight marker; until
     it exists the card says no weigh-in yet. Blank = no data, never drawn as zero. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  var HD = "1f1EsQ-qwlJ4U_e7Qv77mUuQfaFov4Ye4rquoGlX6k9w", GID = "778824896";
  var C = {rows: null, err: null, loading: false, cbs: []}, ST = {day: null};
  var NS = "http://www.w3.org/2000/svg";
  function h(tag, props) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) { var v = props[k]; if (k === "class") e.className = v; else if (k === "style") e.setAttribute("style", v); else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); });
    Array.prototype.slice.call(arguments, 2).forEach(function add(c) { if (c == null || c === false) return; if (Array.isArray(c)) return c.forEach(add); e.appendChild(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  }
  function s(t, a) { var e = document.createElementNS(NS, t); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function num(v) { if (v == null || v === "") return null; var m = /-?\d[\d,]*\.?\d*/.exec(String(v)); if (!m) return null; var n = parseFloat(m[0].replace(/,/g, "")); return isNaN(n) ? null : n; }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function dayMs(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null; }
  function fmtDay(t) { return new Date(t).toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric", year: "numeric"}); }

  function load(api, cb) {
    if (C.rows || C.err) { cb(); return; } C.cbs.push(cb); if (C.loading) return; C.loading = true;
    var su = sheetsUrl(api), LS = CC.loadStats; if (LS) LS.started++;
    function done() { C.loading = false; if (LS) LS.done++; var q = C.cbs; C.cbs = []; q.forEach(function (f) { try { f(); } catch (e) { console.warn("[food]", e); } }); }
    if (!su) { C.err = "Not connected"; done(); return; }
    fetch(su + (su.indexOf("?") > -1 ? "&" : "?") + "fn=tab&id=" + HD + "&tab=" + GID + "&from=0&n=600").then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.ok === false) throw new Error((j && j.error) || "read failed");
      C.rows = j.rows || []; C.header = j.header || [];
      C.all = [C.header].concat(C.rows);
    }).catch(function (e) { C.err = String(e && e.message || e); }).then(done);
  }
  /* parse the food rows and the plan block out of the raw grid */
  function model() {
    var by = {}, plan = {};
    (C.all || []).forEach(function (r, i) {
      if (i > 0 && dayMs(r[0]) && String(r[2] || "").trim() && !/day total/i.test(r[2])) {
        var k = r[0].slice(0, 10), d = by[k] || (by[k] = {t: dayMs(r[0]), items: [], cal: 0, p: 0, c: 0, f: 0});
        var o = {time: String(r[1] || ""), item: String(r[2]), cal: num(r[3]) || 0, p: num(r[4]) || 0, c: num(r[5]) || 0, f: num(r[6]) || 0};
        d.items.push(o); d.cal += o.cal; d.p += o.p; d.c += o.c; d.f += o.f;
      }
      var lab = String(r[8] || "").trim().toLowerCase(); if (lab && lab !== "weight plan") plan[lab] = {v: String(r[9] || ""), d: String(r[10] || "")};
    });
    return {days: by, plan: plan};
  }
  function card(title, right, body, cls) {
    return h("section", {class: "hc hx " + (cls || "")}, h("div", {class: "hc-h"}, h("h3", null, title), right ? h("span", {class: "hc-r"}, right) : null), h("div", {class: "hc-b"}, body));
  }
  function wait(what) { return h("div", {class: "hc-empty"}, C.err ? "Couldn't read " + what + ": " + C.err : "Reading " + what + "…"); }
  function ring(pct, col, label, sub) {
    var R = 38, L = 2 * Math.PI * R, p = Math.max(0, Math.min(1, pct || 0)), svg = s("svg", {viewBox: "0 0 100 100", class: "fd-ring", "aria-hidden": "true"});
    svg.appendChild(s("circle", {cx: 50, cy: 50, r: R, fill: "none", stroke: col, "stroke-opacity": ".18", "stroke-width": 10}));
    svg.appendChild(s("circle", {cx: 50, cy: 50, r: R, fill: "none", stroke: col, "stroke-width": 10, "stroke-linecap": "round", "stroke-dasharray": (L * p).toFixed(1) + " " + L.toFixed(1), transform: "rotate(-90 50 50)"}));
    return h("div", {class: "fd-ringbox"}, svg, h("div", {class: "fd-ringl"}, h("b", null, label), h("small", null, sub)));
  }
  function meter(pct, col) { return h("em", {class: "hmx-meter", style: "--c:" + col, "aria-hidden": "true"}, h("i", {style: "width:" + Math.round(Math.max(0, Math.min(1, pct)) * 100) + "%"})); }

  function foodCard(api) {
    var body = h("div", {class: "hx-col"}), right = h("span"), el = card("Food", right, body, "fd-card fd-food");
    function paint() {
      body.innerHTML = ""; right.innerHTML = "";
      if (!C.rows) { body.appendChild(wait("the food log")); return; }
      var M = model(), keys = Object.keys(M.days).sort();
      if (!keys.length) { body.appendChild(h("div", {class: "hc-empty"}, "No food logged yet")); return; }
      if (!ST.day || keys.indexOf(ST.day) < 0) ST.day = keys[keys.length - 1];
      var i = keys.indexOf(ST.day), d = M.days[ST.day];
      var budget = num((M.plan["daily calorie budget"] || {}).v) || 2200, ptarget = num((M.plan["protein target"] || {}).v) || 150;
      right.appendChild(h("span", {class: "fd-nav"}, h("button", {type: "button", "aria-label": "Previous day", disabled: i === 0 ? "" : null, onclick: function () { ST.day = keys[i - 1]; paint(); }}, "‹"),
        h("span", null, fmtDay(d.t)), h("button", {type: "button", "aria-label": "Next day", disabled: i === keys.length - 1 ? "" : null, onclick: function () { ST.day = keys[i + 1]; paint(); }}, "›")));
      var left = budget - d.cal, over = left < 0;
      body.appendChild(h("div", {class: "fd-top"},
        ring(d.cal / budget, over ? "var(--red)" : "var(--accent)", Math.round(d.cal).toLocaleString("en-US"), over ? Math.round(-left) + " over budget" : Math.round(left) + " left of " + budget),
        ring(d.p / ptarget, d.p >= ptarget ? "var(--green)" : "var(--amber)", Math.round(d.p) + " g", "protein, goal " + ptarget + " g+"),
        h("div", {class: "fd-macros"},
          [["Carbs", d.c, "#3bdcff"], ["Fat", d.f, "#ff9f5a"]].map(function (m) { return h("div", null, h("span", null, m[0]), h("b", null, Math.round(m[1]) + " g"), meter(Math.min(1, m[1] / 250), m[2])); }),
          h("div", null, h("span", null, "Entries"), h("b", null, String(d.items.length))))));
      body.appendChild(h("div", {class: "fd-log", role: "list"}, d.items.map(function (o) {
        return h("div", {class: "fd-row", role: "listitem"}, h("span", {class: "fd-t"}, o.time.replace("~", "")), h("span", {class: "fd-i", title: o.item}, o.item), h("span", {class: "fd-c"}, Math.round(o.cal) + " cal"), h("span", {class: "fd-p"}, Math.round(o.p) + "g protein"));
      })));
    }
    el._paint = paint; return el;
  }

  function weightCard(api) {
    var body = h("div", {class: "hx-col"}), el = card("Weight goal", null, body, "fd-card fd-wg");
    function paint() {
      body.innerHTML = "";
      if (!C.rows) { body.appendChild(wait("the weight plan")); return; }
      var P = model().plan; if (!P["goal weight"]) { body.appendChild(h("div", {class: "hc-empty"}, "No weight plan in the Food Log tab yet")); return; }
      var st = P["start weight"] || {}, sv = (/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/.exec(st.v) || []), start = sv[1] ? (+sv[1] + +sv[2]) / 2 : num(st.v);
      var goal = num(P["goal weight"].v), pace = num((P.pace || {}).v) || 1, t0 = st.d ? Date.parse(st.d) : null;
      var cw = P["current weight"], cur = cw ? num(cw.v) : null, curT = cw && cw.d ? Date.parse(cw.d) : null;
      var tgtT = null; var td = (P["target date"] || {}).v || ""; var mm = /(early|mid|late)?[- ]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+(\d{4})/i.exec(td);
      if (mm) { var mi = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(mm[2].toLowerCase()) / 3, dd = /early/i.test(mm[1] || "") ? 5 : /late/i.test(mm[1] || "") ? 25 : 15; tgtT = new Date(+mm[3], mi, dd).getTime(); }
      var now = Date.now(), weeks = t0 ? Math.max(0, (now - t0) / (7 * 864e5)) : 0, expected = start != null ? Math.max(goal, start - pace * weeks) : null;
      var lo = Math.min(goal, start) - 1, hi = Math.max(goal, start) + 1, pos = function (w) { return (100 - (w - lo) / (hi - lo) * 100).toFixed(1) + "%"; };
      /* horizontal track: start on the left, goal on the right (heavier is left) */
      var track = h("div", {class: "wg-track"}, h("i", {class: "wg-fill", style: "width:" + (cur != null ? Math.max(0, Math.min(100, (start - cur) / (start - goal) * 100)) : 0).toFixed(1) + "%"}),
        h("i", {class: "wg-mk exp", style: "left:" + (start != null ? Math.max(0, Math.min(100, (start - expected) / (start - goal) * 100)) : 0).toFixed(1) + "%", title: "Where the plan says you should be today"}),
        cur != null ? h("i", {class: "wg-mk cur", style: "left:" + Math.max(0, Math.min(100, (start - cur) / (start - goal) * 100)).toFixed(1) + "%", title: "Latest weigh-in"}) : null);
      var left = tgtT ? Math.ceil((tgtT - now) / (7 * 864e5)) : null, toGo = cur != null ? cur - goal : start - goal;
      var diff = cur != null && expected != null ? cur - expected : null;
      body.appendChild(h("div", {class: "wg-ends"}, h("div", null, h("small", null, "Start" + (st.d ? ", " + st.d : "")), h("b", null, st.v || "—")), h("div", {style: "text-align:right"}, h("small", null, "Goal"), h("b", null, goal + " lb"))));
      body.appendChild(track);
      body.appendChild(h("div", {class: "wg-leg"}, h("span", null, h("i", {class: "wg-sw exp"}), "plan today" + (expected != null ? ": " + expected.toFixed(1) + " lb" : "")),
        h("span", null, h("i", {class: "wg-sw cur"}), cur != null ? "latest weigh-in: " + cur + " lb" + (curT ? ", " + new Date(curT).toLocaleDateString("en-US", {month: "short", day: "numeric"}) : "") : "no weigh-in recorded yet")));
      body.appendChild(h("div", {class: "hmx-stats one wg-st"},
        h("div", {class: "hmx-st"}, h("span", null, "To go"), h("b", null, toGo.toFixed(1) + " lb"), h("small", null, cur != null ? "from the latest weigh-in" : "from the start weight"), meter(1 - toGo / (start - goal), "var(--accent)")),
        h("div", {class: "hmx-st"}, h("span", null, "Against plan"), h("b", {style: "color:" + (diff == null ? "inherit" : diff <= 0.5 ? "var(--green)" : diff <= 2 ? "var(--amber)" : "var(--red)")}, diff == null ? "No weigh-in yet" : (diff <= 0 ? Math.abs(diff).toFixed(1) + " lb ahead" : diff.toFixed(1) + " lb behind")), h("small", null, "plan: about " + pace + " lb a week")),
        h("div", {class: "hmx-st"}, h("span", null, "Target date"), h("b", null, tgtT ? new Date(tgtT).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) : "—"), h("small", null, left != null ? (left > 0 ? left + " weeks to go (approximate date)" : "date reached") : ""), tgtT && t0 ? meter((now - t0) / (tgtT - t0), "var(--violet,#b18cff)") : null)));
    }
    el._paint = paint; return el;
  }

  var base = CC.views.Health;
  if (!base) return;
  var prev = CC.views.Health;
  CC.views.Health = function (api) {
    var page = prev(api), body = page.querySelector(".hv2-body");
    if (!body) return page;
    var cards = [foodCard(api), weightCard(api)];
    cards.forEach(function (c) { body.appendChild(c); c._paint(); });
    load(api, function () { cards.forEach(function (c) { c._paint(); }); });
    return page;
  };
})();
