/* خدمة التطبيق — تفتح من غير نت، وتخلي التطبيق يتثبت على الشاشة الرئيسية.
   مهم: ملفات التطبيق نفسها (app.html/app.js/admin.js/supa.js/chatbot.js) بتتجاب من الشبكة الأول
   والكاش بديل بس لو مفيش نت — عشان أي تحديث يوصل فورًا ومايفضلش الجهاز على بيلد قديم.
*/
const VERSION = 'abuali-shop-v2';
const BUILD = '2026-12-20-aa5';
const SHELL = ['./app.html', './admin-app.html', './driver.html', './manifest.webmanifest', './manifest-admin.webmanifest', './manifest-driver.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './chatbot.js', './admin.js', './supa.js', './app.js', './update.js'];
const SHELL_PATHS = new Set(SHELL.map((p) => new URL(p, self.location).pathname));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

/* نسأل كل صفحة مفتوحة: إنت على أنهي بيلد؟
   اللي يرد بالبيلد الحالي → سليم، مايلمسوش. اللي يرد ببيلد تاني أو ميردّش خالص
   (كود قديم مفيهوش الرد ده) → بنعمله reload عشان ياخد النسخة الجديدة. */
function clientBuild(c) {
  return new Promise((res) => {
    const ch = new MessageChannel();
    const t = setTimeout(() => res(null), 800);
    ch.port1.onmessage = (m) => {
      clearTimeout(t);
      res((m.data && m.data.type === 'BUILD' && typeof m.data.build === 'string') ? m.data.build : null);
    };
    try { c.postMessage({ type: 'BUILD?' }, [ch.port2]); } catch (err) { clearTimeout(t); res(null); }
  });
}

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
  /* version.json لازم يتجاب من الشبكة دايمًا — لو اتكاش التطبيق مش هيشوف التحديث */
  if (url.pathname.endsWith('/version.json')) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => new Response('{}', { headers: { 'Content-Type': 'application/json' } })));
    return;
  }
  const isAppPage = req.mode === 'navigate' && /\/(app|admin-app|driver)\.html$/.test(url.pathname);
  if (isShellFile || isAppPage) {
    const m = url.pathname.match(/\/(app|admin-app|driver)\.html$/);
    e.respondWith(netFirst(req, m ? './' + m[1] + '.html' : url.pathname));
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
