/* Phones: while the keyboard is open, iOS slides the visible area over the page and the top bar scrolls out of sight.
   Keep the app inside the visible area instead, so the back button and toolbar stay on screen and only the note area shrinks. */
(function () {
  'use strict';
  var vv = window.visualViewport, root = document.documentElement; if (!vv) return;
  var saEl = document.createElement('div'); saEl.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;top:0;left:0;width:1px;height:env(safe-area-inset-top)'; document.body.appendChild(saEl);
  function saH() { return saEl.getBoundingClientRect().height || 0; }
  /* Home Screen app: the page starts below the status bar, the safe-area value reads 0 there, yet the keyboard offset still counts the status bar. Its height is the screen height minus the page height at rest. */
  var STANDALONE = window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches), inset0 = STANDALONE ? Math.max(0, Math.min(80, Math.round(screen.height - innerHeight))) : 0;
  /* measured on an iPhone with the keyboard up: the status bar height alone pins the app about 11px too high, so give that back */
  function topInset() { return Math.max(0, Math.max(saH(), inset0) - (inset0 ? 11 : 0)); }
  var raf = 0, IOS = !!(window.CSS && CSS.supports && CSS.supports('-webkit-touch-callout', 'none'));
  function apply() {
    raf = 0;
    /* where the visible area ends, in page coordinates, and whether a text field has the keyboard up */
    root.style.setProperty('--vvb', Math.round(vv.offsetTop + vv.height) + 'px');
    var fa = document.activeElement, typing = !!fa && (fa.isContentEditable || /^(INPUT|TEXTAREA)$/.test(fa.tagName)), tall = Math.max(screen.height, screen.width);
    root.classList.toggle('kbo', innerWidth <= 600 && typing && vv.height < tall * 0.72);
    var kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop), up = innerWidth <= 600 && (kb > 80 || vv.offsetTop > 8);
    if (up) {
      /* on iOS the reported offset includes the status bar area (safe area), which the pinned app already sits below, so take it off again */
      root.style.setProperty('--vvt', (IOS ? Math.max(0, Math.round(vv.offsetTop - topInset())) : Math.round(vv.offsetTop)) + 'px'); root.style.setProperty('--vvh', Math.round(vv.height) + 'px'); root.classList.add('vvp');
      var sc = document.getElementById('edScroll'), a = document.activeElement;
      if (a && a.id === 'ed') { var s = getSelection(); if (s.rangeCount) { var rc = s.getRangeAt(0).getBoundingClientRect(), br = sc.getBoundingClientRect(); if (rc.height && rc.bottom > br.bottom - 24) sc.scrollTop += rc.bottom - br.bottom + 60; } }
    } else { root.classList.remove('vvp'); root.style.removeProperty('--vvt'); root.style.removeProperty('--vvh'); }
  }
  function sched() { if (!raf) raf = requestAnimationFrame(apply); }
  vv.addEventListener('resize', sched); vv.addEventListener('scroll', sched);
  document.addEventListener('focusin', function () { sched(); setTimeout(sched, 50); setTimeout(sched, 350); });
  document.addEventListener('focusout', function () { setTimeout(sched, 50); setTimeout(sched, 350); });
  window.addEventListener('orientationchange', function () { setTimeout(sched, 200); }); window.addEventListener('resize', sched); sched();
})();

/* The strip under the status bar takes the colour of the page that is showing. */
(function () {
  'use strict';
  var app = document.getElementById('app'), meta = document.querySelector('meta[name="theme-color"]'), root = document.documentElement;
  if (!app) return;
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
  Array.prototype.forEach.call(document.querySelectorAll('meta[name="theme-color"][media]'), function (m) { m.remove(); });
  function bg(el) { while (el) { var c = getComputedStyle(el).backgroundColor; if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c; el = el.parentElement; } return getComputedStyle(document.body).backgroundColor; }
  var lastKey = '';
  function sync(force) {
    /* the keyboard moves the visible area many times a second; only redo the colour lookup when something that can change it changed */
    var key = [app.dataset.view, innerWidth <= 600, (document.getElementById('settings') || {}).className, root.getAttribute('data-theme'), (root.getAttribute('style') || '').replace(/--(vvb|vvt|vvh|sbc)\s*:[^;]*;?/g, '').replace(/background-color\s*:[^;]*;?/g, ''), root.className.replace(/\b(kbo|vvp)\b/g, '')].join('|');
    if (force !== true && key === lastKey) return; lastKey = key;
    var el = null, v = app.dataset.view;
    var st = document.getElementById('settings');
    el = innerWidth <= 600 && st && st.classList.contains('on') ? st : innerWidth <= 600 ? (v === 'note' ? app.querySelector('.editpane') : v === 'list' ? app.querySelector('.listpane') : app.querySelector('.side')) : app.querySelector('.editpane');
    var c = el ? bg(el) : getComputedStyle(root).getPropertyValue('--bg') || bg(document.body);
    if (meta.getAttribute('content') !== c) meta.setAttribute('content', c); root.style.setProperty('--sbc', c); if (root.style.backgroundColor !== c) root.style.backgroundColor = c; if (document.body.style.backgroundColor !== c) document.body.style.backgroundColor = c;
  }
  new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ['data-view'] });
  var stEl = document.getElementById('settings'); if (stEl) new MutationObserver(sync).observe(stEl, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme', 'style', 'class'] });
  window.addEventListener('resize', function () { sync(); }); window.addEventListener('na-settings', function () { sync(true); });
  setTimeout(function () { sync(true); }, 60); setTimeout(function () { sync(true); }, 600);
})();


