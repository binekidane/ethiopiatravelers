// routes/merchant.js
// Everything a merchant (an Ethiopian artisan selling through the site) can do.
// Mounted at /api/merchant. Merchants can only ever touch THEIR OWN products.
//
// How a merchant product reaches the public shop:
//   1. The merchant adds it            -> approval_status = 'pending'
//   2. The admin approves it           -> approval_status = 'approved'
//   3. It is shown in the shop only while the merchant also has the admin's
//      verified badge (merchant_status = 'verified').
// A merchant can never approve their own product or verify themselves — those
// fields are only written by routes in admin.js.
const express = require('express');
const shopRouter = require('./shop');
const { rememberCategory, withGallery, cleanGallery, cleanPrice, cleanQty, filesOf } = shopRouter;
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { requireMerchant } = require('../middleware/auth');
const { handleUpload, cleanImageUrl, releaseUploadedFile } = require('../middleware/upload');
const { normalizePhone } = require('../phone');
const { issueCode, checkCode } = require('../phoneVerification');
const features = require('../features');

const router = express.Router();
router.use(requireMerchant);

const clip = (v, max) => String(v ?? '').trim().slice(0, max);

// A rejected merchant application can look around but not add or change products.
function requireNotRejected(req, res, next) {
  if (req.user.merchant_status === 'rejected') {
    return res.status(403).json({ error: 'Your merchant application was not approved, so you cannot add or change products. Please contact us.' });
  }
  next();
}

// Uploading photos: limited so a merchant can't fill the disk.
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: { error: 'Upload limit reached. Please try again in a while.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => 'merchant-' + req.user.id
});

// POST /api/merchant/upload  (multipart form, field name "image")
router.post('/upload', requireNotRejected, uploadLimiter, handleUpload, (req, res) => {
  res.status(201).json({ url: '/uploads/' + req.file.filename });
});

// --- PROFILE ---------------------------------------------------------------

// PUT /api/merchant/profile — change shop details.
// Changing the business NAME or the PHONE NUMBER of a verified merchant sends them back to
// 'pending', so the badge always matches a name and a number the admin actually checked.
// A new phone number must be confirmed again by SMS.
router.put('/profile', (req, res) => {
  const me = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const business_name = clip(req.body.business_name ?? me.business_name, 80);
  const location = clip(req.body.location ?? me.location, 80);
  const phone = req.body.phone === undefined ? me.phone : normalizePhone(req.body.phone);
  const bio = clip(req.body.bio ?? me.bio, 600);
  if (!business_name || !location) {
    return res.status(400).json({ error: 'Business name and location cannot be empty.' });
  }
  if (!phone) {
    return res.status(400).json({ error: 'Please enter a valid mobile number, for example 0911 234 567 or +251 911 234 567.' });
  }
  if (phone !== me.phone && db.prepare("SELECT id FROM users WHERE phone = ? AND id != ? AND role = 'merchant'").get(phone, me.id)) {
    return res.status(409).json({ error: 'That phone number is already used by another account.' });
  }
  let status = me.merchant_status;
  let verified_at = me.verified_at;
  let phone_verified_at = me.phone_verified_at;
  let resetBadge = false;
  if (phone !== me.phone) {
    phone_verified_at = null;
    db.prepare('DELETE FROM phone_codes WHERE user_id = ?').run(me.id);
  }
  if (status === 'verified' && (business_name !== me.business_name || phone !== me.phone)) {
    status = 'pending'; verified_at = null; resetBadge = true;
  }
  db.prepare('UPDATE users SET business_name=?, location=?, phone=?, bio=?, merchant_status=?, verified_at=?, phone_verified_at=? WHERE id=?')
    .run(business_name, location, phone, bio, status, verified_at, phone_verified_at, me.id);
  const user = db.prepare('SELECT id, full_name, email, role, business_name, location, phone, phone_verified_at, bio, merchant_status, verified_at, merchant_note FROM users WHERE id = ?').get(me.id);
  res.json({ user, badge_reset: resetBadge });
});

// --- PHONE CONFIRMATION (SMS code) ---

// POST /api/merchant/phone/send-code — text a 6-digit code to the number on file
router.post('/phone/send-code', async (req, res) => {
  if (!features.PHONE_SMS_CHECK) return res.status(400).json({ error: 'Phone confirmation by SMS is turned off.' });
  const me = db.prepare('SELECT phone, phone_verified_at FROM users WHERE id = ?').get(req.user.id);
  if (!me.phone) return res.status(400).json({ error: 'Please add your phone number in Shop Details first.' });
  if (me.phone_verified_at) return res.json({ already_verified: true });
  const r = await issueCode(req.user.id, me.phone);
  if (!r.ok) return res.status(r.status || 400).json({ error: r.error, wait: r.wait });
  res.json({ sent: true, wait: r.wait });
});

// POST /api/merchant/phone/verify  { code }
router.post('/phone/verify', (req, res) => {
  if (!features.PHONE_SMS_CHECK) return res.status(400).json({ error: 'Phone confirmation by SMS is turned off.' });
  const me = db.prepare('SELECT phone FROM users WHERE id = ?').get(req.user.id);
  const r = checkCode(req.user.id, me.phone, (req.body && req.body.code) || '');
  if (!r.ok) return res.status(400).json({ error: r.error });
  const user = db.prepare('SELECT id, full_name, email, role, business_name, location, phone, phone_verified_at, bio, merchant_status, verified_at, merchant_note FROM users WHERE id = ?').get(req.user.id);
  res.json({ success: true, user });
});

