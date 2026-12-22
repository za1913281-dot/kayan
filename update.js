/* update.js — بيخلي التطبيق ياخد أي تحديث لوحده.
   ١) بيرد على سؤال البيلد اللي بيجي من sw.js: لو الصفحة شغّالة على نفس بيلد السيرفر،
      مفيش داعي لإعادة تحميل. لو الكود قديم ومش بيرد، السيرفر بيعمل للصفحة reload لوحده.
   ٢) بيقارن نسخة المحتوى اللي في version.json بالنسخة اللي الصفحة شغّالة عليها،
      ولو السيرفر أحدث بيعمل reload مرة واحدة (عشان أي تعديل في المنيو أو الكود يوصل فورًا).
   ٣) بيقارن نسخة التطبيق (APK) اللي في version.json بآخر نسخة شافها الجهاز،
      ولو فيه أحدث بيعرض شريط «فيه تحديث جديد» مع زرار تحميل.
   ٤) بيشيل من منيو البناء (DEFAULT_PRODUCTS) الأصناف اللي اتحذفت من اللوحة،
      عشان جهاز جديد لسه ماوصلش للسيرفر مايشوفهاش.
   نسخة البيلد هنا لازم تفضل مطابقة لـBUILD في sw.js ولـbuild في version.json. */
(function () {
  var BUILD = '2026-12-22z2';
  var RELOAD_KEY = 'kh_update_reloaded';

  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', function (e) {
        var d = (e && e.data) || {};
        if (d.type !== 'BUILD?') return;
        var reply = { type: 'BUILD', build: BUILD };
        try {
          if (e.ports && e.ports[0]) e.ports[0].postMessage(reply);
          else if (e.source) e.source.postMessage(reply);
        } catch (err) {}
      });
    }
  } catch (err) {}

  /* «كشري هند كبير» اتحذف من اللوحة ومن الداتابيز — مينفعش يفضل في منيو البناء */
  function dropDeletedSeed() {
    try {
      if (typeof DEFAULT_PRODUCTS === 'undefined' || !Array.isArray(DEFAULT_PRODUCTS)) return;
      for (var i = DEFAULT_PRODUCTS.length - 1; i >= 0; i--) {
        var p = DEFAULT_PRODUCTS[i];
        if (p && (p.id === 'p2' || String(p.name || '').trim() === 'كشري هند كبير')) DEFAULT_PRODUCTS.splice(i, 1);
      }
    } catch (err) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dropDeletedSeed);
  else dropDeletedSeed();

  /* ===== التحديث التلقائي ===== */
  var KIND = window.KAYAN_APP || 'customer';
  var seenKey = 'kh_app_ver_' + KIND;

  function banner(version, url) {
    try {
      if (document.getElementById('khUpdBar')) return;
      var bar = document.createElement('div');
      bar.id = 'khUpdBar';
      bar.setAttribute('dir', 'rtl');
      bar.style.cssText = 'position:fixed;inset-inline:10px;top:10px;z-index:9999;display:flex;align-items:center;gap:10px;' +
        'background:#17130F;color:#fff;border-radius:14px;padding:11px 13px;box-shadow:0 10px 24px rgba(0,0,0,.28);' +
        'font-family:Tahoma,system-ui,sans-serif;font-size:12.5px;line-height:1.5';
      var txt = document.createElement('div');
      txt.style.cssText = 'flex:1';
      txt.innerHTML = '<b style="font-size:13px">فيه تحديث جديد للتطبيق</b><br><span style="opacity:.8">نسخة ' + version + ' — نزّلها عشان يشتغل بأحدث حاجة.</span>';
      var go = document.createElement('a');
      go.href = url;
      go.textContent = 'تحديث';
      go.style.cssText = 'background:#C8A24A;color:#22190A;font-weight:800;text-decoration:none;padding:8px 15px;border-radius:10px;flex:none';
      var x = document.createElement('button');
      x.type = 'button';
      x.textContent = '✕';
      x.setAttribute('aria-label', 'إغلاق');
      x.style.cssText = 'background:none;border:0;color:#fff;opacity:.7;font-size:15px;padding:2px 4px;flex:none';
      x.onclick = function () { try { bar.remove(); } catch (e) {} };
      bar.appendChild(txt); bar.appendChild(go); bar.appendChild(x);
      document.body.appendChild(bar);
    } catch (e) {}
  }

  function checkVersion() {
    var url = 'version.json?t=' + Date.now();
    fetch(url, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (v) {
        if (!v) return;
        /* ١) نسخة المحتوى: لو السيرفر أحدث من اللي الصفحة شغّالة عليه، نعمل reload مرة واحدة */
        if (v.build && v.build !== BUILD) {
          try {
            if (sessionStorage.getItem(RELOAD_KEY) !== v.build) {
              sessionStorage.setItem(RELOAD_KEY, v.build);
              location.reload();
              return;
            }
          } catch (e) {}
        }
        /* ٢) نسخة التطبيق (APK) */
        var app = (v.apps && v.apps[KIND]) || null;
        if (!app || !app.version) return;
        var seen = null;
        try { seen = localStorage.getItem(seenKey); } catch (e) {}
        if (!seen) { try { localStorage.setItem(seenKey, app.version); } catch (e) {} return; }
        if (seen !== app.version) banner(app.version, 'get-apk.html?app=' + encodeURIComponent(KIND));
      })
      .catch(function () {});
  }

  var lastCheck = 0;
  function maybeCheck() {
    var now = Date.now();
    if (now - lastCheck < 60000) return;
    lastCheck = now;
    checkVersion();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', maybeCheck);
  else maybeCheck();
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') maybeCheck();
  });
  window.addEventListener('focus', maybeCheck);
})();
