/* Phones: swipe right from the left quarter of the screen to go back (note to list, list to folders). */
(function () {
  'use strict';
  var NA = window.NA, app = document.getElementById('app'); if (!NA || !app) return;
  var sx = 0, sy = 0, t0 = 0, on = false;
  function blocked(t) {
    if (document.getElementById('settings').classList.contains('on')) return true;
    if (!document.getElementById('dlg').hidden || !document.getElementById('preview').hidden) return true;
    if (document.getElementById('tb').classList.contains('finding')) return true;
    return !!(t && t.closest && t.closest('.att[data-k="draw"],#drawTray,.drwgrid,.menu,input,textarea,[contenteditable="true"] table,.row.swo,.swa'));
  }
  document.addEventListener('touchstart', function (e) {
    on = false; if (!NA.mobile() || e.touches.length !== 1) return;
    var t = e.touches[0]; if (t.clientX > Math.max(60, innerWidth * 0.25)) return;
    if (blocked(e.target)) return;
    sx = t.clientX; sy = t.clientY; t0 = Date.now(); on = true;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!on) return; var t = e.touches[0], dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
    if (dy > 45 && dy > dx) { on = false; return; }
    if (dx > 70 && dy < 60 && Date.now() - t0 < 700) {
      on = false; var v = app.dataset.view, b = v === 'note' ? 'btnBackList' : v === 'list' ? 'btnBackFolders' : null;
      if (b) document.getElementById(b).click();
    }
  }, { passive: true });
  document.addEventListener('touchend', function () { on = false; }, { passive: true });
  document.addEventListener('touchcancel', function () { on = false; }, { passive: true });
})();
