/* خدمة التطبيق — تفتح من غير نت، وتخلي التطبيق يتثبت على الشاشة الرئيسية */
const VERSION = 'kayan-shop-v12';
const SHELL = ['./app.html', './manifest.webmanifest', './icon.svg', './chatbot.js', './admin.js', './supa.js'];
const SHELL_PATHS = new Set(SHELL.map((p) => new URL(p, self.location).pathname));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isShellNav = req.mode === 'navigate' && url.pathname.endsWith('/app.html');
  if (isShellNav) {
    e.respondWith(
      fetch(req).then((res) => { const c = res.clone(); caches.open(VERSION).then((k) => k.put('./app.html', c)).catch(() => {}); return res; })
        .catch(() => caches.match('./app.html'))
    );
    return;
  }
  if (req.mode === 'navigate') return;
  if (url.origin === self.location.origin && SHELL_PATHS.has(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const c = res.clone(); caches.open(VERSION).then((k) => k.put(req, c)).catch(() => {}); return res; })));
  }
});

self.addEventListener('message', (e) => {
  if (e && e.data && e.data.type === 'SKIP_WAITING') { try { self.skipWaiting(); } catch (err) {} }
});
