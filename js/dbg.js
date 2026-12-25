/* Selection log: records what touches and selection changes do, and which code line sets the selection.
   Shows as a small panel when Settings > App > "Selection log" is on. Nothing leaves the device. */
(function () {
  'use strict';
  var ed = document.getElementById('ed'); if (!ed) return;
  var log = [], t0 = Date.now(), hud = null, MAX = 60;
  function where() {
    try { var st = (new Error()).stack.split('\n'), out = [], i, m; for (i = 2; i < st.length && out.length < 3; i++) { m = /([\w.]+\.js)[^:]*:(\d+)/.exec(st[i]); if (m && m[1] !== 'dbg.js') out.push(m[1].replace('.js', '') + ':' + m[2]); } return out.join('<'); } catch (e) { return '?'; }
  }
  function path(n) {
    if (!n) return '-'; var p = [], x = n, k = 0;
    while (x && x !== ed && k++ < 4) { p.unshift(x.nodeType === 3 ? '#t' : (x.tagName || '?').toLowerCase() + (x.className && typeof x.className === 'string' ? '.' + x.className.split(' ')[0] : '')); x = x.parentNode; }
    return p.join('>');
  }
  function snap() {
    var s = getSelection(); if (!s.rangeCount) return 'none';
    var r = s.getRangeAt(0), sc = r.startContainer, ec = r.endContainer;
    var inEd = ed.contains(sc);
    var so = 0; if (inEd) { var pre = document.createRange(); pre.selectNodeContents(ed); try { pre.setEnd(sc, r.startOffset); so = pre.toString().length; } catch (e) { } }
    var eo = 0; if (ed.contains(ec)) { var p2 = document.createRange(); p2.selectNodeContents(ed); try { p2.setEnd(ec, r.endOffset); eo = p2.toString().length; } catch (e) { } }
    return (s.isCollapsed ? 'caret' : 'range') + ' ch' + so + '-' + eo + ' "' + s.toString().replace(/\s+/g, ' ').slice(0, 18) + '"';
  }
  function on() { return !!(window.NA && NA.S && NA.S.dbg); }
  function add(kind, msg) { if (!on()) return; log.push(((Date.now() - t0) / 1000).toFixed(2) + ' ' + kind + ' ' + msg); if (log.length > MAX) log.shift(); draw(); }
  function wrap(obj, name) {
    var o = obj[name]; if (!o) return;
    obj[name] = function () { var r = o.apply(this, arguments); if (on() && (this === getSelection() || obj === Selection.prototype)) add('SET', name + ' ' + where() + ' => ' + snap()); return r; };
  }
  ['addRange', 'removeAllRanges', 'collapse', 'extend', 'setBaseAndExtent', 'selectAllChildren', 'setPosition', 'collapseToStart', 'collapseToEnd', 'empty'].forEach(function (n) { try { wrap(Selection.prototype, n); } catch (e) { } });
  document.addEventListener('selectionchange', function () { if (on() && ed.contains((getSelection().anchorNode))) add('SEL', snap()); });
  ['touchstart', 'touchend'].forEach(function (t) {
    document.addEventListener(t, function (e) { var p = (e.changedTouches || e.touches || [])[0]; add(t === 'touchstart' ? 'TS' : 'TE', p ? Math.round(p.clientX) + ',' + Math.round(p.clientY) + ' ' + path(e.target) + (e.defaultPrevented ? ' PREVENTED' : '') : ''); }, { capture: true, passive: true });
  });
  function codes() {
    var t = ed.textContent, m = {}, out = [], i, c;
    for (i = 0; i < t.length; i++) { c = t.charCodeAt(i); if (!/[A-Za-z0-9\u00c0-\u024f]/.test(t.charAt(i))) { var k = c.toString(16); m[k] = (m[k] || 0) + 1; } }
    Object.keys(m).forEach(function (k) { out.push('U+' + k + 'x' + m[k]); });
    return out.join(' ');
  }
  ['pointerdown', 'dblclick', 'contextmenu'].forEach(function (t) { document.addEventListener(t, function (e) { if (ed.contains(e.target)) add(t.slice(0, 3).toUpperCase(), e.pointerType || ''); }, true); });
  function draw() {
    if (!hud || hud.hidden) return;
    hud.textContent = 'CHARS ' + codes() + '\n' + log.slice(-14).join('\n');
  }
  function sync() {
    var on = window.NA && NA.S && NA.S.dbg;
    if (on && !hud) { hud = document.createElement('pre'); hud.id = 'dbgHud'; hud.setAttribute('aria-hidden', 'true'); document.body.appendChild(hud); }
    if (hud) { hud.hidden = !on; if (on) draw(); }
  }
  setInterval(sync, 600);
})();
