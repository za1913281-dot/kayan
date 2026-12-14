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
  const rows = await supaCall('/rest/v1/products?select=name,category,detail,price,available,popular,sort_order&order=sort_order');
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
    if (!local) return;
    const price = Number(r.price);
    if (!Number.isNaN(price) && local.price !== price) { local.price = price; changed++; }
    if (local.available === false && r.available === true) { local.available = true; changed++; }
    if (local.available !== false && r.available === false) { local.available = false; changed++; }
  });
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

/* ---------- الأوردرات ---------- */
async function supaPlaceOrder(order) {
  const rows = await supaCall('/rest/v1/rpc/place_order', {
    method: 'POST',
    body: {
      p_name: order.name,
      p_phone: order.phone,
      p_address: order.address,
      p_items: order.items.map((i) => ({ name: i.name, price: i.price, qty: i.qty })),
      p_total: order.total
    }
  });
  if (!Array.isArray(rows) || !rows.length || !rows[0].code) return null;
  return { code: rows[0].code, status: rows[0].status, createdAt: Date.parse(rows[0].created_at) || Date.now() };
}

async function supaTrackOrder(code, phone) {
  const rows = await supaCall('/rest/v1/rpc/track_order', {
    method: 'POST',
    body: { p_code: code, p_phone: phone }
  });
  if (!Array.isArray(rows) || !rows.length) return null;
  const r = rows[0];
  return { code: r.code, status: r.status, total: Number(r.total), items: r.items, createdAt: Date.parse(r.created_at) || Date.now() };
}

/* أول ما الصفحة تحمّل: نحدّث الأسعار والإتاحة من الداتابيز (لو الشبكة رجّعت) */
if (typeof window !== 'undefined' && supaReady()) {
  setTimeout(function () { supaSyncProducts(); }, 400);
}
