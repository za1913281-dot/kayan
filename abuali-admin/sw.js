/* Service worker خاص بتطبيق الإدارة — مستقل تمامًا داخل فولدره */
const VERSION = 'abuali-admin-v1';
const BUILD = '2026-12-20-aa9';
const SHELL = ["./index.html", "./manifest.webmanifest", "./icon.svg", "./icon-admin-192.png", "./icon-admin-512.png", "./app.js", "./admin.js", "./supa.js", "./chatbot.js", "./update.js"];
const SHELL_PATHS = new Set(SHELL.map((p) => new URL(p, self.location).pathname));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
function netFirst(req, key) {
  return fetch(req, { cache: 'no-store' })
    .then((res) => { try { const c = res.clone(); caches.open(VERSION).then((k) => k.put(key, c)).catch(() => {}); } catch (err) {} return res; })
    .catch(() => caches.match(key, { ignoreSearch: true }).then((hit) => hit || caches.match(req, { ignoreSearch: true })));
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json')) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => new Response('{}', { headers: { 'Content-Type': 'application/json' } })));
    return;
  }
  if (req.mode === 'navigate') { e.respondWith(netFirst(req, './index.html')); return; }
  if (SHELL_PATHS.has(url.pathname)) { e.respondWith(netFirst(req, url.pathname)); return; }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    try { const c = res.clone(); caches.open(VERSION).then((k) => k.put(req, c)).catch(() => {}); } catch (err) {}
    return res;
  })));
});
self.addEventListener('message', (e) => { if (e && e.data && e.data.type === 'SKIP_WAITING') { try { self.skipWaiting(); } catch (err) {} } });
