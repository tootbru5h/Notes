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
})();
