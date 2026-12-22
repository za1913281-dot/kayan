/* ============================================================
   لوحة الإدارة — شكل ولوحة تحكم خاصة بالمحل (مش زي شاشات العميل)
   أيقونات: العملاء · المناديب · المنتجات والأسعار · الطلبات · الشات
   التخزين دلوقتي على الجهاز (localStorage) بنفس الشكل اللي الـSupabase هياخده،
   فأول ما المفاتيح تيجي بيتغيّر مكان التخزين بس (شوف supabase/PLAN.md).
   ============================================================ */

const ADM_SHOP_NAME = 'الإدارة';
const ADM_DRIVERS_KEY = 'kh_drivers';
const ADM_THREAD_PREFIX = 'kh_support:';

let admScreen = 'home';
let admThread = null;

/* ---------- تخزين ---------- */
function admRead(key, def) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
function admWrite(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }

function admDriversList() { return admRead(ADM_DRIVERS_KEY, []); }

/* العملاء بيتجمعوا من الأوردرات (كل تليفون = عميل) */
function admCustList() {
  const map = {};
  admOrdersSource().forEach((o) => {
    const key = String(o.phone || '').trim();
    if (!key) return;
    if (!map[key]) map[key] = { phone: key, name: o.name || '', count: 0, total: 0, last: 0, address: o.address || '', codes: [] };
    const c = map[key];
    c.count += 1;
    c.total += Number(o.total || 0);
    c.codes.push(o.code);
    if (!c.name && o.name) c.name = o.name;
    const t = Number(o.createdAt || 0);
    if (t >= c.last) { c.last = t; if (o.address) c.address = o.address; }
  });
  /* نضم المسجلين من جدول customers (اللي سجّلوا بياناتهم في «حسابي») حتى لو مطلبوش */
  (admRegCustomers || []).forEach((r) => {
    const key = String(r.phone || '').trim();
    if (!key) return;
    if (!map[key]) map[key] = { phone: key, name: r.name || '', count: 0, total: 0, last: Date.parse(r.last_seen) || 0, address: '', codes: [] };
    const c = map[key];
    if (r.name) c.name = r.name;
    c.registeredAt = Date.parse(r.created_at) || 0;
    if (!c.last && r.last_seen) c.last = Date.parse(r.last_seen) || 0;
  });
  return Object.keys(map).map((k) => map[k])
    .filter((c) => !admArchivedCust[c.phone])
    .sort((a, b) => (b.last || b.registeredAt || 0) - (a.last || a.registeredAt || 0));
}

/* الشات: خيط لكل رقم تليفون */
function admThreadKey(phone) { return ADM_THREAD_PREFIX + String(phone || 'guest'); }
function admThreadGet(phone) { return admRead(admThreadKey(phone), []); }
function admThreadPush(phone, msg) {
  const list = admThreadGet(phone);
  list.push(msg);
  return admWrite(admThreadKey(phone), list.slice(-200));
}
function admThreads() {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(ADM_THREAD_PREFIX) === 0) {
        const phone = k.slice(ADM_THREAD_PREFIX.length);
        const list = admRead(k, []);
        const lastMsg = list[list.length - 1] || null;
        const unread = list.filter((m) => m.role === 'customer' && !m.seen).length;
        out.push({ phone, last: lastMsg, count: list.length, unread });
      }
    }
  } catch (e) {}
  return out.sort((a, b) => ((b.last && b.last.ts) || 0) - ((a.last && a.last.ts) || 0));
}

function admTime(ts) {
  if (!ts) return '';
  try { return new Date(ts).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  catch (e) { return ''; }
}


/* ===== تقييمات المناديب ===== */
function admDrvRemoteStats(driverId) {
  if (admDrvStats[driverId]) return admDrvStats[driverId];
  const local = admDriversList().find((x) => x.id === driverId);
  if (local && local.remoteId && admDrvStats[local.remoteId]) return admDrvStats[local.remoteId];
  return null;
}

function admDrvRemoteId(driverId) {
  const local = admDriversList().find((x) => x.id === driverId);
  return (local && local.remoteId) || (admDrvStats[driverId] ? driverId : null);
}

function admDrvRatingText(driverId) {
  const st = admDrvRemoteStats(driverId);
  if (st) {
    if (!st.count) return 'لسه مفيش تقييم';
    return admStars(st.avg) + ' ' + Number(st.avg).toFixed(1) + ' (' + ar(st.count) + ' تقييم)';
  }
  const local = admDriverStats(driverId);
  return admRatingLine(local);
}

function admDriverStats(driverId) {
  const list = (typeof orders !== 'undefined' ? orders : []);
  const mine = list.filter((o) => o.driverId === driverId);
  const delivered = mine.filter((o) => o.status === 'delivered');
  const active = mine.filter((o) => o.status === 'accepted');
  const rated = delivered.filter((o) => o.driverRating && o.driverRating.stars);
  const avg = rated.length ? (rated.reduce((a, o) => a + Number(o.driverRating.stars), 0) / rated.length) : null;
  return {
    delivered: delivered.length,
    active: active.length,
    ratings: rated.length,
    avg,
    comments: rated.filter((o) => o.driverRating.comment).sort((a, b) => (b.driverRating.ts || 0) - (a.driverRating.ts || 0)).slice(0, 5)
      .map((o) => ({ stars: o.driverRating.stars, text: o.driverRating.comment, code: o.code, ts: o.driverRating.ts }))
  };
}
function admStars(n) { return '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n)); }
function admRatingLine(st) {
  if (!st.ratings) return 'لسه مفيش تقييم';
  return admStars(st.avg) + ' ' + st.avg.toFixed(1) + ' (' + ar(st.ratings) + ' تقييم)';
}

/* ---------- أدوات واجهة ---------- */
const ADM_TILES = [
  { id: 'orders', t: 'الطلبات', s: 'قبول · رفض · تسليم', ic: 'M6 6h15l-1.5 9h-12z M6 6 5 3H2 M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2 M18 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2' },
  { id: 'products', t: 'المنتجات والأسعار', s: 'اسم · سعر · صورة', ic: 'M4 7h16v13H4z M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' },
  { id: 'customers', t: 'العملاء', s: 'اللي طلبوا من التطبيق', ic: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21a8 8 0 0 1 16 0' },
  { id: 'drivers', t: 'المناديب', s: 'اللي سجّلوا للتوصيل', ic: 'M3 16V7h11v9 M14 11h4l3 3v2h-7 M6.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3 M17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3' },
  { id: 'archived', t: 'الحسابات المحذوفة', s: 'استرجاع عميل أو مندوب', ic: 'M4 7h16 M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2 M6 7l1 13h10l1-13 M12 11v5 M9.6 13.4 12 11l2.4 2.4' },
  { id: 'notifs', t: 'إشعارات', s: 'ابعت للمناديب أو العملاء', ic: 'M12 3a5 5 0 0 0-5 5v3l-2 4h14l-2-4V8a5 5 0 0 0-5-5z M10 18a2 2 0 0 0 4 0' },
  { id: 'chat', t: 'الشات', s: 'رد على كل عميل', ic: 'M21 12a8 8 0 0 1-8 8H8l-4 3v-6.5A8 8 0 0 1 12 4h1a8 8 0 0 1 8 8z' },
  { id: 'settings', t: 'الإعدادات', s: 'الهوية · التوصيل · المواعيد', ic: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7 M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z' },
  { id: 'log', t: 'سجل التغييرات', s: 'مين غيّر إيه وامتى', ic: 'M12 8v5l3 2 M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9z' },
  { id: 'faq', t: 'الأسئلة الشائعة', s: 'اللي بتظهر في الدعم', ic: 'M9.5 9a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1.2 1-1.2 1.8v.4 M12 17.5h.01 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z' }
];

function admTile(id) { return ADM_TILES.find((t) => t.id === id) || ADM_TILES[0]; }

function admHead(title, backTo) {
  return `<div class="ad-top">
    <button class="ad-back" data-adm-go="${backTo || 'home'}" aria-label="رجوع">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>
    </button>
    <div class="ad-title">${esc(title)}</div>
    <div class="ad-badge">إدارة</div>
  </div>
  <div class="ad-sub" style="text-align:left;margin:-6px 0 8px;font-size:10px;opacity:.6">نسخة اللوحة ${ADM_BUILD}</div>`;
}

function admEmpty(title, sub) {
  return `<div class="ad-empty"><div class="ad-empty-ic">•</div><div class="ad-empty-t">${esc(title)}</div><div class="ad-empty-s">${esc(sub)}</div></div>`;
}

/* ---------- الشاشات ---------- */
function admHome() {
  const pend = admOrdersSource().filter((o) => o.status === 'new').length;
  const custs = admCustList().length;
  const threads = admThreads().filter((t) => t.unread > 0).length;
  return `
    ${admHead('لوحة الإدارة')}
    <div class="ad-stats">
      <div class="ad-stat"><b>${ar(pend)}</b><span>طلب جديد</span></div>
      <div class="ad-stat"><b>${ar(custs)}</b><span>عميل</span></div>
      <div class="ad-stat"><b>${ar(threads)}</b><span>رسالة جديدة</span></div>
    </div>
    <div class="ad-note" id="admShopSummary"><b>توصيل الإدارة:</b> ${admShopCountText()}</div>
    <div class="ad-grid">
      ${ADM_TILES.map((t) => `
        <button class="ad-tile" data-adm-go="${t.id}">
          <span class="ad-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${t.ic}"/></svg></span>
          <span class="ad-tile-t">${esc(t.t)}</span>
          <span class="ad-tile-s">${esc(t.s)}</span>
        </button>`).join('')}
    </div>
    <button class="btn ghost sm" id="admExit" style="width:100%;margin-top:16px">خروج من لوحة الإدارة</button>`;
}


/* ===== الإشعارات ===== */
let admNotifMode = 'all_customers';
let admSuspCust = {};
let admNotifPick = null;
let admNotifQuery = '';

function admNotifTarget() {
  if (admNotifMode === 'all_customers') return { audience: 'customers', phone: null, driver: null, label: 'كل العملاء' };
  if (admNotifMode === 'all_drivers') return { audience: 'drivers', phone: null, driver: null, label: 'كل المناديب' };
  if (admNotifMode === 'one_customer') return { audience: 'customers', phone: admNotifPick ? admNotifPick.phone : null, driver: null, label: admNotifPick ? (admNotifPick.name + ' — ' + admNotifPick.phone) : '' };
  return { audience: 'drivers', phone: null, driver: admNotifPick ? admNotifPick.id : null, label: admNotifPick ? (admNotifPick.name + (admNotifPick.phone ? ' — ' + admNotifPick.phone : '')) : '' };
}

function admNotifCandidates() {
  const q = admNotifQuery.trim();
  const hit = (s) => !q || String(s || '').indexOf(q) >= 0;
  if (admNotifMode === 'one_customer') {
    return admCustList().filter((c) => hit(c.name) || hit(c.phone)).slice(0, 12)
      .map((c) => ({ kind: 'cust', id: c.phone, name: c.name || 'عميل', phone: c.phone }));
  }
  return admDriversForAssign().filter((d) => hit(d.name) || hit(d.phone)).slice(0, 12)
    .map((d) => ({ kind: 'drv', id: d.id, name: d.name || 'مندوب', phone: d.phone }));
}

function admNotifPickerHtml() {
  if (admNotifMode !== 'one_customer' && admNotifMode !== 'one_driver') return '';
  const list = admNotifCandidates();
  return `
    <div class="field" style="margin-top:10px">
      <input class="input" id="admNotifSearch" placeholder="ابحث بالاسم أو التليفون…" value="${esc(admNotifQuery)}" />
    </div>
    <div class="ad-card" style="padding:6px;max-height:190px;overflow:auto">
      ${list.length ? list.map((c) => `<button class="mini ${admNotifPick && admNotifPick.id === c.id ? 'ok' : 'ghost'}" data-adm-pick="${esc(c.id)}" data-adm-pickname="${esc(c.name)}" data-adm-pickphone="${esc(c.phone || '')}" style="width:100%;margin:3px 0;text-align:right">${esc(c.name)}${c.phone ? ' — ' + esc(c.phone) : ''}</button>`).join('') : '<div class="ad-sub">مفيش نتائج.</div>'}
    </div>`;
}

function admNotifLine(n) {
  const aud = n.audience === 'drivers' ? 'مناديب' : 'عملاء';
  const to = n.recipient_label ? n.recipient_label : (n.audience === 'drivers' ? 'كل المناديب' : 'كل العملاء');
  const when = admTime(Date.parse(n.created_at) || 0);
  return `<div class="ad-sub" style="margin-top:10px">
    <span class="chip" style="font-size:11px">${esc(aud)}</span>
    <b style="margin-inline-start:6px">${esc(to)}</b>
    <div style="font-size:11.5px;color:#8a7d70;margin-top:3px">${esc(when)}</div>
    <div style="margin-top:4px;font-size:13px;color:#2c2723">${esc(n.body)}</div>
  </div>`;
}

function admNotifsScreen() {
  const list = admNotifs || [];
  const t = admNotifTarget();
  const ready = t.label && (t.audience === 'customers' || t.audience === 'drivers');
  return `
    ${admHead('إشعارات', 'home')}
    <div class="ad-card">
      <div class="ad-sub" style="margin-bottom:8px">اختار مين يستقبل الإشعار الأول، وبعدها اكتب النص.</div>
      <div class="field">
        <select class="input" id="admNotifMode">
          <option value="all_customers" ${admNotifMode === 'all_customers' ? 'selected' : ''}>كل العملاء</option>
          <option value="all_drivers" ${admNotifMode === 'all_drivers' ? 'selected' : ''}>كل المناديب</option>
          <option value="one_customer" ${admNotifMode === 'one_customer' ? 'selected' : ''}>عميل واحد</option>
          <option value="one_driver" ${admNotifMode === 'one_driver' ? 'selected' : ''}>مندوب واحد</option>
        </select>
      </div>
      ${admNotifPickerHtml()}
      <div class="field" style="margin-top:10px">
        <textarea class="input" id="admNotifBody" rows="3" placeholder="نص الإشعار…" style="width:100%;resize:vertical;font-family:inherit"></textarea>
      </div>
      <div class="ad-sub" style="background:${ready ? '#eef7f0' : '#fdecea'};border:1px solid ${ready ? '#c9e5d2' : '#f6c9c4'};border-radius:10px;padding:9px;color:${ready ? '#1f7a4d' : '#8c1d18'}">
        ${ready ? 'هيتبعت لـ: ' + esc(t.label) : (admNotifMode === 'one_customer' ? 'اختار العميل من القائمة فوق' : 'اختار المندوب من القائمة فوق')}
      </div>
      <div class="ad-actions" style="margin-top:10px">
        <button class="mini ok" data-adm-send="1" ${ready ? '' : 'disabled'} style="width:100%">ابعت الإشعار</button>
      </div>
    </div>
    ${list.length ? `<div class="h" style="font-size:14px;font-weight:800;margin:16px 4px 6px">اللي اتبعت</div><div class="ad-card">${list.map(admNotifLine).join('')}</div>` : admEmpty('مفيش إشعارات لسه', 'أول إشعار تبعته هيظهر هنا.')}`;
}
function admOrdersSource() {
  if (admRemoteOrders) return admRemoteOrders;
  return (typeof orders !== 'undefined' ? orders : []);
}

function admIsShop(o) {
  return !o.driverId && o.driverName === ADM_SHOP_NAME;
}
function admShopCountText() {
  const list = admOrdersSource().filter(admIsShop);
  return ar(list.filter((o) => o.status === 'delivered').length) + ' أوردر سلّمته الإدارة · ' + ar(list.filter((o) => o.status === 'accepted').length) + ' مع الإدارة دلوقتي';
}
async function admSetShopDelivery(orderId, delivered) {
  const filter = delivered ? '&status=eq.accepted&driver_name=eq.' + encodeURIComponent(ADM_SHOP_NAME) : '&status=in.(new,accepted)';
  const rows = await supaAuthCall('/rest/v1/orders?id=eq.' + encodeURIComponent(orderId) + '&driver_id=is.null' + filter + '&select=id,status,driver_id,driver_name', {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: delivered ? { status: 'delivered', delivered_at: new Date().toISOString() }
      : { status: 'accepted', driver_name: ADM_SHOP_NAME, assigned_at: new Date().toISOString() }
  });
  return Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
}
/* Thermal receipt: use the order's saved prices, not today's menu. */
const ADM_RECEIPT_LOGO = 'data:image/png;base64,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';
function admReceiptMarkup(o) {
  const fmt = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 });
  const amount = (v) => v != null && v !== '' && Number.isFinite(Number(v)) ? fmt.format(Number(v)) + ' ج' : 'غير مسجّل';
  const present = (v) => esc(String(v == null ? '' : v).trim() || 'غير مسجّل');
  const date = Number(o.createdAt) ? new Date(Number(o.createdAt)) : null;
  const when = date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit'
  }).format(date) : 'غير مسجّل';
  return `<img class="kh-rx-logo" src="${ADM_RECEIPT_LOGO}" width="235" height="273" alt="شعار كشري هند" />
    <h1>كشري هند</h1>
    <div class="kh-rx-center"><strong>أوردر <bdi>${present(o.code)}</bdi></strong><div>${esc(when)}</div></div>
    <div class="kh-rx-block">
      <div><strong>العميل:</strong> ${present(o.name)}</div>
      <div><strong>التليفون:</strong> <bdi dir="ltr">${present(o.phone)}</bdi></div>
      <div><strong>العنوان:</strong> ${present(o.address)}</div>
    </div>
    <div class="kh-rx-block"><strong>الأصناف</strong>
      ${(Array.isArray(o.items) ? o.items : []).map((i) => {
        const valid = i.price != null && i.price !== '' && Number.isFinite(Number(i.price)) && i.qty != null && i.qty !== '' && Number.isFinite(Number(i.qty));
        return `<div class="kh-rx-item"><strong>${present(i.name)}</strong><div>الكمية ${present(ar(i.qty))} × ${amount(i.price)}</div><div>حساب الصنف: ${amount(valid ? Number(i.qty) * Number(i.price) : null)}</div></div>`;
      }).join('')}
    </div>
    <div class="kh-rx-block kh-rx-total"><strong>الإجمالي: ${amount(o.total)}</strong><div>التوصيل غير مشمول</div></div>`;
}

