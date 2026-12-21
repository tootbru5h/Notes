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
    if (!document.documentElement.classList.contains('shortcaret') || navigator.maxTouchPoints > 0) return hide();
    var s = window.getSelection();
    if (!s || !s.rangeCount || !s.isCollapsed || document.activeElement !== ed || !ed.contains(s.anchorNode)) return hide();
    var r = s.getRangeAt(0), n = r.startContainer, el = n.nodeType === 1 ? n : n.parentElement; if (!el) return hide();
    var cs = getComputedStyle(el), fs = parseFloat(cs.fontSize) || 17, h = fs * 1.2, q = null, x, top, gh, rs, g, i;
    /* iOS Safari reports odd boxes for a collapsed range, so measure the neighbouring letter instead: its box is always the real text box */
    if (n.nodeType === 3) {
      var o = r.startOffset, len = n.nodeValue.length;
      if (o > 0 && /\S|\s/.test(n.nodeValue.charAt(o - 1)) && n.nodeValue.charAt(o - 1) !== '\n') {
        g = document.createRange(); g.setStart(n, o - 1); g.setEnd(n, o); rs = g.getClientRects();
        for (i = rs.length - 1; i >= 0; i--) if (rs[i].height > 0) { q = rs[i]; x = q.right; break; }
      }
      if (!q && o < len) {
        g = document.createRange(); g.setStart(n, o); g.setEnd(n, o + 1); rs = g.getClientRects();
        for (i = 0; i < rs.length; i++) if (rs[i].height > 0) { q = rs[i]; x = q.left; break; }
      }
    }
    if (q) { gh = q.height; top = q.top + (gh - Math.min(h, gh)) / 2; h = Math.min(h, gh); }
    else {
      rs = r.getClientRects(); for (i = 0; i < rs.length; i++) if (rs[i].height > 0) { q = rs[i]; break; }
      if (q) { x = q.left; top = q.top; gh = q.height; }
      else {
        var b = el.getBoundingClientRect(); x = b.left + (parseFloat(cs.paddingLeft) || 0); top = b.top + (parseFloat(cs.paddingTop) || 0);
        gh = parseFloat(cs.lineHeight) || fs * 1.2;
      }
      if (gh > h * 1.08) { top += (gh - h) / 2; } else { h = gh; }
    }
    var d = doc.getBoundingClientRect(), L = Math.round((x - d.left - 1 + doc.scrollLeft - doc.clientLeft) * 10) / 10, T = Math.round((top - d.top + doc.scrollTop - doc.clientTop) * 10) / 10;
    bar.style.left = L + 'px'; bar.style.top = T + 'px'; bar.style.height = Math.round(h * 10) / 10 + 'px';
    var key = L + ',' + T;
    if (key !== last) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; last = key; }
    bar.classList.add('on');
  }
  function sched() { if (!raf) raf = requestAnimationFrame(place); }
  document.addEventListener('selectionchange', sched);
  ['input', 'keyup', 'focus', 'blur', 'compositionend'].forEach(function (t) { ed.addEventListener(t, sched); });
  window.addEventListener('resize', sched);
  window.addEventListener('scroll', sched, true);
  if (window.visualViewport) { visualViewport.addEventListener('resize', sched); visualViewport.addEventListener('scroll', sched); }
  if (window.ResizeObserver) new ResizeObserver(sched).observe(ed);
})();
