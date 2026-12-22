/* ============================================================
   supa.js — طبقة الاتصال بـSupabase
   شغّالة على مفتاح واحد: SUPA.on
   لو on=false (أو الشبكة وقعت) التطبيق بيرجع للتخزين المحلي بالحرف.
   كل الدوال بترجّع null لو حصلت مشكلة، واللي بينادي بيتصرف.
   ============================================================ */

const SUPA = {
  url: 'https://kteetupidxozbazmqege.supabase.co',
  key: 'sb_publishable_TU31Sn929dZGE9YfhmnURQ_TOo_C8jK',
  on: true
};

function supaReady() { return !!(SUPA.on && SUPA.url && SUPA.key); }

async function supaCall(path, opts) {
  if (!supaReady()) return null;
  const o = Object.assign({}, opts || {});
  o.headers = Object.assign({
    apikey: SUPA.key,
    Authorization: 'Bearer ' + SUPA.key,
    'Content-Type': 'application/json'
  }, o.headers || {});
  if (o.body && typeof o.body !== 'string') o.body = JSON.stringify(o.body);
  try {
    const res = await fetch(SUPA.url + path, o);
    const txt = await res.text();
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
    if (!res.ok) { console.warn('[supa]', path, res.status, data); return null; }
    return data;
  } catch (e) { console.warn('[supa] network', e); return null; }
}

/* ---------- المنتجات ---------- */
async function supaFetchProducts() {
  const rows = await supaCall('/rest/v1/products?select=id,name,category,detail,price,available,popular,sort_order,image_url&order=sort_order');
  if (!Array.isArray(rows) || !rows.length) return null;
  return rows;
}

/* بنطابق منتجات الداتابيز بالمنيو المحلي بالاسم، ونحدّث السعر والإتاحة بس
   (عشان الصور والأقسام تفضل زي ما هي) */
function supaMergeProducts(rows) {
  if (typeof products === 'undefined' || !Array.isArray(products)) return false;
  let changed = 0;
  rows.forEach((r) => {
    const local = products.find((p) => String(p.name).trim() === String(r.name).trim());
    if (!local) {
      /* صنف جديد اتضاف من اللوحة → يتضاف في تطبيق العميل */
      const cat = r.category || 'koshary';
      const catObj = (typeof CATEGORIES !== 'undefined') ? CATEGORIES.find((c) => c.id === cat) : null;
      products.push({
        id: 'r' + (r.id || Math.random().toString(36).slice(2)),
        remoteId: r.id || null,
        cat: cat,
        name: r.name,
        desc: r.detail || '',
        price: Number(r.price) || 0,
        img: r.image_url || (catObj ? catObj.img : ''),
        popular: !!r.popular,
        available: r.available !== false
      });
      changed++;
      return;
    }
    const price = Number(r.price);
    if (!Number.isNaN(price) && local.price !== price) { local.price = price; changed++; }
    if (local.available === false && r.available === true) { local.available = true; changed++; }
    if (local.available !== false && r.available === false) { local.available = false; changed++; }
    if (r.id && local.remoteId !== r.id) { local.remoteId = r.id; changed++; }
    if (r.image_url && local.img !== r.image_url) { local.img = r.image_url; changed++; }
    else if (!r.image_url) {
      /* مفيش صورة مخصصة على السيرفر → نرجع لصورة القسم الافتراضية */
      const catObj = (typeof CATEGORIES !== 'undefined') ? CATEGORIES.find((c) => c.id === (r.category || local.cat)) : null;
      if (catObj && catObj.img && local.img !== catObj.img) { local.img = catObj.img; changed++; }
    }
    if (r.detail !== undefined && String(local.desc || '') !== String(r.detail || '')) { local.desc = r.detail || ''; changed++; }
    if (r.category && local.cat !== r.category) { local.cat = r.category; changed++; }
  });
  /* السيرفر هو الأصل في المنيو: أي صنف مش موجود في الداتابيز بيتشال من العميل.
     - صنف معاه remoteId ومش موجود في السيرفر → اتحذف من اللوحة (أو اتغيّر اسمه)
     - صنف من غير remoteId واسمه مش في السيرفر → صنف من المنيو القديم المدفون في
       app.js واتحذف من اللوحة؛ ده كان بيفضل ظاهر للأبد لأن مفيش remoteId يشاور عليه
     - وفي الآخر بنشيل التكرار: صنف اتغيّر اسمه على السيرفر بيوصل نسختين بنفس
       الـremoteId، فبنخلّي نسخة السيرفر الجديدة بس */
  if (rows.length) {
    const ids = {};
    const names = {};
    rows.forEach((r) => {
      if (r.id) ids[String(r.id)] = 1;
      if (r.name) names[String(r.name).trim()] = 1;
    });
    const before = products.length;
    for (let i = products.length - 1; i >= 0; i--) {
      const p = products[i];
      if (!p) { products.splice(i, 1); changed++; continue; }
      const rid = p.remoteId ? String(p.remoteId) : '';
      const known = rid ? !!ids[rid] : !!names[String(p.name).trim()];
      if (!known) { products.splice(i, 1); changed++; }
    }
    const seen = {};
    for (let i = products.length - 1; i >= 0; i--) {
      const p = products[i];
      const rid = (p && p.remoteId) ? String(p.remoteId) : '';
      if (!rid) continue;
      if (seen[rid]) { products.splice(i, 1); changed++; } else { seen[rid] = 1; }
    }
    if (products.length !== before) changed++;
  }
  if (changed) {
    try { write(K.products, products); } catch (e) {}
  }
  return changed > 0;
}

