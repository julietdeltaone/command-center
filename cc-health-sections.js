/* Health sections (Dec 9 2026, JD): Health is a hub with its own pages instead of one long scroll.
     Health   - the status tiles and three big doors: Workout, Food, Sleep
     Workout  - strength training and cardio (heat map, last workout, volume, mix, cardio, records, rings, steps)
     Food     - food log hero with day tabs, calories through the day, fiber/sugar/creatine and more, weight goal
     Sleep    - Oura Ring and Apple Watch on one graph, last nights, stages, heart and vitals
   This file loads last in the health group. It builds the original cards once through the layered Health view
   (cc-health.js + cc-health-more.js), then hands them to the right page. The Food and Sleep graph cards come from
   cc-health-food.js (CC.foodSection) and cc-health-sleep.js (CC.sleepGraph). */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  var full = CC.views.Health;
  if (!full || full.lazy) return;
  function h(t, p) {
    var e = document.createElement(t);
    if (p) for (var k in p) { var v = p[k]; if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null && x !== false) e.appendChild(x.nodeType ? x : document.createTextNode(String(x))); }); }
    return e;
  }
  function icon(d) { var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "hs-ic"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.appendChild(p); return s; }
  var ICON = {
    workout: "M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12",
    food: "M7 3v8a2 2 0 0 0 2 2v8M11 3v8M7 7h4M17 3c-2 2-3 5-3 8h3v10",
    sleep: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
    health: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.4A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"
  };
  var SECTIONS = [["health", "Overview", "health"], ["workout", "Workout", "workout"], ["food", "Food", "food"], ["sleep", "Sleep", "sleep"]];

  function shell(api, active, extra) {
    var page = h("div", {class: "hp-wrap hp-canvas hs hs-" + active});
    var nav = h("div", {class: "hs-nav", role: "tablist", "aria-label": "Health sections"}, SECTIONS.map(function (s) {
      return h("button", {type: "button", role: "tab", class: "hs-tab" + (s[0] === active ? " on" : ""), "aria-selected": s[0] === active ? "true" : "false", onclick: function () { if (s[0] !== active) api.go(s[0]); }}, icon(ICON[s[2]]), s[1]);
    }));
    var links = h("div", {class: "hs-links"},
      h("button", {type: "button", class: "hp-next", onclick: function () { api.go("health-history"); }}, "History →"),
      h("button", {type: "button", class: "hp-next", onclick: function () { api.go("macrofactor"); }}, "MacroFactor 2023-24 →"),
      h("button", {type: "button", class: "hp-next", onclick: function () { api.go("health-data"); }}, "Information →"));
    page.appendChild(h("div", {class: "hs-bar"}, nav, extra || null, links));
    return page;
  }
  /* Build every original card once; pick by position (see the order in cc-health.js and cc-health-more.js). */
  function parts(api) {
    var p = full(api), body = p.querySelector(".hv2-body"), cards = body ? Array.prototype.slice.call(body.children) : [];
    return {tiles: p.querySelector(".hv2-tiles"), c: cards, page: p};
  }
  function place(grid, items) {
    items.forEach(function (it) { if (!it[0]) return; it[0].style.gridColumn = "span " + it[1]; if (it[2]) it[0].style.gridRow = "span " + it[2]; it[0].style.minHeight = "0"; grid.appendChild(it[0]); });
    return grid;
  }

  /* ---- Overview ---- */
  CC.views.Health = function (api) {
    var P = parts(api), page = shell(api, "health");
    if (P.tiles) { P.tiles.classList.add("hs-tiles"); page.appendChild(P.tiles); }
    var doors = h("div", {class: "hs-doors"}, [
      ["workout", "Workout", "Strength training and cardio: muscle heat map, last workout, volume, records, steps.", ICON.workout],
      ["food", "Food", "Day-by-day food log, calories through the day, fiber, sugar, creatine, weight goal.", ICON.food],
      ["sleep", "Sleep", "Oura Ring and Apple Watch on one graph, stages, resting heart rate, HRV.", ICON.sleep]
    ].map(function (d) {
      return h("button", {type: "button", class: "hs-door", onclick: function () { api.go(d[0]); }}, h("span", {class: "hs-door-ic"}, icon(d[3])), h("b", null, d[1]), h("small", null, d[2]), h("em", null, "Open →"));
    }));
    page.appendChild(doors);
    P.page.remove();
    /* keep the wall/summary reporting that the original view starts; it ran when the cards were built */
    return page;
  };

  /* ---- Workout ---- */
  CC.views.HealthWorkout = function (api) {
    var P = parts(api), page = shell(api, "workout"), c = P.c;
    var grid = h("div", {class: "hs-grid hs-wgrid"});
    /* c: 0 heat map, 1 last workout, 2 volume, 3 muscle mix, 4 cardio, 5 sleep, 6 records, 7 rings, 8 steps, 9 heart, 10 stages */
    place(grid, [[c[0], 12], [c[1], 4], [c[2], 8], [c[3], 4], [c[4], 4], [c[6], 4], [c[7], 4], [c[8], 8]]);
    page.appendChild(grid);
    return page;
  };

  /* ---- Food ---- */
  CC.views.HealthFood = function (api) {
    var F = CC.foodSection ? CC.foodSection(api) : null, page = shell(api, "food", F ? F.pill : null);
    if (F) page.appendChild(F.el); else page.appendChild(h("div", {class: "hc-empty"}, "Food section not loaded"));
    return page;
  };

  /* ---- Sleep ---- */
  CC.views.HealthSleep = function (api) {
    var P = parts(api), page = shell(api, "sleep"), c = P.c;
    if (CC.sleepGraph) page.appendChild(CC.sleepGraph(api));
    var grid = h("div", {class: "hs-grid hs-sgrid"});
    place(grid, [[c[5], 4], [c[10], 4], [c[9], 4]]);
    page.appendChild(grid);
    return page;
  };

  CC.subPages = CC.subPages || {};
  CC.subPages.workout = {view: "HealthWorkout", cat: "Health", back: "health", label: "Workout"};
  CC.subPages.food = {view: "HealthFood", cat: "Health", back: "health", label: "Food"};
  CC.subPages.sleep = {view: "HealthSleep", cat: "Health", back: "health", label: "Sleep"};
})();
