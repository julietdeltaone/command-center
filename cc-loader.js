/* Command Center loading indicator v3 (Nov 29, JD: "edit the skeleton loaders, not add a new animation
   ... load whatever you can as soon as you can, and then just have indicators at the top saying stuff on
   this page is still loading").
   No overlay, nothing to click through. The page paints right away (skeleton cards first, real cards as
   each one gets its data). This file only draws a thin progress line along the very top of the window
   and a small "Loading" pill in the header while anything is still out:
     - the hub data (window.D) has not landed yet
     - sheet reads are in flight (CC.loadStats, counted in cc-sheetfetch.js)
     - on the home wall, cards that have not drawn their answers yet
   It hides itself when all of that is done, or after 45 s so it can never hang around. */
(function () {
  "use strict";
  var cfg = null;
  try { cfg = JSON.parse(localStorage.getItem("cc_cfg") || "null"); } catch (e) {}
  if (!cfg || !cfg.url) return;
  var t0 = Date.now(), shownP = 0, idleSince = 0, hidden = false, lastHash = location.hash;
  var onWall = function () { var hs = location.hash.replace(/^#\/?/, ""); return !hs || hs === "wall"; };

  var css = document.createElement("style");
  css.textContent =
    "#ccl-line{position:fixed;left:0;top:0;height:2px;width:0;z-index:99999;background:var(--accent,#7aa7ff);opacity:.9;transition:width .35s ease,opacity .4s ease;pointer-events:none}" +
    "#ccl-line.out{opacity:0}" +
    "#ccl-pill{display:inline-flex;align-items:center;gap:7px;height:24px;padding:0 10px;border-radius:999px;border:1px solid var(--line,rgba(255,255,255,.12));font-size:11px;font-weight:600;color:var(--muted,#9aa3b2);white-space:nowrap;transition:opacity .4s ease;font-variant-numeric:tabular-nums}" +
    "#ccl-pill.out{opacity:0;pointer-events:none}" +
    "#ccl-pill i{width:6px;height:6px;border-radius:50%;background:var(--accent,#7aa7ff);animation:ccl-breathe 1.6s ease-in-out infinite}" +
    "@keyframes ccl-breathe{0%,100%{opacity:.35}50%{opacity:1}}" +
    "@media (prefers-reduced-motion:reduce){#ccl-line,#ccl-pill{transition:none}#ccl-pill i{animation:none}}";
  document.head.appendChild(css);

  var line = document.createElement("div"); line.id = "ccl-line"; line.setAttribute("aria-hidden", "true");
  var pill = document.createElement("span"); pill.id = "ccl-pill"; pill.setAttribute("role", "status");
  pill.innerHTML = "<i></i><span>Loading</span>";
  var txt = pill.lastChild;
  (function mount() {
    if (!document.body || document.readyState === "loading") { document.addEventListener("DOMContentLoaded", mount, {once: true}); return; }
    document.body.appendChild(line);
    /* Pill sits just before the Live / Updated text in the header when it exists. */
    var anchor = document.getElementById("live-ind");
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(pill, anchor);
    else { pill.style.cssText = "position:fixed;top:10px;right:14px;z-index:99999;background:var(--panel,#11141b)"; document.body.appendChild(pill); }
  })();

  function show() { if (hidden) { hidden = false; line.classList.remove("out"); pill.classList.remove("out"); } }
  function hide() { if (!hidden) { hidden = true; line.style.width = "100%"; line.classList.add("out"); pill.classList.add("out"); setTimeout(function () { if (hidden) line.style.width = "0"; }, 450); } }

  setInterval(function () {
    try {
      var CC = window.CC || {}, LS = CC.loadStats || {started: 0, done: 0};
      if (location.hash !== lastHash) { lastHash = location.hash; t0 = Date.now(); shownP = 0; }
      var hub = !!window.D;
      var out = Math.max(0, (LS.started || 0) - (LS.done || 0));
      var cardsLeft = 0, cardsAll = 0;
      if (hub && onWall()) {
        cardsAll = document.querySelectorAll(".wv3-tile").length;
        cardsLeft = document.querySelectorAll(".wv3-tile .wv3-wait").length;
      }
      var busy = !hub || out > 0 || cardsLeft > 0;
      if (Date.now() - t0 > 45000) busy = false;
      if (busy) {
        idleSince = 0; show();
        var p = !hub ? Math.min(0.3, (Date.now() - t0) / 8000 * 0.3)
          : cardsAll ? 0.3 + 0.7 * (cardsAll - cardsLeft) / cardsAll
          : 0.3 + 0.7 * (LS.done || 0) / Math.max(1, LS.started || 1);
        shownP = Math.max(shownP, Math.min(0.97, p));
        line.style.width = Math.round(shownP * 100) + "%";
        txt.textContent = !hub ? "Connecting" : cardsLeft ? "Loading " + cardsLeft + " of " + cardsAll + " cards" : out ? "Loading " + out + (out === 1 ? " source" : " sources") : "Loading";
      } else {
        if (!idleSince) idleSince = Date.now();
        if (Date.now() - idleSince > 250) hide();
      }
    } catch (e) { hide(); }
  }, 200);
})();