async function supaSyncProducts() {
  const rows = await supaFetchProducts();
  if (!rows) return false;
  const changed = supaMergeProducts(rows);
  if (changed && typeof route !== 'undefined') {
    if (route === 'home') renderHome();
    if (route === 'category') renderCategory();
    if (route === 'admin') renderAdmin();
    renderCartBar();
  }
  return changed;
}

/* ---------- العملاء المسجلين ----------
   العميل بيسجل اسمه وتليفونه في «حسابي» → بينزل صف في جدول customers،
   ولو الجدول لسه مش موجود على السيرفر الدالة بترجع null والتطبيق بيكمّل عادي. */
async function supaSaveCustomer(p) {
  if (!p) return null;
  const phone = String(p.phone || '').replace(/[^0-9]/g, '');
  if (phone.length < 8) return null;
  const body = { p_phone: phone, p_name: String(p.name || '').trim() };
  try {
    const res = await fetch(SUPA.url + '/rest/v1/rpc/register_customer', {
      method: 'POST',
      headers: { apikey: SUPA.key, Authorization: 'Bearer ' + SUPA.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const txt = (await res.text()).trim().replace(/^"|"$/g, '');
    if (!res.ok) return null;
    if (txt === 'blocked') return { blocked: true };
    if (txt === 'noname') return { noname: true };
    return { ok: true };
  } catch (e) { return null; }
}

/* ---------- الأوردرات ---------- */
async function supaPlaceOrder(order) {
  if (!supaReady()) return null;
  try {
    const res = await fetch(SUPA.url + '/rest/v1/rpc/place_order', {
      method: 'POST',
      headers: { apikey: SUPA.key, Authorization: 'Bearer ' + SUPA.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_name: order.name,
        p_phone: order.phone,
        p_address: order.address,
        p_items: order.items.map((i) => ({ name: i.name, price: i.price, qty: i.qty })),
        p_total: order.total
      })
    });
    const txt = await res.text();
    if (!res.ok) {
      if (/account_deleted/.test(txt)) return { blocked: true };
      return null;
    }
    let rows = null;
    try { rows = txt ? JSON.parse(txt) : null; } catch (e) { rows = null; }
    if (!Array.isArray(rows) || !rows.length || !rows[0].code) return null;
    return { code: rows[0].code, status: rows[0].status, createdAt: Date.parse(rows[0].created_at) || Date.now() };
  } catch (e) { return null; }
}

async function supaTrackOrder(code, phone) {
  /* بنجرّب الدالة الكاملة الأول (بترجّع رقم المندوب كمان)، ولو مش موجودة على السيرفر
     بنرجع للدالة القديمة — عشان التطبيق يفضل شغال في كل الحالات */
  let rows = await supaCall('/rest/v1/rpc/track_order_full', {
    method: 'POST',
    body: { p_code: code, p_phone: phone }
  });
  let full = true;
  if (rows === null) {
    full = false;
    rows = await supaCall('/rest/v1/rpc/track_order', {
      method: 'POST',
      body: { p_code: code, p_phone: phone }
    });
  }
  if (!Array.isArray(rows) || !rows.length) return null;
  const r = rows[0];
  return {
    code: r.code, status: r.status, total: Number(r.total), items: r.items,
    driverId: r.driver_id || null,
    driverName: r.driver_name || null,
    driverPhone: (full && r.driver_phone) ? String(r.driver_phone) : null,
    createdAt: Date.parse(r.created_at) || Date.now()
  };
}

/* ---------- شات الطلب (زبون ↔ مندوب) ---------- */
async function supaOrderMsgSend(code, phone, body) {
  return supaCall('/rest/v1/rpc/order_msg_send', {
    method: 'POST',
    body: { p_code: code, p_phone: phone, p_body: body }
  });
}
async function supaOrderMsgList(code, phone) {
  const rows = await supaCall('/rest/v1/rpc/order_msg_list', {
    method: 'POST',
    body: { p_code: code, p_phone: phone }
  });
  return Array.isArray(rows) ? rows : [];
}

/* أول ما الصفحة تحمّل: نحدّث الأسعار والإتاحة من الداتابيز (لو الشبكة رجّعت)
   الشكل بيظهر فورًا من آخر نسخة محفوظة على الجهاز، والسيرفر بيصحّحها في الخلفية
   من غير أي سبينر. وبنعيد المزامنة كل ١٠ ثواني وهي مفتوحة، وفورًا لما يرجع للتطبيق. */
if (typeof window !== 'undefined' && supaReady()) {
  supaSyncProducts();
  setInterval(function () {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') supaSyncProducts();
  }, 10000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') supaSyncProducts();
  });
  window.addEventListener('focus', function () { supaSyncProducts(); });
}

/* ---------- الإعدادات (جدول settings) ---------- */
async function supaSettings() {
  const rows = await supaCall('/rest/v1/settings?select=key,value');
  const map = {};
  (Array.isArray(rows) ? rows : []).forEach((r) => { if (r && r.key) map[r.key] = r.value; });
  return map;
}

/* الكتابة بتحتاج توكن الأدمن — بنستخدمه من السيشن المحفوظة */
async function supaSettingsWrite(key, value) {
  const sess = (typeof supaSession === 'function') ? supaSession() : null;
  if (!sess || !sess.access_token) return null;
  return supaCall('/rest/v1/settings?on_conflict=key', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + sess.access_token,
      Prefer: 'resolution=merge-duplicates,return=representation'
    },
    body: [{ key: key, value: value, updated_at: new Date().toISOString() }]
  });
}

