// routes/admin.js
const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const features = require('../features');
const { handleUpload, handleVideoUpload, cleanImageUrl, releaseUploadedFile } = require('../middleware/upload');

const router = express.Router();
router.use(requireAdmin); // everything in this file is admin-only

// --- IMAGE UPLOAD ---
// POST /api/admin/upload  (multipart form, field name "image")
// Returns { url: "/uploads/<random>.jpg" } which the admin form then saves on
// the product / tour / post as its image_url.
router.post('/upload', handleUpload, (req, res) => {
  res.status(201).json({ url: '/uploads/' + req.file.filename });
});

// POST /api/admin/upload-video  (multipart form, field name "video") — MP4 / WEBM for tour galleries
router.post('/upload-video', handleVideoUpload, (req, res) => {
  res.status(201).json({ url: '/uploads/' + req.file.filename });
});

// --- DASHBOARD STATS ---
// GET /api/admin/stats — numbers + recent activity for the Overview tab
// Someone only counts as a user once they've typed the 6-digit email code. Unfinished sign-ups
// are left out of every number here (admins always count). They're listed under Users →
// "Unfinished sign-ups" so they can be deleted.
const COUNTED = "(role = 'admin' OR email_verified_at IS NOT NULL)";

router.get('/stats', (req, res) => {
  const n = (sql) => db.prepare(sql).get().n;
  const stats = {
    bookings_new: n("SELECT COUNT(*) AS n FROM bookings WHERE status = 'payment_submitted'"),
    orders_new: n("SELECT COUNT(*) AS n FROM orders WHERE status = 'payment_submitted'"),
    products_total: n('SELECT COUNT(*) AS n FROM shop_items'),
    products_in_stock: n("SELECT COUNT(*) AS n FROM shop_items WHERE in_stock = 1 AND approval_status = 'approved'"),
    tours_total: n('SELECT COUNT(*) AS n FROM tours'),
    tours_published: n('SELECT COUNT(*) AS n FROM tours WHERE published = 1'),
    posts_total: n('SELECT COUNT(*) AS n FROM magazine_posts'),
    posts_published: n('SELECT COUNT(*) AS n FROM magazine_posts WHERE published = 1'),
    users_total: n(`SELECT COUNT(*) AS n FROM users WHERE ${COUNTED}`),
    travelers_total: n(`SELECT COUNT(*) AS n FROM users WHERE role = 'traveler' AND ${COUNTED}`),
    merchants_total: n(`SELECT COUNT(*) AS n FROM users WHERE role = 'merchant' AND ${COUNTED}`),
    merchants_pending: n(`SELECT COUNT(*) AS n FROM users WHERE role = 'merchant' AND merchant_status = 'pending' AND ${COUNTED}`),
    unconfirmed_total: n(`SELECT COUNT(*) AS n FROM users WHERE NOT ${COUNTED}`),
    products_pending: n("SELECT COUNT(*) AS n FROM shop_items WHERE approval_status = 'pending'"),
    inquiries_total: n('SELECT COUNT(*) AS n FROM shop_inquiries'),
    inquiries_new: n("SELECT COUNT(*) AS n FROM shop_inquiries WHERE status = 'new'"),
    requests_total: n('SELECT COUNT(*) AS n FROM trip_requests'),
    requests_new: n("SELECT COUNT(*) AS n FROM trip_requests WHERE status = 'new'")
  };
  const recent_inquiries = db.prepare('SELECT * FROM shop_inquiries ORDER BY created_at DESC, id DESC LIMIT 5').all()
    .map(i => ({ ...i, items: JSON.parse(i.items_json) }));
  const recent_users = db.prepare(`SELECT id, full_name, email, role, created_at FROM users WHERE ${COUNTED} ORDER BY created_at DESC, id DESC LIMIT 5`).all();
  res.json({ stats, recent_inquiries, recent_users });
});

// --- SITE SETTINGS (appearance / basic content) ---

// GET /api/admin/settings
router.get('/settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM site_settings').all();
  const settings = Object.fromEntries(rows.map(r => [r.key, r.value]));
  res.json({ settings });
});

