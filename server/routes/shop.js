// routes/shop.js
const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { cleanImageUrl, releaseUploadedFile, cleanMediaList } = require('../middleware/upload');

const router = express.Router();

// ---- Product categories: a list the admin manages (add / rename / delete); typing a new one in a product form also adds it ----
db.exec(`CREATE TABLE IF NOT EXISTS shop_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE
)`);
function cleanCategory(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 40); }
// Adds the name to the list if it is new; returns the stored spelling (so "textiles" and "Textiles" are one category).
function rememberCategory(name) {
  const n = cleanCategory(name);
  if (!n) return n;
  const found = db.prepare('SELECT name FROM shop_categories WHERE name = ?').get(n)
    || db.prepare('SELECT category AS name FROM shop_items WHERE category = ? COLLATE NOCASE LIMIT 1').get(n);
  if (found) { db.prepare('INSERT OR IGNORE INTO shop_categories (name) VALUES (?)').run(found.name); return found.name; }
  db.prepare('INSERT OR IGNORE INTO shop_categories (name) VALUES (?)').run(n);
  return n;
}
// Categories already used by existing products join the list the first time it is read.
function allCategories() {
  db.exec(`INSERT OR IGNORE INTO shop_categories (name) SELECT DISTINCT category FROM shop_items WHERE TRIM(category) <> ''`);
  return db.prepare(`SELECT c.id, c.name, (SELECT COUNT(*) FROM shop_items si WHERE si.category = c.name COLLATE NOCASE) AS products
                     FROM shop_categories c ORDER BY c.name COLLATE NOCASE`).all();
}
router.get('/categories', (req, res) => res.json({ categories: allCategories() }));
router.post('/categories', requireAdmin, (req, res) => {
  const name = cleanCategory(req.body && req.body.name);
  if (!name) return res.status(400).json({ error: 'Type a category name.' });
  if (db.prepare('SELECT 1 FROM shop_categories WHERE name = ?').get(name)) return res.status(409).json({ error: `"${name}" already exists.` });
  db.prepare('INSERT INTO shop_categories (name) VALUES (?)').run(name);
  res.status(201).json({ categories: allCategories() });
});
// Rename a category: every product in it moves to the new name too.
router.put('/categories/:id', requireAdmin, (req, res) => {
  allCategories();
  const c = db.prepare('SELECT * FROM shop_categories WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Category not found.' });
  const name = cleanCategory(req.body && req.body.name);
  if (!name) return res.status(400).json({ error: 'Type a category name.' });
  const clash = db.prepare('SELECT id FROM shop_categories WHERE name = ? AND id <> ?').get(name, c.id);
  if (clash) return res.status(409).json({ error: `"${name}" already exists. Choose another name.` });
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE shop_items SET category = ? WHERE category = ? COLLATE NOCASE').run(name, c.name);
    db.prepare('UPDATE shop_categories SET name = ? WHERE id = ?').run(name, c.id);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); return res.status(500).json({ error: 'Could not rename: ' + err.message }); }
  res.json({ categories: allCategories() });
});
router.delete('/categories/:id', requireAdmin, (req, res) => {
  allCategories();
  const c = db.prepare('SELECT * FROM shop_categories WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Category not found.' });
  const n = db.prepare('SELECT COUNT(*) AS n FROM shop_items WHERE category = ? COLLATE NOCASE').get(c.name).n;
  if (n > 0) return res.status(409).json({ error: `${n} product${n === 1 ? ' uses' : 's use'} "${c.name}". Change ${n === 1 ? 'its' : 'their'} category first, then delete it.` });
  db.prepare('DELETE FROM shop_categories WHERE id = ?').run(c.id);
  res.json({ categories: allCategories() });
});

// ---- Product fields shared by the admin and merchant routes ----
const MAX_PRODUCT_PHOTOS = 10;
// DB row -> API shape: the stored JSON text becomes a real list of extra photo addresses.
function withGallery(row) {
  if (!row) return row;
  let g = [];
  try { g = JSON.parse(row.gallery || '[]'); } catch (e) { /* ignore */ }
  return { ...row, gallery: Array.isArray(g) ? g : [] };
}
// The browser sends [{kind:'image', url}, ...] (photos after the cover). Returns a list of addresses, or undefined = not provided.
function cleanGallery(list) {
  if (list === undefined) return undefined;
  const clean = cleanMediaList(list);
  if (clean.some(m => m.kind !== 'image')) throw new Error('Products can only have photos.');
  if (clean.length + 1 > MAX_PRODUCT_PHOTOS) throw new Error(`A product can have at most ${MAX_PRODUCT_PHOTOS} photos.`);
  return clean.map(m => m.url);
}
function cleanPrice(v) {
  const n = Number(v);
  if (v === '' || v == null || !Number.isFinite(n) || n < 0 || n > 1e9) return null;
  return Math.round(n * 100) / 100;
}
function cleanQty(v) {
  const n = Number(v);
  if (v === '' || v == null || !Number.isInteger(n) || n < 0 || n > 1e6) return null;
  return n;
}
const filesOf = (row) => [row.image_url, ...withGallery(row).gallery].filter(Boolean);

// A product is visible to the public only when ALL of these are true:
//   - it is in stock
//   - the admin has approved it
//   - it is the shop's own product, or its merchant has the admin's verified badge
const SELECT_ITEM = `
  SELECT si.*, u.business_name AS merchant_name, u.location AS merchant_location,
         u.merchant_status AS merchant_status
  FROM shop_items si LEFT JOIN users u ON u.id = si.merchant_id`;
const PUBLIC_WHERE = `si.in_stock = 1 AND si.approval_status = 'approved'
  AND (si.merchant_id IS NULL OR u.merchant_status = 'verified')`;

