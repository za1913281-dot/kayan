function toast(msg) {
  $('#toastText').textContent = msg;
  $('#toast').classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => $('#toast').classList.remove('on'), 1900);
}


const backBtn = (label) => `<button class="backbtn" data-go="home">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>
  ${label || 'الأقسام'}</button>`;

/* ===== تقييمات ===== */
function ratingOf(productId) {
  const rs = reviews.filter((r) => r.productId === productId);
  if (!rs.length) return { avg: 0, count: 0 };
  const avg = rs.reduce((s, r) => s + r.stars, 0) / rs.length;
  return { avg: Math.round(avg * 10) / 10, count: rs.length };
}
function starsHtml(avg) {
  let out = '';
  for (let i = 1; i <= 5; i++) out += i <= Math.round(avg) ? '★' : '☆';
  return `<span class="stars">${out}</span>`;
}
function ratingLine(pid) {
  const { avg, count } = ratingOf(pid);
  if (!count) return `<div class="pcard-rate"><span class="stars">☆☆☆☆☆</span> جديد</div>`;
  return `<div class="pcard-rate">${starsHtml(avg)}<b style="color:#2A1B12">${ar(avg)}</b> (${ar(count)})</div>`;
}

/* ===== سلة ===== */

/* الإتاحة في مفتاح صغير لوحده — عشان مفتاح الإتاحة مايكتبش مصفوفة المنتجات (بالصور) كلها */
const AVAIL_KEY = 'kh_avail';
function availMap() { try { const v = localStorage.getItem(AVAIL_KEY); return v ? JSON.parse(v) : {}; } catch (e) { return {}; } }
function prodAvailable(id) {
  try {
    const m = availMap();
    if (Object.prototype.hasOwnProperty.call(m, id)) return m[id] !== false;
    const list = read(K.products, DEFAULT_PRODUCTS);
    const p = list.find((x) => x.id === id);
    return !(p && p.available === false);
  } catch (e) { return true; }
}
function setProductAvailable(id, val) {
  const m = availMap();
  m[id] = !!val;
  try { localStorage.setItem(AVAIL_KEY, JSON.stringify(m)); } catch (e) { return false; }
  const p = products.find((x) => x.id === id);
  if (p) p.available = !!val;
  return true;
}

function cartLines() {
  return Object.keys(cart).map((id) => {
    const p = products.find((x) => x.id === id);
    return p ? { p, qty: cart[id] } : null;
  }).filter((l) => l && prodAvailable(l.p.id));
}
const cartCount = () => cartLines().reduce((s, l) => s + l.qty, 0);
const cartTotal = () => cartLines().reduce((s, l) => s + l.qty * l.p.price, 0);

function renderCartBar() {
  const n = cartCount();
  const bar = $('#cartbar');
  if (!n) { bar.classList.remove('on'); return; }
  bar.classList.add('on');
  $('#cartCount').textContent = 'السلة (' + ar(n) + ')';
  $('#cartTotal').textContent = ' · ' + money(cartTotal());
}
function addToCart(id, qty) {
  const prod = products.find((x) => x.id === id);
  if (!prod || !prodAvailable(id)) { toast('الصنف مش متاح دلوقتي'); return; }
  cart[id] = (cart[id] || 0) + (qty || 1);
  write(K.cart, cart);
  renderCartBar();
  toast('اتضاف للسلة');
}