async function admPrintReceipt(o) {
  const old = document.getElementById('kh-print-receipt');
  if (old) old.remove();
  const root = document.createElement('section');
  root.id = 'kh-print-receipt';
  root.lang = 'ar-EG';
  root.dir = 'rtl';
  const sheet = document.createElement('style');
  sheet.textContent = `
    #kh-print-receipt{position:fixed;top:0;left:-10000px;pointer-events:none;width:58mm;box-sizing:border-box;padding:3mm 3.5mm 4mm;min-height:0;background:#fff;color:#000;font:400 10pt/1.55 Cairo,"Noto Sans Arabic",Arial,sans-serif;text-align:right;white-space:normal;overflow-wrap:anywhere;letter-spacing:normal;}
    #kh-print-receipt .kh-rx-logo{display:block;width:28mm;height:auto;aspect-ratio:235/273;margin:0 auto 1.5mm;background:#fff;}
    #kh-print-receipt h1{font:800 16pt/1.5 Cairo,"Noto Sans Arabic",Arial,sans-serif;margin:0 0 1mm;text-align:center;color:#000;}
    #kh-print-receipt strong{font-weight:800;}
    #kh-print-receipt .kh-rx-center{text-align:center;}
    #kh-print-receipt .kh-rx-block{border-top:1px dashed #000;margin-top:2mm;padding-top:2mm;}
    #kh-print-receipt .kh-rx-item{margin-top:1.5mm;break-inside:avoid;}
    #kh-print-receipt .kh-rx-total{font-size:11pt;break-inside:avoid;}
    @media print{
      html:has(body.kh-printing-receipt),body.kh-printing-receipt{background:#fff!important;color:#000!important;margin:0!important;padding:0!important;height:auto!important;min-height:0!important;overflow:visible!important;}
      body.kh-printing-receipt > :not(#kh-print-receipt){display:none!important;}
      body.kh-printing-receipt > #kh-print-receipt{display:block!important;position:static!important;margin:0!important;}
    }`;
  root.appendChild(sheet);
  root.insertAdjacentHTML('beforeend', admReceiptMarkup(o));
  document.body.appendChild(root);
  const logo = root.querySelector(".kh-rx-logo");
  if (logo && !logo.complete && typeof logo.decode === "function") { try { await logo.decode(); } catch (_) {} }
  const lengthMm = Math.max(40, Math.ceil(root.getBoundingClientRect().height * 25.4 / 96) + 2);
  sheet.textContent += '\n@media print{@page{size:58mm ' + lengthMm + 'mm;margin:0;}}';
  document.body.classList.add('kh-printing-receipt');
  const done = () => { root.remove(); document.body.classList.remove('kh-printing-receipt'); };
  window.addEventListener('afterprint', done, { once: true });
  try { window.print(); }
  catch (_) { window.removeEventListener('afterprint', done); done(); toast('الطباعة مش متاحة هنا. افتح لوحة الإدارة في المتصفح وجرب تاني.'); }
}

function admOrders() {
  const list = admOrdersSource();
  return `
    ${admHead('الطلبات')}
    ${list.length ? list.map((o) => `
      <div class="ad-card">
        <div class="ad-row1">
          <b>${esc(o.code)}</b>
          <span class="chip ${admSt(o.status).cls}">${admSt(o.status).label}</span>
          <b style="margin-inline-start:auto">${money(o.total)}</b>
        </div>
        <div class="ad-sub">${esc(o.name)} · <span dir="ltr">${esc(o.phone)}</span></div>
        <div class="ad-sub">${esc(o.address)}</div>
        <div class="ad-sub">${(o.items || []).map((i) => esc(i.name) + ' ×' + ar(i.qty)).join(' · ')}</div>
        ${admIsShop(o) ? `<div class="ad-sub"><b>${o.status === 'delivered' ? 'اتسلّم عن طريق الإدارة' : 'التوصيل على الإدارة'}</b></div>` : (o.driverName ? `<div class="ad-sub"><b>المندوب: ${esc(o.driverName)}</b></div>` : '')}
        <div class="ad-actions">
          ${o.status === 'new' ? `<button class="mini ok" data-adm-act="accept" data-id="${esc(o.id)}">اقبل</button><button class="mini bad" data-adm-act="reject" data-id="${esc(o.id)}">ارفض</button>` : ''}
          ${o.status === 'accepted' ? `<button class="mini blue" data-adm-act="deliver" data-id="${esc(o.id)}">${admIsShop(o) ? 'تم التوصيل من الإدارة' : 'اتسلّم'}</button>` : ''}
          <button class="mini ghost" data-adm-chat="${esc(o.phone)}">كلّمه</button>
          <button type="button" class="mini ghost" data-adm-print="${esc(o.id)}">طباعة</button>
          <button type="button" class="mini ghost" data-adm-omsg="${esc(o.id)}" data-adm-omsgcode="${esc(o.code)}">شات الطلب</button>
          ${o.status !== 'delivered' && o.status !== 'rejected' ? `
          <button type="button" class="mini ghost" data-adm-st="${esc(o.id)}" data-adm-stv="accepted">بيتحضر</button>
          <button type="button" class="mini ghost" data-adm-st="${esc(o.id)}" data-adm-stv="picked">في الطريق</button>
          <button type="button" class="mini ghost" data-adm-st="${esc(o.id)}" data-adm-stv="delivered">اتسلّم</button>` : ''}
          ${o.status !== 'delivered' && o.status !== 'rejected' ? `<select class="input ad-in" data-adm-assign="${esc(o.id)}" style="padding:5px 7px;font-size:11.5px">
            <option value="" disabled ${!o.driverId && !admIsShop(o) ? 'selected' : ''}>إسناد التوصيل…</option>
            <option value="admin" ${admIsShop(o) ? 'selected' : ''} ${o.remote && !o.driverId && ['new', 'accepted'].includes(o.status) ? '' : 'disabled'}>الإدارة</option>
            ${admDriversForAssign().filter((d) => d.active !== false).map((d) => `<option value="${esc(d.id)}" ${o.driverId === d.id ? 'selected' : ''}>${esc(d.name || d.phone)} — ${d.busy ? 'شايل أوردر (' + ar(d.n) + ')' : 'فاضي'}</option>`).join('')}
          </select>` : ''}
        </div>
      </div>`).join('') : admEmpty('مفيش طلبات لسه', 'أول ما عميل يعمل أوردر هيظهر هنا على طول.')}`;
}

/* ===== حفظ قسم / إضافة صنف على السيرفر ===== */
async function admSaveSection(cat) {
  const all = admProdRows().filter((p) => p.cat === cat);
  let ok = 0, fail = 0;
  for (const p of all) {
    const nameEl = document.querySelector('[data-adm-name="' + p.id + '"]');
    const priceEl = document.querySelector('[data-adm-price="' + p.id + '"]');
    const descEl = document.querySelector('[data-adm-desc="' + p.id + '"]');
    const name = nameEl ? nameEl.value.trim() : p.name;
    const price = priceEl ? Number(String(priceEl.value).replace(/[^0-9.]/g, '')) : p.price;
    const detail = descEl ? descEl.value.trim() : (p.detail || '');
    if (!name || !isFinite(price)) continue;
    if (name === p.name && price === p.price && detail === (p.detail || '')) continue;
    const rid = p.remoteId || (p.remote ? p.id : null);
    if (rid && typeof supaAuthCall === 'function') {
      const r = await supaAuthCall('/rest/v1/products?id=eq.' + encodeURIComponent(rid), {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { name: name, price: price, detail: detail }
      });
      if (r !== null) ok++; else fail++;
    } else {
      const local = products.find((x) => x.id === p.id);
      if (local) { local.name = name; local.price = price; local.desc = detail; ok++; }
    }
  }
  write(K.products, products);
  if (typeof supaSyncProducts === 'function') supaSyncProducts();
  await admLoadProductsRemote();
  renderAdminApp();
  if (fail) toast('بعض التعديلات مش راضية تتحفظ (' + ar(fail) + ')');
  else toast(ok ? 'القسم اتحفظ — ' + ar(ok) + ' تعديل' : 'مفيش تعديلات جديدة');
}

