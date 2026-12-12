/* Command Center: CC.fitList (Dec 12 2026). Owner: Claude.
   JD (Dec 12): no panel may have its own scroll, vertical or horizontal. A card that has more rows than
   room shows the rows that fit, and the rest sit behind a paged view or a detail page. fitList hides
   trailing rows of a list until it fits its box, re-runs when the box resizes, and reports how many show.
   The list box must have a definite height (flex:1 1 0; min-height:0; overflow:hidden). */
(function () {
  "use strict";
  var CC = window.CC = window.CC || {views: {}, subviews: {}};
  function fit(list, onFit) {
    var kids = Array.prototype.slice.call(list.children).filter(function (k) { return !k.hasAttribute("data-nofit"); });
    kids.forEach(function (k) { k.style.display = ""; });
    if (!list.clientHeight) return kids.length;
    var n = kids.length;
    while (n > 1 && list.scrollHeight > list.clientHeight + 1) { n--; kids[n].style.display = "none"; }
    for (var i = n + 1; i < kids.length; i++) kids[i].style.display = "none";
    if (onFit) onFit(n, kids.length);
    return n;
  }
  CC.fitList = function (list, onFit) {
    var busy = false;
    function run() { if (busy || !list.isConnected) return; busy = true; try { fit(list, onFit); } finally { busy = false; } }
    requestAnimationFrame(function () { requestAnimationFrame(run); });
    if (window.ResizeObserver && !list._ccFit) {
      list._ccFit = new ResizeObserver(function () { requestAnimationFrame(run); });
      list._ccFit.observe(list);
    }
    return run;
  };
})();