/* ===== صور المنتجات في IndexedDB (مش في localStorage) ===== */
const IMG_DB = 'kayan-imgs';
function idbOpen() {
  return new Promise((res, rej) => {
    try {
      const r = indexedDB.open(IMG_DB, 1);
      r.onupgradeneeded = () => { try { r.result.createObjectStore('img'); } catch (e) {} };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
}
function idbPut(id, val) {
  return idbOpen().then((db) => new Promise((res, rej) => {
    const tx = db.transaction('img', 'readwrite');
    tx.objectStore('img').put(val, id);
    tx.oncomplete = () => res(true);
    tx.onerror = () => rej(tx.error);
  }));
}
function idbAll() {
  return idbOpen().then((db) => new Promise((res, rej) => {
    const out = {};
    const tx = db.transaction('img', 'readonly');
    const st = tx.objectStore('img');
    const cur = st.openCursor();
    cur.onsuccess = (e) => {
      const c = e.target.result;
      if (c) { out[c.key] = c.value; c.continue(); } else res(out);
    };
    cur.onerror = () => rej(cur.error);
  }));
}
async function idbLoadImages() {
  try {
    const all = await idbAll();
    let n = 0;
    Object.keys(all).forEach((id) => {
      const p = products.find((x) => x.id === id);
      if (p && all[id]) { p.img = all[id]; n++; }
    });
    return n;
  } catch (e) { return 0; }
}

/* ===== منتجات ===== */
function catCount(id) {
  return products.filter((p) => p.cat === id && prodAvailable(p.id)).length;
}

function renderHome() {
  const grid = $('#productGrid');
  grid.className = 'cats';
  grid.innerHTML = CATEGORIES.map((c) => `
    <a class="cat" href="#/category" data-cat="${esc(c.id)}">
      <img src="${c.img}" alt="${esc(c.name)}" loading="lazy" />
      <div class="cat-shade"></div>
      <div class="cat-txt">
        <div class="cat-name">${esc(c.name)}</div>
        <div class="cat-n">${ar(catCount(c.id))} أصناف</div>
      </div>
    </a>`).join('');
}

function renderCategory() {
  const cat = CATEGORIES.find((c) => c.id === state.cat) || CATEGORIES[0];
  const items = products.filter((p) => p.cat === cat.id && prodAvailable(p.id));
  const page = $('#page-category');
  page.innerHTML = `
    <button class="backbtn" data-go="home">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>
      كل الأقسام
    </button>
    <h1>${esc(cat.name)}</h1>
    <p class="hint" style="margin-bottom:14px">${ar(items.length)} صنف · اختار ودوس +</p>
    <div class="grid" id="catGrid">
      ${items.map((p) => `
        <div class="pcard">
          ${p.popular ? '<span class="badge-top">الأكثر طلبًا</span>' : ''}
          <img class="pcard-img" src="${p.img}" alt="${esc(p.name)}" loading="lazy" data-open="${esc(p.id)}" />
          <div class="pcard-body">
            <div class="pcard-name" data-open="${esc(p.id)}">${esc(p.name)}</div>
            ${ratingLine(p.id)}
            <div class="pcard-foot">
              <div class="price">${money(p.price)}</div>
              <button class="add" data-add="${esc(p.id)}" aria-label="أضف">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
              </button>
            </div>
          </div>
        </div>`).join('')}
    </div>`;
}

function openProduct(id) {
  const p = products.find((x) => x.id === id);
  if (!p) return;
  const { avg, count } = ratingOf(id);
  $('#sheetBody').innerHTML = `
    <img class="sheet-img" src="${p.img}" alt="" />
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-top:12px">
      <div>
        <h1 style="font-size:18px">${esc(p.name)}</h1>
        <div class="pcard-rate" style="margin-top:4px">${count ? starsHtml(avg) + ' <b style="color:#2A1B12">' + ar(avg) + '</b> (' + ar(count) + ' تقييم)' : '<span class="stars">☆☆☆☆☆</span> لسه مفيش تقييم'}</div>
      </div>
      <div class="price" style="font-size:17px">${money(p.price)}</div>
    </div>
    <p style="font-size:13px;color:var(--ink-70);margin:10px 0 14px">${esc(p.desc || '')}</p>
    <div class="row" style="margin-bottom:12px">
      <div class="qty"><button data-q="-1">−</button><b id="sheetQty">١</b><button data-q="1">+</button></div>
      <div style="font-size:12px;color:var(--ink-45)">الإجمالي <b id="sheetSum" style="color:var(--brand)">${money(p.price)}</b></div>
    </div>
    <button class="btn" id="sheetAdd">أضف للسلة</button>`;
  openSheet();
  let q = 1;
  const price = p.price;
  $('#sheetBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (b) {
      q = Math.max(1, q + Number(b.dataset.q));
      $('#sheetQty').textContent = ar(q);
      $('#sheetSum').textContent = money(price * q);
    }
    if (e.target.closest('#sheetAdd')) { addToCart(p.id, q); closeSheet(); }
  });
}

/* ===== الأوردر ===== */
function renderCheckout() {
  const lines = cartLines();
  const page = $('#page-checkout');
  if (!lines.length) {
    page.innerHTML = `${backBtn()}<div class="empty">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12h11L21 7H6"/></svg>
      <div>السلة فاضية</div>
      <button class="btn ghost" style="margin-top:14px" data-go="home">شوف المنيو</button></div>`;
    return;
  }
  page.innerHTML = `
    ${backBtn()}
    <h1>كمّل الأوردر</h1>
    <p class="hint" style="margin-bottom:16px">خطوتين وخلاص — الدفع كاش عند الاستلام.</p>

    <div style="background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:12px 14px;margin-bottom:16px">
      ${lines.map((l) => `<div class="oline" style="font-size:13px;padding:6px 0;align-items:center;gap:8px">
        <span style="flex:1">${esc(l.p.name)}</span>
        <span class="cqty" style="display:inline-flex;align-items:center;gap:6px;flex:none">
          <button class="cq" data-cq="-1" data-cid="${esc(l.p.id)}" aria-label="قلل الكمية" style="width:26px;height:26px;border-radius:8px;border:1.5px solid var(--line);background:#fff;font-weight:800;line-height:1">−</button>
          <b style="min-width:16px;text-align:center">${ar(l.qty)}</b>
          <button class="cq" data-cq="1" data-cid="${esc(l.p.id)}" aria-label="زود الكمية" style="width:26px;height:26px;border-radius:8px;border:1.5px solid var(--line);background:#fff;font-weight:800;line-height:1">+</button>
        </span>
        <b style="flex:none;min-width:52px;text-align:left">${money(l.p.price * l.qty)}</b>
        <button class="cdel" data-cdel="${esc(l.p.id)}" aria-label="شيل الصنف" style="flex:none;color:var(--bad);font-size:11.5px;font-weight:700;padding:2px 4px">شيل</button>
      </div>`).join('')}
      <div class="ototal"><span>حساب الأوردر · كاش عند الاستلام</span><span>${money(cartTotal())}</span></div>
      <div class="ofine">غير شامل حساب التوصيل</div>
    </div>

    <div class="field">
      <label class="label" for="fName">الاسم</label>
      <input class="input" id="fName" value="${esc(profile.name)}" placeholder="اسمك إيه؟" autocomplete="name" />
    </div>
    <div class="field">
      <label class="label" for="fPhone">رقم التليفون</label>
      <input class="input" id="fPhone" value="${esc(profile.phone)}" placeholder="01xxxxxxxxx" inputmode="tel" dir="ltr" style="text-align:right" autocomplete="tel" />
    </div>
    <div class="field">
      <label class="label" for="fAddr">العنوان بالتفصيل</label>
      <textarea class="input" id="fAddr" placeholder="الشارع، رقم العمارة، الدور، الشقة، وأي علامة تسهّل الوصول"></textarea>
    </div>
    <div class="field">
      <span class="label">طريقة الدفع</span>
      <div class="pick">
        <span class="radio"></span>
        <div>
          <div class="pick-t">الدفع عند الاستلام</div>
          <div class="pick-s">هتدفع كاش للمندوب لما الأوردر يوصلك</div>
        </div>
      </div>
    </div>
    <button class="btn" id="confirmOrder" style="margin-top:6px">تأكيد الأوردر · ${money(cartTotal())}</button>
    <p class="hint" style="text-align:center;margin-top:10px">حساب الأوردر غير شامل حساب التوصيل. مفيش أي دفع أونلاين — بتدفع كاش لما يوصلك.</p>`;

  $$('#page-checkout [data-cq]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.cid;
    const d = Number(b.dataset.cq);
    const next = (cart[id] || 0) + d;
    if (next <= 0) delete cart[id]; else cart[id] = next;
    write(K.cart, cart);
    renderCartBar();
    renderCheckout();
    toast(next <= 0 ? 'اتشال من السلة' : 'اتحدّثت الكمية');
  }));
  $$('#page-checkout [data-cdel]').forEach((b) => b.addEventListener('click', () => {
    delete cart[b.dataset.cdel];
    write(K.cart, cart);
    renderCartBar();
    renderCheckout();
    toast('الصنف اتشال من السلة');
  }));
  $('#confirmOrder').addEventListener('click', () => {
    const name = $('#fName').value.trim();
    const phone = $('#fPhone').value.trim();
    const addr = $('#fAddr').value.trim();
    if (name.length < 3) { toast('اكتب اسمك'); $('#fName').focus(); return; }
    if (!/^0?1\d{9}$/.test(phone.replace(/[\s-]/g, ''))) { toast('رقم التليفون مش مظبوط'); $('#fPhone').focus(); return; }
    if (addr.length < 10) { toast('اكتب العنوان بالتفصيل'); $('#fAddr').focus(); return; }
    placeOrder({ name, phone, addr });
  });
}

