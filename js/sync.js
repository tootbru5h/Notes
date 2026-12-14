/* Sync: keeps notes, folders and attachments the same on every device through the artifact database.
   Local storage stays the source the app reads from. Changes are copied to the database after a short pause,
   and changes from other devices are merged in (newest edit of a note wins). Without the database it does nothing. */
(function () {
  'use strict';
  var NA = window.NA; if (!NA) return;
  var S = NA.sync = { state: 'off', last: 0, msg: '', skipped: 0 };
  var db = null, sigs = {}, revs = {}, applying = false, reconciled = false, ready = false;
  var q = [], queued = {}, running = false, flushT = 0, pendingRemote = null;
  var META_REV = 0, metaSig = '', metaKnown = false, metaDirty = false, blobSeen = {}, pulling = {}, blobsRec = false;
  var MAX_DOC = 240000, CHUNK = 150000, MAX_BLOB = 9 * 1048576;
  var STRIP = { title: 1, snip: 1, text: 1, atts: 1, rev: 1 };

  function emit() { try { document.dispatchEvent(new CustomEvent('na-sync')); } catch (e) { } }
  function set(state, msg) { S.state = state; S.msg = msg || ''; emit(); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function payload(n) { var p = {}; Object.keys(n).forEach(function (k) { if (!STRIP[k]) p[k] = n[k]; }); return p; }
  function sigOf(n) { return JSON.stringify(payload(n)); }
  S.text = function () {
    if (S.state === 'off') return 'Off';
    if (S.state === 'signin') return 'Not signed in';
    if (S.state === 'wait') return 'Connecting';
    if (S.state === 'error') return 'Problem: ' + S.msg;
    var t = S.last ? new Date(S.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    return (S.state === 'busy' ? 'Syncing' : 'On' + (t ? ', synced ' + t : '')) + (S.skipped ? ', ' + S.skipped + ' too large to sync' : '');
  };

  /* ---------- hooks called by storage ---------- */
  S.onSet = function (store, key, val) {
    if (!ready && !(store === 'notes')) return;
    if (store === 'notes') {
      var sg = sigOf(val), had = sigs[key];
      if (applying) { val.rev = revs[key] || val.rev || 0; sigs[key] = sg; return; }
      if (sg !== had) { sigs[key] = sg; revs[key] = (val.seed && had == null && val.updated === val.created) ? 1 : Date.now(); if (ready) enqueue('n:' + key); }
      val.rev = revs[key] || val.rev || 0;
    } else if (store === 'kv' && (key === 'folders' || key === 'ficons')) {
      if (!applying) { if (metaKnown) enqueue('meta'); else metaDirty = true; }
    } else if (store === 'blobs') {
      if (!applying && ready) enqueue('b:' + key);
    }
  };
  S.onDel = function (store, key) {
    if (store === 'notes' && !applying) { sigs[key] = null; revs[key] = Date.now(); if (ready) enqueue('n:' + key); }
  };

  function enqueue(job) {
    if (queued[job]) return; queued[job] = 1; q.push(job);
    clearTimeout(flushT); flushT = setTimeout(run, job === 'meta' ? 600 : 1200);
  }

  /* ---------- push ---------- */
  async function write(ref, data) {
    for (var i = 0; i < 2; i++) {
      try { await ref.set(data); return true; }
      catch (e) {
        var c = e && e.code;
        if (c === 'unavailable' || c === 'resource_exhausted') { await sleep(1500 + Math.random() * 1500); continue; }
        if (c === 'quota_exceeded') { set('error', 'the database is full'); return false; }
        if (c === 'invalid_argument') return 'skip';
        set('error', c || 'could not save'); return false;
      }
    }
    set('error', 'could not reach the database'); return false;
  }
  async function pushNote(id) {
    var n = await NA.get('notes', id), ref = db.collection('notes').doc(id);
    if (!n) { return write(ref, { id: id, gone: true, rev: revs[id] || Date.now() }); }
    var p = payload(n); p.rev = revs[id] || n.rev || n.updated || 0;
    if (JSON.stringify(p).length > MAX_DOC) { S.skipped++; return true; }
    var r = await write(ref, p); if (r === 'skip') { S.skipped++; return true; } return r;
  }
  async function pushMeta() {
    var f = await NA.get('kv', 'folders'), ic = await NA.get('kv', 'ficons');
    var sg = JSON.stringify([f, ic]); if (sg === metaSig) return true;
    META_REV = Date.now();
    var ok = await write(db.doc('meta/folders'), { folders: f || [], ficons: ic || {}, rev: META_REV });
    if (ok === true) { metaSig = sg; NA.set('kv', 'syncrev', META_REV); }
    return ok;
  }
  function readB64(blob) {
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { var s = String(fr.result); res(s.slice(s.indexOf(',') + 1)); }; fr.onerror = rej; fr.readAsDataURL(blob); });
  }
  function chunks(s) { var o = []; for (var i = 0; i < s.length; i += CHUNK) o.push(s.slice(i, i + CHUNK)); return o; }
  async function pushBlob(aid) {
    var r = await NA.get('blobs', aid); if (!r || !r.blob) return true;
    if (blobSeen[aid]) return true;
    if (r.blob.size > MAX_BLOB) { S.skipped++; return true; }
    var b = chunks(await readB64(r.blob)), t = r.thumb ? chunks(await readB64(r.thumb)) : [];
    for (var i = 0; i < b.length; i++) { var x = await write(db.collection('bchunks').doc(aid + '~b' + i), { d: b[i] }); if (x !== true) return x === 'skip' ? true : x; await sleep(80); }
    for (var j = 0; j < t.length; j++) { var y = await write(db.collection('bchunks').doc(aid + '~t' + j), { d: t[j] }); if (y !== true) return y === 'skip' ? true : y; await sleep(80); }
    var meta = { name: r.name || '', type: r.type || '', size: r.size || 0, w: r.w || 0, h: r.h || 0, pages: r.pages || 0, note: r.note || null, nb: b.length, nt: t.length, bt: r.blob.type || r.type || '', tt: r.thumb ? (r.thumb.type || 'image/jpeg') : '', rev: Date.now() };
    var z = await write(db.collection('blobs').doc(aid), meta);
    if (z === true) blobSeen[aid] = 1;
    return z === 'skip' ? true : z;
  }
  async function run() {
    if (running || !db) return; running = true; set('busy');
    try {
      while (q.length) {
        var job = q.shift(); delete queued[job];
        var ok = job === 'meta' ? await pushMeta() : job.charAt(0) === 'n' ? await pushNote(job.slice(2)) : await pushBlob(job.slice(2));
        if (ok !== true) { /* retry later */ if (S.state === 'error') { q.unshift(job); queued[job] = 1; running = false; clearTimeout(flushT); flushT = setTimeout(run, 30000); return; } }
        await sleep(100);
      }
      S.last = Date.now(); set('on');
    } catch (e) { set('error', 'sync stopped'); }
    running = false;
    if (q.length) { clearTimeout(flushT); flushT = setTimeout(run, 500); }
  }

  /* ---------- pull ---------- */
  var lastInput = 0;
  document.addEventListener('input', function (e) { if (e.target && e.target.closest && e.target.closest('#ed')) lastInput = Date.now(); }, true);
  function editing() { var a = document.activeElement; return !!(a && a.closest && a.closest('#ed')) && Date.now() - lastInput < 8000; }
  function applyNow(msg) {
    if (!NA.applyRemote) return;
    applying = true;
    try { NA.applyRemote(msg); } finally { applying = false; }
  }
  function onNotes(snap) {
    var up = [], gone = [];
    snap.docs.forEach(function (d) {
      var x = d.data(); if (!x) return; var id = d.id, mine = revs[id] || 0;
      if ((x.rev || 0) <= mine) return;
      if (x.gone) { revs[id] = x.rev; sigs[id] = null; gone.push(id); return; }
      var n = {}; Object.keys(x).forEach(function (k) { n[k] = x[k]; }); n.id = id; up.push(n);
    });
    if (!reconciled && !snap.metadata.fromCache) { reconciled = true; reconcile(snap); }
    if (up.length || gone.length) {
      if (editing()) { pendingRemote = pendingRemote || { notes: [], gone: [] }; pendingRemote.notes = pendingRemote.notes.concat(up); pendingRemote.gone = pendingRemote.gone.concat(gone); return; }
      up.forEach(function (n) { revs[n.id] = n.rev; });
      applyNow({ notes: up, gone: gone }); S.last = Date.now(); emit();
    }
  }
  async function reconcile(snap) {
    var remote = {}; snap.docs.forEach(function (d) { remote[d.id] = (d.data() || {}).rev || 0; });
    var local = await NA.getAll('notes');
    local.forEach(function (n) {
      if (!n || !n.id) return;
      if (revs[n.id] == null) revs[n.id] = n.rev || n.updated || 0;
      if (sigs[n.id] == null) sigs[n.id] = sigOf(n);
      if (!(n.id in remote) || revs[n.id] > remote[n.id]) enqueue('n:' + n.id);
    });
    Object.keys(sigs).forEach(function (id) { if (sigs[id] === null && id in remote) enqueue('n:' + id); });
    ready = true; run();
  }
  function flushPending() {
    if (!pendingRemote || editing()) return;
    var m = pendingRemote; pendingRemote = null;
    m.notes.forEach(function (n) { if ((revs[n.id] || 0) < (n.rev || 0)) revs[n.id] = n.rev; });
    applyNow(m);
  }
  async function onMeta(snap) {
    if (!snap.exists) { metaKnown = true; metaDirty = false; enqueue('meta'); return; }
    var x = snap.data() || {}, mine = (await NA.get('kv', 'syncrev')) || 0;
    var f = await NA.get('kv', 'folders'), ic = await NA.get('kv', 'ficons');
    if (!mine) { // first time on this device: join both lists
      var byId = {}; (x.folders || []).forEach(function (a) { byId[a.id] = a; }); (f || []).forEach(function (a) { if (!byId[a.id]) byId[a.id] = a; });
      var merged = Object.keys(byId).map(function (k) { return byId[k]; }), icons = Object.assign({}, x.ficons || {}, ic || {});
      applyNow({ folders: merged, ficons: icons }); await NA.set('kv', 'syncrev', x.rev || 1); metaSig = ''; metaKnown = true; metaDirty = false; enqueue('meta'); return;
    }
    if ((x.rev || 0) > mine && JSON.stringify([x.folders, x.ficons]) !== JSON.stringify([f, ic])) {
      applyNow({ folders: x.folders || [], ficons: x.ficons || {} }); await NA.set('kv', 'syncrev', x.rev);
    }
    metaSig = JSON.stringify([x.folders || [], x.ficons || {}]); metaKnown = true;
    if (metaDirty) { metaDirty = false; enqueue('meta'); }
  }

  /* ---------- attachments from other devices ---------- */
  async function pullBlob(aid, m) {
    if (pulling[aid]) return; pulling[aid] = 1;
    try {
      async function join(tag, n, type) {
        var parts = [];
        for (var i = 0; i < n; i++) { var d = await db.collection('bchunks').doc(aid + '~' + tag + i).get(); if (!d.exists) throw new Error('missing'); parts.push(atob(d.data().d)); }
        var s = parts.join(''), a = new Uint8Array(s.length); for (var k = 0; k < s.length; k++) a[k] = s.charCodeAt(k);
        return new Blob([a], { type: type });
      }
      var blob = await join('b', m.nb, m.bt || m.type), thumb = m.nt ? await join('t', m.nt, m.tt || 'image/jpeg') : undefined;
      var rec = { blob: blob, thumb: thumb, name: m.name, type: m.type, size: m.size, w: m.w, h: m.h, pages: m.pages, note: m.note };
      applying = true; var pr; try { pr = NA.set('blobs', aid, rec); } finally { applying = false; } await pr;
      blobSeen[aid] = 1; applyNow({ redraw: true });
    } catch (e) { delete pulling[aid]; return; }
  }
  async function onBlobs(snap) {
    if (!blobsRec && !snap.metadata.fromCache) {
      blobsRec = true; var inDb = {}; snap.docs.forEach(function (d) { inDb[d.id] = 1; blobSeen[d.id] = blobSeen[d.id] || 0; });
      (await NA.keys('blobs')).forEach(function (k) { if (!inDb[k]) enqueue('b:' + k); else blobSeen[k] = 1; });
    }
    snap.docs.forEach(async function (d) {
      var m = d.data(); if (!m || blobSeen[d.id]) return;
      var have = await NA.get('blobs', d.id);
      if (have) { blobSeen[d.id] = 1; return; }
      pullBlob(d.id, m);
    });
  }

  /* ---------- start ---------- */
  async function start() {
    var inClaude = !!(window.claude && window.claude.use);
    if (!inClaude && !(NA.cloud && NA.cloud.enabled)) return;
    var d = null;
    if (inClaude) { set('wait'); try { d = await window.claude.use('db'); } catch (e) { d = null; } }
    else { set('signin'); d = await NA.cloud.db(); set('wait'); }
    if (!d) { set('off'); return; }
    db = d;
    var t0 = 0; for (; !window.NA_READY && t0 < 100; t0++) await sleep(100);
    (await NA.getAll('notes')).forEach(function (n) { if (n && n.id) { revs[n.id] = n.rev || n.updated || 0; sigs[n.id] = sigOf(n); } });
    var fail = function (e) { set('error', (e && e.code) === 'revoked' ? 'access lost' : 'could not connect'); };
    var wd = setTimeout(function () { if (!reconciled && S.state !== 'error') set('wait'); }, 10000);
    db.doc('meta/folders').onSnapshot(function (s) { if (!s.metadata.fromCache || s.exists) onMeta(s); }, fail);
    db.collection('notes').onSnapshot(function (s) { clearTimeout(wd); onNotes(s); }, fail);
    db.collection('blobs').onSnapshot(onBlobs, fail);
    window.addEventListener('online', function () { clearTimeout(flushT); flushT = setTimeout(run, 400); });
    document.addEventListener('focusout', function () { setTimeout(flushPending, 300); });
    setInterval(flushPending, 3000);
    document.addEventListener('visibilitychange', function () { if (document.hidden) { clearTimeout(flushT); flushT = setTimeout(run, 50); } else flushPending(); });
  }
  NA.dbReady.then(function () { setTimeout(start, 300); });
})();
