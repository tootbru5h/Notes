/* Offline support: keeps a copy of the app on this device.
   Online: the newest files are used (falls back to the saved copy if the network is slow or gone).
   Offline: the saved copy opens the app. Notes themselves live in the browser database, not here. */
const V = 'notes-app-v173';
const FILES = [
 "./",
 "index.html",
 "app.css",
 "manifest.webmanifest",
 "favicon.ico",
 "icons/icon-192.png",
 "icons/apple-touch-icon.png",
 "icons/favicon-32.png",
 "swipe-row.css",
 "js/attach.js",
 "js/backup.js",
 "js/cloud.js",
 "js/colorpicker.js",
 "js/config.js",
 "js/core.js",
 "js/draw.js",
 "js/editor.js",
 "js/find.js",
 "js/lg.js",
 "js/mag.js",
 "js/swipe.js",
 "js/sync.js",
 "js/ui.js",
 "js/viewport.js",
 "js/vendor/LICENSE-liquidglass.txt",
 "js/vendor/LICENSE-supabase-js.txt",
 "js/vendor/liquid-glass.js",
 "js/vendor/supabase.js"
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return Promise.all(FILES.map(function (f) { return c.add(new Request(f, { cache: 'reload' })).catch(function () { }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
function timeout(ms) { return new Promise(function (_, rej) { setTimeout(function () { rej(new Error('slow')); }, ms); }); }
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin === self.location.origin) {
    e.respondWith((async function () {
      var cache = await caches.open(V);
      try {
        var res = await Promise.race([fetch(req, { cache: 'no-cache' }), timeout(4000)]);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        var hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
        if (hit) return hit;
        return fetch(req);
      }
    })());
  } else if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith((async function () {
      var cache = await caches.open(V), hit = await cache.match(req);
      var net = fetch(req).then(function (res) { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(function () { return hit; });
      return hit || net;
    })());
  }
});
