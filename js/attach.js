/* Attachments: images and PDFs. Stored as blobs in IndexedDB, referenced from the note HTML by id. */
(function () {
  'use strict';
  var NA = window.NA, $ = NA.$, esc = NA.esc;
  var urls = {}, pdfjs = null, pdfjsP = null, MAXPX = 2400;

  function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  /* ---------- load pdf.js lazily ---------- */
  function loadPdf() {
    if (pdfjs) return Promise.resolve(pdfjs);
    if (pdfjsP) return pdfjsP;
    pdfjsP = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      s.onload = function () {
        var lib = window.pdfjsLib; if (!lib) { rej(new Error('pdf.js missing')); return; }
        try {
          var w = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob(['importScripts("' + w + '");'], { type: 'text/javascript' }));
        } catch (e) { }
        pdfjs = lib; res(lib);
      };
      s.onerror = function () { pdfjsP = null; rej(new Error('pdf.js failed to load')); };
      document.head.appendChild(s);
    });
    return pdfjsP;
  }

  /* ---------- records and urls ---------- */
  function rec(aid) { return NA.get('blobs', aid); }
  function urlFor(aid, blob) {
    if (urls[aid]) return urls[aid];
    return (urls[aid] = URL.createObjectURL(blob));
  }
  function thumbUrl(aid, blob) { var k = aid + ':t'; if (urls[k]) return urls[k]; return (urls[k] = URL.createObjectURL(blob)); }

  /* ---------- thumbnails ---------- */
  function imgFromBlob(blob) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(blob), im = new Image();
      im.onload = function () { res({ im: im, u: u }); };
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('bad image')); };
      im.src = u;
    });
  }
  function canvasBlob(c, type, q) { return new Promise(function (res) { c.toBlob(function (b) { res(b); }, type, q); }); }
  function scaleTo(im, w, h, max) {
    var k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c;
  }
  async function makeImage(file) {
    var r = await imgFromBlob(file), im = r.im, w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    var thumb = await canvasBlob(scaleTo(im, w, h, 520), 'image/jpeg', .82);
    var blob = file;
    /* very large photos are downscaled so the page stays fast; the original is kept when small enough */
    if (file.size > 12 * 1048576 || Math.max(w, h) > 6000) {
      var big = await canvasBlob(scaleTo(im, w, h, 4096), file.type === 'image/png' ? 'image/png' : 'image/jpeg', .9);
      if (big && big.size < file.size) blob = big;
    }
    URL.revokeObjectURL(r.u);
    return { blob: blob, thumb: thumb, w: w, h: h };
  }
  async function makePdf(file) {
    var out = { blob: file, thumb: null, w: 0, h: 0, pages: 0 };
    try {
      var lib = await loadPdf(), buf = await file.arrayBuffer(), doc = await lib.getDocument({ data: buf }).promise;
      out.pages = doc.numPages;
      var pg = await doc.getPage(1), vp0 = pg.getViewport({ scale: 1 }), sc = 320 / vp0.width, vp = pg.getViewport({ scale: sc });
      var c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      out.thumb = await canvasBlob(c, 'image/jpeg', .82); out.w = vp0.width; out.h = vp0.height;
      doc.destroy();
    } catch (e) { }
    return out;
  }

  /* ---------- importing ---------- */
  async function addFiles(files, range) {
    var list = Array.prototype.slice.call(files || []).filter(function (f) { return /^image\//.test(f.type) || f.type === 'application/pdf' || /\.pdf$/i.test(f.name); });
    if (!list.length) { NA.toast('Only images and PDFs can be added'); return; }
    if (!NA.noteOpen()) { if (NA.ui && NA.ui.newNote) NA.ui.newNote(); }
    NA.toast('Adding ' + (list.length > 1 ? list.length + ' files' : list[0].name));
    for (var i = 0; i < list.length; i++) {
      var f = list[i], isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name), aid = NA.uid('a');
      try {
        var r = isPdf ? await makePdf(f) : await makeImage(f);
        var ok = await NA.set('blobs', aid, { blob: r.blob, thumb: r.thumb, name: f.name || (isPdf ? 'Document.pdf' : 'Image'), type: isPdf ? 'application/pdf' : (r.blob.type || f.type), size: r.blob.size, w: r.w, h: r.h, pages: r.pages || 0, note: NA.curId ? NA.curId() : null });
        if (!ok) NA.toast('Storage is full or blocked, the file may not be kept');
        var el = document.createElement('div'); el.className = 'att';
        el.setAttribute('data-aid', aid); el.setAttribute('data-k', isPdf ? 'pdf' : 'img');
        if (!isPdf) { el.setAttribute('data-w', String(Math.round(Math.min(480, r.w || 480)))); el.setAttribute('data-ar', String(((r.w || 1) / (r.h || 1)).toFixed(4))); }
        NA.Editor.insertAtt(el, i === 0 ? range : null);
      } catch (e) { NA.toast('Could not read ' + (f.name || 'file')); }
    }
    NA.Editor.flush();
  }

  /* ---------- hydrate placeholders ---------- */
  function icon(n) { return '<svg class="ic" width="26" height="26"><use href="#i-' + n + '"/></svg>'; }
  async function build(el) {
    var aid = el.getAttribute('data-aid'), kind = el.getAttribute('data-k'), r = await rec(aid);
    el.contentEditable = 'false'; el.innerHTML = '';
    if (!r) { el.innerHTML = '<div class="pdfcard"><div class="pth">' + icon('image') + '</div><div class="pmeta"><div class="pn">Missing file</div><div class="ps">Not found on this device</div></div></div>'; return; }
    var x = '<button type="button" class="x" aria-label="Remove attachment">' + '<svg class="ic"><use href="#i-close"/></svg></button>';
    if (kind === 'pdf') {
      var t = r.thumb ? thumbUrl(aid, r.thumb) : '';
      el.innerHTML = '<div class="pdfcard" role="button" tabindex="0" aria-label="Open ' + esc(r.name) + '"><div class="pth"' + (t ? ' style="background-image:url(' + t + ')"' : '') + '>' + (t ? '' : icon('pdf')) + '</div><div class="pmeta"><div class="pn">' + esc(r.name) + '</div><div class="ps">PDF' + (r.pages ? ', ' + r.pages + (r.pages > 1 ? ' pages' : ' page') : '') + ', ' + fmtSize(r.size) + '</div></div>' + x + '</div>';
    } else {
      var w = parseFloat(el.getAttribute('data-w')) || 360, ar = parseFloat(el.getAttribute('data-ar')) || ((r.w || 1) / (r.h || 1));
      var u = r.thumb && w <= 500 ? thumbUrl(aid, r.thumb) : urlFor(aid, r.blob);
      el.innerHTML = '<div class="attbox" style="width:' + w + 'px;--ar:' + ar + '"><img alt="' + esc(r.name) + '" draggable="false" src="' + u + '"><span class="h tl"></span><span class="h tr"></span><span class="h bl"></span><span class="h br"></span>' + x + '</div>';
      /* swap to the full image once it is likely needed */
      if (u !== urls[aid]) { var im = el.querySelector('img'); NA.sleep && 0; setTimeout(function () { if (im.isConnected) { var full = urlFor(aid, r.blob), pre = new Image(); pre.onload = function () { if (im.isConnected) im.src = full; }; pre.src = full; } }, 400); }
    }
  }
  function hydrate(root) { Array.prototype.forEach.call((root || NA.Editor.el).querySelectorAll('.att'), function (el) { if (el.firstChild) return; if (el.getAttribute('data-k') === 'draw') { if (NA.draw) NA.draw.hydrate(el); return; } build(el); }); }

  /* ---------- editor interactions ---------- */
  var ed = NA.Editor.el;
  ed.addEventListener('click', function (e) {
    var att = e.target.closest && e.target.closest('.att'); if (!att) return;
    if (e.target.closest('.x')) {
      e.preventDefault(); NA.Editor.checkpoint();
      var nx = att.nextElementSibling; att.remove();
      if (!ed.children.length) ed.innerHTML = '<div><br></div>';
      NA.Editor.queue(); return;
    }
    if (e.target.closest('.h') || att.getAttribute('data-k') === 'draw') return;
    if (NA.Editor.isReorder()) return;
    if (att.querySelector('.h') && window.matchMedia('(hover:none)').matches && !att.classList.contains('pick')) {
      ed.querySelectorAll('.att.pick').forEach(function (x) { x.classList.remove('pick'); }); att.classList.add('pick'); return;
    }
    openPreview(att.getAttribute('data-aid'));
  });
  ed.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('.pdfcard')) { e.preventDefault(); var a = e.target.closest('.att'); if (a) openPreview(a.getAttribute('data-aid')); }
  });
  document.addEventListener('pointerdown', function (e) {
    if (e.target.closest && e.target.closest('.att.pick')) return;
    ed.querySelectorAll('.att.pick').forEach(function (x) { x.classList.remove('pick'); });
  }, true);
  /* corner resize */
  (function () {
    var rs = null;
    ed.addEventListener('pointerdown', function (e) {
      var h = e.target.closest && e.target.closest('.h'); if (!h) return;
      var box = h.closest('.attbox'), att = box.closest('.att'); e.preventDefault(); e.stopPropagation();
      var left = h.classList.contains('tl') || h.classList.contains('bl');
      rs = { box: box, att: att, x0: e.clientX, w0: box.getBoundingClientRect().width, left: left, id: e.pointerId, moved: false };
      try { h.setPointerCapture(e.pointerId); } catch (er) { }
      att.classList.add('act');
    });
    document.addEventListener('pointermove', function (e) {
      if (!rs || e.pointerId !== rs.id) return;
      if (!rs.moved) { rs.moved = true; NA.Editor.checkpoint(); }
      var dx = e.clientX - rs.x0, maxW = Math.max(80, ed.getBoundingClientRect().width), w = rs.w0 + (rs.left ? -dx : dx);
      w = Math.max(70, Math.min(maxW, w));
      rs.box.style.width = Math.round(w) + 'px'; rs.att.setAttribute('data-w', String(Math.round(w)));
    });
    function end(e) { if (!rs || (e && e.pointerId !== rs.id)) return; var m = rs.moved; rs.att.classList.remove('act'); rs = null; if (m) NA.Editor.queue(); }
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  })();

  /* ---------- preview overlay ---------- */
  var pv = $('#preview'), pvBody = $('#pvBody'), pvOpen = $('#pvOpen'), pvName = $('#pvName'), pvToken = 0, lastFocus = null;
  async function openPreview(aid) {
    var r = await rec(aid); if (!r) { NA.toast('File not found'); return; }
    var tok = ++pvToken; lastFocus = document.activeElement;
    pvName.textContent = r.name; pvBody.innerHTML = ''; var u = urlFor(aid, r.blob);
    pvOpen.href = u; pvOpen.setAttribute('download', '');
    pvOpen.removeAttribute('download');
    pv.hidden = false; void pv.offsetWidth; pv.classList.add('on');
    if (r.type === 'application/pdf') {
      pvBody.innerHTML = '<div class="pvmsg">Loading PDF</div>';
      try {
        var lib = await loadPdf(), doc = await lib.getDocument({ data: await r.blob.arrayBuffer() }).promise;
        if (tok !== pvToken) return; pvBody.innerHTML = '';
        var width = Math.min(pvBody.clientWidth - 24, 900), dpr = Math.min(2, window.devicePixelRatio || 1), holders = [];
        for (var i = 1; i <= doc.numPages; i++) { var c = document.createElement('canvas'); c.style.width = width + 'px'; c.style.aspectRatio = '1 / 1.3'; pvBody.appendChild(c); holders.push(c); }
        var io = new IntersectionObserver(function (es) {
          es.forEach(function (en) {
            if (!en.isIntersecting) return; var c = en.target; io.unobserve(c); var n = holders.indexOf(c) + 1;
            doc.getPage(n).then(function (pg) {
              if (tok !== pvToken) return; var v0 = pg.getViewport({ scale: 1 }), sc = width / v0.width * dpr, vp = pg.getViewport({ scale: sc });
              c.width = Math.round(vp.width); c.height = Math.round(vp.height); c.style.aspectRatio = v0.width + ' / ' + v0.height;
              pg.render({ canvasContext: c.getContext('2d'), viewport: vp });
            });
          });
        }, { root: pvBody, rootMargin: '600px 0px' });
        holders.forEach(function (c) { io.observe(c); });
        pv._io = io;
      } catch (e) { if (tok === pvToken) pvBody.innerHTML = '<div class="pvmsg">Could not show this PDF here. Use the open button to view it in your system viewer.</div>'; }
    } else {
      var im = document.createElement('img'); im.src = u; im.alt = r.name; pvBody.appendChild(im);
    }
    $('#pvClose').focus({ preventScroll: true });
  }
  function closePreview() {
    pvToken++; pv.classList.remove('on'); if (pv._io) { pv._io.disconnect(); pv._io = null; }
    setTimeout(function () { if (!pv.classList.contains('on')) { pv.hidden = true; pvBody.innerHTML = ''; } }, 480);
    if (lastFocus && lastFocus.focus && lastFocus !== document.body) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { } }
  }
  $('#pvClose').addEventListener('click', closePreview);
  pvBody.addEventListener('click', function (e) { if (e.target === pvBody) closePreview(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pv.classList.contains('on')) { e.preventDefault(); closePreview(); } });

  /* ---------- drag and drop, file picker ---------- */
  var veil = $('#dropveil'), dcount = 0;
  function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
  document.addEventListener('dragenter', function (e) { if (hasFiles(e)) { dcount++; veil.classList.add('on'); } });
  document.addEventListener('dragleave', function (e) { if (hasFiles(e)) { dcount = Math.max(0, dcount - 1); if (!dcount) veil.classList.remove('on'); } });
  document.addEventListener('dragover', function (e) { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return; e.preventDefault(); dcount = 0; veil.classList.remove('on');
    var rng = null;
    if (document.caretRangeFromPoint && ed.contains(document.elementFromPoint(e.clientX, e.clientY))) rng = document.caretRangeFromPoint(e.clientX, e.clientY);
    addFiles(e.dataTransfer.files, rng);
  });
  var inp = $('#file');
  $('#btnAttach').addEventListener('click', function () { inp.value = ''; inp.click(); });
  inp.addEventListener('change', function () { if (inp.files && inp.files.length) addFiles(inp.files); });

  NA.att = {
    hydrate: hydrate, addFiles: addFiles, preview: openPreview, rec: rec,
    thumb: async function (aid) { var r = await rec(aid); return r && r.thumb ? thumbUrl(aid, r.thumb) : null; },
    remove: function (aid) { NA.del('blobs', aid); [aid, aid + ':t'].forEach(function (k) { if (urls[k]) { URL.revokeObjectURL(urls[k]); delete urls[k]; } }); }
  };
})();
