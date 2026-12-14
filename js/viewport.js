/* Phones: while the keyboard is open, iOS slides the visible area over the page and the top bar scrolls out of sight.
   Keep the app inside the visible area instead, so the back button and toolbar stay on screen and only the note area shrinks. */
(function () {
  'use strict';
  var vv = window.visualViewport, root = document.documentElement; if (!vv) return;
  var raf = 0;
  function apply() {
    raf = 0;
    var kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop), up = innerWidth <= 600 && (kb > 80 || vv.offsetTop > 8);
    if (up) {
      root.style.setProperty('--vvt', Math.round(vv.offsetTop) + 'px'); root.style.setProperty('--vvh', Math.round(vv.height) + 'px'); root.classList.add('vvp');
      var sc = document.getElementById('edScroll'), a = document.activeElement;
      if (a && a.id === 'ed') { var s = getSelection(); if (s.rangeCount) { var rc = s.getRangeAt(0).getBoundingClientRect(), br = sc.getBoundingClientRect(); if (rc.height && rc.bottom > br.bottom - 24) sc.scrollTop += rc.bottom - br.bottom + 60; } }
    } else { root.classList.remove('vvp'); root.style.removeProperty('--vvt'); root.style.removeProperty('--vvh'); }
  }
  function sched() { if (!raf) raf = requestAnimationFrame(apply); }
  vv.addEventListener('resize', sched); vv.addEventListener('scroll', sched);
  document.addEventListener('focusin', function () { setTimeout(sched, 50); setTimeout(sched, 350); });
  document.addEventListener('focusout', function () { setTimeout(sched, 50); setTimeout(sched, 350); });
})();

/* The strip under the status bar takes the colour of the page that is showing. */
(function () {
  'use strict';
  var app = document.getElementById('app'), meta = document.querySelector('meta[name="theme-color"]'), root = document.documentElement;
  if (!app) return;
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
  Array.prototype.forEach.call(document.querySelectorAll('meta[name="theme-color"][media]'), function (m) { m.remove(); });
  function bg(el) { while (el) { var c = getComputedStyle(el).backgroundColor; if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c; el = el.parentElement; } return getComputedStyle(document.body).backgroundColor; }
  function sync() {
    var el = null, v = app.dataset.view;
    var st = document.getElementById('settings');
    el = innerWidth <= 600 && st && st.classList.contains('on') ? st : innerWidth <= 600 ? (v === 'note' ? app.querySelector('.editpane') : v === 'list' ? app.querySelector('.listpane') : app.querySelector('.side')) : app.querySelector('.editpane');
    var c = el ? bg(el) : getComputedStyle(root).getPropertyValue('--bg') || bg(document.body);
    if (meta.getAttribute('content') !== c) meta.setAttribute('content', c); if (root.style.backgroundColor !== c) root.style.backgroundColor = c; if (document.body.style.backgroundColor !== c) document.body.style.backgroundColor = c;
  }
  new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ['data-view'] });
  var stEl = document.getElementById('settings'); if (stEl) new MutationObserver(sync).observe(stEl, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme', 'style', 'class'] });
  window.addEventListener('resize', sync); window.addEventListener('na-settings', sync);
  setTimeout(sync, 60); setTimeout(sync, 600);
})();

/* Phones: the undo pill and the pencil tray live inside the app box, which already follows the visible area above the keyboard,
   so they never depend on layout-viewport maths. */
(function () {
  'use strict';
  var mq = window.matchMedia('(max-width:600px)');
  function dock() {
    var app = document.getElementById('app'); if (!app) return;
    ['histBar', 'drawTray'].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      if (mq.matches) { if (el.parentNode !== app) app.appendChild(el); }
      else if (el.parentNode === app) document.body.appendChild(el);
    });
  }
  dock(); window.addEventListener('load', dock); window.addEventListener('resize', dock);
  if (mq.addEventListener) mq.addEventListener('change', dock);
  setTimeout(dock, 300); setTimeout(dock, 1200);
})();
