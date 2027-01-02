/* Editor engine: collapsible lists, checklists, tables, line dragging, undo/redo (unlimited).
   Ported from the Travel notes panel and extended with block styles, attachments and per-note history. */
(function () {
  'use strict';
  var NA = window.NA, $ = NA.$, esc = NA.esc;
  var ed = $('#ed'), pan = $('#editPane');
  var timer = 0, lastRange = null, drag0El = null, setReorder = null;
  var LISTCLS = { ul: '', ck: 'ck', dash: 'dash', num: 'num' };
  var BLOCKS = ['t-title', 't-head', 't-sub', 't-mono', 't-quote', 't-body'];
  var ALLOWED_DIV = { cl: 1, clh: 1, clb: 1, att: 1, 't-title': 1, 't-head': 1, 't-sub': 1, 't-mono': 1, 't-quote': 1, 't-body': 1, rule: 1 };

  /* on touch screens wait longer before saving: a save that lands between a word and the space can make iOS drop its autocorrect */
  var QMS = navigator.maxTouchPoints > 0 ? 1600 : 350;
  function queue() { clearTimeout(timer); timer = setTimeout(flush, QMS); }
  function flush() { clearTimeout(timer); timer = 0; if (NA.onEdit) NA.onEdit(); }

  /* ---------- sanitising ---------- */
  function clean(html) {
    var t = document.createElement('template'); t.innerHTML = html || '';
    var OK = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, STRIKE: 1, A: 1, UL: 1, LI: 1, DIV: 1, P: 1, BR: 1, TABLE: 1, TBODY: 1, TR: 1, TD: 1, SPAN: 1 };
    (function walk(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || !OK[c.tagName]) {
          if (c.nodeType === 1 && /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED)$/.test(c.tagName)) { c.remove(); return; }
          if (c.nodeType === 1) { walk(c); while (c.firstChild) n.insertBefore(c.firstChild, c); }
          c.remove(); return;
        }
        var tag = c.tagName, keep = {}, cls = [];
        if (tag === 'A') { var h = c.getAttribute('href') || ''; if (/^(https?:|mailto:)/i.test(h)) keep.href = h; }
        if (tag === 'UL') { var uc = (c.className || '').split(/\s+/).filter(function (x) { return x === 'ck' || x === 'dash' || x === 'num'; })[0]; if (uc) cls.push(uc); }
        if (tag === 'LI' && c.getAttribute('data-done') === '1') keep['data-done'] = '1';
        if (tag === 'LI' && /^[1-4]$/.test(c.getAttribute('data-ind') || '')) keep['data-ind'] = c.getAttribute('data-ind');
        if (tag === 'DIV') {
          cls = (c.className || '').split(/\s+/).filter(function (x) { return ALLOWED_DIV[x]; });
          if (cls.indexOf('cl') >= 0) keep['data-open'] = c.getAttribute('data-open') === '0' ? '0' : '1';
          if (cls.indexOf('rule') >= 0) { keep.contenteditable = 'false'; c.innerHTML = ''; }
          if (cls.indexOf('att') >= 0) {
            ['data-aid', 'data-k', 'data-w', 'data-ar', 'data-h', 'data-grid'].forEach(function (k) { var v = c.getAttribute(k); if (v && /^[\w.\-]{1,80}$/.test(v)) keep[k] = v; });
            if (c.getAttribute('data-k') === 'draw') { var sv = c.getAttribute('data-sv') || ''; if (/^[\w.,:|\-]{0,400000}$/.test(sv)) keep['data-sv'] = sv; }
            c.innerHTML = '';
          }
        }
        if (tag === 'TABLE') { cls.push('nt'); var w = c.getAttribute('data-w') || ''; if (/^[\d.,]{1,200}$/.test(w)) keep['data-w'] = w; }
        if (tag === 'TR') { var rh = c.getAttribute('data-h') || ''; if (/^[\d.]{1,8}$/.test(rh)) keep['data-h'] = rh; }
        if (tag === 'SPAN') {
          var st = c.getAttribute('style') || '', m = st.match(/background-color:\s*([^;]+)/i);
          if (m && !/transparent|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/i.test(m[1]) && /^[#\w(),.\s%]+$/.test(m[1])) keep.style = 'background-color:' + m[1].trim();
          else { walk(c); while (c.firstChild) n.insertBefore(c.firstChild, c); c.remove(); return; }
        }
        Array.prototype.slice.call(c.attributes).forEach(function (a) { c.removeAttribute(a.name); });
        Object.keys(keep).forEach(function (k) { c.setAttribute(k, keep[k]); });
        if (cls.length) c.className = cls.join(' ');
        walk(c);
      });
    })(t.content);
    var d = document.createElement('div'); d.appendChild(t.content); return d.innerHTML;
  }

  /* ---------- selection helpers ---------- */
  function elOf(n) { return n && (n.nodeType === 1 ? n : n.parentNode); }
  function isBox(n) { return n === ed || (n.nodeType === 1 && n.classList.contains('clb')); }
  function isBlk(n) { return n && n.nodeType === 1 && /^(DIV|P|UL|LI|TABLE)$/.test(n.tagName); }
  function caretIn(block) {
    var s = window.getSelection(); if (!s.rangeCount) return 0;
    var r = document.createRange(); r.selectNodeContents(block);
    try { r.setEnd(s.anchorNode, s.anchorOffset); } catch (err) { return 0; }
    return r.toString().length;
  }
  function putCaret(el, off) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), t, r = document.createRange();
    while ((t = w.nextNode())) { if (off <= t.length) { r.setStart(t, off); break; } off -= t.length; }
    if (!t) { r.selectNodeContents(el); r.collapse(false); } else r.collapse(true);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  function lineOf(n) {
    var e = n; if (!e || (!ed.contains(e) && e !== ed)) return null;
    while (e && e.parentNode && !isBox(e.parentNode) && e !== ed) e = e.parentNode;
    if (!e || e === ed) return null;
    if (isBlk(e)) return e;
    var box = e.parentNode, start = e, end = e;
    while (start.previousSibling && !isBlk(start.previousSibling) && start.previousSibling.nodeName !== 'BR') start = start.previousSibling;
    while (end.nextSibling && !isBlk(end.nextSibling) && end.nodeName !== 'BR') end = end.nextSibling;
    var d = document.createElement('div'); box.insertBefore(d, start);
    var stop = end.nextSibling, x = start;
    while (x && x !== stop) { var nx = x.nextSibling; d.appendChild(x); if (x.nodeName === 'BR') break; x = nx; }
    return d;
  }
  function anchorLine(s) { var an = s.anchorNode; return lineOf(an.nodeType === 3 ? an : (an === ed ? ed.childNodes[s.anchorOffset] || null : an)); }
  function selLines(range) {
    var out = [];
    function add(box) {
      Array.prototype.forEach.call(box.children, function (n) {
        if (n.tagName === 'UL') { Array.prototype.forEach.call(n.children, function (li) { if (li.tagName === 'LI' && range.intersectsNode(li)) out.push(li); }); return; }
        if (n.classList.contains('cl')) { var bd = n.querySelector('.clb'); if (bd) add(bd); return; }
        if (n.tagName === 'DIV' && range.intersectsNode(n)) out.push(n);
      });
    }
    add(ed); return out;
  }
  function esc2(t) { var d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
  function mkUl(cls) { var u = document.createElement('ul'); if (cls) u.className = cls; return u; }

  /* ---------- lists ---------- */
  function multiList(kind, s) {
    var cls = LISTCLS[kind], range = s.getRangeAt(0), lines = selLines(range);
    lines = lines.filter(function (n, i) {
      if (i < lines.length - 1 || !n.contains(range.endContainer)) return true;
      var pre = document.createRange(); pre.selectNodeContents(n); pre.setEnd(range.endContainer, range.endOffset);
      return pre.toString().length > 0;
    });
    if (lines.length < 2) return false;
    var isK = function (n) { return n.tagName === 'LI' && n.parentNode.className === cls; };
    var off = lines.every(isK), made = [];
    lines.forEach(function (n) {
      var inner = n.innerHTML || '<br>', nn, holder;
      if (n.tagName === 'LI') {
        var ul = n.parentNode, idx = Array.prototype.indexOf.call(ul.children, n), after = Array.prototype.slice.call(ul.children, idx + 1);
        if (off) { nn = document.createElement('div'); nn.innerHTML = inner; holder = nn; }
        else { if (isK(n)) { made.push(n); return; } nn = document.createElement('li'); nn.innerHTML = inner; holder = mkUl(cls); holder.appendChild(nn); if (n.getAttribute('data-done') === '1') nn.setAttribute('data-done', '1'); }
        ul.parentNode.insertBefore(holder, ul.nextSibling);
        if (after.length) { var u2 = mkUl(ul.className); after.forEach(function (x) { u2.appendChild(x); }); holder.parentNode.insertBefore(u2, holder.nextSibling); }
        n.remove(); if (!ul.children.length) ul.remove();
      } else {
        if (off) { made.push(n); return; }
        nn = document.createElement('li'); nn.innerHTML = inner; holder = mkUl(cls); holder.appendChild(nn);
        n.parentNode.replaceChild(holder, n);
      }
      made.push(nn);
    });
    mergeAdjLists();
    var first = made[0], last = made[made.length - 1];
    if (first && last && first.isConnected && last.isConnected) {
      var r = document.createRange(); r.setStart(first, 0); r.setEnd(last, last.childNodes.length);
      s.removeAllRanges(); s.addRange(r);
    }
    return true;
  }
  function toggleList(kind) {
    var cls = LISTCLS[kind], s = window.getSelection(); if (!s.rangeCount) return;
    var a = elOf(s.anchorNode); if (!a || (!ed.contains(a) && a !== ed)) return;
    if (a.closest('table.nt')) return;
    if (!s.isCollapsed && multiList(kind, s)) return;
    if (a.closest('.clh')) return;
    var li = a.closest('li');
    if (li && ed.contains(li)) {
      var ul = li.parentNode;
      if (ul.className !== cls) { if (cls) ul.className = cls; else ul.removeAttribute('class'); return; }
      var off = caretIn(li), d = document.createElement('div');
      d.innerHTML = li.innerHTML || '<br>';
      var after = Array.prototype.slice.call(ul.children, Array.prototype.indexOf.call(ul.children, li) + 1);
      ul.parentNode.insertBefore(d, ul.nextSibling);
      if (after.length) { var ul2 = mkUl(ul.className); after.forEach(function (x) { ul2.appendChild(x); }); d.parentNode.insertBefore(ul2, d.nextSibling); }
      li.remove(); if (!ul.children.length) ul.remove();
      putCaret(d, off); return;
    }
    var blk = anchorLine(s);
    if (!blk) { blk = document.createElement('div'); blk.innerHTML = '<br>'; ed.appendChild(blk); }
    var o = caretIn(blk), nl = mkUl(cls), nli = document.createElement('li');
    nli.innerHTML = blk.innerHTML || '<br>'; nl.appendChild(nli);
    blk.parentNode.replaceChild(nl, blk);
    var pv = nl.previousElementSibling, nx2 = nl.nextElementSibling, same = function (u) { return u && u.tagName === 'UL' && u.className === cls; };
    if (same(pv)) { pv.appendChild(nli); nl.remove(); nl = pv; }
    if (same(nx2)) { while (nx2.firstChild) nl.appendChild(nx2.firstChild); nx2.remove(); }
    putCaret(nli, o);
  }
  function mergeAdjLists() {
    Array.prototype.slice.call(ed.querySelectorAll('ul')).forEach(function (u) {
      var pv = u.previousElementSibling;
      if (u.isConnected && pv && pv.tagName === 'UL' && pv.className === u.className) { while (u.firstChild) pv.appendChild(u.firstChild); u.remove(); }
    });
  }

  /* ---------- block styles ---------- */
  function setBlock(cls) {
    var s = window.getSelection(); if (!s.rangeCount || !ed.contains(s.anchorNode)) return;
    checkpoint(); normalize();
    var lines = s.isCollapsed ? [anchorLine(s)] : selLines(s.getRangeAt(0));
    lines = lines.filter(function (n) { return n && n.tagName === 'DIV' && !/\b(cl|clh|clb|att)\b/.test(n.className); });
    if (!lines.length) return;
    var all = cls !== 't-body' && lines.every(function (n) { return n.classList.contains(cls); });
    lines.forEach(function (n) {
      BLOCKS.forEach(function (b) { n.classList.remove(b); });
      if (!all && cls !== 't-body') n.classList.add(cls);
      if (!n.className && n === ed.firstElementChild) n.classList.add('t-body');
      if (!n.className) n.removeAttribute('class');
    });
    queue();
  }

  /* ---------- structure normalising ---------- */
  function nIsBlk(n) { return n.nodeType === 1 && /^(DIV|P|UL|OL|TABLE)$/.test(n.tagName); }
  function nWrapRuns(box) {
    var kids = Array.prototype.slice.call(box.childNodes), run = [];
    function fl(br) {
      var has = run.some(function (x) { return x.nodeType === 3 ? x.textContent.trim() : x.nodeName !== 'BR'; });
      if (!has) { run.forEach(function (x) { if (x.nodeType === 3) x.remove(); }); run = []; if (br) { var e0 = document.createElement('div'); box.insertBefore(e0, br); e0.appendChild(br); } return; }
      var d = document.createElement('div'); box.insertBefore(d, run[0]);
      run.forEach(function (x) { d.appendChild(x); });
      if (br) br.remove();
      run = [];
    }
    kids.forEach(function (k) { if (nIsBlk(k)) fl(null); else if (k.nodeName === 'BR') fl(k); else run.push(k); });
    fl(null);
  }
  function nFlatten(box) {
    var changed = true;
    while (changed) {
      changed = false;
      Array.prototype.slice.call(box.children).forEach(function (c) {
        if (c.tagName === 'P') { var d = document.createElement('div'); while (c.firstChild) d.appendChild(c.firstChild); box.replaceChild(d, c); c = d; changed = true; }
        if (c.tagName === 'DIV' && !/\b(cl|clh|clb|att)\b/.test(c.className) && Array.prototype.some.call(c.children, nIsBlk)) { while (c.firstChild) box.insertBefore(c.firstChild, c); c.remove(); changed = true; }
      });
    }
    nWrapRuns(box);
  }
  function nCl(cl) {
    var h = null, b0 = null;
    Array.prototype.slice.call(cl.childNodes).forEach(function (c) {
      if (c.nodeType === 1 && c.classList.contains('clh') && !h) { h = c; return; }
      if (c.nodeType === 1 && c.classList.contains('clb')) {
        if (!b0) { b0 = c; return; }
        var line = document.createElement('div'); while (c.firstChild) line.appendChild(c.firstChild); if (!line.firstChild) line.innerHTML = '<br>'; b0.appendChild(line); c.remove(); return;
      }
      if (!b0) { b0 = document.createElement('div'); b0.className = 'clb'; cl.appendChild(b0); }
      b0.appendChild(c);
    });
    if (!h) { h = document.createElement('div'); h.className = 'clh'; h.innerHTML = '<br>'; cl.insertBefore(h, cl.firstChild); }
    if (!b0) { b0 = document.createElement('div'); b0.className = 'clb'; cl.appendChild(b0); }
    cl.insertBefore(h, cl.firstChild);
    Array.prototype.slice.call(b0.querySelectorAll('.cl')).forEach(function (inner) { cl.parentNode.insertBefore(inner, cl.nextSibling); });
    nFlatten(b0);
    if (!b0.children.length) b0.innerHTML = '<div><br></div>';
  }
  function fixAtt(a) {
    var par = a.parentNode; if (!par) return;
    if (!a.nextElementSibling) { var b = document.createElement('div'); b.innerHTML = '<br>'; par.insertBefore(b, a.nextSibling); }
    if (!a.previousElementSibling && par === ed) { var b2 = document.createElement('div'); b2.innerHTML = '<br>'; par.insertBefore(b2, a); }
  }
  /* non-breaking spaces between words (left behind by typing/pasting) make word selection grab several words: turn them into normal spaces */
  function fixNbsp() {
    var w = document.createTreeWalker(ed, 4), n, list = [];
    while ((n = w.nextNode())) if (n.nodeValue.indexOf('\u00a0') >= 0 && !(n.parentNode.closest && n.parentNode.closest('.att,pre,code'))) list.push(n);
    list.forEach(function (t) { var v = t.nodeValue.replace(/([^\s\u00a0])\u00a0(?=[^\s\u00a0])/g, '$1 '); if (v !== t.nodeValue) t.nodeValue = v; });
  }
  function normalize() {
    var s = window.getSelection(), keep = s.rangeCount && ed.contains(s.anchorNode) ? { n: s.anchorNode, o: s.anchorOffset } : null;
    nFlatten(ed);
    Array.prototype.slice.call(ed.children).forEach(function (c) { if (c.classList.contains('cl')) nCl(c); });
    Array.prototype.slice.call(ed.querySelectorAll('.cl')).forEach(function (c) {
      if (!c.textContent.replace(/[\s​﻿]/g, '') && !c.querySelector('table,.att') && !(keep && c.contains(keep.n))) {
        var nx = c.nextElementSibling; c.remove();
        if (nx && nx.tagName === 'DIV' && !nx.className && !nx.textContent.trim() && nx.previousElementSibling && !nx.previousElementSibling.textContent.trim() && !nx.previousElementSibling.querySelector('li')) nx.remove();
      }
    });
    Array.prototype.forEach.call(ed.querySelectorAll('table.nt'), fixTable);
    Array.prototype.forEach.call(ed.querySelectorAll('.att'), fixAtt);
    if (!ed.children.length) ed.innerHTML = '<div><br></div>';
    if (keep && keep.n.isConnected && ed.contains(keep.n)) {
      var cur = window.getSelection();
      if (!cur.rangeCount || cur.anchorNode !== keep.n || cur.anchorOffset !== keep.o) {
        try { var r = document.createRange(); r.setStart(keep.n, Math.min(keep.o, keep.n.nodeType === 3 ? keep.n.length : keep.n.childNodes.length)); r.collapse(true); cur.removeAllRanges(); cur.addRange(r); } catch (err) { }
      }
    }
  }

  /* ---------- delete a whole selected line ---------- */
  function rowLineOf(n) {
    var e0 = elOf(n); if (!e0 || !ed.contains(e0)) return null;
    var li = e0.closest('li'); if (li && ed.contains(li)) return li;
    var h = e0.closest('.clh'); if (h && ed.contains(h)) return h;
    while (e0 && e0.parentNode && e0.parentNode !== ed && !(e0.parentNode.classList && e0.parentNode.classList.contains('clb'))) e0 = e0.parentNode;
    return e0 && e0.nodeType === 1 && e0.tagName === 'DIV' && !/\b(cl|clb|att)\b/.test(e0.className) ? e0 : null;
  }
  function delWholeRow() {
    var sl = window.getSelection(); if (!sl.rangeCount || sl.isCollapsed) return false;
    var rg = sl.getRangeAt(0), ra = rowLineOf(rg.startContainer), rz = rowLineOf(rg.endContainer);
    if (!ra) return false;
    if (rz !== ra && rz) { var r2 = document.createRange(); r2.selectNodeContents(rz); try { r2.setEnd(rg.endContainer, rg.endOffset); } catch (err) { return false; } if (r2.toString() === '') rz = ra; }
    if (rz !== ra) return false;
    var all = ra.textContent.replace(/\s/g, ''); if (!all || sl.toString().replace(/\s/g, '') !== all) return false;
    var row = ra;
    if (ra.classList.contains('clh')) { var cl0 = ra.parentNode, bd0 = cl0.querySelector('.clb'); if (bd0 && bd0.textContent.trim()) return false; row = cl0; }
    var parent = row.parentNode, prev = row.previousElementSibling, next = row.nextElementSibling;
    if (!prev && parent.tagName === 'UL') prev = parent.previousElementSibling;
    if (!next && parent.tagName === 'UL') next = parent.nextElementSibling;
    row.remove();
    if (parent.tagName === 'UL' && !parent.children.length) { var pp = parent.parentNode; parent.remove(); parent = pp; }
    if (parent.classList && parent.classList.contains('clb') && !parent.children.length) parent.innerHTML = '<div><br></div>';
    if (!ed.children.length) ed.innerHTML = '<div><br></div>';
    var tgt = prev && prev.isConnected ? prev : (next && next.isConnected ? next : ed.firstElementChild);
    if (tgt) { if (tgt.tagName === 'UL') tgt = prev === tgt ? tgt.lastElementChild : tgt.firstElementChild; if (tgt.classList && tgt.classList.contains('cl')) tgt = tgt.querySelector('.clh'); putCaret(tgt, tgt === next ? 0 : 1e9); }
    return true;
  }

  /* ---------- undo and redo: no limit, one history per note ---------- */
  var ustack = [], rstack = [], burst = false, burstT = 0, hist = {}, histKey = null;
  function histChanged() { if (NA.onHistory) NA.onHistory(ustack.length > 0, rstack.length > 0); }
  function pushU(h) { if (ustack.length && ustack[ustack.length - 1] === h) { if (rstack.length) { rstack = []; histChanged(); } return; } ustack.push(h); rstack = []; histChanged(); }
  function checkpoint() { pushU(clean(ed.innerHTML)); burst = false; clearTimeout(burstT); }
  function restoreHtml(h) {
    ed.innerHTML = h; burst = false; normalize(); if (NA.att) NA.att.hydrate(ed); histChanged(); queue();
    if (!pan.classList.contains('nreorder')) { ed.focus({ preventScroll: true }); var le = ed.lastElementChild; while (le && le.lastElementChild && /^(UL|DIV)$/.test(le.tagName) && !le.classList.contains('clh') && !le.classList.contains('att')) le = le.lastElementChild; putCaret(le || ed, 1e9); }
    ed.dispatchEvent(new Event('scroll'));
  }
  function doUndo() { if (!ustack.length) return; var h = ustack.pop(); rstack.push(clean(ed.innerHTML)); restoreHtml(h); }
  function doRedo() { if (!rstack.length) return; var h = rstack.pop(); ustack.push(clean(ed.innerHTML)); restoreHtml(h); }
  /* a caret sitting directly in the editor (not inside a line) would type loose text outside any line, which then loses its styling: put it into the nearest line first */
  ed.addEventListener('beforeinput', function (e) {
    if (!/^insert/.test(e.inputType || '')) return;
    var sl = window.getSelection(); if (!sl.rangeCount || !sl.isCollapsed || sl.anchorNode !== ed) return;
    var kids = ed.children; if (!kids.length) return;
    var t = kids[Math.min(sl.anchorOffset, kids.length - 1)]; if (!t) return;
    putCaret(sl.anchorOffset >= kids.length ? kids[kids.length - 1] : t, sl.anchorOffset >= kids.length ? 1e9 : 0);
  }, true);
  ed.addEventListener('beforeinput', function () {
    /* read the text now, but do the slow clean-up one tick later so the key press is not held up */
    if (!burst) { var raw = ed.innerHTML; setTimeout(function () { pushU(clean(raw)); }, 0); }
    burst = true; clearTimeout(burstT); burstT = setTimeout(function () { burst = false; }, 1200);
  });

  /* ---------- collapsible lists ---------- */
  function isBlankLine(n) { return n && n.nodeType === 1 && n.tagName === 'DIV' && !n.className && !n.textContent.replace(/[\s​﻿]/g, '') && !n.querySelector('li'); }
  function exitCl() {
    var s4 = window.getSelection(); if (!s4.rangeCount || !s4.isCollapsed) return false;
    var n4 = s4.anchorNode, e4 = n4 && (n4.nodeType === 1 ? n4 : n4.parentNode), bx = e4 && e4.closest && e4.closest('.clb'), ln4 = null;
    if (!bx || !ed.contains(bx)) return false;
    if (e4 === bx) ln4 = bx.childNodes[s4.anchorOffset] || bx.lastElementChild;
    else { ln4 = e4; while (ln4 && ln4.parentNode !== bx) ln4 = ln4.parentNode; }
    if (!isBlankLine(ln4) || ln4 !== bx.lastElementChild) return false;
    checkpoint();
    var cl4 = bx.parentNode;
    while (bx.children.length > 1 && isBlankLine(bx.lastElementChild)) bx.lastElementChild.remove();
    var nx4 = cl4.nextElementSibling, out4;
    if (isBlankLine(nx4)) out4 = nx4;
    else { out4 = document.createElement('div'); out4.innerHTML = '<br>'; ed.insertBefore(out4, cl4.nextSibling); }
    if (!out4.firstChild) out4.innerHTML = '<br>';
    var r4 = document.createRange(); r4.setStart(out4, 0); r4.collapse(true); s4.removeAllRanges(); s4.addRange(r4);
    keepVisible(out4);
    queue(); return true;
  }
  ed.addEventListener('beforeinput', function (e) { if (e.inputType === 'insertParagraph' && exitCl()) { e.preventDefault(); e.stopImmediatePropagation(); } });
  function keepVisible(el) {
    var sc = $('#edScroll'), er = sc.getBoundingClientRect(), or = el.getBoundingClientRect();
    if (or.bottom > er.bottom - 90) sc.scrollTop += or.bottom - er.bottom + 110; else if (or.top < er.top + 70) sc.scrollTop -= er.top + 70 - or.top;
  }
  function placeCl(cl, s) {
    var an = s.anchorNode, ao = s.anchorOffset;
    if (!an || (an !== ed && !ed.contains(an))) { ed.appendChild(cl); return; }
    if (an === ed) { var ref = ed.childNodes[ao] || null; if (ref && ref.nodeName === 'BR') ed.replaceChild(cl, ref); else ed.insertBefore(cl, ref); return; }
    var li = elOf(an).closest('li');
    if (li && ed.contains(li)) {
      var ul = li.parentNode, box = ul.parentNode, empty = !li.textContent.trim(), atStart = caretIn(li) === 0;
      var idx = Array.prototype.indexOf.call(ul.children, li);
      var rest = Array.prototype.slice.call(ul.children, empty ? idx + 1 : (atStart ? idx : idx + 1));
      if (empty) li.remove();
      box.insertBefore(cl, ul.nextSibling);
      if (rest.length) { var ul2 = mkUl(ul.className); rest.forEach(function (x) { ul2.appendChild(x); }); box.insertBefore(ul2, cl.nextSibling); }
      if (!ul.children.length) ul.remove();
      return;
    }
    var line = lineOf(an);
    if (!line || line.parentNode !== ed) { ed.appendChild(cl); return; }
    var o = caretIn(line);
    if (!line.textContent.trim()) ed.replaceChild(cl, line);
    else if (o === 0) ed.insertBefore(cl, line);
    else ed.insertBefore(cl, line.nextSibling);
  }
  function allBold(el) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), t, any = false;
    while ((t = w.nextNode())) { if (!t.textContent.trim()) continue; any = true; var p = t.parentNode, ok = false; while (p && p !== el) { if (/^(B|STRONG)$/.test(p.tagName)) { ok = true; break; } p = p.parentNode; } if (!ok) return false; }
    return any;
  }
  function unwrapCl(cl) {
    normalize();
    var h = cl.querySelector('.clh'), bd = cl.querySelector('.clb'), box = cl.parentNode, first = null;
    if (h && h.textContent.trim()) { var t = document.createElement('div'); t.innerHTML = allBold(h) ? h.innerHTML : '<b>' + h.innerHTML + '</b>'; box.insertBefore(t, cl); first = t; }
    if (bd) Array.prototype.slice.call(bd.childNodes).forEach(function (n) {
      if (n.nodeType === 1 && n.tagName === 'DIV' && !n.textContent.trim() && !n.querySelector('li') && bd.childNodes.length === 1) return;
      box.insertBefore(n, cl); if (!first) first = n;
    });
    cl.remove(); mergeAdjLists();
    if (!ed.children.length) ed.innerHTML = '<div><br></div>';
    if (first && first.isConnected) putCaret(first.tagName === 'UL' ? first.firstElementChild : first, 1e9);
  }
  function convertLine(line) {
    var cl = document.createElement('div'); cl.className = 'cl'; cl.setAttribute('data-open', '1');
    var h = document.createElement('div'); h.className = 'clh'; h.innerHTML = line.innerHTML;
    var bd = document.createElement('div'); bd.className = 'clb';
    cl.appendChild(h); cl.appendChild(bd);
    if (line.tagName === 'LI') {
      var ul = line.parentNode, after = Array.prototype.slice.call(ul.children, Array.prototype.indexOf.call(ul.children, line) + 1);
      ul.parentNode.insertBefore(cl, ul.nextSibling);
      if (after.length) { var u2 = mkUl(ul.className); after.forEach(function (a) { u2.appendChild(a); }); bd.appendChild(u2); }
      line.remove(); if (!ul.children.length) ul.remove();
    } else line.parentNode.replaceChild(cl, line);
    var x = cl.nextSibling;
    while (x) {
      var nx = x.nextSibling;
      if (x.nodeType === 3) { if (x.textContent.trim()) bd.appendChild(x); else x.remove(); x = nx; continue; }
      if (x.nodeType !== 1 || x.classList.contains('cl') || (!x.textContent.trim() && !x.querySelector('li') && !x.classList.contains('att'))) break;
      bd.appendChild(x); x = nx;
    }
    if (!bd.children.length) bd.innerHTML = '<div><br></div>';
    return cl;
  }
  function insertCl() {
    var s = window.getSelection(), title = '', body = [], st = $('#edScroll').scrollTop;
    if (s.rangeCount && s.anchorNode && ed.contains(s.anchorNode) && elOf(s.anchorNode).closest('table.nt')) return;
    if (s.rangeCount && s.isCollapsed && ed.contains(s.anchorNode)) {
      normalize(); s = window.getSelection();
      var a1 = elOf(s.anchorNode), c1 = a1 && a1.closest('.cl');
      if (c1 && ed.contains(c1)) { unwrapCl(c1); return; }
      var ln = a1 && a1.closest('li'); if (!ln || !ed.contains(ln)) ln = lineOf(s.anchorNode);
      if (ln && ln.textContent.trim() && (ln.tagName === 'LI' || ln.parentNode === ed)) {
        var clc = convertLine(ln);
        if (!clc.nextElementSibling || clc.nextElementSibling.classList.contains('cl')) { var tl = document.createElement('div'); tl.innerHTML = '<br>'; ed.insertBefore(tl, clc.nextSibling); }
        putCaret(clc.querySelector('.clh'), 1e9); $('#edScroll').scrollTop = st; return;
      }
    }
    if (s.rangeCount && !s.isCollapsed && ed.contains(s.anchorNode)) {
      /* a selection over lines and list items: the first selected line is the title, and the list items keep their list style (dash, bullet, number, checklist) inside the collapsible */
      var rg = s.getRangeAt(0), blocks = Array.prototype.filter.call(ed.children, function (b) { return rg.intersectsNode(b); });
      while (blocks.length && blocks[0].tagName === 'DIV' && !blocks[0].textContent.trim() && !blocks[0].querySelector('li')) blocks.shift();
      var plain = blocks.length && blocks.every(function (b) { return b.tagName === 'UL' || (b.tagName === 'DIV' && !b.classList.contains('cl') && !b.classList.contains('att') && !b.classList.contains('rule')); });
      if (plain) {
        var liSel = function (ul) { return Array.prototype.filter.call(ul.children, function (li) { return rg.intersectsNode(li); }); };
        var fb = blocks[0], lb = blocks[blocks.length - 1], fSel = fb.tagName === 'UL' ? liSel(fb) : null;
        if (!(fSel && !fSel.length)) {
          var cl2 = document.createElement('div'); cl2.className = 'cl'; cl2.setAttribute('data-open', '1');
          var h2 = document.createElement('div'); h2.className = 'clh'; var b2 = document.createElement('div'); b2.className = 'clb';
          cl2.appendChild(h2); cl2.appendChild(b2);
          var before = fSel && fSel[0].previousElementSibling;
          ed.insertBefore(cl2, before ? fb.nextSibling : fb);
          var tailUl = null, empty = [];
          blocks.forEach(function (b) {
            if (b.tagName === 'DIV') { if (b === fb) { h2.innerHTML = b.innerHTML.trim() ? b.innerHTML : '<br>'; b.remove(); } else b2.appendChild(b); return; }
            var sel = liSel(b); if (!sel.length) return;
            if (b === lb) { var tl = []; for (var q = sel[sel.length - 1].nextElementSibling; q; q = q.nextElementSibling) tl.push(q); if (tl.length) { tailUl = mkUl(b.className); tl.forEach(function (li) { tailUl.appendChild(li); }); } }
            if (b === fb) { h2.innerHTML = sel[0].innerHTML.trim() ? sel[0].innerHTML : '<br>'; sel[0].remove(); sel = sel.slice(1); }
            if (sel.length) { var ub = mkUl(b.className); sel.forEach(function (li) { ub.appendChild(li); }); b2.appendChild(ub); }
            empty.push(b);
          });
          empty.forEach(function (u) { if (!u.children.length) u.remove(); });
          if (tailUl) cl2.parentNode.insertBefore(tailUl, cl2.nextSibling);
          if (!b2.children.length) b2.innerHTML = '<div><br></div>';
          if (!cl2.nextElementSibling || cl2.nextElementSibling.classList.contains('cl')) { var tl2 = document.createElement('div'); tl2.innerHTML = '<br>'; ed.insertBefore(tl2, cl2.nextSibling); }
          var tgt = b2.querySelector('li:last-child') || b2.lastElementChild || h2; putCaret(tgt, 1e9);
          $('#edScroll').scrollTop = st; keepVisible(cl2); return;
        }
      }
      var lines = s.toString().split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
      title = lines.shift() || ''; body = lines;
      s.getRangeAt(0).deleteContents();
    }
    var at = elOf(s.anchorNode), inCl = at && at.closest && at.closest('.cl');
    var cl = document.createElement('div'); cl.className = 'cl'; cl.setAttribute('data-open', '1');
    cl.innerHTML = '<div class="clh">' + (title ? esc2(title) : '<br>') + '</div><div class="clb">' + (body.length ? body.map(function (x) { return '<div>' + esc2(x) + '</div>'; }).join('') : '<div><br></div>') + '</div>';
    if (inCl && ed.contains(inCl)) {
      var bl0 = inCl.querySelector('.clh'); if (bl0 && !bl0.textContent) bl0.innerHTML = '<br>';
      ed.insertBefore(cl, inCl.nextSibling);
    } else placeCl(cl, s);
    if (!cl.nextElementSibling || cl.nextElementSibling.classList.contains('cl')) { var tail = document.createElement('div'); tail.innerHTML = '<br>'; ed.insertBefore(tail, cl.nextSibling); }
    var h = cl.firstChild, bd = cl.lastChild;
    if (!title) putCaret(h, 0); else { var r = document.createRange(); r.selectNodeContents(bd.lastElementChild || bd); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
    $('#edScroll').scrollTop = st; keepVisible(cl);
  }

  /* ---------- tables ---------- */
  var TICO = { addcol: '<path d="M4 5h6v14H4zM14 12h6M17 9v6"/>', addrow: '<path d="M5 4h14v6H5zM12 14v6M9 17h6"/>', delcol: '<path d="M4 5h6v14H4zM14 12h6"/>', delrow: '<path d="M5 4h14v6H5zM9 17h6"/>', deltable: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>' };
  var TLAB = { addcol: 'Add column', addrow: 'Add row', delcol: 'Delete column', delrow: 'Delete row', deltable: 'Delete table' };
  var tbar = document.createElement('div'); tbar.className = 'nsel ntbar glass'; tbar.setAttribute('role', 'toolbar'); tbar.setAttribute('aria-label', 'Table');
  tbar.innerHTML = ['addcol', 'addrow', 'delcol', 'delrow', 'deltable'].map(function (k, i) { return (i === 4 ? '<span class="nsep"></span>' : '') + '<button type="button" data-t="' + k + '" aria-label="' + TLAB[k] + '" title="' + TLAB[k] + '"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + TICO[k] + '</svg></button>'; }).join('');
  pan.appendChild(tbar);
  function tWidths(t) {
    var n = t.rows.length ? t.rows[0].cells.length : 0, w = (t.getAttribute('data-w') || '').split(',').map(parseFloat);
    if (w.length !== n || w.some(function (x) { return !(x > 3); })) { w = []; for (var i = 0; i < n; i++) w.push(100 / n); }
    return w;
  }
  function tSetW(t, w) { var sum = w.reduce(function (a, b) { return a + b; }, 0) || 100; t.setAttribute('data-w', w.map(function (x) { return Math.round(x / sum * 10000) / 100; }).join(',')); }
  function fixTable(t) {
    var rows = Array.prototype.slice.call(t.rows); if (!rows.length) { t.remove(); return; }
    var n = 0; rows.forEach(function (r) { n = Math.max(n, r.cells.length); });
    rows.forEach(function (r) {
      while (r.cells.length < n) r.insertCell(-1).innerHTML = '<br>';
      Array.prototype.forEach.call(r.cells, function (c) { if (!c.firstChild) c.innerHTML = '<br>'; });
      var h = r.getAttribute('data-h'), want = h && /^[\d.]+$/.test(h) ? h + 'px' : '';
      if (r.style.height !== want) r.style.height = want;
    });
    var w = tWidths(t), cg = t.querySelector(':scope > colgroup');
    var ok = cg && cg.children.length === n && w.every(function (x, i) { return Math.abs(parseFloat(cg.children[i].style.width) - Math.round(x * 100) / 100) < 0.02; });
    if (!ok) {
      if (cg) cg.remove();
      cg = document.createElement('colgroup');
      w.forEach(function (x) { var c = document.createElement('col'); c.style.width = (Math.round(x * 100) / 100) + '%'; cg.appendChild(c); });
      t.insertBefore(cg, t.firstChild);
    }
    var par = t.parentNode;
    if (par && !t.nextElementSibling) { var b = document.createElement('div'); b.innerHTML = '<br>'; par.insertBefore(b, t.nextSibling); }
    if (par && !t.previousElementSibling) { var b2 = document.createElement('div'); b2.innerHTML = '<br>'; par.insertBefore(b2, t); }
  }
  function curCell() {
    var s = window.getSelection(); if (!s.rangeCount || !s.anchorNode) return null;
    var e = elOf(s.anchorNode), td = e && e.closest && e.closest('td');
    return td && ed.contains(td) ? td : null;
  }
  function insertTable() {
    var s = window.getSelection(); if (!s.rangeCount) return;
    var an = s.anchorNode, a = elOf(an); if (!a || (!ed.contains(a) && a !== ed)) return;
    if (a.closest('table.nt')) return;
    var t = document.createElement('table'); t.className = 'nt'; var tb = document.createElement('tbody'); t.appendChild(tb);
    for (var r = 0; r < 3; r++) { var tr = document.createElement('tr'); for (var c = 0; c < 3; c++) { var td = document.createElement('td'); td.innerHTML = '<br>'; tr.appendChild(td); } tb.appendChild(tr); }
    var h = a.closest('.clh');
    if (h && ed.contains(h)) { var bd = h.parentNode.querySelector('.clb'); bd.insertBefore(t, bd.firstChild); h.parentNode.setAttribute('data-open', '1'); }
    else {
      var li = a.closest('li');
      if (li && ed.contains(li)) { var ul = li.parentNode; ul.parentNode.insertBefore(t, ul.nextSibling); }
      else {
        var blk = anchorLine(s);
        if (!blk) ed.appendChild(t);
        else if (!blk.textContent.trim() && !blk.querySelector('li') && blk !== ed.firstElementChild && !/\b(cl|att)\b/.test(blk.className)) blk.parentNode.replaceChild(t, blk);
        else blk.parentNode.insertBefore(t, blk.nextSibling);
      }
    }
    fixTable(t); normalize();
    putCaret(t.rows[0].cells[0], 0); keepVisible(t);
  }
  function tblOp(op) {
    var td = curCell(); if (!td) return;
    var tr = td.parentNode, t = tr.closest('table'), ci = td.cellIndex, w = tWidths(t), n = w.length, focus = null;
    checkpoint();
    function delTable() { var nx = t.nextElementSibling || t.previousElementSibling; t.remove(); if (!ed.children.length) ed.innerHTML = '<div><br></div>'; return nx && nx.isConnected ? nx : ed.firstElementChild; }
    if (op === 'addrow') {
      var nr = document.createElement('tr'); for (var i = 0; i < n; i++) nr.appendChild(document.createElement('td')).innerHTML = '<br>';
      tr.parentNode.insertBefore(nr, tr.nextSibling); focus = nr.cells[ci];
    } else if (op === 'addcol') {
      Array.prototype.forEach.call(t.rows, function (r) { r.insertCell(ci + 1).innerHTML = '<br>'; });
      w = w.map(function (x) { return x * n / (n + 1); }); w.splice(ci + 1, 0, 100 / (n + 1)); tSetW(t, w); focus = tr.cells[ci + 1];
    } else if (op === 'delrow') {
      if (t.rows.length <= 1) focus = delTable();
      else { var nx2 = tr.nextElementSibling || tr.previousElementSibling; tr.remove(); focus = nx2.cells[Math.min(ci, nx2.cells.length - 1)]; }
    } else if (op === 'delcol') {
      if (n <= 1) focus = delTable();
      else { Array.prototype.forEach.call(t.rows, function (r) { r.deleteCell(ci); }); w.splice(ci, 1); tSetW(t, w); focus = tr.cells[Math.min(ci, n - 2)]; }
    } else if (op === 'deltable') focus = delTable();
    if (t.isConnected) fixTable(t);
    normalize();
    if (focus && focus.isConnected) putCaret(focus, 0);
    queue(); posBar();
  }
  tbar.addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
  tbar.addEventListener('pointerdown', function (e) { e.stopPropagation(); if (e.target.closest('button')) e.preventDefault(); });
  tbar.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) tblOp(b.dataset.t); });
  function posBar() {
    var td = curCell(), s = window.getSelection();
    if (!td || !s.isCollapsed || pan.classList.contains('nreorder')) { tbar.classList.remove('on'); return; }
    var t = td.closest('table'), tr = t.getBoundingClientRect(), pr = pan.getBoundingClientRect(), er = $('#edScroll').getBoundingClientRect();
    tbar.classList.add('on');
    var w = tbar.offsetWidth, h = tbar.offsetHeight, top = tr.top - h - 6;
    if (top < er.top + 56) top = Math.min(tr.bottom + 6, er.bottom - h - 4);
    var left = Math.max(er.left + 4, Math.min(tr.left, er.right - w - 4));
    tbar.style.left = (left - pr.left) + 'px'; tbar.style.top = (top - pr.top) + 'px';
  }
  var barRaf = 0;
  function soonBar() { if (!barRaf) barRaf = requestAnimationFrame(function () { barRaf = 0; posBar(); }); }
  document.addEventListener('selectionchange', soonBar);
  $('#edScroll').addEventListener('scroll', soonBar, { passive: true });
  ed.addEventListener('input', soonBar);
  window.addEventListener('resize', soonBar);
  ed.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    var td = curCell(); if (!td) return;
    e.preventDefault();
    var t = td.closest('table'), cells = Array.prototype.slice.call(t.querySelectorAll('td')), i = cells.indexOf(td) + (e.shiftKey ? -1 : 1);
    if (i < 0) return;
    if (i >= cells.length) { tblOp('addrow'); if (t.isConnected) putCaret(t.rows[t.rows.length - 1].cells[0], 0); return; }
    putCaret(cells[i], 0);
  });
  (function () {
    var tres = null;
    function edgeAt(e) {
      var td = e.target.closest && e.target.closest('td'); if (!td || !ed.contains(td)) return null;
      var r = td.getBoundingClientRect(), zx = e.pointerType === 'mouse' ? 5 : 10, g = {}, ci = td.cellIndex, last = td.parentNode.cells.length - 1;
      if (ci < last && r.right - e.clientX <= zx) g.col = ci;
      else if (ci > 0 && e.clientX - r.left <= zx) g.col = ci - 1;
      else if (e.pointerType === 'mouse' && r.bottom - e.clientY <= 4) g.row = td.parentNode;
      return g.col !== undefined || g.row ? g : null;
    }
    ed.addEventListener('pointermove', function (e) {
      if (tres || e.pointerType !== 'mouse') return;
      var g = pan.classList.contains('nreorder') ? null : edgeAt(e);
      ed.classList.toggle('ncolr', !!(g && g.col !== undefined)); ed.classList.toggle('nrowr', !!(g && g.row));
    });
    ed.addEventListener('pointerleave', function () { ed.classList.remove('ncolr', 'nrowr'); });
    ed.addEventListener('pointerdown', function (e) {
      if (e.button || pan.classList.contains('nreorder')) return;
      var g = edgeAt(e); if (!g) return;
      e.preventDefault(); checkpoint();
      if (g.col !== undefined) {
        var t = e.target.closest('table'), px = Array.prototype.map.call(t.rows[0].cells, function (c) { return c.getBoundingClientRect().width; });
        tres = { t: t, i: g.col, x0: e.clientX, px: px, id: e.pointerId };
      } else tres = { row: g.row, y0: e.clientY, h0: g.row.getBoundingClientRect().height, id: e.pointerId };
      document.documentElement.classList.add('ntresizing'); document.documentElement.classList.toggle('ntrow', !!tres.row);
    });
    document.addEventListener('pointermove', function (e) {
      if (!tres || e.pointerId !== tres.id) return;
      if (tres.row) { var h = Math.max(28, Math.round(tres.h0 + e.clientY - tres.y0)); tres.row.setAttribute('data-h', h); tres.row.style.height = h + 'px'; return; }
      var a = tres.px[tres.i], b = tres.px[tres.i + 1], na = Math.max(36, Math.min(a + b - 36, a + e.clientX - tres.x0)), px = tres.px.slice();
      px[tres.i] = na; px[tres.i + 1] = a + b - na; tSetW(tres.t, px); fixTable(tres.t);
    });
    function endRes(e) { if (!tres || (e && e.pointerId !== tres.id)) return; tres = null; document.documentElement.classList.remove('ntresizing', 'ntrow'); queue(); }
    document.addEventListener('pointerup', endRes); document.addEventListener('pointercancel', endRes);
  })();

  /* ---------- line dragging, hover highlight and reorder mode ---------- */
  (function () {
    var hov = document.createElement('div'); hov.className = 'nhov';
    var grip = document.createElement('div'); grip.className = 'ngrip'; grip.setAttribute('role', 'button'); grip.setAttribute('aria-label', 'Drag to move this line');
    grip.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></svg>';
    var bar = document.createElement('div'); bar.className = 'ncaret';
    pan.appendChild(hov); pan.appendChild(grip); pan.appendChild(bar);
    var hoverRow = null, drag = null, press = null, eatClick = false, reorder = false, rgrips = [];
    function isRowNode(x) { return x.nodeType === 1 ? x.tagName !== 'BR' : (x.nodeType === 3 && x.textContent.trim()); }
    function allRows() {
      var out = [];
      function add(box) {
        Array.prototype.forEach.call(box.childNodes, function (n) {
          if (!isRowNode(n)) return;
          if (n.nodeType === 1 && n.tagName === 'UL') { Array.prototype.forEach.call(n.children, function (li) { out.push(li); }); return; }
          out.push(n);
          if (n.nodeType === 1 && n.classList.contains('cl') && n.getAttribute('data-open') !== '0') { var bd = n.querySelector('.clb'); if (bd) add(bd); }
        });
      }
      add(ed); return out;
    }
    function headEl(n) { return n.nodeType === 1 && n.classList.contains('cl') ? n.querySelector('.clh') : n; }
    function isBig(n) { return n.nodeType === 1 && (n.classList.contains('att') || n.tagName === 'TABLE'); }
    function textBox(n) {
      var el = headEl(n), r = document.createRange();
      if (isBig(el)) { var q1 = el.getBoundingClientRect(); return { top: q1.top, bottom: q1.bottom, right: q1.right, firstTop: q1.top, firstBottom: Math.min(q1.bottom, q1.top + 28) }; }
      if (el.nodeType === 3) r.selectNode(el); else r.selectNodeContents(el);
      var rs = Array.prototype.filter.call(r.getClientRects(), function (q) { return q.width > 0.5 && q.height > 0; });
      if (!rs.length) { var q0 = el.nodeType === 1 ? el.getBoundingClientRect() : r.getBoundingClientRect(); return { top: q0.top, bottom: q0.bottom, right: q0.left, firstTop: q0.top, firstBottom: q0.bottom }; }
      var top = Math.min.apply(null, rs.map(function (q) { return q.top; })), bottom = Math.max.apply(null, rs.map(function (q) { return q.bottom; }));
      var first = rs.filter(function (q) { return q.top - top < 4; });
      return { top: top, bottom: bottom, right: Math.max.apply(null, first.map(function (q) { return q.right; })), firstTop: top, firstBottom: Math.max.apply(null, first.map(function (q) { return q.bottom; })) };
    }
    function hitRect(n) { var el = headEl(n); return el.nodeType === 1 ? el.getBoundingClientRect() : textBox(n); }
    function lh() { return parseFloat(getComputedStyle(ed).fontSize) * 1.5; }
    function textX(n) {
      var el = headEl(n);
      if (el.nodeType === 3) { var r = document.createRange(); r.selectNode(el); return r.getBoundingClientRect().left; }
      return el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft || 0);
    }
    function emptyRow(n) { if (n.nodeType === 1 && (n.classList.contains('att') || n.tagName === 'TABLE')) return false; return !n.textContent.replace(/[\s​﻿]/g, ''); }
    function rowAtY(y) {
      var hit = null;
      allRows().some(function (n) { var r = hitRect(n); if (y >= r.top - 2 && y <= r.bottom + 2) { hit = n; return true; } return false; });
      return hit && !emptyRow(hit) ? hit : null;
    }
    function isTitle(n) {
      if (n.nodeType !== 1 || n.tagName !== 'DIV' || n.classList.contains('cl') || n.classList.contains('att') || !n.textContent.trim()) return false;
      var w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), t;
      while ((t = w.nextNode())) { if (!t.textContent.trim()) continue; var p = t.parentNode, ok = false; while (p && p !== n) { if (/^(B|STRONG)$/.test(p.tagName)) { ok = true; break; } p = p.parentNode; } if (!ok) return false; }
      return true;
    }
    function groupOf(r) {
      var g = [r]; if (!isTitle(r)) return g;
      var x = r.nextSibling;
      while (x) {
        if (x.nodeType === 3 && !x.textContent.trim()) { x = x.nextSibling; continue; }
        if (x.nodeType === 1 && (x.tagName === 'BR' || x.classList.contains('cl') || isTitle(x))) break;
        if (!x.textContent.trim() && !(x.nodeType === 1 && (x.classList.contains('att') || x.tagName === 'TABLE'))) break;
        g.push(x); x = x.nextSibling;
      }
      return g;
    }
    function canHover() { return window.matchMedia && matchMedia('(hover:hover)').matches; }
    function show(r) {
      if (reorder && !drag) { hov.classList.remove('on'); grip.classList.remove('on'); return; }
      if (!r || !r.isConnected || !ed.contains(r)) { hov.classList.remove('on'); if (!drag) grip.classList.remove('on'); return; }
      var pr = pan.getBoundingClientRect(), er = $('#edScroll').getBoundingClientRect(), tb = textBox(r), t = tb.top, b = tb.bottom;
      groupOf(r).slice(1).forEach(function (n) { var q = n.nodeType === 1 ? n.getBoundingClientRect() : textBox(n); b = Math.max(b, q.bottom); });
      var isCl = r.nodeType === 1 && r.classList.contains('cl'), ch = isCl ? r.querySelector('.clh').getBoundingClientRect() : null;
      var top, bot, tm = (tb.firstTop + tb.firstBottom) / 2;
      if (isCl) { var half = (ch.bottom - ch.top) / 2; top = tm - half; bot = r.getAttribute('data-open') === '0' ? tm + half : Math.max(tm + half, r.getBoundingClientRect().bottom); }
      else { top = t - 3; bot = b + 3; }
      top = Math.max(top, er.top + 56); bot = Math.min(bot, er.bottom);
      if (bot <= top) { hov.classList.remove('on'); grip.classList.remove('on'); return; }
      var dr = ed.getBoundingClientRect();
      hov.style.left = (dr.left - 8 - pr.left) + 'px'; hov.style.width = (dr.width + 16) + 'px';
      hov.style.top = (top - pr.top) + 'px'; hov.style.height = (bot - top) + 'px';
      hov.classList.add('on');
      if (!drag) { grip.style.left = (dr.right + 4 - pr.left) + 'px'; grip.style.top = (Math.max(tm, er.top + 70) - 14 - pr.top) + 'px'; grip.classList.add('on'); grip._row = r; }
    }
    var scroller = $('#edScroll');
    ed.addEventListener('mousemove', function (e) { if (drag || press || reorder || !canHover()) return; normalize(); var h = rowAtY(e.clientY); if (h !== hoverRow) { hoverRow = h; show(h); } });
    pan.addEventListener('mouseleave', function () { if (!drag) { hoverRow = null; show(null); } });
    scroller.addEventListener('scroll', function () { if (!drag) { show(hoverRow); renderGrips(); } }, { passive: true });
    window.addEventListener('resize', function () { if (!drag) renderGrips(); });
    ed.addEventListener('input', function () { requestAnimationFrame(function () { if (!drag) show(hoverRow); }); });
    ed.addEventListener('click', function (e) { setTimeout(function () { if (!drag && canHover()) { hoverRow = rowAtY(e.clientY); show(hoverRow); } }, 0); });

    function startDrag(r, y) {
      normalize(); checkpoint();
      if (!r.isConnected) { r = rowAtY(y); if (!r) return false; }
      if (r.nodeType === 3) { r = lineOf(r); if (!r) return false; }
      drag = { row: r, group: groupOf(r), target: undefined, y0: y, s0: scroller.scrollTop, gEl: drag0El || grip };
      drag0El = null;
      drag.group.forEach(function (n) { if (n.nodeType === 1) { n.style.transition = 'none'; n.classList.add('nlift'); } });
      ed.classList.add('nlock'); document.documentElement.classList.add('ngrabbing');
      var s = window.getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) s.removeAllRanges();
      hov.classList.remove('on'); drag.gEl.classList.add('drag', 'on');
      moveDrag(y); return true;
    }
    function moveDrag(y) {
      if (!drag) return;
      var pr = pan.getBoundingClientRect(), er = scroller.getBoundingClientRect(), dr = ed.getBoundingClientRect();
      if (y < er.top + 90) scroller.scrollTop -= 10; else if (y > er.bottom - 40) scroller.scrollTop += 10;
      var rows = allRows().filter(function (n) { return !drag.group.some(function (g) { return g === n || (g.nodeType === 1 && g.contains(n)); }); });
      var target = null;
      for (var i = 0; i < rows.length; i++) { var hr = hitRect(rows[i]); if (y < hr.top + Math.min(hr.height || (hr.bottom - hr.top), lh() + 8) / 2) { target = rows[i]; break; } }
      drag.target = target;
      var bx, by;
      if (target) {
        var ti = rows.indexOf(target), tt = hitRect(target).top, prv = ti > 0 ? rows[ti - 1] : null;
        var pb = prv ? (prv.nodeType === 1 && prv.classList.contains('cl') && prv.getAttribute('data-open') !== '0' ? hitRect(prv).bottom : (prv.nodeType === 1 ? prv.getBoundingClientRect().bottom : hitRect(prv).bottom)) : tt - 4;
        if (pb > tt) pb = tt;
        bx = textX(target); by = (pb + tt) / 2;
      } else { var last = rows[rows.length - 1]; if (last) { bx = textX(last); by = (last.nodeType === 1 ? last.getBoundingClientRect().bottom : hitRect(last).bottom) + 3; } else { bx = textX(drag.row); by = textBox(drag.row).firstTop; } }
      bx = Math.max(dr.left - 4, bx - 8);
      bar.style.left = (bx - pr.left) + 'px'; bar.style.width = (dr.right + 6 - bx) + 'px'; bar.style.top = (by - 1.5 - pr.top) + 'px'; bar.style.height = '3px';
      bar.classList.add('on');
      var dy = y - drag.y0 + (scroller.scrollTop - drag.s0);
      drag.dy = dy;
      drag.group.forEach(function (n) { if (n.nodeType === 1) n.style.transform = 'translate3d(0,' + dy + 'px,0)'; });
      drag.gEl.style.top = (Math.max(er.top + 56, Math.min(er.bottom - 28, y - 14)) - pr.top) + 'px';
      var into = null;
      if (!drag.group.some(function (g) { return g.nodeType === 1 && g.classList.contains('cl'); })) {
        Array.prototype.some.call(ed.querySelectorAll('.cl[data-open="0"]'), function (c) {
          var q = c.querySelector('.clh').getBoundingClientRect();
          if (y >= q.top - 2 && y <= q.bottom + 2) { into = c; return true; } return false;
        });
      }
      drag.into = into;
      if (into) {
        var q2 = into.querySelector('.clh').getBoundingClientRect();
        hov.style.left = (dr.left - 8 - pr.left) + 'px'; hov.style.width = (dr.width + 16) + 'px';
        hov.style.top = (q2.top - pr.top) + 'px'; hov.style.height = q2.height + 'px';
        hov.classList.add('on', 'into'); bar.classList.remove('on');
        var dy2 = (q2.bottom + 6) - (drag.group[0].nodeType === 1 ? drag.group[0].getBoundingClientRect().top - (drag.dy || 0) : y);
        drag.group.forEach(function (n) { if (n.nodeType === 1) { n.style.transition = 'transform .18s ease, opacity .18s ease'; n.style.transform = 'translate3d(24px,' + dy2 + 'px,0) scale(.94)'; n.style.opacity = '.75'; } });
      } else { hov.classList.remove('on', 'into'); drag.group.forEach(function (n) { if (n.nodeType === 1) { n.style.transition = 'none'; n.style.opacity = ''; } }); }
    }
    function appendInto(cl, nodes) {
      var bd = cl.querySelector('.clb');
      if (bd.children.length === 1 && !bd.textContent.trim() && !bd.querySelector('li')) bd.innerHTML = '';
      nodes.forEach(function (n) {
        if (n.nodeType === 1 && n.tagName === 'LI') {
          var from = n.parentNode, u = mkUl(from.className); u.appendChild(n); bd.appendChild(u);
          if (!from.children.length) from.remove();
        } else bd.appendChild(n);
      });
      mergeLists(ed);
    }
    function splitBefore(li) {
      var ul = li.parentNode, idx = Array.prototype.indexOf.call(ul.children, li); if (idx <= 0) return;
      var ul2 = mkUl(ul.className);
      Array.prototype.slice.call(ul.children, idx).forEach(function (x) { ul2.appendChild(x); });
      ul.parentNode.insertBefore(ul2, ul.nextSibling);
    }
    function mergeLists(box) {
      Array.prototype.slice.call(box.children).forEach(function (el) {
        if (el.classList && el.classList.contains('cl')) { var bd = el.querySelector('.clb'); if (bd) mergeLists(bd); return; }
        if (el.tagName !== 'UL' || !el.parentNode) return;
        var pv = el.previousElementSibling;
        if (pv && pv.tagName === 'UL' && pv.className === el.className) { while (el.firstChild) pv.appendChild(el.firstChild); el.remove(); }
      });
    }
    function moveTo(r, t) {
      var from = r.parentNode, isLi = r.tagName === 'LI', isCl = r.classList.contains('cl');
      function asUl(li) { var u = mkUl(from.tagName === 'UL' ? from.className : ''); u.appendChild(li); return u; }
      if (!t) { ed.appendChild(isLi ? asUl(r) : r); }
      else if (isCl && t.parentNode !== ed) {
        var top = t; while (top.parentNode !== ed) top = top.parentNode;
        if (top.tagName === 'UL') { splitBefore(t); ed.insertBefore(r, t.parentNode); } else ed.insertBefore(r, top);
      }
      else if (t.tagName === 'LI') {
        if (isLi) t.parentNode.insertBefore(r, t);
        else { var li = document.createElement('li'); li.innerHTML = r.innerHTML || '<br>'; r.remove(); t.parentNode.insertBefore(li, t); r = li; }
      }
      else t.parentNode.insertBefore(isLi ? asUl(r) : r, t);
      if (from && from.tagName === 'UL' && !from.children.length) from.remove();
      return r;
    }
    function endDrag(commit) {
      if (!drag) return;
      var r = drag.row, t = drag.target, g = drag.group;
      var before = new Map();
      allRows().forEach(function (n) { if (n.nodeType === 1) before.set(n, n.getBoundingClientRect().top); });
      g.forEach(function (n) { if (n.nodeType === 1) { n.classList.remove('nlift'); n.style.transform = ''; n.style.transition = ''; n.style.opacity = ''; if (!n.className) n.removeAttribute('class'); if (!n.getAttribute('style')) n.removeAttribute('style'); } });
      var into0 = drag.into;
      if (commit && into0) {
        appendInto(into0, g); normalize();
        var h0 = into0.querySelector('.clh'); h0.classList.add('nflash'); setTimeout(function () { h0.classList.remove('nflash'); }, 700);
      } else if (commit && t !== undefined) {
        if (g.length > 1) {
          var ref = t;
          if (t && t.tagName === 'LI') { splitBefore(t); ref = t.parentNode; }
          var box = ref ? ref.parentNode : ed;
          g.forEach(function (n) { box.insertBefore(n, ref); });
        } else r = moveTo(r, t);
        mergeLists(ed); normalize();
      }
      var moved = [];
      allRows().forEach(function (n) { if (n.nodeType === 1 && before.has(n)) { var d = before.get(n) - n.getBoundingClientRect().top; if (Math.abs(d) > 0.5) moved.push([n, d]); } });
      var dmap = new Map(moved);
      moved.forEach(function (m) { var n = m[0], cl0 = n.parentNode && n.parentNode.closest ? n.parentNode.closest('.cl') : null; if (cl0 && dmap.has(cl0)) m[1] -= dmap.get(cl0); });
      moved.forEach(function (m) { m[0].style.transition = 'none'; m[0].style.transform = 'translate3d(0,' + m[1] + 'px,0)'; });
      void ed.offsetHeight;
      moved.forEach(function (m) { m[0].style.transition = 'transform var(--dur) var(--ease)'; m[0].style.transform = ''; });
      setTimeout(function () { moved.forEach(function (m) { m[0].style.transition = ''; if (!m[0].getAttribute('style')) m[0].removeAttribute('style'); }); }, (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur')) || 450) + 40);
      bar.classList.remove('on'); hov.classList.remove('drag', 'into', 'on'); drag.gEl.classList.remove('drag'); grip.classList.remove('drag');
      document.documentElement.classList.remove('ngrabbing');
      setTimeout(function () { ed.classList.remove('nlock'); }, 50);
      drag = null; queue();
      if (canHover() && !reorder) { hoverRow = r; setTimeout(function () { show(r); }, 340); } else { hoverRow = null; show(null); }
      setTimeout(renderGrips, 340);
    }
    function cancelPress() { if (press) { clearTimeout(press.timer); press = null; } }
    pan.addEventListener('pointerdown', function (e) {
      var gEl = e.target.closest('.ngrip'); if (!gEl || drag) return;
      var r0 = gEl._row || hoverRow; if (!r0) return;
      e.preventDefault(); e.stopPropagation();
      drag0El = gEl;
      if (!startDrag(r0, e.clientY)) { drag0El = null; return; }
      press = { active: true, grip: true, el: gEl, pid: e.pointerId };
      try { gEl.setPointerCapture(e.pointerId); } catch (err) { }
    }, true);
    pan.addEventListener('pointermove', function (e) { if (drag && press && press.grip && e.pointerId === press.pid) moveDrag(e.clientY); }, true);
    pan.addEventListener('pointerup', function (e) { if (press && press.grip && e.pointerId === press.pid) { press = null; endDrag(true); } }, true);
    pan.addEventListener('pointercancel', function (e) { if (press && press.grip && e.pointerId === press.pid) { press = null; endDrag(false); } }, true);
    function renderGrips() {
      rgrips.forEach(function (g0) { g0.remove(); }); rgrips = [];
      if (!reorder || drag) return;
      var pr = pan.getBoundingClientRect(), er = scroller.getBoundingClientRect(), dr = ed.getBoundingClientRect();
      allRows().forEach(function (n) {
        if (emptyRow(n)) return;
        var tb = textBox(n), mid = (tb.firstTop + tb.firstBottom) / 2;
        if (mid < er.top + 66 || mid > er.bottom - 6) return;
        var g0 = grip.cloneNode(true); g0.classList.add('on'); g0._row = n;
        g0.style.left = (dr.right + 4 - pr.left) + 'px'; g0.style.top = (mid - 14 - pr.top) + 'px';
        pan.appendChild(g0); rgrips.push(g0);
      });
    }
    setReorder = function (on) {
      reorder = !!on; pan.classList.toggle('nreorder', reorder);
      if (NA.onReorder) NA.onReorder(reorder);
      if (reorder) { ed.blur(); ed.setAttribute('contenteditable', 'false'); normalize(); hoverRow = null; show(null); }
      else ed.setAttribute('contenteditable', 'true');
      renderGrips();
    };
    ed.addEventListener('mousedown', function (e) {
      return; /* lines move only by their grip, so click-and-drag always selects text */
      if (e.button !== 0 || drag || reorder) return;
      if (e.target.closest && (e.target.closest('table.nt') || e.target.closest('.att'))) return;
      var r = rowAtY(e.clientY); if (!r) return;
      press = { x: e.clientX, y: e.clientY, r: r };
      press.timer = setTimeout(function () { if (press && startDrag(press.r, press.y)) press.active = true; }, 220);
    });
    document.addEventListener('mousemove', function (e) {
      if (!press || press.grip || press.touch) return;
      if (press.active) { e.preventDefault(); moveDrag(e.clientY); return; }
      if (Math.abs(e.clientX - press.x) > 6 || Math.abs(e.clientY - press.y) > 6) cancelPress();
    });
    document.addEventListener('mouseup', function () {
      if (!press || press.grip || press.touch) return;
      var was = press.active; cancelPress();
      if (was) { eatClick = true; endDrag(true); setTimeout(function () { eatClick = false; }, 0); }
    });
    ed.addEventListener('click', function (e) { if (eatClick) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    ed.addEventListener('contextmenu', function (e) { if (press || drag || (lp && lp.on)) e.preventDefault(); });
    /* long-press a list marker (checkbox, bullet, dash, number) to drag that line */
    var lp = null;
    function markerLi(e) {
      var t = e.target && e.target.nodeType === 1 ? e.target : null; if (!t || !t.closest) return null;
      var li = t.closest('li');
      if (!li) { var ul = t.closest('ul'); if (ul && ed.contains(ul)) li = Array.prototype.filter.call(ul.children, function (c) { var q = c.getBoundingClientRect(); return e.clientY >= q.top && e.clientY <= q.bottom; })[0] || null; }
      if (!li || !ed.contains(li) || !li.parentNode || li.parentNode.tagName !== 'UL' || li.closest('table')) return null;
      var r = li.getBoundingClientRect();
      return e.clientX >= r.left - 30 && e.clientX <= r.left + 28 ? li : null;
    }
    ed.addEventListener('pointerdown', function (e) {
      if (e.button || drag || reorder || lp) return;
      var li = markerLi(e); if (!li) return;
      lp = { li: li, x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
      lp.timer = setTimeout(function () {
        if (!lp) return;
        if (!li.isConnected || !startDrag(li, lp.y)) { lp = null; return; }
        lp.on = true; ed.__lpAt = Date.now();
        try { if (navigator.vibrate) navigator.vibrate(8); } catch (er) { }
      }, 380);
    });
    document.addEventListener('pointermove', function (e) {
      if (!lp || e.pointerId !== lp.id) return;
      if (lp.on) { moveDrag(e.clientY); return; }
      if (Math.abs(e.clientX - lp.x) > 8 || Math.abs(e.clientY - lp.y) > 8) { clearTimeout(lp.timer); lp = null; }
    });
    function lpEnd(commit) {
      return function (e) {
        if (!lp || e.pointerId !== lp.id) return;
        clearTimeout(lp.timer); var was = lp.on; lp = null;
        if (was) { eatClick = true; endDrag(commit); setTimeout(function () { eatClick = false; }, 350); }
      };
    }
    document.addEventListener('pointerup', lpEnd(true)); document.addEventListener('pointercancel', lpEnd(false));
    ed.addEventListener('touchmove', function (e) { if (lp && lp.on && e.cancelable) e.preventDefault(); }, { passive: false });
    NA.refreshGrips = renderGrips;
  })();

  /* ---------- list indent (Tab / Shift+Tab) and typing a dash to start a dashed list ---------- */
  function indOf(li) { return +li.getAttribute('data-ind') || 0; }
  function indLis() {
    var s = window.getSelection(); if (!s.rangeCount) return [];
    if (!s.isCollapsed) { var ls = selLines(s.getRangeAt(0)).filter(function (n) { return n.tagName === 'LI' && !n.closest('table'); }); if (ls.length) return ls; }
    var a = elOf(s.anchorNode), li = a && a.closest && a.closest('li');
    return li && ed.contains(li) && !li.closest('table') ? [li] : [];
  }
  function indent(lis, d) {
    var nv = lis.map(function (li) { return Math.max(0, Math.min(4, indOf(li) + d)); });
    if (nv.every(function (v, i) { return v === indOf(lis[i]); })) return;
    checkpoint();
    lis.forEach(function (li, i) { if (nv[i]) li.setAttribute('data-ind', String(nv[i])); else li.removeAttribute('data-ind'); });
    queue();
  }
  /* typing "--" (the iPhone turns it into one long dash) then space or Enter makes a divider line */
  function ruleLine() {
    var s = window.getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
    var ln = anchorLine(s);
    if (!ln || ln.tagName !== 'DIV' || ln === ed.firstElementChild || /\b(cl|clh|clb|att|rule|t-title|t-head|t-sub|t-mono|t-quote)\b/.test(ln.className)) return false;
    var tx = ln.textContent;
    if (!/^\s*(-{2,}|\u2013{2,}|\u2014+)[ \u00a0]?$/.test(tx) || caretIn(ln) !== tx.length) return false;
    checkpoint();
    var r = document.createElement('div'); r.className = 'rule'; r.setAttribute('contenteditable', 'false');
    var nx = ln.nextElementSibling, tgt;
    ln.parentNode.replaceChild(r, ln);
    if (nx && nx.tagName === 'DIV' && !nx.className && !nx.textContent.replace(/[\s\u200b\ufeff]/g, '') && !nx.querySelector('li')) tgt = nx;
    else { tgt = document.createElement('div'); tgt.innerHTML = '<br>'; r.parentNode.insertBefore(tgt, r.nextSibling); }
    putCaret(tgt, 0); keepVisible(tgt); queue();
    return true;
  }
  function dashLine() {
    var s = window.getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
    var ln = anchorLine(s);
    if (!ln || ln.tagName !== 'DIV' || ln === ed.firstElementChild || /\b(cl|clh|clb|att|t-title|t-head|t-sub|t-mono|t-quote)\b/.test(ln.className)) return false;
    var tx = ln.textContent, m = tx.match(/^\s*[-\u2013\u2014][ \u00a0]?/); if (!m) return false;
    if (caretIn(ln) !== tx.length) return false;
    checkpoint();
    var n = m[0].length, w = document.createTreeWalker(ln, NodeFilter.SHOW_TEXT), t;
    while (n > 0 && (t = w.nextNode())) { var k = Math.min(n, t.length); t.deleteData(0, k); n -= k; }
    var rest = ln.textContent.replace(/[\s\u200b\ufeff]/g, '');
    var ul = mkUl('dash'), li = document.createElement('li'); li.innerHTML = rest ? ln.innerHTML : '<br>'; ul.appendChild(li);
    ln.parentNode.replaceChild(ul, ln);
    var tgt = li;
    if (rest) { tgt = document.createElement('li'); tgt.innerHTML = '<br>'; ul.appendChild(tgt); }
    var pv = ul.previousElementSibling, nx = ul.nextElementSibling;
    if (pv && pv.tagName === 'UL' && pv.className === 'dash') { while (ul.firstChild) pv.appendChild(ul.firstChild); ul.remove(); ul = pv; }
    if (nx && nx.tagName === 'UL' && nx.className === 'dash') { while (nx.firstChild) ul.appendChild(nx.firstChild); nx.remove(); }
    putCaret(tgt, 0); keepVisible(tgt); queue();
    return true;
  }

  /* ---------- keyboard and click handling ---------- */
  ed.addEventListener('input', queue);
  ed.addEventListener('focusout', function () { if (timer) flush(); });
  /* typing "-" then a space turns the line into a dashed list straight away */
  ed.addEventListener('input', function (e) {
    if (e.inputType !== 'insertText' || (e.data !== ' ' && e.data !== '\u00a0')) return;
    var sl = window.getSelection(); if (!sl.rangeCount || !sl.isCollapsed) return;
    var ln = anchorLine(sl);
    if (ruleLine()) return;
    if (ln && ln.tagName === 'DIV' && /^\s*[-\u2013\u2014][ \u00a0]$/.test(ln.textContent)) dashLine();
  });
  document.addEventListener('selectionchange', function () {
    var s = window.getSelection();
    if (s.rangeCount && ed.contains(s.anchorNode)) lastRange = s.getRangeAt(0).cloneRange();
    var cur = s.rangeCount && ed.contains(s.anchorNode) ? elOf(s.anchorNode).closest('.clh, .clb') : null;
    Array.prototype.forEach.call(ed.querySelectorAll('.nact'), function (x) { if (x !== cur) x.classList.remove('nact'); });
    if (cur && ed.contains(cur)) cur.classList.add('nact');
  });
  ed.addEventListener('keydown', function (e) {
    /* only a selection can be a whole row: skip the work for a plain caret, so holding Backspace stays light */
    if ((e.key === 'Backspace' || e.key === 'Delete') && !window.getSelection().isCollapsed && (function () { var raw = ed.innerHTML, ok = delWholeRow(); if (ok) { pushU(clean(raw)); burst = false; } return ok; })()) { e.preventDefault(); queue(); return; }
    var mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    if (e.key === 'Tab' && !e.altKey && !mod && !curCell()) { var tl = indLis(); if (tl.length) { e.preventDefault(); indent(tl, e.shiftKey ? -1 : 1); return; } }
    if (mod && !e.shiftKey && !e.altKey && (k === 'b' || k === 'i' || k === 'u')) { e.preventDefault(); checkpoint(); document.execCommand(k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline'); queue(); return; }
    if (e.key === 'Backspace') {
      var bs = window.getSelection();
      if (bs.isCollapsed && bs.anchorNode) {
        var bn = bs.anchorNode, bel = bn.nodeType === 1 ? bn : bn.parentNode, bh = bel.closest('.clh'), bb = bel.closest('.clb');
        var bli = bel.closest('li');
        if (bli && ed.contains(bli) && indOf(bli) > 0 && caretIn(bli) === 0) { e.preventDefault(); indent([bli], -1); return; }
        if (bh && ed.contains(bh) && bs.anchorOffset === 0 && (bn === bh || bn === bh.firstChild)) {
          e.preventDefault(); checkpoint();
          var blk = bh.parentNode, bd2 = blk.querySelector('.clb'), frag = document.createDocumentFragment();
          var t1 = document.createElement('div'); t1.innerHTML = bh.innerHTML || '<br>'; frag.appendChild(t1);
          if (bd2 && bd2.textContent.trim()) { var t2 = document.createElement('div'); t2.innerHTML = bd2.innerHTML; frag.appendChild(t2); }
          blk.parentNode.replaceChild(frag, blk);
          var rr = document.createRange(); rr.setStart(t1, 0); rr.collapse(true); bs.removeAllRanges(); bs.addRange(rr); queue(); return;
        }
        if (bb && ed.contains(bb) && bs.anchorOffset === 0 && (bn === bb || bn === bb.firstChild)) {
          e.preventDefault();
          var hd = bb.parentNode.querySelector('.clh'), r3 = document.createRange(); r3.selectNodeContents(hd); r3.collapse(false); bs.removeAllRanges(); bs.addRange(r3); return;
        }
      }
    }
    if (e.key === 'Enter') {
      var an = window.getSelection().anchorNode, ae = an && (an.nodeType === 1 ? an : an.parentNode), hh = ae && ae.closest('.clh');
      var eli = ae && ae.closest('li');
      if (!e.shiftKey && eli && ed.contains(eli) && indOf(eli) > 0 && !eli.textContent.replace(/[\s\u200b\ufeff]/g, '')) { e.preventDefault(); indent([eli], -1); return; }
      if (!e.shiftKey && ae && ed.contains(ae) && !ae.closest('li, .clh, table') && (ruleLine() || dashLine())) { e.preventDefault(); return; }
      if (hh && ed.contains(hh)) {
        e.preventDefault(); checkpoint(); normalize();
        var cl2 = hh.parentNode, bd = cl2.querySelector('.clb'); cl2.setAttribute('data-open', '1');
        var first = bd.firstElementChild, line;
        if (first && first.tagName === 'DIV' && !first.textContent.trim()) line = first; else { line = document.createElement('div'); line.innerHTML = '<br>'; bd.insertBefore(line, bd.firstChild); }
        var r2 = document.createRange(); r2.setStart(line, 0); r2.collapse(true); var s2 = window.getSelection(); s2.removeAllRanges(); s2.addRange(r2); queue(); return;
      }
      if (ae && ae.closest('.clb') && ed.contains(ae)) { normalize(); if (!e.shiftKey && exitCl()) { e.preventDefault(); return; } }
      setTimeout(function () {
        var n = window.getSelection().anchorNode, li = n && (n.nodeType === 1 ? n : n.parentNode).closest('li');
        if (li && ed.contains(li) && li.getAttribute('data-done') && !li.textContent) li.removeAttribute('data-done');
        if (li && li.previousElementSibling && li.previousElementSibling.getAttribute('data-done') === '1' && li.getAttribute('data-done') === '1' && !li.textContent) li.removeAttribute('data-done');
        queue();
      }, 0);
      /* a new line after a styled heading goes back to body text */
      setTimeout(function () {
        var n = window.getSelection().anchorNode, ln = n && ed.contains(n) ? lineOf(n) : null;
        var pv = ln && ln.previousElementSibling;
        var isHead = pv && pv.tagName === 'DIV' && (/\bt-(title|head|sub)\b/.test(pv.className) || (pv === ed.firstElementChild && !/\bt-(body|mono|quote)\b/.test(pv.className)));
        if (ln && ln.tagName === 'DIV' && isHead && !ln.textContent) {
          BLOCKS.forEach(function (b) { ln.classList.remove(b); }); if (!ln.className) ln.removeAttribute('class');
          ln.removeAttribute('style'); ln.innerHTML = '<br>';
          var rb = document.createRange(), sb = window.getSelection(); rb.setStart(ln, 0); rb.collapse(true); sb.removeAllRanges(); sb.addRange(rb);
          try { ['bold', 'italic', 'underline', 'strikeThrough'].forEach(function (c) { if (document.queryCommandState(c)) document.execCommand(c); }); } catch (er) { }
          queue();
        }
      }, 0);
    }
  });
  function onChevron(e) {
    var ch = e.target.closest && e.target.closest('.clh'); if (!ch || !ed.contains(ch)) return false;
    var tr = document.createRange(); tr.selectNodeContents(ch); var re = tr.getBoundingClientRect().right;
    return e.clientX > re + 2 && e.clientX < re + 26;
  }
  var edWasFocused = false;
  ['pointerdown', 'mousedown'].forEach(function (t) {
    ed.addEventListener(t, function (e) { if (t === 'pointerdown') edWasFocused = document.activeElement === ed; if (onChevron(e)) e.preventDefault(); });
  });
  ed.addEventListener('click', function (e) {
    var ch = e.target.closest && e.target.closest('.clh');
    if (ch && ed.contains(ch)) {
      var tr0 = document.createRange(); tr0.selectNodeContents(ch); var tre = tr0.getBoundingClientRect().right;
      if (e.clientX > tre + 2 && e.clientX < tre + 26) { checkpoint(); var cl = ch.parentNode; cl.setAttribute('data-open', cl.getAttribute('data-open') === '0' ? '1' : '0'); queue(); if (NA.refreshGrips) setTimeout(NA.refreshGrips, 30); if (!edWasFocused && document.activeElement === ed) ed.blur(); }
      return;
    }
    var li = e.target.closest && e.target.closest('ul.ck > li'); if (!li || !ed.contains(li)) return;
    var r = li.getBoundingClientRect();
    if (e.clientX - r.left <= 26) toggleDone(li);
  });
  /* ticking: grey stripe draws through the text, then the item glides below the open ones (and back up when unticked) */
  function placeCk(li, toEnd) {
    var ul = li.parentNode; if (!ul || ul.nodeName !== 'UL') return;
    var items = Array.prototype.filter.call(ul.children, function (n) { return n.nodeName === 'LI'; });
    var ref = null;
    if (toEnd) { if (items[items.length - 1] === li) return; }
    else { ref = items.filter(function (n) { return n !== li && n.getAttribute('data-done') === '1'; })[0] || null; if (ref === li.nextElementSibling || (!ref && items[items.length - 1] === li)) return; }
    var first = new Map(); items.forEach(function (n) { first.set(n, n.getBoundingClientRect().top); });
    ul.insertBefore(li, ref);
    items.forEach(function (n) {
      var d = first.get(n) - n.getBoundingClientRect().top; if (!d) return;
      n.style.transition = 'none'; n.style.transform = 'translateY(' + d + 'px)'; n.getBoundingClientRect();
      n.style.transition = 'transform .38s cubic-bezier(.22,1,.36,1)'; n.style.transform = '';
      setTimeout(function () { n.style.transition = ''; }, 420);
    });
  }
  function toggleDone(li) {
    if (li.__busy) return; checkpoint();
    if (li.getAttribute('data-done') === '1') { li.removeAttribute('data-done'); placeCk(li, false); queue(); return; }
    li.setAttribute('data-done', '1'); queue();
    var rg = document.createRange(); rg.selectNodeContents(li);
    li.style.setProperty('--sw', Math.max(8, Math.min(rg.getBoundingClientRect().width, li.clientWidth - 32)) + 'px');
    li.classList.add('stk'); li.__busy = true;
    setTimeout(function () { li.classList.remove('stk'); li.style.removeProperty('--sw'); li.__busy = false; if (li.isConnected) { placeCk(li, true); queue(); } }, 330);
  }
  ed.addEventListener('paste', function (e) {
    var cd = e.clipboardData || window.clipboardData;
    if (cd && cd.files && cd.files.length && NA.att) { e.preventDefault(); e.stopImmediatePropagation(); NA.att.addFiles(cd.files); return; }
    e.preventDefault(); var t = cd.getData('text/plain'); checkpoint(); document.execCommand('insertText', false, t);
  });
  /* tap a checkbox on touch screens: only tick it, no keyboard */
  (function () {
    var ckTap = null;
    ed.addEventListener('touchstart', function (e) {
      ckTap = null;
      if (e.touches.length !== 1 || pan.classList.contains('nreorder')) return;
      var t0 = e.touches[0], tg0 = e.target && e.target.nodeType === 1 ? e.target : (e.target && e.target.parentNode);
      var li0 = tg0 && tg0.closest && tg0.closest('ul.ck > li');
      if (li0 && ed.contains(li0) && t0.clientX - li0.getBoundingClientRect().left <= 26) ckTap = { li: li0, x: t0.clientX, y: t0.clientY, at: Date.now(), moved: false };
    }, { passive: true });
    ed.addEventListener('touchmove', function (e) { if (ckTap && e.touches[0] && (Math.abs(e.touches[0].clientX - ckTap.x) > 10 || Math.abs(e.touches[0].clientY - ckTap.y) > 10)) ckTap.moved = true; }, { passive: true });
    ed.addEventListener('touchend', function (e) {
      var c = ckTap; ckTap = null;
      if (!c || c.moved || Date.now() - c.at > 500 || !c.li.isConnected || (ed.__lpAt && ed.__lpAt >= c.at)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      toggleDone(c.li);
    }, { passive: false });
  })();
  /* double-tap a word on touch screens: select exactly that word (iOS grabbed a whole chunk of the paragraph) */
  (function () {
    var tT = 0, tX = 0, tY = 0, W = /[\p{L}\p{N}_]/u, A = /['\u2019\-]/;
    function isW(c) { return c && W.test(c); }
    function wordAt(n, o) {
      var t = n.nodeValue, a = o, b = o;
      if (!isW(t.charAt(a)) && isW(t.charAt(a - 1))) { a--; b--; }
      if (!isW(t.charAt(a))) { while (a < t.length && !isW(t.charAt(a))) a++; if (a >= t.length) return null; b = a; }
      while (a > 0 && (isW(t.charAt(a - 1)) || (A.test(t.charAt(a - 1)) && isW(t.charAt(a - 2)) && isW(t.charAt(a))))) a--;
      while (b < t.length && (isW(t.charAt(b)) || (A.test(t.charAt(b)) && isW(t.charAt(b + 1)) && isW(t.charAt(b - 1))))) b++;
      return b > a ? [a, b] : null;
    }
    var wGuard = null;
    document.addEventListener('selectionchange', function () {
      var g = wGuard; if (!g || g.busy) return;
      if (Date.now() > g.until || !g.n.isConnected) { wGuard = null; return; }
      var sel = window.getSelection();
      if (sel.rangeCount && sel.anchorNode === g.n && sel.focusNode === g.n && Math.min(sel.anchorOffset, sel.focusOffset) === g.a && Math.max(sel.anchorOffset, sel.focusOffset) === g.b) return;
      g.busy = true;
      setTimeout(function () {
        try { var r = document.createRange(); r.setStart(g.n, g.a); r.setEnd(g.n, g.b); sel.removeAllRanges(); sel.addRange(r); } catch (er) { }
        setTimeout(function () { g.busy = false; }, 30);
      }, 0);
    });
    ed.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1 || pan.classList.contains('nreorder') || !document.caretRangeFromPoint) { tT = 0; return; }
      var t = e.touches[0], now = Date.now(), tg = e.target && e.target.nodeType === 1 ? e.target : (e.target && e.target.parentNode);
      var li = tg && tg.closest && tg.closest('ul.ck > li');
      if (li && t.clientX - li.getBoundingClientRect().left <= 30) { tT = 0; return; }
      if (tT && now - tT < 350 && Math.abs(t.clientX - tX) < 24 && Math.abs(t.clientY - tY) < 24) {
        var cr = document.caretRangeFromPoint(t.clientX, t.clientY);
        if (cr && cr.startContainer.nodeType === 3 && ed.contains(cr.startContainer)) {
          var w = wordAt(cr.startContainer, cr.startOffset);
          if (w) {
            e.preventDefault(); tT = 0;
            var r = document.createRange(); r.setStart(cr.startContainer, w[0]); r.setEnd(cr.startContainer, w[1]);
            if (document.activeElement !== ed) ed.focus({ preventScroll: true });
            var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
            /* iOS runs its own word selection a moment later and stretches it to the end of the text: keep ours for a short while */
            wGuard = { n: cr.startContainer, a: w[0], b: w[1], until: Date.now() + 700, busy: false };
            return;
          }
        }
      }
      tT = now; tX = t.clientX; tY = t.clientY;
    }, { passive: false });
  })();
  document.addEventListener('keydown', function (e) {
    if (!NA.noteOpen || !NA.noteOpen()) return;
    var k0 = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && (k0 === 'z' || k0 === 'y')) {
      var a0 = document.activeElement;
      if (a0 === ed || ed.contains(a0) || a0 === document.body || (a0 && a0.closest && a0.closest('.tb'))) { e.preventDefault(); if (k0 === 'y' || e.shiftKey) doRedo(); else doUndo(); }
    }
  });

  /* ---------- floating style bar on a text selection ---------- */
  (function () {
    var bub = document.createElement('div'); bub.className = 'nsel glass'; bub.setAttribute('role', 'toolbar'); bub.setAttribute('aria-label', 'Text style');
    pan.appendChild(bub);
    var saved = null, mode = null, raf = 0;
    var IC = {
      b: '<b style="font-size:13px">B</b>', i: '<i style="font-size:13px;font-family:Georgia,serif">I</i>', u: '<u style="font-size:13px">U</u>', s: '<s style="font-size:13px">S</s>',
      link: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
      open: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
      unlink: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-.12-7.07 5 5 0 0 0-6.95 0l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 .12 7.07 5 5 0 0 0 6.95 0l1.71-1.71"/><path d="M8 2v3M2 8h3M16 19v3M19 16h3"/></svg>',
      ok: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>'
    };
    function normUrl(u) {
      u = (u || '').trim(); if (!u) return '';
      if (/^(https?:|mailto:)/i.test(u)) return u;
      if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(u) || /^www\./i.test(u)) return 'https://' + u;
      return '';
    }
    function isUrl(t) { return !!normUrl(t) && !/\s/.test(t.trim()); }
    function linkAt() { var s = window.getSelection(); if (!s.rangeCount) return null; var a = elOf(s.anchorNode); return a && ed.contains(a) ? a.closest('a') : null; }
    function hide() { bub.classList.remove('on'); mode = null; }
    function placeAt(rect) {
      var pr = pan.getBoundingClientRect(), er = $('#edScroll').getBoundingClientRect(), w = bub.offsetWidth, h = bub.offsetHeight;
      var touch = window.matchMedia('(hover:none)').matches;
      var left = Math.max(er.left + 4, Math.min(rect.left + rect.width / 2 - w / 2, er.right - w - 4));
      var top = touch ? rect.bottom + 44 : rect.top - h - 8;
      if (!touch && top < er.top + 60) top = rect.bottom + 8;
      if (touch && top + h > er.bottom) top = rect.top - h - 10;
      bub.style.left = (left - pr.left) + 'px'; bub.style.top = (top - pr.top) + 'px';
    }
    function render(kind, a) {
      mode = kind;
      if (kind === 'fmt') bub.innerHTML = '<button type="button" data-f="bold" aria-label="Bold">' + IC.b + '</button><button type="button" data-f="italic" aria-label="Italic">' + IC.i + '</button><button type="button" data-f="underline" aria-label="Underline">' + IC.u + '</button><button type="button" data-f="strikeThrough" aria-label="Strikethrough">' + IC.s + '</button><span class="nsep"></span><button type="button" data-f="link" aria-label="Add link">' + IC.link + '</button>';
      else if (kind === 'link') bub.innerHTML = '<input type="url" placeholder="Paste or type a link" aria-label="Link address" autocomplete="off" value="' + esc(a ? a.getAttribute('href') : '') + '"><button type="button" data-f="ok" aria-label="Save link">' + IC.ok + '</button>';
      else if (kind === 'onlink') bub.innerHTML = '<a class="nurl" href="' + esc(a.href) + '" target="_blank" rel="noopener">' + esc(a.href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')) + '</a><button type="button" data-f="open" aria-label="Open link">' + IC.open + '</button><button type="button" data-f="edit" aria-label="Edit link">' + IC.link + '</button><button type="button" data-f="unlink" aria-label="Remove link">' + IC.unlink + '</button>';
      bub.classList.add('on');
    }
    function update() {
      raf = 0;
      if (mode === 'link') return;
      var s = window.getSelection();
      if (pan.classList.contains('nreorder') || !s.rangeCount || !ed.contains(s.anchorNode) || document.documentElement.classList.contains('ngrabbing')) { hide(); return; }
      var r = s.getRangeAt(0);
      if (!s.isCollapsed && s.toString().trim()) { render('fmt'); placeAt(r.getBoundingClientRect()); return; }
      var a = linkAt();
      if (a) { render('onlink', a); placeAt(a.getBoundingClientRect()); return; }
      hide();
    }
    document.addEventListener('selectionchange', function () { if (!raf) raf = requestAnimationFrame(update); });
    $('#edScroll').addEventListener('scroll', function () { if (mode && mode !== 'link') update(); else if (mode === 'link') hide(); }, { passive: true });
    bub.addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
    bub.addEventListener('pointerdown', function (e) { e.stopPropagation(); if (e.target.closest('button')) e.preventDefault(); });
    function finishLink(url) {
      var u = normUrl(url);
      if (saved) { ed.focus(); var s = window.getSelection(); s.removeAllRanges(); s.addRange(saved); }
      if (u) applyLink(u);
      saved = null; mode = null; update();
    }
    bub.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var f = b.getAttribute('data-f'), s = window.getSelection();
      if (f === 'bold' || f === 'italic' || f === 'underline' || f === 'strikeThrough') { checkpoint(); document.execCommand(f); queue(); return; }
      if (f === 'link' || f === 'edit') {
        if (f === 'edit') { var a0 = linkAt(); if (a0) { var r0 = document.createRange(); r0.selectNodeContents(a0); s.removeAllRanges(); s.addRange(r0); } }
        if (!s.rangeCount) return; saved = s.getRangeAt(0).cloneRange();
        var rect = saved.getBoundingClientRect(), a1 = linkAt();
        render('link', a1); placeAt(rect);
        var inp = bub.querySelector('input'); inp.focus(); inp.select(); return;
      }
      if (f === 'ok') { finishLink(bub.querySelector('input').value); return; }
      if (f === 'open') { var a2 = linkAt(); if (a2) window.open(a2.href, '_blank', 'noopener'); return; }
      if (f === 'unlink') { var a3 = linkAt(); if (!a3) return; checkpoint(); var r3 = document.createRange(); r3.selectNodeContents(a3); s.removeAllRanges(); s.addRange(r3); document.execCommand('unlink'); s.collapseToEnd(); queue(); update(); }
    });
    bub.addEventListener('keydown', function (e) {
      if (e.target.tagName !== 'INPUT') return;
      if (e.key === 'Enter') { e.preventDefault(); finishLink(e.target.value); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (saved) { ed.focus(); var s = window.getSelection(); s.removeAllRanges(); s.addRange(saved); } saved = null; mode = null; update(); }
    });
    bub.addEventListener('focusout', function (e) { if (mode === 'link' && !bub.contains(e.relatedTarget)) setTimeout(function () { if (mode === 'link' && !bub.contains(document.activeElement)) { saved = null; hide(); } }, 120); });
    function applyLink(u) {
      checkpoint();
      document.execCommand('createLink', false, u);
      Array.prototype.forEach.call(ed.querySelectorAll('a'), function (a) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); });
      var s = window.getSelection(); if (s.rangeCount) s.collapseToEnd();
      queue();
    }
    ed.addEventListener('paste', function (e) {
      var cd = e.clipboardData || window.clipboardData;
      if (cd && cd.files && cd.files.length) return;
      var t = cd.getData('text/plain') || '', s = window.getSelection();
      e.preventDefault(); e.stopImmediatePropagation();
      if (s.rangeCount && !s.isCollapsed && s.toString().trim() && isUrl(t)) { applyLink(normUrl(t)); return; }
      var rich = richPaste(cd, t);
      checkpoint();
      if (rich) { document.execCommand('insertHTML', false, rich); normalize(); queue(); } else document.execCommand('insertText', false, t);
    }, true);
    /* keep the styling of pasted text: bold, italic, underline, strike, links, bullet / dash / numbered / checklist lists, headings */
    var ownClip = null;
    function richPaste(cd, plain) {
      var own = ownClip && (Date.now() - ownClip.at < 6 * 3600 * 1000) && (plain || '').replace(/\s+/g, ' ').trim() === ownClip.t ? ownClip.h : '', h = cd.getData('text/html');
      if (own) return clean(own);
      if (h) {
        var t = document.createElement('template'); t.innerHTML = h.replace(/<!--[\s\S]*?-->/g, '').replace(/<(meta|link|style|title)[\s\S]*?(\/>|<\/\1>)/gi, '');
        var root = document.createElement('div'); root.appendChild(t.content); var b = root.querySelector('body'); if (b) root = b;
        Array.prototype.forEach.call(root.querySelectorAll('p'), function (x) { var d = document.createElement('div'); while (x.firstChild) d.appendChild(x.firstChild); x.replaceWith(d); });
        Array.prototype.forEach.call(root.querySelectorAll('h1,h2,h3,h4,h5,h6'), function (x) { var d = document.createElement('div'), bb = document.createElement('b'); while (x.firstChild) bb.appendChild(x.firstChild); d.appendChild(bb); x.replaceWith(d); });
        Array.prototype.forEach.call(root.querySelectorAll('ul'), function (x) { var c = x.className || ''; x.className = /dash/i.test(c) ? 'dash' : /check|todo|task/i.test(c) || x.querySelector('input[type=checkbox]') ? 'ck' : ''; });
        Array.prototype.forEach.call(root.querySelectorAll('ol'), function (x) { x.className = 'num'; var u = document.createElement('ul'); u.className = 'num'; while (x.firstChild) u.appendChild(x.firstChild); x.replaceWith(u); });
        Array.prototype.forEach.call(root.querySelectorAll('input[type=checkbox]'), function (x) { var li = x.closest('li'); if (li && x.checked) li.setAttribute('data-done', '1'); x.remove(); });
        Array.prototype.forEach.call(root.querySelectorAll('[style]'), function (x) {
          var st = (x.getAttribute('style') || '').toLowerCase(), fw = st.match(/font-weight:\s*(\w+)/), inner = x.innerHTML, w = x;
          function wrap(tag) { var e = document.createElement(tag); while (w.firstChild) e.appendChild(w.firstChild); w.appendChild(e); }
          if (x.tagName === 'SPAN' || x.tagName === 'FONT') {
            if (/underline/.test(st)) wrap('u'); if (/line-through/.test(st)) wrap('s'); if (/italic/.test(st)) wrap('i');
            if (fw && (fw[1] === 'bold' || +fw[1] >= 600)) wrap('b');
          }
        });
        var out = clean(root.innerHTML);
        var probe = document.createElement('div'); probe.innerHTML = out;
        if (probe.querySelector('b,strong,i,em,u,s,strike,ul,a,table,div + div,p + p')) return out;
      }
      /* plain text lines that start with a list marker */
      var ls = (plain || '').replace(/\r/g, '').split('\n');
      if (ls.length > 1 && ls.filter(function (l) { return /^\s*([\u2022\u25aa\u25cf*\-\u2013\u2014]|\u2610|\u2611|\d+[.)])\s+/.test(l); }).length >= 2) {
        var esc3 = function (x) { return x.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }, res = '', cur2 = null, kind = '';
        ls.forEach(function (l) {
          var m = l.match(/^\s*(?:([\u2022\u25aa\u25cf*])|([\-\u2013\u2014])|(\u2610|\u2611)|(\d+[.)]))\s+(.*)$/), k = m ? (m[1] ? '' : m[2] ? 'dash' : m[3] ? 'ck' : 'num') : null;
          if (m) { if (kind !== k || !cur2) { if (cur2) res += '</ul>'; res += '<ul' + (k ? ' class="' + k + '"' : '') + '>'; cur2 = 1; kind = k; } res += '<li' + (m[3] === '\u2611' ? ' data-done="1"' : '') + '>' + (esc3(m[5]) || '<br>') + '</li>'; }
          else { if (cur2) { res += '</ul>'; cur2 = null; kind = ''; } res += '<div>' + (esc3(l) || '<br>') + '</div>'; }
        });
        if (cur2) res += '</ul>';
        return clean(res);
      }
      return '';
    }
    /* copy: hand other apps clean HTML (no inherited colours, fonts or sizes), so it pastes neatly into Gmail and the like */
    function cleanCopy(e) {
      var sel = window.getSelection(); if (!sel.rangeCount || sel.isCollapsed || !ed.contains(sel.anchorNode)) return;
      var box = document.createElement('div'); box.appendChild(sel.getRangeAt(0).cloneContents());
      if (box.children.length && Array.prototype.every.call(box.children, function (c) { return c.tagName === 'LI'; })) {
        var cn = sel.getRangeAt(0).commonAncestorContainer, srcUl = (cn.nodeType === 1 ? cn : cn.parentNode).closest('ul'), wr = document.createElement('ul');
        if (srcUl && srcUl.className) wr.className = srcUl.className; while (box.firstChild) wr.appendChild(box.firstChild); box.appendChild(wr);
      }
      var rawHtml = box.innerHTML;
      Array.prototype.forEach.call(box.querySelectorAll('ul.ck > li'), function (li) { li.insertBefore(document.createTextNode(li.getAttribute('data-done') === '1' ? '\u2611 ' : '\u2610 '), li.firstChild); });
      Array.prototype.forEach.call(box.querySelectorAll('*'), function (el) {
        Array.prototype.slice.call(el.attributes).forEach(function (a) { if (!(el.tagName === 'A' && a.name === 'href') && !(el.tagName === 'IMG' && (a.name === 'src' || a.name === 'alt'))) el.removeAttribute(a.name); });
      });
      var t = sel.toString();
      ownClip = { t: t.replace(/\s+/g, ' ').trim(), h: rawHtml, at: Date.now() };
      /* touch screens (iOS): hand over plain text only, set directly and again through the clipboard API as a backup, and say so.
         Letting the system copy alone left nothing on the clipboard on some iPhones, and rich HTML only pasted as "Item" */
      if (navigator.maxTouchPoints > 0) {
        if (!t) return;
        try { e.clipboardData.setData('text/plain', t); e.preventDefault(); } catch (er) { }
        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).catch(function () { }); } catch (er2) { }
        if (e.type === 'cut') { checkpoint(); document.execCommand('delete'); }
        if (NA.toast) NA.toast(e.type === 'cut' ? 'Cut' : 'Copied');
        return;
      }
      e.clipboardData.setData('text/html', box.innerHTML); e.clipboardData.setData('text/plain', t); e.preventDefault();
      if (e.type === 'cut') { checkpoint(); document.execCommand('delete'); }
    }
    ed.addEventListener('copy', cleanCopy); ed.addEventListener('cut', cleanCopy);
    ed.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a'); if (a && (e.metaKey || e.ctrlKey)) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); } });
  })();

  /* ---------- attachments in the document ---------- */
  function insertAtt(el, range) {
    checkpoint();
    var s = window.getSelection();
    if (range) { s.removeAllRanges(); s.addRange(range); }
    else if (!(s.rangeCount && ed.contains(s.anchorNode))) { if (lastRange && ed.contains(lastRange.startContainer)) { s.removeAllRanges(); s.addRange(lastRange); } else putCaret(ed, 1e9); }
    if (!(s.rangeCount && (ed.contains(s.anchorNode) || s.anchorNode === ed))) putCaret(ed, 1e9);
    s = window.getSelection();
    var a = elOf(s.anchorNode);
    var h = a && a.closest('.clh');
    if (h && ed.contains(h)) { var bd = h.parentNode.querySelector('.clb'); bd.insertBefore(el, bd.firstChild); h.parentNode.setAttribute('data-open', '1'); }
    else {
      var li = a && a.closest('li');
      if (li && ed.contains(li)) { var ul = li.parentNode; ul.parentNode.insertBefore(el, ul.nextSibling); }
      else {
        var blk = anchorLine(s);
        if (!blk) ed.appendChild(el);
        else if (!blk.textContent.trim() && !blk.querySelector('li') && !blk.classList.contains('att') && !blk.classList.contains('cl') && blk !== ed.firstElementChild) blk.parentNode.replaceChild(el, blk);
        else blk.parentNode.insertBefore(el, blk.nextSibling);
      }
    }
    normalize(); if (NA.att) NA.att.hydrate(ed);
    var after = el.nextElementSibling; if (after) { try { putCaret(after, 0); } catch (e) { } }
    queue();
  }

  /* ---------- public API ---------- */
  var Editor = NA.Editor = {
    el: ed,
    load: function (html, key) {
      if (histKey != null) hist[histKey] = { u: ustack, r: rstack };
      histKey = key == null ? null : key;
      var h = key != null && hist[key] ? hist[key] : { u: [], r: [] };
      ustack = h.u; rstack = h.r; burst = false;
      var c = clean(html);
      ed.innerHTML = c || '<div><br></div>'; fixNbsp(); normalize(); if (NA.att) NA.att.hydrate(ed);
      if (pan.classList.contains('nreorder')) setReorder(false);
      histChanged();
    },
    html: function () { return clean(ed.innerHTML); },
    flush: flush,
    queue: queue,
    checkpoint: checkpoint,
    focus: function (end) { ed.focus({ preventScroll: true }); if (end) { var le = ed.lastElementChild; putCaret(le || ed, 1e9); } },
    /* a new note is empty, so focusing is enough; setting the selection from code as well can throw the iOS keyboard (autocorrect, key repeat) out of step */
    focusTitle: function () { ed.focus({ preventScroll: true }); var sl = window.getSelection(); if (sl.rangeCount && sl.anchorNode !== ed && ed.contains(sl.anchorNode)) return; var f = ed.firstElementChild; if (f) putCaret(f, 1e9); },
    undo: doUndo, redo: doRedo,
    canUndo: function () { return ustack.length > 0; }, canRedo: function () { return rstack.length > 0; },
    insertAtt: insertAtt,
    reorder: function (on) { if (setReorder) setReorder(on === undefined ? !pan.classList.contains('nreorder') : on); },
    isReorder: function () { return pan.classList.contains('nreorder'); },
    state: function () {
      var s = window.getSelection(), st = { b: false, i: false, u: false, s: false, block: '' };
      if (!s.rangeCount || !ed.contains(s.anchorNode)) return st;
      try { st.b = document.queryCommandState('bold'); st.i = document.queryCommandState('italic'); st.u = document.queryCommandState('underline'); st.s = document.queryCommandState('strikeThrough'); } catch (e) { }
      var a = elOf(s.anchorNode), li = a && a.closest('li');
      if (li && ed.contains(li)) { var c = li.parentNode.className; st.block = c === 'ck' ? 'ck' : c === 'dash' ? 'dash' : c === 'num' ? 'num' : 'ul'; }
      else { var ln = a && a.closest('div'); while (ln && ln.parentNode !== ed && !(ln.parentNode.classList && ln.parentNode.classList.contains('clb'))) ln = ln.parentNode; if (ln && ln !== ed) { var m = (ln.className || '').match(/t-(title|head|sub|mono|quote|body)/); st.block = m ? m[0] : (ln === ed.firstElementChild && !ln.className ? 't-title' : 't-body'); } }
      return st;
    },
    cmd: function (c, arg) {
      if (c === 'undo') return doUndo();
      if (c === 'redo') return doRedo();
      if (c === 'ro') return Editor.reorder();
      if (pan.classList.contains('nreorder')) return;
      var s0 = window.getSelection();
      if (!(s0.rangeCount && ed.contains(s0.anchorNode))) {
        ed.focus({ preventScroll: true });
        if (lastRange && ed.contains(lastRange.startContainer)) { s0.removeAllRanges(); s0.addRange(lastRange); }
        else putCaret(ed, 1e9);
      }
      checkpoint();
      if (c === 'cl') insertCl();
      else if (c === 'tb') insertTable();
      else if (c === 'ul' || c === 'ck' || c === 'dash' || c === 'num') toggleList(c);
      else if (c === 'bold' || c === 'italic' || c === 'underline' || c === 'strikeThrough') document.execCommand(c);
      else if (c === 'hl') { if (arg) document.execCommand('backColor', false, arg); else document.execCommand('backColor', false, 'transparent'); }
      else if (c === 'block') setBlock(arg);
      else if (c === 'indent' || c === 'outdent') { var tl = indLis(); if (tl.length) indent(tl, c === 'indent' ? 1 : -1); }
      queue();
    }
  };
  NA.noteOpen = function () { return !ed.hidden && ed.dataset.open === '1'; };
})();