/* ---------- أكواد الخصم ---------- */
async function supaCoupons() {
  const rows = await supaCall('/rest/v1/coupons?select=*&order=created_at.desc');
  return Array.isArray(rows) ? rows : [];
}
async function supaCouponSave(row) {
  const sess = (typeof supaSession === 'function') ? supaSession() : null;
  if (!sess || !sess.access_token) return null;
  return supaCall('/rest/v1/coupons?on_conflict=code', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + sess.access_token,
      Prefer: 'resolution=merge-duplicates,return=representation'
    },
    body: [row]
  });
}
async function supaCouponToggle(id, active) {
  const sess = (typeof supaSession === 'function') ? supaSession() : null;
  if (!sess || !sess.access_token) return null;
  return supaCall('/rest/v1/coupons?id=eq.' + encodeURIComponent(id), {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + sess.access_token, Prefer: 'return=representation' },
    body: { active: active }
  });
}
async function supaCouponDelete(id) {
  const sess = (typeof supaSession === 'function') ? supaSession() : null;
  if (!sess || !sess.access_token) return null;
  return supaCall('/rest/v1/coupons?id=eq.' + encodeURIComponent(id), {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + sess.access_token }
  });
}

/* ---------- دخول الأدمن (Supabase Auth) ---------- */
const SUPA_SESSION_KEY = 'kh_admin_session';

