/* Find in note: expanding search pill, highlights via the CSS Custom Highlight API (no edits to the note) */
(function () {
  var NA = window.NA, $ = NA.$, ed = NA.Editor.el, sc = $('#edScroll');
  var box = $('#fnd'), q = $('#fndQ'), ct = $('#fndCt'), go = $('#btnFind'), tb = $('#tb');
  var hl = window.CSS && CSS.highlights && window.Highlight ? { all: new Highlight(), cur: new Highlight() } : null;
  if (hl) { CSS.highlights.set('find', hl.all); CSS.highlights.set('find-cur', hl.cur); }
  var ranges = [], idx = -1, open = false, mo = null, t = 0;

  function scan() {
    ranges = []; var v = q.value.trim().toLowerCase();
    if (v) {
      var w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return n.parentNode && n.parentNode.closest && n.parentNode.closest('.att') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } }), n;
      while ((n = w.nextNode())) {
        var tx = n.nodeValue.toLowerCase(), i = 0;
        while ((i = tx.indexOf(v, i)) >= 0) { var r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + v.length); ranges.push(r); i += v.length; }
      }
    }
    if (idx >= ranges.length || idx < 0) idx = ranges.length ? 0 : -1;
    paint(false);
  }
  function paint(scroll) {
    if (hl) { hl.all.clear(); hl.cur.clear(); ranges.forEach(function (r, i) { (i === idx ? hl.cur : hl.all).add(r); }); }
    ct.textContent = !q.value.trim() ? '' : ranges.length ? (idx + 1) + '/' + ranges.length : 'No results';
    box.classList.toggle('none', !!q.value.trim() && !ranges.length);
    if (scroll && ranges[idx]) {
      var rc = ranges[idx].getBoundingClientRect(), sr = sc.getBoundingClientRect();
      if (rc.top < sr.top + 80 || rc.bottom > sr.bottom - 80) sc.scrollTo({ top: sc.scrollTop + rc.top - sr.top - sr.height / 3, behavior: 'smooth' });
    }
  }
  function step(d) { if (!ranges.length) return; idx = (idx + d + ranges.length) % ranges.length; paint(true); }
  function setOpen(v) {
    open = !!v; box.classList.toggle('open', open); tb.classList.toggle('finding', open);
    q.tabIndex = open ? 0 : -1; Array.prototype.forEach.call(box.querySelectorAll('.fnd-b'), function (b) { b.tabIndex = open ? 0 : -1; });
    go.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      setTimeout(function () { q.focus(); q.select(); }, 60);
      if (!mo) { mo = new MutationObserver(function () { clearTimeout(t); t = setTimeout(scan, 120); }); }
      mo.observe(ed, { childList: true, subtree: true, characterData: true });
      scan();
    } else {
      if (box.contains(document.activeElement)) document.activeElement.blur();
      if (mo) mo.disconnect(); ranges = []; idx = -1; if (hl) { hl.all.clear(); hl.cur.clear(); } ct.textContent = ''; box.classList.remove('none');
    }
  }
  go.addEventListener('click', function (e) { e.preventDefault(); if (go.disabled) return; setOpen(!open); });
  /* wide screens: the pill is always visible, clicking into it starts a search */
  q.addEventListener('focus', function () { if (!open && innerWidth > 600) setOpen(true); });
  document.addEventListener('pointerdown', function (e) { if (open && !box.contains(e.target) && !go.contains(e.target)) setOpen(false); }, true);
  $('#fndX').addEventListener('click', function (e) { e.preventDefault(); setOpen(false); });
  $('#fndPrev').addEventListener('click', function (e) { e.preventDefault(); step(-1); q.focus(); });
  $('#fndNext').addEventListener('click', function (e) { e.preventDefault(); step(1); q.focus(); });
  q.addEventListener('input', function () { idx = 0; scan(); paint(true); });
  q.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'f' && NA.noteOpen && NA.noteOpen() && !go.disabled) { e.preventDefault(); setOpen(true); }
  });
  /* new note selected: re-run the search on its text */
  window.addEventListener('na:note', function () { if (open) setTimeout(scan, 60); });
  /* narrow note pane: the search drops to its own row under the toolbar */
  (function () {
    var pane = $('#editPane'), grp = tb.querySelector('.tbgrp'), back = $('#btnBackList');
    function fit() {
      var extra = 56 + (back && back.offsetParent ? back.offsetWidth + 8 : 0), gw = Math.max(grp.scrollWidth, grp.offsetWidth), sp = pane.clientWidth - gw - extra, wide = innerWidth > 600;
      /* the tools come first: search only becomes a field once all of them fit with room to spare, until then it stays a round button */
      var full = sp >= 230 + 86, flex = wide && !full && sp >= 150;
      tb.classList.remove('narrow');
      /* room for the full pill and the undo pill, a shorter pill that fills the gap, or just the round button */
      tb.classList.toggle('flexp', flex); tb.classList.toggle('compact', wide && !full && !flex);
      if (flex) tb.style.setProperty('--fw', Math.min(230, Math.floor(sp)) + 'px'); else tb.style.removeProperty('--fw');
    }
    if (window.ResizeObserver) new ResizeObserver(fit).observe(pane); window.addEventListener('resize', fit); fit(); setTimeout(fit, 300);
  })();
  NA.find = { open: function () { setOpen(true); }, close: function () { setOpen(false); } };
})();