async function admCreateProduct() {
  const name = ($('#npName') || {}).value ? $('#npName').value.trim() : '';
  const priceRaw = ($('#npPrice') || {}).value ? $('#npPrice').value : '';
  const price = Number(String(priceRaw).replace(/[^0-9.]/g, ''));
  const cat = ($('#npCat') || {}).value || admNewFor;
  const detail = ($('#npDesc') || {}).value ? $('#npDesc').value.trim() : '';
  if (name.length < 2) { toast('اكتب اسم الصنف'); return; }
  if (!isFinite(price) || price <= 0) { toast('اكتب سعر صح'); return; }
  if (!cat) { toast('اختار القسم'); return; }
  const imgInput = $('#npImg');
  const addBtn = [...document.querySelectorAll('#page-admin button')].find((b) => b.innerText.trim() === 'أضف الصنف');
  let imageUrl = null;
  if (imgInput && imgInput.files && imgInput.files[0]) {
    if (addBtn) { addBtn.disabled = true; addBtn.textContent = 'بيجهّز الصورة…'; }
    const res = await admImageDataUrl(imgInput.files[0]);
    if (addBtn) { addBtn.textContent = 'بيتحمّل…'; }
    if (!res || !res.ok) {
      if (addBtn) { addBtn.disabled = false; addBtn.textContent = 'أضف الصنف'; }
      const why = (res && res.error) ? res.error : 'مش قادر أجهّز الصورة';
      admDbg('٤) وقفت: ' + why);
      toast(why);
      if (!confirm(why + '\n\nأحفظ الصنف من غير صورة؟')) return;
      imageUrl = null;
    } else {
      imageUrl = res.dataUrl;
      if (res.original) admDbg('٤) هيرفع الصورة الأصلية زي ما هي');
    }
  }
  if (typeof supaAuthCall !== 'function') { toast('محتاج تدخل الأول'); return; }
  admDbg('٤) بيرفع على السيرفر…' + (imageUrl ? (' · الصورة ' + Math.round(imageUrl.length / 1024) + 'KB') : ' · من غير صورة'));
  let rows = null, errStatus = 0, errText = '';
  try {
    const sess = (typeof supaSession === 'function') ? supaSession() : null;
    const tok = sess && (sess.access_token || sess.accessToken);
    const res = await fetch(SUPA.url + '/rest/v1/products', {
      method: 'POST',
      headers: { apikey: SUPA.key, Authorization: 'Bearer ' + (tok || SUPA.key), 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({ category: cat, name: name, price: price, detail: detail, image_url: imageUrl, available: true, sort_order: 500 })
    });
    errStatus = res.status;
    const txt = await res.text();
    if (res.ok) { try { rows = JSON.parse(txt); } catch (e) { rows = null; } }
    else { errText = String(txt || '').slice(0, 160); }
  } catch (e) { errText = String(e).slice(0, 160); }
  if (!Array.isArray(rows) || !rows.length) {
    if (addBtn) { addBtn.disabled = false; addBtn.textContent = 'أضف الصنف'; }
    toast(errStatus === 401 || errStatus === 403
      ? 'الجلسة خلصت (' + errStatus + ') — سجّل خروج وادخل تاني'
      : ('فشل الحفظ' + (errStatus ? ' (' + errStatus + ')' : '') + (errText ? ': ' + errText : '')));
    return;
  }
  admDbg('٥) اتحفظ على السيرفر ✓');
  admNewFor = null;
  await admLoadProductsRemote();
  if (typeof supaSyncProducts === 'function') supaSyncProducts();
  renderAdminApp();
  toast('الصنف اتضاف ووصل للسيرفر');
}

async function admDeleteProduct(id) {
  const row = admProdRows().find((x) => x.id === id);
  if (!row) return;
  if (!confirm('تحذف «' + row.name + '» من المنيو نهائي؟ الخطوة دي مش بترجع.')) return;
  if (row.remote && typeof supaAuthCall === 'function') {
    const r = await supaAuthCall('/rest/v1/products?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    if (r === null) { toast('مش قادر أحذف من السيرفر — جرّب تاني'); return; }
    await admLoadProductsRemote();
    if (typeof supaSyncProducts === 'function') supaSyncProducts();
  }
  if (typeof products !== 'undefined' && Array.isArray(products)) {
    /* بنشيل الصنف من الكاش المحلي بالـid وبالـremoteId كمان — الصنف اللي أصله من
       المنيو المدفون في app.js معاه id محلي مختلف ونفس الـremoteId */
    products = products.filter((x) => x.id !== id && String(x.remoteId || '') !== String(id));
    write(K.products, products);
  }
  renderAdminApp();
  toast('الصنف اتحذف');
}

/* نافذة تأكيد بالاسم — عشان محدش يحذف بالغلط */
function admConfirm(opts) {
  const old = document.getElementById('admConfirmWrap');
  if (old) old.remove();
  const wrap = document.createElement('div');
  wrap.id = 'admConfirmWrap';
  wrap.setAttribute('dir', 'rtl');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(23,19,15,.55);display:flex;align-items:center;justify-content:center;padding:18px';
  wrap.innerHTML = '<div style="background:#fff;border-radius:16px;max-width:360px;width:100%;padding:18px;font-family:Tahoma,system-ui,sans-serif;box-shadow:0 18px 40px rgba(0,0,0,.28)">'
    + '<div style="font-size:15px;font-weight:800;color:#17130f;margin-bottom:8px">' + esc(opts.title || 'تأكيد') + '</div>'
    + '<div style="font-size:13px;color:#5C4636;line-height:1.9;margin-bottom:16px">' + opts.body + '</div>'
    + '<div style="display:flex;gap:8px">'
    + '<button type="button" id="admConfirmOk" style="flex:1;background:#B02A2A;color:#fff;font-weight:800;border:0;border-radius:11px;padding:12px;font-family:inherit;font-size:14px">' + esc(opts.ok || 'تأكيد') + '</button>'
    + '<button type="button" id="admConfirmCancel" style="flex:1;background:#fff;color:#17130f;font-weight:800;border:1.5px solid #EDE1CD;border-radius:11px;padding:12px;font-family:inherit;font-size:14px">إلغاء</button>'
    + '</div></div>';
  document.body.appendChild(wrap);
  document.getElementById('admConfirmCancel').onclick = function () { wrap.remove(); };
  document.getElementById('admConfirmOk').onclick = async function () {
    const btn = document.getElementById('admConfirmOk');
    if (btn) { btn.disabled = true; btn.textContent = 'بيبعت…'; }
    wrap.remove();
    try { await opts.onOk(); } catch (e) { toast('حصلت مشكلة — جرّب تاني'); }
  };
}

function admDbg(msg) {
  try {
    const el = document.getElementById('imgDbg');
    if (!el) return;
    el.style.display = 'block';
    el.textContent = String(msg);
  } catch (e) {}
}

function admImageDataUrl(file) {
  /* صور الموبايل بتيجي ٣–٦ ميجا وأحيانًا HEIC. بنصغّرها في المتصفح قبل الرفع،
     ولو التصغير فشل بنرفع الملف زي ما هو بدل ما العملية توقف في نصها من غير أي رسالة. */
  return new Promise((resolve) => {
    const kb = file ? Math.round(file.size / 1024) : 0;
    admDbg('١) اختيار: ' + (file ? (file.name + ' · ' + kb + 'KB · ' + (file.type || 'نوع غير معروف')) : 'مفيش ملف'));
    if (!file) { resolve({ ok: false, error: 'مفيش صورة مختارة' }); return; }
    if (file.size > 40 * 1024 * 1024) { resolve({ ok: false, error: 'الصورة كبيرة أوي (' + Math.round(kb / 1024) + ' ميجا) — أقصى حاجة ٤٠ ميجا' }); return; }

    const asOriginal = (why) => {
      if (file.size > 4 * 1024 * 1024) {
        admDbg('٣) ' + why + ' — والملف أكبر من ٤ ميجا فمش هينفع يترفع زي ما هو');
        resolve({ ok: false, error: why + ' — وصوّرها تاني بجودة أقل' });
        return;
      }
      admDbg('٣) ' + why + ' — هرفع الملف زي ما هو (' + kb + 'KB)');
      const fr = new FileReader();
      fr.onload = () => {
        const out = String(fr.result || '');
        if (!out || out.length < 100) { resolve({ ok: false, error: why }); return; }
        resolve({ ok: true, dataUrl: out, original: true });
      };
      fr.onerror = () => resolve({ ok: false, error: why });
      try { fr.readAsDataURL(file); } catch (e) { resolve({ ok: false, error: why }); }
    };

    const rd = new FileReader();
    rd.onerror = () => asOriginal('مش قادر أقرأ الملف من الموبايل');
    rd.onload = () => {
      const img = new Image();
      let settled = false;
      const timer = setTimeout(() => { if (settled) return; settled = true; asOriginal('الصورة خدت وقت طويل وهي بتتفك'); }, 20000);
      img.onload = () => {
        if (settled) return; settled = true; clearTimeout(timer);
        try {
          admDbg('٢) الصورة اتقرأت: ' + img.width + '×' + img.height);
          const max = 1000;
          const r = Math.min(max / (img.width || max), max / (img.height || max), 1);
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round((img.width || max) * r));
          c.height = Math.max(1, Math.round((img.height || max) * r));
          const ctx = c.getContext('2d');
          if (!ctx) throw new Error('canvas مش شغال');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          let q = 0.8;
          let out = c.toDataURL('image/jpeg', q);
          let guard = 0;
          while (out.length > 700000 && guard < 5) { q -= 0.12; out = c.toDataURL('image/jpeg', Math.max(0.4, q)); guard++; }
          if (!out || out.length < 100) throw new Error('الناتج فاضي');
          admDbg('٣) اتصغرت لـ' + c.width + '×' + c.height + ' · ' + Math.round(out.length / 1024) + 'KB');
          resolve({ ok: true, dataUrl: out, w: c.width, h: c.height });
        } catch (e) {
          asOriginal('التصغير فشل (' + String((e && e.message) || e).slice(0, 60) + ')');
        }
      };
      img.onerror = () => {
        if (settled) return; settled = true; clearTimeout(timer);
        asOriginal('المتصفح مش قادر يفتح نوع الصورة ده (' + (file.type || 'غير معروف') + ')');
      };
      try { img.src = String(rd.result || ''); } catch (e) { if (!settled) { settled = true; clearTimeout(timer); asOriginal('مش قادر أفتح الصورة'); } }
    };
    try { rd.readAsDataURL(file); } catch (e) { asOriginal('مش قادر أقرأ الملف'); }
  });
}

function admProductsFresh() {
  const list = admRead('kh_products', null);
  if (Array.isArray(list) && list.length) {
    /* ندمج الصور اللي في الميموري لو التخزين أقدم */
    return list.map((p) => {
      const mem = (typeof products !== 'undefined' ? products : []).find((x) => x.id === p.id);
      return mem && mem.img && !p.img ? Object.assign({}, p, { img: mem.img }) : p;
    });
  }
  return (typeof products !== 'undefined' ? products : []);
}

let admProductsRemote = null;
let admNewFor = null;

async function admLoadProductsRemote() {
  const sel = '/rest/v1/products?select=id,category,name,detail,price,image_url,available,sort_order&order=sort_order';
  let rows = null;
  /* اللوحة بتقرا بجلسة الأدمن الأول (بتشوف كل حاجة)، وبعدها القراءة العامة كخطة بديلة */
  if (typeof supaSession === 'function' && supaSession() && typeof supaAuthCall === 'function') {
    rows = await supaAuthCall(sel);
  }
  if (!Array.isArray(rows) && typeof supaCall === 'function') rows = await supaCall(sel);
  if (Array.isArray(rows)) admProductsRemote = rows;
  return admProductsRemote;
}

function admProdRows() {
  if (admProductsRemote && admProductsRemote.length) {
    return admProductsRemote.map((r) => ({
      id: r.id, cat: r.category, name: r.name, price: Number(r.price),
      /* لو الصنف على السيرفر من غير صورة، نعرض صورته المدفونة في المنيو بدل مربع فاضي */
      img: r.image_url || ((typeof DEFAULT_PRODUCTS !== 'undefined' ? (DEFAULT_PRODUCTS.find((x) => String(x.name).trim() === String(r.name).trim()) || {}).img : '') || ''),
      detail: r.detail || '', available: r.available !== false, remote: true
    }));
  }
  return admProductsFresh().map((p) => ({ id: p.id, cat: p.cat, name: p.name, price: Number(p.price), img: p.img, detail: p.desc || '', available: prodAvailable(p.id), remote: false }));
}

function admProdRow(p) {
  return `
    <div class="ad-card" style="padding:10px">
      <div class="ad-row1">
        ${p.img ? `<img src="${esc(p.img)}" alt="" class="ad-thumb" />` : `<div class="ad-thumb" style="background:#f0e4cc"></div>`}
        <div style="flex:1;min-width:0">
          <input class="input ad-in" value="${esc(p.name)}" data-adm-name="${esc(p.id)}" />
        </div>
        <input class="input ad-in ad-price" value="${esc(p.price)}" inputmode="numeric" data-adm-price="${esc(p.id)}" style="max-width:88px" />
      </div>
      <textarea class="input ad-in" rows="2" data-adm-desc="${esc(p.id)}" placeholder="وصف المنتج (اختياري) — المكونات والتحضير" style="margin-top:6px;font-size:12px;min-height:46px;resize:vertical">${esc(p.detail || '')}</textarea>
      <div class="ad-actions" style="margin-top:8px">
        <button type="button" class="mini ghost" data-adm-imgpick="${esc(p.id)}">غيّر الصورة</button>
        <button type="button" class="mini ghost" data-adm-imgcam="${esc(p.id)}">كاميرا</button>
        <input id="img-${esc(p.id)}" type="file" accept="image/*" data-adm-img="${esc(p.id)}" style="position:absolute;opacity:0;width:1px;height:1px;overflow:hidden" tabindex="-1" aria-hidden="true" />
        <button class="mini ${p.available ? 'ok' : 'bad'}" data-adm-avail="${esc(p.id)}">${p.available ? 'متاح' : 'مش متاح'}</button>
        <button type="button" class="mini bad" data-adm-del="${esc(p.id)}">حذف</button>
      </div>
    </div>`;
}

/* صورة القسم: بتتحفظ على كل أصناف القسم في السيرفر (image_url)، فتظهر في صفحة القسم
   وفي صورة القسم بالرئيسية، ولو اترجعت للأصلية بترجع صورة القسم الافتراضية */
async function admSetCategoryImage(cat, dataUrl) {
  const rows = admProdRows().filter((p) => p.cat === cat && p.remote);
  if (!rows.length) { toast('مفيش أصناف على السيرفر في القسم ده'); return; }
  if (typeof supaAuthCall !== 'function' || !supaSession()) { toast('محتاج تدخل بالإيميل والباسورد الأول'); return; }
  let ok = 0, fail = 0;
  for (const r of rows) {
    const res = await supaAuthCall('/rest/v1/products?id=eq.' + encodeURIComponent(r.id), {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { image_url: dataUrl }
    });
    if (res === null) fail++; else ok++;
  }
  /* نحدّث نسخة الجهاز فورًا */
  try {
    if (typeof products !== 'undefined' && Array.isArray(products)) {
      const catObj = (typeof CATEGORIES !== 'undefined') ? CATEGORIES.find((c) => c.id === cat) : null;
      products.forEach((p) => {
        if (p.cat !== cat) return;
        if (dataUrl) p.img = dataUrl;
        else if (catObj && catObj.img) p.img = catObj.img;
      });
      write(K.products, products);
    }
  } catch (e) {}
  await admLoadProductsRemote();
  if (typeof supaSyncProducts === 'function') supaSyncProducts();
  renderAdminApp();
  if (fail) toast('اتغيّرت ' + ar(ok) + ' صنف، و' + ar(fail) + ' مش وصلوا للسيرفر — جرّب تاني');
  else toast(dataUrl ? 'صورة القسم اتغيّرت على ' + ar(ok) + ' صنف' : 'صورة القسم رجعت للأصلية');
}

function admProducts() {
  const all = admProdRows();
  const cats = (typeof CATEGORIES !== 'undefined' ? CATEGORIES : []).map((c) => c.id);
  const extra = [...new Set(all.map((p) => p.cat))].filter((c) => cats.indexOf(c) < 0);
  const order = cats.concat(extra);
  const nameOf = (id) => (typeof CATEGORIES !== 'undefined' ? ((CATEGORIES.find((c) => c.id === id) || {}).name || id) : id);
  return `
    ${admHead('المنتجات والأسعار')}
    <div id="imgDbg" class="ad-sub" style="display:none;font-family:monospace;font-size:10.5px;color:#8a6a1e;background:#FFF8EC;border:1px dashed #E0C890;border-radius:8px;padding:6px;margin-bottom:8px;white-space:pre-wrap"></div>
    <p class="hint" style="margin-bottom:12px">كل قسم لوحده. تعدّل الاسم والسعر والإتاحة، وتضيف صنف جديد جوّه القسم — والتغيير بيوصل لتطبيق العميل من السيرفر.</p>
    ${order.map((cat) => {
      const list = all.filter((p) => p.cat === cat);
      return `
      <div class="ad-card" style="background:#f8f2e6">
        <div class="ad-row1" style="margin-bottom:6px;flex-wrap:wrap;gap:6px">
          <b style="font-size:14.5px">${esc(nameOf(cat))}</b>
          <span class="chip">${ar(list.length)} صنف</span>
        </div>
        <div class="ad-actions" style="margin:0 0 8px;flex-wrap:wrap;gap:6px">
          <button class="mini ghost" data-adm-catimgpick="${esc(cat)}" style="white-space:nowrap">غيّر صورة القسم</button>
          <button class="mini ghost" data-adm-catimgreset="${esc(cat)}" style="white-space:nowrap">صورة القسم الأصلية</button>
          <button class="mini ok" data-adm-newprod="${esc(cat)}" style="white-space:nowrap">+ إضافة منتج</button>
          <input id="catimg-${esc(cat)}" type="file" accept="image/*" data-adm-catimg="${esc(cat)}" style="position:absolute;opacity:0;width:1px;height:1px;overflow:hidden" tabindex="-1" aria-hidden="true" />
        </div>
        ${admNewFor === cat ? admNewProductForm(cat) : ''}
        ${list.map(admProdRow).join('') || '<div class="ad-sub">مفيش أصناف في القسم ده.</div>'}
        <button class="mini ghost" data-adm-save-cat="${esc(cat)}" style="width:100%;margin-top:6px">حفظ القسم</button>
      </div>`;
    }).join('')}
    <button class="mini ghost" id="admAddSection" style="width:100%;margin-top:6px">+ إضافة منتج واختيار القسم بنفسي</button>
    ${admNewFor === '__pick' ? admNewProductForm('') : ''}`;
}

function admNewProductForm(cat) {
  return `
  <div class="ad-card" style="border:1px dashed #d9c9a8">
    <div class="ad-sub" style="margin-bottom:6px">صنف جديد</div>
    <div class="field"><input class="input" id="npName" placeholder="اسم الصنف" /></div>
    <div class="field"><input class="input" id="npPrice" placeholder="السعر" inputmode="numeric" /></div>
    <div class="field"><select class="input" id="npCat">
      <option value="">اختار القسم…</option>
      ${(typeof CATEGORIES !== 'undefined' ? CATEGORIES : []).map((c) => `<option value="${esc(c.id)}" ${c.id === cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
    </select></div>
    <div class="field"><textarea class="input" id="npDesc" rows="2" placeholder="وصف المنتج (اختياري) — المكونات والتحضير" style="min-height:52px;resize:vertical"></textarea></div>
    <div class="field">
      <div class="ad-actions" style="margin-bottom:6px">
        <button type="button" class="mini ok" id="npImgPick">اختار صورة</button>
        <button type="button" class="mini ghost" id="npImgCam">صورة من الكاميرا</button>
        <button type="button" class="mini bad" id="npImgClear" style="display:none">شيل الصورة</button>
      </div>
      <input id="npImg" type="file" accept="image/*" style="position:absolute;opacity:0;width:1px;height:1px;overflow:hidden" tabindex="-1" aria-hidden="true" />
      <div id="npImgName" class="ad-sub">مفيش صورة مختارة</div>
      <div id="imgDbg" class="ad-sub" style="display:none;font-family:monospace;font-size:10.5px;color:#8a6a1e;background:#FFF8EC;border:1px dashed #E0C890;border-radius:8px;padding:6px;margin-top:6px;white-space:pre-wrap"></div>
      <img id="npImgPreview" alt="" style="display:none;width:76px;height:76px;object-fit:cover;border-radius:10px;margin-top:6px;border:1px solid #e9ddc9" />
    </div>
    <div class="ad-actions">
      <button class="mini ok" id="npSave">أضف الصنف</button>
      <button class="mini ghost" id="npCancel">إلغاء</button>
    </div>
  </div>`;
}

function admCustomersScreen() {
  const all = admCustList();
  const q = String(admCustQuery || '').trim().toLowerCase();
  const list = q ? all.filter((c) => String(c.name || '').toLowerCase().includes(q) || String(c.phone || '').includes(q)) : all;
  return `
    ${admHead('العملاء')}
    <div class="ad-card" style="padding:10px">
      <input class="input" id="admCustSearch" placeholder="ابحث بالاسم أو التليفون" value="${esc(admCustQuery || '')}" />
      <div class="ad-sub" style="margin-top:6px">${ar(all.length)} عميل مسجّل — منهم ${ar(all.filter((c) => c.count > 0).length)} طلبوا فعلاً</div>
    </div>
    ${list.length ? list.map((c) => `
      <div class="ad-card" style="padding:0">
        <button class="ad-click" data-adm-cust="${esc(c.phone)}" style="padding:12px">
          <div class="ad-row1"><b>${esc(c.name || 'عميل')}</b><b style="margin-inline-start:auto;font-size:12.5px;color:${c.count ? 'inherit' : '#8a7d70'}">${c.count ? money(c.total) : 'عميل جديد'}</b></div>
          <div class="ad-sub" dir="ltr" style="text-align:start">${esc(c.phone)}</div>
          <div class="ad-sub">${ar(c.count)} أوردر · ${c.total ? 'دفع ' + money(c.total) : 'لسه مطلبش'}${c.registeredAt ? ' · سجّل ' + esc(admTime(c.registeredAt)) : ''}</div>
        </button>
        <div class="ad-actions" style="padding:0 12px 11px">
        </div>
      </div>`).join('') : admEmpty('مفيش عملاء لسه', 'أي عميل يعمل أوردر من التطبيق بيتسجل هنا بتليفونه.')}`;
}

function admCustomer(phone) {
  const c = admCustList().find((x) => x.phone === phone);
  const hisOrders = admOrdersSource().filter((o) => String(o.phone || '').trim() === phone);
  return `
    ${admHead(c ? (c.name || phone) : phone, 'customers')}
    ${c ? `<div class="ad-stats">
      <div class="ad-stat"><b>${ar(c.count)}</b><span>أوردر</span></div>
      <div class="ad-stat"><b>${money(c.total)}</b><span>إجمالي</span></div>
      <div class="ad-stat"><b>${esc(admTime(c.last).split(',')[0] || '-')}</b><span>آخر أوردر</span></div>
    </div>` : ''}
    <div class="ad-sub" dir="ltr" style="text-align:start;margin:10px 0">${esc(phone)}</div>
    ${c && c.address ? `<div class="ad-sub" style="margin-bottom:10px">${esc(c.address)}</div>` : ''}
    <button class="btn ghost sm" data-adm-chat="${esc(phone)}" style="width:100%;margin-bottom:10px">افتح الشات معاه</button>
    ${(admSuspCust[String(phone).replace(/[^0-9]/g, '')] ? `
    <button class="btn sm" data-adm-suspcust="${esc(phone)}" style="width:100%;margin-bottom:8px;background:#E8F5EC;color:#1F7A4D;border:1.5px solid #C6E5D3;box-shadow:none">تنشيط حساب العميل</button>
    <div class="ad-sub" style="text-align:center;margin-bottom:10px">الحساب <b style="color:#B8860B">موقوف</b> — العميل مش قادر يستخدم التطبيق</div>` : `
    <button class="btn sm" data-adm-suspcust="${esc(phone)}" style="width:100%;margin-bottom:8px;background:#FFF7E0;color:#8A6A1E;border:1.5px solid #F0DFB8;box-shadow:none">إيقاف حساب العميل</button>`)}
    <button class="btn sm" data-adm-delcust="${esc(phone)}" data-adm-delcustname="${esc((c && c.name) || '')}" data-adm-delcustn="${c ? c.count : 0}" style="width:100%;margin-bottom:12px;background:#FDECEC;color:#B02A2A;border:1.5px solid #F6D2D2;box-shadow:none">حذف العميل من السيستم</button>
    ${hisOrders.map((o) => `
      <div class="ad-card">
        <div class="ad-row1"><b>${esc(o.code)}</b><span class="chip ${admSt(o.status).cls}">${admSt(o.status).label}</span><b style="margin-inline-start:auto">${money(o.total)}</b></div>
        <div class="ad-sub">${(o.items || []).map((i) => esc(i.name) + ' ×' + ar(i.qty)).join(' · ')}</div>
        <div class="ad-actions"><button type="button" class="mini ghost" data-adm-print="${esc(o.id)}">طباعة</button><button type="button" class="mini ghost" data-adm-omsg="${esc(o.id)}" data-adm-omsgcode="${esc(o.code)}">شات الطلب</button></div>
      </div>`).join('')}`;
}

/* ===== الإعدادات ===== */
let admSet = null;        /* كاش الإعدادات من السيرفر */
let admSetBusy = false;

const ADM_DAYS = [
  { k: 'sat', n: 'السبت' }, { k: 'sun', n: 'الأحد' }, { k: 'mon', n: 'الاتنين' },
  { k: 'tue', n: 'التلات' }, { k: 'wed', n: 'الأربع' }, { k: 'thu', n: 'الخميس' }, { k: 'fri', n: 'الجمعة' }
];

function admSetGet(key, fallback) {
  const v = admSet && admSet[key];
  return (v === undefined || v === null) ? fallback : v;
}

function admSettingsScreen() {
  if (!admSet) {
    if (!admSetBusy && typeof supaSettings === 'function') {
      admSetBusy = true;
      supaSettings().then((m) => { admSet = m || {}; admSetBusy = false; if (admScreen === 'settings') renderAdminApp(); }).catch(() => { admSetBusy = false; });
    }
    return admHead('الإعدادات', 'home') + '<div class="ad-sub">بيتحمّل…</div>';
  }
  const brand = admSetGet('brand', {});
  const del = admSetGet('delivery', {});
  const store = admSetGet('store', {});
  const contact = admSetGet('contact', {});
  const hours = store.hours || {};
  const field = (label, path, val, ph, type) => `
    <div class="field" style="margin-bottom:10px">
      <label class="label">${esc(label)}</label>
      <input class="input" data-set="${path}" type="${type || 'text'}" value="${esc(val == null ? '' : val)}" placeholder="${esc(ph || '')}" />
    </div>`;
  return `
    ${admHead('الإعدادات', 'home')}
    <div class="ad-note">أي تعديل هنا بيظهر عند الزبون فورًا — التطبيق بيقرا من نفس الجدول.</div>

    <div class="ad-h">هوية المتجر</div>
    <div class="ad-card">
      ${field('اسم المطعم', 'brand.name', brand.name, 'كشري هند')}
      ${field('رابط اللوجو', 'brand.logo', brand.logo, 'https://…')}
      ${field('رابط صورة الغلاف', 'brand.cover', brand.cover, 'https://…')}
      ${field('اللون الأساسي', 'brand.color', brand.color, '#D4AF37', 'color')}
    </div>

    <div class="ad-h">التوصيل</div>
    <div class="ad-card">
      ${field('نص وقت التوصيل', 'delivery.time', del.time, '٤٥ لـ ٦٠ دقيقة')}
      ${field('رسوم التوصيل (ج)', 'delivery.fee', del.fee, '0', 'number')}
      ${field('الحد الأدنى للطلب (ج)', 'delivery.min', del.min, '0', 'number')}
      ${field('توصيل مجاني فوق (ج)', 'delivery.freeOver', del.freeOver, '0', 'number')}
    </div>

    <div class="ad-h">المواعيد</div>
    <div class="ad-card">
      <label class="ad-row1" style="gap:8px;align-items:center">
        <span>المتجر مقفول دلوقتي (إيقاف الطلبات)</span>
        <input type="checkbox" data-set="store.closed" ${store.closed ? 'checked' : ''} style="width:20px;height:20px" />
      </label>
      ${ADM_DAYS.map((d) => {
        const h = hours[d.k] || {};
        return `<div class="ad-row1" style="gap:6px;align-items:center;margin-top:8px">
          <label style="display:flex;align-items:center;gap:6px;flex:none">
            <input type="checkbox" data-set="hours.${d.k}.on" ${h.on === false ? '' : 'checked'} />
            <span style="font-size:12.5px;font-weight:700">${d.n}</span>
          </label>
          <input class="input" data-set="hours.${d.k}.open" value="${esc(h.open || '10:00')}" style="flex:1;padding:7px 8px;font-size:12px" />
          <input class="input" data-set="hours.${d.k}.close" value="${esc(h.close || '23:00')}" style="flex:1;padding:7px 8px;font-size:12px" />
        </div>`;
      }).join('')}
    </div>

    <div class="ad-h">التواصل</div>
    <div class="ad-card">
      ${field('رقم التواصل', 'contact.phone', contact.phone || '01005703783', '01005703783')}
      ${field('الإيميل', 'contact.email', contact.email, 'name@mail.com', 'email')}
      <div class="ad-sub">الشات اللي جوه التطبيق شغال من تبويب «الشات».</div>
    </div>

    <button class="btn" id="admSetSave" style="width:100%;margin-top:6px">حفظ الإعدادات</button>
    <div class="ad-sub" id="admSetMsg" style="text-align:center;margin-top:8px"></div>`;
}

/* قراءة قيم الفورم وكتابتها */
async function admSaveSettings() {
  const page = document.getElementById('page-admin');
  if (!page) return;
  const val = (sel) => { const el = page.querySelector(sel); return el ? el.value.trim() : ''; };
  const chk = (sel) => { const el = page.querySelector(sel); return el ? !!el.checked : false; };
  const brand = {
    name: val('[data-set="brand.name"]'),
    logo: val('[data-set="brand.logo"]'),
    cover: val('[data-set="brand.cover"]'),
    color: val('[data-set="brand.color"]')
  };
  const delivery = {
    time: val('[data-set="delivery.time"]'),
    fee: Number(val('[data-set="delivery.fee"]')) || 0,
    min: Number(val('[data-set="delivery.min"]')) || 0,
    freeOver: Number(val('[data-set="delivery.freeOver"]')) || 0
  };
  const store = { closed: chk('[data-set="store.closed"]'), hours: {} };
  ADM_DAYS.forEach((d) => {
    store.hours[d.k] = {
      on: chk('[data-set="hours.' + d.k + '.on"]'),
      open: val('[data-set="hours.' + d.k + '.open"]'),
      close: val('[data-set="hours.' + d.k + '.close"]')
    };
  });
  const contact = { phone: val('[data-set="contact.phone"]'), email: val('[data-set="contact.email"]') };

  const msg = document.getElementById('admSetMsg');
  if (msg) msg.textContent = 'بيتحفظ…';
  const results = await Promise.all([
    supaSettingsWrite('brand', brand),
    supaSettingsWrite('delivery', delivery),
    supaSettingsWrite('store', store),
    supaSettingsWrite('contact', contact)
  ]);
  const ok = results.every((r) => r !== null);
  if (ok) {
    admSet = Object.assign({}, admSet, { brand, delivery, store, contact });
    admLogAdd('الإعدادات', 'تعديل الهوية/التوصيل/المواعيد/التواصل');
  }
  if (msg) msg.textContent = ok ? 'اتحفظ ✓ وظهر عند الزبون فورًا' : 'مش قادر أحفظ — اتأكد إنك داخل بحساب الأدمن';
}

/* ===== أكواد الخصم ===== */
let admCouponsData = null;
let admCouponsBusy = false;

function admCouponsScreen() {
  if (!admCouponsData) {
    if (!admCouponsBusy && typeof supaCoupons === 'function') {
      admCouponsBusy = true;
    }
    return admHead('أكواد الخصم', 'home') + '<div class="ad-sub">بيتحمّل…</div>';
  }
  const list = admCouponsData;
  return `
    ${admHead('أكواد الخصم', 'home')}
    <div class="ad-card">
      <div class="field"><label class="label">الكود</label><input class="input" id="cpCode" placeholder="HIND10" /></div>
      <div class="ad-row1" style="gap:8px">
        <div class="field" style="flex:1"><label class="label">النوع</label>
          <select class="input" id="cpKind"><option value="percent">نسبة %</option><option value="amount">مبلغ ج</option></select>
        </div>
        <div class="field" style="flex:1"><label class="label">القيمة</label><input class="input" id="cpValue" type="number" placeholder="10" /></div>
      </div>
      <div class="ad-row1" style="gap:8px">
        <div class="field" style="flex:1"><label class="label">حد أدنى (ج)</label><input class="input" id="cpMin" type="number" placeholder="0" /></div>
        <div class="field" style="flex:1"><label class="label">ينتهي في</label><input class="input" id="cpExp" type="date" /></div>
      </div>
      <button class="btn" id="cpAdd" style="width:100%">إضافة الكود</button>
    </div>
    ${list.length ? list.map((c) => `
      <div class="ad-card">
        <div class="ad-row1">
          <b dir="ltr">${esc(c.code)}</b>
          <span class="chip ${c.active ? 'delivered' : 'rejected'}">${c.active ? 'شغّال' : 'موقوف'}</span>
          <b style="margin-inline-start:auto">${c.kind === 'percent' ? ar(c.value) + '%' : money(c.value)}</b>
        </div>
        <div class="ad-sub">حد أدنى ${money(c.min_total || 0)}${c.expires_at ? ' · ينتهي ' + esc(String(c.expires_at).slice(0, 10)) : ''}</div>
        <div class="ad-actions">
          <button class="mini ghost" data-cp-toggle="${esc(c.id)}" data-cp-active="${c.active ? '1' : '0'}">${c.active ? 'إيقاف' : 'تشغيل'}</button>
          <button class="mini bad" data-cp-del="${esc(c.id)}">حذف</button>
        </div>
      </div>`).join('') : admEmpty('مفيش أكواد لسه', 'أضف أول كود من الفورم فوق.')}`;
}

/* ===== الأسئلة الشائعة ===== */
let admFaq = [];
async function admLoadFaq() {
  if (typeof supaAuthCall !== 'function' || typeof supaSession !== 'function' || !supaSession()) return;
  try {
    const r = await supaAuthCall('/rest/v1/faq?select=id,q,a,sort,active&order=sort.asc,created_at.asc', { method: 'GET' });
    if (Array.isArray(r)) admFaq = r;
  } catch (e) {}
}
function admFaqScreen() {
  return `
    ${admHead('الأسئلة الشائعة', 'home')}
    <button class="btn" id="faqAdd" style="width:100%;margin-bottom:12px">+ سؤال جديد</button>
    ${admFaq.length ? admFaq.map((f, i) => `
      <div class="ad-card">
        <div class="ad-row1"><b style="font-size:13px">${esc(f.q)}</b>
          <span class="chip ${f.active ? 'delivered' : 'rejected'}" style="margin-inline-start:auto">${f.active ? 'ظاهر' : 'مخفي'}</span>
        </div>
        <div class="ad-sub" style="margin-top:4px">${esc(f.a)}</div>
        <div class="ad-actions">
          <button class="mini ghost" data-faq-edit="${esc(f.id)}">تعديل</button>
          <button class="mini ghost" data-faq-toggle="${esc(f.id)}">${f.active ? 'إخفاء' : 'إظهار'}</button>
          <button class="mini ghost" data-faq-up="${esc(f.id)}" ${i === 0 ? 'disabled' : ''}>فوق</button>
          <button class="mini ghost" data-faq-down="${esc(f.id)}" ${i === admFaq.length - 1 ? 'disabled' : ''}>تحت</button>
          <button class="mini bad" data-faq-del="${esc(f.id)}">حذف</button>
        </div>
      </div>`).join('') : admEmpty('مفيش أسئلة', 'اضغط «+ سؤال جديد» وزوّد أول سؤال.')}`;
}

async function admFaqSave(id, q, a) {
  const body = { q: q, a: a };
  const r = id
    ? await supaAuthCall('/rest/v1/faq?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body })
    : await supaAuthCall('/rest/v1/faq', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: Object.assign({ sort: (admFaq.length + 1) * 10, active: true }, body) });
  if (r === null) { toast('مش قادر أحفظ السؤال'); return false; }
  await admLoadFaq();
  await admLogAdd('الأسئلة الشائعة', (id ? 'تعديل سؤال: ' : 'إضافة سؤال: ') + q);
  return true;
}

/* ===== سجل التغييرات ===== */
let admChanges = [];
function admLogList() {
  return Array.isArray(admChanges) ? admChanges.slice(0, 100) : [];
}
async function admLoadChanges() {
  if (typeof supaAuthCall !== 'function' || typeof supaSession !== 'function' || !supaSession()) return;
  try {
    const r = await supaAuthCall('/rest/v1/rpc/admin_changes_list', { method: 'POST', body: { p_limit: 100 } });
    if (Array.isArray(r)) admChanges = r;
  } catch (e) {}
}
/* ===== الحسابات المحذوفة (استرجاع) ===== */
let admArchData = { customers: null, drivers: null, busy: false };

async function admLoadArchived(force) {
  if (admArchData.busy) return;
  if (!force && admArchData.customers && admArchData.drivers) return;
  if (typeof supaSession !== 'function' || !supaSession()) return;
  admArchData.busy = true;
  try {
    const [c, d] = await Promise.all([
      (typeof supaArchivedCustomersList === 'function') ? supaArchivedCustomersList() : null,
      (typeof supaArchivedDriversList === 'function') ? supaArchivedDriversList() : null
    ]);
    if (Array.isArray(c)) admArchData.customers = c;
    if (Array.isArray(d)) admArchData.drivers = d;
  } catch (e) {}
  admArchData.busy = false;
}

function admArchivedScreen() {
  const cust = admArchData.customers;
  const drv = admArchData.drivers;
  const loading = (cust === null || drv === null);
  const cRows = Array.isArray(cust) ? cust : [];
  const dRows = Array.isArray(drv) ? drv : [];
  return `
    ${admHead('الحسابات المحذوفة', 'home')}
    <div class="ad-note">أي حساب بيتحذف من اللوحة بيتحفظ هنا. الاسترجاع بيرجّع الحساب يشتغل على طول — العميل تطبيقه يفتح، والمندوب يدخل بحسابه.</div>
    <div class="ad-card">
      <div class="ad-row1"><b>العملاء المحذوفين</b><span class="chip" style="margin-inline-start:auto">${loading ? '…' : ar(cRows.length)}</span></div>
    </div>
    ${loading ? '' : (cRows.length ? cRows.map((c) => `
      <div class="ad-card">
        <div class="ad-row1"><b>${esc(c.name || 'عميل')}</b><span class="ad-sub" style="margin:0">${esc(c.archived_at ? admTime(Date.parse(c.archived_at) || 0) : '')}</span></div>
        <div class="ad-sub" dir="ltr" style="text-align:start">${esc(c.phone || '')}</div>
        <div class="ad-sub">${ar(Number(c.orders_count) || 0)} أوردر قبل الحذف${c.archived_by ? ' · اتحذف بواسطة ' + esc(c.archived_by) : ''}</div>
        <div class="ad-actions">
          <button class="mini ok" data-adm-rcust="${esc(c.phone || '')}" data-adm-rcustname="${esc(c.name || '')}">استرجاع</button>
        </div>
      </div>`).join('') : admEmpty('مفيش عملاء محذوفين', 'لو حذفت عميل من شاشة العملاء، هيظهر هنا وتقدر ترجّعه.'))}
    <div class="ad-card" style="margin-top:14px">
      <div class="ad-row1"><b>المناديب المحذوفين</b><span class="chip" style="margin-inline-start:auto">${loading ? '…' : ar(dRows.length)}</span></div>
    </div>
    ${loading ? '' : (dRows.length ? dRows.map((d) => `
      <div class="ad-card">
        <div class="ad-row1"><b>${esc(d.name || 'مندوب')}</b><span class="ad-sub" style="margin:0">${esc(d.archived_at ? admTime(Date.parse(d.archived_at) || 0) : '')}</span></div>
        <div class="ad-sub" dir="ltr" style="text-align:start">${esc(d.phone || '')}</div>
        <div class="ad-sub" dir="ltr" style="text-align:start">${esc(d.email || '')}</div>
        <div class="ad-actions">
          <button class="mini ok" data-adm-rdrv="${esc(d.id || '')}" data-adm-rdrvname="${esc(d.name || '')}">استرجاع</button>
        </div>
      </div>`).join('') : admEmpty('مفيش مناديب محذوفين', 'لو حذفت مندوب من شاشة المناديب، هيظهر هنا وتقدر ترجّعه.'))}`;
}

function admLogScreen() {
  const rows = admLogList();
  return `
    ${admHead('سجل التغييرات', 'home')}
    ${rows.length ? rows.map((r) => `
      <div class="ad-card">
        <div class="ad-row1"><b style="font-size:12.5px">${esc(r.what || '')}</b><span class="ad-sub" style="margin:0">${esc(r.who || '')}</span></div>
        <div class="ad-sub">${esc(r.section || '')} · ${esc(admTime(Date.parse(r.at) || 0))}</div>
      </div>`).join('') : admEmpty('السجل فاضي', 'أول تعديل في الإعدادات أو الأصناف هيتسجل هنا.')}`;
}

async function admLogAdd(section, what) {
  try {
    if (typeof supaAuthCall !== 'function') return;
    await supaAuthCall('/rest/v1/rpc/admin_log_change', { method: 'POST', body: { p_section: section, p_what: what } });
    await admLoadChanges();
  } catch (e) {}
}

async function admOpenOrderChat(orderId, code) {
  const rows = (typeof supaAuthCall === 'function')
    ? await supaAuthCall('/rest/v1/rpc/admin_msg_list', {
        method: 'POST',
        body: { p_order_id: orderId }
      })
    : null;
  const list = Array.isArray(rows) ? rows : [];
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  const rowsHtml = list.length
    ? list.map((m) => {
        const who = m.sender === 'customer' ? 'الزبون' : 'المندوب';
        const cls = m.sender === 'customer' ? '#FFF7E0' : '#E8F1FF';
        const t = new Date(m.created_at);
        const when = isNaN(t.getTime()) ? '' : t.toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
        return `<div style="background:${cls};border:1px solid #EADFCB;border-radius:10px;padding:8px 10px;margin-bottom:7px">
          <div style="font-size:10.5px;font-weight:800;color:#8a6a1f">${who} · ${when}</div>
          <div style="font-size:13px;line-height:1.7;margin-top:3px">${esc(m.body)}</div></div>`;
      }).join('')
    : '<div style="text-align:center;color:#8b7f70;font-size:12.5px;padding:18px">مفيش رسايل في الطلب ده.</div>';
  box.innerHTML = `<div style="background:#fff;border-radius:16px;max-width:440px;width:100%;max-height:80vh;display:flex;flex-direction:column;overflow:hidden">
    <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #EFE6D8">
      <b style="font-size:13.5px">شات الطلب ${esc(code || '')}</b>
      <button type="button" class="adm-chat-x" style="border:none;background:none;font-size:20px;line-height:1;cursor:pointer;color:#8b7f70">×</button>
    </div>
    <div style="padding:12px;overflow-y:auto">${rowsHtml}</div>
  </div>`;
  document.body.appendChild(box);
  box.addEventListener('click', (e) => {
    if (e.target === box || (e.target.closest && e.target.closest('.adm-chat-x'))) box.remove();
  });
}

function admDriversScreen() {
  const list = admDriversAll();
  return `
    ${admHead('المناديب')}
    <button class="btn" id="admAddDriver" style="width:100%;margin-bottom:12px">+ إضافة مندوب</button>
    <div class="ad-card" id="admShopRow">
      <div class="ad-row1"><b>الإدارة</b><span class="chip">توصيل من المحل</span></div>
      <div class="ad-sub">${admShopCountText()}</div>
    </div>
    ${list.length ? list.map((d) => {
      const st = admDriverStats(d.id);
      const rs = admDrvRemoteStats(d.id);
      const deliveredN = rs && typeof rs.delivered === 'number' ? rs.delivered : st.delivered;
      const activeN = rs && typeof rs.active_orders === 'number' ? rs.active_orders : st.active;
      return `
      <div class="ad-card">
        <button class="ad-click" data-adm-driver="${esc(d.id)}" style="display:block;width:100%;text-align:start">
          <div class="ad-drv">
            <span class="ad-ava">${esc((d.name || 'م').trim().charAt(0))}</span>
            <div style="flex:1;min-width:0">
              <div class="ad-row1" style="margin:0"><b>${esc(d.name || 'مندوب')}</b>
                <span class="chip ${d.active === false ? 'rejected' : 'delivered'}" style="margin-inline-start:auto">${d.active === false ? 'موقوف' : 'نشط'}</span>
              </div>
              <div class="ad-sub" dir="ltr" style="text-align:start">${esc(d.phone || '')}</div>
              <div class="ad-sub" style="color:#B8860B;font-weight:700">${admDrvRatingText(d.id)}</div>
            </div>
          </div>
        </button>
        <div class="ad-actions">
          <button class="mini ${d.active === false ? 'ok' : 'bad'}" data-adm-susp="${esc(d.id)}">${d.active === false ? 'تنشيط' : 'إيقاف'}</button>
          <button type="button" class="mini bad" data-adm-deldrv="${esc(d.id)}" data-adm-deldrvname="${esc(d.name || '')}">حذف</button>
          <span class="ad-sub">${ar(deliveredN)} أوردر مسلّم · ${ar(activeN)} معاه دلوقتي</span>
        </div>
      </div>`;
    }).join('') : admEmpty('مفيش مناديب مسجلين', 'دوس «إضافة مندوب» واعمل حساب للمندوب بإيميل وباسورد — وبعدها هيدخل بيهم من تطبيق المندوب.')}
    <p class="hint" style="margin-top:10px">الباسورد مش بيتخزن ولا بيظهر زي ما هو: بنحفظ بصمة مشفّرة (PBKDF2) بس، ومحدش يقدر يقرا الباسورد من التطبيق.</p>`;
}

function admDriverForm() {
  return `
    ${admHead('إضافة مندوب', 'drivers')}
    <div class="ad-note">الحساب ده بيتعمل من لوحة الإدارة بس. اكتب بيانات المندوب وسلّمه الإيميل والباسورد بنفسك — الباسورد مش هيتخزن ولا هيظهر تاني في التطبيق.</div>
    <div class="ad-form">
      <div class="field"><input class="input" id="drvName" placeholder="اسم المندوب" autocomplete="off" /></div>
      <div class="field"><input class="input" id="drvPhone" placeholder="رقم التليفون" inputmode="tel" dir="ltr" autocomplete="off" /></div>
      <div class="field"><input class="input" id="drvEmail" placeholder="الإيميل" inputmode="email" dir="ltr" autocomplete="off" /></div>
      <div class="field"><input class="input" id="drvPass" placeholder="الباسورد (٨ حروف على الأقل)" type="password" dir="ltr" autocomplete="new-password" /></div>
      <div class="field"><input class="input" id="drvPass2" placeholder="تأكيد الباسورد" type="password" dir="ltr" autocomplete="new-password" /></div>
      <button class="btn" id="drvSave" style="width:100%">إنشاء حساب المندوب</button>
    </div>`;
}

/* بصمة الباسورد: PBKDF2-SHA256 + ملح عشوائي — الباسورد نفسه مبيتخزنش */
async function admHashPassword(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iter = 120000;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, key, 256);
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { algo: 'PBKDF2-SHA256', iter, salt: hex(salt), hash: hex(bits) };
}

async function admCreateDriver() {
  const name = ($('#drvName') || {}).value ? $('#drvName').value.trim() : '';
  const phone = ($('#drvPhone') || {}).value ? $('#drvPhone').value.trim() : '';
  const email = ($('#drvEmail') || {}).value ? $('#drvEmail').value.trim().toLowerCase() : '';
  const pass = ($('#drvPass') || {}).value || '';
  const pass2 = ($('#drvPass2') || {}).value || '';
  if (name.length < 3) { toast('اكتب اسم المندوب'); return; }
  if (!/^0?1\d{9}$/.test(phone.replace(/[\s-]/g, ''))) { toast('رقم التليفون مش مظبوط'); return; }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('الإيميل مش مظبوط'); return; }
  if (pass.length < 8) { toast('الباسورد ٨ حروف على الأقل'); return; }
  if (pass !== pass2) { toast('الباسورد مش متطابق'); return; }
  const list = admDriversList();
  if (list.some((d) => String(d.email).toLowerCase() === email)) { toast('الإيميل ده متسجل لمندوب تاني'); return; }
  let creds;
  try { creds = await admHashPassword(pass); }
  catch (e) { toast('تعذّر تشفير الباسورد على الجهاز ده'); return; }
  const rec = { id: 'd' + Date.now(), name, phone, email, pass: creds, active: true, createdAt: Date.now() };
  list.push(rec);
  if (!admWrite(ADM_DRIVERS_KEY, list)) { toast('مساحة الجهاز امتلت'); return; }
  if (typeof supaAddDriver === 'function' && typeof supaSession === 'function' && supaSession()) {
    const row = await supaAddDriver(name, phone, email);
    if (row) {
      rec.remoteId = row.id;
      const login = await supaCreateDriverLogin(row.id, email, pass);
      rec.loginOk = !!(login && login.ok);
      admWrite(ADM_DRIVERS_KEY, list);
    }
    const drv = typeof supaAdminDrivers === 'function' ? await supaAdminDrivers() : null;
    if (Array.isArray(drv)) admRemoteDrivers = drv;
  }
  admScreen = 'drivers';
  renderAdminApp();
  if (!rec.remoteId) {
    const list2 = admDriversList().filter((x) => x.id !== rec.id);
    admWrite(ADM_DRIVERS_KEY, list2);
    renderAdminApp();
    toast('مش قادر أعمل حساب المندوب على السيرفر — مفيش حاجة اتحفظت. جرّب تاني.');
    return;
  }
  if (!rec.loginOk) {
    toast('اتعمل صف المندوب بس الدخول مش متفعّل — جرّب «إضافة مندوب» تاني بنفس الإيميل');
    return;
  }
  toast('اتعمل الحساب ✓ — المندوب يدخل بتطبيق المندوب بالإيميل والباسورد');
}


function admDriverPage(driverId) {
  const d = admDriversAll().find((x) => x.id === driverId);
  if (!d) return admHead('مندوب', 'drivers') + admEmpty('المندوب مش موجود', '');
  const st = admDriverStats(d.id);
  const rs = admDrvRemoteStats(d.id);
  const rDelivered = rs && typeof rs.delivered === 'number' ? rs.delivered : st.delivered;
  const rActive = rs && typeof rs.active_orders === 'number' ? rs.active_orders : st.active;
  const rCount = rs ? Number(rs.count) || 0 : st.ratings;
  const rAvg = rs ? Number(rs.avg) || 0 : (st.avg || 0);
  const rComments = rs && Array.isArray(rs.comments) ? rs.comments : [];
  const mine = (typeof orders !== 'undefined' ? orders : []).filter((o) => o.driverId === d.id);
  return `
    ${admHead(d.name || 'مندوب', 'drivers')}
    <div class="ad-card">
      <div class="ad-drv">
        <span class="ad-ava">${esc((d.name || 'م').trim().charAt(0))}</span>
        <div style="flex:1;min-width:0">
          <div class="ad-row1" style="margin:0"><b>${esc(d.name || '')}</b>
            <span class="chip ${d.active === false ? 'rejected' : 'delivered'}" style="margin-inline-start:auto">${d.active === false ? 'موقوف' : 'نشط'}</span>
          </div>
          <div class="ad-sub" dir="ltr" style="text-align:start">${esc(d.phone || '')}</div>
          <div class="ad-sub" dir="ltr" style="text-align:start">${esc(d.email || '')}</div>
        </div>
      </div>
      <div class="ad-actions">
        <button class="mini ${d.active === false ? 'ok' : 'bad'}" data-adm-susp="${esc(d.id)}">${d.active === false ? 'تنشيط الحساب' : 'إيقاف الحساب'}</button>
      </div>
    </div>
    <div class="ad-stats">
      <div class="ad-stat"><b>${ar(rDelivered)}</b><span>أوردر مسلّم</span></div>
      <div class="ad-stat"><b>${ar(rActive)}</b><span>معاه دلوقتي</span></div>
      <div class="ad-stat"><b>${rCount ? rAvg.toFixed(1) : '—'}</b><span>${rCount ? ar(rCount) + ' تقييم' : 'لسه مفيش تقييم'}</span></div>
    </div>
    <div class="section-title">تقييم العملاء</div>
    ${rCount ? `<div class="ad-card"><div style="color:#B8860B;font-size:20px">${admStars(rAvg)}</div><div class="ad-sub">متوسط ${rAvg.toFixed(1)} من ٥ · ${ar(rCount)} تقييم</div>${rComments.length ? rComments.map((c) => `<div class="ad-sub" style="border-top:1px dashed #e9ddc9;margin-top:9px;padding-top:9px"><b style="color:#B8860B">${admStars(c.stars)}</b><div style="margin-top:3px">${esc(c.comment || '')}</div></div>`).join('') : ''}</div>` : admEmpty('لسه مفيش تقييم', 'أول ما عميل يقيّم مندوب بعد التسليم، تقييمه يظهر هنا.')}
    ${st.comments.length ? st.comments.map((c) => `
      <div class="ad-card">
        <div class="ad-row1"><b style="color:#B8860B">${'★'.repeat(c.stars)}</b><span class="ad-sub" style="margin-inline-start:auto">${esc(c.code)}</span></div>
        <div class="ad-sub">${esc(c.text)}</div>
        <div class="ad-sub">${esc(admTime(c.ts))}</div>
      </div>`).join('') : ''}
    <div class="section-title">أوردراته</div>
    ${mine.length ? mine.map((o) => `
      <div class="ad-card">
        <div class="ad-row1"><b>${esc(o.code)}</b><span class="chip ${admSt(o.status).cls}">${admSt(o.status).label}</span><b style="margin-inline-start:auto">${money(o.total)}</b></div>
        <div class="ad-sub">${esc(o.name)} · ${esc(o.address)}</div>
      </div>`).join('') : '<p class="hint">لسه مفيش أوردرات مسندة له.</p>'}`;
}

function admChatList() {
  const threads = admThreads();
  return `
    ${admHead('الشات')}
    ${threads.length ? threads.map((t) => `
      <button class="ad-card ad-click" data-adm-chat="${esc(t.phone)}">
        <div class="ad-row1"><b dir="ltr" style="text-align:start">${esc(t.phone)}</b>
          ${t.unread ? `<span class="chip new" style="margin-inline-start:auto">${ar(t.unread)} جديد</span>` : ''}</div>
        <div class="ad-sub">${t.last ? esc(String(t.last.text || '').slice(0, 70)) : 'محادثة فاضية'}</div>
        <div class="ad-sub">${esc(admTime(t.last && t.last.ts))}</div>
      </button>`).join('') : admEmpty('مفيش محادثات لسه', 'لما عميل يكتب للمحل من صفحة الدعم، محادثته هتظهر هنا.')}`;
}

function admThreadView(phone) {
  const msgs = admThreadGet(phone);
  return `
    ${admHead('شات · ' + phone, 'chat')}
    <div class="ad-chat" id="admChatLog">
      ${msgs.length ? msgs.map((m) => `<div class="ad-msg ${m.role === 'admin' ? 'me' : 'them'}">${esc(m.text)}<span class="ad-ts">${esc(admTime(m.ts))}</span></div>`).join('') : '<div class="ad-sub">مفيش رسائل — اكتب أول رد.</div>'}
    </div>
    <form class="chat-input" id="admChatForm" onsubmit="return false">
      <input id="admChatInput" placeholder="اكتب ردك للعميل…" autocomplete="off" />
      <button type="submit" aria-label="ابعت">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 3 10.5l7 3 3 7z"/><path d="m10 13.5 4-4"/></svg>
      </button>
    </form>
    <p class="hint" style="margin-top:8px">الرد بيظهر للعميل في الشات على الجهاز ده. على جهازين مختلفين محتاج قاعدة البيانات (Supabase) — مش بيدّعي إنه شغال قبل كده.</p>`;
}

/* ---------- الرسم ---------- */
let admRemoteOrders = null;
let admOrdersRevision = 0;
let admRemoteDrivers = null;
/* العملاء المؤرشفين (تليفون → 1) — بيتملوا من السيرفر */
let admArchivedCust = {};
let admRegCustomers = null;
let admCustQuery = '';
let admNotifs = null;
let admDrvStats = {};
let admNotifAud = 'drivers';
let admLoading = false;

/* حالات زيادة خاصة بالإسناد (لو STATUS القديم مالوش ليبل) */
const ADM_STATUS_EXTRA = {
  assigned: { label: 'اتسند لمندوب', cls: 'accepted' },
  queued: { label: 'في الطابور', cls: 'new' },
  picked: { label: 'مع المندوب', cls: 'accepted' }
};
function admSt(s) { return (typeof STATUS !== 'undefined' && STATUS[s]) || ADM_STATUS_EXTRA[s] || (typeof STATUS !== 'undefined' ? STATUS.new : { label: s, cls: 'new' }); }

function admDriversAll() {
  if (admRemoteDrivers && admRemoteDrivers.length) {
    return admRemoteDrivers.map((d) => ({ id: d.id, name: d.name, phone: d.phone, email: d.email, active: !d.suspended, remote: true, active_orders: Number(d.active_orders) || 0 }));
  }
  return admDriversList().map((d) => ({ id: d.id, name: d.name, phone: d.phone, email: d.email, active: d.active !== false, remote: false, active_orders: 0 }));
}

function admDriversForAssign() {
  if (admRemoteDrivers && admRemoteDrivers.length) {
    return admRemoteDrivers.map((d) => ({
      id: d.id, name: d.name, phone: d.phone, active: !d.suspended,
      busy: Number(d.active_orders) > 0, n: Number(d.active_orders) || 0, remote: true
    }));
  }
  return admDriversList().map((d) => ({ id: d.id, name: d.name, phone: d.phone, active: d.active !== false, busy: false, n: 0 }));
}

async function admLoadRemote() {
  const orderRevision = admOrdersRevision;
  if (typeof supaSession !== 'function' || !supaSession()) return;
  const [rows, drv, nf] = await Promise.all([
    typeof supaAdminOrders === 'function' ? supaAdminOrders() : null,
    typeof supaAdminDrivers === 'function' ? supaAdminDrivers() : null,
    typeof supaNotifsAdmin === 'function' ? supaNotifsAdmin() : null
  ]);
  if (Array.isArray(rows) && orderRevision === admOrdersRevision) admRemoteOrders = rows;
  if (Array.isArray(drv)) admRemoteDrivers = drv;
  if (Array.isArray(nf)) admNotifs = nf;
  if (Array.isArray(drv) && typeof supaDriverStats === 'function') {
    const pairs = await Promise.all(drv.map(async (d) => [d.id, await supaDriverStats(d.id)]));
    const map = {};
    pairs.forEach(([id, st]) => { if (st) map[id] = st; });
    admDrvStats = map;
  }
  try {
    if (typeof supaAuthCall === 'function') {
      const reg = await supaAuthCall('/rest/v1/customers?select=phone,name,created_at,last_seen,suspended&order=created_at.desc&limit=2000');
      if (Array.isArray(reg)) {
        admRegCustomers = reg;
        const sm = {};
        reg.forEach((r) => { if (r && r.suspended) sm[String(r.phone || '').replace(/[^0-9]/g, '')] = 1; });
        admSuspCust = sm;
      }
    }
  } catch (e) {}
  if (typeof supaArchivedCustomers === 'function') {
    const ac = await supaArchivedCustomers();
    if (Array.isArray(ac)) {
      const map = {};
      ac.forEach((x) => { if (x && x.phone) map[String(x.phone)] = 1; });
      admArchivedCust = map;
    }
  }
  if (typeof supaAdminDrivers === 'function' && typeof supaSession === 'function' && supaSession()) {
    try {
      const srv = await supaAdminDrivers();
      if (Array.isArray(srv)) {
        const local = admDriversList();
        const norm = (x) => String(x || '').replace(/[^0-9]/g, '');
        const byPhone = {};
        srv.forEach((r) => { if (r && r.phone) byPhone[norm(r.phone)] = r; });
        const kept = local.filter((d) => byPhone[norm(d.phone)]);
        const seen = {};
        kept.forEach((d) => { seen[norm(d.phone)] = 1; });
        srv.forEach((r) => {
          const ph = norm(r.phone);
          if (!ph || seen[ph]) return;
          kept.push({ id: r.id, name: r.name || '', phone: ph, email: r.email || '', active: r.suspended !== true });
        });
        if (JSON.stringify(kept) !== JSON.stringify(local)) admWrite(ADM_DRIVERS_KEY, kept);
      }
    } catch (e) {}
  }
  await admLoadChanges();
  if (typeof admLoadProductsRemote === 'function') await admLoadProductsRemote();
  if (route === 'admin') renderAdminApp();
}

function admUnlockedNow() {
  if (adminUnlocked) return true;
  if (typeof supaSession === 'function' && supaSession()) { adminUnlocked = true; return true; }
  return false;
}

const ADM_BUILD = '2026-12-22 · 49';

function admLoginForm() {
  const s = (typeof supaSession === 'function') ? supaSession() : null;
  return `
    <div class="ad-top"><div class="ad-title">لوحة الإدارة</div><div class="ad-badge">إدارة</div></div>
    <div class="ad-sub" style="text-align:left;margin:-8px 0 10px;font-size:10px;opacity:.65">نسخة اللوحة ${ADM_BUILD}</div>
    ${s ? '' : `<div class="ad-login"><p class="hint" style="margin:14px 0">ادخل بإيميل وباسورد حساب المحل.</p>
    <div class="ad-form">
      <div class="field"><input class="input" id="admEmail" placeholder="الإيميل" inputmode="email" dir="ltr" autocomplete="username" /></div>
      <div class="field"><input class="input" id="admPass" placeholder="الباسورد" type="password" dir="ltr" autocomplete="current-password" /></div>
      <button class="btn" id="admLoginBtn" style="width:100%">دخول</button>
    </div>
    <p class="hint">الدخول بيتم على سيرفر المحل (Supabase) — يعني الأوردرات بتوصل من أي موبايل، مش من الجهاز ده بس.</p></div>`}`;
}

function admWireLogin() {
  const btn = $('#admLoginBtn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const email = ($('#admEmail').value || '').trim();
    const pass = $('#admPass').value || '';
    if (!email || !pass) { toast('اكتب الإيميل والباسورد'); return; }
    btn.disabled = true;
    btn.textContent = 'بيدخل…';
    const res = await supaSignIn(email, pass);
    btn.disabled = false;
    btn.textContent = 'دخول';
    if (res.error) { toast(res.error); return; }
    adminUnlocked = true;
    admScreen = 'home';
    admRemoteOrders = null;
    renderAdminApp();
    toast('أهلاً بيك');
  });
}

function renderAdminApp() {
  const page = $('#page-admin');
  if (!admUnlockedNow()) {
    page.innerHTML = admLoginForm();
    admWireLogin();
    return;
  }
  let html = '';
  if (admScreen === 'orders') html = admOrders();
  else if (admScreen === 'products') html = admProducts();
  else if (admScreen === 'customers') html = admCustomersScreen();
  else if (admScreen === 'customer') html = admCustomer(admThread || '');
  else if (admScreen === 'drivers') html = admDriversScreen();
  else if (admScreen === 'driverNew') html = admDriverForm();
  else if (admScreen === 'driver') html = admDriverPage(admThread);
  else if (admScreen === 'notifs') html = admNotifsScreen();
  else if (admScreen === 'chat') html = admChatList();
  else if (admScreen === 'thread') html = admThreadView(admThread);
  else if (admScreen === 'settings') html = admSettingsScreen();
  else if (admScreen === 'archived') { admLoadArchived(true).then(() => { if (admScreen === 'archived') renderAdminApp(); }); html = admArchivedScreen(); }
  else if (admScreen === 'log') { admLoadChanges().then(() => { if (admScreen === 'log') renderAdminApp(); }); html = admLogScreen(); }
  else if (admScreen === 'faq') { admLoadFaq().then(() => { if (admScreen === 'faq') renderAdminApp(); }); html = admFaqScreen(); }
  else html = admHome();
  page.innerHTML = html;

  $$('#page-admin [data-adm-go]').forEach((b) => b.addEventListener('click', () => {
    admScreen = b.dataset.admGo;
    if (admScreen === 'home') admThread = null;
    renderAdminApp();
    /* شاشة الأوردرات والمناديب بتقرا من السيرفر كل مرة عشان الحالة متبقى قديمة */
    if ((admScreen === 'orders' || admScreen === 'drivers' || admScreen === 'customers') && typeof supaSession === 'function' && supaSession()) {
      admLoadRemote().catch(() => {});
    }
  }));
  $$('#page-admin [data-adm-cust]').forEach((b) => b.addEventListener('click', () => {
    admThread = b.dataset.admCust; admScreen = 'customer'; renderAdminApp();
  }));
  $$('#page-admin [data-adm-chat]').forEach((b) => b.addEventListener('click', () => {
    admThread = b.dataset.admChat;
    const list = admThreadGet(admThread).map((m) => Object.assign({}, m, { seen: true }));
    admWrite(admThreadKey(admThread), list);
    admScreen = 'thread'; renderAdminApp();
  }));
  $$('#page-admin [data-adm-print]').forEach((b) => b.addEventListener('click', () => {
    const o = admOrdersSource().find((x) => String(x.id) === b.dataset.admPrint);
    if (o) admPrintReceipt(o);
  }));
  $$('#page-admin [data-adm-act]').forEach((b) => b.addEventListener('click', async () => {
    const next = b.dataset.admAct === 'accept' ? 'accepted' : b.dataset.admAct === 'reject' ? 'rejected' : 'delivered';
    const remote = (admRemoteOrders || []).find((x) => x.id === b.dataset.id);
    const local = orders.find((x) => x.id === b.dataset.id);
    if (remote && typeof supaSetOrderStatus === 'function') {
      b.disabled = true;
      const ok = next === 'delivered' && admIsShop(remote)
        ? await admSetShopDelivery(remote.id, true)
        : await supaSetOrderStatus(remote.id, next);
      b.disabled = false;
      if (!ok) { toast('مش قادر أحدّث الأوردر'); return; }
      admOrdersRevision++;
      const current = (admRemoteOrders || []).find((o) => o.id === remote.id);
      if (current) current.status = next;
      renderAdminApp();
      toast('اتحدّث على السيرفر');
      return;
    }
    if (!local) return;
    local.status = next;
    write(K.orders, orders);
    renderAdminApp();
    toast('اتحدّث');
  }));
  $$('#page-admin [data-adm-newprod]').forEach((b) => b.addEventListener('click', () => {
    admNewFor = admNewFor === b.dataset.admNewprod ? null : b.dataset.admNewprod;
    renderAdminApp();
  }));
  const addSec = $('#admAddSection');
  if (addSec) addSec.addEventListener('click', () => { admNewFor = admNewFor === '__pick' ? null : '__pick'; renderAdminApp(); });
  const npCancel = $('#npCancel');
  if (npCancel) npCancel.addEventListener('click', () => { admNewFor = null; renderAdminApp(); });
  const npImg = $('#npImg');
  const npPick = $('#npImgPick'), npCam = $('#npImgCam'), npClear = $('#npImgClear');
  const openNp = (cam) => {
    if (!npImg) return;
    if (cam) npImg.setAttribute('capture', 'environment'); else npImg.removeAttribute('capture');
    admDbg(cam ? '٠) فتح الكاميرا…' : '٠) فتح اختيار الصور…');
    npImg.value = '';
    npImg.click();
  };
  if (npPick) npPick.addEventListener('click', () => openNp(false));
  if (npCam) npCam.addEventListener('click', () => openNp(true));
  if (npClear) npClear.addEventListener('click', () => {
    if (npImg) npImg.value = '';
    const n = $('#npImgName'); if (n) n.textContent = 'مفيش صورة مختارة';
    const pv = $('#npImgPreview'); if (pv) { pv.removeAttribute('src'); pv.style.display = 'none'; }
    npClear.style.display = 'none';
    admDbg('اتشالت الصورة');
  });
  if (npImg) npImg.addEventListener('change', () => {
    const f = npImg.files && npImg.files[0];
    const nameEl = $('#npImgName');
    const prev = $('#npImgPreview');
    if (!f) { if (nameEl) nameEl.textContent = 'مفيش صورة مختارة'; if (prev) prev.style.display = 'none'; if (npClear) npClear.style.display = 'none'; return; }
    if (nameEl) nameEl.textContent = 'الصورة اتاختارت: ' + f.name + ' · ' + Math.round(f.size / 1024) + 'KB';
    const url = URL.createObjectURL(f);
    if (prev) { prev.src = url; prev.style.display = 'block'; }
    if (npClear) npClear.style.display = 'inline-block';
  });
  const npSave = $('#npSave');
  if (npSave) npSave.addEventListener('click', () => admCreateProduct());
  $$('#page-admin [data-adm-save-cat]').forEach((b) => b.addEventListener('click', () => admSaveSection(b.dataset.admSaveCat)));
  const sp = $('#admSaveProducts');
  if (sp) sp.addEventListener('click', () => {
    $$('#page-admin [data-adm-name]').forEach((i) => {
      const p = products.find((x) => x.id === i.dataset.admName);
      if (p && i.value.trim()) p.name = i.value.trim();
    });
    $$('#page-admin [data-adm-price]').forEach((i) => {
      const p = products.find((x) => x.id === i.dataset.admPrice);
      const v = Number(String(i.value).replace(/[^\d.]/g, ''));
      if (p && v >= 0) p.price = v;
    });
    write(K.products, products);
    renderAdminApp();
    toast('المنتجات اتحدّثت');
  });
  $$('#page-admin [data-adm-imgpick]').forEach((b) => b.addEventListener('click', () => {
    const inp = document.getElementById('img-' + b.dataset.admImgpick);
    if (!inp) return;
    inp.removeAttribute('capture');
    inp.value = '';
    inp.click();
  }));
  $$('#page-admin [data-adm-imgcam]').forEach((b) => b.addEventListener('click', () => {
    const inp = document.getElementById('img-' + b.dataset.admImgcam);
    if (!inp) return;
    inp.setAttribute('capture', 'environment');
    inp.value = '';
    inp.click();
  }));
  const custSearch = $('#admCustSearch');
  if (custSearch) custSearch.addEventListener('input', () => {
    admCustQuery = custSearch.value || '';
    const pos = custSearch.selectionStart;
    renderAdminApp();
    const again = $('#admCustSearch');
    if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
  });
  $$('#page-admin [data-adm-catimgpick]').forEach((b) => b.addEventListener('click', () => {
    const inp = document.getElementById('catimg-' + b.dataset.admCatimgpick);
    if (!inp) return;
    inp.removeAttribute('capture');
    inp.value = '';
    inp.click();
  }));
  $$('#page-admin [data-adm-catimg]').forEach((inp) => inp.addEventListener('change', async () => {
    const file = inp.files && inp.files[0];
    if (!file) return;
    const cat = inp.dataset.admCatimg;
    const res = await admImageDataUrl(file);
    if (!res || !res.ok) { toast((res && res.error) ? res.error : 'مش قادر أجهّز الصورة'); return; }
    await admSetCategoryImage(cat, res.dataUrl);
  }));
  $$('#page-admin [data-adm-catimgreset]').forEach((b) => b.addEventListener('click', async () => {
    await admSetCategoryImage(b.dataset.admCatimgreset, null);
  }));
  $$('#page-admin [data-adm-img]').forEach((inp) => inp.addEventListener('change', async () => {
    const file = inp.files && inp.files[0];
    if (!file) return;
    const pid = inp.dataset.admImg;
    const res = await admImageDataUrl(file);
    if (!res || !res.ok) { toast((res && res.error) ? res.error : 'مش قادر أجهّز الصورة'); return; }
    const p = products.find((x) => x.id === pid);
    if (p) p.img = res.dataUrl;
    if (typeof idbPut === 'function') { try { await idbPut(pid, res.dataUrl); } catch (e) {} }
    const row = admProdRows().find((x) => x.id === pid);
    if (row && row.remote && typeof supaAuthCall === 'function') {
      admDbg('٤) بيرفع الصورة الجديدة على السيرفر…');
      const r = await supaAuthCall('/rest/v1/products?id=eq.' + encodeURIComponent(pid), {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { image_url: res.dataUrl }
      });
      if (r === null) { toast('الصورة اتظبطت على الجهاز بس مش وصلت للسيرفر — جرّب تاني'); renderAdminApp(); return; }
      admDbg('٥) الصورة وصلت للسيرفر ✓');
      await admLoadProductsRemote();
      if (typeof supaSyncProducts === 'function') supaSyncProducts();
      renderAdminApp();
      toast('الصورة اتغيّرت ووصلت للسيرفر');
      return;
    }
    renderAdminApp();
    toast('الصورة اتغيّرت');
  }));
  $$('#page-admin [data-adm-del]').forEach((b) => b.addEventListener('click', () => admDeleteProduct(b.dataset.admDel)));
  $$('#page-admin [data-adm-avail]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.admAvail;
    const row = admProdRows().find((x) => x.id === id);
    if (!row) return;
    const next = !row.available;
    if (row.remote && typeof supaAuthCall === 'function') {
      const r = await supaAuthCall('/rest/v1/products?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { available: next }
      });
      if (r === null) { toast('مش قادر أغيّر الإتاحة على السيرفر'); return; }
      row.available = next;
      if (typeof setProductAvailable === 'function') setProductAvailable(id, next);
      if (!next && typeof cart !== 'undefined' && cart && cart[id]) { delete cart[id]; write(K.cart, cart); renderCartBar(); }
      /* نحدّث كاش تطبيق العميل على نفس الجهاز فورًا بدل ما يستنى المزامنة */
      try {
        if (typeof products !== 'undefined' && Array.isArray(products)) {
          const lp = products.find((x) => String(x.remoteId || x.id) === String(id));
          if (lp) { lp.available = next; write(K.products, products); }
          if (typeof renderCartBar === 'function') renderCartBar();
        }
      } catch (e) {}
      await admLoadProductsRemote();
      renderAdminApp();
      toast(next ? 'الصنف رجع متاح' : 'الصنف بقى مش متاح — اتحدّث على السيرفر');
      return;
    }
    if (typeof setProductAvailable === 'function' && !setProductAvailable(id, next)) { toast('تعذّر الحفظ على الجهاز'); return; }
    if (!next && typeof cart !== 'undefined' && cart && cart[id]) { delete cart[id]; write(K.cart, cart); renderCartBar(); }
    renderAdminApp();
    toast(next ? 'الصنف رجع متاح' : 'الصنف بقى مش متاح');
  }));
  $$('#page-admin [data-adm-driver]').forEach((b) => b.addEventListener('click', () => {
    admThread = b.dataset.admDriver; admScreen = 'driver'; renderAdminApp();
  }));
  $$('#page-admin [data-adm-susp]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.admSusp;
    const norm = (x) => String(x || '').replace(/[^0-9]/g, '');
    const local = admDriversList().find((x) => x.id === id) || {};
    const remote = (admRemoteDrivers || []).find((x) => x.id === id)
      || (admRemoteDrivers || []).find((x) => local.remoteId && x.id === local.remoteId)
      || (admRemoteDrivers || []).find((x) => local.phone && norm(x.phone) === norm(local.phone));
    if (remote && typeof supaAuthCall === 'function') {
      b.disabled = true;
      const r = await supaAuthCall('/rest/v1/drivers?id=eq.' + encodeURIComponent(remote.id), {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { suspended: !remote.suspended }
      });
      b.disabled = false;
      if (r === null) { toast('مش قادر أغيّر حالة المندوب'); return; }
      remote.suspended = !remote.suspended;
      renderAdminApp();
      toast(remote.suspended ? 'حساب المندوب اتوقف' : 'المندوب رجع نشط');
      return;
    }
    const list = admDriversList();
    const d = list.find((x) => x.id === id);
    if (!d) return;
    d.active = d.active === false;
    if (!admWrite(ADM_DRIVERS_KEY, list)) { toast('تعذّر الحفظ'); return; }
    renderAdminApp();
    toast(d.active ? 'المندوب رجع نشط' : 'حساب المندوب اتوقف');
  }));
  $$('#page-admin [data-adm-omsg]').forEach((b) => b.addEventListener('click', () => admOpenOrderChat(b.dataset.admOmsg, b.dataset.admOmsgcode)));

  $$('#page-admin [data-adm-st]').forEach((b) => b.addEventListener('click', async () => {
    if (b.disabled) return;
    b.disabled = true;
    const sess = (typeof supaSession === 'function') ? supaSession() : null;
    const r = await supaCall('/rest/v1/rpc/admin_set_status', {
      method: 'POST',
      headers: sess && sess.access_token ? { Authorization: 'Bearer ' + sess.access_token } : {},
      body: { p_order_id: b.dataset.admSt, p_status: b.dataset.admStv }
    });
    if (!r) { b.disabled = false; toast('مش قادر أحرّك الحالة'); return; }
    toast('اتغيّرت الحالة ✓');
    if (typeof admLoadRemote === 'function') admLoadRemote().catch(() => {});
    renderAdminApp();
  }));

  const setSave = $('#admSetSave');
  if (setSave) setSave.addEventListener('click', () => admSaveSettings());

  const cpAdd = $('#cpAdd');
  if (cpAdd) cpAdd.addEventListener('click', async () => {
    const code = ($('#cpCode').value || '').trim().toUpperCase();
    const kind = $('#cpKind').value;
    const value = Number($('#cpValue').value);
    const min = Number($('#cpMin').value) || 0;
    const exp = ($('#cpExp').value || '').trim();
    if (!code || !value) { toast('اكتب الكود والقيمة'); return; }
    const row = { code: code, kind: kind, value: value, min_total: min, active: true };
    if (exp) row.expires_at = exp + 'T23:59:59Z';
    const r = await supaCouponSave(row);
    if (!r) { toast('مش قادر أضيف الكود'); return; }
    admCouponsData = null;
    admLogAdd('أكواد الخصم', 'إضافة كود ' + code);
    renderAdminApp();
  });

  $$('#page-admin [data-cp-toggle]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.cpToggle;
    const next = b.dataset.cpActive !== '1';
    const r = await supaCouponToggle(id, next);
    if (!r) { toast('مش قادر أغيّر الكود'); return; }
    admCouponsData = null;
    admLogAdd('أكواد الخصم', (next ? 'تشغيل' : 'إيقاف') + ' كود');
    renderAdminApp();
  }));

  $$('#page-admin [data-cp-del]').forEach((b) => b.addEventListener('click', async () => {
    const r = await supaCouponDelete(b.dataset.cpDel);
    if (!r) { toast('مش قادر أحذف الكود'); return; }
    admCouponsData = null;
    admLogAdd('أكواد الخصم', 'حذف كود');
    renderAdminApp();
  }));
  $$('#page-admin [data-adm-deldrv]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.admDeldrv;
    const nm = b.dataset.admDeldrvname || 'المندوب';
    const cnt = (admOrdersSource() || []).filter((o) => String(o.driverId || '') === String(id)).length;
    admConfirm({
      title: 'تأكيد حذف المندوب',
      body: 'هل ترغب في تأكيد حذف «' + esc(nm) + '»؟' + (cnt
        ? '<br><b style="color:#B8860B">عنده ' + ar(cnt) + ' أوردر — هيتأرشف ومش هيتمسح</b><br>أوردراته هتفضل في التقارير والحسابات.'
        : '<br><b style="color:#B02A2A">مفيش عنده أوردرات — هيتحذف نهائي</b><br>حساب الدخول بتاعه هيتشال كمان، ومش هينفع يتعمل مندوب جديد بنفس الإيميل.'),
      ok: 'تأكيد',
      onOk: async () => {
        const refresh = async () => { admRemoteDrivers = null; await admLoadRemote(); renderAdminApp(); };
        if (cnt) {
          const r = await supaArchiveDriver(id);
          if (!r) { toast('مش قادر أرشف المندوب — جرّب تاني'); return; }
          await refresh();
          toast('المندوب اتأرشف — أوردراته فضلت في التقارير');
          return;
        }
        const r = await supaDeleteDriver(id);
        if (!r || !r.ok) {
          if (r && r.error === 'has_orders') {
            const a2 = await supaArchiveDriver(id);
            await refresh();
            toast(a2 ? 'عنده أوردرات — اتعمل أرشفة بدل الحذف' : 'مش قادر أرشف المندوب');
            return;
          }
          toast('مش قادر أحذف المندوب — جرّب تاني');
          return;
        }
        await refresh();
        toast('حساب المندوب اتحذف نهائي');
      }
    });
  }));
  const faqModal = (item) => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
    box.innerHTML = `
      <div style="background:#fff;border-radius:16px;padding:16px;width:100%;max-width:420px">
        <div style="font-weight:900;font-size:15px;margin-bottom:10px">${item ? 'تعديل السؤال' : 'سؤال جديد'}</div>
        <div class="field"><label class="label">السؤال</label><textarea class="input" id="faqQ" rows="2" style="resize:vertical">${esc((item && item.q) || '')}</textarea></div>
        <div class="field"><label class="label">الجواب</label><textarea class="input" id="faqA" rows="3" style="resize:vertical">${esc((item && item.a) || '')}</textarea></div>
        <div class="ad-actions" style="margin-top:6px">
          <button class="mini ok" id="faqSave">حفظ</button>
          <button class="mini ghost" id="faqCancel">إلغاء</button>
        </div>
      </div>`;
    document.body.appendChild(box);
    box.addEventListener('click', (e) => { if (e.target === box || e.target.id === 'faqCancel') box.remove(); });
    box.querySelector('#faqSave').addEventListener('click', async () => {
      const q = box.querySelector('#faqQ').value.trim();
      const a = box.querySelector('#faqA').value.trim();
      if (q.length < 4) { toast('اكتب السؤال'); return; }
      if (a.length < 2) { toast('اكتب الجواب'); return; }
      const btn = box.querySelector('#faqSave');
      btn.disabled = true;
      const ok = await admFaqSave(item ? item.id : null, q, a);
      box.remove();
      if (ok) { toast('اتحفظ ✓'); renderAdminApp(); }
    });
  };

  const faqAdd = $('#faqAdd');
  if (faqAdd) faqAdd.addEventListener('click', () => faqModal(null));
  $$('#page-admin [data-faq-edit]').forEach((b) => b.addEventListener('click', () => {
    const it = admFaq.find((x) => x.id === b.dataset.faqEdit);
    if (it) faqModal(it);
  }));
  $$('#page-admin [data-faq-toggle]').forEach((b) => b.addEventListener('click', async () => {
    const it = admFaq.find((x) => x.id === b.dataset.faqToggle);
    if (!it) return;
    b.disabled = true;
    const r = await supaAuthCall('/rest/v1/faq?id=eq.' + encodeURIComponent(it.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { active: !it.active } });
    if (r === null) { b.disabled = false; toast('مش قادر أغيّر الحالة'); return; }
    await admLoadFaq();
    await admLogAdd('الأسئلة الشائعة', (it.active ? 'إخفاء سؤال: ' : 'إظهار سؤال: ') + it.q);
    renderAdminApp();
    toast(it.active ? 'السؤال اتخفى' : 'السؤال ظهر تاني');
  }));
  $$('#page-admin [data-faq-del]').forEach((b) => b.addEventListener('click', () => {
    const it = admFaq.find((x) => x.id === b.dataset.faqDel);
    if (!it) return;
    admConfirm({
      title: 'حذف السؤال',
      body: 'هيتشال من قسم «أسئلة متكررة» في تطبيق الزبون.<br><b>' + esc(it.q) + '</b>',
      ok: 'حذف',
      onOk: async () => {
        const r = await supaAuthCall('/rest/v1/faq?id=eq.' + encodeURIComponent(it.id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        if (r === null) { toast('مش قادر أحذف السؤال'); return; }
        await admLoadFaq();
        await admLogAdd('الأسئلة الشائعة', 'حذف سؤال: ' + it.q);
        admScreen = 'faq';
        renderAdminApp();
        toast('السؤال اتحذف');
      }
    });
  }));
  const faqMove = async (id, dir) => {
    const i = admFaq.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= admFaq.length) return;
    const a = admFaq[i], c = admFaq[j];
    const sa = a.sort, sc = c.sort;
    await supaAuthCall('/rest/v1/faq?id=eq.' + encodeURIComponent(a.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { sort: sc } });
    await supaAuthCall('/rest/v1/faq?id=eq.' + encodeURIComponent(c.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { sort: sa } });
    await admLoadFaq();
    renderAdminApp();
  };
  $$('#page-admin [data-faq-up]').forEach((b) => b.addEventListener('click', () => faqMove(b.dataset.faqUp, -1)));
  $$('#page-admin [data-faq-down]').forEach((b) => b.addEventListener('click', () => faqMove(b.dataset.faqDown, 1)));

  $$('#page-admin [data-adm-suspcust]').forEach((b) => b.addEventListener('click', async () => {
    const ph = String(b.dataset.admSuspcust || '').replace(/[^0-9]/g, '');
    if (!ph) return;
    const now = !!admSuspCust[ph];
    b.disabled = true;
    const r = await supaAuthCall('/rest/v1/customers?phone=eq.' + encodeURIComponent(ph), {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { suspended: !now }
    });
    b.disabled = false;
    if (r === null) { toast('مش قادر أغيّر حالة العميل'); return; }
    if (now) delete admSuspCust[ph]; else admSuspCust[ph] = 1;
    renderAdminApp();
    toast(now ? 'حساب العميل رجع نشط' : 'حساب العميل اتوقف');
  }));

  $$('#page-admin [data-adm-rcust]').forEach((b) => b.addEventListener('click', () => {
    const phone = b.dataset.admRcust;
    const nm = b.dataset.admRcustname || phone;
    admConfirm({
      title: 'تأكيد استرجاع الحساب',
      body: 'هيتم استرجاع «' + esc(nm) + '» (' + esc(phone) + ').<br>الحساب هيرجع في قايمة العملاء، وتطبيق العميل هيفتح عادي على طول.',
      ok: 'استرجاع',
      onOk: async () => {
        if (typeof supaRestoreCustomer !== 'function') { toast('مش قادر أسترجع الحساب'); return; }
        const r = await supaRestoreCustomer(phone);
        if (!r || !r.ok) { toast(r && r.error === 'not_found' ? 'الحساب مش موجود في المحذوفين' : 'مش قادر أسترجع الحساب — جرّب تاني'); return; }
        admArchData.customers = null;
        await admLoadArchived(true);
        try { await admLoadRemote(); } catch (e) {}
        renderAdminApp();
        toast('تم استرجاع حساب «' + (r.name || nm) + '»');
      }
    });
  }));
  $$('#page-admin [data-adm-rdrv]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.admRdrv;
    const nm = b.dataset.admRdrvname || 'المندوب';
    admConfirm({
      title: 'تأكيد استرجاع المندوب',
      body: 'هيتم استرجاع «' + esc(nm) + '».<br>هيرجع في قايمة المناديب ويقدر يدخل بحسابه تاني.',
      ok: 'استرجاع',
      onOk: async () => {
        if (typeof supaRestoreDriver !== 'function') { toast('مش قادر أسترجع المندوب'); return; }
        const r = await supaRestoreDriver(id);
        if (!r || !r.ok) { toast(r && r.error === 'not_found' ? 'المندوب مش موجود في المحذوفين' : 'مش قادر أسترجع المندوب — جرّب تاني'); return; }
        admArchData.drivers = null;
        await admLoadArchived(true);
        try { await admLoadRemote(); } catch (e) {}
        renderAdminApp();
        toast('تم استرجاع المندوب «' + (r.name || nm) + '»');
      }
    });
  }));
  $$('#page-admin [data-adm-delcust]').forEach((b) => b.addEventListener('click', () => {
    const phone = b.dataset.admDelcust;
    const nm = b.dataset.admDelcustname || phone;
    const cnt = Number(b.dataset.admDelcustn || 0);
    admConfirm({
      title: 'تأكيد حذف العميل — مش هينفع يسجل تاني',
      body: 'هل ترغب في تأكيد حذف «' + esc(nm) + '»؟<br>' + (cnt
        ? '<b style="color:#B8860B">عنده ' + ar(cnt) + ' أوردر — هيتأرشف ومش هيتمسح</b><br>أوردراته هتفضل في التقارير والحسابات، وهيتشال من قايمة العملاء.'
        : '<b style="color:#B02A2A">هيتشال من قايمة العملاء نهائي</b>') + '<br><b style="color:#B02A2A">مش هينفع العميل ده يسجل تاني بنفس الرقم.</b>',
      ok: 'تأكيد',
      onOk: async () => {
        const r = await supaArchiveCustomer(phone, nm, cnt);
        if (!r) { toast('مش قادر أرشف العميل — جرّب تاني'); return; }
        admArchivedCust[phone] = 1;
        /* لو ده حساب مسجّل في جدول customers، بنشيله من السيرفر كمان
           عشان مايرجعش يظهر تاني بعد إعادة التحميل */
        try {
          if (typeof supaAuthCall === 'function' && supaSession()) {
            await supaAuthCall('/rest/v1/customers?phone=eq.' + encodeURIComponent(String(phone).replace(/[^0-9]/g, '')), { method: 'DELETE' });
          }
        } catch (e) {}
        if (Array.isArray(admRegCustomers)) admRegCustomers = admRegCustomers.filter((x) => String(x.phone) !== String(phone).replace(/[^0-9]/g, ''));
        admScreen = 'customers';
        renderAdminApp();
        toast('العميل اتشال من القايمة');
      }
    });
  }));
  $$('#page-admin [data-adm-assign]').forEach((sel) => sel.addEventListener('change', async () => {
    const id = sel.dataset.admAssign;
    const remote = (admRemoteOrders || []).find((x) => x.id === id);
    if (sel.value === 'admin') {
      if (!remote) { toast('محتاج اتصال بالسيرفر عشان تسند الأوردر للإدارة'); renderAdminApp(); return; }
      sel.disabled = true;
      const res = await admSetShopDelivery(id, false);
      if (!res) { toast('مش قادر أسند الأوردر للإدارة'); renderAdminApp(); return; }
      admOrdersRevision++;
      const current = (admRemoteOrders || []).find((o) => o.id === id);
      if (current) Object.assign(current, { driverId: res.driver_id, driverName: res.driver_name, status: res.status });
      renderAdminApp();
      toast('الأوردر اتسند للإدارة');
      return;
    }
    if (remote && typeof supaAssignOrder === 'function' && sel.value) {
      sel.disabled = true;
      const res = await supaAssignOrder(id, sel.value);
      sel.disabled = false;
      if (!res) { toast('مش قادر أسند الأوردر'); renderAdminApp(); return; }
      remote.driverId = sel.value;
      remote.driverName = res.driver;
      remote.status = res.status;
      if (typeof supaAdminDrivers === 'function') {
        const drv = await supaAdminDrivers();
        if (Array.isArray(drv)) admRemoteDrivers = drv;
      }
      renderAdminApp();
      toast(res.status === 'queued' ? 'المندوب شايل أوردر — الأوردر دخل الطابور' : 'الأوردر اتسند لـ ' + res.driver);
      return;
    }
    const o = orders.find((x) => x.id === id);
    if (!o) return;
    o.driverId = sel.value || null;
    write(K.orders, orders);
    renderAdminApp();
    toast(sel.value ? 'الأوردر اتسند للمندوب' : 'اتشال الإسناد');
  }));
  const modeSel = $('#admNotifMode');
  if (modeSel) modeSel.addEventListener('change', () => {
    admNotifMode = modeSel.value; admNotifPick = null; admNotifQuery = ''; renderAdminApp();
  });
  const search = $('#admNotifSearch');
  if (search) search.addEventListener('input', () => {
    admNotifQuery = search.value;
    const box = search.closest('.ad-card').nextElementSibling;
    renderAdminApp();
    const again = $('#admNotifSearch');
    if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
  });
  $$('#page-admin [data-adm-pick]').forEach((b) => b.addEventListener('click', () => {
    admNotifPick = { id: b.dataset.admPick, name: b.dataset.admPickname, phone: b.dataset.admPickphone };
    renderAdminApp();
  }));
  $$('#page-admin [data-adm-send]').forEach((b) => b.addEventListener('click', async () => {
    const box = $('#admNotifBody');
    const body = box ? box.value.trim() : '';
    if (body.length < 3) { toast('اكتب نص الإشعار'); return; }
    const t = admNotifTarget();
    if (t.audience === 'customers' ? (admNotifMode === 'one_customer' && !t.phone) : (admNotifMode === 'one_driver' && !t.driver)) {
      toast('اختار المستلم الأول'); return;
    }
    b.disabled = true;
    const ok = await supaSendNotif(t.audience, body, t.phone, t.driver, t.label);
    b.disabled = false;
    if (!ok) { toast('مش قادر أبعت الإشعار'); return; }
    admNotifs = await supaNotifsAdmin();
    admNotifPick = null;
    renderAdminApp();
    toast('اتبعت لـ ' + t.label);
  }));
  const addDrv = $('#admAddDriver');
  if (addDrv) addDrv.addEventListener('click', () => { admScreen = 'driverNew'; renderAdminApp(); });
  const saveDrv = $('#drvSave');
  if (saveDrv) saveDrv.addEventListener('click', () => { admCreateDriver(); });
  const cf = $('#admChatForm');
  if (cf) {
    cf.addEventListener('submit', (e) => { e.preventDefault(); admSend(); });
  }
  const exit = $('#admExit');
  if (exit) exit.addEventListener('click', () => {
    adminUnlocked = false; admScreen = 'home'; admRemoteOrders = null;
    if (typeof supaSignOut === 'function') supaSignOut();
    renderAdminApp();
  });
  /* تحميل أوردرات ومناديب السيرفر أول مرة (بعد الدخول) */
  if (!admRemoteOrders && !admLoading && typeof supaSession === 'function' && supaSession()) {
    admLoading = true;
    admLoadRemote().catch(() => {}).then(() => { admLoading = false; });
  }
}

function admSend() {
  const input = $('#admChatInput');
  const text = input ? input.value.trim() : '';
  if (!text || !admThread) return;
  admThreadPush(admThread, { role: 'admin', text, ts: Date.now(), seen: true });
  renderAdminApp();
}

/* لو الصفحة فتحت على #/admin قبل ما الملف ده يتحمّل — نرسم اللوحة دلوقتي */
try {
  if (typeof route !== 'undefined' && route === 'admin' && document.querySelector('#page-admin')) renderAdminApp();
} catch (e) {}
