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
  try { return new Date(ts).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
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
function admOrders() {
  const list = admOrdersSource();
  return `
    ${admHead('الطلبات')}
    ${list.length ? list.map((o) => `
      <div class="ad-card">
        <button class="ad-click" data-adm-order="${esc(o.id)}" style="display:block;width:100%;text-align:start;padding:0;background:none;border:0;font:inherit;color:inherit">
          <div class="ad-row1">
            <b>${esc(o.code)}</b>
            <span class="chip ${admSt(o.status).cls}">${admSt(o.status).label}</span>
            <b style="margin-inline-start:auto">${money(o.total)}</b>
          </div>
          <div class="ad-sub">${esc(o.name)} · <span dir="ltr">${esc(o.phone)}</span></div>
          <div class="ad-sub">${esc(o.address)}</div>
          <div class="ad-sub">${(o.items || []).map((i) => esc(i.name) + ' ×' + ar(i.qty)).join(' · ')}</div>
          ${admIsShop(o) ? `<div class="ad-sub"><b>${o.status === 'delivered' ? 'اتسلّم عن طريق الإدارة' : 'التوصيل على الإدارة'}</b></div>` : (o.driverName ? `<div class="ad-sub"><b>المندوب: ${esc(o.driverName)}</b></div>` : '')}
          <div class="ad-sub" style="color:#B8860B;font-weight:800">اضغط لعرض التفاصيل</div>
        </button>
        <div class="ad-actions">
          ${o.status === 'new' ? `<button class="mini ok" data-adm-act="accept" data-id="${esc(o.id)}">اقبل</button><button class="mini bad" data-adm-act="reject" data-id="${esc(o.id)}">ارفض</button>` : ''}
          ${o.status === 'accepted' ? `<button class="mini blue" data-adm-act="deliver" data-id="${esc(o.id)}">${admIsShop(o) ? 'تم التوصيل من الإدارة' : 'اتسلّم'}</button>` : ''}
          <button class="mini ghost" data-adm-chat="${esc(o.phone)}">كلّمه</button>
          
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
    + (opts.input ? '<textarea id="admConfirmInput" rows="2" placeholder="' + esc(opts.input.placeholder || '') + '" style="width:100%;box-sizing:border-box;background:#fff;border:1.5px solid #EDE1CD;border-radius:11px;padding:10px;font-family:inherit;font-size:13px;color:#17130f;margin-bottom:14px;resize:vertical">' + esc(opts.input.value || '') + '</textarea>' : '')
    + '<div style="display:flex;gap:8px">'
    + '<button type="button" id="admConfirmOk" style="flex:1;background:#B02A2A;color:#fff;font-weight:800;border:0;border-radius:11px;padding:12px;font-family:inherit;font-size:14px">' + esc(opts.ok || 'تأكيد') + '</button>'
    + '<button type="button" id="admConfirmCancel" style="flex:1;background:#fff;color:#17130f;font-weight:800;border:1.5px solid #EDE1CD;border-radius:11px;padding:12px;font-family:inherit;font-size:14px">إلغاء</button>'
    + '</div></div>';
  document.body.appendChild(wrap);
  document.getElementById('admConfirmCancel').onclick = function () { wrap.remove(); };
  document.getElementById('admConfirmOk').onclick = async function () {
    const btn = document.getElementById('admConfirmOk');
    const iv = document.getElementById('admConfirmInput');
    const ival = iv ? iv.value : undefined;
    if (btn) { btn.disabled = true; btn.textContent = 'بيبعت…'; }
    wrap.remove();
    try { await opts.onOk(ival); } catch (e) { toast('حصلت مشكلة — جرّب تاني'); }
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

/* شاشة تفاصيل الطلب — خط كبير يتقري من بعيد */
/* الشاشة اللي اتعمل منها فتح التفاصيل — الرجوع يرجّع لنفس المكان */
let admOrderFrom = 'orders';
/* مسار التنقل جوه اللوحة: كل خطوة بتتحفظ، وزرار/إيماءة الرجوع بترجّع خطوة واحدة */
let admNavStack = [];
function admNav(screen, thread) {
  if (screen === admScreen && (thread || null) === (admThread || null)) { renderAdminApp(); return; }
  admNavStack.push({ s: admScreen, t: admThread || null });
  admScreen = screen;
  admThread = thread || null;
  renderAdminApp();
  try { history.pushState({ khAdm: admNavStack.length }, '', location.href); } catch (e) {}
}
window.addEventListener('popstate', function () {
  try {
    const wrap = document.getElementById('admConfirmWrap');
    if (wrap) { wrap.remove(); return; }
    if (typeof admScreen === 'undefined') return;
    if (admScreen === 'home') return; /* الرئيسية: الرجوع يخرج من اللوحة زي أي موقع */
    const prev = admNavStack.pop();
    admScreen = prev ? prev.s : 'home';
    admThread = prev ? prev.t : null;
    renderAdminApp();
  } catch (e) {}
});

function admOrderDetails(id) {
  const o = admOrdersSource().find((x) => String(x.id) === String(id));
  if (!o) return `${admHead('تفاصيل الطلب', admOrderFrom || 'orders')}${admEmpty('الأوردر مش موجود', 'يمكن اتمسح أو اتغيّرت حالته — ارجع لقايمة الطلبات.')}`;
  const st = admSt(o.status);
  const when = Number(o.createdAt) ? admTime(Number(o.createdAt)) : 'غير مسجّل';
  const big = 'font-size:20px;font-weight:900;line-height:1.7';
  const lbl = 'font-size:12.5px;font-weight:800;color:#8a7d70;margin-bottom:2px';
  const items = Array.isArray(o.items) ? o.items : [];
  return `
    ${admHead('تفاصيل الطلب', admOrderFrom || 'orders')}
    <div class="ad-card" style="padding:16px">
      <div style="font-size:28px;font-weight:900;line-height:1.4;letter-spacing:.5px">${esc(o.code || '—')}</div>
      <div style="margin-top:8px"><span class="chip ${st.cls}" style="font-size:14px;padding:6px 12px">${st.label}</span></div>
      <div style="font-size:15px;color:#6b5a49;margin-top:10px;font-weight:700">وقت الطلب: ${esc(when)}</div>
    </div>

    <div class="ad-card" style="padding:16px">
      <div style="${lbl}">العميل</div>
      <div style="${big}">${esc(o.name || 'غير مسجّل')}</div>
      <div style="font-size:20px;font-weight:900;line-height:1.7" dir="ltr">${esc(o.phone || 'غير مسجّل')}</div>
      <div style="margin-top:10px">
        <div style="${lbl}">العنوان</div>
        <div style="font-size:18px;line-height:1.8;font-weight:700">${esc(o.address || 'غير مسجّل')}</div>
      </div>
    </div>

    <div class="ad-card" style="padding:16px">
      <div style="${lbl}">الطلب</div>
      ${items.length ? items.map((i) => `
        <div style="border-top:1px dashed #e9ddc9;padding:10px 0">
          <div style="font-size:19px;font-weight:900;line-height:1.6">${esc(i.name || '')}</div>
          <div style="font-size:17px;font-weight:700;line-height:1.6">الكمية ${esc(ar(i.qty))} × ${esc(money(i.price))}</div>
          <div style="font-size:17px;font-weight:800;color:#B8860B">${esc(money((Number(i.price) || 0) * (Number(i.qty) || 0)))}</div>
        </div>`).join('') : '<div class="ad-sub">مفيش أصناف مسجّلة</div>'}
    </div>

    <div class="ad-card" style="padding:16px">
      <div style="${lbl}">الإجمالي</div>
      <div style="font-size:26px;font-weight:900;line-height:1.4">${esc(money(o.total))}</div>
      <div style="font-size:13px;color:#8a7d70;font-weight:700;margin-top:4px">غير شامل حساب التوصيل</div>
    </div>

    <div class="ad-card" style="padding:16px">
      <div style="${lbl}">المندوب</div>
      <div style="font-size:19px;font-weight:900;line-height:1.6">${admIsShop(o) ? 'التوصيل على الإدارة' : esc(o.driverName || 'لسه متسندش')}</div>
    </div>

    <button class="btn ghost" data-adm-orderback style="width:100%;margin-top:4px">رجوع</button>`;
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
        <div class="ad-actions"><button type="button" class="mini ghost" data-adm-omsg="${esc(o.id)}" data-adm-omsgcode="${esc(o.code)}">شات الطلب</button></div>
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

    <div class="ad-h">بيانات المحل والتواصل</div>
    <div class="ad-card">
      ${field('اسم المطعم', 'brand.name', brand.name, 'كشري هند')}
      ${field('السطر اللي تحت الاسم', 'brand.tagline', brand.tagline || 'كشري على أصوله · توصيل لكل ديرمواس', 'كشري على أصوله · توصيل لكل ديرمواس')}
      ${field('عنوان المحل', 'brand.address', brand.address || 'شارع الجمهورية، وسط البلد', 'شارع الجمهورية، وسط البلد')}
      ${field('رقم التواصل', 'contact.phone', contact.phone || '01005703783', '01005703783')}
      ${field('الإيميل', 'contact.email', contact.email, 'name@mail.com', 'email')}
      ${field('نص مواعيد الشغل اللي يظهر للزبون', 'brand.hours', brand.hours || 'يوميًا من 11 صباحًا لـ 2 بعد نص الليل', 'يوميًا من 11 صباحًا لـ 2 بعد نص الليل')}
    </div>

    <div class="ad-h">المظهر</div>
    <div class="ad-card">
      ${field('رابط اللوجو', 'brand.logo', brand.logo, 'https://…')}
      ${field('رابط صورة الغلاف', 'brand.cover', brand.cover, 'https://…')}
      ${field('اللون الأساسي', 'brand.color', brand.color, '#D4AF37', 'color')}
    </div>

    <div class="ad-h">التوصيل</div>
    <div class="ad-card">
      ${field('نص وقت التوصيل', 'delivery.time', del.time, '45 لـ 60 دقيقة')}
      ${field('مناطق التوصيل', 'delivery.areas', del.areas || 'كل ديرمواس والمناطق اللي حواليها', 'كل ديرمواس والمناطق اللي حواليها')}
      ${field('رسوم التوصيل (ج)', 'delivery.fee', del.fee, '0', 'number')}
      ${field('الحد الأدنى للطلب (ج)', 'delivery.min', del.min, '0', 'number')}
      ${field('توصيل مجاني فوق (ج)', 'delivery.freeOver', del.freeOver, '0', 'number')}
    </div>

    <div class="ad-h">ساعات العمل (المحل مقفول ولا فاتح)</div>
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

    <div class="ad-h">ملاحظة</div>
    <div class="ad-card"><div class="ad-sub">الشات اللي جوه التطبيق شغال من تبويب «الشات».</div></div>

    <div style="position:sticky;bottom:8px;z-index:5;margin-top:10px">
      <button class="btn" id="admSetSave" style="width:100%;box-shadow:0 8px 24px rgba(0,0,0,.18)">حفظ كل الإعدادات</button>
      <div class="ad-sub" id="admSetMsg" style="text-align:center;margin-top:8px;background:#fffdf8;border-radius:10px"></div>
    </div>`;
}

/* قراءة قيم الفورم وكتابتها */
async function admSaveSettings() {
  const page = document.getElementById('page-admin');
  if (!page) return;
  /* ما ينفعش نحفظ فورم لسه ماحمّلش — كان بيمسح قيم موجودة بقيم فاضية */
  if (!admSet || admSetBusy) { toast('الإعدادات لسه بتحمّل — استنى لحظة وجرّب تاني'); return; }
  const val = (sel) => { const el = page.querySelector(sel); return el ? el.value.trim() : ''; };
  const chk = (sel) => { const el = page.querySelector(sel); return el ? !!el.checked : false; };
  const brand = {
    name: val('[data-set="brand.name"]'),
    tagline: val('[data-set="brand.tagline"]'),
    address: val('[data-set="brand.address"]'),
    hours: val('[data-set="brand.hours"]'),
    logo: val('[data-set="brand.logo"]'),
    cover: val('[data-set="brand.cover"]'),
    color: val('[data-set="brand.color"]')
  };
  const delivery = {
    time: val('[data-set="delivery.time"]'),
    areas: val('[data-set="delivery.areas"]'),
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
        <div class="ad-sub">سبب الحذف: ${c.reason ? esc(c.reason) : '—'}</div>
        <div class="ad-actions">
          <button class="mini ok" data-adm-rcust="${esc(c.phone || '')}" data-adm-rcustname="${esc(c.name || '')}">استرجاع</button>
          <button class="mini" data-adm-ecust="${esc(c.phone || '')}" data-adm-ecustname="${esc(c.name || '')}" data-adm-ecustreason="${esc(c.reason || '')}">تعديل السبب</button>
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
        const when = isNaN(t.getTime()) ? '' : t.toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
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


/* ===== تسليمات المندوب (يوم/أسبوع/شهر) ===== */
const ADM_HIST_TZ = 'Africa/Cairo';
let admDrvHist = {};
let admDrvHistBusy = {};
let admDrvDayKey = '';

function admHistKey(d) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: ADM_HIST_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  catch (e) { return String(d).slice(0, 10); }
}
function admHistDayLabel(d) {
  try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: ADM_HIST_TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(d); }
  catch (e) { return ''; }
}
function admHistTime(d) {
  try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: ADM_HIST_TZ, hour: 'numeric', minute: '2-digit' }).format(d); }
  catch (e) { return ''; }
}
function admHistGroups(rows) {
  const map = {};
  (rows || []).forEach((r) => {
    const d = new Date(r.delivered_at);
    if (isNaN(d.getTime())) return;
    const k = admHistKey(d);
    if (!map[k]) map[k] = { key: k, date: d, rows: [] };
    map[k].rows.push(r);
  });
  return Object.keys(map).sort((a, b) => (a < b ? 1 : -1)).map((k) => map[k]);
}
function admHistSummary(rows) {
  const now = new Date();
  const todayKey = admHistKey(now);
  const monthKey = todayKey.slice(0, 7);
  const weekKeys = {};
  for (let i = 0; i < 7; i++) weekKeys[admHistKey(new Date(now.getTime() - i * 86400000))] = 1;
  let today = 0, week = 0, month = 0;
  (rows || []).forEach((r) => {
    const d = new Date(r.delivered_at);
    if (isNaN(d.getTime())) return;
    const k = admHistKey(d);
    if (k === todayKey) today += 1;
    if (weekKeys[k]) week += 1;
    if (k.slice(0, 7) === monthKey) month += 1;
  });
  return { today, week, month, total: (rows || []).length };
}

async function admLoadDriverHistory(id, force) {
  if (!id) return;
  if (!force && Array.isArray(admDrvHist[id])) return;
  if (admDrvHistBusy[id]) return;
  if (typeof supaAuthCall !== 'function' || typeof supaSession !== 'function' || !supaSession()) { admDrvHist[id] = []; return; }
  admDrvHistBusy[id] = true;
  try {
    const rows = await supaAuthCall('/rest/v1/rpc/admin_driver_history', { method: 'POST', body: { p_driver: id, p_limit: 500 } });
    admDrvHist[id] = Array.isArray(rows) ? rows.filter((r) => r && r.delivered_at) : [];
  } catch (e) { admDrvHist[id] = []; }
  admDrvHistBusy[id] = false;
}

/* تحميل لمرة واحدة بس — من غير حلقة إعادة رسم */
function admEnsureDriverHistory(id) {
  if (!id) return;
  if (Array.isArray(admDrvHist[id]) || admDrvHistBusy[id]) return;
  admLoadDriverHistory(id).then(() => { if (admScreen === 'driver' && admThread === id) renderAdminApp(); });
}
function admEnsureArchived() {
  if (admArchData.busy) return;
  if (admArchData.customers && admArchData.drivers) return;
  admLoadArchived(false).then(() => { if (admScreen === 'archived') renderAdminApp(); });
}

function admDriverHistoryHtml(id) {
  const rows = admDrvHist[id];
  if (!Array.isArray(rows)) return `<div class="section-title">تسليماته</div><div class="ad-card"><div class="ad-sub">بنجيب تسليمات المندوب…</div></div>`;
  if (!rows.length) {
    return `<div class="section-title">تسليماته</div><div class="ad-card" style="text-align:center;padding:20px 14px">
      <div class="ad-sub" style="font-size:14px;font-weight:800">لسه مسلّمش أي أوردر</div>
      <div class="ad-sub" style="margin-top:6px">أول ما يسلّم أوردر، هيظهر هنا باليوم.</div>
    </div>`;
  }
  const sm = admHistSummary(rows);
  const groups = admHistGroups(rows);
  return `<div class="section-title">تسليماته</div>
    <div class="ad-card" style="padding:10px">
      <div style="display:flex;gap:8px;text-align:center">
        <div style="flex:1;background:#faf3e6;border-radius:12px;padding:12px 6px"><b style="display:block;font-size:19px;line-height:1.4;color:#B8860B">${ar(sm.today)} أوردر</b><span class="ad-sub">النهاردة</span></div>
        <div style="flex:1;background:#faf3e6;border-radius:12px;padding:12px 6px"><b style="display:block;font-size:19px;line-height:1.4;color:#B8860B">${ar(sm.week)} أوردر</b><span class="ad-sub">آخر ٧ أيام</span></div>
        <div style="flex:1;background:#faf3e6;border-radius:12px;padding:12px 6px"><b style="display:block;font-size:19px;line-height:1.4;color:#B8860B">${ar(sm.month)} أوردر</b><span class="ad-sub">الشهر ده</span></div>
      </div>
    </div>
    <div class="ad-card" style="padding:6px">
      ${groups.map((g) => `
        <button class="ad-click" data-adm-dvday="${esc(g.key)}" data-adm-dvdrv="${esc(id)}" style="display:flex;align-items:center;gap:10px;width:100%;background:none;border:0;border-bottom:1px dashed #e9ddc9;padding:12px 8px;font-family:inherit;text-align:start;color:inherit">
          <span style="flex:1">
            <b style="display:block;font-size:14px">${esc(admHistDayLabel(g.date))}</b>
            <span class="ad-sub">${ar(g.rows.length)} أوردر مسلّم</span>
          </span>
          <b style="font-size:18px;color:#B8860B">${ar(g.rows.length)}</b>
          <span class="ad-sub" style="font-size:16px">‹</span>
        </button>`).join('')}
    </div>`;
}

function admDriverDay(driverId, key) {
  const d = admDriversAll().find((x) => x.id === driverId);
  const rows = admDrvHist[driverId];
  const g = Array.isArray(rows) ? admHistGroups(rows).find((x) => x.key === key) : null;
  const back = () => `<button class="ad-back" data-adm-go="driver" data-adm-drvback="${esc(driverId)}" aria-label="رجوع">‹</button>`;
  if (!g) return `${admHead('تفاصيل اليوم', 'driver')}${admEmpty('اليوم مش موجود', 'ارجع لصفحة المندوب وجرب تاني.')}`;
  const sum = g.rows.reduce((a, r) => a + (Number(r.total) || 0), 0);
  return `
    ${admHead('تفاصيل اليوم', 'driver')}
    <div class="ad-card" style="padding:16px">
      <div style="font-size:20px;font-weight:900;line-height:1.5">${esc(admHistDayLabel(g.date))}</div>
      <div class="ad-sub" style="margin-top:4px">${esc(d ? (d.name || '') : '')}</div>
      <div style="font-size:17px;font-weight:800;margin-top:8px;color:#B8860B">${ar(g.rows.length)} أوردر · ${money(sum)}</div>
    </div>
    ${g.rows.map((r) => `
      <div class="ad-card" style="padding:16px">
        <div class="ad-row1"><b style="font-size:20px">${esc(r.code || '—')}</b><span class="chip delivered" style="margin-inline-start:auto;font-size:13px;padding:5px 11px">اتسلّم ${esc(admHistTime(new Date(r.delivered_at)))}</span></div>
        <div style="font-size:19px;font-weight:900;margin-top:10px">${esc(r.customer_name || 'عميل')}</div>
        <div style="font-size:17px;line-height:1.8;margin-top:4px">${esc(r.address || '')}</div>
        <div class="ad-sub" style="margin-top:6px;font-size:14px">${(Array.isArray(r.items) ? r.items : []).map((i) => esc(i.name) + ' ×' + ar(i.qty)).join(' · ')}</div>
        <div style="font-size:20px;font-weight:900;color:#B8860B;margin-top:8px">${money(r.total)}</div>
      </div>`).join('')}
    <button class="btn ghost" data-adm-go="driver" data-adm-drvback="${esc(driverId)}" style="width:100%">رجوع</button>`;
}

function admDriverPage(driverId) {
  const d = admDriversAll().find((x) => x.id === driverId);
  if (!d) return admHead('مندوب', 'drivers') + admEmpty('المندوب مش موجود', '');
  const st = admDriverStats(d.id);
  const rs = admDrvRemoteStats(d.id);
  const histRows = admDrvHist[d.id];
  const rDelivered = Array.isArray(histRows) ? histRows.length : (rs && typeof rs.delivered === 'number' ? rs.delivered : st.delivered);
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
    ${rCount ? `<div class="ad-card"><div style="color:#B8860B;font-size:20px">${admStars(rAvg)}</div><div class="ad-sub">متوسط ${rAvg.toFixed(1)} من 5 · ${ar(rCount)} تقييم</div>${rComments.length ? rComments.map((c) => `<div class="ad-sub" style="border-top:1px dashed #e9ddc9;margin-top:9px;padding-top:9px"><b style="color:#B8860B">${admStars(c.stars)}</b><div style="margin-top:3px">${esc(c.comment || '')}</div></div>`).join('') : ''}</div>` : admEmpty('لسه مفيش تقييم', 'أول ما عميل يقيّم مندوب بعد التسليم، تقييمه يظهر هنا.')}
    ${st.comments.length ? st.comments.map((c) => `
      <div class="ad-card">
        <div class="ad-row1"><b style="color:#B8860B">${'★'.repeat(c.stars)}</b><span class="ad-sub" style="margin-inline-start:auto">${esc(c.code)}</span></div>
        <div class="ad-sub">${esc(c.text)}</div>
        <div class="ad-sub">${esc(admTime(c.ts))}</div>
      </div>`).join('') : ''}
    ${admDriverHistoryHtml(d.id)}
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
  else if (admScreen === 'order') html = admOrderDetails(admThread);
  else if (admScreen === 'products') html = admProducts();
  else if (admScreen === 'customers') html = admCustomersScreen();
  else if (admScreen === 'customer') html = admCustomer(admThread || '');
  else if (admScreen === 'drivers') html = admDriversScreen();
  else if (admScreen === 'driverNew') html = admDriverForm();
  else if (admScreen === 'driver') { admEnsureDriverHistory(admThread); html = admDriverPage(admThread); }
  else if (admScreen === 'driverday') html = admDriverDay(admThread, admDrvDayKey);
  else if (admScreen === 'notifs') html = admNotifsScreen();
  else if (admScreen === 'chat') html = admChatList();
  else if (admScreen === 'thread') html = admThreadView(admThread);
  else if (admScreen === 'settings') html = admSettingsScreen();
  else if (admScreen === 'archived') { admEnsureArchived(); html = admArchivedScreen(); }
  else if (admScreen === 'log') { admLoadChanges().then(() => { if (admScreen === 'log') renderAdminApp(); }); html = admLogScreen(); }
  else if (admScreen === 'faq') { admLoadFaq().then(() => { if (admScreen === 'faq') renderAdminApp(); }); html = admFaqScreen(); }
  else html = admHome();
  page.innerHTML = html;

  $$('#page-admin [data-adm-go]').forEach((b) => b.addEventListener('click', () => {
    const target = b.dataset.admGo;
    if (target === 'home') { admThread = null; admScreen = 'home'; admNavStack = []; renderAdminApp(); return; }
    admNav(target, null);
    /* شاشة الأوردرات والمناديب بتقرا من السيرفر كل مرة عشان الحالة متبقى قديمة */
    if ((admScreen === 'orders' || admScreen === 'drivers' || admScreen === 'customers') && typeof supaSession === 'function' && supaSession()) {
      admLoadRemote().catch(() => {});
    }
  }));
  $$('#page-admin [data-adm-dvday]').forEach((b) => b.addEventListener('click', () => {
    admDrvDayKey = b.dataset.admDvday;
    admNav('driverday', b.dataset.admDvdrv);
  }));
  $$('#page-admin [data-adm-drvback]').forEach((b) => b.addEventListener('click', () => {
    try { if (history.state && history.state.khAdm) { history.back(); return; } } catch (e) {}
    admScreen = 'driver'; admThread = b.dataset.admDrvback; renderAdminApp();
  }));
  $$('#page-admin [data-adm-order]').forEach((b) => b.addEventListener('click', () => {
    admOrderFrom = (admScreen && admScreen !== 'order') ? admScreen : 'orders';
    admNav('order', b.dataset.admOrder);
  }));
  $$('#page-admin [data-adm-orderback]').forEach((b) => b.addEventListener('click', () => {
    try { if (history.state && history.state.khAdm) { history.back(); return; } } catch (e) {}
    admScreen = admOrderFrom || 'orders'; admThread = null; renderAdminApp();
  }));
  $$('#page-admin [data-adm-cust]').forEach((b) => b.addEventListener('click', () => {
    admNav('customer', b.dataset.admCust);
  }));
  $$('#page-admin [data-adm-chat]').forEach((b) => b.addEventListener('click', () => {
    admThread = b.dataset.admChat;
    const list = admThreadGet(admThread).map((m) => Object.assign({}, m, { seen: true }));
    admWrite(admThreadKey(admThread), list);
    admNav('thread', admThread);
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
    admNav('driver', b.dataset.admDriver);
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
  $$('#page-admin [data-adm-ecust]').forEach((b) => b.addEventListener('click', () => {
    const phone = b.dataset.admEcust;
    const nm = b.dataset.admEcustname || phone;
    admConfirm({
      title: 'سبب حذف الحساب',
      body: 'سبب حذف «' + esc(nm) + '» — النص ده هو اللي هيظهر للعميل في شاشة القفل.<br>سيبه فاضي = مفيش سبب هيظهر.',
      ok: 'حفظ',
      input: { placeholder: 'سبب الحذف', value: b.dataset.admEcustreason || '' },
      onOk: async (reason) => {
        if (typeof supaSetDeletedReason !== 'function') { toast('مش قادر أحفظ السبب'); return; }
        const r = await supaSetDeletedReason(phone, reason);
        if (!r || !r.ok) { toast('مش قادر أحفظ السبب — جرّب تاني'); return; }
        admArchData.customers = null;
        await admLoadArchived(true);
        renderAdminApp();
        toast('سبب الحذف اتحفظ');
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
      input: { placeholder: 'سبب الحذف (اختياري) — هيظهر للعميل في شاشة القفل' },
      onOk: async (reason) => {
        const r = await supaArchiveCustomer(phone, nm, cnt, reason);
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
        admArchData.customers = null;
        try { await admLoadArchived(true); } catch (e) {}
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
  if (addDrv) addDrv.addEventListener('click', () => { admNav('driverNew', null); });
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
