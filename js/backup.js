/* Backup: export all notes, folders and attachments to one JSON file, and import such a file again.
   Import merges: notes already here are replaced only when the file's copy was edited more recently. */
(function () {
  'use strict';
  var NA = window.NA; if (!NA) return;
  var FORMAT = 'notes-backup', VERSION = 1;

  function isBlob(v) { return typeof Blob !== 'undefined' && v instanceof Blob; }
  function toData(b) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; r.readAsDataURL(b); });
  }
  async function enc(v) {
    if (isBlob(v)) return { __blob: 1, type: v.type, data: await toData(v) };
    if (Array.isArray(v)) { var a = []; for (var i = 0; i < v.length; i++) a.push(await enc(v[i])); return a; }
    if (v && typeof v === 'object') { var o = {}; for (var k in v) o[k] = await enc(v[k]); return o; }
    return v;
  }
  async function dec(v) {
    if (v && typeof v === 'object' && v.__blob) { var r = await fetch(v.data); var b = await r.blob(); return v.type && b.type !== v.type ? new Blob([b], { type: v.type }) : b; }
    if (Array.isArray(v)) { var a = []; for (var i = 0; i < v.length; i++) a.push(await dec(v[i])); return a; }
    if (v && typeof v === 'object') { var o = {}; for (var k in v) o[k] = await dec(v[k]); return o; }
    return v;
  }

  function note(msg) { var el = document.getElementById('bkMsg'); if (el) el.textContent = msg; }

  async function exportAll() {
    note('Preparing...');
    try {
      await NA.dbReady;
      var out = { format: FORMAT, version: VERSION, exported: new Date().toISOString(), kv: {}, notes: [], blobs: {} };
      var kvKeys = ['folders', 'ficons'];
      for (var i = 0; i < kvKeys.length; i++) { var v = await NA.get('kv', kvKeys[i]); if (v != null) out.kv[kvKeys[i]] = v; }
      out.notes = (await NA.getAll('notes')).filter(function (n) { return n && n.id; });
      var ids = await NA.keys('blobs');
      for (var j = 0; j < ids.length; j++) { var rec = await NA.get('blobs', ids[j]); if (rec) out.blobs[ids[j]] = await enc(rec); }
      var json = JSON.stringify(out);
      var file = new Blob([json], { type: 'application/json' });
      var a = document.createElement('a');
      var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
      a.href = URL.createObjectURL(file);
      a.download = 'Notes backup ' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.json';
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      note(out.notes.length + ' notes saved to a file (' + (json.length / 1048576).toFixed(1) + ' MB).');
    } catch (e) { note('Export failed: ' + (e && e.message ? e.message : e)); }
  }

  async function importFile(f) {
    note('Reading file...');
    try {
      var data = JSON.parse(await f.text());
      if (!data || data.format !== FORMAT || !Array.isArray(data.notes)) { note('That file is not a Notes backup.'); return; }
      await NA.dbReady;
      var have = {}; (await NA.getAll('notes')).forEach(function (n) { if (n && n.id) have[n.id] = n; });
      /* folders marked byName join an existing folder of the same name (under parentName when given) instead of making a copy */
      var fmap = {};
      var curF = (await NA.get('kv', 'folders')) || [], kvf2 = (data.kv && Array.isArray(data.kv.folders)) ? data.kv.folders : [];
      function byNm(nm, par) { nm = (nm || '').toLowerCase(); var all = curF.filter(function (f) { return (f.name || '').toLowerCase() === nm; }); if (!all.length) return null; if (par) { var pm = all.filter(function (f) { var pf = curF.filter(function (q) { return q.id === f.parent; })[0]; return pf && (pf.name || '').toLowerCase() === par.toLowerCase(); })[0]; if (pm) return pm; } return all[0]; }
      kvf2.forEach(function (x) {
        if (!x || !x.byName) return;
        var hit = byNm(x.name, x.parentName);
        if (hit) { fmap[x.id] = hit.id; }
        else { var np = x.parentName ? byNm(x.parentName, null) : null; var nf = { id: x.id, name: x.name }; if (np) nf.parent = np.id; curF.push(nf); fmap[x.id] = x.id; }
      });
      if (Object.keys(fmap).length) { await NA.set('kv', 'folders', curF); }
      var added = 0, updated = 0, skipped = 0;
      for (var i = 0; i < data.notes.length; i++) {
        var n = data.notes[i]; if (!n || !n.id) continue;
        if (n.folder && fmap[n.folder]) n.folder = fmap[n.folder];
        var mine = have[n.id];
        if (mine && (mine.updated || 0) >= (n.updated || 0)) { skipped++; continue; }
        await NA.set('notes', n.id, n); if (mine) updated++; else added++;
      }
      var bl = data.blobs || {}, bk = Object.keys(bl), existing = {}; (await NA.keys('blobs')).forEach(function (k) { existing[k] = 1; });
      for (var j = 0; j < bk.length; j++) { if (existing[bk[j]]) continue; await NA.set('blobs', bk[j], await dec(bl[bk[j]])); }
      var kv = data.kv || {};
      if (Array.isArray(kv.folders)) {
        var cur = (await NA.get('kv', 'folders')) || [], ids = {}; cur.forEach(function (x) { ids[x.id] = 1; });
        kv.folders.forEach(function (x) { if (x && x.id && !x.byName && !ids[x.id]) cur.push(x); });
        await NA.set('kv', 'folders', cur);
      }
      if (kv.ficons && typeof kv.ficons === 'object') { var fi = (await NA.get('kv', 'ficons')) || {}; for (var k in kv.ficons) if (!(k in fi)) fi[k] = kv.ficons[k]; await NA.set('kv', 'ficons', fi); }
      note('Imported ' + added + ' new, ' + updated + ' updated, ' + skipped + ' unchanged. Reloading...');
      setTimeout(function () { location.reload(); }, 900);
    } catch (e) { note('Import failed: ' + (e && e.message ? e.message : e)); }
  }

  var input = document.createElement('input');
  input.type = 'file'; input.accept = 'application/json,.json'; input.style.display = 'none';
  input.addEventListener('change', function () { var f = input.files && input.files[0]; input.value = ''; if (f) importFile(f); });
  document.body.appendChild(input);

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#bkExp, #bkImp'); if (!b) return;
    if (b.id === 'bkExp') exportAll(); else input.click();
  });

  NA.backup = { exportAll: exportAll, importFile: importFile };
})();
