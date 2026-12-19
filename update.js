/* update.js — بيساعد التطبيق المفتوح إنه ياخد النسخة الجديدة.
   ١) بيرد على سؤال البيلد اللي بيجي من sw.js: لو الصفحة شغّالة على نفس بيلد السيرفر،
      مفيش داعي لإعادة تحميل. لو الكود قديم ومش بيرد، السيرفر بيعمل للصفحة reload لوحده.
   ٢) بيشيل من منيو البناء (DEFAULT_PRODUCTS) الأصناف اللي اتحذفت من اللوحة،
      عشان جهاز جديد لسه ماوصلش للسيرفر مايشوفهاش.
   نسخة البيلد هنا لازم تفضل مطابقة لـBUILD في sw.js. */
(function () {
  var BUILD = '2026-12-19b';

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
})();
