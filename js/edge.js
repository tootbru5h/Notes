/* Edge blur: lists scroll under the header and the bottom bar, with a soft blurred fade where they meet.
   This only measures how tall the header and the bottom bar are and hands that to CSS as --et and --eb. */
(function () {
  'use strict';
  function wire(pane, tops, bot) {
    if (!pane) return;
    function m() {
      var t = 0; tops.forEach(function (e) { if (e && e.offsetHeight) t = Math.max(t, e.offsetTop + e.offsetHeight); });
      var b = bot && bot.offsetHeight ? pane.clientHeight - bot.offsetTop : 0;
      pane.style.setProperty('--et', t + 'px'); pane.style.setProperty('--eb', Math.max(0, b) + 'px');
    }
    m();
    if (window.ResizeObserver) { var ro = new ResizeObserver(m); [pane].concat(tops, [bot]).forEach(function (e) { if (e) ro.observe(e); }); }
    window.addEventListener('resize', m); window.addEventListener('load', m);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(m);
  }
  function q(s) { return document.querySelector(s); }
  wire(q('#listPane'), [q('#listPane .lhead'), q('#listPane .ltitle')], q('#listPane .lfoot'));
  wire(q('.side'), [q('.side .side-head')], q('.side .side-foot'));

  /* phone: the big list title scrolls away; hide it (and shorten the edge fade) until the list is back at the top */
  (function () {
    var lp = q('#listPane'), ls = q('#notes'), lt = q('#listPane .ltitle'), lh = q('#listPane .lhead');
    if (!lp || !ls || !lt || !lh) return;
    var off = false;
    function upd() {
      var mob = window.innerWidth <= 600, y = ls.scrollTop, want = off;
      if (!mob) want = false; else if (y > 8) want = true; else if (y <= 1) want = false;
      if (want === off) return;
      off = want; lt.classList.toggle('off', off);
      if (off) lp.style.setProperty('--eh', (lh.offsetTop + lh.offsetHeight + 6) + 'px'); else lp.style.removeProperty('--eh');
    }
    ls.addEventListener('scroll', upd, { passive: true }); window.addEventListener('resize', upd);
  })();
  /* phone: the Folders title fades away once the list scrolls and comes back at the top, like the big title in the notes view */
  (function () {
    var fl = q('#folderList'), h = q('.side .side-head h2');
    if (!fl || !h) return;
    var off = false;
    function upd() {
      var mob = window.innerWidth <= 600, y = fl.scrollTop, want = off;
      if (!mob) want = false; else if (y > 8) want = true; else if (y <= 1) want = false;
      if (want === off) return;
      off = want; h.classList.toggle('off', off);
    }
    fl.addEventListener('scroll', upd, { passive: true }); window.addEventListener('resize', upd);
  })();
})();
