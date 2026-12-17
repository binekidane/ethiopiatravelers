// routes/orders.js
// Real orders: a visitor checks out with delivery details and pays by bank transfer / mobile money
// (the customer sends the money, then tells us the reference; the admin confirms it and the order goes out).
// Card payments need a payment company (Stripe, Chapa, ...). The slot is here but switched off until one is set up.
//
//   Public     POST /api/orders                 place an order
//              GET  /api/orders/config          which payment methods are on
//              GET  /api/orders/:code?email=    look an order up (needs the email it was placed with)
//              POST /api/orders/:code/payment   customer submits the transfer reference
//   Admin      GET  /api/admin/orders           PUT /api/admin/orders/:id/status
//   Merchant   GET  /api/merchant/orders        paid orders that contain this merchant's products
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { requireAdmin, requireMerchant } = require('../middleware/auth');
const { handleUpload, releaseUploadedFile } = require('../middleware/upload');
const { rejectUnreachableEmail } = require('../emailCheck');

db.exec(`CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  user_id INTEGER,
  name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL,
  country TEXT NOT NULL, city TEXT NOT NULL, address TEXT NOT NULL, notes TEXT,
  items_json TEXT NOT NULL,
  total_etb REAL NOT NULL,
  payment_method TEXT NOT NULL,                 -- 'transfer' | 'card'
  payment_ref TEXT,
  status TEXT NOT NULL DEFAULT 'awaiting_payment', -- awaiting_payment | payment_submitted | paid | rejected | shipped | delivered | cancelled
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT
)`);

// Columns added after the first version of the orders table
for (const [col, ddl] of [['subtotal_etb', 'REAL'], ['delivery_fee', 'REAL'], ['delivery_zone', "TEXT NOT NULL DEFAULT 'addis'"], ['receipt_url', 'TEXT'], ['payment_at', 'TEXT']]) {
  if (!db.prepare('PRAGMA table_info(orders)').all().some(c => c.name === col)) db.exec(`ALTER TABLE orders ADD COLUMN ${col} ${ddl}`);
}
db.exec('UPDATE orders SET subtotal_etb = total_etb WHERE subtotal_etb IS NULL');

