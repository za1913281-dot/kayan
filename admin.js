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

/* ---------- أدوات واجهة ---------- */
const ADM_TILES = [
  { id: 'orders', t: 'الطلبات', s: 'قبول · رفض · تسليم', ic: 'M6 6h15l-1.5 9h-12z M6 6 5 3H2 M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2 M18 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2' },
  { id: 'products', t: 'المنتجات والأسعار', s: 'اسم · سعر · صورة', ic: 'M4 7h16v13H4z M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' },
  { id: 'customers', t: 'العملاء', s: 'اللي طلبوا من التطبيق', ic: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21a8 8 0 0 1 16 0' },
  { id: 'drivers', t: 'المناديب', s: 'اللي سجّلوا للتوصيل', ic: 'M3 16V7h11v9 M14 11h4l3 3v2h-7 M6.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3 M17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3' },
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

function admOrders() {
  const list = (typeof orders !== 'undefined' ? orders : []);
  return `
    ${admHead('الطلبات')}
    ${list.length ? list.map((o) => `
      <div class="ad-card">
        <div class="ad-row1">
          <b>${esc(o.code)}</b>
          <span class="chip ${(STATUS[o.status] || STATUS.new).cls}">${(STATUS[o.status] || STATUS.new).label}</span>
          <b style="margin-inline-start:auto">${money(o.total)}</b>
        </div>
        <div class="ad-sub">${esc(o.name)} · <span dir="ltr">${esc(o.phone)}</span></div>
        <div class="ad-sub">${esc(o.address)}</div>
        <div class="ad-sub">${(o.items || []).map((i) => esc(i.name) + ' ×' + ar(i.qty)).join(' · ')}</div>
        <div class="ad-actions">
          ${o.status === 'new' ? `<button class="mini ok" data-adm-act="accept" data-id="${esc(o.id)}">اقبل</button><button class="mini bad" data-adm-act="reject" data-id="${esc(o.id)}">ارفض</button>` : ''}
          ${o.status === 'accepted' ? `<button class="mini blue" data-adm-act="deliver" data-id="${esc(o.id)}">اتسلّم</button>` : ''}
          <button class="mini ghost" data-adm-chat="${esc(o.phone)}">كلّمه</button>
        </div>
      </div>`).join('') : admEmpty('مفيش طلبات لسه', 'أول ما عميل يعمل أوردر هيظهر هنا على طول.')}`;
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

function admProducts() {
  return `
    ${admHead('المنتجات والأسعار')}
    <p class="hint" style="margin-bottom:12px">تعديل الاسم والسعر، وتغيير صورة الصنف من صور موبايلك.</p>
    ${admProductsFresh().map((p) => `
      <div class="ad-card">
        <div class="ad-row1">
          <img src="${p.img}" alt="" class="ad-thumb" />
          <div style="flex:1;min-width:0">
            <input class="input ad-in" value="${esc(p.name)}" data-adm-name="${esc(p.id)}" />
            <div class="ad-sub" style="margin-top:6px">${esc((CATEGORIES.find((c) => c.id === p.cat) || {}).name || p.cat)}</div>
          </div>
          <input class="input ad-in ad-price" value="${p.price}" inputmode="numeric" data-adm-price="${esc(p.id)}" />
        </div>
        <div class="ad-actions">
          <label class="mini ghost" for="img-${esc(p.id)}">غيّر الصورة</label>
          <input id="img-${esc(p.id)}" type="file" accept="image/*" data-adm-img="${esc(p.id)}" style="display:none" />
          <button class="mini ${p.available === false ? 'bad' : 'ok'}" data-adm-avail="${esc(p.id)}">${p.available === false ? 'مش متاح' : 'متاح'}</button>
        </div>
      </div>`).join('')}
    <button class="btn" id="admSaveProducts" style="width:100%;margin-top:8px">حفظ التعديلات</button>`;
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
        <div class="ad-row1"><b>${esc(o.code)}</b><span class="chip ${(STATUS[o.status] || STATUS.new).cls}">${(STATUS[o.status] || STATUS.new).label}</span><b style="margin-inline-start:auto">${money(o.total)}</b></div>
        <div class="ad-sub">${(o.items || []).map((i) => esc(i.name) + ' ×' + ar(i.qty)).join(' · ')}</div>
      </div>`).join('')}`;
}

function admDriversScreen() {
  const list = admDriversList();
  return `
    ${admHead('المناديب')}
    <button class="btn" id="admAddDriver" style="width:100%;margin-bottom:12px">+ إضافة مندوب</button>
    ${list.length ? list.map((d) => `
      <div class="ad-card">
        <div class="ad-drv">
          <span class="ad-ava">${esc((d.name || 'م').trim().charAt(0))}</span>
          <div style="flex:1;min-width:0">
            <div class="ad-row1" style="margin:0"><b>${esc(d.name || 'مندوب')}</b>
              <span class="chip ${d.active === false ? 'rejected' : 'delivered'}" style="margin-inline-start:auto">${d.active === false ? 'موقوف' : 'حساب جاهز'}</span>
            </div>
            <div class="ad-sub" dir="ltr" style="text-align:start">${esc(d.phone || '')}</div>
            <div class="ad-sub" dir="ltr" style="text-align:start">${esc(d.email || '')}</div>
            <div class="ad-sub">اتعمل ${esc(admTime(d.createdAt))}</div>
          </div>
        </div>
      </div>`).join('') : admEmpty('مفيش مناديب مسجلين', 'دوس «إضافة مندوب» واعمل حساب للمندوب بإيميل وباسورد — وبعدها هيدخل بيهم من تطبيق المندوب.')}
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
  admScreen = 'drivers';
  renderAdminApp();
  toast('حساب المندوب اتعمل');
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
function renderAdminApp() {
  const page = $('#page-admin');
  if (!adminUnlocked) {
    page.innerHTML = `
      <div class="ad-top"><div class="ad-title">لوحة الإدارة</div><div class="ad-badge">إدارة</div></div>
      <p class="hint" style="margin:14px 0">ادخل رمز الدخول.</p>
      <div class="field"><input class="input" id="pin" type="tel" inputmode="numeric" placeholder="الرمز" dir="ltr" style="text-align:center;letter-spacing:6px" /></div>
      <button class="btn" id="pinGo">دخول</button>`;
    $('#pinGo').addEventListener('click', () => {
      if ($('#pin').value.trim() === BRAND.adminPin) { adminUnlocked = true; admScreen = 'home'; renderAdminApp(); }
      else toast('الرمز غلط');
    });
    return;
  }

  let html = '';
  if (admScreen === 'orders') html = admOrders();
  else if (admScreen === 'products') html = admProducts();
  else if (admScreen === 'customers') html = admCustomersScreen();
  else if (admScreen === 'customer') html = admCustomer(admThread || '');
  else if (admScreen === 'drivers') html = admDriversScreen();
  else if (admScreen === 'driverNew') html = admDriverForm();
  else if (admScreen === 'chat') html = admChatList();
  else if (admScreen === 'thread') html = admThreadView(admThread);
  else html = admHome();
  page.innerHTML = html;

  $$('#page-admin [data-adm-go]').forEach((b) => b.addEventListener('click', () => {
    admScreen = b.dataset.admGo;
    if (admScreen === 'home') admThread = null;
    renderAdminApp();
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
  $$('#page-admin [data-adm-act]').forEach((b) => b.addEventListener('click', () => {
    const o = orders.find((x) => x.id === b.dataset.id);
    if (!o) return;
    o.status = b.dataset.admAct === 'accept' ? 'accepted' : b.dataset.admAct === 'reject' ? 'rejected' : 'delivered';
    write(K.orders, orders);
    renderAdminApp();
    toast('اتحدّث');
  }));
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
        const before = p.img;
        p.img = dataUrl;
        if (!write(K.products, products)) { p.img = before; toast('مساحة الجهاز امتلت — جرّب صورة أصغر'); return; }
        renderAdminApp();
        toast('الصورة اتغيّرت');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }));
  $$('#page-admin [data-adm-avail]').forEach((b) => b.addEventListener('click', () => {
    const fresh = admProductsFresh();
    const p = fresh.find((x) => x.id === b.dataset.admAvail);
    if (!p) return;
    p.available = p.available === false;
    if (!write(K.products, fresh)) { toast('مساحة الجهاز امتلت'); return; }
    /* نحدّث النسخة اللي في الميموري كمان */
    const mem = (typeof products !== 'undefined' ? products : []).find((x) => x.id === p.id);
    if (mem) mem.available = p.available;
    if (p.available === false && cart && cart[p.id]) { delete cart[p.id]; write(K.cart, cart); }
    renderAdminApp();
    toast(p.available === false ? 'الصنف بقى مش متاح' : 'الصنف رجع متاح');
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
  if (exit) exit.addEventListener('click', () => { adminUnlocked = false; admScreen = 'home'; renderAdminApp(); });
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