// --- PRODUCTS --------------------------------------------------------------

function readProduct(body, existingCategory) {
  const title = clip(body.title, 120);
  const category = clip(body.category, 60);
  // Merchants may only pick a category the admin has created (Admin → Shop → Categories).
  const listed = db.prepare('SELECT name FROM shop_categories WHERE name = ? COLLATE NOCASE').get(category);
  const price = cleanPrice(body.price_etb);
  const qty = cleanQty(body.stock_qty);
  if (!title || !category) return { error: 'Title and category are required.' };
  if (!listed && !(existingCategory && existingCategory === category)) return { error: 'Please choose one of the categories from the list. Only the shop admin can create new categories.' };
  if (price == null) return { error: 'Please enter a valid price in birr.' };
  if (qty == null) return { error: 'Please enter how many you have in stock (0 or more).' };
  return {
    value: {
      title, category: listed ? listed.name : category,
      era: clip(body.era, 60) || null,
      origin: clip(body.origin, 60) || null,
      price_etb: price,
      description: clip(body.description, 2000),
      stock_qty: qty,
      in_stock: qty > 0 ? 1 : 0
    }
  };
}

// GET /api/merchant/products — my products, with review status
router.get('/products', (req, res) => {
  const items = db.prepare('SELECT * FROM shop_items WHERE merchant_id = ? ORDER BY created_at DESC, id DESC').all(req.user.id);
  res.json({ items: items.map(withGallery) });
});

// POST /api/merchant/products — always starts as 'pending' (waiting for the admin)
router.post('/products', requireNotRejected, (req, res) => {
  const parsed = readProduct(req.body || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  let image_url, gallery;
  try { image_url = cleanImageUrl(req.body.image_url); gallery = cleanGallery(req.body.media); }
  catch (e) { return res.status(400).json({ error: e.message }); }

  const p = parsed.value;
  const result = db.prepare(`
    INSERT INTO shop_items (title, category, era, origin, price_usd, price_etb, description, image_note, in_stock, stock_qty, image_url, gallery, merchant_id, approval_status)
    VALUES (?, ?, ?, ?, 0, ?, ?, '', ?, ?, ?, ?, ?, 'pending')
  `).run(p.title, p.category, p.era, p.origin, p.price_etb, p.description, p.in_stock, p.stock_qty, image_url || null, JSON.stringify(gallery || []), req.user.id);
  const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ item: withGallery(item) });
});

// PUT /api/merchant/products/:id — edit my own product.
// Changing anything customers can see (title, price, photos, text...) sends the product
// back to 'pending' for a fresh review. Changing only the stock number keeps its status:
// a product that reaches 0 disappears from the shop by itself and comes back when restocked.
router.put('/products/:id', requireNotRejected, (req, res) => {
  const existing = db.prepare('SELECT * FROM shop_items WHERE id = ? AND merchant_id = ?').get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const parsed = readProduct({ ...existing, ...req.body }, existing.category);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  let image_url, gallery;
  try { image_url = cleanImageUrl(req.body.image_url); gallery = cleanGallery(req.body.media); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  const p = parsed.value;
  const finalImage = image_url === undefined ? existing.image_url : image_url;
  const oldGallery = withGallery(existing).gallery;
  const finalGallery = gallery === undefined ? oldGallery : gallery;

  const contentChanged =
    p.title !== existing.title || p.category !== existing.category ||
    (p.era || null) !== (existing.era || null) || (p.origin || null) !== (existing.origin || null) ||
    p.price_etb !== existing.price_etb || p.description !== (existing.description || '') ||
    (finalImage || null) !== (existing.image_url || null) ||
    JSON.stringify(finalGallery) !== JSON.stringify(oldGallery);

  let status = existing.approval_status;
  let reason = existing.rejection_reason;
  if (contentChanged) { status = 'pending'; reason = null; }

  db.prepare(`
    UPDATE shop_items SET title=?, category=?, era=?, origin=?, price_etb=?, description=?, in_stock=?, stock_qty=?, image_url=?, gallery=?,
                          approval_status=?, rejection_reason=?
    WHERE id=? AND merchant_id=?
  `).run(p.title, p.category, p.era, p.origin, p.price_etb, p.description, p.in_stock, p.stock_qty, finalImage || null, JSON.stringify(finalGallery), status, reason, existing.id, req.user.id);

  const kept = new Set([finalImage, ...finalGallery]);
  filesOf(existing).filter(u => !kept.has(u)).forEach(releaseUploadedFile);
  const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(existing.id);
  res.json({ item: withGallery(item) });
});

// DELETE /api/merchant/products/:id — remove my own product (allowed even if rejected)
router.delete('/products/:id', (req, res) => {
  const existing = db.prepare('SELECT image_url, gallery FROM shop_items WHERE id = ? AND merchant_id = ?').get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });
  db.prepare('DELETE FROM shop_items WHERE id = ? AND merchant_id = ?').run(req.params.id, req.user.id);
  filesOf(existing).forEach(releaseUploadedFile);
  res.json({ success: true });
});

module.exports = router;
