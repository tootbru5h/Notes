/* Core: helpers, storage (IndexedDB with memory fallback), settings, theme, animation curve */
(function () {
  'use strict';
  var NA = window.NA = {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  NA.$ = $; NA.$$ = $$;
  NA.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  NA.uid = function (p) { return (p || 'n') + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36); };
  NA.icon = function (n, cls) { return '<svg class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; };
  NA.debounce = function (fn, ms) { var t = 0; var f = function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; f.flush = function () { clearTimeout(t); }; return f; };
  NA.coarse = function () { return window.matchMedia && matchMedia('(hover:none)').matches; };
  NA.mobile = function () { return window.matchMedia && matchMedia('(max-width:600px)').matches; };

  /* ---------- storage ---------- */
  var db = null, mem = { kv: {}, blobs: {}, notes: {} };
  NA.storageOk = false;
  NA.dbReady = new Promise(function (res) {
    try {
      var r = indexedDB.open('notes-app-v1', 1);
      r.onupgradeneeded = function () { var d = r.result; ['kv', 'blobs', 'notes'].forEach(function (s) { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); }); };
      r.onsuccess = function () { db = r.result; NA.storageOk = true; res(true); };
      r.onerror = r.onblocked = function () { res(false); };
    } catch (e) { res(false); }
  });
  NA.get = function (store, key) {
    return new Promise(function (res) {
      if (!db) { res(mem[store][key]); return; }
      try { var q = db.transaction(store, 'readonly').objectStore(store).get(key); q.onsuccess = function () { res(q.result); }; q.onerror = function () { res(mem[store][key]); }; } catch (e) { res(mem[store][key]); }
    });
  };
  NA.getAll = function (store) {
    return new Promise(function (res) {
      if (!db) { res(Object.keys(mem[store]).map(function (k) { return mem[store][k]; })); return; }
      try { var q = db.transaction(store, 'readonly').objectStore(store).getAll(); q.onsuccess = function () { res(q.result || []); }; q.onerror = function () { res([]); }; } catch (e) { res([]); }
    });
  };
  NA.keys = function (store) {
    return new Promise(function (res) {
      if (!db) { res(Object.keys(mem[store])); return; }
      try { var q = db.transaction(store, 'readonly').objectStore(store).getAllKeys(); q.onsuccess = function () { res(q.result || []); }; q.onerror = function () { res([]); }; } catch (e) { res([]); }
    });
  };
  NA.set = function (store, key, val) {
    if (NA.sync) { try { NA.sync.onSet(store, key, val); } catch (e) { } }
    mem[store][key] = val;
    return new Promise(function (res) {
      if (!db) { res(false); return; }
      try { var t = db.transaction(store, 'readwrite'); t.objectStore(store).put(val, key); t.oncomplete = function () { res(true); }; t.onerror = t.onabort = function () { res(false); }; } catch (e) { res(false); }
    });
  };
  NA.del = function (store, key) {
    if (NA.sync) { try { NA.sync.onDel(store, key); } catch (e) { } }
    delete mem[store][key];
    return new Promise(function (res) {
      if (!db) { res(false); return; }
      try { var t = db.transaction(store, 'readwrite'); t.objectStore(store).delete(key); t.oncomplete = function () { res(true); }; t.onerror = t.onabort = function () { res(false); }; } catch (e) { res(false); }
    });
  };

  /* ---------- settings ---------- */
  NA.FONTS = [
    { k: 'system', label: 'System', css: '-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif' },
    { k: 'inter', label: 'Inter', css: '"Inter",-apple-system,"Segoe UI",sans-serif' },
    { k: 'nunito', label: 'Nunito (rounded)', css: '"Nunito",-apple-system,"Segoe UI",sans-serif' },
    { k: 'atkinson', label: 'Atkinson Hyperlegible', css: '"Atkinson Hyperlegible",-apple-system,"Segoe UI",sans-serif' },
    { k: 'lora', label: 'Lora (serif)', css: '"Lora",Georgia,"Times New Roman",serif' },
    { k: 'georgia', label: 'Georgia (serif)', css: 'Georgia,"Times New Roman",serif' },
    { k: 'mono', label: 'JetBrains Mono', css: '"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace' },
    { k: 'caveat', label: 'Caveat (handwriting)', css: '"Caveat","Bradley Hand","Segoe Script",cursive' }
  ];
  NA.PRESETS = [
    { k: 'smooth', label: 'Smooth', v: [0.32, 0.72, 0, 1] },
    { k: 'inout', label: 'Ease in out', v: [0.65, 0, 0.35, 1] },
    { k: 'soft', label: 'Soft', v: [0.4, 0, 0.2, 1] },
    { k: 'snappy', label: 'Snappy', v: [0.2, 0.8, 0.2, 1] },
    { k: 'overshoot', label: 'Overshoot', v: [0.34, 1.56, 0.64, 1] },
    { k: 'linear', label: 'Linear', v: [0, 0, 1, 1] }
  ];
  var DEF = { theme: 'light', themeV: 1, font: 'system', fontAll: false, size: 17, lh: 1.5, ls: 0, tls: 0, uiScale: 1, ease: [0.32, 0.72, 0, 1], dur: 450, listView: 'list', listSpace: 'narrow', ckSize: 19, ckY: 0, ckGap: 0, shortCaret: true, autocap: true, dbg: false, sort: 'updated', docDate: 'updated', group: true, sideOpen: true, folder: 'all', note: null, collapsedPins: false, sel: 'gray', accent: 'yellow', sideW: 260, listW: 320, accentHex: '#2f7cf6', selHex: '#cfe3ff', recentColors: [] };
  NA.SELS = { gray: ['Gray', 'rgba(0,0,0,.1)', 'rgba(255,255,255,.12)', '#1c1c1e', '#fff'], soft: ['Soft', '#ececf0', '#34343a', '#1c1c1e', '#fff'], sand: ['Sand', '#f3d675', '#8a6a16', '#1c1c1e', '#fff'], blue: ['Blue', '#cfe3ff', '#244a7a', '#1c1c1e', '#fff'], green: ['Green', '#cdeccd', '#2a5a34', '#1c1c1e', '#fff'], pink: ['Pink', '#ffd3de', '#7a3048', '#1c1c1e', '#fff'] };
  NA.ACCENTS = { yellow: ['Yellow', '#e0a100', '#8a6200', '#f5c242', '#f5c242', '#1c1c1e'], blue: ['Blue', '#2f7cf6', '#1f5fc7', '#5aa0ff', '#5aa0ff', '#fff'], green: ['Green', '#2fa84f', '#1f7a38', '#4cc36d', '#4cc36d', '#fff'], pink: ['Pink', '#e0457b', '#b32a5e', '#ff6f9f', '#ff6f9f', '#fff'], orange: ['Orange', '#f07a1a', '#b85a0a', '#ff9a45', '#ff9a45', '#1c1c1e'], graphite: ['Graphite', '#6b6b70', '#4a4a50', '#a1a1a8', '#a1a1a8', '#fff'] };
  NA.S = JSON.parse(JSON.stringify(DEF));
  NA.loadSettings = function () {
    return NA.get('kv', 'settings').then(function (s) {
      if (s && typeof s === 'object') Object.keys(s).forEach(function (k) { if (k in DEF) NA.S[k] = s[k]; });
      if (s && typeof s === 'object' && s.listTitleV !== 3) { if (s.listTitleV !== 2 || NA.S.listTitle === 14 || !NA.S.listTitle) NA.S.listTitle = 15; NA.S.listTitleV = 3; }
      if (s && typeof s === 'object' && s.themeV !== 1) { if (s.theme === 'system') NA.S.theme = 'light'; NA.S.themeV = 1; }
      if (!Array.isArray(NA.S.ease) || NA.S.ease.length !== 4) NA.S.ease = DEF.ease.slice();
    });
  };
  NA.saveSettings = NA.debounce(function () { NA.set('kv', 'settings', JSON.parse(JSON.stringify(NA.S))); }, 250);
  NA.easeStr = function (v) { v = v || NA.S.ease; return 'cubic-bezier(' + v.map(function (n) { return +(+n).toFixed(3); }).join(',') + ')'; };

  var mq = window.matchMedia ? matchMedia('(prefers-color-scheme:dark)') : null;
  NA.applySettings = function () {
    var S = NA.S, r = document.documentElement, dark = S.theme === 'dark' || (S.theme === 'system' && mq && mq.matches);
    r.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('na-theme', S.theme); } catch (e) {}
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', dark ? '#121214' : '#ffffff');
    r.style.setProperty('--ease', NA.easeStr());
    var e = S.ease; r.style.setProperty('--ease-rev', NA.easeStr([1 - e[2], 1 - e[3], 1 - e[0], 1 - e[1]]));
    r.style.setProperty('--dur', S.dur + 'ms');
    var f = NA.FONTS.filter(function (x) { return x.k === S.font; })[0] || NA.FONTS[0];
    r.style.setProperty('--note-font', f.css);
    r.style.setProperty('--ui-font', S.fontAll ? f.css : NA.FONTS[0].css);
    r.style.setProperty('--note-size', S.size + 'px');
    r.style.setProperty('--note-lh', S.lh);
    r.style.setProperty('--note-ls', (S.ls || 0) + 'px');
    r.style.setProperty('--title-ls', (S.tls || 0) + 'px');
    r.dataset.space = S.listSpace === 'spacious' ? 'spacious' : 'narrow';
    r.style.setProperty('--ck-size', (S.ckSize || 19) + 'px'); r.style.setProperty('--ck-y', (S.ckY || 0) + 'px'); r.style.setProperty('--ck-gap', (S.ckGap || 0) + 'px'); (function () { var e = document.getElementById('ed'); if (e) e.setAttribute('autocapitalize', S.autocap === false ? 'off' : 'sentences'); })(); r.classList.toggle('shortcaret', S.shortCaret !== false && !(navigator.maxTouchPoints > 0 || (window.matchMedia && matchMedia('(pointer:coarse)').matches)));
    r.style.setProperty('--list-title', (S.listTitle || 15) + 'px');
    r.style.setProperty('--ui-scale', S.uiScale);
    var sl = NA.SELS[S.sel] || NA.SELS.gray, ac = NA.ACCENTS[S.accent] || NA.ACCENTS.yellow;
    /* a colour picked with the colour selector instead of one of the presets */
    var hexOk = function (h) { return typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h); };
    var lumOf = function (h) { var n = parseInt(h.slice(1), 16), f = function (c) { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }; return .2126 * f(n >> 16 & 255) + .7152 * f(n >> 8 & 255) + .0722 * f(n & 255); };
    if (S.accent === 'custom' && hexOk(S.accentHex)) { var ah = S.accentHex; ac = ['Custom', ah, 'color-mix(in srgb,' + ah + ' 62%,#000)', 'color-mix(in srgb,' + ah + ' 86%,#fff)', 'color-mix(in srgb,' + ah + ' 86%,#fff)', lumOf(ah) > .4 ? '#1c1c1e' : '#fff']; }
    if (S.sel === 'custom' && hexOk(S.selHex)) { var sh = S.selHex; sl = ['Custom', sh, 'color-mix(in srgb,' + sh + ' 42%,#1c1c1e)', lumOf(sh) > .35 ? '#1c1c1e' : '#fff', '#fff']; }
    var a = dark ? ac[3] : ac[1];
    r.style.setProperty('--rowsel', dark ? sl[2] : sl[1]); r.style.setProperty('--rowsel-ink', dark ? sl[4] : sl[3]);
    /* link colour follows the highlight colour: a readable tone of it */
    r.style.setProperty('--link', S.sel === 'custom' || !NA.SELS[S.sel] || S.sel !== 'gray' ? (dark ? sl[1] : sl[2]) : (dark ? '#d1d1d6' : '#48484a'));
    r.style.setProperty('--accent', dark ? ac[3] : ac[1]); r.style.setProperty('--accent-ink', dark ? ac[4] : ac[2]);
    r.style.setProperty('--sel', 'color-mix(in srgb,' + a + ' 18%,transparent)'); r.style.setProperty('--on-accent', ac[5]);
  };
  if (mq) { var onMq = function () { if (NA.S.theme === 'system') NA.applySettings(); }; if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq); }

  /* ---------- toast ---------- */
  var toastT = 0;
  NA.toast = function (msg, action) {
    var t = $('#toast'); if (!t) return;
    t.innerHTML = '<span>' + NA.esc(msg) + '</span>' + (action ? '<button type="button" id="toastAct">' + NA.esc(action.label) + '</button>' : '');
    t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, action ? 6000 : 2600);
    if (action) { var b = $('#toastAct'); b.onclick = function () { t.classList.remove('on'); action.fn(); }; }
  };
})();
