/* Command Center: Faith > Sermons page (Nov 29, JD). Reads the "Faith Data" sheet (Sermons, Series) through the keyed
   sheet reader. Layout follows JD's CBC Sermons page in the monthly-recap repo: header strip (church, pastor, through),
   stats, ring of Sundays logged, series mix, month chips with counts, the month's sermon cards (date tile, title,
   passage and series, overview, points, apply box, theme tags) and the month's Sundays list with series tags.
   Display only. New sermons arrive as rows in Sermons (Luna's sermon routine appends them).
   Hooked from cc-categories.js paintFaith via CC.paintFaithPage. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  var FAITH = "1NM9hX1SLHXGyWW_0VuGiP9asjKfbeRcML2aJZwRNGpo";
  var TABS = {sermons: 1741778163, series: 101};
  var C = {sermons: {}, series: {}};
  var S = {month: null};
  var MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var HUE = {sky: "#4aa3ff", teal: "#2dd4bf", green: "#5ec26a", amber: "#f5b041", orange: "#f08a4b", magenta: "#d36bd1", slate: "#8b95a7"};
  var NOTES = {"2026-10-25": "Drill weekend at Camp Smith"};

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
      .filter(function (o) { return o.date || o.series; });
  }
  function parse(s) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function short(d) { return MON[d.getMonth()].slice(0, 3) + " " + d.getDate(); }
  function sundays(year, mi) { var out = [], d = new Date(year, mi, 1); while (d.getDay() !== 0) d.setDate(d.getDate() + 1); for (; d.getMonth() === mi; d.setDate(d.getDate() + 7)) out.push(new Date(d)); return out; }
  function svgEl(t, a) { var e = document.createElementNS("http://www.w3.org/2000/svg", t); for (var k in a) e.setAttribute(k, a[k]); return e; }

  function ring(pct, color, label) {
    var r = 24, c = 2 * Math.PI * r, s = svgEl("svg", {width: 62, height: 62, viewBox: "0 0 62 62"});
    s.appendChild(svgEl("circle", {cx: 31, cy: 31, r: r, fill: "none", stroke: "var(--line2,rgba(255,255,255,.12))", "stroke-width": 6}));
    s.appendChild(svgEl("circle", {cx: 31, cy: 31, r: r, fill: "none", stroke: color, "stroke-width": 6, "stroke-linecap": "round", "stroke-dasharray": (c * pct / 100) + " " + c, transform: "rotate(-90 31 31)"}));
    var t = svgEl("text", {x: 31, y: 36, "text-anchor": "middle", "font-size": 15, "font-weight": 700, fill: "currentColor"}); t.textContent = label; s.appendChild(t);
    return s;
  }
  function donut(segs, total) {
    var r = 24, c = 2 * Math.PI * r, off = 0, s = svgEl("svg", {width: 62, height: 62, viewBox: "0 0 62 62"});
    segs.forEach(function (g) {
      var len = c * g.n / total;
      s.appendChild(svgEl("circle", {cx: 31, cy: 31, r: r, fill: "none", stroke: g.color, "stroke-width": 8, "stroke-dasharray": len + " " + (c - len), "stroke-dashoffset": -off, transform: "rotate(-90 31 31)"}));
      off += len;
    });
    var t = svgEl("text", {x: 31, y: 36, "text-anchor": "middle", "font-size": 14, "font-weight": 700, fill: "currentColor"}); t.textContent = String(total); s.appendChild(t);
    return s;
  }

  function injectCss() {
    if (document.getElementById("fz-css")) return;
    var st = document.createElement("style"); st.id = "fz-css";
    st.textContent =
      ".fz{display:flex;flex-direction:column;gap:10px;height:100%;min-height:0;color:var(--text)}" +
      ".fz-top{flex:0 0 auto;display:flex;align-items:stretch;gap:0;flex-wrap:wrap;border:1px solid var(--line);border-radius:12px;background:var(--panel2)}" +
      ".fz-top>div{padding:10px 16px;display:flex;flex-direction:column;justify-content:center;gap:4px;min-width:0}.fz-top>div+div{border-left:1px solid var(--line)}" +
      ".fz-kick{font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}.fz-title{font-size:21px;font-weight:700;letter-spacing:.02em;text-transform:uppercase}" +
      ".fz-meta{display:flex;gap:16px;font-size:12.5px}.fz-meta small{display:block;font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}" +
      ".fz-stats{flex-direction:row!important;align-items:center;gap:20px!important}.fz-stats b{display:block;font-size:24px;font-weight:700}.fz-stats small{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}" +
      ".fz-ringbox{flex-direction:row!important;align-items:center;gap:12px!important}.fz-ringbox span{font-size:12px;color:var(--muted)}.fz-ringbox em{font-style:normal;display:block;color:var(--accent);font-size:11px;letter-spacing:.1em;text-transform:uppercase}" +
      ".fz-mix{flex-direction:row!important;align-items:center;gap:12px!important}.fz-leg{display:grid;grid-template-columns:auto auto;gap:3px 14px;font-size:11.5px}.fz-leg i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px}" +
      ".fz-months{flex:0 0 auto;display:flex;gap:7px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--line);border-radius:12px;background:var(--panel2)}" +
      ".fz-chip{border:1px solid var(--line2,var(--line));background:transparent;color:var(--muted);border-radius:999px;padding:4px 12px;font:inherit;font-size:12px;font-weight:600;cursor:pointer}.fz-chip b{margin-left:6px;color:var(--text)}.fz-chip.on{color:var(--accent);border-color:var(--accent)}.fz-chip.zero{opacity:.55}" +
      ".fz-main{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:minmax(0,1.9fr) minmax(220px,1fr);gap:10px}" +
      ".fz-pane{min-height:0;min-width:0;display:flex;flex-direction:column;gap:8px;border:1px solid var(--line);border-radius:12px;background:var(--panel2);padding:10px 12px}" +
      ".fz-pane>h3{margin:0;flex:0 0 auto;font-size:11.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);display:flex;justify-content:space-between}" +
      ".fz-scroll{flex:1 1 auto;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:10px}" +
      ".fz-sum{font-size:13px;color:var(--muted)}" +
      ".fz-card{display:flex;flex-direction:column;gap:7px;padding:11px 13px;border:1px solid var(--line);border-left:3px solid var(--c,var(--accent));border-radius:11px;background:color-mix(in srgb,var(--inset,#000) 55%,transparent)}" +
      ".fz-ch{display:flex;gap:12px;align-items:center}.fz-date{flex:0 0 auto;text-align:center;border:1px solid var(--line2,var(--line));border-radius:8px;padding:4px 9px;font-family:var(--mono);line-height:1.15}.fz-date small{display:block;font-size:9.5px;color:var(--muted);letter-spacing:.1em}.fz-date b{font-size:18px}" +
      ".fz-ch h4{margin:0;font-size:15.5px}.fz-ch p{margin:2px 0 0;font-size:12px;color:var(--muted)}" +
      ".fz-ov{margin:0;font-size:13px;line-height:1.5}.fz-pts{margin:0;padding-left:18px;font-size:12.8px;line-height:1.5;display:flex;flex-direction:column;gap:3px}" +
      ".fz-apply{padding:7px 10px;border-radius:8px;background:color-mix(in srgb,var(--c,var(--accent)) 14%,transparent);font-size:12.8px}.fz-apply b{font-size:10px;letter-spacing:.12em;margin-right:8px;color:var(--c,var(--accent))}" +
      ".fz-tags{display:flex;gap:6px;flex-wrap:wrap}.fz-tag{border:1px solid var(--line2,var(--line));border-radius:5px;padding:2px 7px;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}" +
      ".fz-sun{display:grid;grid-template-columns:54px 1fr;gap:10px;align-items:center;padding:7px 8px;border:1px solid var(--line);border-radius:9px;font-size:12.5px;cursor:pointer}.fz-sun>b{font-family:var(--mono);font-size:11px;color:var(--muted);font-weight:600}" +
      ".fz-sun em{font-style:normal;font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;border:1px solid var(--c,var(--line2));color:var(--c,var(--muted));border-radius:4px;padding:1px 6px;margin-right:7px}" +
      "@media(max-width:900px){.fz-main{grid-template-columns:1fr}.fz-top>div+div{border-left:0;border-top:1px solid var(--line)}}";
    document.head.appendChild(st);
  }

  CC.paintFaithPage = function (headWrap, tilesWrap, body, ctx) {
    injectCss();
    headWrap.innerHTML = ""; tilesWrap.innerHTML = ""; tilesWrap.style.display = "none";
    headWrap.appendChild(h("button", {type: "button", class: "hp-next", "data-pers-btn": "1", onclick: function () { tilesWrap.style.display = ""; ctx.back(); }}, "← Personal"));
    body.innerHTML = ""; body.className = "hp-canvas-body"; body.style.gridTemplateColumns = "1fr"; body.style.gridTemplateRows = "1fr";
    var api = ctx.api, host = h("div", {class: "fz"}); body.appendChild(host);

    function paint() {
      host.innerHTML = "";
      if (C.sermons.err) { host.appendChild(h("div", {class: "fz-top"}, h("div", null, "Faith sheet unavailable: " + C.sermons.err))); return; }
      if (!C.sermons.rows) { host.appendChild(h("div", {class: "fz-top"}, h("div", null, "Reading the Faith sheet…"))); return; }
      var all = table(C.sermons).filter(function (s) { return parse(s.date); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var seriesRows = table(C.series), hue = {};
      seriesRows.forEach(function (r) { hue[r.series] = r.hue; });
      function colorOf(name) { return HUE[hue[name]] || HUE.slate; }
      if (!all.length) { host.appendChild(h("div", {class: "fz-top"}, h("div", null, "No sermons logged yet."))); return; }
      var first = all[0], last = all[all.length - 1], lastDate = parse(last.date), year = lastDate.getFullYear();
      var byDate = {}, seriesCount = {}, order = [];
      all.forEach(function (s) { byDate[s.date] = s; if (!seriesCount[s.series]) order.push(s.series); seriesCount[s.series] = (seriesCount[s.series] || 0) + 1; });
      var totalSundays = 0, months = [];
      for (var mi = 0; mi <= lastDate.getMonth(); mi++) {
        var list = all.filter(function (s) { return parse(s.date).getMonth() === mi; });
        var suns = sundays(year, mi).filter(function (d) { return d <= lastDate || d.getMonth() === lastDate.getMonth(); });
        totalSundays += suns.length;
        months.push({mi: mi, list: list, suns: suns});
      }
      var pct = totalSundays ? Math.round(all.length / totalSundays * 100) : 0;
      if (S.month == null || S.month > lastDate.getMonth()) S.month = lastDate.getMonth();
      var cur = months[S.month];
      var monthsLogged = months.filter(function (m) { return m.list.length; }).length;
      var pastor = (seriesRows[0] && seriesRows[0].pastor) || first.speaker || "";

      var legend = h("div", {class: "fz-leg"});
      order.forEach(function (n) { legend.appendChild(h("span", null, h("i", {style: "background:" + colorOf(n)}), n)); });
      host.appendChild(h("div", {class: "fz-top"},
        h("div", null, h("div", {class: "fz-kick"}, year + " recaps / sermons"), h("div", {class: "fz-title"}, "CBC Sermons " + year),
          h("div", {class: "fz-meta"}, h("span", null, h("small", null, "Church"), (seriesRows[0] && seriesRows[0].church) || "Calvary Baptist"), h("span", null, h("small", null, "Pastor"), pastor), h("span", null, h("small", null, "Through"), short(lastDate)))),
        h("div", {class: "fz-stats"}, h("span", null, h("small", null, "Sermons"), h("b", null, String(all.length))), h("span", null, h("small", null, "Series"), h("b", null, String(order.length))), h("span", null, h("small", null, "Months"), h("b", null, String(monthsLogged)))),
        h("div", {class: "fz-ringbox"}, ring(pct, "var(--accent)", String(pct)), h("span", null, h("em", null, "Logged"), all.length + " of " + totalSundays + " Sundays")),
        h("div", {class: "fz-mix"}, donut(order.map(function (n) { return {n: seriesCount[n], color: colorOf(n)}; }), all.length), legend)));

      var mrow = h("div", {class: "fz-months"});
      months.forEach(function (m) {
        mrow.appendChild(h("button", {type: "button", class: "fz-chip" + (m.mi === S.month ? " on" : "") + (m.list.length ? "" : " zero"), onclick: function () { S.month = m.mi; paint(); }}, MON[m.mi].slice(0, 3), h("b", null, String(m.list.length))));
      });
      host.appendChild(mrow);

      var left = h("div", {class: "fz-pane"}, h("h3", null, h("span", null, MON[cur.mi] + " sermons"), h("span", null, cur.list.length + (cur.list.length === 1 ? " sermon" : " sermons"))));
      var sc = h("div", {class: "fz-scroll"});
      var sers = {}; cur.list.forEach(function (s) { sers[s.series] = 1; });
      sc.appendChild(h("div", {class: "fz-sum"}, cur.list.length ? cur.list.length + (cur.list.length === 1 ? " sermon" : " sermons") + " logged in " + MON[cur.mi] + ", from " + Object.keys(sers).join(" and ") + "." : "No sermon notes were recorded in " + MON[cur.mi] + "."));
      cur.list.forEach(function (s) {
        var d = parse(s.date), c = colorOf(s.series), pts = (s.points || "").split("||").map(function (x) { return x.trim(); }).filter(Boolean);
        var tags = (s.themes || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
        sc.appendChild(h("div", {class: "fz-card", style: "--c:" + c},
          h("div", {class: "fz-ch"}, h("div", {class: "fz-date"}, h("small", null, "SUN"), h("b", null, String(d.getDate())), h("small", null, MON[d.getMonth()].slice(0, 3).toUpperCase())),
            h("div", null, h("h4", null, s.title || "Untitled sermon"), h("p", null, [s.scriptures, s.series].filter(Boolean).join(" · ")))),
          s.overview ? h("p", {class: "fz-ov"}, s.overview) : null,
          pts.length ? h("ul", {class: "fz-pts"}, pts.map(function (p) { return h("li", null, p); })) : null,
          s.application ? h("div", {class: "fz-apply"}, h("b", null, "APPLY"), s.application) : null,
          tags.length ? h("div", {class: "fz-tags"}, tags.map(function (t) { return h("span", {class: "fz-tag"}, t); })) : null));
      });
      left.appendChild(sc); host.appendChild(h("div", {class: "fz-main"}, left, (function () {
        var right = h("div", {class: "fz-pane"}, h("h3", null, h("span", null, MON[cur.mi] + " Sundays"), h("span", null, cur.suns.length + " Sundays")));
        var rs = h("div", {class: "fz-scroll"});
        cur.suns.forEach(function (d) {
          var s = byDate[iso(d)];
          rs.appendChild(h("div", {class: "fz-sun", style: s ? "--c:" + colorOf(s.series) : ""}, h("b", null, short(d).toUpperCase()), h("span", null, s ? h("em", null, s.series === "Fruit of the Spirit" ? "Fruit" : s.series === "Guest speaker" ? "Guest" : s.series.split(" ")[0]) : null, s ? s.title : (NOTES[iso(d)] || "No notes"))));
        });
        right.appendChild(rs); return right;
      })()));
    }

    paint();
    Object.keys(TABS).forEach(function (k) {
      if (!C[k].rows && !C[k].loading && !C[k].err && CC.fetchSheetPaginated)
        CC.fetchSheetPaginated({sheetId: FAITH, gid: TABS[k], cap: 1000, cache: C[k], onDone: paint, sheetsUrl: sheetsUrl(api), errLabel: "Could not load Faith " + k});
    });
  };
})();