async function placeOrder({ name, phone, addr }) {
  if (!cartLines().length) { toast('السلة فاضية — ضيف صنف الأول'); go('home'); return; }
  const num = 1000 + orders.length + 1;
  const order = {
    id: 'o' + Date.now(),
    code: 'KH-' + num,
    items: cartLines().map((l) => ({ id: l.p.id, name: l.p.name, price: l.p.price, qty: l.qty })),
    total: cartTotal(),
    name, phone, address: addr,
    pay: 'cod',
    status: 'new',
    createdAt: Date.now()
  };
  /* لو Supabase شغال: الكود بييجي من الداتابيز (مش من الجهاز) */
  if (typeof supaPlaceOrder === 'function' && typeof supaReady === 'function' && supaReady()) {
    try {
      const remote = await supaPlaceOrder(order);
      if (remote && remote.code) { order.code = remote.code; order.remote = true; }
    } catch (e) {}
  }
  orders.unshift(order);
  write(K.orders, orders);
  profile = { ...profile, name, phone };
  write(K.profile, profile);
  cart = {};
  write(K.cart, cart);
  renderCartBar();
  go('orders');
  $('#page-orders').insertAdjacentHTML('afterbegin', `
    <div class="done">
      <div class="done-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 12.5 5 5L20 6.5"/></svg></div>
      <div style="font-weight:800;font-size:16px;margin-bottom:6px">وصلنا أوردرك</div>
      <div class="done-code">${esc(order.code)}</div>
      <p class="hint" style="margin-top:8px">هنتصل بيك على ${esc(order.phone)} نتأكد العنوان، والدفع كاش عند الاستلام.</p>
      <p class="hint" style="margin-top:4px">حساب الأوردر: ${money(order.total)} غير شامل حساب التوصيل.</p>
    </div>`);
}

