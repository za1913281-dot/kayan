/* خدمة التطبيق — تفتح من غير نت، وتخلي التطبيق يتثبت على الشاشة الرئيسية.
   مهم: ملفات التطبيق نفسها (app.html/app.js/admin.js/supa.js/chatbot.js) بتتجاب من الشبكة الأول
   والكاش بديل بس لو مفيش نت — عشان أي تحديث يوصل فورًا ومايفضلش الجهاز على بيلد قديم.
   وكمان: أول ما نسخة جديدة تمسك السيطرة، أي صفحة مفتوحة على بيلد قديم بتتعملها إعادة تحميل
   مرة واحدة — لأن الصفحة القديمة ممكن يكون فيها قفل reload من جلسة قديمة ومش هتحدّث نفسها. */
const VERSION = 'kayan-shop-v16';
const BUILD = '2026-12-19c';
const SHELL = ['./app.html', './manifest.webmanifest', './icon.svg', './chatbot.js', './admin.js', './supa.js', './app.js', './update.js'];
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

function saveDiag(log) {
  try {
    return caches.open(VERSION).then((c) => c.put('/__diag', new Response(JSON.stringify(log), { headers: { 'content-type': 'application/json' } })));
  } catch (err) { return Promise.resolve(); }
}

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const log = [];
    try {
      const keys = await caches.keys();
      log.push('keys:' + keys.join(','));
      await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
      log.push('claimed');
      let wins = [];
      try { wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); } catch (err) { log.push('matchAll err:' + err); }
      log.push('wins:' + wins.length);
      for (const c of wins) {
        const b = await clientBuild(c);
        log.push('client ' + c.url + ' build=' + b);
        if (b === BUILD) { log.push('skip'); continue; }
        try { const nc = await c.navigate(c.url); log.push('navigated:' + !!nc); } catch (err) { log.push('nav err:' + (err && err.name)); }
      }
    } catch (err) { log.push('fatal:' + err); }
    await saveDiag(log);
  })());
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