/* Add ?dbg=1 to the address to see the numbers that place the bottom controls above the keyboard. */
(function () {
  'use strict';
  if (!window.visualViewport) return;
  var vv = window.visualViewport, d = document.createElement('div'), urlOn = /[?&]dbg=1/.test(location.search), sa = document.createElement('div');
  sa.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;top:0;height:env(safe-area-inset-top)'; document.body.appendChild(sa);
  d.style.cssText = 'position:fixed;left:6px;top:calc(env(safe-area-inset-top) + 64px);z-index:9999;font:11px/1.3 monospace;background:rgba(0,0,0,.72);color:#fff;padding:4px 6px;border-radius:6px;pointer-events:none';
  document.body.appendChild(d);
  function u() {
    var on = urlOn || !!(window.NA && NA.S && NA.S.dbg); d.style.display = on ? '' : 'none'; if (!on) return;
    var R = function (id) { var e = document.getElementById(id); return e ? Math.round(e.getBoundingClientRect().top) : '-'; };
    d.textContent = 'inner ' + innerWidth + 'x' + innerHeight + ' vv ' + Math.round(vv.width) + 'x' + Math.round(vv.height) + ' vvTop ' + Math.round(vv.offsetTop) + ' scrollY ' + Math.round(scrollY) + ' safeTop ' + Math.round(sa.getBoundingClientRect().height) + ' inset0 ' + inset0 + ' scr ' + screen.width + 'x' + screen.height + ' app ' + R('app') + ' tb ' + R('tb') + ' kbo ' + document.documentElement.classList.contains('kbo') + ' vvp ' + document.documentElement.classList.contains('vvp') + ' vvtVar ' + getComputedStyle(document.documentElement).getPropertyValue('--vvt');
  }
  vv.addEventListener('resize', u); vv.addEventListener('scroll', u); setInterval(u, 400); u();
})();

/* the "Edited ..." stamp hides while note text runs underneath it */
(function () {
  var dd = document.getElementById('docDate'), ed = document.getElementById('ed'), sc = document.getElementById('edScroll'), raf = 0;
  if (!dd || !ed) return;
  function hit() {
    if (dd.hidden) return false;
    var d = dd.getBoundingClientRect(); if (!d.width) return false;
    var w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT), t, rg = document.createRange();
    while ((t = w.nextNode())) {
      if (!t.nodeValue.trim()) continue;
      var p = t.parentNode.getBoundingClientRect(); if (p.bottom < d.top - 4 || p.top > d.bottom + 4) continue;
      rg.selectNodeContents(t);
      var rs = rg.getClientRects();
      for (var i = 0; i < rs.length; i++) { var r = rs[i]; if (r.right > d.left - 6 && r.left < d.right + 6 && r.bottom > d.top - 2 && r.top < d.bottom + 2) return true; }
    }
    return false;
  }
  function run() { raf = 0; dd.classList.toggle('ovl', hit()); }
  function sched() { if (!raf) raf = requestAnimationFrame(run); }
  var slowT = 0; /* while typing, check once the typing pauses instead of on every key */
  ['input', 'keyup'].forEach(function (ev) { ed.addEventListener(ev, function () { clearTimeout(slowT); slowT = setTimeout(sched, 400); }); });
  ['click', 'focusin'].forEach(function (ev) { ed.addEventListener(ev, sched); });
  window.addEventListener('resize', sched);
  if (sc) sc.addEventListener('scroll', sched, { passive: true });
  if (window.visualViewport) visualViewport.addEventListener('resize', sched);
  new MutationObserver(sched).observe(dd, { childList: true, characterData: true, subtree: true });
  setInterval(sched, 600);
})();


/* Home Screen app on iOS 26: inset is 0, so give the status-bar colour strip a real height */
(function () {
  var st = window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  if (!st || innerWidth > 600) return;
  var pr = document.createElement('div'); pr.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top);width:1px;visibility:hidden'; document.body.appendChild(pr);
  var h = pr.getBoundingClientRect().height; pr.remove();
  if (h < 1) document.documentElement.classList.add('sbs');
})();