// Delivery: inside Addis Ababa the fee is fixed (admin can change it in Site Appearance, default Br 600).
// Anywhere else — another Ethiopian town or another country — our team confirms the fee first.
const ZONES = ['addis', 'ethiopia_other', 'international'];
function addisFee() {
  const r = db.prepare("SELECT value FROM site_settings WHERE key = 'delivery_fee_addis'").get();
  const n = r ? Number(r.value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 600;
}

const STATUSES = ['awaiting_fee', 'awaiting_payment', 'payment_submitted', 'paid', 'rejected', 'shipped', 'delivered', 'cancelled'];
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const cardEnabled = () => process.env.CARD_PAYMENTS_ENABLED === '1';
const parse = (o) => ({ ...o, items: JSON.parse(o.items_json) });
const out = (o) => { const { items_json, ...rest } = parse(o); return rest; };

// Lines of an order go back on the shelf when it is cancelled.
function restock(items) {
  for (const it of items) {
    db.prepare('UPDATE shop_items SET stock_qty = stock_qty + ?, in_stock = 1 WHERE id = ?').run(it.qty, it.id);
  }
}

const router = express.Router();
const placeLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many orders from this connection. Please try again later.' } });

router.get('/config', (req, res) => res.json({ card: cardEnabled(), transfer: true, addis_fee: addisFee() }));

router.post('/', placeLimiter, async (req, res) => {
  const b = req.body || {};
  const name = clip(b.name, 100), email = clip(b.email, 120).toLowerCase(), phone = clip(b.phone, 30);
  const zone = ZONES.includes(b.delivery_zone) ? b.delivery_zone : 'addis';
  const country = zone === 'international' ? clip(b.country, 60) : 'Ethiopia', city = clip(b.city, 80), address = clip(b.address, 300), notes = clip(b.notes, 500);
  const method = b.payment_method === 'card' ? 'card' : 'transfer';
  if (!name || !email || !phone || !country || !city || !address) return res.status(400).json({ error: 'Please fill in your name, email, phone, country, city and delivery address.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (await rejectUnreachableEmail(res, email)) return;
  if (!/^\+?[\d\s\-()]{7,22}$/.test(phone)) return res.status(400).json({ error: 'Please enter a valid phone number.' });
  if (address.length < 6) return res.status(400).json({ error: 'Please enter your full delivery address.' });
  if (method === 'card' && !cardEnabled()) return res.status(400).json({ error: 'Card payment is not available yet. Please choose bank transfer.' });
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 30) return res.status(400).json({ error: 'Your cart is empty.' });

  const wanted = new Map();
  for (const l of b.items) {
    const id = Number(l && l.id), qty = Number(l && l.qty);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 99) return res.status(400).json({ error: 'One of the cart items is not valid.' });
    wanted.set(id, (wanted.get(id) || 0) + qty);
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const items = [];
    let total = 0;
    for (const [id, qty] of wanted) {
      // prices and availability always come from the database, never from the browser
      const p = db.prepare(`SELECT si.*, u.business_name AS merchant_name FROM shop_items si LEFT JOIN users u ON u.id = si.merchant_id
        WHERE si.id = ? AND si.in_stock = 1 AND si.approval_status = 'approved' AND (si.merchant_id IS NULL OR u.merchant_status = 'verified')`).get(id);
      if (!p) throw Object.assign(new Error('One of the items in your cart is no longer available. Please check your cart.'), { code: 409 });
      if (p.stock_qty < qty) throw Object.assign(new Error(p.stock_qty > 0 ? `Only ${p.stock_qty} of "${p.title}" left. Please lower the quantity.` : `"${p.title}" just sold out.`), { code: 409 });
      db.prepare('UPDATE shop_items SET stock_qty = stock_qty - ?, in_stock = CASE WHEN stock_qty - ? > 0 THEN 1 ELSE 0 END WHERE id = ?').run(qty, qty, id);
      items.push({ id, title: p.title, price_etb: p.price_etb, qty, merchant_id: p.merchant_id || null, merchant_name: p.merchant_name || null, image_url: p.image_url || null });
      total += p.price_etb * qty;
    }
    total = Math.round(total * 100) / 100;
    const subtotal = total;
    const fee = zone === 'addis' ? addisFee() : null;       // null = our team will confirm it
    if (fee != null) total += fee;
    const status = fee == null ? 'awaiting_fee' : 'awaiting_payment';
    const r = db.prepare(`INSERT INTO orders (user_id, name, email, phone, country, city, address, notes, items_json, total_etb, subtotal_etb, delivery_fee, delivery_zone, status, payment_method)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(req.user ? req.user.id : null, name, email, phone, country, city, address, notes, JSON.stringify(items), total, subtotal, fee, zone, status, method);
    const code = 'ET-' + (10000 + Number(r.lastInsertRowid));
    db.prepare('UPDATE orders SET code = ? WHERE id = ?').run(code, r.lastInsertRowid);
    db.exec('COMMIT');
    res.status(201).json({ order: out(db.prepare('SELECT * FROM orders WHERE id = ?').get(r.lastInsertRowid)) });
  } catch (e) {
    db.exec('ROLLBACK');
    if (e.code === 409) return res.status(409).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Could not place the order. Please try again.' });
  }
});

function findOrder(req) {
  const o = db.prepare('SELECT * FROM orders WHERE code = ?').get(String(req.params.code || '').toUpperCase());
  const email = clip((req.query && req.query.email) || (req.body && req.body.email), 120).toLowerCase();
  return o && email && o.email === email ? o : null;
}
router.get('/:code', (req, res) => {
  const o = findOrder(req);
  if (!o) return res.status(404).json({ error: 'Order not found. Check the order number and email.' });
  res.json({ order: out(o) });
});
router.post('/:code/payment', (req, res) => {
  const o = findOrder(req);
  if (!o) return res.status(404).json({ error: 'Order not found. Check the order number and email.' });
  if (o.status === 'awaiting_fee') return res.status(400).json({ error: 'Please wait until our team has confirmed your delivery fee — then you can pay.' });
  if (!['awaiting_payment', 'payment_submitted'].includes(o.status)) return res.status(400).json({ error: 'This order no longer needs a payment reference.' });
  const ref = clip(req.body && req.body.reference, 120);
  if (ref.length < 3) return res.status(400).json({ error: 'Please enter the transfer reference or transaction number from your bank or mobile-money receipt.' });
  db.prepare("UPDATE orders SET payment_ref = ?, payment_at = datetime('now'), status = 'payment_submitted' WHERE id = ?").run(ref, o.id);
  res.json({ order: out(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)) });
});


// Customer uploads a photo/screenshot of the transfer receipt. The order number and email are checked BEFORE the file is accepted.
const receiptLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many uploads. Please try again later.' } });
router.post('/:code/receipt', receiptLimiter, (req, res, next) => {
  const o = findOrder(req);
  if (!o) return res.status(404).json({ error: 'Order not found. Check the order number and email.' });
  if (o.status === 'awaiting_fee') return res.status(400).json({ error: 'Please wait until our team has confirmed your delivery fee — then you can pay.' });
  if (!['awaiting_payment', 'payment_submitted'].includes(o.status)) return res.status(400).json({ error: 'This order no longer needs a receipt.' });
  req.order = o;
  next();
}, handleUpload, (req, res) => {
  const o = req.order, url = '/uploads/' + req.file.filename;
  db.prepare("UPDATE orders SET receipt_url = ?, payment_at = datetime('now'), status = 'payment_submitted' WHERE id = ?").run(url, o.id);
  if (o.receipt_url) releaseUploadedFile(o.receipt_url);
  res.json({ order: out(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)) });
});

// ---- admin ----
const adminRouter = express.Router();
adminRouter.get('/orders', requireAdmin, (req, res) => {
  res.json({ orders: db.prepare('SELECT * FROM orders ORDER BY id DESC').all().map(out) });
});
adminRouter.put('/orders/:id/fee', requireAdmin, (req, res) => {
  const fee = Number(req.body && req.body.delivery_fee);
  if (req.body.delivery_fee === '' || !Number.isFinite(fee) || fee < 0 || fee > 1e7) return res.status(400).json({ error: 'Enter the delivery fee in birr (0 or more).' });
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  if (['paid', 'shipped', 'delivered', 'cancelled', 'rejected'].includes(o.status)) return res.status(400).json({ error: 'The fee can no longer be changed on this order.' });
  const total = Math.round(((o.subtotal_etb || 0) + fee) * 100) / 100;
  db.prepare("UPDATE orders SET delivery_fee = ?, total_etb = ?, status = CASE WHEN status = 'awaiting_fee' THEN 'awaiting_payment' ELSE status END WHERE id = ?").run(fee, total, o.id);
  res.json({ order: out(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)) });
});
adminRouter.put('/orders/:id/status', requireAdmin, (req, res) => {
  const status = req.body && req.body.status;
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Unknown status.' });
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  if (o.status === 'cancelled' && status !== 'cancelled') return res.status(400).json({ error: 'A cancelled order cannot be reopened — the items went back on sale. Ask the customer to order again.' });
  if (o.status === 'rejected' && status !== 'rejected') return res.status(400).json({ error: 'A rejected order cannot be reopened — the items went back on sale. Ask the customer to order again with a genuine payment.' });
  // Cancelled or rejected: the items go back on the shelf (once).
  if (['cancelled', 'rejected'].includes(status) && !['cancelled', 'rejected'].includes(o.status)) restock(JSON.parse(o.items_json));
  const paidNow = ['paid', 'shipped', 'delivered'].includes(status) && !o.paid_at;
  db.prepare(`UPDATE orders SET status = ?, paid_at = CASE WHEN ? THEN datetime('now') ELSE paid_at END WHERE id = ?`).run(status, paidNow ? 1 : 0, o.id);
  res.json({ order: out(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)) });
});

// ---- merchant: only paid orders, only their own lines ----
const merchantRouter = express.Router();
merchantRouter.get('/orders', requireMerchant, (req, res) => {
  const rows = db.prepare("SELECT * FROM orders WHERE status IN ('paid','shipped','delivered') ORDER BY id DESC").all();
  const orders = [];
  for (const o of rows) {
    const mine = JSON.parse(o.items_json).filter(i => i.merchant_id === req.user.id);
    if (!mine.length) continue;
    orders.push({ id: o.id, code: o.code, status: o.status, created_at: o.created_at, name: o.name, phone: o.phone,
      country: o.country, city: o.city, address: o.address, notes: o.notes, items: mine,
      subtotal_etb: mine.reduce((s, i) => s + i.price_etb * i.qty, 0) });
  }
  res.json({ orders });
});

module.exports = { router, adminRouter, merchantRouter };
