/* Registers the offline copy of the app, and makes sure an old copy replaces itself. */
(function () {
  var run = (function () { var s = document.querySelector('script[src*="js/core.js"]'), m = s && /[?&]v=(\d+)/.exec(s.src); return m ? +m[1] : 0; })();
  window.NA_RUN = run;
  try { if (/[?&]u=\d+/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash); } catch (e) { }

  function latest() {
    return fetch('sw.js?x=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) { var m = /notes-app-v(\d+)/.exec(t); return m ? +m[1] : 0; });
  }
  /* throw away every saved copy and load the newest files */
  function hard() {
    var jobs = [];
    if (window.caches) jobs.push(caches.keys().then(function (k) { return Promise.all(k.map(function (n) { return caches.delete(n); })); }));
    if ('serviceWorker' in navigator) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
    return Promise.all(jobs).catch(function () { }).then(function () { location.replace(location.pathname + '?u=' + Date.now()); });
  }
  window.NA_hardReload = hard; window.NA_latest = latest;
  function check() {
    if (!navigator.onLine) return;
    latest().then(function (v) {
      if (!v || !run || v <= run) return;
      var k = 'na-upd-' + v; try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch (e) { }
      hard();
    }).catch(function () { });
  }
  window.addEventListener('load', check);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });

  if (!('serviceWorker' in navigator)) return;
  var ok = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!ok) return;
  var had = !!navigator.serviceWorker.controller, reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', function () { if (had && !reloaded) { reloaded = true; location.reload(); } });
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(function () { }); });
})();