/* ===== طلباتي ===== */
/* مزامنة حالة الأوردرات من السيرفر (عشان «تم التوصيل» تبان عند العميل) */
async function syncOrderStatuses() {
  if (typeof supaTrackOrder !== 'function' || !orders.length) return false;
  let changed = false;
  for (const o of orders) {
    if (!o.code || !o.phone) continue;
    let r = null;
    try { r = await supaTrackOrder(o.code, o.phone); } catch (e) { r = null; }
    if (!r) continue;
    if (r.status && o.status !== r.status) { o.status = r.status; changed = true; }
    if (r.status === 'delivered' && typeof supaCall === 'function') {
      try {
        const rv = await supaCall('/rest/v1/rpc/driver_rating_for', { method: 'POST', body: { p_code: o.code, p_phone: String(o.phone).replace(/[^0-9]/g, '') } });
        if (rv && rv.has_driver) {
          if (o.driverId !== 'srv') { o.driverId = 'srv'; changed = true; }
          if (rv.driver_name && o.driverName !== rv.driver_name) { o.driverName = rv.driver_name; changed = true; }
          if (rv.stars && (!o.driverRating || o.driverRating.stars !== rv.stars)) {
            o.driverRating = { stars: rv.stars, comment: rv.comment || '', ts: (o.driverRating && o.driverRating.ts) || Date.now() };
            changed = true;
          }
        }
      } catch (e) {}
    }
  }
  if (changed) { write(K.orders, orders); }
  return changed;
}

function renderNotifs() {
  const page = $('#page-notifs');
  const list = custNotifs || [];
  page.innerHTML = `
    ${backBtn()}
    <h1>الإشعارات</h1>
    <p class="hint" style="margin-bottom:14px">كل اللي المحل بعته لك، الأحدث الأول.</p>
    ${list.length ? list.map((x) => {
      const ts = Date.parse(x.created_at) || 0;
      const d = new Date(ts);
      const when = isNaN(d) ? '' : d.toLocaleString('ar-EG', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
      return `<div class="ocard" style="padding:13px">
        <div style="font-size:11.5px;color:#8a7d70">${esc(when)}</div>
        <div style="font-size:14px;margin-top:6px;line-height:1.85">${esc(x.body)}</div>
      </div>`;
    }).join('') : `<div class="empty"><div>مفيش إشعارات لسه</div><p class="hint">أول ما المحل يبعت حاجة هتلاقيها هنا.</p></div>`}`;
  notifSeen = Date.now();
  write('kh_notif_seen', notifSeen);
  renderNotifDot();
}

function renderOrders() {
  const page = $('#page-orders');
  if (!orders.length) {
    page.innerHTML = `${backBtn()}<h1>طلباتي</h1><p class="hint" style="margin-bottom:16px">كل أوردراتك وحالتها هنا.</p>
      <div class="empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 2h12l1.5 4H4.5z"/><path d="M5 6v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6"/></svg>
      <div>لسه مفيش أوردرات</div>
      <button class="btn ghost" style="margin-top:14px" data-go="home">اطلب أول أوردر</button></div>`;
    return;
  }
  const delivered = orders.filter((o) => o.status === 'delivered').length;
  page.innerHTML = `
    ${backBtn()}
    <h1>طلباتي</h1>
    <p class="hint" style="margin-bottom:16px">إجمالي ${ar(orders.length)} أوردر · ${ar(delivered)} اتسلّم</p>
    ${orders.map((o) => {
      const st = STATUS[o.status] || STATUS.new;
      const canRate = o.status === 'delivered' && o.items.some((it) => !reviews.some((r) => r.orderId === o.id && r.productId === it.id));
      return `<div class="ocard">
        <div class="ocard-top">
          <span class="ocode">${esc(o.code)}</span>
          <span class="chip ${st.cls}">${st.label}</span>
        </div>
        <div class="oitems">
          ${o.items.map((it) => `<div class="oline"><span>${esc(it.name)} × ${ar(it.qty)}</span><span>${money(it.price * it.qty)}</span></div>`).join('')}
        </div>
        <div class="ototal"><span>حساب الأوردر · كاش عند الاستلام</span><span>${money(o.total)}</span></div>
        <div class="ofine">غير شامل حساب التوصيل</div>
        ${o.status === 'delivered' ? `
        <button class="orate-toggle" data-rtoggle="${esc(o.id)}">التقييمات <span class="rt-arrow">▾</span></button>
        <div class="orate-body" id="orate-${esc(o.id)}" hidden>
          <button class="orate-row" data-drvrate="${esc(o.id)}">
            <span>تقييم المندوب${o.driverName && o.driverName !== 'srv' ? ' · ' + esc(o.driverName) : ''}</span>
            <span class="rt-val">${o.driverRating ? '★'.repeat(o.driverRating.stars) : (o.driverId ? 'لسه مقيّمتوش' : 'مفيش مندوب على الأوردر')}</span>
          </button>
          <button class="orate-row" data-rate="${esc(o.id)}">
            <span>تقييم المنتج</span>
            <span class="rt-val">${canRate ? 'لسه فيه منتجات' : 'اتقيّم'}</span>
          </button>
        </div>` : ''}
      </div>`;
    }).join('')}`;
}

