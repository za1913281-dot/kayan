/* ============================================================
   لوحة الإدارة — شكل ولوحة تحكم خاصة بالمحل (مش زي شاشات العميل)
   أيقونات: العملاء · المناديب · المنتجات والأسعار · الطلبات · الشات
   التخزين دلوقتي على الجهاز (localStorage) بنفس الشكل اللي الـSupabase هياخده،
   فأول ما المفاتيح تيجي بيتغيّر مكان التخزين بس (شوف supabase/PLAN.md).
   ============================================================ */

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
  (typeof orders !== 'undefined' ? orders : []).forEach((o) => {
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
  return Object.keys(map).map((k) => map[k]).sort((a, b) => b.last - a.last);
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
  { id: 'notifs', t: 'إشعارات', s: 'ابعت للمناديب أو العملاء', ic: 'M12 3a5 5 0 0 0-5 5v3l-2 4h14l-2-4V8a5 5 0 0 0-5-5z M10 18a2 2 0 0 0 4 0' },
  { id: 'chat', t: 'الشات', s: 'رد على كل عميل', ic: 'M21 12a8 8 0 0 1-8 8H8l-4 3v-6.5A8 8 0 0 1 12 4h1a8 8 0 0 1 8 8z' }
];

function admTile(id) { return ADM_TILES.find((t) => t.id === id) || ADM_TILES[0]; }

function admHead(title, backTo) {
  return `<div class="ad-top">
    <button class="ad-back" data-adm-go="${backTo || 'home'}" aria-label="رجوع">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>
    </button>
    <div class="ad-title">${esc(title)}</div>
    <div class="ad-badge">إدارة</div>
  </div>`;
}

function admEmpty(title, sub) {
  return `<div class="ad-empty"><div class="ad-empty-ic">•</div><div class="ad-empty-t">${esc(title)}</div><div class="ad-empty-s">${esc(sub)}</div></div>`;
}

/* ---------- الشاشات ---------- */
function admHome() {
  const pend = (typeof orders !== 'undefined' ? orders : []).filter((o) => o.status === 'new').length;
  const custs = admCustList().length;
  const threads = admThreads().filter((t) => t.unread > 0).length;
  return `
    ${admHead('لوحة الإدارة')}
    <div class="ad-stats">
      <div class="ad-stat"><b>${ar(pend)}</b><span>طلب جديد</span></div>
      <div class="ad-stat"><b>${ar(custs)}</b><span>عميل</span></div>
      <div class="ad-stat"><b>${ar(threads)}</b><span>رسالة جديدة</span></div>
    </div>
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
        ${o.driverName ? `<div class="ad-sub"><b>المندوب: ${esc(o.driverName)}</b></div>` : ''}
        <div class="ad-actions">
          ${o.status === 'new' ? `<button class="mini ok" data-adm-act="accept" data-id="${esc(o.id)}">اقبل</button><button class="mini bad" data-adm-act="reject" data-id="${esc(o.id)}">ارفض</button>` : ''}
          ${o.status === 'accepted' ? `<button class="mini blue" data-adm-act="deliver" data-id="${esc(o.id)}">اتسلّم</button>` : ''}
          <button class="mini ghost" data-adm-chat="${esc(o.phone)}">كلّمه</button>
          ${o.status !== 'delivered' && o.status !== 'rejected' ? `<select class="input ad-in" data-adm-assign="${esc(o.id)}" style="padding:5px 7px;font-size:11.5px">
            <option value="">إسناد مندوب…</option>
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
    const name = nameEl ? nameEl.value.trim() : p.name;
    const price = priceEl ? Number(String(priceEl.value).replace(/[^0-9.]/g, '')) : p.price;
    if (!name || !isFinite(price)) continue;
    if (name === p.name && price === p.price) continue;
    if (p.remote && typeof supaAuthCall === 'function') {
      const r = await supaAuthCall('/rest/v1/products?id=eq.' + encodeURIComponent(p.id), {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { name: name, price: price }
      });
      if (r !== null) ok++; else fail++;
    } else {
      const local = products.find((x) => x.id === p.id);
      if (local) { local.name = name; local.price = price; ok++; }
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
  if (name.length < 2) { toast('اكتب اسم الصنف'); return; }
  if (!isFinite(price) || price <= 0) { toast('اكتب سعر صح'); return; }
  if (!cat) { toast('اختار القسم'); return; }
  const imgInput = $('#npImg');
  let imageUrl = null;
  if (imgInput && imgInput.files && imgInput.files[0]) {
    imageUrl = await admImageDataUrl(imgInput.files[0]);
  }
  if (typeof supaAuthCall !== 'function') { toast('محتاج تدخل الأول'); return; }
  const rows = await supaAuthCall('/rest/v1/products', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: { category: cat, name: name, price: price, image_url: imageUrl, available: true, sort_order: 500 }
  });
  if (!Array.isArray(rows) || !rows.length) {
    toast('مش قادر أضيف الصنف — جرّب تاني، ولو الجلسة خلصت هتتجدد لوحدها');
    return;
  }
  admNewFor = null;
  await admLoadProductsRemote();
  if (typeof supaSyncProducts === 'function') supaSyncProducts();
  renderAdminApp();
  toast('الصنف اتضاف ووصل للسيرفر');
}

function admImageDataUrl(file) {
  return new Promise((resolve) => {
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 420;
        const r = Math.min(max / img.width, max / img.height, 1);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(null);
      img.src = rd.result;
    };
    rd.onerror = () => resolve(null);
    rd.readAsDataURL(file);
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
  if (typeof supaCall !== 'function') return null;
  const rows = await supaCall('/rest/v1/products?select=id,category,name,detail,price,image_url,available,sort_order&order=sort_order');
  if (Array.isArray(rows)) admProductsRemote = rows;
  return admProductsRemote;
}

function admProdRows() {
  if (admProductsRemote && admProductsRemote.length) {
    return admProductsRemote.map((r) => ({
      id: r.id, cat: r.category, name: r.name, price: Number(r.price),
      img: r.image_url || '', available: r.available !== false, remote: true
    }));
  }
  return admProductsFresh().map((p) => ({ id: p.id, cat: p.cat, name: p.name, price: Number(p.price), img: p.img, available: prodAvailable(p.id), remote: false }));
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
      <div class="ad-actions" style="margin-top:8px">
        <label class="mini ghost" for="img-${esc(p.id)}">غيّر الصورة</label>
        <input id="img-${esc(p.id)}" type="file" accept="image/*" data-adm-img="${esc(p.id)}" style="display:none" />
        <button class="mini ${p.available ? 'ok' : 'bad'}" data-adm-avail="${esc(p.id)}">${p.available ? 'متاح' : 'مش متاح'}</button>
      </div>
    </div>`;
}

function admProducts() {
  const all = admProdRows();
  const cats = (typeof CATEGORIES !== 'undefined' ? CATEGORIES : []).map((c) => c.id);
  const extra = [...new Set(all.map((p) => p.cat))].filter((c) => cats.indexOf(c) < 0);
  const order = cats.concat(extra);
  const nameOf = (id) => (typeof CATEGORIES !== 'undefined' ? ((CATEGORIES.find((c) => c.id === id) || {}).name || id) : id);
  return `
    ${admHead('المنتجات والأسعار')}
    <p class="hint" style="margin-bottom:12px">كل قسم لوحده. تعدّل الاسم والسعر والإتاحة، وتضيف صنف جديد جوّه القسم — والتغيير بيوصل لتطبيق العميل من السيرفر.</p>
    ${order.map((cat) => {
      const list = all.filter((p) => p.cat === cat);
      return `
      <div class="ad-card" style="background:#f8f2e6">
        <div class="ad-row1" style="margin-bottom:8px">
          <b style="font-size:14.5px">${esc(nameOf(cat))}</b>
          <span class="chip">${ar(list.length)} صنف</span>
          <span class="sp" style="flex:1"></span>
          <button class="mini ok" data-adm-newprod="${esc(cat)}">+ إضافة منتج</button>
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
    <div class="field">
      <label class="mini ghost" for="npImg" style="display:inline-block">صورة (اختياري)</label>
      <input id="npImg" type="file" accept="image/*" style="display:none" />
      <div id="npImgName" class="ad-sub">مفيش صورة مختارة</div>
      <img id="npImgPreview" alt="" style="display:none;width:76px;height:76px;object-fit:cover;border-radius:10px;margin-top:6px;border:1px solid #e9ddc9" />
    </div>
    <div class="ad-actions">
      <button class="mini ok" id="npSave">أضف الصنف</button>
      <button class="mini ghost" id="npCancel">إلغاء</button>
    </div>
  </div>`;
}

function admCustomersScreen() {
  const list = admCustList();
  return `
    ${admHead('العملاء')}
    ${list.length ? list.map((c) => `
      <button class="ad-card ad-click" data-adm-cust="${esc(c.phone)}">
        <div class="ad-row1"><b>${esc(c.name || 'عميل')}</b><b style="margin-inline-start:auto">${money(c.total)}</b></div>
        <div class="ad-sub" dir="ltr" style="text-align:start">${esc(c.phone)}</div>
        <div class="ad-sub">${ar(c.count)} أوردر · آخر أوردر ${esc(admTime(c.last))}</div>
      </button>`).join('') : admEmpty('مفيش عملاء لسه', 'أي عميل يعمل أوردر من التطبيق بيتسجل هنا بتليفونه.')}`;
}

function admCustomer(phone) {
  const c = admCustList().find((x) => x.phone === phone);
  const hisOrders = (typeof orders !== 'undefined' ? orders : []).filter((o) => o.phone === phone);
  return `
    ${admHead(c ? (c.name || phone) : phone, 'customers')}
    ${c ? `<div class="ad-stats">
      <div class="ad-stat"><b>${ar(c.count)}</b><span>أوردر</span></div>
      <div class="ad-stat"><b>${money(c.total)}</b><span>إجمالي</span></div>
      <div class="ad-stat"><b>${esc(admTime(c.last).split(',')[0] || '-')}</b><span>آخر أوردر</span></div>
    </div>` : ''}
    <div class="ad-sub" dir="ltr" style="text-align:start;margin:10px 0">${esc(phone)}</div>
    ${c && c.address ? `<div class="ad-sub" style="margin-bottom:10px">${esc(c.address)}</div>` : ''}
    <button class="btn ghost sm" data-adm-chat="${esc(phone)}" style="width:100%;margin-bottom:12px">افتح الشات معاه</button>
    ${hisOrders.map((o) => `
      <div class="ad-card">
        <div class="ad-row1"><b>${esc(o.code)}</b><span class="chip ${admSt(o.status).cls}">${admSt(o.status).label}</span><b style="margin-inline-start:auto">${money(o.total)}</b></div>
        <div class="ad-sub">${(o.items || []).map((i) => esc(i.name) + ' ×' + ar(i.qty)).join(' · ')}</div>
      </div>`).join('')}`;
}

function admDriversScreen() {
  const list = admDriversAll();
  return `
    ${admHead('المناديب')}
    <button class="btn" id="admAddDriver" style="width:100%;margin-bottom:12px">+ إضافة مندوب</button>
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
  toast(rec.loginOk ? 'حساب المندوب اتعمل — يقدر يدخل بتطبيق المندوب' : 'حساب المندوب اتعمل على الجهاز — دخول السيرفر محتاج المحاولة تاني');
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
let admRemoteDrivers = null;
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
  if (typeof supaSession !== 'function' || !supaSession()) return;
  const [rows, drv, nf] = await Promise.all([
    typeof supaAdminOrders === 'function' ? supaAdminOrders() : null,
    typeof supaAdminDrivers === 'function' ? supaAdminDrivers() : null,
    typeof supaNotifsAdmin === 'function' ? supaNotifsAdmin() : null
  ]);
  if (Array.isArray(rows)) admRemoteOrders = rows;
  if (Array.isArray(drv)) admRemoteDrivers = drv;
  if (Array.isArray(nf)) admNotifs = nf;
  if (Array.isArray(drv) && typeof supaDriverStats === 'function') {
    const pairs = await Promise.all(drv.map(async (d) => [d.id, await supaDriverStats(d.id)]));
    const map = {};
    pairs.forEach(([id, st]) => { if (st) map[id] = st; });
    admDrvStats = map;
  }
  if (typeof admLoadProductsRemote === 'function') await admLoadProductsRemote();
  if (route === 'admin') renderAdminApp();
}

function admUnlockedNow() {
  if (adminUnlocked) return true;
  if (typeof supaSession === 'function' && supaSession()) { adminUnlocked = true; return true; }
  return false;
}

function admLoginForm() {
  const s = (typeof supaSession === 'function') ? supaSession() : null;
  return `
    <div class="ad-top"><div class="ad-title">لوحة الإدارة</div><div class="ad-badge">إدارة</div></div>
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
  else html = admHome();
  page.innerHTML = html;

  $$('#page-admin [data-adm-go]').forEach((b) => b.addEventListener('click', () => {
    admScreen = b.dataset.admGo;
    if (admScreen === 'home') admThread = null;
    renderAdminApp();
    /* شاشة الأوردرات والمناديب بتقرا من السيرفر كل مرة عشان الحالة متبقى قديمة */
    if ((admScreen === 'orders' || admScreen === 'drivers') && typeof supaSession === 'function' && supaSession()) {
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
  $$('#page-admin [data-adm-act]').forEach((b) => b.addEventListener('click', async () => {
    const next = b.dataset.admAct === 'accept' ? 'accepted' : b.dataset.admAct === 'reject' ? 'rejected' : 'delivered';
    const remote = (admRemoteOrders || []).find((x) => x.id === b.dataset.id);
    const local = orders.find((x) => x.id === b.dataset.id);
    if (remote && typeof supaSetOrderStatus === 'function') {
      const ok = await supaSetOrderStatus(remote.id, next);
      if (!ok) { toast('مش قادر أحدّث الأوردر'); return; }
      remote.status = next;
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
  if (npImg) npImg.addEventListener('change', () => {
    const f = npImg.files && npImg.files[0];
    const nameEl = $('#npImgName');
    const prev = $('#npImgPreview');
    if (!f) { if (nameEl) nameEl.textContent = 'مفيش صورة مختارة'; if (prev) prev.style.display = 'none'; return; }
    if (nameEl) nameEl.textContent = 'الصورة اتظبطت: ' + f.name;
    const url = URL.createObjectURL(f);
    if (prev) { prev.src = url; prev.style.display = 'block'; }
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
  $$('#page-admin [data-adm-img]').forEach((inp) => inp.addEventListener('change', () => {
    const file = inp.files && inp.files[0];
    if (!file) return;
    const pid = inp.dataset.admImg;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        /* نصغّر الصورة قبل الحفظ عشان مساحة الجهاز */
        const max = 420;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale);
        cv.height = Math.round(img.height * scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const dataUrl = cv.toDataURL('image/jpeg', 0.72);
        const p = products.find((x) => x.id === pid);
        if (!p) return;
        p.img = dataUrl;
        /* الصورة بتتحفظ في IndexedDB (مش في localStorage) */
        if (typeof idbPut === 'function') {
          idbPut(pid, dataUrl).then(() => { renderAdminApp(); toast('الصورة اتغيّرت'); })
            .catch(() => { toast('تعذّر حفظ الصورة على الجهاز'); });
        } else {
          renderAdminApp();
          toast('الصورة اتغيّرت');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }));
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
    const remote = (admRemoteDrivers || []).find((x) => x.id === id);
    if (remote && typeof supaAuthCall === 'function') {
      b.disabled = true;
      const r = await supaAuthCall('/rest/v1/drivers?id=eq.' + encodeURIComponent(id), {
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
  $$('#page-admin [data-adm-assign]').forEach((sel) => sel.addEventListener('change', async () => {
    const id = sel.dataset.admAssign;
    const remote = (admRemoteOrders || []).find((x) => x.id === id);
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
  { id: 'notifs', t: 'إشعارات', s: 'ابعت للمناديب أو العملاء', ic: 'M12 3a5 5 0 0 0-5 5v3l-2 4h14l-2-4V8a5 5 0 0 0-5-5z M10 18a2 2 0 0 0 4 0' },
  { id: 'chat', t: 'الشات', s: 'رد على كل عميل', ic: 'M21 12a8 8 0 0 1-8 8H8l-4 3v-6.5A8 8 0 0 1 12 4h1a8 8 0 0 1 8 8z' }
];

function admTile(id) { return ADM_TILES.find((t) => t.id === id) || ADM_TILES[0]; }

function admHead(title, backTo) {
  return `<div class="ad-top">
    <button class="ad-back" data-adm-go="${backTo || 'home'}" aria-label="رجوع">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>
    </button>
    <div class="ad-title">${esc(title)}</div>
    <div class="ad-badge">إدارة</div>
  </div>`;
}

function admEmpty(title, sub) {
  return `<div class="ad-empty"><div class="ad-empty-ic">•</div><div class="ad-empty-t">${esc(title)}</div><div class="ad-empty-s">${esc(sub)}</div></div>`;
}

/* ---------- الشاشات ---------- */
function admHome() {
  const pend = (typeof orders !== 'undefined' ? orders : []).filter((o) => o.status === 'new').length;
  const custs = admCustList().length;
  const threads = admThreads().filter((t) => t.unread > 0).length;
  return `
    ${admHead('لوحة الإدارة')}
    <div class="ad-stats">
      <div class="ad-stat"><b>${ar(pend)}</b><span>طلب جديد</span></div>
      <div class="ad-stat"><b>${ar(custs)}</b><span>عميل</span></div>
      <div class="ad-stat"><b>${ar(threads)}</b><span>رسالة جديدة</span></div>
    </div>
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
  if (admRemoteOrders && admRemoteOrders.length) return admRemoteOrders;
  return (typeof orders !== 'undefined' ? orders : []);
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
        ${o.driverName ? `<div class="ad-sub"><b>المندوب: ${esc(o.driverName)}</b></div>` : ''}
        <div class="ad-actions">
          ${o.status === 'new' ? `<button class="mini ok" data-adm-act="accept" data-id="${esc(o.id)}">اقبل</button><button class="mini bad" data-adm-act="reject" data-id="${esc(o.id)}">ارفض</button>` : ''}
          ${o.status === 'accepted' ? `<button class="mini blue" data-adm-act="deliver" data-id="${esc(o.id)}">اتسلّم</button>` : ''}
          <button class="mini ghost" data-adm-chat="${esc(o.phone)}">كلّمه</button>
          ${o.status !== 'delivered' && o.status !== 'rejected' ? `<select class="input ad-in" data-adm-assign="${esc(o.id)}" style="padding:5px 7px;font-size:11.5px">
            <option value="">إسناد مندوب…</option>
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
    const name = nameEl ? nameEl.value.trim() : p.name;
    const price = priceEl ? Number(String(priceEl.value).replace(/[^0-9.]/g, '')) : p.price;
    if (!name || !isFinite(price)) continue;
    if (name === p.name && price === p.price) continue;
    if (p.remote && typeof supaAuthCall === 'function') {
      const r = await supaAuthCall('/rest/v1/products?id=eq.' + encodeURIComponent(p.id), {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { name: name, price: price }
      });
      if (r !== null) ok++; else fail++;
    } else {
      const local = products.find((x) => x.id === p.id);
      if (local) { local.name = name; local.price = price; ok++; }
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
  if (name.length < 2) { toast('اكتب اسم الصنف'); return; }
  if (!isFinite(price) || price <= 0) { toast('اكتب سعر صح'); return; }
  if (!cat) { toast('اختار القسم'); return; }
  const imgInput = $('#npImg');
  let imageUrl = null;
  if (imgInput && imgInput.files && imgInput.files[0]) {
    imageUrl = await admImageDataUrl(imgInput.files[0]);
  }
  if (typeof supaAuthCall !== 'function') { toast('محتاج تدخل الأول'); return; }
  const rows = await supaAuthCall('/rest/v1/products', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: { category: cat, name: name, price: price, image_url: imageUrl, available: true, sort_order: 500 }
  });
  if (!Array.isArray(rows) || !rows.length) {
    toast('مش قادر أضيف الصنف — جرّب تاني، ولو الجلسة خلصت هتتجدد لوحدها');
    return;
  }
  admNewFor = null;
  await admLoadProductsRemote();
  if (typeof supaSyncProducts === 'function') supaSyncProducts();
  renderAdminApp();
  toast('الصنف اتضاف ووصل للسيرفر');
}

function admImageDataUrl(file) {
  return new Promise((resolve) => {
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 420;
        const r = Math.min(max / img.width, max / img.height, 1);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(null);
      img.src = rd.result;
    };
    rd.onerror = () => resolve(null);
    rd.readAsDataURL(file);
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
  if (typeof supaCall !== 'function') return null;
  const rows = await supaCall('/rest/v1/products?select=id,category,name,detail,price,image_url,available,sort_order&order=sort_order');
  if (Array.isArray(rows)) admProductsRemote = rows;
  return admProductsRemote;
}

function admProdRows() {
  if (admProductsRemote && admProductsRemote.length) {
    return admProductsRemote.map((r) => ({
      id: r.id, cat: r.category, name: r.name, price: Number(r.price),
      img: r.image_url || '', available: r.available !== false, remote: true
    }));
  }
  return admProductsFresh().map((p) => ({ id: p.id, cat: p.cat, name: p.name, price: Number(p.price), img: p.img, available: prodAvailable(p.id), remote: false }));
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
      <div class="ad-actions" style="margin-top:8px">
        <label class="mini ghost" for="img-${esc(p.id)}">غيّر الصورة</label>
        <input id="img-${esc(p.id)}" type="file" accept="image/*" data-adm-img="${esc(p.id)}" style="display:none" />
        <button class="mini ${p.available ? 'ok' : 'bad'}" data-adm-avail="${esc(p.id)}">${p.available ? 'متاح' : 'مش متاح'}</button>
      </div>
    </div>`;
}

function admProducts() {
  const all = admProdRows();
  const cats = (typeof CATEGORIES !== 'undefined' ? CATEGORIES : []).map((c) => c.id);
  const extra = [...new Set(all.map((p) => p.cat))].filter((c) => cats.indexOf(c) < 0);
  const order = cats.concat(extra);
  const nameOf = (id) => (typeof CATEGORIES !== 'undefined' ? ((CATEGORIES.find((c) => c.id === id) || {}).name || id) : id);
  return `
    ${admHead('المنتجات والأسعار')}
    <p class="hint" style="margin-bottom:12px">كل قسم لوحده. تعدّل الاسم والسعر والإتاحة، وتضيف صنف جديد جوّه القسم — والتغيير بيوصل لتطبيق العميل من السيرفر.</p>
    ${order.map((cat) => {
      const list = all.filter((p) => p.cat === cat);
      return `
      <div class="ad-card" style="background:#f8f2e6">
        <div class="ad-row1" style="margin-bottom:8px">
          <b style="font-size:14.5px">${esc(nameOf(cat))}</b>
          <span class="chip">${ar(list.length)} صنف</span>
          <span class="sp" style="flex:1"></span>
          <button class="mini ok" data-adm-newprod="${esc(cat)}">+ إضافة منتج</button>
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
    <div class="field">
      <label class="mini ghost" for="npImg" style="display:inline-block">صورة (اختياري)</label>
      <input id="npImg" type="file" accept="image/*" style="display:none" />
      <div id="npImgName" class="ad-sub">مفيش صورة مختارة</div>
      <img id="npImgPreview" alt="" style="display:none;width:76px;height:76px;object-fit:cover;border-radius:10px;margin-top:6px;border:1px solid #e9ddc9" />
    </div>
    <div class="ad-actions">
      <button class="mini ok" id="npSave">أضف الصنف</button>
      <button class="mini ghost" id="npCancel">إلغاء</button>
    </div>
  </div>`;
}

function admCustomersScreen() {
  const list = admCustList();
  return `
    ${admHead('العملاء')}
    ${list.length ? list.map((c) => `
      <button class="ad-card ad-click" data-adm-cust="${esc(c.phone)}">
        <div class="ad-row1"><b>${esc(c.name || 'عميل')}</b><b style="margin-inline-start:auto">${money(c.total)}</b></div>
        <div class="ad-sub" dir="ltr" style="text-align:start">${esc(c.phone)}</div>
        <div class="ad-sub">${ar(c.count)} أوردر · آخر أوردر ${esc(admTime(c.last))}</div>
      </button>`).join('') : admEmpty('مفيش عملاء لسه', 'أي عميل يعمل أوردر من التطبيق بيتسجل هنا بتليفونه.')}`;
}

function admCustomer(phone) {
  const c = admCustList().find((x) => x.phone === phone);
  const hisOrders = (typeof orders !== 'undefined' ? orders : []).filter((o) => o.phone === phone);
  return `
    ${admHead(c ? (c.name || phone) : phone, 'customers')}
    ${c ? `<div class="ad-stats">
      <div class="ad-stat"><b>${ar(c.count)}</b><span>أوردر</span></div>
      <div class="ad-stat"><b>${money(c.total)}</b><span>إجمالي</span></div>
      <div class="ad-stat"><b>${esc(admTime(c.last).split(',')[0] || '-')}</b><span>آخر أوردر</span></div>
    </div>` : ''}
    <div class="ad-sub" dir="ltr" style="text-align:start;margin:10px 0">${esc(phone)}</div>
    ${c && c.address ? `<div class="ad-sub" style="margin-bottom:10px">${esc(c.address)}</div>` : ''}
    <button class="btn ghost sm" data-adm-chat="${esc(phone)}" style="width:100%;margin-bottom:12px">افتح الشات معاه</button>
    ${hisOrders.map((o) => `
      <div class="ad-card">
        <div class="ad-row1"><b>${esc(o.code)}</b><span class="chip ${admSt(o.status).cls}">${admSt(o.status).label}</span><b style="margin-inline-start:auto">${money(o.total)}</b></div>
        <div class="ad-sub">${(o.items || []).map((i) => esc(i.name) + ' ×' + ar(i.qty)).join(' · ')}</div>
      </div>`).join('')}`;
}

function admDriversScreen() {
  const list = admDriversAll();
  return `
    ${admHead('المناديب')}
    <button class="btn" id="admAddDriver" style="width:100%;margin-bottom:12px">+ إضافة مندوب</button>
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
  toast(rec.loginOk ? 'حساب المندوب اتعمل — يقدر يدخل بتطبيق المندوب' : 'حساب المندوب اتعمل على الجهاز — دخول السيرفر محتاج المحاولة تاني');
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
let admRemoteDrivers = null;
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
  if (typeof supaSession !== 'function' || !supaSession()) return;
  const [rows, drv, nf] = await Promise.all([
    typeof supaAdminOrders === 'function' ? supaAdminOrders() : null,
    typeof supaAdminDrivers === 'function' ? supaAdminDrivers() : null,
    typeof supaNotifsAdmin === 'function' ? supaNotifsAdmin() : null
  ]);
  if (Array.isArray(rows)) admRemoteOrders = rows;
  if (Array.isArray(drv)) admRemoteDrivers = drv;
  if (Array.isArray(nf)) admNotifs = nf;
  if (Array.isArray(drv) && typeof supaDriverStats === 'function') {
    const pairs = await Promise.all(drv.map(async (d) => [d.id, await supaDriverStats(d.id)]));
    const map = {};
    pairs.forEach(([id, st]) => { if (st) map[id] = st; });
    admDrvStats = map;
  }
  if (typeof admLoadProductsRemote === 'function') await admLoadProductsRemote();
  if (route === 'admin') renderAdminApp();
}

function admUnlockedNow() {
  if (adminUnlocked) return true;
  if (typeof supaSession === 'function' && supaSession()) { adminUnlocked = true; return true; }
  return false;
}

function admLoginForm() {
  const s = (typeof supaSession === 'function') ? supaSession() : null;
  return `
    <div class="ad-top"><div class="ad-title">لوحة الإدارة</div><div class="ad-badge">إدارة</div></div>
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
  else html = admHome();
  page.innerHTML = html;

  $$('#page-admin [data-adm-go]').forEach((b) => b.addEventListener('click', () => {
    admScreen = b.dataset.admGo;
    if (admScreen === 'home') admThread = null;
    renderAdminApp();
    /* شاشة الأوردرات والمناديب بتقرا من السيرفر كل مرة عشان الحالة متبقى قديمة */
    if ((admScreen === 'orders' || admScreen === 'drivers') && typeof supaSession === 'function' && supaSession()) {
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
  $$('#page-admin [data-adm-act]').forEach((b) => b.addEventListener('click', async () => {
    const next = b.dataset.admAct === 'accept' ? 'accepted' : b.dataset.admAct === 'reject' ? 'rejected' : 'delivered';
    const remote = (admRemoteOrders || []).find((x) => x.id === b.dataset.id);
    const local = orders.find((x) => x.id === b.dataset.id);
    if (remote && typeof supaSetOrderStatus === 'function') {
      const ok = await supaSetOrderStatus(remote.id, next);
      if (!ok) { toast('مش قادر أحدّث الأوردر'); return; }
      remote.status = next;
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
  if (npImg) npImg.addEventListener('change', () => {
    const f = npImg.files && npImg.files[0];
    const nameEl = $('#npImgName');
    const prev = $('#npImgPreview');
    if (!f) { if (nameEl) nameEl.textContent = 'مفيش صورة مختارة'; if (prev) prev.style.display = 'none'; return; }
    if (nameEl) nameEl.textContent = 'الصورة اتظبطت: ' + f.name;
    const url = URL.createObjectURL(f);
    if (prev) { prev.src = url; prev.style.display = 'block'; }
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
  $$('#page-admin [data-adm-img]').forEach((inp) => inp.addEventListener('change', () => {
    const file = inp.files && inp.files[0];
    if (!file) return;
    const pid = inp.dataset.admImg;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        /* نصغّر الصورة قبل الحفظ عشان مساحة الجهاز */
        const max = 420;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale);
        cv.height = Math.round(img.height * scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const dataUrl = cv.toDataURL('image/jpeg', 0.72);
        const p = products.find((x) => x.id === pid);
        if (!p) return;
        p.img = dataUrl;
        /* الصورة بتتحفظ في IndexedDB (مش في localStorage) */
        if (typeof idbPut === 'function') {
          idbPut(pid, dataUrl).then(() => { renderAdminApp(); toast('الصورة اتغيّرت'); })
            .catch(() => { toast('تعذّر حفظ الصورة على الجهاز'); });
        } else {
          renderAdminApp();
          toast('الصورة اتغيّرت');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }));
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
    const remote = (admRemoteDrivers || []).find((x) => x.id === id);
    if (remote && typeof supaAuthCall === 'function') {
      b.disabled = true;
      const r = await supaAuthCall('/rest/v1/drivers?id=eq.' + encodeURIComponent(id), {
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
  $$('#page-admin [data-adm-assign]').forEach((sel) => sel.addEventListener('change', async () => {
    const id = sel.dataset.admAssign;
    const remote = (admRemoteOrders || []).find((x) => x.id === id);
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
