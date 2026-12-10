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
      views: ["Health", "HealthData", "HealthHistory", "HealthWorkout", "HealthFood", "HealthSleep"],
      sub: {workout: {view: "HealthWorkout", cat: "Health", back: "health", label: "Workout"}, food: {view: "HealthFood", cat: "Health", back: "health", label: "Food"}, sleep: {view: "HealthSleep", cat: "Health", back: "health", label: "Sleep"}},
      files: ["cc-body-fig.js", "cc-body3d.js", "cc-body.js", "cc-health.js", "cc-health-more.js", "cc-health-food.js", "cc-health-history.js", "cc-health-sleep.js", "cc-health-sections.js"]
    },
    /* Sub-pages: sub = CC.subPages entries, labels = CC.catLabel entries, props = other CC values the
       rail reads before the real file has run. Copied from the top of each file. */
    leads: {
      sub: {leads: {view: "Leads", cat: "Leads", back: "business", label: ""}}, labels: {Leads: "Leads"},
      views: ["Leads"], files: ["cc-leads.js"]
    },
    queue: {
      sub: {queue: {view: "GrowthQueue", cat: "GrowthQueue", back: "business", label: ""}}, labels: {GrowthQueue: "Growth Queue"}, props: {queueName: "Growth Queue"},
      views: ["GrowthQueue", "GrowthQueueData"], files: ["cc-queue.js"]
    },
    jobs: {
      sub: {jobs: {view: "JobLeads", cat: "JobLeads", back: "personal", label: ""}}, labels: {JobLeads: "Job Leads"},
      views: ["JobLeads"], files: ["cc-jobs.js"]
    },
    docs: {
      sub: {docs: {view: "Documents", cat: "Documents", back: "personal", label: ""}}, labels: {Documents: "Documents"},
      views: ["Documents"], files: ["cc-docs.js"]
    },
    education: {
      sub: {education: {view: "Education", cat: "Education", back: "personal", label: ""}}, labels: {Education: "Education"},
      views: ["Education"], files: ["cc-education.js"]
    },
    macro: {
      sub: {macrofactor: {view: "MacroLegacy", cat: "Health", back: "health", label: "MacroFactor 2023-24"}},
      views: ["MacroLegacy"], files: ["cc-macro-legacy.js"]
    },
    agents: {
      sub: {agents: {view: "Agents", cat: "Agents", back: "wall", label: "Agents"}},
      views: ["Agents"], files: ["cc-agents.js"]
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
    Object.keys(g.pages || {}).forEach(function (cat) { CC.catPages[cat] = g.pages[cat]; });
    if (g.sub) { CC.subPages = CC.subPages || {}; Object.keys(g.sub).forEach(function (k) { CC.subPages[k] = g.sub[k]; }); }
    if (g.labels) { CC.catLabel = CC.catLabel || {}; Object.keys(g.labels).forEach(function (k) { CC.catLabel[k] = g.labels[k]; }); }
    if (g.props) Object.keys(g.props).forEach(function (k) { CC[k] = g.props[k]; });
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
