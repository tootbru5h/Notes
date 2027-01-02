/* App shell: folders, note list, menus, settings, navigation */
(function () {
  'use strict';
  var NA = window.NA, $ = NA.$, $$ = NA.$$, esc = NA.esc, Ed = NA.Editor;
  var app = $('#app'), side = $('#side'), ed = Ed.el, doc = $('#doc'), noEdit = $('#noEdit');
  var folders = [], notes = [], cur = null, query = '', DAY = 864e5, TRASH_DAYS = 30;
  var byId = function (id) { for (var i = 0; i < notes.length; i++) if (notes[i].id === id) return notes[i]; return null; };
  var fById = function (id) { for (var i = 0; i < folders.length; i++) if (folders[i].id === id) return folders[i]; return null; };
  NA.curId = function () { return cur ? cur.id : null; };

  /* ---------- text helpers ---------- */
  function lines(html) {
    var t = document.createElement('template');
    t.innerHTML = (html || '').replace(/<\/(div|li|tr|p|td)>|<br\s*\/?>/gi, '$&\n');
    return t.content.textContent.split(/\n+/).map(function (s) { return s.replace(/[​﻿]/g, '').trim(); }).filter(Boolean);
  }
  function attIds(html) { var out = [], re = /data-aid="([\w.\-]+)"/g, m; while ((m = re.exec(html || ''))) out.push(m[1]); return out; }
  function refresh(n) { var l = lines(n.html); n.title = l[0] || ''; n.snip = l[1] || ''; n.text = l.join('\n').toLowerCase(); n.atts = attIds(n.html); }
  function save(n) { var c = {}; Object.keys(n).forEach(function (k) { c[k] = n[k]; }); return NA.set('notes', n.id, c); }
  var ficons = {};
  function saveFolders() { NA.set('kv', 'folders', folders); }
  function saveFicons() { NA.set('kv', 'ficons', ficons); }
  function isEmptyNote(n) { return !n.title && !(n.atts && n.atts.length) && !/<table|class="cl"|<ul/.test(n.html || ''); }

  /* ---------- dates ---------- */
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function startOfDay(t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function bucket(ts) {
    var now = Date.now(), sod = startOfDay(now), d = new Date(ts);
    if (ts >= sod) return { k: 0, l: 'Today' };
    if (ts >= sod - DAY) return { k: 1, l: 'Yesterday' };
    if (ts >= sod - 7 * DAY) return { k: 2, l: 'Previous 7 Days' };
    if (ts >= sod - 30 * DAY) return { k: 3, l: 'Previous 30 Days' };
    if (d.getFullYear() === new Date(now).getFullYear()) return { k: 100 - d.getMonth(), l: MONTHS[d.getMonth()] };
    return { k: 1000 - d.getFullYear() + 3000 * 0, l: String(d.getFullYear()) };
  }
  var SDF = { t: new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }), w: new Intl.DateTimeFormat(undefined, { weekday: 'long' }), a: new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }), b: new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: '2-digit' }) }, sdCache = {}, sdDay = 0;
  function shortDate(ts) {
    var now = Date.now(), sod = startOfDay(now);
    if (sdDay !== sod) { sdDay = sod; sdCache = {}; }
    if (ts >= sod) return SDF.t.format(ts);
    var day = startOfDay(ts), c = sdCache[day]; if (c) return c;
    c = ts >= sod - 6 * DAY ? SDF.w.format(ts) : (new Date(ts).getFullYear() === new Date(now).getFullYear() ? SDF.a : SDF.b).format(ts);
    return (sdCache[day] = c);
  }
  function longDate(ts) { var d = new Date(ts); return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: '2-digit', minute: '2-digit' }); }

  /* ---------- menus ---------- */
  var menuEl = $('#menu'), scrim = $('#scrim'), menuOn = false, lastAnchor = null, closedAt = 0;
  menuEl.addEventListener('toggle', function (e) { if (e.newState === 'closed') { menuOn = false; closedAt = Date.now(); menuEl.classList.remove('on'); } });
  function placeMenu(a) {
    var r = a.getBoundingClientRect ? a.getBoundingClientRect() : { left: a.x, right: a.x, top: a.y, bottom: a.y, width: 0 };
    var w = menuEl.offsetWidth, h = menuEl.offsetHeight, vw = innerWidth, vh = innerHeight;
    var left = Math.min(Math.max(8, r.right - w), vw - w - 8), top = r.bottom + 8;
    if (a.x != null && !a.getBoundingClientRect) left = Math.min(Math.max(8, r.left), vw - w - 8);
    var up = (r.top + r.bottom) / 2 > vh * .55 || top + h > vh - 8;
    if (up) top = Math.max(8, r.top - h - 8);
    menuEl.style.left = left + 'px'; menuEl.style.top = top + 'px';
    menuEl.style.setProperty('--ox', (up ? 'bottom ' : 'top ') + (r.right - left > w / 2 ? 'right' : 'left'));
    menuEl.style.setProperty('--mo', Math.round((r.left + r.right) / 2 - left) + 'px ' + Math.round((r.top + r.bottom) / 2 - top) + 'px');
    menuEl.classList.toggle('up', up);
  }
  var skipAnchor = null, skipT = 0;
  document.addEventListener('pointerdown', function (e) {
    if (!menuOn) return;
    var b = e.target.closest && e.target.closest('button'); if (!b || b.closest('#menu')) return;
    skipAnchor = b; clearTimeout(skipT); skipT = setTimeout(function () { skipAnchor = null; }, 1500);
  }, true);
  document.addEventListener('pointerdown', function (e) { if (menuOn && !menuEl.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('keydown', function (e) { if (menuOn && e.key === 'Escape') { closeMenu(); } }, true);
  window.addEventListener('blur', function () { if (menuOn) closeMenu(); });
  document.addEventListener('scroll', function (e) { if (menuOn && !menuEl.contains(e.target)) closeMenu(); }, true);
  function openMenu(anchor, build) {
    if (anchor === skipAnchor) { skipAnchor = null; return; }
    if (anchor === lastAnchor && Date.now() - closedAt < 250) return;
    clearTimeout(menuHideT); menuEl.classList.remove('fmtm'); lastAnchor = anchor; menuEl.innerHTML = ''; build(menuEl);
    if (menuEl.matches(':popover-open')) menuEl.hidePopover();
    menuEl.classList.remove('closing'); menuEl.showPopover(); menuOn = true; placeMenu(anchor); void menuEl.offsetWidth; menuEl.classList.add('on');
    menuEl.tabIndex = -1; menuEl.focus({ preventScroll: true });
  }
  var menuHideT = 0;
  function closeMenu() { if (!menuOn) return; menuOn = false; menuEl.classList.add('closing'); menuEl.classList.remove('on'); closedAt = Date.now(); clearTimeout(menuHideT); menuHideT = setTimeout(function () { if (!menuOn) { try { menuEl.hidePopover(); } catch (e) { } } }, menuEl.classList.contains('fmtm') ? 330 : 240); }
  function listMenu(arr) {
    return function (m) {
      var hasChk = arr.some(function (it) { return it.chk; }); m.classList.toggle('hck', hasChk);
      arr.forEach(function (it) {
        if (it.sep) { m.insertAdjacentHTML('beforeend', '<div class="msep"></div>'); return; }
        if (it.head) { m.insertAdjacentHTML('beforeend', '<div class="mhead">' + esc(it.head) + '</div>'); return; }
        var b = document.createElement('button'); b.type = 'button'; b.className = 'mi' + (it.danger ? ' danger' : '') + (it.chk ? ' chk' : ''); b.setAttribute('role', 'menuitem');
        b.innerHTML = (it.icon ? NA.icon(it.icon) : '') + '<span>' + esc(it.label) + '</span>';
        b.style.paddingLeft = ((hasChk ? 42 : 18) + (it.indent || 0) * 16) + 'px';
        b.addEventListener('click', function () { closeMenu(); if (it.fn) setTimeout(it.fn, 0); });
        m.appendChild(b);
      });
    };
  }
  /* ---------- dialog ---------- */
  var dlg = $('#dlg'), dlgForm = $('#dlgForm'), dlgInput = $('#dlgInput'), dlgCb = null;
  function ask(o, cb) {
    $('#dlgTitle').textContent = o.title; $('#dlgMsg').textContent = o.msg || ''; $('#dlgMsg').hidden = !o.msg;
    dlgInput.hidden = !o.input; dlgInput.value = o.value || ''; dlgInput.placeholder = o.placeholder || '';
    $('#dlgOk').textContent = o.ok || 'OK'; $('#dlgOk').classList.toggle('danger', !!o.danger); dlgCb = cb;
    dlg.hidden = false; setTimeout(function () { (o.input ? dlgInput : $('#dlgOk')).focus(); if (o.input) dlgInput.select(); }, 30);
  }
  function endAsk(ok) { var cb = dlgCb, v = dlgInput.value.trim(); dlgCb = null; dlg.hidden = true; if (ok && cb) cb(v); }
  dlgForm.addEventListener('submit', function (e) { e.preventDefault(); if (!dlgInput.hidden && !dlgInput.value.trim()) return; endAsk(true); });
  $('#dlgCancel').addEventListener('click', function () { endAsk(false); });
  dlg.addEventListener('mousedown', function (e) { if (e.target === dlg) endAsk(false); });

  /* ---------- folders ---------- */
  function folderTree() {
    var out = [];
    (function walk(parent, depth) {
      folders.filter(function (f) { return (f.parent || null) === parent; }).forEach(function (f) { out.push({ f: f, d: depth }); if (f.open !== false) walk(f.id, depth + 1); });
    })(null, 0);
    return out;
  }
  function descendants(id) { var out = [id]; folders.forEach(function (f) { if (f.parent === id) out = out.concat(descendants(f.id)); }); return out; }
  /* a folder shows its own notes and those of every sub-folder below it */
  function inFolder(nf, f) { for (var id = nf, g = 0; id && g < 20; g++) { if (id === f) return true; var pf = fById(id); id = pf && pf.parent; } return false; }
  function hasKids(f) { return folders.some(function (x) { return x.parent === f; }); }
  function counts() {
    var c = { all: 0, trash: 0 };
    notes.forEach(function (n) { if (n.del) c.trash++; else { c.all++; for (var id = n.folder, g = 0; id && g < 20; g++) { c[id] = (c[id] || 0) + 1; var pf = fById(id); id = pf && pf.parent; } } });
    return c;
  }
  var animate = true; var clickedF = null, lastFH = '', lastFK = '', lastLH = '';
  function fic(id, def) {
    var o = ficons[id] || {}, inner, bg = o.bg;
    for (var pf = fById(id), g = 0; !bg && pf && pf.parent && g < 20; g++) { bg = (ficons[pf.parent] || {}).bg; pf = fById(pf.parent); }
    if (o.e && o.e.slice(0, 2) === 'i:') inner = NA.icon(o.e.slice(2)); else if (o.e) inner = '<span class="em">' + esc(o.e) + '</span>'; else inner = NA.icon(def);
    return '<span class="fic' + (bg ? ' bg' : '') + '" data-ic="' + id + '"' + (bg ? ' style="--fbg:#' + bg + '"' : '') + '>' + inner + '</span>';
  }
  var EMOJI = ['🏠','📁','⭐','❤️','💡','📚','🛒','✈️','🎯','🎨','🎵','💼','🧠','🌱','🔥','✅','🍽️','🏋️','💰','🎮','📷','🧳','🛠️','🎁'];
  var MORE = ('😀😃😄😁😆😅😂🙂😉😊😍🥰😘😎🤓🤔😴🥳😇🤩😌😏🙃🥹😭😤🤯😱🙏👍👏🙌💪👀🧘🏃🚴🏊⚽🏀🎾🏆🎬🎤🎧🎸🎹📖✏️🖊️📝📌📎✂️🔑🔒💻📱⌚📅⏰🌞🌙⭐🌈☀️⛅🌧️❄️🌸🌷🌻🌳🌴🍀🌍🏔️🏖️🏕️🚗🚲🚆🛫⛵🍎🍕🍔🍣🍜🥗🍰🍪☕🍷🍺🐶🐱🐻🦊🐼🦋🐢🐬💎💡🔧🧰🏡🏢🏫🏥🛒🎓💼📈💳🎉🎈').match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu);
  var GLYPHS = ['folder','note','star','heart','home','book','bulb','cart','plane','tag','suitcase','case','workout','chat','journal','health','laptop','train'];
  var SWATCH = ['ff3b30','ff9500','ffcc00','34c759','0a84ff','5e5ce6','ff2d55','8e8e93'];
  function iconPicker(id, anchor) {
    openMenu(anchor, function (m) {
      var box = document.createElement('div'); box.className = 'icp'; var more = false;
      function draw() {
        var o = ficons[id] || {};
        box.innerHTML = '<div class="icp-top"><input class="icp-in" type="text" maxlength="8" placeholder="Type or paste an emoji" aria-label="Custom emoji"><button type="button" class="icp-mo' + (more ? ' on' : '') + '" data-more="1" title="More emoji" aria-label="More emoji">' + NA.icon('smile') + '</button></div>' +
          (more ? '<div class="icp-all">' + MORE.map(function (e) { return '<button type="button" class="icp-i' + (o.e === e ? ' on' : '') + '" data-e="' + e + '">' + e + '</button>'; }).join('') + '</div>' : '') +
          '<div class="icp-h">Icon</div><div class="icp-g">' +
          '<button type="button" class="icp-i' + (!o.e ? ' on' : '') + '" data-e="" title="Default">' + NA.icon(id === 'all' ? 'all' : id === 'trash' ? 'trash' : 'folder') + '</button>' +
          GLYPHS.filter(function (g) { return g !== 'folder'; }).map(function (g) { return '<button type="button" class="icp-i' + (o.e === 'i:' + g ? ' on' : '') + '" data-e="i:' + g + '" title="' + g + '">' + NA.icon(g) + '</button>'; }).join('') +
          EMOJI.map(function (e) { return '<button type="button" class="icp-i' + (o.e === e ? ' on' : '') + '" data-e="' + e + '">' + e + '</button>'; }).join('') +
          '</div>' +
          '<div class="icp-h">Background</div><div class="icp-c">' +
          '<button type="button" class="icp-sw none' + (!o.bg ? ' on' : '') + '" data-bg="" title="No color" aria-label="No color"></button>' +
          SWATCH.map(function (c) { return '<button type="button" class="icp-sw' + (o.bg === c ? ' on' : '') + '" data-bg="' + c + '" style="--c:#' + c + '" aria-label="Color"></button>'; }).join('') +
          '<button type="button" class="icp-sw cust' + (o.bg && SWATCH.indexOf(o.bg) < 0 ? ' on' : '') + '" data-custom="1" ' + (o.bg && SWATCH.indexOf(o.bg) < 0 ? 'style="--c:#' + o.bg + '" ' : '') + 'title="Custom color" aria-label="Custom color"></button></div>';
      }
      function set(k, v) { var o = ficons[id] || (ficons[id] = {}); if (v) o[k] = v; else delete o[k]; if (!o.e && !o.bg) delete ficons[id]; saveFicons(); animate = false; renderFolders(); draw(); }
      box.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return; e.stopPropagation();
        if (b.dataset.more) { more = !more; draw(); var inp = box.querySelector('.icp-in'); if (inp && !more) inp.focus(); return; }
        if (b.dataset.custom) {
          var cur = (ficons[id] && ficons[id].bg) ? '#' + ficons[id].bg : '#0a84ff';
          closeMenu();
          setTimeout(function () {
            var anc = document.querySelector('.fic[data-ic="' + id + '"]') || anchor;
            NA.colorPicker.open({
              anchor: anc, title: 'Background colour', value: cur,
              presets: SWATCH.map(function (c) { return { key: c, name: '#' + c, css: '#' + c }; }),
              onChange: function (hex) { var o = ficons[id] || (ficons[id] = {}); o.bg = hex.slice(1); saveFicons(); animate = false; renderFolders(); },
              onPreset: function (key) { var o = ficons[id] || (ficons[id] = {}); o.bg = key; saveFicons(); animate = false; renderFolders(); }
            });
          }, 30);
          return;
        }
        if (b.dataset.e !== undefined && b.classList.contains('icp-i')) set('e', b.dataset.e);
        else if (b.dataset.bg !== undefined) set('bg', b.dataset.bg);
      });
      box.addEventListener('input', function (e) {
        if (!e.target.classList.contains('icp-in')) return;
        var v = Array.from(e.target.value.trim())[0 ] ? e.target.value.trim() : ''; if (v) { var o = ficons[id] || (ficons[id] = {}); o.e = v; saveFicons(); animate = false; renderFolders(); }
      });
      box.addEventListener('change', function (e) { if (e.target.classList.contains('icp-in') && e.target.value.trim()) draw(); });
      draw(); m.appendChild(box);
    });
  }
  function renderFolders() {
    if (document.querySelector('#folderList .fren')) return;
    var c = counts(), h = '', i = 0;
    function row(id, name, ic, count, o) {
      o = o || {};
      return '<div class="frow' + (NA.S.folder === id ? ' sel' : '') + (clickedF === id ? ' clk' : '') + '" role="button" tabindex="0"' + (o.menu ? ' draggable="true"' : '') + ' data-f="' + id + '" style="--i:' + (i++) + ';--d:' + (o.d || 0) + ';padding-left:' + (10 + (o.d || 0) * 18) + 'px">' +
        fic(id, ic) + '<span class="nm">' + esc(name) + '</span>' +
        (o.tw ? '<span class="tw' + (o.open ? ' open' : '') + '" data-tw="' + id + '">' + NA.icon('chev') + '</span>' : '<span class="ct">' + (count || 0) + '</span>') +
        (o.menu ? '<button type="button" class="fm" data-fm="' + id + '" aria-label="Folder options">' + NA.icon('more') + '</button>' : '') + '</div>';
    }
    h += row('all', 'All Notes', 'all', c.all);
    folderTree().forEach(function (t) {
      var kids = folders.some(function (f) { return f.parent === t.f.id; });
      h += row(t.f.id, t.f.name, 'folder', c[t.f.id], { d: t.d, menu: true, tw: kids, open: t.f.open !== false });
    });
    h += '<div class="fsep"></div>' + row('trash', 'Recently Deleted', 'trash', c.trash);
    var el = $('#folderList'), key = h.replace(/<span class="ct">\d+<\/span>/g, '<span class="ct"></span>');
    if (!animate && h === lastFH && el.firstChild) return;
    if (el.firstChild && key === lastFK) { /* only counts changed: update them in place */
      var cts = el.querySelectorAll('.ct'), nv = h.match(/<span class="ct">(\d+)<\/span>/g) || [];
      for (var k = 0; k < cts.length && k < nv.length; k++) { var t = nv[k].replace(/\D/g, ''); if (cts[k].textContent !== t) cts[k].textContent = t; }
      lastFH = h; return;
    }
    lastFH = h; lastFK = key; el.classList.toggle('na', !animate); el.innerHTML = h;
  }
  function setFolder(id, keepView) {
    leave(); NA.S.folder = id; NA.saveSettings(); query = ''; $('#q').value = '';
    animate = true; renderFolders(); renderList(true);
    var vis = visible(); if (!NA.mobile()) { if (vis.length) select(vis[0].id); else select(null); } else if (!keepView) go('list');
  }
  function folderName(id) { if (id === 'all') return 'All Notes'; if (id === 'trash') return 'Recently Deleted'; var f = fById(id); return f ? f.name : 'Notes'; }
  function newFolder(parent) {
    ask({ title: parent ? 'New Subfolder' : 'New Folder', input: true, placeholder: 'Name', ok: 'Create' }, function (name) {
      var f = { id: NA.uid('f'), name: name, parent: parent || null }; folders.push(f);
      if (parent) { var p = fById(parent); if (p) p.open = true; }
      saveFolders(); animate = false; renderFolders(); setFolder(f.id, true); if (NA.mobile()) go('list');
    });
  }
  function folderMenu(id, anchor) {
    var f = fById(id); if (!f) return;
    openMenu(anchor, listMenu([
      { label: 'Rename', icon: 'edit', fn: function () { ask({ title: 'Rename Folder', input: true, value: f.name, ok: 'Save' }, function (v) { f.name = v; saveFolders(); animate = false; renderFolders(); renderList(false); }); } },
      { label: 'Icon & Color', icon: 'star', fn: function () { setTimeout(function () { var a = document.querySelector('.fic[data-ic="' + id + '"]'); if (a) iconPicker(a.dataset.ic, a); }, 30); } },
      { label: 'New Subfolder', icon: 'plus', fn: function () { newFolder(id); } },
      { sep: 1 },
      { label: 'Delete Folder', icon: 'trash', danger: true, fn: function () {
        var ids = descendants(id), n = notes.filter(function (x) { return !x.del && ids.indexOf(x.folder) >= 0; }).length;
        ask({ title: 'Delete "' + f.name + '"?', msg: n ? n + (n > 1 ? ' notes move' : ' note moves') + ' to Recently Deleted.' : 'This folder is empty.', ok: 'Delete', danger: true }, function () {
          leave(); notes.forEach(function (x) { if (ids.indexOf(x.folder) >= 0 && !x.del) { x.del = Date.now(); save(x); } });
          folders = folders.filter(function (x) { return ids.indexOf(x.id) < 0; }); if (!folders.length) folders.push({ id: 'f-notes', name: 'Notes', parent: null });
          saveFolders(); if (ids.indexOf(NA.S.folder) >= 0) NA.S.folder = 'all'; animate = false; setFolder(NA.S.folder, true);
        });
      } }
    ]));
  }
  function moveFolder(id, to) {
    var f = fById(id); if (!f || (f.parent || null) === (to || null)) return;
    f.parent = to || null; if (to) { var p = fById(to); if (p) p.open = true; }
    saveFolders(); animate = false; renderFolders(); NA.toast(to ? 'Moved into ' + fById(to).name : 'Moved to top level');
  }
  function moveFolderMenu(id, anchor) {
    var f = fById(id); if (!f) return; var bad = descendants(id);
    var items = [{ head: 'Move to' }, { label: 'Top level', icon: 'all', chk: !f.parent, fn: function () { moveFolder(id, null); } }];
    folderTree().forEach(function (t) { if (bad.indexOf(t.f.id) >= 0) return; items.push({ label: t.f.name, icon: 'folder', indent: t.d, chk: f.parent === t.f.id, fn: function () { moveFolder(id, t.f.id); } }); });
    openMenu(anchor, listMenu(items));
  }
  (function () { /* swipe a folder row left for Move and options */
    var box = $('#folderList'), W = 108, s = null, open = null;
    function close(r) { r = r || open; if (!r) return; r.classList.remove('swo', 'swg'); r.style.removeProperty('--sx'); if (open === r) open = null; }
    function actions(r) {
      var a = r.querySelector('.swa'); if (a) return a;
      a = document.createElement('div'); a.className = 'swa';
      a.innerHTML = '<button type="button" class="swb mv" data-fsw="move" aria-label="Move">' + NA.icon('folder') + '</button><button type="button" class="swb dl" data-fsw="more" aria-label="Options">' + NA.icon('more') + '</button>';
      r.appendChild(a); return a;
    }
    box.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1 || e.target.closest('.swa')) { s = null; return; }
      var r = e.target.closest('.frow[draggable]'); if (open && open !== r) close();
      if (!r) { s = null; return; }
      var t = e.touches[0]; s = { r: r, x: t.clientX, y: t.clientY, base: r.classList.contains('swo') ? -W : 0, lock: '', pos: 0 };
    }, { passive: true });
    box.addEventListener('touchmove', function (e) {
      if (!s) return; var t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
      if (!s.lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        s.lock = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
        if (s.lock === 'h') { actions(s.r); s.r.classList.add('swg'); }
      }
      if (s.lock !== 'h') return;
      e.preventDefault(); s.pos = Math.max(-W - 30, Math.min(0, s.base + dx)); s.r.style.setProperty('--sx', s.pos + 'px');
    }, { passive: false });
    function end() {
      if (!s) return; var c = s; s = null; if (c.lock !== 'h') return;
      c.r.classList.remove('swg'); c.r.style.removeProperty('--sx'); c.r.__sw = Date.now();
      if (c.pos < -W / 2) { c.r.classList.add('swo'); open = c.r; } else close(c.r);
    }
    box.addEventListener('touchend', end); box.addEventListener('touchcancel', end);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('.swb');
      if (b) {
        e.stopImmediatePropagation(); e.preventDefault();
        var r = b.closest('.frow'), id = r.dataset.f;
        if (b.dataset.fsw === 'move') moveFolderMenu(id, b); else folderMenu(id, b);
        setTimeout(function () { close(r); }, 300); return;
      }
      var row = e.target.closest('.frow');
      if (row && row.__sw && Date.now() - row.__sw < 400) { e.stopImmediatePropagation(); return; }
      if (open) { e.stopImmediatePropagation(); close(); }
    }, true);
  })();
  function defaultFolder() { if (NA.S.folder !== 'all' && NA.S.folder !== 'trash' && fById(NA.S.folder)) return NA.S.folder; return null; }

  /* ---------- list ---------- */
  function visible() {
    var f = NA.S.folder, q = query.trim().toLowerCase(), out = notes.filter(function (n) {
      if (q) { return !n.del && (n.text || '').indexOf(q) >= 0; }
      if (f === 'trash') return !!n.del;
      if (n.del) return false;
      return f === 'all' || inFolder(n.folder, f);
    });
    var key = NA.S.sort;
    out.sort(function (a, b) {
      if (key === 'title') return (a.title || '~').localeCompare(b.title || '~');
      return (b[key === 'created' ? 'created' : 'updated'] || 0) - (a[key === 'created' ? 'created' : 'updated'] || 0);
    });
    return out;
  }
  function rowHtml(n, i, showFolder) {
    var f = fById(n.folder), sel = cur && cur.id === n.id;
    return '<div class="row' + (sel ? ' sel' : '') + '" role="listitem" draggable="true" tabindex="0" data-id="' + n.id + '" data-att="' + esc(n.atts && n.atts[0] || '') + '" style="--i:' + Math.min(i, 14) + '">' +
      '<div class="tx"><div class="tt">' + (n.pinned ? '<span class="pinb" aria-label="Pinned"><svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(40 12 12)"><path d="M8 2.5h8l-.9 7 3.4 3.5v1.8H5.5V13l3.4-3.5z" fill="currentColor"/><path d="M12 15v7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/></g></svg></span>' : '') + '<span>' + esc(n.title || 'New Note') + '</span></div>' +
      (NA.S.listView === 'gallery'
        ? '<div class="sb"><b>' + esc(shortDate(NA.S.sort === 'created' ? n.created : n.updated)) + '</b></div><div class="pv">' + esc(lines(n.html).slice(1).join('  ').slice(0, 420) || (n.atts && n.atts.length ? 'Attachment' : 'No additional text')) + '</div>'
        : '<div class="sb"><b>' + esc(shortDate(NA.S.sort === 'created' ? n.created : n.updated)) + '</b>' + esc(n.snip || (n.atts && n.atts.length ? 'Attachment' : 'No additional text')) + '</div>') +
      (showFolder && f ? '<div class="fl">' + NA.icon('folder') + '<span>' + esc(f.name) + '</span></div>' : '') + '</div></div>';
  }
  function renderList(anim) {
    var list = visible(), h = '', i = 0, showF = NA.S.folder === 'all' || hasKids(NA.S.folder) || !!query.trim(), box = $('#notes'), sc = box.scrollTop;
    box.classList.toggle('na', anim === false); box.classList.toggle('gal', NA.S.listView === 'gallery');
    $('#listTitle').textContent = query.trim() ? 'Search' : folderName(NA.S.folder);
    $('#listCount').textContent = list.length ? list.length + (list.length > 1 ? ' notes' : ' note') : '';
    if (!list.length) {
      h = '<div class="empty">' + (query.trim() ? 'No results' : (NA.S.folder === 'trash' ? 'Nothing deleted' : 'No notes yet')) + '</div>';
    } else {
      var pinned = NA.S.folder === 'trash' || query.trim() ? [] : list.filter(function (n) { return n.pinned; }), rest = list.filter(function (n) { return pinned.indexOf(n) < 0; });
      if (pinned.length) { h += '<div class="grp">Pinned</div>'; pinned.forEach(function (n) { h += rowHtml(n, i++, showF); }); }
      if (NA.S.group && NA.S.sort !== 'title') {
        var cur0 = null;
        rest.forEach(function (n) {
          var b = bucket(NA.S.sort === 'created' ? n.created : n.updated);
          if (!cur0 || cur0 !== b.l) { cur0 = b.l; h += '<div class="grp">' + esc(b.l) + '</div>'; }
          h += rowHtml(n, i++, showF);
        });
      } else {
        if (pinned.length && rest.length) h += '<div class="grp">Notes</div>';
        rest.forEach(function (n) { h += rowHtml(n, i++, showF); });
      }
    }
    if (anim === false && h === lastLH && box.firstChild) return; lastLH = h;
    box.innerHTML = h; box.scrollTop = sc;
    var g0 = box.firstElementChild; $('#listCount').textContent = g0 && g0.classList.contains('grp') ? g0.textContent : '';
    $('#listCount').textContent = list.length ? list.length + (list.length > 1 ? ' notes' : ' note') : '';
    $$('.row', box).forEach(function (r) {
      var aid = r.getAttribute('data-att'); if (!aid || !NA.att) return;
      NA.att.thumb(aid).then(function (u) { if (!u || !r.isConnected) return; var im = new Image(); im.className = 'th'; im.alt = ''; im.src = u; if (NA.S.listView === 'gallery') r.insertBefore(im, r.firstChild); else r.appendChild(im); });
    });
  }
  function refreshAll() { animate = false; renderFolders(); renderList(false); }
  var refreshSoon = NA.debounce(refreshAll, 200);

  /* ---------- navigation ---------- */
  var listDirty = false;
  function go(v) { app.dataset.view = v; if (v !== 'note' && listDirty) { listDirty = false; refreshSoon(); } }
  function setSide(open) {
    if (innerWidth > 1000) { NA.S.sideOpen = open; NA.saveSettings(); }
    if (innerWidth > 600) app.classList.toggle('noside', !open);
  }
  $('#btnSide').addEventListener('click', function () {
    setSide(app.classList.contains('noside'));
  });
  function syncSide() { var o = !app.classList.contains('noside'), b = $('#btnSide'); b.setAttribute('aria-label', o ? 'Hide sidebar' : 'Show sidebar'); b.title = o ? 'Hide sidebar' : 'Show sidebar'; }
  new MutationObserver(syncSide).observe(app, { attributes: true, attributeFilter: ['class'] }); syncSide();
  $('#btnBackFolders').addEventListener('click', function () { leave(); go('folders'); });
  /* computer: full view of one note. Double-click a note, or drag the notes list narrow until it is gone; the back button returns */
  function fullView(on) { if (on && NA.mobile()) return; app.classList.toggle('full', !!on); if (NA.refreshGrips) setTimeout(NA.refreshGrips, 400); }
  $('#btnBackList').addEventListener('click', function () { if (app.classList.contains('full')) { fullView(false); return; } leave(); go('list'); select(null, true); });
  $('#notes').addEventListener('dblclick', function (e) { var r = e.target.closest('.row'); if (r && !NA.mobile()) { select(r.dataset.id); getSelection().removeAllRanges(); fullView(true); } });
  window.addEventListener('resize', function () { if (NA.mobile() && app.classList.contains('full')) app.classList.remove('full'); });
  scrim.addEventListener('click', function () {
    if ($('#settings').classList.contains('on')) closeSettings();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (!dlg.hidden) endAsk(false); else if (menuOn) closeMenu(); else if ($('#settings').classList.contains('on')) closeSettings(); }
    var mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'n' && !e.shiftKey) { e.preventDefault(); newNote(); }
    if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#q').focus(); }
  });

  /* ---------- selecting and leaving a note ---------- */
  function leave() {
    Ed.flush();
    if (cur && !cur.del && isEmptyNote(cur)) { var n = cur; cur = null; notes = notes.filter(function (x) { return x !== n; }); NA.del('notes', n.id); refreshSoon(); }
  }
  function setDocDate(n) { if (!n) return; var c = NA.S.docDate === 'created'; $('#docDate').textContent = (c ? 'Created ' : 'Edited ') + longDate(c ? (n.created || n.updated) : (n.updated || n.created)); }
  function showEditor(on) { $('#histBar').hidden = !on; $('#docDate').hidden = !on; doc.hidden = !on; ed.hidden = !on; ed.dataset.open = on ? '1' : '0'; noEdit.hidden = on; }
  function select(id, quiet) {
    if (cur && (!id || cur.id !== id)) leave();
    var n = id ? byId(id) : null; cur = n;
    $$('.row').forEach(function (r) { r.classList.toggle('sel', !!n && r.dataset.id === n.id); });
    if (!n) { showEditor(false); Ed.load('', null); setBtns(); return; }
    showEditor(true);
    ed.setAttribute('contenteditable', n.del ? 'false' : 'true');
    Ed.load(n.html, n.id);
    setDocDate(n);
    doc.style.animation = 'none'; void doc.offsetWidth; doc.style.animation = '';
    $('#edScroll').scrollTop = 0; setBtns();
    NA.S.note = n.id; NA.saveSettings();
    if (!quiet && NA.mobile()) go('note');
  }
  function setBtns() { var dis = !cur || !!cur.del; $$('#tb [data-c], #btnFmt, #btnAttach, #btnDraw, #btnFind').forEach(function (b) { if (b.dataset.c === 'undo' || b.dataset.c === 'redo') return; b.disabled = dis; }); if (dis) { $('#btnUndo').disabled = true; $('#btnRedo').disabled = true; } else NA.onHistory(Ed.canUndo(), Ed.canRedo()); }
  function newNote() {
    leave();
    if (NA.S.folder === 'trash') NA.S.folder = 'all';
    var n = { id: NA.uid('n'), folder: defaultFolder(), html: '<div><br></div>', title: '', snip: '', text: '', atts: [], created: Date.now(), updated: Date.now(), pinned: false, del: null };
    notes.unshift(n); save(n); query = ''; $('#q').value = '';
    animate = false; renderFolders(); if (NA.mobile()) listDirty = true; else renderList(false); select(n.id);
    Ed.focusTitle(); /* straight away, inside the tap, so iOS shows the keyboard */
    setTimeout(function () { if (document.activeElement !== ed) Ed.focusTitle(); }, 60);
    return n;
  }
  NA.ui = { newNote: newNote };
  $('#btnCompose').addEventListener('click', newNote);

  /* ---------- version history: kept on this device, survives reloads ---------- */
  function plainLen(h) { return (h || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length; }
  var snapAt = {};
  function snapVersion(id, prev, next) {
    if (!prev || plainLen(prev) < 5) return;
    var now = Date.now(), shrink = plainLen(prev) > 60 && plainLen(next) < plainLen(prev) * 0.8;
    if (!shrink && now - (snapAt[id] || 0) < 5 * 60 * 1000) return;
    snapAt[id] = now;
    NA.get('kv', 'hist:' + id).then(function (a) {
      a = a || [];
      if (a.length && a[a.length - 1].h === prev) return;
      a.push({ t: now, h: prev });
      while (a.length > 40) a.splice(1, 1);
      return NA.set('kv', 'hist:' + id, a);
    });
  }
  function versionMenu(n, anchor) {
    NA.get('kv', 'hist:' + n.id).then(function (a) {
      a = (a || []).slice().reverse();
      if (!a.length) { NA.toast('No earlier versions yet'); return; }
      var items = [{ head: 'Earlier versions' }];
      a.slice(0, 20).forEach(function (v) {
        var l = lines(v.h), t = (l[0] || 'Untitled').slice(0, 22);
        items.push({ label: longDate(v.t) + ' \u00b7 ' + plainLen(v.h) + ' chars \u00b7 ' + t, icon: 'restore', fn: function () {
          Ed.flush(); var now = n.html; snapVersion(n.id, now, ''); snapAt[n.id] = 0;
          n.html = v.h; n.updated = Date.now(); refresh(n); save(n); if (cur === n) select(n.id, true); refreshAll(); NA.toast('Restored');
        } });
      });
      openMenu(anchor, listMenu(items));
    });
  }
  /* ---------- editor events ---------- */
  NA.onEdit = function () {
    if (!cur || cur.del) return;
    var h = Ed.html(); if (h === cur.html) return;
    snapVersion(cur.id, cur.html, h);
    cur.html = h; cur.updated = Date.now(); refresh(cur); save(cur);
    setDocDate(cur);
    /* on a phone the list is not on screen while a note is open: redo it when going back instead of after every save */
    if (innerWidth <= 600 && app.dataset.view === 'note') listDirty = true; else refreshSoon();
  };
  /* phone: undo sits in the top row, left of the search button; redo slides out beside it for a few seconds after an undo or redo */
  var hbEl = $('#histBar'), hbMq = window.matchMedia('(max-width:600px)'), hrT = 0;
  function placeHist() {
    var tbEl = $('#tb'), fn = $('#fnd');
    if (hbMq.matches) { if (hbEl.parentNode !== tbEl) tbEl.insertBefore(hbEl, fn); }
    else if (hbEl.parentNode === tbEl) { document.body.insertBefore(hbEl, $('#menu')); hbEl.classList.remove('hr'); }
  }
  if (hbMq.addEventListener) hbMq.addEventListener('change', placeHist); placeHist();
  function revealRedo() { if (!hbMq.matches) return; hbEl.classList.add('hr'); clearTimeout(hrT); hrT = setTimeout(function () { hbEl.classList.remove('hr'); }, 3500); }
  NA.onHistory = function (u, r) { var dis = !cur || !!cur.del; $('#btnUndo').disabled = dis || !u; $('#btnRedo').disabled = dis || !r; hbEl.classList.toggle('has', !dis && !!(u || r)); if (!r || dis) { hbEl.classList.remove('hr'); clearTimeout(hrT); } };
  NA.onReorder = function (on) { $('#btnReorder').setAttribute('aria-pressed', on ? 'true' : 'false'); $('#btnReorder').classList.toggle('on', on); };
  $('#tb').addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
  /* long-press (or right-click) the undo button: list of earlier versions of this note */
  (function () {
    var ub = $('#btnUndo'), t = 0, fired = 0;
    function open() { if (!cur || cur.del) return; fired = Date.now(); Ed.flush(); versionMenu(cur, ub); }
    ub.addEventListener('pointerdown', function (e) { if (e.button) return; clearTimeout(t); t = setTimeout(open, 450); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { ub.addEventListener(n, function () { clearTimeout(t); }); });
    ub.addEventListener('contextmenu', function (e) { e.preventDefault(); clearTimeout(t); if (Date.now() - fired > 700) open(); });
    ub.addEventListener('click', function (e) { if (Date.now() - fired < 700) { e.preventDefault(); e.stopPropagation(); } }, true);
    ub.style.webkitTouchCallout = 'none'; ub.style.webkitUserSelect = 'none'; ub.style.userSelect = 'none';
  })();
  $('#histBar').addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('#tb [data-c], #histBar [data-c]'); if (!b || b.disabled) return; Ed.cmd(b.dataset.c);
    if (b.dataset.c === 'undo' || b.dataset.c === 'redo') revealRedo();
  });
  $('#notes').addEventListener('click', function (e) { var r = e.target.closest('.row'); if (r) { if (!NA.mobile() && document.activeElement === ed) ed.blur(); select(r.dataset.id); } });
  /* Esc in the note on a computer: leave the note so Up and Down move through the list again */
  ed.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || e.defaultPrevented || NA.mobile()) return;
    var f = $('#fnd'); if (f && f.classList.contains('open')) return;
    ed.blur(); var sl = window.getSelection(); if (sl.rangeCount && ed.contains(sl.anchorNode)) sl.removeAllRanges();
  });
  /* Up and Down in the list: move to the previous or next note and show it, like Apple Notes */
  document.addEventListener('keydown', function (e) {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || NA.mobile()) return;
    var t = document.activeElement, tn = t && t.tagName;
    if (t && (t.isContentEditable || tn === 'INPUT' || tn === 'TEXTAREA' || tn === 'SELECT')) return;
    var m = $('#menu'), open = false; try { open = m.matches(':popover-open'); } catch (x) { open = m.classList.contains('on'); }
    if (open || !$('#dlg').hidden || !$('#preview').hidden || $('#settings').classList.contains('on') || !$('#settings').hidden) return;
    var rows = $$('#notes .row').filter(function (r) { return r.offsetParent !== null; }); if (!rows.length) return;
    var i = -1; rows.forEach(function (r, k) { if (r.classList.contains('sel')) i = k; });
    var j = e.key === 'ArrowDown' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
    e.preventDefault(); if (j === i) return;
    if (document.activeElement === ed) ed.blur();
    select(rows[j].dataset.id, true); rows[j].scrollIntoView({ block: 'nearest' });
  });
  $('#notes').addEventListener('keydown', function (e) { var r = e.target.closest('.row'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(r.dataset.id); } });
  $('#notes').addEventListener('contextmenu', function (e) { var r = e.target.closest('.row'); if (!r) return; e.preventDefault(); noteMenu(byId(r.dataset.id), { x: e.clientX, y: e.clientY }); });
  (function () { /* a drag or a scroll is never a tap: swallow the click that can follow it (also when a touch only stops a coasting scroll) */
    var lastScroll = 0, g = null, endAt = 0;
    document.addEventListener('scroll', function () { lastScroll = Date.now(); }, true);
    function guard(box) {
      box.addEventListener('touchstart', function (e) {
        var t = e.touches[0]; g = { x: t.clientX, y: t.clientY, moved: e.touches.length !== 1, coast: Date.now() - lastScroll < 140, s0: lastScroll };
      }, { passive: true, capture: true });
      box.addEventListener('touchmove', function (e) {
        if (!g) return; var t = e.touches[0]; if (Math.abs(t.clientX - g.x) > 8 || Math.abs(t.clientY - g.y) > 8) g.moved = true;
      }, { passive: true, capture: true });
      box.addEventListener('touchend', function () { endAt = Date.now(); if (g && lastScroll !== g.s0) g.moved = true; }, { passive: true, capture: true });
      box.addEventListener('touchcancel', function () { g = null; }, { passive: true, capture: true });
      box.addEventListener('click', function (e) {
        if (g && Date.now() - endAt < 700 && (g.moved || g.coast)) { e.stopImmediatePropagation(); e.preventDefault(); g = null; }
      }, true);
    }
    guard($('#notes')); guard($('#folderList'));
  })();
  (function () { /* long press on touch opens the same menu */
    var t = 0, sx = 0, sy = 0, box = $('#notes');
    box.addEventListener('touchstart', function (e) { var r = e.target.closest('.row'); if (!r || e.touches.length !== 1) return; sx = e.touches[0].clientX; sy = e.touches[0].clientY; var id = r.dataset.id; t = setTimeout(function () { t = 0; noteMenu(byId(id), { x: sx, y: sy }); }, 520); }, { passive: true });
    box.addEventListener('touchmove', function (e) { if (t && (Math.abs(e.touches[0].clientX - sx) > 8 || Math.abs(e.touches[0].clientY - sy) > 8)) { clearTimeout(t); t = 0; } }, { passive: true });
    box.addEventListener('touchend', function () { clearTimeout(t); t = 0; });
  })();
  (function () { /* swipe a row left to show Move and Delete */
    var box = $('#notes'), W = 128, s = null, open = null;
    function close(r) { r = r || open; if (!r) return; r.classList.remove('swo', 'swg'); r.style.removeProperty('--sx'); r.style.removeProperty('--sp'); if (open === r) open = null; }
    function actions(r) {
      var a = r.querySelector('.swa'); if (a) return a;
      var n = byId(r.dataset.id); a = document.createElement('div'); a.className = 'swa';
      a.innerHTML = n && n.del
        ? '<button type="button" class="swb mv" data-sw="rec">' + NA.icon('restore') + '<span>Recover</span></button><button type="button" class="swb dl" data-sw="del">' + NA.icon('trash') + '<span>Delete</span></button>'
        : '<button type="button" class="swb mv" data-sw="move">' + NA.icon('folder') + '<span>Move</span></button><button type="button" class="swb dl" data-sw="del">' + NA.icon('trash') + '<span>Delete</span></button>';
      r.appendChild(a); return a;
    }
    box.addEventListener('touchstart', function (e) {
      if (NA.S.listView === 'gallery' || e.touches.length !== 1) { s = null; return; }
      var r = e.target.closest('.row'); if (e.target.closest('.swa')) { s = null; return; }
      if (open && open !== r) close();
      if (!r) { s = null; return; }
      var t = e.touches[0]; s = { r: r, x: t.clientX, y: t.clientY, base: r.classList.contains('swo') ? -W : 0, lock: '', pos: 0 };
    }, { passive: true });
    box.addEventListener('touchmove', function (e) {
      if (!s) return; var t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
      if (!s.lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        s.lock = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
        if (s.lock === 'h') { actions(s.r); s.r.classList.add('swg'); }
      }
      if (s.lock !== 'h') return;
      e.preventDefault();
      var raw = -(s.base + dx); s.pos = raw <= 0 ? 0 : -(raw <= W ? raw : W + Math.min(70, (raw - W) * 0.45)); s.r.style.setProperty('--sx', s.pos + 'px'); s.r.style.setProperty('--sp', (-s.pos / W).toFixed(3));
    }, { passive: false });
    function end() {
      if (!s) return; var c = s; s = null; if (c.lock !== 'h') return;
      c.r.classList.remove('swg'); c.r.style.removeProperty('--sx'); c.r.style.removeProperty('--sp'); c.r.__sw = Date.now();
      if (c.pos < -W * 0.4) { c.r.classList.add('swo'); open = c.r; } else close(c.r);
    }
    box.addEventListener('touchend', end); box.addEventListener('touchcancel', end);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('.swb');
      if (b) {
        e.stopImmediatePropagation(); e.preventDefault();
        var r = b.closest('.row'), n = byId(r.dataset.id), k = b.dataset.sw; if (!n) return;
        if (k === 'move') { moveMenu(n, b); setTimeout(function () { close(r); }, 300); }
        else if (k === 'rec') { close(r); n.del = null; save(n); if (cur === n) select(null, true); refreshAll(); NA.toast('Recovered'); }
        else { close(r); if (n.del) delForever(n); else trashNote(n); }
        return;
      }
      var row = e.target.closest('.row');
      if (row && row.__sw && Date.now() - row.__sw < 400) { e.stopImmediatePropagation(); return; }
      if (open) { e.stopImmediatePropagation(); close(); }
    }, true);
    box.addEventListener('scroll', function () { if (open && !s) close(); }, { passive: true });
  })();
  $('#folderList').addEventListener('click', function (e) {
    var fm = e.target.closest('[data-fm]'); if (fm) { e.stopPropagation(); folderMenu(fm.dataset.fm, fm); return; }
    var tw = e.target.closest('[data-tw]'); if (tw) { e.stopPropagation(); var f = fById(tw.dataset.tw); if (f) { f.open = f.open === false; saveFolders(); animate = false; renderFolders(); } return; }
    var ic = e.target.closest('.fic'); if (ic) { e.stopPropagation(); iconPicker(ic.dataset.ic, ic); return; }
    var r = e.target.closest('.frow'); if (r) { if (sheet.classList.contains('on')) closeSettings(); setFolder(r.dataset.f); if (innerWidth <= 1000 && innerWidth > 600) setSide(false); }
  });
  $('#folderList').addEventListener('keydown', function (e) { var r = e.target.closest('.frow'); if (r && (e.key === 'Enter' || e.key === ' ') && e.target === r) { e.preventDefault(); setFolder(r.dataset.f); } });
  $('#folderList').addEventListener('contextmenu', function (e) { var r = e.target.closest('.frow'); if (!r || r.dataset.f === 'all' || r.dataset.f === 'trash') return; e.preventDefault(); folderMenu(r.dataset.f, { x: e.clientX, y: e.clientY }); });
  /* double-click a folder name to rename it in place (the first click re-renders, so detect the pair ourselves) */
  var lastFc = { id: '', t: 0 };
  function startRename(id) {
    var r = document.querySelector('.frow[data-f="' + id + '"]'), f = fById(id), nm = r && r.querySelector('.nm'); if (!f || !nm) return;
    closeMenu();
    var inp = document.createElement('input'); inp.type = 'text'; inp.className = 'fren'; inp.value = f.name; inp.maxLength = 60; inp.setAttribute('aria-label', 'Folder name');
    nm.textContent = ''; nm.appendChild(inp); var done = false;
    function fin(ok) {
      if (done) return; done = true; var v = inp.value.trim(); inp.remove();
      if (ok && v && v !== f.name) { f.name = v; saveFolders(); animate = false; renderFolders(); renderList(false); } else { animate = false; renderFolders(); }
    }
    inp.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); fin(true); } else if (ev.key === 'Escape') { ev.preventDefault(); fin(false); } });
    inp.addEventListener('blur', function () { fin(true); });
    inp.addEventListener('click', function (ev) { ev.stopPropagation(); });
    inp.focus(); inp.select();
  }
  $('#folderList').addEventListener('click', function (e) {
    var r = e.target.closest('.frow'); if (!r || e.target.closest('.fic,.tw,.fm,.fren')) return; clickedF = r.dataset.f;
    var id = r.dataset.f, now = Date.now();
    if (lastFc.id === id && now - lastFc.t < 450 && fById(id)) { lastFc.t = 0; setTimeout(function () { startRename(id); }, 60); return; }
    lastFc = { id: id, t: now };
  });
  /* drag a note onto a folder to file it there */
  (function () {
    var dragId = null, fl = $('#folderList');
    function target(e) { var r = e.target.closest && e.target.closest('.frow'); return r && r.dataset.f !== 'all' && r.dataset.f !== 'trash' && fById(r.dataset.f) ? r : null; }
    function clear() { $$('.frow.dropt', fl).forEach(function (x) { x.classList.remove('dropt'); }); }
    $('#notes').addEventListener('dragstart', function (e) { var r = e.target.closest && e.target.closest('.row'); if (!r) return; dragId = r.dataset.id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/x-note', dragId); } catch (er) { } r.classList.add('dragging');
      try {
        var cs = getComputedStyle(r), g = r.cloneNode(true), rad = parseFloat(cs.borderTopLeftRadius) > 0 ? cs.borderTopLeftRadius : '14px', bg = cs.backgroundColor;
        if (!bg || /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) bg = getComputedStyle(document.documentElement).getPropertyValue('--bg2') || '#fff';
        g.classList.remove('dragging', 'sel'); g.removeAttribute('data-id'); g.style.cssText = 'position:fixed;top:-1000px;left:-1000px;width:' + r.offsetWidth + 'px;box-sizing:border-box;border-radius:' + rad + ';background:' + bg + ';overflow:hidden;opacity:1;animation:none;box-shadow:0 6px 20px rgba(0,0,0,.18)';
        document.body.appendChild(g); e.dataTransfer.setDragImage(g, 24, 20); setTimeout(function () { g.remove(); }, 0);
      } catch (er) { }
    });
    $('#notes').addEventListener('dragend', function () { dragId = null; clear(); $$('.row.dragging').forEach(function (x) { x.classList.remove('dragging'); }); });
    fl.addEventListener('dragover', function (e) { if (!dragId) return; var r = target(e); clear(); if (!r) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; r.classList.add('dropt'); });
    fl.addEventListener('dragleave', function (e) { if (!fl.contains(e.relatedTarget)) clear(); });
    fl.addEventListener('drop', function (e) {
      if (!dragId) return; var r = target(e); clear(); if (!r) return; e.preventDefault();
      var n = byId(dragId), f = fById(r.dataset.f); dragId = null; if (!n || !f) return;
      if (n.folder === f.id) { NA.toast('Already in ' + f.name); return; }
      n.folder = f.id; n.updated = Date.now(); save(n); refreshAll(); NA.toast('Moved to ' + f.name);
      if (NA.S.folder !== 'all' && NA.S.folder !== n.folder) { if (cur === n) select(null, true); if (NA.mobile()) go('list'); }
    });
  })();
  /* drag a folder onto another folder to nest it (drop on All Notes to move it back to the top level) */
  (function () {
    var fl = $('#folderList'), dragF = null;
    function tgt(e) {
      var r = e.target.closest && e.target.closest('.frow'); if (!r || !dragF || r.dataset.f === 'trash' || r.dataset.f === dragF) return null;
      if (r.dataset.f === 'all') return r;
      return fById(r.dataset.f) && descendants(dragF).indexOf(r.dataset.f) < 0 ? r : null;
    }
    function clr() { $$('.frow.dropt,.frow.dropb,.frow.dropa', fl).forEach(function (x) { x.classList.remove('dropt', 'dropb', 'dropa'); }); }
    /* top / bottom quarter of a folder row = place before / after it; the middle = nest inside it */
    function zoneOf(e, r) { if (r.dataset.f === 'all') return 'in'; var b = r.getBoundingClientRect(), y = (e.clientY - b.top) / b.height; return y < .27 ? 'before' : y > .73 ? 'after' : 'in'; }
    fl.addEventListener('dragstart', function (e) {
      var r = e.target.closest && e.target.closest('.frow[draggable]'); if (!r) return; dragF = r.dataset.f; e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/x-folder', dragF); } catch (er) { } r.classList.add('dragging');
    });
    fl.addEventListener('dragend', function () { dragF = null; clr(); $$('.frow.dragging', fl).forEach(function (x) { x.classList.remove('dragging'); }); });
    fl.addEventListener('dragover', function (e) {
      if (!dragF) return; var r = tgt(e); clr(); if (!r) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      var z = zoneOf(e, r); r.classList.add(z === 'before' ? 'dropb' : z === 'after' ? 'dropa' : 'dropt');
    });
    fl.addEventListener('drop', function (e) {
      if (!dragF) return; var r = tgt(e); if (!r) { clr(); return; } var z = zoneOf(e, r); clr(); e.preventDefault();
      var f = fById(dragF); dragF = null; if (!f) return;
      if (z === 'in') {
        var to = r.dataset.f === 'all' ? null : r.dataset.f;
        if ((f.parent || null) === to) return;
        f.parent = to; if (to) { var p = fById(to); if (p) p.open = true; }
        saveFolders(); animate = false; renderFolders(); NA.toast(to ? 'Moved into ' + fById(to).name : 'Moved to top level'); return;
      }
      var t = fById(r.dataset.f); if (!t) return;
      folders.splice(folders.indexOf(f), 1);
      var i = folders.indexOf(t) + (z === 'after' ? 1 : 0);
      f.parent = t.parent || null; if (!f.parent) delete f.parent;
      folders.splice(i, 0, f);
      saveFolders(); animate = false; renderFolders();
    });
  })();
  $('#btnNewFolder').addEventListener('click', function () { newFolder(null); });
  $('#q').addEventListener('input', function (e) { query = e.target.value; renderList(false); });

  /* ---------- note actions ---------- */
  function moveMenu(n, anchor) {
    var items = [{ head: 'Move to' }];
    folderTree().forEach(function (t) { items.push({ label: t.f.name, icon: 'folder', indent: t.d, chk: n.folder === t.f.id, fn: function () { n.folder = t.f.id; n.updated = Date.now(); save(n); refreshAll(); NA.toast('Moved to ' + t.f.name); if (NA.S.folder !== 'all' && NA.S.folder !== n.folder) { if (cur === n) select(null, true); if (NA.mobile()) go('list'); } } }); });
    openMenu(anchor, listMenu(items));
  }
  function trashNote(n) {
    var was = cur === n; Ed.flush(); n.del = Date.now(); save(n);
    if (was) { var vis = visible(); if (NA.mobile()) { cur = null; go('list'); showEditor(false); } else select(vis[0] ? vis[0].id : null); }
    refreshAll();
    NA.toast('Moved to Recently Deleted', { label: 'Undo', fn: function () { n.del = null; save(n); refreshAll(); } });
  }
  function purge(ns) {
    var gone = {}; ns.forEach(function (n) { attIds(n.html).forEach(function (a) { gone[a] = 1; }); });
    notes = notes.filter(function (n) { return ns.indexOf(n) < 0; });
    notes.forEach(function (n) { attIds(n.html).forEach(function (a) { delete gone[a]; }); });
    ns.forEach(function (n) { NA.del('notes', n.id); });
    Object.keys(gone).forEach(function (a) { NA.att.remove(a); });
  }
  function delForever(n) {
    ask({ title: 'Delete permanently?', msg: 'This note and its attachments will be removed. This cannot be undone.', ok: 'Delete', danger: true }, function () {
      var was = cur === n; if (was) cur = null; purge([n]);
      if (was) { var v = visible(); if (NA.mobile()) { go('list'); showEditor(false); } else select(v[0] ? v[0].id : null); }
      refreshAll();
    });
  }
  async function duplicate(n) {
    Ed.flush(); var html = n.html, map = {};
    for (var i = 0; i < n.atts.length; i++) { var r = await NA.att.rec(n.atts[i]); if (r) { var nid = NA.uid('a'); map[n.atts[i]] = nid; await NA.set('blobs', nid, r); } }
    Object.keys(map).forEach(function (o) { html = html.split('data-aid="' + o + '"').join('data-aid="' + map[o] + '"'); });
    var c = { id: NA.uid('n'), folder: n.folder, html: html, pinned: false, del: null, created: Date.now(), updated: Date.now() }; refresh(c); notes.unshift(c); save(c);
    refreshAll(); select(c.id, true); NA.toast('Duplicated');
  }
  function noteMenu(n, anchor) {
    if (!n) return;
    if (n.del) return openMenu(anchor, listMenu([
      { label: 'Recover', icon: 'restore', fn: function () { n.del = null; save(n); if (cur === n) select(null, true); refreshAll(); NA.toast('Recovered'); } },
      { label: 'Delete Permanently', icon: 'trash', danger: true, fn: function () { delForever(n); } }
    ]));
    openMenu(anchor, listMenu([
      { label: n.pinned ? 'Unpin Note' : 'Pin Note', icon: 'pin', fn: function () { n.pinned = !n.pinned; save(n); refreshAll(); } },
      { label: 'Move to Folder', icon: 'move', fn: function () { setTimeout(function () { moveMenu(n, anchor.getBoundingClientRect ? anchor : { x: anchor.x, y: anchor.y }); }, 30); } },
      { label: 'Duplicate', icon: 'copy', fn: function () { duplicate(n); } },
      { label: 'Remove from Folder', icon: 'folder', fn: function () { if (!n.folder) { NA.toast('Not in a folder'); return; } n.folder = null; n.updated = Date.now(); save(n); refreshAll(); NA.toast('Removed from folder'); if (NA.S.folder !== 'all' && NA.S.folder !== n.folder) { if (cur === n) select(null, true); if (NA.mobile()) go('list'); } } },
      { label: 'Earlier Versions', icon: 'restore', fn: function () { setTimeout(function () { versionMenu(n, anchor.getBoundingClientRect ? anchor : { x: anchor.x, y: anchor.y }); }, 280); } },
      { label: 'Copy as Text', icon: 'copy', fn: function () { var t = lines(n.html).join('\n'); NA.copyText(t, function (ok) { NA.toast(ok ? 'Copied' : 'Copy was blocked here'); }); } },
      { sep: 1 },
      { label: 'Delete', icon: 'trash', danger: true, fn: function () { trashNote(n); } }
    ]));
  }
  $('#btnNoteMenu').addEventListener('click', function (e) { if (cur) noteMenu(cur, e.currentTarget); });
  $('#btnListMenu').addEventListener('click', function (e) {
    var S = NA.S, items = [
      { head: 'View' },
      { label: 'List', icon: 'rows', chk: S.listView === 'list', fn: function () { S.listView = 'list'; NA.saveSettings(); renderList(true); } },
      { label: 'Gallery', icon: 'grid', chk: S.listView === 'gallery', fn: function () { S.listView = 'gallery'; NA.saveSettings(); renderList(true); } },
      { head: 'Sort by' },
      { label: 'Date Edited', chk: S.sort === 'updated', fn: function () { S.sort = 'updated'; NA.saveSettings(); renderList(true); } },
      { label: 'Date Created', chk: S.sort === 'created', fn: function () { S.sort = 'created'; NA.saveSettings(); renderList(true); } },
      { label: 'Title', chk: S.sort === 'title', fn: function () { S.sort = 'title'; NA.saveSettings(); renderList(true); } },
      { sep: 1 },
      { label: S.group ? 'Hide Date Groups' : 'Show Date Groups', fn: function () { S.group = !S.group; NA.saveSettings(); renderList(true); } }
    ];
    if (S.folder === 'trash' && visible().length) items.push({ sep: 1 }, { label: 'Delete All Permanently', icon: 'trash', danger: true, fn: function () { var all = notes.filter(function (n) { return n.del; }); ask({ title: 'Empty Recently Deleted?', msg: all.length + ' notes will be removed for good.', ok: 'Delete All', danger: true }, function () { cur = null; purge(all); select(null, true); refreshAll(); }); } });
    openMenu(e.currentTarget, listMenu(items));
  });

  /* ---------- format popover ---------- */
  $('#btnFmt').addEventListener('click', function (e) {
    if (!cur || cur.del) return; var st = Ed.state(), I = NA.icon;
    openMenu(e.currentTarget, function (m) {
      m.classList.add('fmtm');
      function mk(cls, html, lbl, on, fn, keep) { var b = document.createElement('button'); b.type = 'button'; b.className = cls + (on ? ' on' : ''); b.innerHTML = html; if (lbl) { b.setAttribute('aria-label', lbl); b.title = lbl; } b.onclick = function () { if (!keep) closeMenu(); fn(b); }; return b; }
      function cap(cls) { var d = document.createElement('div'); d.className = 'fcap ' + (cls || ''); return d; }
      var hd = document.createElement('div'); hd.className = 'fhd'; hd.innerHTML = '<span>Format</span>';
      hd.appendChild(mk('fx', I('close'), 'Close', false, function () { }));
      m.appendChild(hd);
      var pill = document.createElement('div'); pill.className = 'fpill';
      [['t-title', 'Title', 'b-title'], ['t-head', 'Heading', 'b-head'], ['t-sub', 'Subheading', 'b-sub'], ['t-body', 'Body', ''], ['t-mono', 'Monostyled', 'b-mono'], ['t-quote', 'Block Quote', '']].forEach(function (x) {
        pill.appendChild(mk('fp ' + x[2], x[1], x[1], st.block === x[0], function () { Ed.cmd('block', x[0]); }));
      });
      m.appendChild(pill);
      var r1 = document.createElement('div'); r1.className = 'frow2';
      var c1 = cap('f4');
      [['bold', '<b>B</b>', st.b, 'Bold'], ['italic', '<i style="font-family:Georgia,serif">I</i>', st.i, 'Italic'], ['underline', '<u>U</u>', st.u, 'Underline'], ['strikeThrough', '<span class="stkS">S</span>', st.s, 'Strikethrough']].forEach(function (x) { c1.appendChild(mk('fb', x[1], x[3], x[2], function () { Ed.cmd(x[0]); })); });
      var c2 = cap('f2'), sw = document.createElement('div'); sw.className = 'fsw'; sw.hidden = true;
      var hlc = '#fff3a3';
      c2.appendChild(mk('fb', I('edit'), 'Highlight', false, function () { Ed.cmd('hl', hlc); }));
      var dot = mk('fb', '<i class="fdot" style="background:' + hlc + '"></i>', 'Highlight colors', false, function () { sw.hidden = !sw.hidden; }, true);
      c2.appendChild(dot);
      [['#fff3a3', 'Yellow'], ['#ffd1a6', 'Orange'], ['#ffc2d1', 'Pink'], ['#c9e7ff', 'Blue'], ['#c8f0c8', 'Green'], ['', 'None']].forEach(function (c) { sw.appendChild(mk('fs', '<i style="background:' + (c[0] || 'transparent') + '"></i>', 'Highlight ' + c[1], false, function () { Ed.cmd('hl', c[0]); })); });
      r1.appendChild(c1); r1.appendChild(c2); m.appendChild(r1); m.appendChild(sw);
      var r2 = document.createElement('div'); r2.className = 'frow2 fr3';
      var c3 = cap('f3');
      [['ul', 'list', 'Bulleted list'], ['dash', 'dash', 'Dashed list'], ['num', 'num', 'Numbered list']].forEach(function (x) { c3.appendChild(mk('fb', I(x[1]), x[2], st.block === x[0], function () { Ed.cmd(x[0]); })); });
      var c4 = cap('f2');
      c4.appendChild(mk('fb', I('outdent'), 'Decrease indent', false, function () { Ed.cmd('outdent'); }));
      c4.appendChild(mk('fb', I('indent'), 'Increase indent', false, function () { Ed.cmd('indent'); }));
      var q = mk('fb fq', I('quote'), 'Block quote', st.block === 't-quote', function () { Ed.cmd('block', 't-quote'); });
      r2.appendChild(c3); r2.appendChild(c4); r2.appendChild(q); m.appendChild(r2);
      var on = pill.querySelector('.on'); if (on) setTimeout(function () { pill.scrollLeft = Math.max(0, on.offsetLeft - 16); }, 0);
    });
  });

  /* ---------- settings sheet ---------- */
  var sheet = $('#settings'), lastPane = null;
  /* copy plain text: clipboard API first, then the old select-and-copy way (works in the iPhone Home Screen app when the API refuses) */
  NA.copyText = function (t, done) {
    function legacy() {
      var ok = false, ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
      document.body.appendChild(ta); ta.select(); try { ta.setSelectionRange(0, t.length); ok = document.execCommand('copy'); } catch (er) { } ta.remove(); done(ok);
    }
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(function () { done(true); }, legacy); return; } } catch (er) { }
    legacy();
  };
  function openSettings() { if (innerWidth > 600 && app.classList.contains('noside')) setSide(true); renderSettings(); scrim.classList.add('on'); sheet.hidden = false; void sheet.offsetWidth; sheet.classList.add('on'); if (!('ontouchstart' in window)) { var c = sheet.querySelector('input'); if (c) c.blur(); } }
  function closeSettings() { if (NA.colorPicker) NA.colorPicker.close(); sheet.classList.remove('on'); scrim.classList.remove('on'); setTimeout(function () { if (!sheet.classList.contains('on')) sheet.hidden = true; }, 340); }
  $('#btnSettings').addEventListener('click', openSettings);
  /* desktop: the settings panel floats over a live page, so a press anywhere outside it closes it (the press still reaches whatever was clicked) */
  document.addEventListener('pointerdown', function (e) {
    if (innerWidth <= 600 || !sheet.classList.contains('on')) return;
    var t = e.target; if (!t || !t.isConnected || !t.closest) return;
    if (t.closest('#settings,#btnSettings,#menu,#dlg,#preview,.cpop')) return;
    closeSettings();
  }, true);
  function commit() { NA.applySettings(); NA.saveSettings(); }
  var TOP = 72, PER = 40, X0 = 15, XW = 70;
  function renderSettings() {
    var S = NA.S;
    function seg(id, opts, val) { return '<div class="seg" data-seg="' + id + '">' + opts.map(function (o) { return '<button type="button" data-v="' + o[0] + '" class="' + (val === o[0] ? 'on' : '') + '">' + (o[2] ? NA.icon(o[2]) : '') + '<span>' + o[1] + '</span></button>'; }).join('') + '</div>'; }
    function rngOld(id, label, min, max, step, val, fmt) { return '<div class="rg"><span>' + label + '</span><input type="range" data-r="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" aria-label="' + label + '"><output>' + fmt(val) + '</output></div>'; }
    function row(label, ctl) { return '<div class="ir" data-l="' + label.toLowerCase() + '"><span class="il">' + label + '</span><div class="ic2">' + ctl + '</div></div>'; }
    function dd(id, opts, val, sw) {
      return '<label class="dd' + (sw ? ' hs' : '') + '">' + (sw ? '<i class="dsw" style="background:' + sw(val) + '"></i>' : '') + '<select data-dd="' + id + '" aria-label="' + id + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
    }
    function tgl(k, label, on) { return '<div class="ir tgl' + (on ? ' on' : '') + '" data-l="' + label.toLowerCase() + '" data-tgl="' + k + '" role="switch" aria-checked="' + !!on + '" tabindex="0"><span class="il">' + label + '</span><div class="ic2"><span class="sw2"></span></div></div>'; }
    function rg2(id, label, min, max, step, val, fmt) { return '<div class="ir rg" data-l="' + label.toLowerCase() + '"><span class="il">' + label + '</span><div class="ic2"><input type="range" data-r="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" aria-label="' + label + '"><output>' + fmt(val) + '</output></div></div>'; }
    var selOpts = Object.keys(NA.SELS).map(function (k) { return [k, NA.SELS[k][0]]; }), accOpts = Object.keys(NA.ACCENTS).map(function (k) { return [k, NA.ACCENTS[k][0]]; });
    var curP = NA.PRESETS.filter(function (x) { return x.v.every(function (v, n) { return Math.abs(v - S.ease[n]) < .001; }); })[0];
    var preOpts = NA.PRESETS.map(function (p) { return [p.k, p.label]; }).concat(curP ? [] : [['custom', 'Custom']]);
    function crow(k, label) {
      var P = k === 'accent' ? NA.ACCENTS : NA.SELS, hx = k === 'accent' ? S.accentHex : S.selHex, custom = S[k] === 'custom', pr = P[S[k]] || P[Object.keys(P)[0]];
      return '<button type="button" class="ir crow" data-color="' + k + '" data-l="' + label.toLowerCase() + '" aria-label="' + label + ': ' + NA.esc(custom ? hx.toUpperCase() : pr[0]) + '"><span class="il">' + label + '</span><span class="ic2"><i class="csw" style="background:' + (custom ? hx : pr[1]) + '"></i></span></button>';
    }
    function arow(id, label) { return '<button type="button" class="ir arow" id="' + id + '" data-l="' + label.toLowerCase() + '">' + label + '</button>'; }
    function card(inner, l) { return '<div class="sw-card"' + (l ? ' data-l="' + l + '"' : '') + '>' + inner + '</div>'; }
    function grp(title, inner) { return '<section class="sg">' + (title ? '<h4>' + title + '</h4>' : '') + inner + '</section>'; }
    var bezier =
      '<div class="sw-pad" data-l="bezier curve editor easing"><div class="bz"><div class="bzc" id="bzc"><svg viewBox="0 0 100 100" aria-label="Bezier curve editor"><rect x="15" y="32" width="70" height="40" rx="3" fill="none" stroke="currentColor" opacity=".15"/><path id="bzL1" stroke="currentColor" opacity=".35" stroke-width="1" fill="none"/><path id="bzL2" stroke="currentColor" opacity=".35" stroke-width="1" fill="none"/><path id="bzP" stroke="var(--accent)" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle id="bzH1" r="4.6" fill="var(--bg2)" stroke="var(--accent)" stroke-width="2" style="cursor:grab"/><circle id="bzH2" r="4.6" fill="var(--bg2)" stroke="var(--accent)" stroke-width="2" style="cursor:grab"/></svg></div>' +
      '<div class="bzn"><label>X1<input data-bz="0" inputmode="decimal"></label><label>Y1<input data-bz="1" inputmode="decimal"></label><label>X2<input data-bz="2" inputmode="decimal"></label><label>Y2<input data-bz="3" inputmode="decimal"></label></div></div></div>';
    var preview = '<div class="sw-pad" data-l="preview reset"><div class="bzt" id="bzt"><i></i></div><div class="bzb"><button type="button" class="pill" id="bzPlay">Preview</button><button type="button" class="pill" id="bzReset">Reset</button></div></div>';
    var CATS = [
      { k: 'look', label: 'Appearance', c: '#5e5ce6', ic: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>' },
      { k: 'text', label: 'Text', c: '#0a84ff', ic: '<path d="M3.5 18.5 8.5 6l5 12.5M5.4 14h6.2M15.5 18.5l2.8-6.5 2.8 6.5M16.6 16.4h3.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' },
      { k: 'motion', label: 'Animation', c: '#ff9f0a', ic: '<path d="M3.5 18.5c5.5 0 4-13 9-13s3.5 13 7.5 13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
      { k: 'list', label: 'Notes list', c: '#30b158', ic: '<path d="M9 7h11M9 12h11M9 17h11" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="4.8" cy="7" r="1.3" fill="currentColor"/><circle cx="4.8" cy="12" r="1.3" fill="currentColor"/><circle cx="4.8" cy="17" r="1.3" fill="currentColor"/>' },
      { k: 'data', label: 'Storage and sync', c: '#8e8e93', ic: '<path d="M7 18.5a4.3 4.3 0 0 1-.6-8.55A5.7 5.7 0 0 1 17.3 8.9 4.8 4.8 0 0 1 17.5 18.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>' }
    ];
    var P = {};
    P.look = grp('', card(row('Theme', seg('theme', [['system', 'Auto'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']], S.theme)) + crow('sel', 'Highlight') + crow('accent', 'Accent') +
      rg2('uiScale', 'Interface size', .85, 1.3, .05, S.uiScale, function (v) { return Math.round(v * 100) + '%'; }) + rg2('tls', 'Large text spacing', -2, 2, .1, S.tls || 0, function (v) { v = +v; return (v > 0 ? '+' : '') + v.toFixed(1) + ' px'; })));
    P.text = grp('', card(row('Font', dd('font', NA.FONTS.map(function (f) { return [f.k, f.label]; }), S.font)) + tgl('fontAll', 'Whole app', S.fontAll) + tgl('shortCaret', 'Short cursor', S.shortCaret !== false) +
      rg2('size', 'Size', 12, 32, 1, S.size, function (v) { return v + ' px'; }) + rg2('lh', 'Line height', 1.2, 2, .05, S.lh, function (v) { return (+v).toFixed(2); }) + rg2('ls', 'Letter spacing', -1, 2, .1, S.ls || 0, function (v) { v = +v; return (v > 0 ? '+' : '') + v.toFixed(1) + ' px'; }) + rg2('ckSize', 'Checkmark size', 14, 28, 1, S.ckSize || 19, function (v) { return v + ' px'; }) + rg2('ckY', 'Checkmark position', -6, 6, .5, S.ckY || 0, function (v) { return (+v > 0 ? '+' : '') + (+v).toFixed(1) + ' px'; }) + rg2('ckGap', 'Checklist spacing', -6, 16, 1, S.ckGap || 0, function (v) { return (+v > 0 ? '+' : '') + v + ' px'; })));
    P.motion = grp('', card(row('Curve', dd('preset', preOpts, curP ? curP.k : 'custom')) + bezier +
      rg2('dur', 'Duration', 100, 1200, 10, S.dur, function (v) { return v + ' ms'; }) + preview));
    P.list = grp('', card(row('View', seg('listView', [['list', 'List', 'rows'], ['gallery', 'Gallery', 'grid']], S.listView)) + row('Spacing', seg('listSpace', [['narrow', 'Narrow'], ['spacious', 'Spacious']], S.listSpace || 'narrow')) + row('Sort by', seg('sort', [['updated', 'Edited'], ['created', 'Created'], ['title', 'Title']], S.sort)) +
      row('Date in note', seg('docDate', [['updated', 'Edited'], ['created', 'Created']], S.docDate)) + tgl('group', 'Group by date', S.group) +
      rg2('listTitle', 'Title size', 12, 20, 1, S.listTitle || 15, function (v) { return v + ' px'; })));
    var APPRUN = (function () { var sc = document.querySelector('script[src*="js/core.js"]'), m = sc && /[?&]v=(\d+)/.exec(sc.src); return m ? +m[1] : 0; })();
    P.data = grp('', card(row('Sync', '<span id="syncst">' + NA.esc(NA.sync ? NA.sync.text() : 'Off') + '</span>') +
      (NA.cloud ? row('Account', '<span id="cloudAcc">' + NA.esc(NA.cloud.text()) + '</span>') + arow(NA.cloud.state === 'on' ? 'cloudOut' : 'cloudIn', NA.cloud.state === 'on' ? 'Sign out' : 'Sign in') : '')) + '<p class="sw-cap stor" id="stor" data-l="storage used">Notes and files stay in this browser.</p>') +
      grp('App', card(row('Version', '<span id="appVer">v' + (APPRUN || '') + '</span>') + tgl('autocap', 'Auto-capitalise', S.autocap !== false) + tgl('dbg', 'Selection log', S.dbg) + arow('appReload', 'Reload latest version'))) +
      grp('Backup', card(arow('bkExp', 'Export notes') + arow('bkImp', 'Import notes')) + '<p class="sw-cap stor" id="bkMsg" data-l="backup"></p>');
    sheet.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('#appReload'); if (b && window.NA_hardReload) { b.textContent = 'Reloading...'; window.NA_hardReload(); } });
    if (window.NA_latest) window.NA_latest().then(function (v) { var el = $('#appVer'); if (el && v) el.textContent = 'v' + (APPRUN || '') + (v > (APPRUN || 0) ? ' (v' + v + ' available)' : ' (latest)'); }).catch(function () { });
    var initial = (NA.cloud && NA.cloud.email ? NA.cloud.email : 'N').charAt(0).toUpperCase();
    sheet.classList.add('sw');
    sheet.innerHTML =
      '<div class="sw-wrap"><header class="sw-top"><button type="button" class="ib sw-x" id="shClose" aria-label="Close settings">' + NA.icon('close') + '</button>' +
      '</header>' +
      '<div class="sw-body" id="swBody"><h2 class="sw-title">Settings</h2>' +
      CATS.map(function (c) { return '<section class="sw-pane" data-pane="' + c.k + '" data-name="' + c.label.toLowerCase() + '"><h3 class="sw-st">' + c.label + '</h3>' + P[c.k] + '</section>'; }).join('') +
      '<div class="sw-none" id="swNone" hidden>No settings match your search.</div></div></div>';
    bindSettings();
    (function nav() {
      var panes = $$('.sw-pane', sheet), q = $('#swQ'), none = $('#swNone'), body = $('#swBody');
      function filter() {
        var t = q.value.trim().toLowerCase(), shown = 0;
        panes.forEach(function (p) {
          var all = t && p.dataset.name.indexOf(t) >= 0, n = 0;
          $$('[data-l]', p).forEach(function (r) { var hit = !t || all || r.dataset.l.indexOf(t) >= 0; r.classList.toggle('sw-off', !hit); if (hit && !r.classList.contains('sw-card')) n++; });
          $$('.sw-card', p).forEach(function (c) { c.classList.toggle('sw-off', !!t && !all && !$$('[data-l]:not(.sw-off)', c).length); });
          $$('.sg', p).forEach(function (g) { g.classList.toggle('sw-off', !!t && !all && !$$('.sw-card:not(.sw-off)', g).length); });
          var has = !t || all || n > 0; p.classList.toggle('sw-off', !has); if (has) shown++;
        });
        none.hidden = !t || shown > 0; body.scrollTop = 0;
      }
      if (q) q.addEventListener('input', filter);
      function fill(r) { var f = (r.value - r.min) / (r.max - r.min); r.style.setProperty('--p', (f * 100) + '%'); r.style.setProperty('--pn', f); }
      $$('input[type=range]', sheet).forEach(function (r) { fill(r); r.addEventListener('input', function () { fill(r); }); });
    })();
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) { var el = $('#stor'); if (el && e.usage != null) el.textContent = 'Using ' + (e.usage / 1048576).toFixed(1) + ' MB' + (e.quota ? ' of about ' + (e.quota / 1073741824).toFixed(1) + ' GB available' : '') + '. Notes and files stay in this browser.'; });
  }
  function bindSettings() {
    var S = NA.S;
    $('#shClose').onclick = closeSettings; if ($('#shClose2')) $('#shClose2').onclick = closeSettings;
    $$('[data-seg]', sheet).forEach(function (g) { g.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; var k = g.dataset.seg; S[k] = b.dataset.v; $$('button', g).forEach(function (x) { x.classList.toggle('on', x === b); }); commit(); if (k === 'listView' || k === 'sort') renderList(true); if (k === 'docDate' && cur) setDocDate(cur); }; });
    $$('[data-dd]', sheet).forEach(function (d) {
      d.onchange = function () {
        var k = d.dataset.dd, v = d.value; if (k === 'preset') { if (v === 'custom') return; var p = NA.PRESETS.filter(function (x) { return x.k === v; })[0]; S.ease = p.v.slice(); drawCurve(); NA.applySettings(); NA.saveSettings(); playCurve(); return; }
        S[k] = v; var sw = d.parentNode.querySelector('.dsw'); if (sw) sw.style.background = (k === 'sel' ? NA.SELS : NA.ACCENTS)[v][1]; commit();
      };
    });
    $$('[data-tgl]', sheet).forEach(function (t) {
      function flip() { var k = t.dataset.tgl; S[k] = !S[k]; t.classList.toggle('on', S[k]); t.setAttribute('aria-checked', !!S[k]); commit(); if (k === 'group') renderList(true); }
      t.onclick = flip; t.onkeydown = function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } };
    });
    $$('[data-r]', sheet).forEach(function (r) { r.oninput = function () { var k = r.dataset.r, v = parseFloat(r.value); S[k] = v; var o = r.nextElementSibling; o.textContent = k === 'size' || k === 'listTitle' || k === 'ckSize' ? v + ' px' : k === 'ckGap' ? (v > 0 ? '+' : '') + v + ' px' : k === 'ckY' ? (v > 0 ? '+' : '') + v.toFixed(1) + ' px' : k === 'lh' ? v.toFixed(2) : k === 'ls' || k === 'tls' ? (v > 0 ? '+' : '') + v.toFixed(1) + ' px' : k === 'uiScale' ? Math.round(v * 100) + '%' : v + ' ms'; commit(); if (k === 'size' || k === 'lh') setTimeout(function () { if (NA.refreshGrips) NA.refreshGrips(); }, 0); }; });
    /* colour rows open the colour selector */
    $$('[data-color]', sheet).forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.color, acc = k === 'accent', Pm = acc ? NA.ACCENTS : NA.SELS, hk = acc ? 'accentHex' : 'selHex';
        var first = Pm[Object.keys(Pm)[0]], cur = S[k] === 'custom' ? S[hk] : NA.color.toHex((Pm[S[k]] || first)[1]);
        function paint() { var custom = S[k] === 'custom', pr = Pm[S[k]] || first; b.querySelector('.csw').style.background = custom ? S[hk] : pr[1]; b.querySelector('.cname').textContent = custom ? S[hk].toUpperCase() : pr[0]; }
        NA.colorPicker.open({
          anchor: b, title: acc ? 'Accent colour' : 'Highlight colour', value: cur,
          presets: Object.keys(Pm).map(function (key) { return { key: key, name: Pm[key][0], css: Pm[key][1] }; }),
          onChange: function (hex) { S[k] = 'custom'; S[hk] = hex; commit(); paint(); },
          onPreset: function (key) { S[k] = key; commit(); paint(); }
        });
      };
    });
    /* bezier */
    var svg = $('#bzc svg'), h1 = $('#bzH1'), h2 = $('#bzH2'), pth = $('#bzP'), l1 = $('#bzL1'), l2 = $('#bzL2'), inputs = $$('[data-bz]', sheet), drag = -1;
    function px(X) { return X0 + X * XW; } function py(Y) { return TOP - Y * PER; }
    function draw() {
      var e = S.ease, ax = px(0), ay = py(0), bx = px(1), by = py(1);
      pth.setAttribute('d', 'M' + ax + ' ' + ay + ' C' + px(e[0]) + ' ' + py(e[1]) + ' ' + px(e[2]) + ' ' + py(e[3]) + ' ' + bx + ' ' + by);
      l1.setAttribute('d', 'M' + ax + ' ' + ay + ' L' + px(e[0]) + ' ' + py(e[1])); l2.setAttribute('d', 'M' + bx + ' ' + by + ' L' + px(e[2]) + ' ' + py(e[3]));
      h1.setAttribute('cx', px(e[0])); h1.setAttribute('cy', py(e[1])); h2.setAttribute('cx', px(e[2])); h2.setAttribute('cy', py(e[3]));
      inputs.forEach(function (i, n) { if (document.activeElement !== i) i.value = (+e[n]).toFixed(2); });
      var ps = $('[data-dd="preset"]', sheet); if (ps) { var m = NA.PRESETS.filter(function (x) { return x.v.every(function (v, n) { return Math.abs(v - e[n]) < .001; }); })[0], cu = ps.querySelector('option[value="custom"]'); if (m) { ps.value = m.k; if (cu) cu.remove(); } else { if (!cu) { cu = document.createElement('option'); cu.value = 'custom'; cu.textContent = 'Custom'; ps.appendChild(cu); } ps.value = 'custom'; } }
    }
    function pt(ev) { var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * 100, y = (ev.clientY - r.top) / r.height * 100; return [Math.max(0, Math.min(1, (x - X0) / XW)), Math.max(-.6, Math.min(1.6, (TOP - y) / PER))]; }
    function setH(n, p) { S.ease[n * 2] = Math.round(p[0] * 100) / 100; S.ease[n * 2 + 1] = Math.round(p[1] * 100) / 100; draw(); NA.applySettings(); NA.saveSettings(); }
    [h1, h2].forEach(function (h, n) {
      h.addEventListener('pointerdown', function (ev) { drag = n; h.setPointerCapture(ev.pointerId); ev.preventDefault(); });
      h.addEventListener('pointermove', function (ev) { if (drag === n) setH(n, pt(ev)); });
      h.addEventListener('pointerup', function () { drag = -1; play(); });
    });
    inputs.forEach(function (i, n) { i.onchange = function () { var v = parseFloat(i.value.replace(',', '.')); if (isNaN(v)) { draw(); return; } if (n % 2 === 0) v = Math.max(0, Math.min(1, v)); else v = Math.max(-.6, Math.min(1.6, v)); S.ease[n] = v; draw(); NA.applySettings(); NA.saveSettings(); play(); }; });
    var drawCurve = function () { draw(); }, playCurve = function () { play(); };
    function play() { var t = $('#bzt'); if (!t) return; t.classList.remove('go'); void t.offsetWidth; t.classList.add('go'); }
    $('#bzPlay').onclick = play;
    $('#bzReset').onclick = function () { S.ease = [0.32, 0.72, 0, 1]; S.dur = 450; var r = $('[data-r="dur"]', sheet); r.value = 450; r.nextElementSibling.textContent = '450 ms'; draw(); commit(); play(); };
    draw();
  }

  /* ---------- press effect, ported from the Travel buttons ---------- */
  (function () {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var SEL = 'button', cur = null;
    function shape(e) {
      var r = cur.getBoundingClientRect(); if (!r.width || !r.height) return;
      var fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      cur.style.transformOrigin = ((1 - fx) * 100) + '% ' + ((1 - fy) * 100) + '%';
      var gx = (fx - .5) * 2, gy = (fy - .5) * 2; /* -1..1 */
         /* resistance: the pull grows slower the further you drag, and never moves far */
         var rx = Math.tanh(gx * .9) * .9, ry = Math.tanh(gy * .9) * .7;
         cur.style.transform = 'translate(' + rx.toFixed(2) + 'px,' + ry.toFixed(2) + 'px) scale(1.015)';
    }
    /* the "no text selection while a button is held" switch must never stay on: a finger lifted after the pressed button was re-drawn never reports back on iPhone,
       and a stuck switch made Copy come out empty. It also clears on any other touch or click and on a timer. */
    var holdT = 0;
    function unhold() { clearTimeout(holdT); document.documentElement.classList.remove('btn-hold'); }
    ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'mouseup', 'click', 'contextmenu', 'dragend'].forEach(function (t) { document.addEventListener(t, function () { if (!cur) unhold(); else if (t === 'touchend' || t === 'touchcancel' || t === 'mouseup' || t === 'click') { unhold(); } }, true); });
    document.addEventListener('pointerdown', function (e) {
      if (!e.target.closest || !e.target.closest(SEL)) unhold();
      if (e.button) return; var b = e.target.closest(SEL); if (!b || b.disabled || b.closest('#ed')) return;
      document.documentElement.classList.add('btn-hold'); clearTimeout(holdT); holdT = setTimeout(unhold, 1500);
      cur = b; b.style.transition = 'transform .5s cubic-bezier(.22,1,.36,1), background-color .15s'; shape(e);
    }, true);
    document.addEventListener('pointermove', function (e) { if (cur) shape(e); }, true);
    function release() {
      if (!cur) return; var b = cur; cur = null; unhold(); b.style.transform = '';
      setTimeout(function () { b.style.transition = ''; b.style.transformOrigin = ''; if (!b.getAttribute('style')) b.removeAttribute('style'); }, 560);
    }
    document.addEventListener('pointerup', release, true); document.addEventListener('pointercancel', release, true); window.addEventListener('blur', release);
  })();

  /* ---------- resizable panels ---------- */
  var LIM = { side: [200, 420, 'sideW', '--sidew'], list: [260, 560, 'listW', '--listw'] }, EDMIN = 320;
  function curW(k) { return k === 'side' ? (app.classList.contains('noside') ? 0 : $('#side').getBoundingClientRect().width) : $('#listPane').getBoundingClientRect().width; }
  function setW(k, w) {
    if (k === 'list' && w < 150) { fullView(true); return; }
    var L = LIM[k], other = k === 'side' ? $('#listPane').getBoundingClientRect().width : (app.classList.contains('noside') ? 0 : $('#side').getBoundingClientRect().width);
    w = Math.round(Math.max(L[0], Math.min(L[1], innerWidth - other - EDMIN, w)));
    NA.S[L[2]] = w; app.style.setProperty(L[3], w + 'px'); NA.saveSettings(); if (NA.refreshGrips) NA.refreshGrips();
  }
  function applyW() { app.style.setProperty('--sidew', (NA.S.sideW || 260) + 'px'); app.style.setProperty('--listw', (NA.S.listW || 320) + 'px'); }
  [['rzSide', 'side', 260], ['rzList', 'list', 320]].forEach(function (d) {
    var el = $('#' + d[0]), st = null;
    el.addEventListener('pointerdown', function (e) { if (e.button) return; e.preventDefault(); st = { x: e.clientX, w: curW(d[1]) }; el.setPointerCapture(e.pointerId); el.classList.add('on'); app.classList.add('rs'); });
    el.addEventListener('pointermove', function (e) { if (st) { setW(d[1], st.w + e.clientX - st.x); if (app.classList.contains('full')) end(); } });
    function end() { st = null; el.classList.remove('on'); app.classList.remove('rs'); }
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('dblclick', function () { setW(d[1], d[2]); });
    el.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setW(d[1], curW(d[1]) + (e.key === 'ArrowRight' ? 16 : -16)); } });
  });

  /* ---------- keyboard (mobile) and viewport ---------- */
  if (window.visualViewport) {
    var vv = window.visualViewport, onVV = function () {
      var kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop); document.documentElement.style.setProperty('--kb', kb > 80 ? kb + 'px' : '0px');
      if (kb > 80 && document.activeElement === ed) { var s = getSelection(); if (s.rangeCount) { var rc = s.getRangeAt(0).getBoundingClientRect(), sc = $('#edScroll'), br = sc.getBoundingClientRect(); if (rc.bottom > vv.height - 20) sc.scrollTop += rc.bottom - vv.height + 60; } }
    };
    vv.addEventListener('resize', onVV); vv.addEventListener('scroll', onVV);
  }
  window.addEventListener('resize', function () {
    if (innerWidth <= 600) app.classList.remove('noside');
    if (innerWidth > 600 && app.dataset.view === 'folders') go('list');
  });

  /* ---------- first run content ---------- */
  function welcome() {
    var h = '<div class="t-title">Welcome</div><div>A quick look at what this notes app can do. Edit or delete this note any time.</div><div><br></div>' +
      '<ul class="ck"><li data-done="1">Tick a checklist item</li><li>Drag in an image or a PDF</li><li>Try undo and redo</li></ul><div><br></div>' +
      '<div class="cl" data-open="1"><div class="clh">Collapsible lists</div><div class="clb"><div>Click the arrow after the title to fold this section.</div><div>Hover a line, then drag the grip on the right to move it.</div></div></div><div><br></div>' +
      '<div class="cl" data-open="0"><div class="clh">Folded by default</div><div class="clb"><div>You can drop lines onto a folded list to tuck them inside.</div></div></div><div><br></div><div>Open settings (the gear in the sidebar) to change fonts, sizes and the animation curve.</div>';
    var n = { id: 'n-welcome', seed: 1, folder: null, html: h, created: Date.now(), updated: Date.now(), pinned: false, del: null }; refresh(n); return n;
  }

  /* one Welcome note only: untouched extra copies (from other devices or fresh storage) are removed */
  var WMARK = 'A quick look at what this notes app can do.';
  function dedupeWelcome() {
    var ws = notes.filter(function (n) { return n && !n.del && typeof n.html === 'string' && n.html.indexOf(WMARK) >= 0; });
    if (ws.length < 2) return null;
    function chg(n) { return (n.updated || 0) - (n.created || 0) > 3000; }
    var edd = ws.filter(chg).sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    var keep = edd[0] || ws.filter(function (n) { return n.id === 'n-welcome'; })[0] || ws.slice().sort(function (a, b) { return (a.created || 0) - (b.created || 0); })[0];
    var gone = ws.filter(function (n) { return n !== keep && !chg(n); });
    if (!gone.length) return null;
    gone.forEach(function (n) { var i = notes.indexOf(n); if (i >= 0) notes.splice(i, 1); NA.del('notes', n.id); });
    return gone.map(function (n) { return n.id; });
  }

  /* ---------- changes arriving from other devices (sync) ---------- */
  NA.applyRemote = function (m) {
    var curId = cur ? cur.id : null, reload = false;
    (m.gone || []).forEach(function (id) {
      var i = -1; for (var k = 0; k < notes.length; k++) if (notes[k].id === id) i = k;
      if (i < 0) return; if (id === curId) { reload = true; curId = null; }
      notes.splice(i, 1); NA.del('notes', id);
    });
    (m.notes || []).forEach(function (d) {
      var n = {}; Object.keys(d).forEach(function (k) { n[k] = d[k]; }); refresh(n);
      var i = -1; for (var k = 0; k < notes.length; k++) if (notes[k].id === n.id) i = k;
      if (i >= 0) notes[i] = n; else notes.push(n);
      if (n.id === curId) reload = true;
      save(n);
    });
    if (m.folders) { folders = m.folders; saveFolders(); }
    if (m.ficons) { ficons = m.ficons; saveFicons(); }
    if (m.redraw && curId) reload = true;
    if (cur && curId && reload) { cur = byId(curId); }
    if (NA.S.folder !== 'all' && NA.S.folder !== 'trash' && !fById(NA.S.folder)) NA.S.folder = 'all';
    animate = false; renderFolders(); renderList(false);
    if (reload) { if (curId && byId(curId)) select(curId, true); else select(null, true); }
    setTimeout(function () { var g = dedupeWelcome(); if (!g) return; animate = false; renderFolders(); renderList(false); if (cur && g.indexOf(cur.id) >= 0) select(null, true); }, 0);
  };
  document.addEventListener('na-sync', function () {
    var el = $('#syncst'); if (el) el.textContent = NA.sync.text();
    var ac = $('#cloudAcc'); if (ac && NA.cloud) { ac.textContent = NA.cloud.text(); var b = $('#cloudOut') || $('#cloudIn'); if (b) { var on = NA.cloud.state === 'on'; b.id = on ? 'cloudOut' : 'cloudIn'; b.textContent = on ? 'Sign out' : 'Sign in'; } }
  });

  /* ---------- boot ---------- */
  (async function boot() {
    await NA.dbReady; await NA.loadSettings(); NA.applySettings(); applyW();
    ficons = (await NA.get('kv', 'ficons')) || {}; folders = (await NA.get('kv', 'folders')) || null; var all = await NA.getAll('notes');
    if (!folders || !folders.length) { folders = [{ id: 'f-notes', name: 'Notes', parent: null }]; saveFolders(); }
    notes = (all || []).filter(function (n) { return n && n.id; });
    /* v-unfile: notes used to land in the first folder by default; unfile the ones that got there that way (anything moved or edited after this fix keeps its folder) */
    if (!(await NA.get('kv', 'unfiled1'))) { var CUT = Date.UTC(2026, 11, 12, 14, 0); notes.forEach(function (n) { if (n.folder === 'f-notes' && (n.updated || 0) < CUT) { n.folder = null; save(n); } }); NA.set('kv', 'unfiled1', 1); }
    if (!notes.length && !(await NA.get('kv', 'seeded'))) { var w = welcome(); notes.push(w); save(w); NA.set('kv', 'seeded', 1); }
    dedupeWelcome();
    /* clear old deleted notes */
    var old = notes.filter(function (n) { return n.del && Date.now() - n.del > TRASH_DAYS * DAY; }); if (old.length) purge(old);
    if (NA.S.folder !== 'all' && NA.S.folder !== 'trash' && !fById(NA.S.folder)) NA.S.folder = 'all';
    if (innerWidth > 600) app.classList.add('noside'); /* the folder panel always starts closed */
    go(NA.mobile() ? 'list' : 'note');
    renderFolders(); renderList(true);
    var start = NA.S.note && byId(NA.S.note); if (start && !visible().some(function (n) { return n.id === start.id; })) start = null;
    if (!start && !NA.mobile()) { var v = visible(); start = v[0] || null; }
    if (start && !NA.mobile()) select(start.id, true); else select(null, true);
    if (NA.mobile()) go('list');
    window.addEventListener('pagehide', function () { Ed.flush(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) Ed.flush(); });
    window.NA_READY = true;
    requestAnimationFrame(function () { requestAnimationFrame(function () { document.documentElement.classList.remove('boot', 'boot-ns'); }); });
  })();
})();
