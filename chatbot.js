/* ============================================================
   مساعد كشري هند — بيفهم السؤال ويرد من بيانات المحل نفسه
   كله جوّه الصفحة: مفيش API ولا سيرفر ولا أي تكلفة.
   بيقرا: BRAND (بيانات المحل)، products (المنيو)، orders (طلباتي)
   ============================================================ */

const BOT_KEY = 'kh_chat3';
const BOT_CTX_KEY = 'kh_chat_ctx';

function botKey() {
  let phone = '';
  try { phone = (typeof profile !== 'undefined' && profile && profile.phone) ? String(profile.phone) : ''; } catch (e) {}
  return BOT_KEY + ':' + (phone || 'guest');
}
function botHistory() {
  try { const v = localStorage.getItem(botKey()); return v ? JSON.parse(v) : []; } catch (e) { return []; }
}
function botSave(list) { try { localStorage.setItem(botKey(), JSON.stringify(list.slice(-80))); } catch (e) {} }

/* خيط المحل (رسايل العميل + ردود الإدارة) — نفس المفتاح اللي اللوحة بتقراه */
function botThreadKey() {
  let phone = '';
  try { phone = (typeof profile !== 'undefined' && profile && profile.phone) ? String(profile.phone) : ''; } catch (e) {}
  return 'kh_support:' + (phone || 'guest');
}
function botThread() { try { const v = localStorage.getItem(botThreadKey()); return v ? JSON.parse(v) : []; } catch (e) { return []; } }
function botThreadPush(msg) {
  try {
    const list = botThread();
    list.push(msg);
    localStorage.setItem(botThreadKey(), JSON.stringify(list.slice(-200)));
  } catch (e) {}
}
function botCtxRead() { try { const v = localStorage.getItem(BOT_CTX_KEY); return v ? JSON.parse(v) : {}; } catch (e) { return {}; } }
function botCtxSave(c) { try { localStorage.setItem(BOT_CTX_KEY, JSON.stringify(c || {})); } catch (e) {} }