/* ===== تقييم ===== */
function openRating(orderId) {
  const o = orders.find((x) => x.id === orderId);
  if (!o) return;
  const pending = o.items.filter((it) => !reviews.some((r) => r.orderId === o.id && r.productId === it.id));
  let idx = 0;
  let picked = 0;
  const draw = () => {
    const it = pending[idx];
    if (!it) { closeSheet(); toast('شكرًا على التقييم'); renderOrders(); return; }
    $('#sheetBody').innerHTML = `
      <h1 style="font-size:17px;text-align:center">قيّم ${esc(it.name)}</h1>
      <p class="hint" style="text-align:center;margin-bottom:6px">التقييم ده بيظهر على المنتج في المنيو</p>
      <div class="rate-stars">${[1, 2, 3, 4, 5].map((n) => `<button data-s="${n}">★</button>`).join('')}</div>
      <textarea class="input" id="rateText" placeholder="تعليق (اختياري) — إيه اللي عجبك أو مش عاجبك؟"></textarea>
      <button class="btn" id="rateSend" style="margin-top:12px" disabled>ابعت التقييم</button>
      <p class="hint" style="text-align:center;margin-top:10px">${ar(idx + 1)} من ${ar(pending.length)}</p>`;
    $$('#sheetBody [data-s]').forEach((b) => b.addEventListener('click', () => {
      picked = Number(b.dataset.s);
      $$('#sheetBody [data-s]').forEach((x) => x.classList.toggle('on', Number(x.dataset.s) <= picked));
      $('#rateSend').disabled = false;
    }));
    $('#rateSend').addEventListener('click', () => {
      if (!picked) return;
      reviews.unshift({
        id: 'r' + Date.now() + idx,
        productId: it.id,
        orderId: o.id,
        stars: picked,
        text: $('#rateText').value.trim(),
        author: o.name,
        createdAt: Date.now()
      });
      write(K.reviews, reviews);
      picked = 0; idx++; draw();
    });
  };
  openSheet(); draw();
}


/* ===== تقييم المندوب (بعد التسليم، مرة واحدة) ===== */
let drvStars = 0;
function openDriverRating(orderId) {
  const o = orders.find((x) => x.id === orderId);
  if (!o || o.status !== 'delivered' || !o.driverId) return;
  drvStars = (o.driverRating && o.driverRating.stars) || 0;
  const body = $('#sheetBody');
  body.innerHTML = `
    <div style="font-weight:800;font-size:15px;margin-bottom:4px">قيّم المندوب</div>
    <p class="hint" style="margin-bottom:12px">أوردر ${esc(o.code)} — التقييم ده للمندوب لوحده، مش للمطعم.</p>
    <div id="drvStars" style="display:flex;gap:6px;justify-content:center;margin-bottom:12px">
      ${[1,2,3,4,5].map((n) => `<button data-dstar="${n}" style="font-size:30px;line-height:1;color:${n <= drvStars ? '#D9A13B' : '#E4D9C6'}">★</button>`).join('')}
    </div>
    <textarea id="drvComment" class="input" rows="3" placeholder="تعليق (اختياري)" style="width:100%;resize:vertical">${esc((o.driverRating && o.driverRating.comment) || '')}</textarea>
    <button class="btn" id="drvSaveRating" style="width:100%;margin-top:12px">حفظ التقييم</button>`;
  openSheet();
  $$('#drvStars [data-dstar]').forEach((b) => b.addEventListener('click', () => {
    drvStars = Number(b.dataset.dstar);
    $$('#drvStars [data-dstar]').forEach((x) => { x.style.color = Number(x.dataset.dstar) <= drvStars ? '#D9A13B' : '#E4D9C6'; });
  }));
  $('#drvSaveRating').addEventListener('click', async () => {
    if (!drvStars) { toast('اختار النجوم الأول'); return; }
    const comment = ($('#drvComment').value || '').trim();
    o.driverRating = { stars: drvStars, comment: comment, ts: Date.now() };
    write(K.orders, orders);
    closeSheet();
    renderOrders();
    if (typeof supaCall === 'function' && o.code && o.phone) {
      const r = await supaCall('/rest/v1/rpc/rate_driver', {
        method: 'POST',
        body: { p_code: o.code, p_phone: String(o.phone).replace(/[^0-9]/g, ''), p_stars: drvStars, p_comment: comment }
      });
      toast(r && r.ok ? 'شكرًا — تقييمك للمندوب اتسجل' : 'التقييم اتحفظ على الجهاز، والسيرفر مش راضي يستقبله دلوقتي');
      return;
    }
    toast('شكرًا — تقييمك للمندوب اتسجل');
  });
}

/* ===== حسابي ===== */
let editingProfile = false;

function profileCardHtml() {
  const letter = (profile.name || '؟').trim().charAt(0);
  return `
    ${backBtn()}
    <h1 style="margin-bottom:14px">حسابي</h1>
    <div class="acc-card">
      <button class="avatar-btn" id="editAvatar" aria-label="تعديل">
        ${profile.photo ? `<img src="${profile.photo}" alt="" />` : `<span>${esc(letter)}</span>`}
      </button>
      <div class="acc-name">${esc(profile.name)}</div>
      <div class="acc-phone" dir="ltr">${esc(profile.phone)}</div>
      <button class="editlink" id="editProfile">تعديل البيانات</button>
    </div>
    <div class="acc-stats">
      <div class="stat"><b>${orders.length}</b><span>أوردر</span></div>
      <div class="stat"><b>${orders.filter((o) => o.status === 'delivered').length}</b><span>اتسلّم</span></div>
      <div class="stat"><b>${reviews.filter((r) => r.author === profile.name).length}</b><span>تقييم</span></div>
    </div>
    <p class="hint" style="text-align:center;margin-top:14px">دوس على صورتك أو «تعديل البيانات» لو عايز تغيّر حاجة.</p>`;
}

