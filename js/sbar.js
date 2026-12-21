/* Scrollbar for the lists that scroll under the blurred header and bottom bar.
   The native bar would run the full height of the list, up into the blur. This one only runs between the header and the bottom bar. */
(function () {
  'use strict';
  function attach(pane, sc) {
    if (!pane || !sc) return;
    var t = document.createElement('div'), hideT = 0, drag = null; t.className = 'nsb'; t.setAttribute('aria-hidden', 'true'); pane.appendChild(t);
    function geo() {
      var cs = getComputedStyle(pane), et = parseFloat(cs.getPropertyValue('--et')) || 0, eb = parseFloat(cs.getPropertyValue('--eb')) || 0;
      var top = et + 6, trackH = Math.max(0, pane.clientHeight - et - eb - 12), sh = sc.scrollHeight, ch = sc.clientHeight;
      var th = Math.max(36, trackH * ch / sh);
      return { top: top, trackH: trackH, sh: sh, ch: ch, th: th, max: sh - ch };
    }
    function upd(show) {
      var g = geo();
      if (g.max <= 1 || g.trackH < 40) { t.style.display = 'none'; return; }
      t.style.display = 'block'; t.style.height = g.th + 'px';
      t.style.transform = 'translateY(' + (g.top + (g.trackH - g.th) * (sc.scrollTop / g.max)) + 'px)';
      if (show) { t.classList.add('on'); clearTimeout(hideT); if (!drag) hideT = setTimeout(function () { t.classList.remove('on'); }, 900); }
    }
    sc.addEventListener('scroll', function () { upd(true); }, { passive: true });
    window.addEventListener('resize', function () { upd(false); });
    if (window.ResizeObserver) { var ro = new ResizeObserver(function () { upd(false); }); ro.observe(sc); ro.observe(pane); }
    if (window.MutationObserver) new MutationObserver(function () { upd(false); }).observe(sc, { childList: true, subtree: true });
    t.addEventListener('pointerdown', function (e) {
      var g = geo(); drag = { y: e.clientY, s: sc.scrollTop, g: g }; t.setPointerCapture(e.pointerId); t.classList.add('on', 'drag'); clearTimeout(hideT); e.preventDefault();
    });
    t.addEventListener('pointermove', function (e) {
      if (!drag) return; var g = drag.g; sc.scrollTop = drag.s + (e.clientY - drag.y) * g.max / Math.max(1, g.trackH - g.th);
    });
    function end() { if (!drag) return; drag = null; t.classList.remove('drag'); hideT = setTimeout(function () { t.classList.remove('on'); }, 900); }
    t.addEventListener('pointerup', end); t.addEventListener('pointercancel', end);
  }
  attach(document.getElementById('listPane'), document.getElementById('notes'));
  attach(document.querySelector('.side'), document.getElementById('folderList'));
})();