/* ---------- تطبيع النص: نشيل التشكيل ونوحّد الحروف ---------- */
const botNorm = (s) => String(s == null ? '' : s)
  .toLowerCase()
  .replace(/[\u064B-\u0652\u0670\u0640\u0653-\u0655]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ؤ/g, 'و')
  .replace(/ئ/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/[^\w\u0621-\u064A ]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/* الكلمات زي ما هي + نسخة من غير «ال» عشان «الحلويات» تتقري «حلويات» */
function botWords(t) {
  if (!t) return [];
  const out = [];
  t.split(' ').forEach((w) => {
    if (!w) return;
    out.push(w);
    if (w.length > 3 && w.indexOf('ال') === 0) out.push(w.slice(2));
  });
  return out;
}

/* ---------- مسافة الحروف (للتغلّطات والأخطاء المطبعية) ---------- */
function botLev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/* كلمة أو جملة موجودة في نص المستخدم؟ */
function botWord(words, full, word) {
  const w = botNorm(word);
  if (!w) return false;
  if (w.indexOf(' ') > -1) return (' ' + full + ' ').indexOf(' ' + w + ' ') > -1;
  for (let i = 0; i < words.length; i++) {
    const tk = words[i];
    if (tk === w) return true;
    /* «توصيلنا» / «بتوصيلوا» — بداية كلمة أطول */
    if (w.length >= 5 && tk.length > w.length && tk.length - w.length <= 3 && tk.indexOf(w) === 0) return true;
    /* غلطة حرف واحد (للكلمات الطويلة بس عشان مايحصلش لبس) */
    if (w.length >= 5 && Math.abs(tk.length - w.length) <= 1 && botLev(tk, w) <= 1) return true;
  }
  return false;
}
function botAny(words, full, list) { return list.some((w) => botWord(words, full, w)); }
function botScore(words, full, list) {
  let s = 0;
  list.forEach((w) => { if (botWord(words, full, w)) s += (String(w).indexOf(' ') > -1 ? 2 : 1); });
  return s;
}

/* ---------- بيانات المحل ---------- */
const BOT_DELIVERY = () => {
  const s = (typeof STORE !== 'undefined' && STORE && STORE.delivery && typeof STORE.delivery === 'object') ? STORE.delivery : null;
  if (s && s.time) return s;
  return (BRAND.delivery && typeof BRAND.delivery === 'object') ? BRAND.delivery : {};
};
const botMoney = (n) => (typeof money === 'function' ? money(n) : Number(n || 0) + ' ' + (BRAND.currency || 'ج'));
const botNum = (n) => (typeof ar === 'function' ? ar(n) : String(n));
const BOT_STATUS = () => (typeof STATUS === 'object' && STATUS) ? STATUS : {
  new: { label: 'تم الإرسال' }, accepted: { label: 'اتقبل' }, delivered: { label: 'اتسلّم' }, rejected: { label: 'اترفض' }
};

function botProducts() {
  try { return (typeof products !== 'undefined' && Array.isArray(products) ? products : []).filter((p) => p && p.available !== false); }
  catch (e) { return []; }
}
function botOrders() { try { return (typeof orders !== 'undefined' && Array.isArray(orders)) ? orders : []; } catch (e) { return []; } }
const BOT_CATS = () => (typeof CATEGORIES !== 'undefined' && Array.isArray(CATEGORIES)) ? CATEGORIES : [];

/* كلمات كل قسم زي ما الناس بتكتبها */
const BOT_CAT_WORDS = {
  koshary: ['كشري', 'كشريات', 'طبق كشري'],
  kebda: ['كبده', 'كبدة', 'كبده بالرده', 'كبده اسكندراني'],
  tagen: ['طاجن', 'طواجن', 'الطواجن', 'طاجن'],
  souri: ['سوري', 'شاورما', 'فطير', 'فطيره', 'صفيحه', 'سوريات'],
  drinks: ['مشروب', 'مشروبات', 'عصير', 'عصاير', 'كركديه', 'تمر هندي', 'ليمون', 'مياه', 'ميه'],
  sweet: ['حلو', 'حلوة', 'حلويات', 'تحليه', 'كنافه', 'رز بلبن', 'ام علي', 'ديسرت']
};

function botFindCat(words, full) {
  let best = null, bestScore = 0;
  BOT_CATS().forEach((c) => {
    const list = (BOT_CAT_WORDS[c.id] || []).concat([c.name]);
    const sc = botScore(words, full, list);
    if (sc > bestScore) { bestScore = sc; best = c; }
  });
  return bestScore ? best : null;
}

/* أكتر صنف النص بيتكلم عنه */
function botFindProduct(words, full) {
  const list = botProducts();
  let best = null, bestScore = 0;
  list.forEach((p) => {
    const nameWords = botNorm(p.name).split(' ').filter((w) => w.length > 1);
    let score = 0;
    nameWords.forEach((w) => { if (botWord(words, full, w)) score += 1; });
    if (score && botWord(words, full, p.cat)) score += 0.5;
    if (score > bestScore) { bestScore = score; best = p; }
  });
  return bestScore >= 1.5 ? best : null;
}

function botItemsLine(p) { return '• ' + p.name + ' — ' + botMoney(p.price); }
function botCatItems(catId) { return botProducts().filter((p) => p.cat === catId); }

/* ---------- كلمات النوايا ---------- */
const BOT_W = {
  greet: ['السلام عليكم', 'سلام عليكم', 'السلام', 'سلام', 'اهلا', 'اهلين', 'هلا', 'هاي', 'ازيك', 'ازيكم', 'صباح الخير', 'مساء الخير', 'عامل ايه', 'اخبارك', 'منور'],
  thanks: ['شكرا', 'شكرن', 'متشكر', 'تسلم', 'تسلمي', 'ربنا يكرمك', 'جزاك الله', 'ميرسي', 'ثانكس'],
  bye: ['باي', 'مع السلامه', 'تصبح علي خير', 'تصبحوا علي خير'],
  status: ['طلبي', 'طلبي فين', 'الاوردر', 'اوردر', 'اوردرات', 'حاله الطلب', 'حاله الاوردر', 'اخر اوردر', 'وصلني', 'اتاخر', 'متاخر', 'شحنت', 'لسه مجاش', 'فين الاوردر'],
  delTime: ['التوصيل', 'توصيل', 'بتوصلوا', 'بتوصلو', 'يوصل', 'كام دقيقه', 'كام دقيقه', 'مده التوصيل', 'وقت الوصول', 'امتي يوصل', 'امتي هيوصل', 'امتي هتوصل'],
  delFee: ['رسوم', 'حساب التوصيل', 'التوصيل بكام', 'التوصيل كام', 'مصاريف التوصيل', 'سعر التوصيل', 'توصيل بكام', 'توصيل كام', 'التوصيل بيكلف'],
  delMin: ['اقل اوردر', 'حد ادني', 'اقل طلب', 'اقل مبلغ', 'اقل حاجه'],
  delArea: ['بتوصلوا فين', 'بتوصلو فين', 'توصلوا فين', 'توصلو فين', 'لحد فين', 'مناطق', 'منطقه', 'ديرمواس', 'قري'],
  pay: ['الدفع', 'دفع', 'كاش', 'فيزا', 'ماستر', 'فودافون', 'فودافون كاش', 'انستاباي', 'انستا', 'اونلاين', 'كارت', 'محفظه', 'تحويل', 'اقساط'],
  hours: ['مواعيد', 'مواعيدكم', 'بتفتحوا', 'بتفتحو', 'بتقفلوا', 'بتقفلو', 'فاتحين', 'فاتح', 'مقفول', 'شغالين', 'تفتحوا', 'تقفلوا', 'امتي تفتحوا'],
  address: ['العنوان', 'عنوانكم', 'فين المحل', 'المحل فين', 'مكانكم', 'لوكيشن', 'موقع المحل'],
  contact: ['رقمكم', 'رقم التليفون', 'تليفون', 'موبايل', 'اتصل', 'اكلم', 'اكلمكم', 'نمره', 'تواصل', 'ايميل', 'ميل', 'كلم الدعم', 'الدعم'],
  menu: ['منيو', 'قائمه', 'الاسعار', 'اسعار', 'عندكم ايه', 'ايه عندكم', 'اكلكم', 'الاطباق', 'بتعملوا ايه', 'الاكلات', 'بتقدموا ايه'],
  price: ['بكام', 'بكامم', 'بكامه', 'بكم', 'سعر', 'كام', 'السعر', 'بكام يا'],
  popular: ['الاكثر طلبا', 'اكتر طلب', 'مشهور', 'الاشهر', 'احسن حاجه', 'افضل حاجه', 'ترشح', 'بتنصح', 'الناس بتطلب ايه'],
  cheap: ['ارخص', 'ارخص حاجه', 'رخيص', 'الاقل سعر'],
  cancel: ['الغاء', 'الغي', 'اعدل', 'تعديل الاوردر', 'اغير الاوردر', 'ارجع الاوردر'],
  complaint: ['شكوي', 'زفت', 'بارد', 'بارده', 'وحش', 'مش عاجب', 'غلط', 'ناقص', 'مش مظبوط', 'تعويض', 'مضايق'],
  review: ['تقييم', 'نجوم', 'راي', 'اقيم', 'تعليق'],
  howto: ['ازاي اطلب', 'اطلب ازاي', 'طريقه الطلب', 'اعمل اوردر', 'احط اوردر', 'عايز اطلب', 'عاوز اطلب', 'هطلب'],
  bigOrder: ['كميه كبيره', 'كميات كبيره', 'طلب كبير', 'طلبات كبيره', 'حفله', 'حفلات', 'مناسبه', 'عزومه', 'عزيمه', 'فرح', 'سبوع', 'بوفيه', '٢٠ طبق', 'مية طبق', 'للمطعم', 'شركه'],
  offers: ['عرض', 'عروض', 'خصم', 'خصومات', 'كومبو', 'باقه', 'باقات', 'اوفر'],
  ingredients: ['مكونات', 'فيه ايه', 'جواه ايه', 'بيتعمل ازاي', 'لحمه', 'فراخ', 'حار', 'شطه', 'حلال', 'بدون'],
  branch: ['فرع', 'فروع', 'فرع تاني', 'فرع جديد']
};

/* ---------- ردود من بيانات المحل ---------- */
const BOT_CHIPS_BASE = ['المنيو والأسعار', 'التوصيل بكام؟', 'فين طلبي؟'];

function botMenuOverview() {
  const cats = BOT_CATS();
  const lines = cats.map((c) => '• ' + c.name + ' — ' + botNum(botCatItems(c.id).length) + ' صنف');
  const pop = botProducts().filter((p) => p.popular).slice(0, 3);
  return {
    text: 'دي أقسام المنيو عندنا:\n' + lines.join('\n') + (pop.length ? '\n\nالأكتر طلبًا: ' + pop.map((p) => p.name + ' (' + botMoney(p.price) + ')').join(' · ') : ''),
    chips: cats.slice(0, 3).map((c) => 'عندكم إيه في ' + c.name + '؟')
  };
}

function botSectionReply(cat) {
  const items = botCatItems(cat.id);
  if (!items.length) return { text: 'قسم ' + cat.name + ' مش متاح دلوقتي. عندنا أقسام تانية أقدر أقولك عليها.', chips: ['المنيو والأسعار'] };
  const lines = items.map(botItemsLine).join('\n');
  return {
    text: 'قسم ' + cat.name + ' عندنا فيه:\n' + lines + '\n\nتحب تعرف سعر حاجة معينة أو تضيفها للسلة؟',
    chips: [items[0].name + ' بكام؟', 'المنيو والأسعار', 'التوصيل بكام؟']
  };
}

function botPriceReply(p) {
  const cat = BOT_CATS().find((c) => c.id === p.cat);
  return {
    text: p.name + ' — ' + botMoney(p.price) + (p.desc ? '\n' + p.desc : '') + '\n\nالسعر غير شامل حساب التوصيل.',
    chips: ['عندكم إيه في ' + (cat ? cat.name : 'المنيو') + '؟', 'التوصيل بكام؟', 'عايز أطلب']
  };
}

function botDeliveryReply(kind) {
  const d = BOT_DELIVERY();
  const time = d.time || '';
  const areas = d.areas || 'كل ديرمواس والمناطق اللي حواليها';
  const chips = ['الدفع إزاي؟', 'عايز أطلب', 'فين المحل؟'];
  if (kind === 'fee') {
    return { text: 'حساب التوصيل بيتفق عليه مع المندوب على حسب المنطقة — إحنا مش بنحدد سعر توصيل في التطبيق.\nواللي بتدفعه في الأوردر هو حساب الأكل بس، لأنه غير شامل حساب التوصيل.', chips };
  }
  if (kind === 'min') {
    return { text: 'مفيش حد أدنى معلن — اطلب اللي تحبه.\nوحساب الأوردر غير شامل حساب التوصيل، والتوصيل بيتفق عليه مع المندوب على حسب المنطقة.', chips };
  }
  if (kind === 'area') {
    return { text: 'بنوصّل ' + areas + '.' + (time ? '\nوقت التوصيل ' + time + '،' : '') + 'وحساب التوصيل بيتفق عليه مع المندوب على حسب المنطقة.', chips };
  }
  return { text: (time ? 'التوصيل ' + time + '، في ' + areas + '.' : 'بنوصّل ' + areas + '.') + '\nوحساب التوصيل بيتفق عليه مع المندوب على حسب المنطقة.', chips };
}

function botPayReply() {
  return {
    text: 'الدفع كاش عند الاستلام بس — مفيش فيزا ولا فودافون كاش ولا أي دفع أونلاين، ومش بنطلب بيانات كارت.\nحساب الأوردر غير شامل حساب التوصيل، وبتدفع للمندوب لما يوصلك.',
    chips: ['التوصيل بكام؟', 'فين طلبي؟', 'عايز أطلب']
  };
}

function botHoursReply() {
  const r = BRAND.hoursRange;
  let nowLine = '';
  try {
    if (r && typeof r.from === 'number' && typeof r.to === 'number') {
      const d = new Date();
      const h = d.getHours() + d.getMinutes() / 60;
      const open = r.from <= r.to ? (h >= r.from && h < r.to) : (h >= r.from || h < r.to);
      nowLine = open ? '\nودلوقتي إحنا فاتحين — تقدر تطلب على طول.' : '\nودلوقتي إحنا مقفولين، ونستقبل الأوردرات أول ما نفتح.';
    }
  } catch (e) {}
  return { text: 'مواعيدنا: ' + BRAND.hours + '.' + nowLine, chips: ['عايز أطلب', 'المنيو والأسعار', 'فين المحل؟'] };
}

function botAddressReply() {
  return { text: 'المحل في ' + BRAND.address + '.\nوبنوصّل ' + (BOT_DELIVERY().areas || 'لكل المناطق اللي حوالينا') + '.', chips: ['المواعيد', 'التوصيل بكام؟', 'عايز أطلب'] };
}

function botContactReply() {
  return {
    text: 'تقدر تكلمنا على ' + BRAND.phone + '، أو تبعتلنا على ' + BRAND.email + '.\nولو سؤالك عن الأكل أو التوصيل أو أوردرك، اسألني هنا وأنا أرد على طول.',
    chips: ['فين طلبي؟', 'المنيو والأسعار', 'المواعيد'],
    action: { label: 'اتصل بالمطعم · ' + BRAND.phone, href: 'tel:' + BRAND.phone }
  };
}

function botStatusReply(order, wantedCode) {
  const list = botOrders();
  if (!list.length) {
    return { text: 'مفيش أوردرات متسجلة على الجهاز ده لسه. لما تعمل أوردر هتلاقي حالته هنا وفي «طلباتي».', chips: ['عايز أطلب', 'المنيو والأسعار'] };
  }
  if (!order) {
    return {
      text: 'مفيش أوردر عندك بالرقم ' + wantedCode + '.\nالأرقام اللي عندك: ' + list.slice(0, 3).map((o) => o.code).join(' · ') + '.',
      chips: [list[0].code + ' فين؟', 'آخر أوردر', 'عايز أطلب']
    };
  }
  const st = (BOT_STATUS()[order.status] || BOT_STATUS().new).label;
  const items = (order.items || []).map((it) => '• ' + it.name + ' × ' + botNum(it.qty) + ' — ' + botMoney(it.price * it.qty)).join('\n');
  const when = order.createdAt ? new Date(order.createdAt).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : '';
  return {
    text: 'أوردر ' + order.code + ' حالته: ' + st + (when ? ' (اتعمل ' + when + ')' : '') + '.\n' + (items ? items + '\n' : '') + 'حساب الأوردر: ' + botMoney(order.total) + ' غير شامل حساب التوصيل.' + (order.status === 'delivered' ? '\nلو حبيت تقيّمه، زر «قيّم طلبك» في «طلباتي».' : ''),
    chips: ['آخر أوردر', 'أعدل الأوردر', 'عايز أطلب']
  };
}

function botCancelReply() {
  return {
    text: 'تعديل أو إلغاء الأوردر محتاج حد من المحل يظبطه معاك، وأنا مش بقدر أغيّره من هنا.\nاتصل بينا على ' + BRAND.phone + ' وقول رقم الأوردر، وهنعدّله لو لسه متحضّرش.',
    chips: ['فين طلبي؟', 'المواعيد'],
    action: { label: 'اتصل بيهم · ' + BRAND.phone, href: 'tel:' + BRAND.phone }
  };
}

function botComplaintReply() {
  return {
    text: 'آسف جدًا إن ده حصل. قولّي إيه المشكلة بالظبط ورقم الأوردر، ولو الموضوع مستعجل اتصل بينا على ' + BRAND.phone + ' وهنحلها معاك على طول.',
    chips: ['فين طلبي؟', 'المواعيد'],
    action: { label: 'اتصل بيهم · ' + BRAND.phone, href: 'tel:' + BRAND.phone }
  };
}

function botHowToReply() {
  return {
    text: 'الطلب من التطبيق على طول:\n1) من «الأقسام» اختار القسم اللي يعجبك.\n2) دوس على الصنف وحط الكمية، والسلة بتظهر تحت.\n3) دوس «كمّل الأوردر» واكتب اسمك وتليفونك والعنوان.\n4) أكّد الأوردر — والدفع كاش عند الاستلام.',
    chips: ['المنيو والأسعار', 'التوصيل بكام؟', 'الدفع إزاي؟']
  };
}

function botOffersReply() {
  const pop = botProducts().filter((p) => p.popular).slice(0, 3);
  return {
    text: 'مفيش عروض أو كومبو متسجل على الموقع دلوقتي، ومش هقولك على حاجة مش موجودة.\nاللي عليه إقبال أكتر: ' + (pop.length ? pop.map((p) => p.name + ' (' + botMoney(p.price) + ')').join(' · ') : 'شوف المنيو كله') + '.',
    chips: ['المنيو والأسعار', 'التوصيل بكام؟']
  };
}

function botPopularReply() {
  const pop = botProducts().filter((p) => p.popular).slice(0, 4);
  if (!pop.length) return botMenuOverview();
  return {
    text: 'الأكتر طلبًا عندنا:\n' + pop.map(botItemsLine).join('\n') + '\n\nكل الأسعار غير شاملة حساب التوصيل.',
    chips: [pop[0].name + ' بكام؟', 'المنيو والأسعار', 'عايز أطلب']
  };
}

function botCheapReply() {
  const list = botProducts().slice().sort((a, b) => a.price - b.price).slice(0, 4);
  return { text: 'أرخص اللي عندنا:\n' + list.map(botItemsLine).join('\n'), chips: ['المنيو والأسعار', 'التوصيل بكام؟'] };
}

/* كلمة مش موجودة في المنيو — نقولها بصراحة ونعرض الأقسام */
const BOT_STOP = ['من','في','على','عندكم','عندك','فيه','فيها','هو','هي','انا','عايز','عاوز','عايزه','حابب','ممكن','لو','سمحت','يا','ايه','بكام','بكامم','بكم','كام','و','او','ازاي','امتى','فين','هل','انتوا','انتو','حضرتك','كده','ده','دي','دا','طب','بس','ليه','مش','لا','ايوه','اوكي','تمام','السلام','عليكم','صباح','مساء','الخير','شكرا','عاوزة','بتعملوا','بتقدموا','الطلب','حاجه','حاجة','منيو','المنيو'];
function botNotOnMenu(words, full) {
  const content = words.filter((w) => w.length >= 3 && BOT_STOP.indexOf(w) === -1);
  const pick = content[0];
  if (!pick) return null;
  const cats = BOT_CATS().map((c) => c.name).join(' · ');
  return {
    text: 'مفيش «' + pick + '» في منيو ' + BRAND.name + ' — مش موجود عندنا فعلًا، ومش هقولك عليه.\nاللي عندنا: ' + cats + '.',
    chips: BOT_CATS().slice(0, 3).map((c) => 'عندكم إيه في ' + c.name + '؟')
  };
}

function botBranchReply() {
  return {
    text: 'معرفش أجاوب على سؤال عن فروع تانية — البيانات اللي عندي عن فرع ' + BRAND.address + ' بس.\nلو محتاج تعرف حاجة عن فرع تاني، اتصل بينا على ' + BRAND.phone + '.',
    chips: ['فين المحل؟', 'المواعيد'],
    action: { label: 'اتصل بيهم · ' + BRAND.phone, href: 'tel:' + BRAND.phone }
  };
}

function botUnknown(userText) {
  const what = String(userText || '').trim();
  return {
    text: 'السؤال ده مش من حاجة المطعم، فمعرفش أجاوب عليه بصراحة' + (what ? ' («' + what.slice(0, 60) + '»)' : '') + '.\nأقدر أساعدك في: المنيو والأسعار، التوصيل، المواعيد، العنوان، الدفع، أو حالة أوردرك.',
    chips: ['المنيو والأسعار', 'التوصيل بكام؟', 'فين طلبي؟'],
    action: { label: 'اتصل بيهم · ' + BRAND.phone, href: 'tel:' + BRAND.phone }
  };
}

/* ---------- المحرك ---------- */
function botAnswer(input) {
  const raw = String(input || '').trim();
  const full = botNorm(raw);
  const words = botWords(full);
  const ctx = botCtxRead();
  const remember = (patch) => botCtxSave(Object.assign({}, ctx, patch));

  if (!full) return { text: 'اكتب سؤالك وأنا أرد على طول.' };

  const sc = {};
  Object.keys(BOT_W).forEach((k) => { sc[k] = botScore(words, full, BOT_W[k]); });

  const prod = botFindProduct(words, full);
  const cat = botFindCat(words, full);

  /* رقم أوردر صريح */
  const khHit = full.match(/kh\s*(\d{2,6})/);
  const plainHit = (words.length <= 2) ? full.match(/\b(\d{3,6})\b/) : null;
  const codeNum = khHit ? khHit[1] : (plainHit ? plainHit[1] : null);
  if (codeNum) {
    const want = String(Number(codeNum));
    const found = botOrders().find((o) => String(o.code).replace(/\D/g, '') === want);
    if (found) { remember({ topic: 'status', code: found.code }); return botStatusReply(found, found.code); }
    if (sc.status > 0 || khHit) { return botStatusReply(null, 'KH-' + codeNum); }
  }

  const otherTop = Math.max(sc.status, sc.delTime, sc.delFee, sc.delMin, sc.delArea, sc.pay, sc.hours, sc.address, sc.contact, sc.menu, sc.price, sc.popular, sc.cheap, sc.cancel, sc.complaint, sc.review, sc.howto, sc.offers, sc.ingredients, sc.branch, (sc.bigOrder || 0)) + (prod ? 2 : 0) + (cat ? 1 : 0);

  if (sc.greet > 0 && otherTop === 0) {
    return { text: 'وعليكم السلام 👋 أهلًا بيك في ' + BRAND.name + '. اسألني عن المنيو والأسعار، التوصيل، المواعيد، أو حالة أوردرك.', chips: BOT_CHIPS_BASE };
  }
  if (sc.thanks > 0 && otherTop === 0) return { text: 'العفو 🙏 تحت أمرك في أي وقت.', chips: BOT_CHIPS_BASE };
  if (sc.bye > 0 && otherTop === 0) return { text: 'في رعاية الله 👋 لو احتجت أي حاجة أنا هنا.', chips: BOT_CHIPS_BASE };

  if (sc.cancel > 0) { remember({ topic: 'cancel' }); return botCancelReply(); }
  if (sc.complaint > 0) { remember({ topic: 'complaint' }); return botComplaintReply(); }
  if (sc.review > 0 && sc.status === 0) {
    return { text: 'التقييم بيفتح بعد ما الأوردر يتسلّم بس: من «طلباتي» هتلاقي زر «قيّم طلبك» تحت الأوردر، تختار النجوم وتكتب تعليق لو حبيت.', chips: ['فين طلبي؟', 'عايز أطلب'] };
  }

  if (sc.delMin > 0) { remember({ topic: 'delivery' }); return botDeliveryReply('min'); }
  if (sc.delFee > 0) { remember({ topic: 'delivery' }); return botDeliveryReply('fee'); }
  if (sc.delArea > 0) { remember({ topic: 'delivery' }); return botDeliveryReply('area'); }
  if (sc.delTime > 0) { remember({ topic: 'delivery' }); return botDeliveryReply('time'); }

  if (sc.status > 0) {
    const list = botOrders();
    const last = list[0];
    remember({ topic: 'status', code: last ? last.code : null });
    return botStatusReply(last || null, last ? last.code : '');
  }

  if (sc.branch > 0) { remember({ topic: 'branch' }); return botBranchReply(); }
  if (sc.pay > 0) { remember({ topic: 'pay' }); return botPayReply(); }
  if (sc.hours > 0) { remember({ topic: 'hours' }); return botHoursReply(); }
  if (sc.address > 0) { remember({ topic: 'address' }); return botAddressReply(); }
  if (sc.contact > 0) { remember({ topic: 'contact' }); return botContactReply(); }
  if (sc.offers > 0) { remember({ topic: 'offers' }); return botOffersReply(); }

  if (prod && (sc.price > 0 || sc.menu > 0 || sc.ingredients > 0 || words.length <= 6)) {
    remember({ topic: 'product', productId: prod.id, catId: prod.cat });
    return botPriceReply(prod);
  }
  if (sc.cheap > 0) { remember({ topic: 'menu' }); return botCheapReply(); }
  if (sc.popular > 0) { remember({ topic: 'menu' }); return botPopularReply(); }

  if (cat && (sc.menu > 0 || sc.price > 0 || words.length <= 6)) {
    remember({ topic: 'section', catId: cat.id });
    return botSectionReply(cat);
  }

  if (sc.menu > 0) { remember({ topic: 'menu' }); return botMenuOverview(); }

  if (sc.price > 0) {
    if (ctx.topic === 'product' && ctx.productId) {
      const p = botProducts().find((x) => x.id === ctx.productId);
      if (p) return botPriceReply(p);
    }
    if (ctx.topic === 'section' && ctx.catId) {
      const c = BOT_CATS().find((x) => x.id === ctx.catId);
      if (c) return botSectionReply(c);
    }
    const pop = botProducts().filter((p) => p.popular).slice(0, 3);
    return {
      text: 'سعر إيه بالظبط؟ قولّي اسم الصنف وأنا أقولك سعره على طول.' + (pop.length ? '\nمثلًا: ' + pop.map((p) => p.name + ' بكام؟').join(' · ') : ''),
      chips: pop.length ? pop.map((p) => p.name + ' بكام؟') : BOT_CHIPS_BASE
    };
  }

  if (sc.bigOrder > 0) {
    remember({ topic: 'bigorder' });
    return {
      text: 'الطلبات الكبيرة والمناسبات بنجهزها بالاتفاق: كلّمنا على ' + (BRAND.phone || '01005703783') + ' قبلها بيوم على الأقل وقولنا الكمية والميعاد، ونظبطها معاك. مفيش رسوم زيادة معلنة على الطلبات الكبيرة، وحساب التوصيل بيتفق عليه حسب المكان.',
      chips: ['أطلب إزاي؟', 'مواعيدكم إيه؟']
    };
  }
  if (sc.howto > 0) { remember({ topic: 'howto' }); return botHowToReply(); }

  /* سؤال قصير — نكمّل على آخر موضوع */
  if (words.length <= 2) {
    if (botAny(words, full, ['كمان', 'تاني', 'زياده', 'وكمان'])) { remember({ topic: 'menu' }); return botMenuOverview(); }
    if (ctx.topic === 'product' && ctx.productId) {
      const p = botProducts().find((x) => x.id === ctx.productId);
      if (p) return botPriceReply(p);
    }
    if (ctx.topic === 'section' && ctx.catId) {
      const c = BOT_CATS().find((x) => x.id === ctx.catId);
      if (c) return botSectionReply(c);
    }
    const nm = botNotOnMenu(words, full);
    if (nm) return nm;
    return { text: 'مش واضح قصدك — تقصد إيه بالظبط؟ أقدر أساعدك في المنيو والأسعار، التوصيل، المواعيد، أو حالة أوردرك.', chips: BOT_CHIPS_BASE };
  }

  if (prod) { remember({ topic: 'product', productId: prod.id, catId: prod.cat }); return botPriceReply(prod); }
  if (cat) { remember({ topic: 'section', catId: cat.id }); return botSectionReply(cat); }

  const nm2 = botNotOnMenu(words, full);
  if (nm2) return nm2;
  return botUnknown(raw);
}

/* ---------- الشات في الصفحة ---------- */
var chatBusy = false;

function chatBubble(m) {
  const action = m.action ? `<a href="${esc(m.action.href)}" target="_blank" rel="noopener" style="display:inline-block;margin-top:7px;background:var(--brand);color:#fff;font-size:11.5px;font-weight:800;padding:6px 11px;border-radius:9px">${esc(m.action.label)}</a>` : '';
  const chips = (m.chips && m.chips.length) ? `<div class="chips">${m.chips.map((c) => `<button type="button" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : '';
  return `<div class="msg ${m.role}">${esc(m.text).replace(/\n/g, '<br>')}${action}${chips}</div>`;
}

function chatMerged() {
  const hist = botHistory().map((m) => Object.assign({ ts: 0 }, m));
  const admin = botThread().filter((m) => m.role === 'admin');
  return hist.concat(admin).sort((a, b) => (a.ts || 0) - (b.ts || 0));
}

function paintChat() {
  const log = $('#chatLog');
  if (!log) return;
  const list = chatMerged();
  log.innerHTML = (list.length ? list.map(chatBubble).join('') : `<div class="msg bot">أهلًا 👋 أنا مساعد ${esc(BRAND.name)}. اسألني عن المنيو والأسعار، التوصيل، المواعيد، أو حالة أوردرك — وبرد عليك على طول.</div>`)
    + (chatBusy ? `<div class="msg bot"><span class="typing"><i></i><i></i><i></i></span></div>` : '');
  log.scrollTop = log.scrollHeight;
}

function sendChat(text) {
  const body = String(text || '').trim();
  if (!body || chatBusy) return;
  const list = botHistory();
  list.push({ role: 'user', text: body, ts: Date.now() });
  botSave(list);
  /* الرسالة بتوصل للمحل كمان (على نفس الجهاز دلوقتي، وعلى الداتابيز لما المفاتيح تيجي) */
  botThreadPush({ role: 'customer', text: body, ts: Date.now(), seen: false });
  const input = $('#chatInput');
  if (input) input.value = '';
  chatBusy = true;
  paintChat();
  setTimeout(() => {
    let reply;
    try { reply = botAnswer(body); } catch (e) { reply = { text: 'حصلت مشكلة عندي في الرد. اسألني تاني بصيغة تانية وأنا أجاوبك.' }; }
    const l2 = botHistory();
    l2.push({ role: 'bot', text: reply.text, action: reply.action, chips: reply.chips, ts: Date.now() });
    botSave(l2);
    chatBusy = false;
    paintChat();
  }, 220);
}

function initChat() {
  const form = $('#chatForm');
  if (!form) return;
  paintChat();
  form.addEventListener('submit', (e) => { e.preventDefault(); sendChat($('#chatInput').value); });
  $$('#chatQuick [data-q]').forEach((b) => b.addEventListener('click', () => sendChat(b.dataset.q)));
  const log = $('#chatLog');
  if (log && !log.dataset.wired) {
    log.dataset.wired = '1';
    log.addEventListener('click', (e) => {
      const b = e.target.closest('[data-chip]');
      if (b) { e.preventDefault(); sendChat(b.dataset.chip); }
    });
  }
}

/* لو الصفحة فتحت على #/support قبل ما الملف ده يتحمّل، نبدأ الشات دلوقتي */
if (typeof document !== 'undefined' && document.querySelector('#chatForm')) initChat();