function profileFormHtml() {
  return `
    ${backBtn()}
    <h1 style="margin-bottom:10px">${profile.name ? 'تعديل بياناتي' : 'حسابي'}</h1>
    <p class="hint" style="margin-bottom:10px">بياناتك بتتحفظ على جهازك وتفضل موجودة.</p>
    <div class="avatar-wrap">
      ${profile.photo
        ? `<img class="avatar" id="avatarImg" src="${profile.photo}" alt="" />`
        : `<div class="avatar" id="avatarImg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="8" r="3.6"/><path d="M4.8 20a7.2 7.2 0 0 1 14.4 0"/></svg></div>`}
      <label class="avatar-edit" for="photoInput">${profile.photo ? 'غيّر الصورة' : 'حط صورتك'}</label>
      <input type="file" id="photoInput" accept="image/*" style="display:none" />
    </div>
    <div class="field">
      <label class="label" for="accName">الاسم</label>
      <input class="input" id="accName" value="${esc(profile.name)}" placeholder="اسمك" />
    </div>
    <div class="field">
      <label class="label" for="accPhone">رقم التليفون</label>
      <input class="input" id="accPhone" value="${esc(profile.phone)}" placeholder="01xxxxxxxxx" inputmode="tel" dir="ltr" style="text-align:right" />
    </div>
    <button class="btn" id="saveProfile">حفظ البيانات</button>
    ${profile.name ? '<button class="cancel" id="cancelEdit">إلغاء</button>' : ''}`;
}

let custNotifs = [];
let notifSeen = read('kh_notif_seen', 0);

async function loadCustNotifs() {
  if (typeof supaCall !== 'function') return [];
  const phone = (profile && profile.phone) ? String(profile.phone).replace(/[^0-9]/g, '') : '';
  try {
    const rows = await supaCall('/rest/v1/rpc/customer_notifs', { method: 'POST', body: { p_phone: phone } });
    custNotifs = Array.isArray(rows) ? rows : [];
  } catch (e) { custNotifs = []; }
  renderNotifDot();
  if (route === 'account') renderAccount();
  if (route === 'notifs') renderNotifs();
  return custNotifs;
}

function custNotifUnread() {
  return (custNotifs || []).filter((n) => (Date.parse(n.created_at) || 0) > Number(notifSeen || 0)).length;
}

function renderNotifDot() {
  const dot = document.getElementById('notifDot');
  const btn = document.querySelector('.navbtn[data-go="notifs"]');
  const n = custNotifUnread();
  if (btn) btn.classList.toggle('has-new', n > 0);
  if (!dot) return;
  if (!n) { dot.hidden = true; dot.textContent = ''; return; }
  dot.hidden = false;
  dot.textContent = n > 9 ? '٩+' : String(n).toLocaleString('ar-EG');
}

function notifCardHtml() {
  const list = custNotifs || [];
  const n = custNotifUnread();
  return `
  <div class="card" style="margin-bottom:12px">
    <div style="display:flex;align-items:center;gap:8px">
      <b style="font-size:15px">الإشعارات</b>
      ${n ? `<span style="background:#b3261e;color:#fff;border-radius:99px;font-size:11px;padding:1px 8px">${String(n).toLocaleString('ar-EG')} جديد</span>` : ''}
    </div>
    ${list.length ? list.map((x) => {
      const ts = Date.parse(x.created_at) || 0;
      const fresh = ts > Number(notifSeen || 0);
      const d = new Date(ts);
      const when = isNaN(d) ? '' : d.toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      return `<div style="border-top:1px dashed #e9ddc9;margin-top:9px;padding-top:9px">
        <div style="font-size:11.5px;color:#8a7d70">${esc(when)}${fresh ? ' · جديد' : ''}</div>
        <div style="font-size:13.5px;margin-top:3px;line-height:1.7">${esc(x.body)}</div>
      </div>`;
    }).join('') : `<div class="muted" style="font-size:13px;margin-top:8px">مفيش إشعارات لسه.</div>`}
  </div>`;
}

function renderAccount() {
  const page = $('#page-account');
  const saved = !!(profile.name && profile.name.trim());
  if (saved && !editingProfile) {
    page.innerHTML = profileCardHtml();
    $('#editAvatar').addEventListener('click', () => { editingProfile = true; renderAccount(); });
    $('#editProfile').addEventListener('click', () => { editingProfile = true; renderAccount(); });
    return;
  }
  page.innerHTML = profileFormHtml();

  $('#photoInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 220;
        const cv = document.createElement('canvas');
        cv.width = size; cv.height = size;
        const ctx = cv.getContext('2d');
        const s = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
        profile.photo = cv.toDataURL('image/jpeg', 0.8);
        write(K.profile, profile);
        renderAccount();
        toast('الصورة اتحفظت');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(f);
  });

  $('#saveProfile').addEventListener('click', () => {
    const name = $('#accName').value.trim();
    const phone = $('#accPhone').value.trim();
    if (!name) { toast('اكتب اسمك'); $('#accName').focus(); return; }
    profile.name = name;
    profile.phone = phone;
    write(K.profile, profile);
    editingProfile = false;
    renderAccount();
    toast('اتحفظ — بياناتك جاهزة');
  });
  const cancel = $('#cancelEdit');
  if (cancel) cancel.addEventListener('click', () => { editingProfile = false; renderAccount(); });
}

/* ===== الدعم ===== */
function renderSupport() {
  const page = $('#page-support');
  page.innerHTML = `
    ${backBtn()}
    <h1>الدعم</h1>
    <p class="hint" style="margin-bottom:16px">أي حاجة عن أوردرك، اسأل مساعد المحل تحت على طول.</p>
    <a class="supcard" href="tel:${esc(BRAND.phone)}">
      <span class="supicon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 3h3l2 5-2.5 1.5a12 12 0 0 0 5 5L14 12l5 2v3a2 2 0 0 1-2.2 2A16 16 0 0 1 3 5.2 2 2 0 0 1 5 3z"/></svg></span>
      <div style="flex:1">
        <div class="sup-t">اتصال</div>
        <div class="sup-s" dir="ltr" style="text-align:right">${esc(BRAND.phone)}</div>
      </div>
    </a>
    <a class="supcard" href="mailto:${esc(BRAND.email)}">
      <span class="supicon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg></span>
      <div style="flex:1">
        <div class="sup-t">إيميل</div>
        <div class="sup-s" dir="ltr" style="text-align:right">${esc(BRAND.email)}</div>
      </div>
    </a>
    <div class="supcard">
      <span class="supicon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg></span>
      <div style="flex:1">
        <div class="sup-t">المحل</div>
        <div class="sup-s">${esc(BRAND.address)}</div>
      </div>
    </div>
    <div class="supcard">
      <span class="supicon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
      <div style="flex:1">
        <div class="sup-t">مواعيد الشغل</div>
        <div class="sup-s">${esc(BRAND.hours)}</div>
      </div>
    </div>
    <div class="section-title">كلّمنا</div>
    <div class="chat">
      <div class="chat-head">
        <span class="chat-dot"></span>
        <div>
          <div class="chat-t">مساعد ${esc(BRAND.name)}</div>
          <div class="chat-s">رد فوري · من غير انتظار</div>
        </div>
      </div>
      <div class="chat-log" id="chatLog"></div>
      <div class="chat-quick" id="chatQuick">
        <button data-q="المنيو والأسعار">المنيو والأسعار</button>
        <button data-q="التوصيل بكام؟">التوصيل بكام؟</button>
        <button data-q="فين طلبي؟">فين طلبي؟</button>
      </div>
      <form class="chat-input" id="chatForm" onsubmit="return false">
        <input id="chatInput" placeholder="اكتب سؤالك…" autocomplete="off" />
        <button type="submit" aria-label="ابعت">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 3 10.5l7 3 3 7z"/><path d="m10 13.5 4-4"/></svg>
        </button>
      </form>
    </div>

    <div class="section-title">أسئلة متكررة</div>
    <div style="background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:14px">
      <div style="font-size:13px;font-weight:700;margin-bottom:6px">بتوصلوا في قد إيه؟</div>
      <div style="font-size:12.5px;color:var(--ink-70);margin-bottom:14px">من ٤٥ لـ ٦٠ دقيقة في الأوقات العادية.</div>
      <div style="font-size:13px;font-weight:700;margin-bottom:6px">أقدر أدفع أونلاين؟</div>
      <div style="font-size:12.5px;color:var(--ink-70);margin-bottom:14px">لأ. الدفع كاش عند الاستلام بس.</div>
      <div style="font-size:13px;font-weight:700;margin-bottom:6px">أعدّل أوردر بعد ما بعته؟</div>
      <div style="font-size:12.5px;color:var(--ink-70)">كلّمنا على 01005703783 برقم الأوردر وهنظبطه لو لسه متحضّرش.</div>
    </div>`;
  if (typeof initChat === 'function') initChat();
}

/* ===== الأدمن ===== */
/* اللوحة نفسها في admin.js (شكل ولوحة تحكم خاصة) — هنا بس التمرير */
function renderAdmin() {
  if (typeof renderAdminApp === 'function') return renderAdminApp();
  /* admin.js ممكن يكون لسه بيحمّل (نت بطيء / كاش فاضي) — نستنى لحد ما يبقى جاهز بدل ما نطلع رسالة خطأ */
  const page = $('#page-admin');
  if (page) page.innerHTML = '<h1>لوحة الإدارة</h1><p class="hint">بنجهّز اللوحة…</p>';
  if (window.__admWait) return;
  window.__admWait = true;
  let tries = 0;
  const tick = setInterval(() => {
    tries++;
    if (typeof renderAdminApp === 'function') {
      clearInterval(tick);
      window.__admWait = false;
      if (location.hash.indexOf('/admin') === 0) { try { renderAdminApp(); } catch (e) {} }
      return;
    }
    if (tries > 100) {
      clearInterval(tick);
      window.__admWait = false;
      const el = $('#page-admin');
      if (el && typeof renderAdminApp !== 'function') el.innerHTML = '<h1>لوحة الإدارة</h1><p class="hint">تعذّر تحميل اللوحة. اقفل التطبيق وافتحه تاني.</p>';
    }
  }, 120);
}


function go(name) {
  route = name;
  document.body.classList.toggle('ad-mode', name === 'admin');
  $$('.page').forEach((p) => p.classList.toggle('on', p.id === 'page-' + name));
  $$('.navbtn').forEach((b) => b.classList.toggle('on', b.dataset.go === name));
  if (name === 'home') renderHome();
  if (name === 'category') renderCategory();
  if (name === 'checkout') renderCheckout();
  if (name === 'orders') {
    renderOrders();
    syncOrderStatuses().then((ch) => { if (ch) renderOrders(); }).catch(() => {});
  }
  if (name === 'account') {
    renderAccount();
    notifSeen = Date.now();
    write('kh_notif_seen', notifSeen);
    setTimeout(renderNotifDot, 50);
    loadCustNotifs();
  }
  if (name === 'support') renderSupport();
  if (name === 'notifs') { renderNotifs(); loadCustNotifs(); }
  if (name === 'admin') renderAdmin();
  renderCartBar();
  window.scrollTo(0, 0);
  if (location.hash !== '#/' + name) history.replaceState(null, '', '#/' + name);
}

function openSheet() { $('#scrim').classList.add('on'); $('#sheet').classList.add('on'); }
function closeSheet() { $('#scrim').classList.remove('on'); $('#sheet').classList.remove('on'); }

/* ===== ربط ===== */
document.addEventListener('click', (e) => {
  const cat = e.target.closest('[data-cat]');
  if (cat) { state.cat = cat.dataset.cat; go('category'); return; }
  const nav = e.target.closest('[data-go]');
  if (nav) { go(nav.dataset.go); return; }
  const add = e.target.closest('[data-add]');
  if (add) { addToCart(add.dataset.add, 1); return; }
  const open = e.target.closest('[data-open]');
  if (open) { openProduct(open.dataset.open); return; }
  const rtg = e.target.closest('[data-rtoggle]');
  if (rtg) {
    const box = document.getElementById('orate-' + rtg.dataset.rtoggle);
    if (box) {
      const open = !box.hasAttribute('hidden');
      if (open) box.setAttribute('hidden', ''); else box.removeAttribute('hidden');
      const ar2 = rtg.querySelector('.rt-arrow');
      if (ar2) ar2.textContent = open ? '▾' : '▴';
    }
    return;
  }
  const rate = e.target.closest('[data-rate]');
  if (rate) { openRating(rate.dataset.rate); return; }
  const drate = e.target.closest('[data-drvrate]');
  if (drate) { openDriverRating(drate.dataset.drvrate); return; }
});
$('#scrim').addEventListener('click', closeSheet);

/* ===== إقلاع ===== */
function boot() {
  $('#brandLogo').src = IMG.logo;
  $('#brandName').textContent = BRAND.name;
  $('#brandSub').textContent = BRAND.tagline;
  document.title = BRAND.name;
  renderCartBar();
  const h = (location.hash || '#/home').replace('#/', '');
  go(['home', 'category', 'checkout', 'orders', 'account', 'support', 'notifs', 'admin'].includes(h) ? h : 'home');
}
window.addEventListener('hashchange', () => {
  const h = (location.hash || '#/home').replace('#/', '');
  go(['home','category','checkout','orders','account','support','notifs','admin'].includes(h) ? h : 'home');
});

/* boot() بتتنادى في آخر الحزمة (src/boot.js) بعد ما كل الملفات تتحمّل */

if ('serviceWorker' in navigator) {
  const RELOAD_KEY = 'kh_sw_reloaded';
  const activateNow = (reg) => {
    try {
      if (reg.waiting) { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); }
    } catch (e) {}
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    /* نسخة جديدة أخدت السيطرة — نعمل ريفريش مرة واحدة بس عشان التطبيق مايفضلش على بيلد قديم */
    try {
      if (sessionStorage.getItem(RELOAD_KEY)) return;
      sessionStorage.setItem(RELOAD_KEY, '1');
    } catch (e) {}
    location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' })
      .then((reg) => {
        try { reg.update(); } catch (e) {}
        activateNow(reg);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) activateNow(reg);
          });
        });
        setInterval(() => { try { reg.update(); } catch (e) {} }, 60000);
      })
      .catch(() => {});
  });
}

/* آخر حاجة في app.js: الإقلاع يستنى DOMContentLoaded
   عشان الملفات الاختيارية (chatbot.js / admin.js / supa.js) تكون اتحمّلت قبل أي render */
function bootAll() {
  boot();
  /* صور المنتجات من IndexedDB — بنرسم تاني بعد ما تجهز */
  if (typeof idbLoadImages === 'function') {
    idbLoadImages().then((n) => {
      if (!n) return;
      if (typeof route !== 'undefined') {
        if (route === 'home') renderHome();
        if (route === 'category') renderCategory();
        if (route === 'admin' && typeof renderAdmin === 'function') renderAdmin();
      }
    }).catch(() => {});
  }
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootAll);
} else {
  bootAll();
}

/* الإشعارات: بنجيبها أول ما التطبيق يفتح عشان العدّاد يبان */
function bootNotifs() {
  if (typeof loadCustNotifs === 'function') setTimeout(() => { loadCustNotifs().catch(() => {}); }, 700);
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootNotifs);
} else {
  bootNotifs();
}
