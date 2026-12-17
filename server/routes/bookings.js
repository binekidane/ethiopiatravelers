// routes/bookings.js
// Booking + paying for a scheduled group trip (a tour with a date and prices, e.g. "12–13 December, Br 8,000 per person,
// Br 14,000 per couple"). Same payment steps as shop orders — bank transfer / mobile money, then the customer uploads the
// receipt and the admin confirms — but nothing is delivered. The trip disappears from the Tours page after its last day.
//
//   Public  POST /api/bookings                 book (pending payment)
//           GET  /api/bookings/:code?email=    look a booking up
//           POST /api/bookings/:code/payment   transaction number      POST /api/bookings/:code/receipt?email=  receipt photo
//   Admin   GET  /api/admin/bookings           PUT /api/admin/bookings/:id/status
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { rejectUnreachableEmail } = require('../emailCheck');
const { handleUpload, releaseUploadedFile } = require('../middleware/upload');

db.exec(`CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  user_id INTEGER,
  tour_id INTEGER NOT NULL,
  tour_title TEXT NOT NULL, trip_start TEXT NOT NULL, trip_end TEXT,
  name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, notes TEXT,
  singles INTEGER NOT NULL DEFAULT 0, couples INTEGER NOT NULL DEFAULT 0,
  price_single REAL, price_couple REAL,
  total_etb REAL NOT NULL,
  payment_ref TEXT, receipt_url TEXT,
  status TEXT NOT NULL DEFAULT 'awaiting_payment',   -- awaiting_payment | payment_submitted | paid | rejected | cancelled
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT
)`);
db.exec('CREATE INDEX IF NOT EXISTS idx_bookings_tour ON bookings(tour_id)');
if (!db.prepare('PRAGMA table_info(bookings)').all().some(c => c.name === 'payment_at')) db.exec('ALTER TABLE bookings ADD COLUMN payment_at TEXT');   // when the customer last sent a receipt / reference

const STATUSES = ['awaiting_payment', 'payment_submitted', 'paid', 'rejected', 'cancelled'];
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const out = (b) => ({ ...b, people: b.singles + 2 * b.couples });

const router = express.Router();
const limiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many bookings from this connection. Please try again later.' } });

