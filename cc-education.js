/* Command Center: Education page (Personal > Education). Dec 9 2026.

   JD (Dec 9): "How much money have I dumped into my higher education?" This page answers it from verified facts only,
   and shows what is still missing. The old MBA funding plan (parent contribution scenarios) is retired.

   Sheet: Education Data (1iZKf0D8Y2EUy5B4I6VW8xNNAtL14AMLt0VzQHD3IVg4), Drive folder COMMAND CENTER > Education.
     Answer gid 11, Clarkson Ledger gid 12, Clarkson By Term gid 13, Other Costs gid 14, Missing Records gid 15, Program gid 16.
   Read only, through the hub sheets reader. No figures live in this repo: everything is read at run time.
   Rule: only figures printed on a document or stated by JD. No estimates, no totals of our own, no tax math. */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}};
  CC.catLabel = CC.catLabel || {}; CC.catLabel.Education = "Education";
  CC.subPages = CC.subPages || {};
  CC.subPages.education = {view: "Education", cat: "Education", back: "personal", label: ""};

  var SHEET = "1iZKf0D8Y2EUy5B4I6VW8xNNAtL14AMLt0VzQHD3IVg4";
  var TABS = {answer: "11", ledger: "12", term: "13", other: "14", missing: "15", program: "16"};
  var C = {}; Object.keys(TABS).forEach(function (k) { C[k] = {rows: null, header: null, err: null}; });
  var root = null, API = null, SHOWL = false;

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
  function noEmoji(s) { return String(s == null ? "" : s).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ""); }
  function num(v) { var s = String(v == null ? "" : v).trim(); if (!s) return null; var neg = /^-|\(/.test(s.replace(/[$\s]/g, "")); var n = parseFloat(s.replace(/[^0-9.]/g, "")); return isNaN(n) ? null : (neg ? -n : n); }
  function money(n) { if (n == null) return ""; return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", {minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2}); }
  function sheetsUrl(api) { var r = ((api.data && api.data.config) || []).filter(function (x) { return x.key === "sheets_url"; })[0]; return r && r.value ? String(r.value) : ""; }
  function link(gid) { return "https://docs.google.com/spreadsheets/d/" + SHEET + "/edit" + (gid ? "#gid=" + gid : ""); }
  function table(key) {
    var c = C[key]; if (!c.rows || !c.header) return null;
    var hd = c.header.map(function (x) { return String(x || "").trim(); });
    return c.rows.map(function (r) { var o = {}; hd.forEach(function (n, i) { if (n) o[n] = r[i] == null ? "" : r[i]; }); return o; })
      .filter(function (o) { return Object.keys(o).some(function (n) { return String(o[n]).trim() !== ""; }); });
  }
  function chipCls(st) { st = String(st || "").toLowerCase(); return /verified|done|completed|taking/.test(st) ? "g" : /stated|open|incomplete|remaining|transfer/.test(st) ? "a" : /no record|needed|not calculated/.test(st) ? "r" : ""; }
  function chip(t) { return h("span", {class: "pw-chip " + chipCls(t)}, noEmoji(t)); }
  function card(title, sub, body, cls) { return h("section", {class: "pw-card " + (cls || "")}, h("div", {class: "pw-h"}, h("h3", null, title), sub ? h("span", null, sub) : null), h("div", {class: "pw-b"}, body)); }
  function ring(pct, label, cls, size) {
    var s = size || 92, r = s / 2 - 7, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
    return h("div", {class: "pw-ring " + (cls || ""), style: "width:" + s + "px;height:" + s + "px"}, sv("svg", {viewBox: "0 0 " + s + " " + s, width: s, height: s}, [
      sv("circle", {cx: s / 2, cy: s / 2, r: r, class: "pw-rt"}),
      sv("circle", {cx: s / 2, cy: s / 2, r: r, class: "pw-rv", "stroke-dasharray": (c * p) + " " + c, transform: "rotate(-90 " + s / 2 + " " + s / 2 + ")"})]), h("b", null, label));
  }

  function paint() {
    if (!root) return;
    var body = root.querySelector(".pw-edbody"); body.innerHTML = "";
    var err = Object.keys(C).map(function (k) { return C[k].err; }).filter(Boolean)[0];
    var ans = table("answer");
    if (!ans) { body.appendChild(h("div", {class: "jb-empty big"}, err || "Reading Education Data...")); return; }
    var top = ans.filter(function (o) { return /^ANSWER SO FAR/i.test(o.Item); })[0] || {};
    var missing = table("missing") || [], got = missing.filter(function (o) { return /received|done|verified/i.test(o.Status); }).length;
    var other = table("other") || [], term = table("term") || [], prog = table("program") || [], ledger = (table("ledger") || []).filter(function (o) { return /^\d{2}\//.test(String(o.Date)); });

    /* hero: the answer, how complete it is */
    var out = num(top.Amount);
    var hero = h("div", {class: "pw-edtop"},
      h("div", {class: "pw-card ed-hero"},
        h("small", null, "Put into higher education, documented so far"),
        h("b", {class: "ed-big"}, out != null ? money(out) : "unknown"),
        h("div", {class: "pw-chips"}, chip(top.Status || "Incomplete"), h("span", {class: "pw-chip"}, "at least this much, out of pocket")),
        h("p", null, noEmoji(top.Note || ""))),
      h("div", {class: "pw-card ed-rec"}, h("small", null, "Records on file"), ring(missing.length ? got / missing.length : 0, got + "/" + missing.length, got === missing.length && missing.length ? "good" : "warn", 104),
        h("div", {class: "pw-note"}, (missing.length - got) + " still needed to finish the answer")),
      (function () {
        var f = ans.filter(function (o) { return !/^ANSWER SO FAR|^Last updated/i.test(o.Item); });
        return h("div", {class: "pw-card ed-lines"}, f.map(function (o) {
          return h("div", {class: "ed-line"}, h("div", {class: "pw-grow"}, h("b", null, noEmoji(o.Item)), h("small", null, noEmoji(o.Note))), num(o.Amount) != null ? h("span", {class: "pw-num"}, money(num(o.Amount))) : null, chip(o.Status));
        }));
      })());
    body.appendChild(hero);

    /* who paid, per term: stacked bar of tuition against employer benefit and Guard */
    var tmax = Math.max.apply(null, term.map(function (o) { return num(o["Tuition charged"]) || 0; }).concat([1]));
    body.appendChild(h("div", {class: "pw-grid ed-two"},
      card("Who paid, term by term", "from the Clarkson ledger", h("div", {class: "ed-terms"}, term.map(function (o) {
        var t = num(o["Tuition charged"]) || 0, em = -(num(o["Employer benefit credit"]) || 0), gd = -(num(o["NY National Guard (RIRP)"]) || 0), rest = Math.max(0, t - em - gd);
        return h("div", {class: "ed-term"}, h("div", {class: "ed-th"}, h("b", null, noEmoji(o.Term)), chip(o.Status)),
          h("div", {class: "ed-stack", style: "width:" + Math.max(8, Math.round(100 * t / tmax)) + "%"},
            em ? h("i", {class: "emp", style: "flex:" + em, title: "Employer benefit " + money(em)}) : null, gd ? h("i", {class: "gd", style: "flex:" + gd, title: "NY National Guard " + money(gd)}) : null, rest ? h("i", {class: "open", style: "flex:" + rest, title: "Not yet credited " + money(rest)}) : null),
          h("div", {class: "pw-legend"}, h("span", null, h("i", {class: "emp"}), "Employer " + money(em)), gd ? h("span", null, h("i", {class: "gd"}), "Guard " + money(gd)) : null, rest ? h("span", null, h("i", {class: "open"}), "Not credited yet " + money(rest)) : null, h("span", null, "Charged " + money(t))),
          h("small", null, noEmoji(o.Note)));
      })), "pw-flat"),
      card("Still needed", missing.length ? (missing.length - got) + " of " + missing.length : "", h("div", {class: "ed-list"}, missing.map(function (o) {
        return h("div", {class: "ed-item"}, chip(o.Status), h("div", {class: "pw-grow"}, h("b", null, noEmoji(o.Needed)), h("small", null, noEmoji(o["Why it matters"]) + ". " + noEmoji(o["Where to get it"]))));
      })), "pw-flat")));

    /* program progress and other costs */
    var courses = prog.filter(function (o) { return /^(Completed|Taking|Remaining)$/i.test(o.Status); });
    var cnt = function (s) { return courses.filter(function (o) { return o.Status.toLowerCase() === s; }).length; };
    body.appendChild(h("div", {class: "pw-grid ed-two"},
      card("Clarkson MBA", "online General MBA, target May 2027", h("div", null,
        h("div", {class: "ed-steps"}, courses.map(function (o) { return h("span", {class: "ed-step " + o.Status.toLowerCase(), title: o.Item + (o.Term ? ", " + o.Term : "") + ": " + o.Status}, o.Item); })),
        h("div", {class: "pw-legend"}, h("span", null, h("i", {class: "completed"}), cnt("completed") + " completed"), h("span", null, h("i", {class: "taking"}), cnt("taking") + " this term"), h("span", null, h("i", {class: "remaining"}), cnt("remaining") + " remaining")),
        prog.filter(function (o) { return /^(Open|Transfer)$/i.test(o.Status) || /^Question/i.test(o.Item); }).map(function (o) { return h("div", {class: "ed-flag"}, chip(o.Status === "Open" ? "Open" : o.Status), h("div", {class: "pw-grow"}, h("b", null, noEmoji(o.Item)), h("small", null, noEmoji(o.Detail) + (o.Note ? ". " + noEmoji(o.Note) : "")))); })), "pw-flat"),
      card("Other schools and payments", "", h("div", {class: "ed-list"}, other.map(function (o) {
        return h("div", {class: "ed-item"}, chip(o.Status), h("div", {class: "pw-grow"}, h("b", null, noEmoji(o.School) + ", " + noEmoji(o["Term or item"])), h("small", null, noEmoji(o.What || "") + (o.Note ? " " + noEmoji(o.Note) : ""))), num(o["Amount paid"]) != null ? h("span", {class: "pw-num"}, money(num(o["Amount paid"]))) : null);
      })), "pw-flat")));

    /* raw ledger, folded */
    body.appendChild(h("div", {class: "pw-group"}, h("div", {class: "pw-gh"}, h("b", null, "Clarkson ledger, exactly as printed"), h("span", null, ledger.length + " lines, as of 12/04/2026"),
      h("button", {type: "button", class: "pw-link", onclick: function () { SHOWL = !SHOWL; paint(); }}, SHOWL ? "Hide" : "Show lines")),
      SHOWL ? h("table", {class: "pw-t"}, h("thead", null, h("tr", null, ["Date", "Term", "Description", "Amount"].map(function (x) { return h("th", null, x); }))),
        h("tbody", null, ledger.map(function (o) { var a = num(o.Amount); return h("tr", null, h("td", null, o.Date), h("td", null, noEmoji(o.Term)), h("td", null, noEmoji(o.Description)), h("td", null, h("b", {class: "pw-num " + (a < 0 ? "neg" : "")}, money(a)))); }))) : null));
    var stamp = root.querySelector(".jb-stamp"); if (stamp) { var t = Math.max.apply(null, Object.keys(C).map(function (k) { return C[k].ts || 0; })); stamp.textContent = t ? "Read " + new Date(t).toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"}) : ""; }
  }

  function loadAll(force) {
    if (!API || !CC.fetchSheetPaginated) return;
    Object.keys(TABS).forEach(function (k) {
      CC.fetchSheetPaginated({sheetId: SHEET, gid: TABS[k], cap: 300, cache: C[k], force: force, quiet: !!force, sheetsUrl: sheetsUrl(API), errLabel: "Could not read Education Data (" + k + ")",
        onDone: function () { if (root && root.isConnected) paint(); }});
    });
  }

  CC.views.Education = function (api) {
    API = api;
    root = h("div", {class: "jb pw pw-ed"},
      h("div", {class: "hp-head"}, h("div", {class: "jb-sub crumb-left"}, "Education Data sheet · only figures from documents or stated by JD"), h("span", {class: "jb-stamp"}),
        h("a", {class: "hp-next", href: link("11"), target: "_blank", rel: "noopener"}, "Open sheet ↗")),
      h("div", {class: "pw-edbody"}));
    paint(); loadAll(false);
    return root;
  };
})();
