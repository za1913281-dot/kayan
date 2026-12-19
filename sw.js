/* خدمة التطبيق — تفتح من غير نت، وتخلي التطبيق يتثبت على الشاشة الرئيسية.
   مهم: ملفات التطبيق نفسها (app.html/app.js/admin.js/supa.js/chatbot.js) بتتجاب من الشبكة الأول
   والكاش بديل بس لو مفيش نت — عشان أي تحديث يوصل فورًا ومايفضلش الجهاز على بيلد قديم. */
const VERSION = 'kayan-shop-v14';
const BUILD = '2026-12-19';
const SHELL = ['./app.html', './manifest.webmanifest', './icon.svg', './chatbot.js', './admin.js', './supa.js', './app.js'];
const SHELL_PATHS = new Set(SHELL.map((p) => new URL(p, self.location).pathname));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function netFirst(req, key) {
  return fetch(req, { cache: 'no-store' })
    .then((res) => {
      try {
        const c = res.clone();
        caches.open(VERSION).then((k) => k.put(key, c)).catch(() => {});
      } catch (e) {}
      return res;
    })
    .catch(() => caches.match(key, { ignoreSearch: true }).then((hit) => hit || caches.match(req, { ignoreSearch: true })));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isShellFile = SHELL_PATHS.has(url.pathname);
  if (isShellFile || (req.mode === 'navigate' && url.pathname.endsWith('/app.html'))) {
    e.respondWith(netFirst(req, url.pathname.endsWith('/app.html') ? './app.html' : url.pathname));
    return;
  }
  if (req.mode === 'navigate') return;

  /* باقي الملفات (صور وأيقونات) — كاش الأول للسرعة */
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      try { const c = res.clone(); caches.open(VERSION).then((k) => k.put(req, c)).catch(() => {}); } catch (err) {}
      return res;
    }))
  );
});

self.addEventListener('message', (e) => {
  if (e && e.data && e.data.type === 'SKIP_WAITING') { try { self.skipWaiting(); } catch (err) {} }
  if (e && e.data && e.data.type === 'VERSION') {
    try { e.source.postMessage({ type: 'VERSION', version: VERSION, build: BUILD }); } catch (err) {}
  }
});