router.post('/', limiter, async (req, res) => {
  const b = req.body || {};
  const name = clip(b.name, 100), email = clip(b.email, 120).toLowerCase(), phone = clip(b.phone, 30), notes = clip(b.notes, 500);
  const singles = Number(b.singles) || 0, couples = Number(b.couples) || 0;
  if (!name || !email || !phone) return res.status(400).json({ error: 'Please fill in your name, email and phone number.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (await rejectUnreachableEmail(res, email)) return;
  if (!/^\+?[\d\s\-()]{7,22}$/.test(phone)) return res.status(400).json({ error: 'Please enter a valid phone number.' });
  if (![singles, couples].every(n => Number.isInteger(n) && n >= 0 && n <= 30) || singles + couples < 1) return res.status(400).json({ error: 'Choose how many people are coming.' });

  db.exec('BEGIN IMMEDIATE');
  try {
    const t = db.prepare("SELECT * FROM tours WHERE id = ? AND published = 1 AND trip_start IS NOT NULL AND booking_closed = 0 AND COALESCE(trip_end, trip_start) >= date('now', '+3 hours')").get(Number(b.tour_id));
    if (!t) throw Object.assign(new Error('Booking for this trip is closed.'), { code: 409 });
    if (singles > 0 && t.price_single == null) throw Object.assign(new Error('This trip is only sold per couple.'), { code: 409 });
    if (couples > 0 && t.price_couple == null) throw Object.assign(new Error('This trip is only sold per person.'), { code: 409 });
    const people = singles + 2 * couples;
    const total = Math.round((singles * (t.price_single || 0) + couples * (t.price_couple || 0)) * 100) / 100;
    const r = db.prepare(`INSERT INTO bookings (user_id, tour_id, tour_title, trip_start, trip_end, name, email, phone, notes, singles, couples, price_single, price_couple, total_etb)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(req.user ? req.user.id : null, t.id, t.title, t.trip_start, t.trip_end, name, email, phone, notes, singles, couples, t.price_single, t.price_couple, total);
    db.prepare('UPDATE bookings SET code = ? WHERE id = ?').run('TR-' + (10000 + Number(r.lastInsertRowid)), r.lastInsertRowid);
    db.exec('COMMIT');
    res.status(201).json({ booking: out(db.prepare('SELECT * FROM bookings WHERE id = ?').get(r.lastInsertRowid)) });
  } catch (e) {
    db.exec('ROLLBACK');
    if (e.code === 409) return res.status(409).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Could not make the booking. Please try again.' });
  }
});

function find(req) {
  const b = db.prepare('SELECT * FROM bookings WHERE code = ?').get(String(req.params.code || '').toUpperCase());
  const email = clip((req.query && req.query.email) || (req.body && req.body.email), 120).toLowerCase();
  return b && email && b.email === email ? b : null;
}
const NOT_FOUND = { error: 'Booking not found. Check the booking number and email.' };
router.get('/:code', (req, res) => { const b = find(req); return b ? res.json({ booking: out(b) }) : res.status(404).json(NOT_FOUND); });
router.post('/:code/payment', (req, res) => {
  const b = find(req);
  if (!b) return res.status(404).json(NOT_FOUND);
  if (!['awaiting_payment', 'payment_submitted'].includes(b.status)) return res.status(400).json({ error: 'This booking no longer needs a payment reference.' });
  const ref = clip(req.body && req.body.reference, 120);
  if (ref.length < 3) return res.status(400).json({ error: 'Please enter the transaction number from your bank or mobile-money receipt.' });
  db.prepare("UPDATE bookings SET payment_ref = ?, payment_at = datetime('now'), status = 'payment_submitted' WHERE id = ?").run(ref, b.id);
  res.json({ booking: out(db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id)) });
});
const receiptLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many uploads. Please try again later.' } });
router.post('/:code/receipt', receiptLimiter, (req, res, next) => {
  const b = find(req);
  if (!b) return res.status(404).json(NOT_FOUND);
  if (!['awaiting_payment', 'payment_submitted'].includes(b.status)) return res.status(400).json({ error: 'This booking no longer needs a receipt.' });
  req.booking = b; next();
}, handleUpload, (req, res) => {
  const b = req.booking, url = '/uploads/' + req.file.filename;
  db.prepare("UPDATE bookings SET receipt_url = ?, payment_at = datetime('now'), status = 'payment_submitted' WHERE id = ?").run(url, b.id);
  if (b.receipt_url) releaseUploadedFile(b.receipt_url);
  res.json({ booking: out(db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id)) });
});

const adminRouter = express.Router();
adminRouter.get('/bookings', requireAdmin, (req, res) => res.json({ bookings: db.prepare('SELECT * FROM bookings ORDER BY id DESC').all().map(out) }));
adminRouter.put('/bookings/:id/status', requireAdmin, (req, res) => {
  const status = req.body && req.body.status;
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Unknown status.' });
  const b = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  if (b.status === 'rejected' && status !== 'rejected') return res.status(400).json({ error: 'A rejected booking cannot be reopened. Ask the customer to book again with a genuine payment.' });
  if (b.status === 'cancelled' && status !== 'cancelled') return res.status(400).json({ error: 'A cancelled booking cannot be reopened — the places were released. Ask the customer to book again.' });
  db.prepare("UPDATE bookings SET status = ?, paid_at = CASE WHEN ? THEN datetime('now') ELSE paid_at END WHERE id = ?").run(status, status === 'paid' && !b.paid_at ? 1 : 0, b.id);
  res.json({ booking: out(db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id)) });
});

module.exports = { router, adminRouter };