// PUT /api/admin/settings  — body is { key: value, key2: value2, ... }
const APPEARANCE_RULES = {
  hero_title: { max: 150 },
  hero_subtitle: { max: 400 },
  accent_color: { max: 7, test: v => /^#[0-9a-fA-F]{6}$/.test(v), message: 'Accent color must look like #d8b24a.' },
  contact_email: { max: 120, test: v => v === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), message: 'Please enter a valid contact email.' },
  contact_phone: { max: 40 },
  delivery_fee_addis: { max: 10, test: v => v === '' || (/^\d+(\.\d{1,2})?$/.test(v) && Number(v) <= 1000000), message: 'Delivery fee must be a number of birr, e.g. 600.' },
  pay_bank_name: { max: 100 },
  pay_account_name: { max: 100 },
  pay_account_number: { max: 60 },
  pay_mobile: { max: 100 },
  pay_instructions: { max: 600 },
  // All bank / mobile-money accounts as a JSON list: [{type:'bank'|'mobile', provider, holder, number}]
  pay_accounts: { max: 6000, test: v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) && a.length <= 12 && a.every(x => x && typeof x === 'object' && ['bank', 'mobile'].includes(x.type) && String(x.provider || '').length <= 100 && String(x.holder || '').length <= 100 && String(x.number || '').length <= 60 && String(x.number || '').trim()); } catch (e) { return false; } }, message: 'Each payment account needs an account or phone number (up to 12 accounts).' },
  // Social media profile links (contact page icons). '' = icon hidden.
  social_tiktok: { max: 500, test: v => v === '' || /^https?:\/\/[^\s]+$/i.test(v), message: 'Social links must start with https://' },
  social_instagram: { max: 500, test: v => v === '' || /^https?:\/\/[^\s]+$/i.test(v), message: 'Social links must start with https://' },
  social_youtube: { max: 500, test: v => v === '' || /^https?:\/\/[^\s]+$/i.test(v), message: 'Social links must start with https://' },
  // Logo pictures: uploaded through /admin/upload, saved here as their /uploads/… address ('' = use the text logo)
  logo_url: { max: 200, test: v => { try { cleanImageUrl(v); return true; } catch (e) { return false; } }, message: 'Invalid logo image.' },
  logo_light_url: { max: 200, test: v => { try { cleanImageUrl(v); return true; } catch (e) { return false; } }, message: 'Invalid logo image.' }
};
const LOGO_KEYS = ['logo_url', 'logo_light_url'];

router.put('/settings', (req, res) => {
  // Only the known appearance settings can be saved here.
  for (const [k, v] of Object.entries(req.body || {})) {
    const rule = APPEARANCE_RULES[k];
    if (!rule) return res.status(400).json({ error: `Unknown setting "${k}".` });
    const text = String(v ?? '');
    if (text.length > rule.max) return res.status(400).json({ error: `${k} is too long (maximum ${rule.max} characters).` });
    if (rule.test && !rule.test(text)) return res.status(400).json({ error: rule.message });
  }
  const upsert = db.prepare(`
    INSERT INTO site_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  const oldLogos = LOGO_KEYS.map(k => (db.prepare('SELECT value FROM site_settings WHERE key = ?').get(k) || {}).value).filter(Boolean);
  const tx = db.transaction((entries) => entries.forEach(([k, v]) => upsert.run(k, String(v))));
  tx(Object.entries(req.body || {}));
  oldLogos.forEach(releaseUploadedFile);   // deletes a replaced logo file unless something still uses it

  const rows = db.prepare('SELECT key, value FROM site_settings').all();
  res.json({ settings: Object.fromEntries(rows.map(r => [r.key, r.value])) });
});

// --- USERS ---

// GET /api/admin/users
router.get('/users', (req, res) => {
  const users = db.prepare('SELECT id, full_name, email, role, business_name, merchant_status, email_verified_at, created_at FROM users ORDER BY created_at DESC, id DESC').all();
  res.json({ users });
});

// PUT /api/admin/users/:id/role  — remove admin access (admin → traveler). Promoting to admin is not allowed.
// Merchant accounts are managed in the Merchants tab and can't be turned into admins.
router.put('/users/:id/role', (req, res) => {
  const { role } = req.body || {};
  // Making new admins from the website is switched off; only removing admin access is allowed.
  if (role !== 'traveler') {
    return res.status(400).json({ error: 'New admins can\'t be created from the website.' });
  }
  if (Number(req.params.id) === req.user.id) {
    return res.status(400).json({ error: "You can't change your own role — ask another admin." });
  }
  const target = db.prepare('SELECT role, email_verified_at FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (role === 'admin' && !target.email_verified_at) {
    return res.status(400).json({ error: "This person hasn't confirmed their email address yet, so they can't be made an admin." });
  }
  if (target.role === 'merchant') {
    return res.status(400).json({ error: 'Merchant accounts can\'t be changed to another role. Ask them to register a separate account.' });
  }
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, req.params.id);
  res.json({ success: true });
});

// GET /api/admin/users/:id/delete-preview — what deleting this account would touch (shown in the confirm box)
router.get('/users/:id/delete-preview', (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT id, full_name, email, role FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const n = (sql) => db.prepare(sql).get(id).n;
  res.json({
    user: u,
    products: n('SELECT COUNT(*) AS n FROM shop_items WHERE merchant_id = ?'),
    orders: n('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?'),
    bookings: n('SELECT COUNT(*) AS n FROM bookings WHERE user_id = ?'),
    requests: n('SELECT COUNT(*) AS n FROM trip_requests WHERE user_id = ?')
  });
});

// DELETE /api/admin/users/:id — remove an account for good.
// The person can no longer log in (their login is checked against the database on every request).
// Kept for your records: their orders, bookings, trip requests and shop inquiries (with the name and
// email they typed), just no longer linked to an account. Removed: an artisan's products, and
// their codes / password-reset links. Admins can't be deleted here: remove their admin access first.
router.delete('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: "You can't delete your own account." });
  const u = db.prepare('SELECT id, role FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  if (u.role === 'admin') return res.status(400).json({ error: 'Remove admin access first, then delete the account.' });
  db.exec('BEGIN');
  try {
    for (const t of ['orders', 'bookings', 'trip_requests', 'shop_inquiries']) {
      db.prepare(`UPDATE ${t} SET user_id = NULL WHERE user_id = ?`).run(id);
    }
    for (const t of ['password_resets', 'phone_codes', 'email_codes', 'email_campaign_recipients']) {
      db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(id);
    }
    const products = db.prepare('DELETE FROM shop_items WHERE merchant_id = ?').run(id).changes;
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    db.exec('COMMIT');
    res.json({ success: true, products_removed: products });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Could not delete the account: ' + err.message });
  }
});

// --- MERCHANTS (verified badge) ---

// GET /api/admin/merchants — every merchant with how many products they have
router.get('/merchants', (req, res) => {
  const merchants = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.business_name, u.location, u.phone, u.phone_verified_at, u.bio,
           u.merchant_status, u.verified_at, u.merchant_note, u.created_at,
           (SELECT COUNT(*) FROM shop_items WHERE merchant_id = u.id) AS products_total,
           (SELECT COUNT(*) FROM shop_items WHERE merchant_id = u.id AND approval_status = 'pending') AS products_pending,
           (SELECT COUNT(*) FROM shop_items WHERE merchant_id = u.id AND approval_status = 'approved') AS products_approved
    FROM users u WHERE u.role = 'merchant' AND u.email_verified_at IS NOT NULL ORDER BY u.created_at DESC, u.id DESC
  `).all();
  res.json({ merchants, phone_sms_check: features.PHONE_SMS_CHECK });
});

