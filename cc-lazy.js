/* Command Center: lazy sections. Owner: Atlas (claude). Dec 5 2026.

   JD (Dec 4): "have command center be an overview and router", so opening one section does not wait for
   the code of the others. Heavy sections ship as a group of files that is fetched the first time that
   section is opened (not on Home). Until then a small stand-in is registered under the same names the
   real views use (CC.catPages, CC.views), so the Wall tile, the side menu and the Back button all work.

   A group is {pages: {Category: tabId}, views: [view names], files: [...]}. Files load in order.
   Add a section by adding a group here and removing its script tags from index.html. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  CC.catPages = CC.catPages || {};
  var me = document.currentScript, ver = "";
  try { ver = (/[?&]v=([^&]+)/.exec(me.src) || [])[1] || ""; } catch (e) {}

  var GROUPS = {
    health: {
      pages: {Health: "health"},
      views: ["Health", "HealthData", "HealthHistory"],
      files: ["cc-body-fig.js", "cc-body3d.js", "cc-body.js", "cc-health.js", "cc-health-more.js", "cc-health-food.js", "cc-health-history.js"]
    }
  };
  var state = {};

  function note(text, bad) {
    var d = document.createElement("div");
    d.className = "empty"; d.style.cssText = "padding:48px 16px;text-align:center;opacity:.7";
    d.textContent = text; if (bad) d.style.color = "var(--red)"; return d;
  }
  function loadFile(src) {
    return new Promise(function (ok, no) {
      var s = document.createElement("script");
      s.src = src + (ver ? "?v=" + ver : ""); s.async = false; /* keep the listed order */
      s.onload = ok; s.onerror = function () { no(new Error("could not load " + src)); };
      document.head.appendChild(s);
    });
  }
  function repaint() {
    try { var a = CC.api; if (a && a.render) a.render(); } catch (e) {}
  }
  function load(name) {
    var g = GROUPS[name], st = state[name];
    if (st) return st.p;
    st = state[name] = {done: false, err: null};
    var seq = Promise.resolve();
    g.files.forEach(function (f) { seq = seq.then(function () { return loadFile(f); }); });
    st.p = seq.then(function () { st.done = true; repaint(); }, function (e) { st.err = e; repaint(); });
    return st.p;
  }
  CC.loadSection = function (name) { return GROUPS[name] ? load(name) : Promise.resolve(); };

  Object.keys(GROUPS).forEach(function (name) {
    var g = GROUPS[name];
    Object.keys(g.pages).forEach(function (cat) { CC.catPages[cat] = g.pages[cat]; });
    g.views.forEach(function (v) {
      if (CC.views[v]) return;
      var stub = function () {
        var st = state[name];
        if (!st) load(name);
        st = state[name];
        return note(st.err ? "Could not load this section. Check your connection and refresh." : "Loading " + v.replace(/(Data|History)$/, " $1").trim().toLowerCase() + "…", !!st.err);
      };
      stub.lazy = true;
      CC.views[v] = stub;
    });
  });
})();
