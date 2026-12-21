/* Short cursor: the browser draws the text cursor as tall as the whole line (letters plus line spacing).
   With "Short cursor" on, the native cursor is hidden and a bar sized to the letters is drawn in its place. */
(function () {
  'use strict';
  var ed = document.getElementById('ed'), doc = document.getElementById('doc'); if (!ed || !doc) return;
  var bar = document.createElement('div'); bar.className = 'tcaret'; bar.setAttribute('aria-hidden', 'true'); doc.appendChild(bar);
  var raf = 0, last = '';
  function hide() { bar.classList.remove('on'); last = ''; }
  function place() {
    raf = 0;
    if (!document.documentElement.classList.contains('shortcaret')) return hide();
    var s = window.getSelection();
    if (!s || !s.rangeCount || !s.isCollapsed || document.activeElement !== ed || !ed.contains(s.anchorNode)) return hide();
    var r = s.getRangeAt(0), n = r.startContainer, el = n.nodeType === 1 ? n : n.parentElement; if (!el) return hide();
    var cs = getComputedStyle(el), fs = parseFloat(cs.fontSize) || 17, h = fs * 1.2, q = null, rs = r.getClientRects(), i;
    for (i = 0; i < rs.length; i++) if (rs[i].height > 0) { q = rs[i]; break; }
    var x, top, lineH;
    if (q) { x = q.left; top = q.top; lineH = q.height; }
    else {
      var b = el.getBoundingClientRect(); x = b.left + (parseFloat(cs.paddingLeft) || 0); top = b.top + (parseFloat(cs.paddingTop) || 0);
      lineH = parseFloat(cs.lineHeight) || fs * 1.2;
    }
    if (lineH > h * 1.08) { top += (lineH - h) / 2; } else { h = lineH; }
    var d = doc.getBoundingClientRect(), L = Math.round((x - d.left - 1) * 10) / 10, T = Math.round((top - d.top) * 10) / 10;
    bar.style.left = L + 'px'; bar.style.top = T + 'px'; bar.style.height = Math.round(h * 10) / 10 + 'px';
    var key = L + ',' + T;
    if (key !== last) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; last = key; }
    bar.classList.add('on');
  }
  function sched() { if (!raf) raf = requestAnimationFrame(place); }
  document.addEventListener('selectionchange', sched);
  ['input', 'keyup', 'focus', 'blur', 'compositionend'].forEach(function (t) { ed.addEventListener(t, sched); });
  window.addEventListener('resize', sched);
  if (window.ResizeObserver) new ResizeObserver(sched).observe(ed);
})();
