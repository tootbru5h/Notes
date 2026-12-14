/* Cloud: sign-in, end-to-end encryption and the database adapter used by sync.js outside Claude.
   - Sign in with email and password (one account, created by the owner).
   - Notes are encrypted on this device (AES-GCM, key from a passphrase via PBKDF2) before they leave it.
   - The adapter offers the same small database API that sync.js already uses inside Claude. */
(function () {
  'use strict';
  var NA = window.NA; if (!NA) return;
  if (window.claude && window.claude.use) return; /* inside Claude the artifact database is used instead */
  var CFG = window.NOTES_CLOUD;
  if (!CFG || !CFG.url || !CFG.key || !window.supabase || !window.crypto || !crypto.subtle) return;

  var sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'notes-auth' } });
  var C = NA.cloud = { enabled: true, state: 'out', email: '' };
  var key = null, uid = null, booting = false, ready = false, resolveDb = null;
  var dbP = new Promise(function (r) { resolveDb = r; });
  C.db = function () { return dbP; };
  function emit() { try { document.dispatchEvent(new CustomEvent('na-sync')); } catch (e) { } }

  /* ---------- crypto ---------- */
  function b64e(u8) { var s = '', i = 0; for (; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function b64d(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  async function derive(pass, salt) {
    var km = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pass).normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 600000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function enc(str) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(str)));
    var o = new Uint8Array(12 + ct.length); o.set(iv, 0); o.set(ct, 12); return b64e(o);
  }
  async function dec(s) {
    var u = b64d(s);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, key, u.subarray(12)));
  }

  /* the unlocked key is remembered on this device (as a key object that cannot be read out) so the passphrase is asked once */
  function kdb() {
    return new Promise(function (res) {
      try { var r = indexedDB.open('notes-keys-v1', 1); r.onupgradeneeded = function () { r.result.createObjectStore('k'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; } catch (e) { res(null); }
    });
  }
  async function keyGet() { var d = await kdb(); if (!d) return null; return new Promise(function (res) { try { var q = d.transaction('k').objectStore('k').get('main'); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; } catch (e) { res(null); } }); }
  async function keySet(v) { var d = await kdb(); if (!d) return; return new Promise(function (res) { try { var t = d.transaction('k', 'readwrite'); t.objectStore('k').put(v, 'main'); t.oncomplete = t.onerror = t.onabort = function () { res(); }; } catch (e) { res(); } }); }
  async function keyDel() { var d = await kdb(); if (!d) return; return new Promise(function (res) { try { var t = d.transaction('k', 'readwrite'); t.objectStore('k').delete('main'); t.oncomplete = t.onerror = t.onabort = function () { res(); }; } catch (e) { res(); } }); }

  /* ---------- sign-in screens ---------- */
  var css = document.createElement('style');
  css.textContent =
    '.cg{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.38);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);font:16px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,sans-serif}' +
    '.cg .cgc{width:min(100%,380px);box-sizing:border-box;padding:24px;border-radius:20px;background:#fff;color:#1c1c1e;box-shadow:0 20px 60px rgba(0,0,0,.3)}' +
    '@media(prefers-color-scheme:dark){.cg .cgc{background:#2c2c2e;color:#f2f2f7}.cg input{background:#1c1c1e;color:#f2f2f7;border-color:#48484a}.cg .cgs{color:#aeaeb2}}' +
    '.cg h2{margin:0 0 6px;font-size:21px;font-weight:650}.cg p{margin:0 0 16px}.cg .cgs{color:#6e6e73;font-size:14px}' +
    '.cg label{display:block;margin:0 0 10px;font-size:13px;color:#6e6e73}' +
    '.cg input{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:11px 12px;font:16px inherit;border:1px solid #d1d1d6;border-radius:12px;background:#fff;color:#1c1c1e;outline:none}' +
    '.cg input:focus{border-color:var(--accent,#e0a800)}' +
    '.cg button.cgb{width:100%;margin-top:6px;padding:12px;border:0;border-radius:12px;font:600 16px inherit;background:var(--accent,#e0a800);color:var(--accent-ink,#1c1c1e);cursor:pointer}' +
    '.cg button.cgb[disabled]{opacity:.55}.cg .cge{min-height:20px;margin:2px 0 6px;color:#d70015;font-size:14px}' +
    '.cg a.cgl{display:block;margin-top:12px;text-align:center;font-size:14px;color:#6e6e73;cursor:pointer;text-decoration:underline}';
  document.head.appendChild(css);

  var overlay = null;
  function hide() { if (overlay) { overlay.remove(); overlay = null; } }
  /* shows one form and resolves with its values; rejects when the person closes it */
  function form(o) {
    return new Promise(function (resolve, reject) {
      hide();
      overlay = document.createElement('div'); overlay.className = 'cg';
      var f = o.fields.map(function (x) { return '<label>' + NA.esc(x.label) + '<input name="' + x.name + '" type="' + (x.type || 'text') + '" autocomplete="' + (x.ac || 'off') + '"' + (x.inputmode ? ' inputmode="' + x.inputmode + '"' : '') + ' required autocapitalize="none" autocorrect="off" spellcheck="false"></label>'; }).join('');
      overlay.innerHTML = '<form class="cgc" novalidate><h2>' + NA.esc(o.title) + '</h2><p class="cgs">' + NA.esc(o.text) + '</p>' + f + '<div class="cge" role="alert">' + NA.esc(o.error || '') + '</div><button class="cgb" type="submit">' + NA.esc(o.button) + '</button><a class="cgl" role="button" tabindex="0">Not now, use without sync</a></form>';
      document.body.appendChild(overlay);
      var fm = overlay.querySelector('form'), er = overlay.querySelector('.cge'), bt = overlay.querySelector('.cgb');
      var first = overlay.querySelector('input'); if (first) setTimeout(function () { try { first.focus(); } catch (e) { } }, 50);
      var skip = overlay.querySelector('.cgl'); skip.onclick = function () { hide(); reject(new Error('dismissed')); };
      fm.addEventListener('submit', function (e) {
        e.preventDefault();
        var v = {}; o.fields.forEach(function (x) { v[x.name] = fm.elements[x.name].value; });
        for (var i = 0; i < o.fields.length; i++) if (!v[o.fields[i].name]) { er.textContent = 'Please fill in every field.'; return; }
        if (o.check) { var m = o.check(v); if (m) { er.textContent = m; return; } }
        bt.disabled = true; bt.textContent = o.busy || 'Working...'; er.textContent = '';
        resolve({ values: v, done: function (msg) { if (!overlay) return; bt.disabled = false; bt.textContent = o.button; er.textContent = msg || ''; } });
      });
    });
  }

  /* ---------- sign in and unlock ---------- */
  function friendly(e) {
    var m = (e && e.message) || '';
    if (/invalid login/i.test(m)) return 'That email and password do not match.';
    if (/fetch|network/i.test(m)) return 'Could not reach the server. Check your connection.';
    return m || 'Could not sign in.';
  }
  async function signInFlow() {
    var err = '';
    for (; ;) {
      var r = await form({ title: 'Sign in to sync', text: 'Sign in once on each device. Your notes stay private to your account.', button: 'Sign in', busy: 'Signing in...', error: err, fields: [{ name: 'email', label: 'Email', type: 'email', ac: 'username', inputmode: 'email' }, { name: 'password', label: 'Password', type: 'password', ac: 'current-password' }] });
      var x = await sb.auth.signInWithPassword({ email: r.values.email.trim(), password: r.values.password });
      if (x.error) { err = friendly(x.error); continue; }
      return;
    }
  }
  async function fetchKeyRow() {
    var r = await sb.from('docs').select('data').eq('kind', 'meta').eq('id', 'key').maybeSingle();
    if (r.error) throw r.error;
    return r.data ? JSON.parse(r.data.data) : null;
  }
  async function unlock() {
    var row = null, cached = await keyGet();
    try { row = await fetchKeyRow(); }
    catch (e) { if (cached && cached.uid === uid) { key = cached.key; return; } throw e; }
    if (row && cached && cached.uid === uid && cached.salt === row.salt) {
      key = cached.key; try { if (await dec(row.check) === 'notes-ok') return; } catch (e) { } key = null;
    }
    var err = '';
    for (; ;) {
      var create = !row;
      var r = await form({
        title: create ? 'Choose an encryption passphrase' : 'Enter your passphrase',
        text: create ? 'Your notes are scrambled on this device before they are uploaded, so only your passphrase can read them. If you forget it, your notes cannot be recovered. Save it in your password manager.' : 'Your notes are encrypted. Enter your passphrase once on this device.',
        button: create ? 'Create passphrase' : 'Unlock', busy: create ? 'Setting up...' : 'Unlocking...', error: err,
        fields: create ? [{ name: 'p1', label: 'Passphrase', type: 'password', ac: 'new-password' }, { name: 'p2', label: 'Repeat passphrase', type: 'password', ac: 'new-password' }] : [{ name: 'p1', label: 'Passphrase', type: 'password', ac: 'current-password' }],
        check: create ? function (v) { if (v.p1 !== v.p2) return 'The two passphrases do not match.'; if (v.p1.length < 8) return 'Use at least 8 characters.'; return ''; } : null
      });
      try {
        if (create) {
          var salt = crypto.getRandomValues(new Uint8Array(16)); key = await derive(r.values.p1, salt);
          var chk = await enc('notes-ok');
          var ins = await sb.from('docs').insert({ owner: uid, kind: 'meta', id: 'key', data: JSON.stringify({ v: 1, salt: b64e(salt), check: chk }) });
          if (ins.error) { if (ins.error.code === '23505') { row = await fetchKeyRow(); key = null; err = 'A passphrase was just created on another device. Enter it here.'; continue; } throw ins.error; }
          await keySet({ key: key, uid: uid, salt: b64e(salt) }); return;
        }
        key = await derive(r.values.p1, b64d(row.salt));
        var ok = false; try { ok = (await dec(row.check)) === 'notes-ok'; } catch (e) { ok = false; }
        if (ok) { await keySet({ key: key, uid: uid, salt: row.salt }); return; }
        key = null; err = 'That passphrase is not right.';
      } catch (e) { key = null; err = friendly(e); }
    }
  }
  async function boot() {
    if (booting || ready) return; booting = true; C.state = 'wait'; emit();
    try {
      var s = (await sb.auth.getSession()).data.session;
      if (!s) { await signInFlow(); s = (await sb.auth.getSession()).data.session; }
      uid = s.user.id; C.email = s.user.email || '';
      await unlock();
      hide(); ready = true; C.state = 'on'; resolveDb(makeDb()); emit();
    } catch (e) { hide(); C.state = 'out'; emit(); }
    booting = false;
  }
  C.open = boot;
  C.signOut = async function () { try { await sb.auth.signOut(); } catch (e) { } await keyDel(); location.reload(); };
  sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT' && ready) { keyDel().then(function () { location.reload(); }); } });

  /* ---------- database adapter (same small API that sync.js uses inside Claude) ---------- */
  var KIND = { notes: 'note', blobs: 'blob', bchunks: 'chunk', meta: 'meta' };
  function ex(e, status) {
    var x = new Error((e && e.message) || 'error'), c = e && e.code;
    x.code = c === '23514' ? 'invalid_argument' : (c === '42501' || c === 'PGRST301' || status === 401 || status === 403) ? 'revoked' : (!status || status >= 500 || /fetch|network|load failed/i.test(x.message)) ? 'unavailable' : 'error';
    return x;
  }
  async function decode(row) {
    var d;
    if (!row.data) d = { id: row.id, gone: !!row.gone, rev: row.rev };
    else { try { d = JSON.parse(await dec(row.data)); } catch (e) { return null; } }
    return { id: row.id, exists: true, data: function () { return d; } };
  }
  function makeDb() {
    function ref(kind, id) {
      return {
        set: async function (data) {
          var row = { owner: uid, kind: kind, id: id, rev: Math.floor(+data.rev || 0), gone: !!data.gone, data: await enc(JSON.stringify(data)), updated_at: new Date().toISOString() };
          var r = await sb.from('docs').upsert(row, { onConflict: 'owner,kind,id' });
          if (r.error) throw ex(r.error, r.status);
        },
        get: async function () {
          var r = await sb.from('docs').select('id,rev,gone,data').eq('kind', kind).eq('id', id).maybeSingle();
          if (r.error) throw ex(r.error, r.status);
          if (!r.data) return { exists: false, data: function () { return null; } };
          return (await decode(r.data)) || { exists: false, data: function () { return null; } };
        },
        onSnapshot: function (cb, errcb) { return listen(kind, id, cb, errcb); }
      };
    }
    return {
      collection: function (name) { var k = KIND[name] || name; return { doc: function (id) { return ref(k, id); }, onSnapshot: function (cb, errcb) { return listen(k, null, cb, errcb); } }; },
      doc: function (path) { var p = String(path).split('/'); return ref(KIND[p[0]] || p[0], p[1]); }
    };
  }

  /* reads everything of one kind once, then keeps up through realtime changes and a regular check (phones drop live connections when idle) */
  function listen(kind, onlyId, cb, errcb) {
    var stopped = false, last = '1970-01-01T00:00:00Z', first = true, ch = null, timer = 0, pulling = false;
    async function deliver(rows, firstPass) {
      var docs = [];
      for (var i = 0; i < rows.length; i++) { var d = await decode(rows[i]); if (d) docs.push(d); if (rows[i].updated_at > last) last = rows[i].updated_at; }
      if (onlyId) {
        var m = docs.filter(function (d) { return d.id === onlyId; })[0];
        if (m) cb({ exists: true, id: m.id, data: m.data, metadata: { fromCache: false } });
        else if (firstPass) cb({ exists: false, data: function () { return null; }, metadata: { fromCache: false } });
      } else if (docs.length || firstPass) cb({ docs: docs, metadata: { fromCache: false } });
    }
    async function pull() {
      if (stopped || pulling || !ready) return; pulling = true;
      try {
        var rows = [], from = 0, PAGE = 400;
        for (; ;) {
          var q = sb.from('docs').select('id,rev,gone,data,updated_at').eq('kind', kind).gte('updated_at', last).order('updated_at', { ascending: true }).range(from, from + PAGE - 1);
          if (onlyId) q = q.eq('id', onlyId);
          var r = await q; if (r.error) throw ex(r.error, r.status);
          rows = rows.concat(r.data); if (r.data.length < PAGE) break; from += PAGE;
        }
        var fp = first; first = false;
        if (fp || rows.length) await deliver(rows, fp);
      } catch (e) { if (first && errcb) errcb(e); }
      pulling = false;
    }
    ch = sb.channel('docs-' + kind + (onlyId ? '-' + onlyId : '') + '-' + Math.random().toString(36).slice(2, 7))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'kind=eq.' + kind }, function (p) {
        var r = p && p.new; if (!r || !r.id || (onlyId && r.id !== onlyId)) return;
        deliver([r], false).catch(function () { });
      }).subscribe();
    timer = setInterval(pull, 30000);
    var vis = function () { if (!document.hidden) pull(); };
    document.addEventListener('visibilitychange', vis); window.addEventListener('online', pull);
    pull();
    return function () { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', vis); window.removeEventListener('online', pull); try { sb.removeChannel(ch); } catch (e) { } };
  }

  C.text = function () { return C.state === 'on' ? 'Signed in as ' + C.email : C.state === 'wait' ? 'Signing in...' : 'Not signed in'; };
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#cloudIn, #cloudOut'); if (!b) return;
    if (b.id === 'cloudOut') C.signOut(); else C.open();
  });
  NA.dbReady.then(function () { setTimeout(boot, 200); });
})();
