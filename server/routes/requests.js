// routes/requests.js — trip requests sent from the Contact page form.
//
//   POST /api/requests                    public: save a request (and email it to the company inbox)
//   GET  /api/admin/requests              admin:  every request, newest first        (adminRouter)
//   PUT  /api/admin/requests/:id/status   admin:  'new' | 'replied' | 'done'        (adminRouter)
//
// The email goes to NOTIFY_EMAIL in .env, or to SMTP_USER (the company Gmail) if that isn't set.
// If email isn't set up yet, the request is still saved — you see it in Admin → Trip Requests.
const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { sendMail } = require('../mailer');
const { rejectUnreachableEmail } = require('../emailCheck');

db.exec(`CREATE TABLE IF NOT EXISTS trip_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  tour_slug TEXT,
  tour_title TEXT,
  travelers INTEGER,
  dates TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const STATUSES = ['new', 'replied', 'done'];
const clip = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const safe = (v) => String(v || '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

const router = express.Router();

router.post('/', async (req, res) => {
  const b = req.body || {};
  // Logged-in people send with their account's name and email.
  const account = req.user ? db.prepare('SELECT id, full_name, email FROM users WHERE id = ?').get(req.user.id) : null;
  const name = clip(account ? account.full_name : b.name, 100);
  const email = clip(account ? account.email : b.email, 160).toLowerCase();
  const phone = clip(b.phone, 30);
  const message = clip(b.message, 3000);
  const dates = clip(b.dates, 120);
  const travelers = Math.min(Math.max(parseInt(b.travelers, 10) || 1, 1), 200);
  if (!name || !email) return res.status(400).json({ error: 'Please fill in your name and email.' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (!account && await rejectUnreachableEmail(res, email)) return;
  if (phone && !/^[+\d][\d\s()-]{5,}$/.test(phone)) return res.status(400).json({ error: 'That phone number does not look right.' });

  // Look the tour up so the admin sees its real name.
  let tourSlug = clip(b.tour, 80), tourTitle = 'Not sure yet';
  if (tourSlug && tourSlug !== 'notsure') {
    const t = db.prepare('SELECT title FROM tours WHERE slug = ?').get(tourSlug);
    tourTitle = t ? t.title : clip(b.tour_title || tourSlug, 120);
  } else tourSlug = null;

  const id = db.prepare(`
    INSERT INTO trip_requests (user_id, name, email, phone, tour_slug, tour_title, travelers, dates, message)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(account ? account.id : null, name, email, phone || null, tourSlug, tourTitle, travelers, dates || null, message || null).lastInsertRowid;

  // Email the company inbox (doesn't block the reply if it fails).
  const to = process.env.NOTIFY_EMAIL || process.env.SMTP_USER || 'the company inbox';
  {
    const lines = [
      ['Name', name], ['Email', email], ['Phone', phone || '—'], ['Tour', tourTitle],
      ['Travelers', String(travelers)], ['Dates', dates || '—'], ['Message', message || '—']
    ];
    sendMail({
      to,
      subject: `New trip request from ${name} — ${tourTitle}`,
      text: `New trip request (#${id}) from the website:\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nReply to this email to answer ${name} directly. It is also in Admin → Trip Requests.`,
      html: `<p><strong>New trip request (#${id})</strong> from the website:</p><table cellpadding="4">${lines.map(([k, v]) => `<tr><td style="color:#777;vertical-align:top">${k}</td><td>${safe(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table><p>Reply to this email to answer ${safe(name)} directly. It is also in Admin → Trip Requests.</p>`,
      replyTo: email
    }).catch(err => console.error('Could not email trip request:', err.message));
  }

  res.status(201).json({ success: true, id });
});

const adminRouter = express.Router();     // mounted under /api/admin
adminRouter.get('/requests', requireAdmin, (req, res) => {
  res.json({ requests: db.prepare('SELECT * FROM trip_requests ORDER BY created_at DESC, id DESC').all() });
});
adminRouter.put('/requests/:id/status', requireAdmin, (req, res) => {
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: "status must be 'new', 'replied' or 'done'." });
  const r = db.prepare('UPDATE trip_requests SET status = ? WHERE id = ?').run(status, req.params.id);
  if (r.changes === 0) return res.status(404).json({ error: 'Request not found.' });
  res.json({ success: true });
});

module.exports = { router, adminRouter };
