/* Left-rail health meter (Dec 1, JD: "turn the rest of the space into a vertical color-coded meter where
   all green is good, and anything that needs attention is color-coded correctly. I can click on it to go
   right to the issue"). One slim segment per routine category, in the space under the nav. Colour is the
   worst routine in that category: green on schedule, amber overdue, red failed. Click a green segment to
   open that category's page; click an amber or red one to open the worst routine's detail on Admin.
   Reads the same registry rows as the Admin page (CC.routinesList), so the two always agree. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {};
  /* Dec 3 (JD): this meter is no longer its own monitor. It draws the Watchtower's routines (cc-watch.js),
     one slim segment per routine, worst first, using the Watchtower's single set of health rules. */
  var RANK = {bad: 3, warn: 2, never: 1, good: 0, idle: 0};
  function list() {
    var R = (CC.watchRoutines && CC.watchRoutines()) || [];
    return R.slice().sort(function (a, b) { return RANK[b.cls] - RANK[a.cls] || (a.t || 0) - (b.t || 0); });
  }
  CC.railMeter = function (rail) {
    var sp = rail.querySelector(".rsp"); if (!sp) return;
    var box = document.createElement("div"); box.className = "rmeter"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Routine health, from the Watchtower");
    /* Freshness lens switch (cc-source.js): tints every card by how current it is. */
    var lens = document.createElement("button"); lens.type = "button"; lens.id = "feLens"; lens.className = "rm-lens";
    lens.setAttribute("aria-pressed", CC.freshLens && CC.freshLens.get() ? "true" : "false"); lens.setAttribute("aria-label", "Freshness lens: tint every card by how current its data is");
    lens.title = "Freshness lens: tint every card by how current its data is";
    lens.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    lens.onclick = function () { if (CC.freshLens) CC.freshLens.toggle(); };
    sp.appendChild(lens); sp.appendChild(box);
    function paint() {
      box.innerHTML = "";
      var R = list();
      if (!R.length) { var w = document.createElement("i"); w.className = "rm-wait"; w.title = "Reading routines"; box.appendChild(w); return; }
      R.forEach(function (r) {
        var b = document.createElement("button"), c = r.cls === "bad" ? "bad" : (r.cls === "warn" || r.cls === "never") ? "warn" : "good";
        b.type = "button"; b.className = "rm-seg " + c;
        var tip = r.name + ": " + r.why;
        b.title = tip; b.setAttribute("aria-label", tip + ". Open Watchtower");
        b.onclick = function () { if (CC.watchSelect) CC.watchSelect(r.id || r.name); else if (CC.go) CC.go("watchtower"); };
        box.appendChild(b);
      });
    }
    paint();
    if (CC.watchEnsure) CC.watchEnsure(paint);
    clearInterval(CC._rmTimer); CC._rmTimer = setInterval(paint, 60000);
  };
})();