// Shape sent to ordinary visitors: no internal review notes, no merchant status text.
function publicItem(row) {
  const { rejection_reason, merchant_status, merchant_id, approval_status, ...rest } = withGallery(row);
  return { ...rest, merchant_verified: row.merchant_id ? merchant_status === 'verified' : false };
}

// GET /api/shop — public: only approved, in-stock products from verified sellers
router.get('/', (req, res) => {
  const showAll = req.query.all === '1' && req.user && req.user.role === 'admin';
  if (showAll) {
    const items = db.prepare(`${SELECT_ITEM} ORDER BY si.created_at DESC, si.id DESC`).all();
    return res.json({ items: items.map(withGallery) });
  }
  const items = db.prepare(`${SELECT_ITEM} WHERE ${PUBLIC_WHERE} ORDER BY si.created_at DESC, si.id DESC`).all();
  res.json({ items: items.map(publicItem) });
});

// GET /api/shop/:id — public, single item detail (admin and the owning merchant can also see unapproved ones)
router.get('/:id', (req, res) => {
  const row = db.prepare(`${SELECT_ITEM} WHERE si.id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Item not found.' });
  const isAdmin = req.user && req.user.role === 'admin';
  const isOwner = req.user && row.merchant_id && row.merchant_id === req.user.id;
  const visible = row.approval_status === 'approved' && (!row.merchant_id || row.merchant_status === 'verified');
  if (isAdmin || isOwner) return res.json({ item: withGallery(row) });
  if (!visible) return res.status(404).json({ error: 'Item not found.' });
  res.json({ item: publicItem(row) });
});

// POST /api/shop — admin only, create a new item
router.post('/', requireAdmin, (req, res) => {
  const { title, category, era, origin, description, image_note } = req.body;
  const price = cleanPrice(req.body.price_etb);
  const qty = req.body.stock_qty === undefined ? 1 : cleanQty(req.body.stock_qty);
  if (!title || !category) return res.status(400).json({ error: 'Title and category are required.' });
  if (price == null) return res.status(400).json({ error: 'Please enter a valid price in birr.' });
  if (qty == null) return res.status(400).json({ error: 'Stock must be a whole number (0 or more).' });
  let image_url, gallery;
  try { image_url = cleanImageUrl(req.body.image_url); gallery = cleanGallery(req.body.media); }
  catch (e) { return res.status(400).json({ error: e.message }); }

  const result = db.prepare(`
    INSERT INTO shop_items (title, category, era, origin, price_usd, price_etb, description, image_note, in_stock, stock_qty, image_url, gallery)
    VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
  `).run(title, rememberCategory(category) || category, era || null, origin || null, price, description || '', image_note || '', qty > 0 ? 1 : 0, qty, image_url || null, JSON.stringify(gallery || []));

  const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ item: withGallery(item) });
});

// PUT /api/shop/:id — admin only, update an item
router.put('/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Item not found.' });

  let image_url, gallery;
  try { image_url = cleanImageUrl(req.body.image_url); gallery = cleanGallery(req.body.media); }
  catch (e) { return res.status(400).json({ error: e.message }); }

  const updated = { ...existing, ...req.body };
  if (req.body.category !== undefined) updated.category = rememberCategory(req.body.category) || existing.category;
  const price = req.body.price_etb === undefined ? existing.price_etb : cleanPrice(req.body.price_etb);
  const qty = req.body.stock_qty === undefined ? existing.stock_qty : cleanQty(req.body.stock_qty);
  if (price == null) return res.status(400).json({ error: 'Please enter a valid price in birr.' });
  if (qty == null) return res.status(400).json({ error: 'Stock must be a whole number (0 or more).' });
  const finalImage = image_url === undefined ? existing.image_url : image_url;
  const finalGallery = gallery === undefined ? withGallery(existing).gallery : gallery;

  db.prepare(`
    UPDATE shop_items SET title=?, category=?, era=?, origin=?, price_etb=?, description=?, image_note=?, in_stock=?, stock_qty=?, image_url=?, gallery=?
    WHERE id=?
  `).run(updated.title, updated.category, updated.era, updated.origin, price, updated.description, updated.image_note, qty > 0 ? 1 : 0, qty, finalImage || null, JSON.stringify(finalGallery), req.params.id);

  // photos that are no longer used anywhere get deleted from disk (after the save, so a moved photo is safe)
  const kept = new Set([finalImage, ...finalGallery]);
  filesOf(existing).filter(u => !kept.has(u)).forEach(releaseUploadedFile);

  const item = db.prepare(`${SELECT_ITEM} WHERE si.id = ?`).get(req.params.id);
  res.json({ item: withGallery(item) });
});

// DELETE /api/shop/:id — admin only
router.delete('/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT image_url, gallery FROM shop_items WHERE id = ?').get(req.params.id);
  const result = db.prepare('DELETE FROM shop_items WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Item not found.' });
  if (existing) filesOf(existing).forEach(releaseUploadedFile);
  res.json({ success: true });
});

// POST /api/shop/inquire/submit — anyone (logged in or not) can send a cart inquiry
router.post('/inquire/submit', (req, res) => {
  const { name, email, items, message } = req.body;
  if (!name || !email || !Array.isArray(items) || !items.length) {
    return res.status(400).json({ error: 'Name, email, and at least one item are required.' });
  }
  const userId = req.user ? req.user.id : null;
  db.prepare(`
    INSERT INTO shop_inquiries (user_id, name, email, items_json, message)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, name, email, JSON.stringify(items), message || '');
  res.status(201).json({ success: true });
});

Object.assign(router, { rememberCategory, withGallery, cleanGallery, cleanPrice, cleanQty, filesOf });
module.exports = router;
