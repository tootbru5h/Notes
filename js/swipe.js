/* Phones: drag right from the left edge to go back (note to list, list to folders).
   The page follows the finger, so a slow drag lets you peek at the page behind it until you let go. */
(function () {
  'use strict';
  var NA = window.NA, app = document.getElementById('app'); if (!NA || !app) return;
  var sx = 0, sy = 0, t0 = 0, lx = 0, lt = 0, vel = 0, on = false, drag = false, cur = null, prev = null, W = 1, restOp = '';
  function blocked(t) {
    if (document.getElementById('settings').classList.contains('on')) return true;
    if (!document.getElementById('dlg').hidden || !document.getElementById('preview').hidden) return true;
    if (document.getElementById('tb').classList.contains('finding')) return true;
    return !!(t && t.closest && t.closest('#drawSheet,.att[data-k="draw"],#drawTray,.drwgrid,.menu,input,textarea,[contenteditable="true"] table,.row.swo,.swa'));
  }
  function panes() {
    var v = app.dataset.view;
    if (v === 'note') return { cur: app.querySelector('.editpane'), prev: app.querySelector('.listpane'), back: 'btnBackList' };
    if (v === 'list') return { cur: app.querySelector('.listpane'), prev: app.querySelector('.side'), back: 'btnBackFolders' };
    return null;
  }
  function paint(dx) {
    var p = Math.min(1, Math.max(0, dx / W));
    cur.style.transform = 'translateX(' + dx + 'px)';
    cur.style.borderRadius = (32 * Math.min(1, dx / 90)).toFixed(1) + 'px';
    prev.style.transform = 'translateX(' + (-30 * (1 - p)) + '%)';
    prev.style.opacity = String(0.7 + 0.3 * p);
  }
  function clear(delay, go) {
    [cur, prev].forEach(function (el) { if (!el) return; el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; el.style.boxShadow = ''; });
    if (cur) { cur.style.transition = 'transform var(--dur) var(--ease), opacity var(--dur) var(--ease), border-radius var(--dur) var(--ease)'; cur.style.borderRadius = go ? '32px' : '0px'; }
    var pv = prev, cv = cur, d = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur')) || 450) + 80;
    if (pv) setTimeout(function () { pv.style.visibility = ''; pv.style.pointerEvents = ''; }, delay || 0);
    if (cv) setTimeout(function () { cv.style.borderRadius = ''; cv.style.overflow = ''; cv.style.transition = ''; }, d);
  }
  function finish(go) {
    var c = cur, p = prev, back = panes() && panes().back;
    drag = false; on = false;
    if (go && back && c && p) {
      /* slide the page the rest of the way off the screen, then switch views with no transitions so nothing jumps */
      var T = 'transform 340ms cubic-bezier(.22,.8,.24,1), opacity 340ms ease, border-radius 340ms ease';
      c.style.transition = p.style.transition = T;
      c.style.borderRadius = '32px'; c.style.transform = 'translateX(' + W + 'px)';
      p.style.transform = 'translateX(0)'; p.style.opacity = '1';
      cur = prev = null;
      setTimeout(function () {
        app.classList.add('nosw');
        document.getElementById(back).click();
        [c, p].forEach(function (el) { el.style.transition = 'none'; el.style.transform = ''; el.style.opacity = ''; el.style.boxShadow = ''; el.style.borderRadius = ''; el.style.overflow = ''; el.style.visibility = ''; el.style.pointerEvents = ''; });
        requestAnimationFrame(function () { requestAnimationFrame(function () { app.classList.remove('nosw'); [c, p].forEach(function (el) { el.style.transition = ''; }); }); });
      }, 350);
      return;
    }
    clear(go ? 50 : (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur')) || 450) + 60, go);
    cur = prev = null;
  }
  document.addEventListener('touchstart', function (e) {
    on = false; drag = false; if (!NA.mobile() || e.touches.length !== 1) return;
    var t = e.touches[0], inEd = !!(e.target && e.target.closest && e.target.closest('#ed')), sel = window.getSelection();
    /* over note text only the very edge goes back, so selecting words and dragging the selection handles is never taken over by the swipe */
    if (t.clientX > (inEd ? 22 : Math.max(60, innerWidth * 0.25))) return;
    if (inEd && sel && !sel.isCollapsed) return;
    if (blocked(e.target)) return;
    if (!panes()) return;
    sx = lx = t.clientX; sy = t.clientY; t0 = lt = Date.now(); vel = 0; on = true;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!on) return; var t = e.touches[0], dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
    if (!drag) {
      if (dy > 12 && dy > dx) { on = false; return; }
      if (dx < 10) return;
      var pn = panes(); if (!pn || !pn.cur || !pn.prev) { on = false; return; }
      cur = pn.cur; prev = pn.prev; W = innerWidth; drag = true;
      cur.style.transition = prev.style.transition = 'none';
      prev.style.visibility = 'visible'; prev.style.pointerEvents = 'none';
      cur.style.boxShadow = '-10px 0 30px rgba(0,0,0,.07)'; cur.style.borderRadius = '0px'; cur.style.overflow = 'hidden';
    }
    if (e.cancelable) e.preventDefault();
    var now = Date.now(), dt = now - lt; if (dt > 0) vel = (t.clientX - lx) / dt; lx = t.clientX; lt = now;
    paint(Math.max(0, dx));
  }, { passive: false });
  function end(e) {
    if (!drag) { on = false; return; }
    var t = (e.changedTouches && e.changedTouches[0]) || null, dx = t ? t.clientX - sx : 0;
    finish(dx > W * 0.38 || vel > 0.5);
  }
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', function () { if (drag) finish(false); on = false; }, { passive: true });
})();
