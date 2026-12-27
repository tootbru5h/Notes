/* Draw / write blocks. A block is an .att shell (data-k="draw") whose strokes live in data-sv,
   so they save with the note, take part in undo/redo and scale cleanly (vector). */
(function () {
  var NA = window.NA, $ = NA.$, ed = NA.Editor.el;
  var COLORS = ['auto', 'ff3b30', 'ff9500', '34c759', '0a84ff'];
  var WIDTHS = [2, 4, 8];
  var S = { tool: 'pen', color: 'auto', width: 2 };
  var MAXH = 1800, SVGNS = 'http://www.w3.org/2000/svg';

  function parse(sv) {
    var out = [];
    String(sv || '').split('|').forEach(function (s) {
      if (!s) return; var p = s.split(':'); if (p.length < 3) return;
      var nums = p[2].split(',').map(parseFloat), pts = [];
      for (var i = 0; i + 1 < nums.length; i += 2) if (isFinite(nums[i]) && isFinite(nums[i + 1])) pts.push([nums[i], nums[i + 1]]);
      if (pts.length) out.push({ c: p[0], w: parseFloat(p[1]) || 3, p: pts });
    });
    return out;
  }
  function ser(strokes) {
    return strokes.map(function (s) { return s.c + ':' + s.w + ':' + s.p.map(function (q) { return q[0] + ',' + q[1]; }).join(','); }).join('|');
  }
  function dOf(p) {
    if (p.length === 1) return 'M' + p[0][0] + ' ' + p[0][1] + 'l.01 0';
    var d = 'M' + p[0][0] + ' ' + p[0][1];
    for (var i = 1; i < p.length - 1; i++) d += 'Q' + p[i][0] + ' ' + p[i][1] + ' ' + ((p[i][0] + p[i + 1][0]) / 2).toFixed(1) + ' ' + ((p[i][1] + p[i + 1][1]) / 2).toFixed(1);
    var l = p[p.length - 1]; return d + 'L' + l[0] + ' ' + l[1];
  }
  function colorOf(c) { return c === 'auto' ? 'var(--ink)' : '#' + c; }
  function pathEl(s) {
    var e = document.createElementNS(SVGNS, 'path');
    e.setAttribute('d', dOf(s.p)); e.setAttribute('stroke', colorOf(s.c)); e.setAttribute('stroke-width', s.w);
    e.setAttribute('fill', 'none'); e.setAttribute('stroke-linecap', 'round'); e.setAttribute('stroke-linejoin', 'round');
    return e;
  }
  function icon(n) { return '<svg class="ic"><use href="#i-' + n + '"/></svg>'; }

  function build(el) {
    el.contentEditable = 'false'; el.innerHTML = '';
    var w = Math.max(120, parseFloat(el.getAttribute('data-w')) || 640), h = Math.max(90, parseFloat(el.getAttribute('data-h')) || 260);
    var box = document.createElement('div'); box.className = 'drwbox'; box.style.width = w + 'px'; box.style.height = h + 'px';
    var svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('class', 'drwsvg'); svg.setAttribute('aria-label', 'Drawing area');
    box.appendChild(svg);
    var x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.setAttribute('aria-label', 'Remove drawing'); x.innerHTML = icon('close'); box.appendChild(x);
    var rz = document.createElement('span'); rz.className = 'drwrz'; rz.setAttribute('aria-label', 'Resize drawing'); box.appendChild(rz);
    el.appendChild(box);
    el.__strokes = parse(el.getAttribute('data-sv'));
    el.__strokes.forEach(function (s) { svg.appendChild(pathEl(s)); });
  }
  function sync() {
    [tray, sheetTray].forEach(function (t) {
      if (!t) return;
      Array.prototype.forEach.call(t.querySelectorAll('.dt[data-t="pen"],.dt[data-t="eraser"]'), function (b) { b.classList.toggle('on', b.dataset.t === S.tool); });
      Array.prototype.forEach.call(t.querySelectorAll('.dc'), function (b) { b.classList.toggle('on', b.dataset.c === S.color && S.tool === 'pen'); });
      Array.prototype.forEach.call(t.querySelectorAll('.dw'), function (b) { b.classList.toggle('on', Math.abs(parseFloat(b.dataset.w) - S.width) < .6); });
    });
  }
  var sheetTray = null;
  function syncAll() { sync(); }
  function save(el) { el.setAttribute('data-sv', ser(el.__strokes)); }

  /* ---- bottom pencil tray + draw mode ---- */
  var tray = document.createElement('div'); tray.id = 'drawTray'; tray.className = 'drwtools'; tray.setAttribute('role', 'toolbar'); tray.setAttribute('aria-label', 'Pencil options');
  tray.innerHTML = '<button type="button" class="dt" data-t="pen" aria-label="Pen" title="Brush">' + icon('brush') + '</button>' +
    '<button type="button" class="dt" data-t="eraser" aria-label="Eraser" title="Eraser">' + icon('eraser') + '</button><i class="dsep"></i>' +
    COLORS.map(function (c) { return '<button type="button" class="dc" data-c="' + c + '" aria-label="Colour" style="--c:' + (c === 'auto' ? 'var(--ink)' : '#' + c) + '"></button>'; }).join('') + '<i class="dsep"></i>' +
    WIDTHS.map(function (n) { return '<button type="button" class="dw" data-w="' + n + '" aria-label="Thickness ' + n + '" title="Thickness"><i style="height:' + Math.max(2, n * .8) + 'px"></i></button>'; }).join('') + '<i class="dsep"></i>' +
    '<button type="button" class="dt" data-t="grid" aria-label="Paper" title="Paper"><svg class="ic" viewBox="0 0 24 24"><path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/></svg></button>' +
    '<button type="button" class="dt" data-t="clear" aria-label="Clear drawing" title="Clear drawing">' + icon('trash') + '</button>';
  document.body.appendChild(tray);
  var btn = $('#btnDraw'), on = false, last = null;
  function place() { var p = $('#editPane'); if (!p) return; var r = p.getBoundingClientRect(); var hb = $('#histBar'), hw = hb && hb.offsetWidth ? hb.offsetWidth : 80; tray.style.left = Math.round(r.left + (innerWidth <= 600 ? 14 : 18)) + 'px'; if (hb && hb.closest('#tb')) tray.style.bottom = 'calc(max(22px, env(safe-area-inset-bottom)) + var(--kb,0px) + ' + Math.round((44 - tray.offsetHeight) / 2) + 'px)'; else if (hb && hb.offsetHeight) { var hr = hb.getBoundingClientRect(); tray.style.bottom = Math.round((document.documentElement.clientHeight - (hr.top + hr.height / 2) - tray.offsetHeight / 2) * 2) / 2 + 'px'; } tray.style.maxWidth = Math.max(200, r.width - 32 - hw - 10) + 'px'; }
  window.addEventListener('resize', function () { if (on) place(); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { if (on) place(); });
  function setMode(v) {
    on = !!v; if (on) place(); tray.classList.toggle('open', on); document.documentElement.classList.toggle('drawing', on);
    if (btn) { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    sync();
  }
  document.addEventListener('pointerdown', function (e) {
    if (!on) return;
    var t = e.target; if (!t.closest) return;
    if (t.closest('#drawTray, #btnDraw, .drwbox, #menu, .drwgrid, #histBar')) return;
    setMode(false);
  }, true);
  document.addEventListener('keydown', function (e) { if (on && e.key === 'Escape') setMode(false); });

  /* ---- drawing ---- */
  var cur = null;
  ed.addEventListener('pointerdown', function (e) {
    var svg = e.target.closest && e.target.closest('.drwsvg'); if (!svg || e.button) return;
    if (!on) { last = svg.closest('.att'); e.preventDefault(); e.stopPropagation(); if (phone()) openSheet(last); else setMode(true); return; }
    var el = svg.closest('.att'); last = el; if (NA.Editor.isReorder && NA.Editor.isReorder()) return;
    e.preventDefault(); e.stopPropagation();
    var r = svg.getBoundingClientRect();
    cur = { el: el, svg: svg, id: e.pointerId, r: r, moved: false, stroke: null, path: null, erased: false };
    try { svg.setPointerCapture(e.pointerId); } catch (er) { }
    var pt = [+(e.clientX - r.left).toFixed(1), +(e.clientY - r.top).toFixed(1)];
    NA.Editor.checkpoint();
    if (S.tool === 'eraser') { erase(pt); }
    else {
      cur.stroke = { c: S.color, w: S.width, p: [pt] };
      cur.path = pathEl(cur.stroke); svg.appendChild(cur.path);
    }
  }, true);
  function dist2(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    var x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1]; return x * x + y * y;
  }
  function erase(pt) {
    var el = cur.el, keep = el.__strokes.filter(function (s) {
      return !s.p.some(function (q, i) { return dist2(pt, q, s.p[i + 1] || q) < 144; });
    });
    if (keep.length !== el.__strokes.length) {
      el.__strokes = keep; cur.erased = true;
      var svg = cur.svg; while (svg.firstChild) svg.removeChild(svg.firstChild); keep.forEach(function (s) { svg.appendChild(pathEl(s)); });
    }
  }
  document.addEventListener('pointermove', function (e) {
    if (!cur || e.pointerId !== cur.id) return;
    var pt = [+(e.clientX - cur.r.left).toFixed(1), +(e.clientY - cur.r.top).toFixed(1)];
    cur.moved = true;
    if (S.tool === 'eraser') { erase(pt); return; }
    var last = cur.stroke.p[cur.stroke.p.length - 1];
    if (Math.abs(pt[0] - last[0]) + Math.abs(pt[1] - last[1]) < 1.2) return;
    cur.stroke.p.push(pt); cur.path.setAttribute('d', dOf(cur.stroke.p));
  });
  function endDraw(e) {
    if (!cur || (e && e.pointerId !== cur.id)) return;
    var c = cur; cur = null;
    if (c.stroke) { c.el.__strokes.push(c.stroke); save(c.el); NA.Editor.queue(); }
    else if (c.erased) { save(c.el); NA.Editor.queue(); }
  }
  document.addEventListener('pointerup', endDraw); document.addEventListener('pointercancel', endDraw);

  /* ---- tools ---- */
  tray.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var el = last && last.isConnected ? last : ed.querySelector('.att[data-k="draw"]');
    if (b.classList.contains('dc')) { S.color = b.dataset.c; S.tool = 'pen'; }
    else if (b.classList.contains('dw')) { S.width = parseFloat(b.dataset.w); S.tool = 'pen'; }
    else if (b.dataset.t === 'pen' || b.dataset.t === 'eraser') S.tool = b.dataset.t;
    else if (b.dataset.t === 'grid') { toggleGrid(b, el); return; }
    else if (b.dataset.t === 'clear') {
      if (!el || !el.__strokes || !el.__strokes.length) return;
      NA.Editor.checkpoint(); el.__strokes = []; save(el); el.querySelector('.drwsvg').replaceChildren(); NA.Editor.queue();
    }
    syncAll();
  });

  /* ---- paper (grid) menu ---- */
  var GRIDS = [['none', 'Blank', ''], ['lines', 'Lined', 'M3 8h18M3 13h18M3 18h18'], ['small', 'Grid, small', 'M4 4h16v16H4zM4 8h16M4 12h16M4 16h16M8 4v16M12 4v16M16 4v16'], ['large', 'Grid, large', 'M4 4h16v16H4zM4 12h16M12 4v16'], ['dots', 'Dotted', 'M7 7h.01M12 7h.01M17 7h.01M7 12h.01M12 12h.01M17 12h.01M7 17h.01M12 17h.01M17 17h.01']];
  var gm = document.createElement('div'); gm.className = 'drwgrid'; gm.hidden = true; gm.setAttribute('role', 'menu');
  gm.innerHTML = GRIDS.map(function (g) { return '<button type="button" role="menuitemradio" data-g="' + g[0] + '"><svg class="ic" viewBox="0 0 24 24"><path d="' + g[2] + '"' + (g[0] === 'dots' ? ' stroke-linecap="round" stroke-width="2.4"' : '') + '/></svg><span>' + g[1] + '</span><svg class="ic ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>'; }).join('');
  document.body.appendChild(gm);
  var gel = null;
  function toggleGrid(b, el) {
    if (!gm.hidden) { gm.hidden = true; b.classList.remove('on'); return; }
    if (!el) return; gel = el;
    var cur = el.getAttribute('data-grid') || 'none';
    Array.prototype.forEach.call(gm.querySelectorAll('button'), function (x) { x.classList.toggle('on', x.dataset.g === cur); });
    gm.hidden = false; b.classList.add('on');
    var r = b.getBoundingClientRect(), w = gm.offsetWidth;
    gm.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    gm.style.top = Math.max(8, r.top - gm.offsetHeight - 8) + 'px';
  }
  gm.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !gel || !gel.isConnected) return;
    e.preventDefault(); e.stopPropagation();
    var inSheet = gel.closest && gel.closest('#drawSheet');
    if (!inSheet) NA.Editor.checkpoint();
    if (b.dataset.g === 'none') gel.removeAttribute('data-grid'); else gel.setAttribute('data-grid', b.dataset.g);
    if (!inSheet) NA.Editor.queue(); else sheetDirty = true;
    gm.hidden = true;
    var gb = tray.querySelector('[data-t="grid"]'); if (gb) gb.classList.remove('on'); if (sheetTray) { gb = sheetTray.querySelector('[data-t="grid"]'); if (gb) gb.classList.remove('on'); }
  });
  document.addEventListener('pointerdown', function (e) {
    if (gm.hidden || gm.contains(e.target) || (e.target.closest && e.target.closest('[data-t="grid"]'))) return;
    gm.hidden = true; var gb = tray.querySelector('[data-t="grid"]'); if (gb) gb.classList.remove('on');
  }, true);

  /* ---- corner resize ---- */
  (function () {
    var rs = null;
    ed.addEventListener('pointerdown', function (e) {
      var h = e.target.closest && e.target.closest('.drwrz'); if (!h) return;
      e.preventDefault(); e.stopPropagation();
      var box = h.closest('.drwbox'), el = box.closest('.att'), r = box.getBoundingClientRect();
      rs = { box: box, el: el, x0: e.clientX, y0: e.clientY, w0: r.width, h0: r.height, id: e.pointerId, moved: false };
      try { h.setPointerCapture(e.pointerId); } catch (er) { }
      el.classList.add('act');
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (!rs || e.pointerId !== rs.id) return;
      if (!rs.moved) { rs.moved = true; NA.Editor.checkpoint(); }
      var maxW = Math.max(120, edW());
      var w = Math.max(120, Math.min(maxW, rs.w0 + e.clientX - rs.x0)), h = Math.max(90, Math.min(MAXH, rs.h0 + e.clientY - rs.y0));
      rs.box.style.width = Math.round(w) + 'px'; rs.box.style.height = Math.round(h) + 'px';
      rs.el.setAttribute('data-w', String(Math.round(w))); rs.el.setAttribute('data-h', String(Math.round(h)));
    });
    function end(e) { if (!rs || (e && e.pointerId !== rs.id)) return; var m = rs.moved; rs.el.classList.remove('act'); rs = null; if (m) NA.Editor.queue(); }
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  })();

  /* ---- insert ---- */
  function insert() {
    var el = document.createElement('div'); el.className = 'att drw';
    el.setAttribute('data-k', 'draw'); el.setAttribute('data-w', String(Math.round(Math.min(640, Math.max(240, edW()))))); el.setAttribute('data-h', '260'); el.setAttribute('data-sv', '');
    NA.Editor.insertAtt(el); last = el;
    S.tool = 'pen'; sync();
  }
  if (btn) btn.addEventListener('click', function () {
    if (btn.disabled) return;
    if (phone()) { openSheet(null); return; }
    if (on) { setMode(false); return; }
    var all = ed.querySelectorAll('.att[data-k="draw"]');
    if (all.length) last = (last && last.isConnected) ? last : all[all.length - 1]; else insert();
    setMode(true);
  });

  /* ---- phones: full-screen drawing sheet (no keyboard, no floating bars) ---- */
  function phone() { return innerWidth <= 600; }
  function edW() { return ed.getBoundingClientRect().width + (phone() ? 22 : 0); }
  var sheetDirty = false;
  var sheet = document.createElement('div'); sheet.id = 'drawSheet'; sheet.hidden = true; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Drawing');
  sheet.innerHTML = '<div class="ds-top">' +
    '<button type="button" class="ds-b glass" data-a="cancel" aria-label="Cancel">' + icon('close') + '</button>' +
    '<div class="ds-mid"><button type="button" class="ds-b glass" data-a="undo" aria-label="Undo stroke">' + icon('undo') + '</button><button type="button" class="ds-b glass" data-a="redo" aria-label="Redo stroke">' + icon('redo') + '</button></div>' +
    '<button type="button" class="ds-b ds-ok" data-a="done" aria-label="Done"><svg class="ic" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button></div>' +
    '<div class="ds-area"></div><div class="ds-tools"></div>';
  document.body.appendChild(sheet);
  sheetTray = document.createElement('div'); sheetTray.className = 'drwtools ds-tray glass'; sheetTray.innerHTML = tray.innerHTML;
  sheetTray.insertAdjacentHTML('beforeend', '<button type="button" class="ds-ar" data-t="ar" aria-label="Shape" title="Shape of the saved drawing">Fit</button>');
  sheet.querySelector('.ds-tools').appendChild(sheetTray);
  var sArea = sheet.querySelector('.ds-area'), sAtt = null, sTarget = null, sUndo = [], sRedo = [], sc = null, sz = null, sOpen = false;
  function sSvg() { return sAtt && sAtt.querySelector('.drwsvg'); }
  function sRedraw() { var svg = sSvg(); if (!svg) return; while (svg.firstChild) svg.removeChild(svg.firstChild); sAtt.__strokes.forEach(function (st) { svg.appendChild(pathEl(st)); }); }
  function sBtns() {
    if (sAtt) sFrame();
    var u = sheet.querySelector('[data-a="undo"]'), r = sheet.querySelector('[data-a="redo"]');
    u.disabled = !sUndo.length; r.disabled = !sRedo.length;
  }
  function sPush(snap) { sUndo.push(snap); sRedo = []; sheetDirty = true; sBtns(); }
  var ARS = [['fit', 'Fit', 0], ['1:1', '1:1', 1], ['4:3', '4:3', 4 / 3], ['4:5', '4:5', 4 / 5]], sAr = 'fit', PAD = 18;
  function arLabel() { var x = ARS.filter(function (r) { return r[0] === sAr; })[0] || ARS[0]; return x[1]; }
  function mapStrokes(list, k, dx, dy) { return list.map(function (st) { return { c: st.c, w: +(st.w * k).toFixed(2), p: st.p.map(function (q) { return [+(q[0] * k + dx).toFixed(1), +(q[1] * k + dy).toFixed(1)]; }) }; }); }
  /* the frame that wraps what was drawn, with white space added to reach the chosen shape */
  function cropOf(strokes) {
    if (!strokes.length) return null;
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    strokes.forEach(function (st) { var h = st.w / 2; st.p.forEach(function (q) { x0 = Math.min(x0, q[0] - h); y0 = Math.min(y0, q[1] - h); x1 = Math.max(x1, q[0] + h); y1 = Math.max(y1, q[1] + h); }); });
    var w = x1 - x0 + PAD * 2, h = y1 - y0 + PAD * 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    var r = (ARS.filter(function (a) { return a[0] === sAr; })[0] || ARS[0])[2];
    if (r) { if (w / h < r) w = h * r; else h = w / r; }
    w = Math.max(w, 120); h = Math.max(h, 90);
    return { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
  }
  function sFrame() {
    var box = sAtt && sAtt.querySelector('.drwbox'); if (!box) return;
    var f = box.querySelector('.ds-frame'); if (!f) { f = document.createElement('div'); f.className = 'ds-frame'; box.appendChild(f); }
    var c = cropOf(sAtt.__strokes); f.hidden = !c;
    if (c) { f.style.left = c.x + 'px'; f.style.top = c.y + 'px'; f.style.width = c.w + 'px'; f.style.height = c.h + 'px'; }
    var ab = sheetTray.querySelector('.ds-ar'); if (ab) ab.textContent = arLabel();
  }
  function openSheet(target) {
    if (sOpen) return;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    sOpen = true; sTarget = target || null; sUndo = []; sRedo = []; sheetDirty = false;
    sheet.hidden = false; void sheet.offsetWidth;
    var aw = Math.round(sArea.clientWidth), ah = Math.round(sArea.clientHeight);
    sAtt = document.createElement('div'); sAtt.className = 'att drw'; sAtt.setAttribute('data-k', 'draw');
    var strokes = [];
    sAr = (target && target.getAttribute('data-ar')) || 'fit';
    if (target) {
      var tw = parseFloat(target.getAttribute('data-w')) || aw, th = parseFloat(target.getAttribute('data-h')) || 260, k = Math.min(1, (aw - 16) / tw, (ah - 16) / th);
      strokes = mapStrokes(parse(target.getAttribute('data-sv')), k, (aw - tw * k) / 2, (ah - th * k) / 2);
      if (target.hasAttribute('data-grid')) sAtt.setAttribute('data-grid', target.getAttribute('data-grid'));
    }
    sAtt.setAttribute('data-w', String(aw)); sAtt.setAttribute('data-h', String(ah)); sAtt.setAttribute('data-sv', ser(strokes));
    build(sAtt); sArea.replaceChildren(sAtt); sBtns(); sync(); sFrame();
    requestAnimationFrame(function () { sheet.classList.add('open'); });
  }
  function closeSheet() {
    if (!sOpen) return; sOpen = false; sheet.classList.remove('open'); gm.hidden = true;
    setTimeout(function () { if (!sOpen) { sheet.hidden = true; sArea.replaceChildren(); sAtt = null; } }, (NA.S && NA.S.dur || 450) + 80);
  }
  function commitSheet() {
    var strokes = sAtt.__strokes, g = sAtt.getAttribute('data-grid');
    if (!sTarget) {
      if (!strokes.length) { closeSheet(); return; }
      insert(); sTarget = last;
    } else if (!sheetDirty) { closeSheet(); return; } else NA.Editor.checkpoint();
    var c = cropOf(strokes) || { x: 0, y: 0, w: 240, h: 180 };
    var maxW = Math.max(160, Math.round(edW())), k = Math.min(1, maxW / c.w);
    var out = mapStrokes(strokes, k, -c.x * k, -c.y * k);
    sTarget.setAttribute('data-sv', ser(out)); sTarget.setAttribute('data-w', String(Math.round(c.w * k))); sTarget.setAttribute('data-h', String(Math.round(c.h * k)));
    if (sAr === 'fit') sTarget.removeAttribute('data-ar'); else sTarget.setAttribute('data-ar', sAr);
    if (g) sTarget.setAttribute('data-grid', g); else sTarget.removeAttribute('data-grid');
    build(sTarget); NA.Editor.queue(); closeSheet();
  }
  function cancelSheet() {
    if (sheetDirty && sAtt && sAtt.__strokes.length && !window.confirm('Discard your changes to this drawing?')) return;
    closeSheet();
  }
  sheet.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button[data-a]'); if (!b || b.disabled) return;
    var a = b.dataset.a;
    if (a === 'done') commitSheet(); else if (a === 'cancel') cancelSheet();
    else if (a === 'undo' && sUndo.length) { sRedo.push(ser(sAtt.__strokes)); sAtt.__strokes = parse(sUndo.pop()); sRedraw(); sBtns(); }
    else if (a === 'redo' && sRedo.length) { sUndo.push(ser(sAtt.__strokes)); sAtt.__strokes = parse(sRedo.pop()); sRedraw(); sBtns(); }
  });
  document.addEventListener('keydown', function (e) { if (sOpen && e.key === 'Escape') cancelSheet(); });
  sheetTray.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button'); if (!b) return; e.preventDefault(); e.stopPropagation();
    if (b.classList.contains('dc')) { S.color = b.dataset.c; S.tool = 'pen'; }
    else if (b.classList.contains('dw')) { S.width = parseFloat(b.dataset.w); S.tool = 'pen'; }
    else if (b.dataset.t === 'pen' || b.dataset.t === 'eraser') S.tool = b.dataset.t;
    else if (b.dataset.t === 'ar') { var i = 0; ARS.forEach(function (r, n) { if (r[0] === sAr) i = n; }); sAr = ARS[(i + 1) % ARS.length][0]; if (sAtt.__strokes.length) sheetDirty = true; sFrame(); return; }
    else if (b.dataset.t === 'grid') { toggleGrid(b, sAtt); return; }
    else if (b.dataset.t === 'clear') { if (!sAtt.__strokes.length) return; sPush(ser(sAtt.__strokes)); sAtt.__strokes = []; sRedraw(); sBtns(); }
    sync();
  });
  function sErase(pt) {
    var keep = sAtt.__strokes.filter(function (st) { return !st.p.some(function (q, i) { return dist2(pt, q, st.p[i + 1] || q) < 144; }); });
    if (keep.length !== sAtt.__strokes.length) { sAtt.__strokes = keep; sc.erased = true; sRedraw(); }
  }
  sArea.addEventListener('pointerdown', function (e) {
    var rz = e.target.closest && e.target.closest('.drwrz');
    if (rz) {
      e.preventDefault(); var box = rz.closest('.drwbox'), r = box.getBoundingClientRect();
      sz = { id: e.pointerId, box: box, x0: e.clientX, y0: e.clientY, w0: r.width, h0: r.height };
      try { rz.setPointerCapture(e.pointerId); } catch (er) { } return;
    }
    var svg = e.target.closest && e.target.closest('.drwsvg'); if (!svg || e.button) return;
    e.preventDefault();
    var r2 = svg.getBoundingClientRect(), pt = [+(e.clientX - r2.left).toFixed(1), +(e.clientY - r2.top).toFixed(1)];
    sc = { id: e.pointerId, svg: svg, r: r2, stroke: null, path: null, erased: false, snap: ser(sAtt.__strokes) };
    try { svg.setPointerCapture(e.pointerId); } catch (er) { }
    if (S.tool === 'eraser') sErase(pt);
    else { sc.stroke = { c: S.color, w: S.width, p: [pt] }; sc.path = pathEl(sc.stroke); svg.appendChild(sc.path); }
  });
  document.addEventListener('pointermove', function (e) {
    if (sz && e.pointerId === sz.id) {
      var aw = sArea.clientWidth - 32, w = Math.max(120, Math.min(aw, sz.w0 + e.clientX - sz.x0)), h = Math.max(90, Math.min(MAXH, sz.h0 + e.clientY - sz.y0));
      sz.box.style.width = Math.round(w) + 'px'; sz.box.style.height = Math.round(h) + 'px';
      sAtt.setAttribute('data-w', String(Math.round(w))); sAtt.setAttribute('data-h', String(Math.round(h))); sz.moved = true; return;
    }
    if (!sc || e.pointerId !== sc.id) return;
    var pt = [+(e.clientX - sc.r.left).toFixed(1), +(e.clientY - sc.r.top).toFixed(1)];
    if (S.tool === 'eraser') { sErase(pt); return; }
    var lp = sc.stroke.p[sc.stroke.p.length - 1];
    if (Math.abs(pt[0] - lp[0]) + Math.abs(pt[1] - lp[1]) < 1.2) return;
    sc.stroke.p.push(pt); sc.path.setAttribute('d', dOf(sc.stroke.p));
  });
  function sEnd(e) {
    if (sz && (!e || e.pointerId === sz.id)) { if (sz.moved) sheetDirty = true; sz = null; return; }
    if (!sc || (e && e.pointerId !== sc.id)) return;
    var c = sc; sc = null;
    if (c.stroke) { sAtt.__strokes.push(c.stroke); sPush(c.snap); }
    else if (c.erased) sPush(c.snap);
  }
  document.addEventListener('pointerup', sEnd); document.addEventListener('pointercancel', sEnd);

  NA.draw = { hydrate: build, insert: insert };
})();
