/* Left-rail health meter (Dec 1, JD: "turn the rest of the space into a vertical color-coded meter where
   all green is good, and anything that needs attention is color-coded correctly. I can click on it to go
   right to the issue"). One slim segment per routine category, in the space under the nav. Colour is the
   worst routine in that category: green on schedule, amber overdue, red failed. Click a green segment to
   open that category's page; click an amber or red one to open the worst routine's detail on Admin.
   Reads the same registry rows as the Admin page (CC.routinesList), so the two always agree. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {};
  var RANK = {good: 0, warn: 1, bad: 2}, TXT = {good: "on schedule", warn: "overdue", bad: "failed"};
  function groups() {
    var list = (CC.routinesList && CC.routinesList()) || [], by = {}, order = [];
    list.forEach(function (o) {
      var g = by[o.cat] || (by[o.cat] = {cat: o.cat, n: 0, cls: "good", worst: null, bad: []});
      g.n++;
      var c = o.h && o.h.cls || "good";
      if (c !== "good") g.bad.push(o);
      if (RANK[c] > RANK[g.cls]) { g.cls = c; g.worst = o; } else if (c !== "good" && RANK[c] === RANK[g.cls] && g.worst && (o.t || 0) < (g.worst.t || 0)) g.worst = o;
      if (order.indexOf(o.cat) < 0) order.push(o.cat);
    });
    return order.map(function (k) { return by[k]; }).sort(function (a, b) { return RANK[b.cls] - RANK[a.cls] || a.cat.localeCompare(b.cat); });
  }
  CC.railMeter = function (rail) {
    var sp = rail.querySelector(".rsp"); if (!sp) return;
    var box = document.createElement("div"); box.className = "rmeter"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "System health by category");
    /* Freshness lens switch (cc-source.js): tints every card by how current it is. */
    var lens = document.createElement("button"); lens.type = "button"; lens.id = "feLens"; lens.className = "rm-lens";
    lens.setAttribute("aria-pressed", CC.freshLens && CC.freshLens.get() ? "true" : "false"); lens.setAttribute("aria-label", "Freshness lens: tint every card by how current its data is");
    lens.title = "Freshness lens: tint every card by how current its data is";
    lens.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    lens.onclick = function () { if (CC.freshLens) CC.freshLens.toggle(); };
    sp.appendChild(lens); sp.appendChild(box);
    function paint() {
      box.innerHTML = "";
      var G = groups();
      if (!G.length) { var w = document.createElement("i"); w.className = "rm-wait"; w.title = "Reading routines"; box.appendChild(w); return; }
      G.forEach(function (g) {
        var b = document.createElement("button"), label = (CC.catLabel && CC.catLabel[g.cat]) || g.cat;
        b.type = "button"; b.className = "rm-seg " + g.cls;
        var tip = label + ": " + (g.cls === "good" ? "all " + g.n + " on schedule" : g.bad.length + " of " + g.n + " " + TXT[g.cls] + " (" + g.bad.slice(0, 3).map(function (o) { return o.name; }).join(", ") + (g.bad.length > 3 ? "…" : "") + ")");
        b.title = tip; b.setAttribute("aria-label", tip + ". " + (g.cls === "good" ? "Open " + label : "Open the issue"));
        b.onclick = function () {
          if (g.cls !== "good" && g.worst && CC.admJump) CC.admJump(g.worst.id);
          else if (CC.catPages && CC.catPages[g.cat]) CC.go(CC.catPages[g.cat]);
          else if (CC.go) CC.go("agents");
        };
        box.appendChild(b);
      });
    }
    paint();
    if (CC.ensureRoutines) CC.ensureRoutines(paint);
    clearInterval(CC._rmTimer); CC._rmTimer = setInterval(paint, 60000);
  };
})();
