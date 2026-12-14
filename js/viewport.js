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
