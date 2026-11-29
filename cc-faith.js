/* Command Center: Faith > Sermons page (Nov 29, JD plan). Reads the "Faith Data" sheet (Sermons, Series, Themes)
   through the keyed sheet reader. Luna's sermon routine reads the raw-notes Google Doc, enriches each sermon
   (Overview, Key Scriptures, 2 Key Points, Application) and writes it to Sermons; this page only displays.
   Layout follows the CBC sermon page: series header + progress, month filter, sermon list, sermon view,
   timeline, recurring themes with counts, previous / next. A sermon with status "raw" shows as waiting
   for enrichment (never as empty). Hooked from cc-categories.js paintFaith via CC.paintFaithPage. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  var FAITH = "1NM9hX1SLHXGyWW_0VuGiP9asjKfbeRcML2aJZwRNGpo";
  var TABS = {sermons: 0, series: 101, themes: 102};
  var C = {sermons: {}, series: {}, themes: {}};
  var S = {sel: null, month: "All", view: "sermon"};
  var MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function h(t, p) {
    var e = document.createElement(t);
    if (p) for (var k in p) { if (k === "class") e.className = p[k]; else if (k.indexOf("on") === 0 && typeof p[k] === "function") e[k] = p[k]; else if (p[k] != null) e.setAttribute(k, p[k]); }
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(e, c) { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { add(e, x); }); else e.appendChild(c.nodeType ? c : document.createTextNode(String(c))); }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function table(c) {
    if (!c.rows || !c.header) return [];
    var hd = c.header.map(function (x) { return String(x || "").trim().toLowerCase(); });
    return c.rows.map(function (r) { var o = {}; hd.forEach(function (k, i) { o[k] = r[i] == null ? "" : String(r[i]).trim(); }); return o; })
      .filter(function (o) { return o.date || o.series || o.theme; });
  }
  function dateOf(s) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s.date); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function nice(s) { var d = dateOf(s); return d ? MON[d.getMonth()].slice(0, 3) + " " + d.getDate() : s.date; }
  function enriched(s) { return s.status && s.status.toLowerCase() === "enriched" || !!s.overview; }

  function injectCss() {
    if (document.getElementById("fz-css")) return;
    var st = document.createElement("style"); st.id = "fz-css";
    st.textContent =
      ".fz{display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);gap:12px;height:100%;min-height:0}" +
      ".fz-top{grid-column:1/-1;display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:10px 14px;border:1px solid var(--line);border-radius:12px;background:var(--panel2)}" +
      ".fz-top h2{margin:0;font-size:18px;font-weight:650;color:var(--text)}.fz-top small{display:block;color:var(--muted);font-size:11.5px;letter-spacing:.06em;text-transform:uppercase}" +
      ".fz-prog{flex:1 1 220px;min-width:160px}.fz-prog .bar{height:8px;border-radius:5px;background:var(--line2,rgba(255,255,255,.1));overflow:hidden}.fz-prog .bar i{display:block;height:100%;background:var(--accent)}.fz-prog span{font-size:11.5px;color:var(--muted)}" +
      ".fz-tog{display:flex;gap:6px}.fz-b{border:1px solid var(--line2,var(--line));background:transparent;color:var(--muted);border-radius:8px;padding:5px 11px;font:inherit;font-size:12px;font-weight:600;cursor:pointer}.fz-b.on{color:var(--accent);border-color:var(--accent)}" +
      ".fz-left,.fz-right{display:flex;flex-direction:column;gap:10px;min-height:0;min-width:0;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--panel2)}" +
      ".fz-months{display:flex;gap:6px;flex-wrap:wrap}.fz-list{flex:1 1 auto;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:4px}" +
      ".fz-row{display:grid;grid-template-columns:54px 1fr 10px;gap:8px;align-items:center;padding:7px 8px;border:1px solid transparent;border-radius:8px;cursor:pointer;color:var(--text);font-size:12.5px}.fz-row:hover{border-color:var(--line)}.fz-row.on{border-color:var(--accent)}.fz-row b{font-family:var(--mono);font-weight:600;color:var(--muted);font-size:11.5px}" +
      ".fz-row .dot{width:8px;height:8px;border-radius:50%;background:var(--line2,rgba(255,255,255,.2))}.fz-row .dot.ok{background:var(--accent)}" +
      ".fz-sec{display:flex;flex-direction:column;gap:6px;padding-bottom:10px;border-bottom:1px solid var(--line)}.fz-sec:last-child{border:0}.fz-sec h4{margin:0;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}.fz-sec p{margin:0;font-size:13.5px;line-height:1.55;color:var(--text)}" +
      ".fz-body{flex:1 1 auto;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:12px}.fz-nav{display:flex;justify-content:space-between;gap:8px}" +
      ".fz-wait{display:flex;flex-direction:column;gap:6px;align-items:flex-start;color:var(--muted);font-size:13px}" +
      ".fz-th{display:grid;grid-template-columns:130px 1fr 28px;gap:10px;align-items:center;font-size:12.5px;color:var(--text)}.fz-th .bar{height:8px;border-radius:5px;background:var(--line2,rgba(255,255,255,.1));overflow:hidden}.fz-th .bar i{display:block;height:100%;background:var(--accent)}" +
      ".fz-chips{display:flex;gap:7px;flex-wrap:wrap}.fz-chip{display:inline-flex;gap:7px;align-items:center;border:1px solid var(--line2,var(--line));border-radius:999px;padding:4px 11px;font-size:12.5px;color:var(--text)}.fz-chip b{font-family:var(--mono);color:var(--accent)}" +
      ".fz-tl{display:flex;flex-direction:column;gap:12px}.fz-tlm{display:flex;flex-direction:column;gap:6px}.fz-tlm h4{margin:0;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}.fz-tlr{display:flex;gap:7px;flex-wrap:wrap}" +
      ".fz-tlr span{width:34px;height:34px;border-radius:50%;border:1px solid var(--line2,var(--line));display:flex;align-items:center;justify-content:center;font-family:var(--mono);font-size:11px;color:var(--muted);cursor:pointer}.fz-tlr span.ok{background:var(--accent);color:var(--bg,#000);border-color:var(--accent)}.fz-tlr span.on{outline:2px solid var(--text);outline-offset:2px}" +
      "@media(max-width:760px){.fz{grid-template-columns:1fr;grid-template-rows:auto auto minmax(0,1fr)}}";
    document.head.appendChild(st);
  }

  CC.paintFaithPage = function (headWrap, tilesWrap, body, ctx) {
    injectCss();
    headWrap.innerHTML = ""; tilesWrap.innerHTML = ""; tilesWrap.style.display = "none";
    headWrap.appendChild(h("button", {type: "button", class: "hp-next", onclick: function () { tilesWrap.style.display = ""; ctx.back(); }}, "← Personal"));
    body.innerHTML = ""; body.className = "hp-canvas-body"; body.style.gridTemplateColumns = "1fr"; body.style.gridTemplateRows = "1fr";
    var api = ctx.api, host = h("div", {class: "fz"}); body.appendChild(host);

    function paint() {
      host.innerHTML = "";
      var err = C.sermons.err;
      if (err) { host.appendChild(h("div", {class: "fz-top"}, "Faith sheet unavailable: " + err)); return; }
      if (!C.sermons.rows) { host.appendChild(h("div", {class: "fz-top"}, "Reading the Faith sheet…")); return; }
      var all = table(C.sermons).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var series = table(C.series)[0] || {};
      var done = all.filter(enriched).length;
      var cur = all.filter(function (s) { return s.date === S.sel; })[0] || all[0];
      if (cur) S.sel = cur.date;
      var idx = cur ? all.indexOf(cur) : 0, total = Math.max(+series.planned_count || 0, all.length), pct = total ? Math.round((idx + 1) / total * 100) : 0;
      var months = []; all.forEach(function (s) { var d = dateOf(s); if (d) { var m = MON[d.getMonth()]; if (months.indexOf(m) < 0) months.push(m); } });
      var shown = all.filter(function (s) { var d = dateOf(s); return S.month === "All" || (d && MON[d.getMonth()] === S.month); });

      host.appendChild(h("div", {class: "fz-top"},
        h("div", null, h("small", null, (all[0] && all[0].church || "Church") + " · " + (all[0] ? all[0].date.slice(0, 4) : "")), h("h2", null, series.series || "Sermons"), series.subtitle ? h("small", {style: "text-transform:none;letter-spacing:0"}, series.subtitle) : null),
        h("div", {class: "fz-prog"}, h("div", {class: "bar"}, h("i", {style: "width:" + pct + "%"})), h("span", null, "Sermon " + (idx + 1) + " of " + total + " \u00b7 " + pct + "%  \u00b7  " + done + " enriched")),
        h("div", {class: "fz-tog"},
          h("button", {type: "button", class: "fz-b" + (S.view === "sermon" ? " on" : ""), onclick: function () { S.view = "sermon"; paint(); }}, "Sermon view"),
          h("button", {type: "button", class: "fz-b" + (S.view === "glance" ? " on" : ""), onclick: function () { S.view = "glance"; paint(); }}, "Series at a glance"))));

      var left = h("div", {class: "fz-left"});
      var mrow = h("div", {class: "fz-months"});
      ["All"].concat(months).forEach(function (m) { mrow.appendChild(h("button", {type: "button", class: "fz-b" + (S.month === m ? " on" : ""), onclick: function () { S.month = m; paint(); }}, m)); });
      left.appendChild(mrow);
      var list = h("div", {class: "fz-list"});
      shown.forEach(function (s) {
        list.appendChild(h("div", {class: "fz-row" + (s.date === S.sel ? " on" : ""), onclick: function () { S.sel = s.date; S.view = "sermon"; paint(); }},
          h("b", null, nice(s)), h("span", null, s.title || (s.speaker ? s.speaker : "Awaiting enrichment")), h("i", {class: "dot" + (enriched(s) ? " ok" : ""), title: enriched(s) ? "Enriched" : "Raw notes only"})));
      });
      left.appendChild(list);
      host.appendChild(left);

      var right = h("div", {class: "fz-right"}), bd = h("div", {class: "fz-body"});
      right.appendChild(bd);
      if (S.view === "glance") glance(bd, all, series); else sermonView(bd, cur);
      if (S.view === "sermon" && cur) {
        var i = all.indexOf(cur);
        right.appendChild(h("div", {class: "fz-nav"},
          h("button", {type: "button", class: "fz-b", onclick: function () { if (i > 0) { S.sel = all[i - 1].date; paint(); } }}, "← Previous"),
          h("button", {type: "button", class: "fz-b", onclick: function () { if (i < all.length - 1) { S.sel = all[i + 1].date; paint(); } }}, "Next →")));
      }
      host.appendChild(right);
    }

    function sermonView(bd, s) {
      if (!s) { bd.appendChild(h("div", {class: "fz-wait"}, "No sermons yet.")); return; }
      bd.appendChild(h("div", {class: "fz-sec"}, h("h4", null, nice(s) + " · " + (s.church || "")), h("p", {style: "font-size:17px;font-weight:650"}, s.title || "Untitled sermon")));
      if (!enriched(s)) {
        bd.appendChild(h("div", {class: "fz-wait"}, h("b", null, "Waiting for enrichment"), h("span", null, "The raw notes are in the Google Doc. The sermon routine will write the overview, scriptures, key points and application here.")));
        return;
      }
      bd.appendChild(h("div", {class: "fz-sec"}, h("h4", null, "Overview"), h("p", null, s.overview)));
      bd.appendChild(h("div", {class: "fz-sec"}, h("h4", null, "Key scriptures"), h("p", null, s.scriptures)));
      bd.appendChild(h("div", {class: "fz-sec"}, h("h4", null, "Key points"),
        h("p", null, h("b", null, s.point1_title), " ", s.point1), h("p", null, h("b", null, s.point2_title), " ", s.point2)));
      bd.appendChild(h("div", {class: "fz-sec"}, h("h4", null, "Application"), h("p", null, s.application)));
    }

    function glance(bd, all, series) {
      var counts = {};
      all.forEach(function (s) { (s.themes || "").split(/[,;]/).forEach(function (t) { t = t.trim(); if (t) counts[t] = (counts[t] || 0) + 1; }); });
      var names = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }), max = names.length ? counts[names[0]] : 1;
      var tl = h("div", {class: "fz-tl"}), byM = {};
      all.forEach(function (s) { var d = dateOf(s); if (!d) return; (byM[d.getMonth()] = byM[d.getMonth()] || []).push(s); });
      Object.keys(byM).forEach(function (m) {
        var r = h("div", {class: "fz-tlr"});
        byM[m].forEach(function (s) { r.appendChild(h("span", {class: (enriched(s) ? "ok" : "") + (s.date === S.sel ? " on" : ""), title: nice(s), onclick: function () { S.sel = s.date; S.view = "sermon"; paint(); }}, String(dateOf(s).getDate()))); });
        tl.appendChild(h("div", {class: "fz-tlm"}, h("h4", null, MON[m]), r));
      });
      bd.appendChild(h("div", {class: "fz-sec"}, h("h4", null, "Sermon timeline"), tl));
      var th = h("div", {class: "fz-sec"}, h("h4", null, "Recurring themes"));
      if (!names.length) th.appendChild(h("div", {class: "fz-wait"}, "Themes appear once sermons are enriched."));
      var chips = h("div", {class: "fz-chips"});
      names.slice(0, 12).forEach(function (n) { chips.appendChild(h("span", {class: "fz-chip"}, n, h("b", null, String(counts[n])))); });
      if (names.length) th.appendChild(chips);
      names.slice(0, 6).forEach(function (n) { th.appendChild(h("div", {class: "fz-th"}, h("span", null, n), h("div", {class: "bar"}, h("i", {style: "width:" + Math.round(counts[n] / max * 100) + "%"})), h("b", null, String(counts[n])))); });
      bd.appendChild(th);
    }

    paint();
    Object.keys(TABS).forEach(function (k) {
      if (!C[k].rows && !C[k].loading && !C[k].err && CC.fetchSheetPaginated)
        CC.fetchSheetPaginated({sheetId: FAITH, gid: TABS[k], cap: 1000, cache: C[k], onDone: paint, sheetsUrl: sheetsUrl(api), errLabel: "Could not load Faith " + k});
    });
  };
})();