function supaSession() {
  try { const v = localStorage.getItem(SUPA_SESSION_KEY); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
function supaSignOut() { try { localStorage.removeItem(SUPA_SESSION_KEY); } catch (e) {} }
function supaSaveSession(sess) { try { localStorage.setItem(SUPA_SESSION_KEY, JSON.stringify(sess)); } catch (e) {} }

/* الجلسة بتخلص بعد ساعة — بنجدّدها بالـrefresh_token قبل أي طلب، وكمان لو السيرفر رد 401 */
async function supaRefresh() {
  const s = supaSession();
  if (!s || !s.refresh_token) return false;
  try {
    const res = await fetch(SUPA.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: SUPA.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    });
    const d = await res.json().catch(() => null);
    if (!res.ok || !d || !d.access_token) return false;
    const next = Object.assign({}, s, {
      access_token: d.access_token,
      refresh_token: d.refresh_token || s.refresh_token,
      expires_at: Date.now() + ((d.expires_in || 3600) * 1000)
    });
    supaSaveSession(next);
    return true;
  } catch (e) { return false; }
}

async function supaSignIn(email, pass) {
  if (!supaReady()) return { error: 'الاتصال بالسيرفر مش متاح دلوقتي' };
  try {
    const res = await fetch(SUPA.url + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: SUPA.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: pass })
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.access_token) {
      const msg = (data && (data.error_description || data.msg || data.error)) || 'الإيميل أو الباسورد غلط';
      return { error: msg === 'Invalid login credentials' ? 'الإيميل أو الباسورد غلط' : msg };
    }
    const sess = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + ((data.expires_in || 3600) * 1000),
      email: (data.user && data.user.email) || email
    };
    sess.expires_at = Date.now() + ((data.expires_in || 3600) * 1000);
    supaSaveSession(sess);
    return { session: sess };
  } catch (e) { return { error: 'مش قادر أوصل للسيرفر' }; }
}

async function supaAuthCall(path, opts, retried) {
  let s = supaSession();
  if (!s || !s.access_token) return null;
  if (s.expires_at && Date.now() > (s.expires_at - 90000)) {
    if (await supaRefresh()) s = supaSession();
  }
  const o = Object.assign({}, opts || {});
  o.headers = Object.assign({
    apikey: SUPA.key,
    Authorization: 'Bearer ' + s.access_token,
    'Content-Type': 'application/json'
  }, o.headers || {});
  if (o.body && typeof o.body !== 'string') o.body = JSON.stringify(o.body);
  try {
    const res = await fetch(SUPA.url + path, o);
    const txt = await res.text();
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
    if (res.status === 401 && !retried) {
      if (await supaRefresh()) return supaAuthCall(path, opts, true);
    }
    if (!res.ok) { console.warn('[supa-auth]', path, res.status, data); return null; }
    return data === null ? {} : data;
  } catch (e) { return null; }
}

async function supaAdminOrders() {
  const rows = await supaAuthCall('/rest/v1/orders?select=*&order=created_at.desc&limit=200');
  if (!Array.isArray(rows)) return null;
  return rows.map((r) => ({
    id: r.id, code: r.code, name: r.customer_name, phone: r.phone, address: r.address,
    items: r.items || [], total: Number(r.total), status: r.status,
    driverId: r.driver_id || null, driverName: r.driver_name || null,
    createdAt: Date.parse(r.created_at) || 0, remote: true
  }));
}

async function supaSetOrderStatus(id, status) {
  const rows = await supaAuthCall('/rest/v1/orders?id=eq.' + encodeURIComponent(id), {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { status }
  });
  return rows !== null;
}

/* ===== المناديب والإسناد ===== */
async function supaAdminDrivers() {
  const rows = await supaAuthCall('/rest/v1/rpc/admin_drivers', { method: 'POST', body: {} });
  return Array.isArray(rows) ? rows : null;
}

async function supaAddDriver(name, phone, email) {
  const rows = await supaAuthCall('/rest/v1/drivers', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: { name: String(name || '').trim(), phone: String(phone || '').trim(), email: String(email || '').trim().toLowerCase() || null }
  });
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function supaAssignOrder(orderId, driverId) {
  const r = await supaAuthCall('/rest/v1/rpc/assign_order', {
    method: 'POST', body: { p_order: orderId, p_driver: driverId }
  });
  return r && r.status ? r : null;
}