// PUT /api/admin/merchants/:id/status — give, refuse or take back the verified badge
// body: { status: 'verified' | 'rejected' | 'pending', note?: "reason" }
router.put('/merchants/:id/status', (req, res) => {
  const { status } = req.body || {};
  const note = String((req.body && req.body.note) || '').trim().slice(0, 300);
  if (!['verified', 'rejected', 'pending'].includes(status)) {
    return res.status(400).json({ error: "status must be 'verified', 'rejected' or 'pending'." });
  }
  if (status === 'rejected' && !note) {
    return res.status(400).json({ error: 'Please give a short reason so the merchant knows why.' });
  }
  if (status === 'verified') {
    // The badge says "we checked this seller", so their phone must be confirmed by SMS first.
    // The admin can override (force_phone) after confirming the number another way, e.g. by calling.
    // (Only when the SMS check is turned on — PHONE_SMS_CHECK=on in .env.)
    const m = db.prepare("SELECT phone_verified_at FROM users WHERE id = ? AND role = 'merchant'").get(req.params.id);
    if (features.PHONE_SMS_CHECK && m && !m.phone_verified_at && !(req.body && req.body.force_phone === true)) {
      return res.status(409).json({ error: "This merchant hasn't confirmed their phone number by SMS yet.", code: 'PHONE_NOT_CONFIRMED' });
    }
  }
  const result = db.prepare(`
    UPDATE users SET merchant_status = ?, verified_at = ?, merchant_note = ?
    WHERE id = ? AND role = 'merchant'
  `).run(status, status === 'verified' ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null, status === 'verified' ? null : (note || null), req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Merchant not found.' });
  res.json({ success: true });
});

// --- PRODUCT REVIEW ---

// PUT /api/admin/products/:id/approval — approve or reject a product
// body: { status: 'approved' | 'rejected' | 'pending', reason?: "..." }  (reason required for 'rejected')
router.put('/products/:id/approval', (req, res) => {
  const { status } = req.body || {};
  const reason = String((req.body && req.body.reason) || '').trim().slice(0, 300);
  if (!['approved', 'rejected', 'pending'].includes(status)) {
    return res.status(400).json({ error: "status must be 'approved', 'rejected' or 'pending'." });
  }
  if (status === 'rejected' && !reason) {
    return res.status(400).json({ error: 'Please give a short reason so the merchant can fix the product.' });
  }
  const result = db.prepare('UPDATE shop_items SET approval_status = ?, rejection_reason = ? WHERE id = ?')
    .run(status, status === 'rejected' ? reason : null, req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Product not found.' });
  res.json({ success: true });
});

// --- SHOP INQUIRIES ---

// GET /api/admin/inquiries
router.get('/inquiries', (req, res) => {
  const inquiries = db.prepare('SELECT * FROM shop_inquiries ORDER BY created_at DESC, id DESC').all()
    .map(i => ({ ...i, items: JSON.parse(i.items_json) }));
  res.json({ inquiries });
});

// PUT /api/admin/inquiries/:id/status
router.put('/inquiries/:id/status', (req, res) => {
  const { status } = req.body;
  if (!['new', 'contacted', 'closed'].includes(status)) {
    return res.status(400).json({ error: "status must be 'new', 'contacted', or 'closed'." });
  }
  const result = db.prepare('UPDATE shop_inquiries SET status = ? WHERE id = ?').run(status, req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Inquiry not found.' });
  res.json({ success: true });
});

module.exports = router;