async function supaDriverDeliver(orderId) {
  const r = await supaAuthCall('/rest/v1/rpc/driver_deliver', {
    method: 'POST', body: { p_order: orderId }
  });
  return r && r.ok ? r : null;
}

async function supaDriverOrders(driverId) {
  const rows = await supaAuthCall('/rest/v1/rpc/driver_orders', {
    method: 'POST', body: { p_driver: driverId }
  });
  return Array.isArray(rows) ? rows : null;
}

async function supaCreateDriverLogin(driverId, email, password) {
  const r = await supaAuthCall('/rest/v1/rpc/create_driver_login', {
    method: 'POST', body: { p_driver: driverId, p_email: email, p_password: password }
  });
  return r && r.ok ? r : null;
}

async function supaDriverStats(driverId) {
  const r = await supaAuthCall('/rest/v1/rpc/driver_stats', { method: 'POST', body: { p_driver: driverId } });
  return r && !r.error ? r : null;
}

/* ===== الإشعارات ===== */
async function supaNotifs(audience) {
  const rows = await supaCall('/rest/v1/notifications?audience=eq.' + encodeURIComponent(audience) +
    '&select=id,body,created_at&order=created_at.desc&limit=50');
  return Array.isArray(rows) ? rows : [];
}

async function supaNotifsAdmin() {
  const rows = await supaAuthCall('/rest/v1/notifications?select=id,audience,body,sent_by,created_at,recipient_phone,recipient_driver,recipient_label&order=created_at.desc&limit=50');
  return Array.isArray(rows) ? rows : null;
}

async function supaSendNotif(audience, body, phone, driverId, label) {
  const s = (typeof supaSession === 'function') ? supaSession() : null;
  const row = { audience: audience, body: String(body || '').trim(), sent_by: (s && s.email) || 'admin' };
  if (phone) row.recipient_phone = String(phone).replace(/[^0-9]/g, '');
  if (driverId) row.recipient_driver = driverId;
  if (label) row.recipient_label = label;
  const r = await supaAuthCall('/rest/v1/notifications', {
    method: 'POST', headers: { Prefer: 'return=minimal' }, body: row
  });
  return r !== null;
}

/* ===== حذف/أرشفة المناديب والعملاء ===== */
async function supaArchiveDriver(driverId) {
  const r = await supaAuthCall('/rest/v1/rpc/admin_archive_driver', { method: 'POST', body: { p_driver: driverId } });
  return r && r.ok ? r : null;
}
async function supaDeleteDriver(driverId) {
  const r = await supaAuthCall('/rest/v1/rpc/admin_delete_driver', { method: 'POST', body: { p_driver: driverId } });
  return r || null;
}
async function supaArchivedCustomers() {
  const rows = await supaAuthCall('/rest/v1/archived_customers?select=phone,name,orders_count&order=archived_at.desc&limit=1000');
  return Array.isArray(rows) ? rows : null;
}
async function supaArchivedCustomersList() {
  const rows = await supaAuthCall('/rest/v1/rpc/admin_archived_customers', { method: 'POST', body: {} });
  return Array.isArray(rows) ? rows : null;
}
async function supaRestoreCustomer(phone) {
  const r = await supaAuthCall('/rest/v1/rpc/admin_restore_customer', { method: 'POST', body: { p_phone: String(phone || '') } });
  return r || null;
}
async function supaArchivedDriversList() {
  const rows = await supaAuthCall('/rest/v1/rpc/admin_archived_drivers', { method: 'POST', body: {} });
  return Array.isArray(rows) ? rows : null;
}
async function supaRestoreDriver(driverId) {
  const r = await supaAuthCall('/rest/v1/rpc/admin_restore_driver', { method: 'POST', body: { p_driver: driverId } });
  return r || null;
}
async function supaArchiveCustomer(phone, name, count, reason) {
  const r = await supaAuthCall('/rest/v1/archived_customers', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: { phone: String(phone || '').trim(), name: name || null, orders_count: Number(count) || 0, reason: (String(reason || '').trim() || null) }
  });
  return r === null ? null : r;
}
async function supaSetDeletedReason(phone, reason) {
  const r = await supaAuthCall('/rest/v1/rpc/admin_set_deleted_reason', { method: 'POST', body: { p_phone: String(phone || ''), p_reason: String(reason || '') } });
  return r || null;
}
