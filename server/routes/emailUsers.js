// routes/emailUsers.js — Admin → Email Users: send one invitation or news email to many users.
//
//   GET  /api/admin/email/summary       how many people can be emailed, today's limit, past emails
//   POST /api/admin/email/test          send the email only to the admin who is logged in
//   POST /api/admin/email/send          send it to everyone in the chosen group
//   POST /api/admin/email/:id/continue  keep sending one that stopped (daily limit or a restart)
//
// test and send take a form with the fields below and, optionally, a "poster" image
// (JPG, PNG or GIF, up to 3 MB). The poster is shown at the top of the email, inside it.
//
// Who gets it: accounts with a confirmed email that have not unsubscribed. Admins are not included.
// Emails go out one at a time with a short pause, and at most DAILY_EMAIL_LIMIT in 24 hours
// (default 400), so Gmail does not block the account and sign-up codes keep working.
// Each email has an Unsubscribe link (see unsubscribe.js).
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { UPLOAD_DIR } = require('../middleware/upload');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { sendMail, sendGroupMail, isConfigured } = require('../mailer');
const { withUnsubscribe } = require('../unsubscribe');
const { siteUrl } = require('../siteUrl');

const router = express.Router();
router.use('/email', requireAdmin);

const DAILY_LIMIT = Math.max(1, Number(process.env.DAILY_EMAIL_LIMIT) || 400);
const PAUSE_MS = Math.max(0, Number(process.env.EMAIL_PAUSE_MS ?? 1500));
const AUDIENCES = { all: "role IN ('traveler', 'merchant')", traveler: "role = 'traveler'", merchant: "role = 'merchant'" };

// --- Poster image ----------------------------------------------------------------
// JPG, PNG and GIF only: they show in every email app (WEBP does not show in Outlook).
const POSTER_MAX = 3 * 1024 * 1024;
const POSTER_TYPES = [
  { ext: '.jpg', mime: 'image/jpeg', test: b => b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF },
  { ext: '.png', mime: 'image/png', test: b => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) },
  { ext: '.gif', mime: 'image/gif', test: b => b.slice(0, 4).toString('latin1') === 'GIF8' }
];
const posterUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: POSTER_MAX, files: 1 } }).single('poster');

function readPoster(req, res, next) {
  posterUpload(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'The poster is too big. Use an image under 3 MB.' : 'The poster could not be uploaded.' });
    if (req.file) {
      const type = POSTER_TYPES.find(t => t.test(req.file.buffer));
      if (!type) return res.status(400).json({ error: 'The poster must be a JPG, PNG or GIF image.' });
      req.poster = { buffer: req.file.buffer, type };
    }
    next();
  });
}

function savePoster(poster) {
  const name = 'poster-' + crypto.randomBytes(12).toString('hex') + poster.type.ext;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_DIR, name), poster.buffer);
  return name;
}

// The poster goes inside the email as an attachment marked "inline", so it shows
// even before the website is live and without the person clicking "show images".
function posterAttachment(fileName) {
  if (!fileName || !/^poster-[a-f0-9]+\.(jpg|png|gif)$/.test(fileName)) return null;
  const file = path.join(UPLOAD_DIR, fileName);
  if (!fs.existsSync(file)) return null;
  return { filename: 'poster' + path.extname(fileName), path: file, cid: 'poster@ethiopiatravelers' };
}

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (v, max) => String(v ?? '').trim().slice(0, max);

function recipientsSql(audience) {
  return `SELECT id, full_name, email FROM users
          WHERE ${AUDIENCES[audience]} AND email_verified_at IS NOT NULL AND email_opt_out_at IS NULL`;
}

function sentLast24h() {
  return db.prepare("SELECT COUNT(*) AS n FROM email_campaign_recipients WHERE status = 'sent' AND sent_at > datetime('now', '-1 day')").get().n;
}

// Turns a relative link like "tours.html" into a full one on the live site.
function fullUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return `${siteUrl()}/${url.replace(/^\/+/, '')}`;
}

function buildEmail(c, user) {
  const name = String(user.full_name || '').trim().split(/\s+/)[0] || 'there';
  const greetText = c.greet ? `Hello ${name},\n\n` : '';
  const link = fullUrl(c.button_url);
  const text = greetText + (c.message || '(See the poster in this email.)') + (link ? `\n\n${c.button_text || 'Open'}: ${link}` : '');
  const poster = posterAttachment(c.poster);
  const posterImg = poster
    ? (link ? `<a href="${esc(link)}">` : '') + `<img src="cid:${poster.cid}" alt="${esc(c.subject)}" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:8px;margin:0 0 18px">` + (link ? '</a>' : '')
    : '';
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#222;max-width:560px">
    ${posterImg}
    ${c.greet ? `<p>Hello ${esc(name)},</p>` : ''}
    ${(c.message ? esc(c.message).split(/\n{2,}/) : []).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('')}
    ${link ? `<p style="margin:24px 0"><a href="${esc(link)}" style="background:#0F5132;color:#fff;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:bold">${esc(c.button_text || 'Open')}</a></p>` : ''}
    <p style="color:#555">— EthiopiaTravelers<br><a href="${esc(siteUrl())}" style="color:#0F5132">${esc(siteUrl().replace(/^https?:\/\//, ''))}</a></p></div>`;
  return { subject: c.subject, text, html, attachments: poster ? [poster] : undefined };
}

function readForm(body) {
  const b = body || {};
  const c = {
    subject: clip(b.subject, 150),
    message: clip(b.message, 5000),
    button_text: clip(b.button_text, 60) || null,
    button_url: clip(b.button_url, 500) || null,
    greet: b.greet === false ? 0 : 1,
    audience: AUDIENCES[b.audience] ? b.audience : 'all'
  };
  if (b.greet === 'false' || b.greet === '0') c.greet = 0;   // sent as text from a form
  if (!c.subject) return { error: 'Write a subject.' };
  if (!c.message && !b.has_poster) return { error: 'Write a message or add a poster.' };
  if (c.button_url && /^(javascript|data):/i.test(c.button_url)) return { error: 'That button link is not allowed.' };
  if (c.button_url && !c.button_text) c.button_text = 'Visit our website';
  return { c };
}

function progress(id) {
  const rows = db.prepare('SELECT status, COUNT(*) AS n FROM email_campaign_recipients WHERE campaign_id = ? GROUP BY status').all(id);
  const p = { waiting: 0, sent: 0, failed: 0, skipped: 0 };
  rows.forEach(r => { p[r.status] = r.n; });
  p.total = p.waiting + p.sent + p.failed + p.skipped;
  return p;
}

// --- Sending, in the background -------------------------------------------------
let running = null;            // id of the email being sent right now (one at a time)
let stopReason = {};           // campaign id -> why it stopped early

async function runCampaign(id) {
  if (running) return;
  running = id;
  delete stopReason[id];
  try {
    const c = db.prepare('SELECT * FROM email_campaigns WHERE id = ?').get(id);
    const next = db.prepare(`SELECT u.id, u.full_name, u.email FROM email_campaign_recipients r
                             JOIN users u ON u.id = r.user_id
                             WHERE r.campaign_id = ? AND r.status = 'waiting' LIMIT 1`);
    const mark = db.prepare("UPDATE email_campaign_recipients SET status = ?, sent_at = datetime('now') WHERE campaign_id = ? AND user_id = ?");
    let failsInRow = 0;
    for (;;) {
      const user = next.get(id);
      if (!user) break;
      if (sentLast24h() >= DAILY_LIMIT) { stopReason[id] = 'limit'; break; }
      try {
        const r = await sendGroupMail(user, buildEmail(c, user));
        mark.run(r.skipped ? 'skipped' : 'sent', id, user.id);
        failsInRow = 0;
      } catch (err) {
        console.error(`Email to ${user.email} failed:`, err.message);
        mark.run('failed', id, user.id);
        if (++failsInRow >= 5) { stopReason[id] = 'errors'; break; }   // e.g. Gmail blocked the account
      }
      if (PAUSE_MS) await new Promise(r => setTimeout(r, PAUSE_MS));
    }
  } finally {
    running = null;
  }
}

// --- Routes -----------------------------------------------------------------------
router.get('/email/summary', (req, res) => {
  const count = (a) => db.prepare(`SELECT COUNT(*) AS n FROM (${recipientsSql(a)})`).get().n;
  const campaigns = db.prepare('SELECT id, subject, audience, poster IS NOT NULL AS has_poster, created_at FROM email_campaigns ORDER BY id DESC LIMIT 20').all()
    .map(c => ({ ...c, ...progress(c.id), running: running === c.id, stopped: stopReason[c.id] || null }));
  const sent = sentLast24h();
  res.json({
    counts: { all: count('all'), traveler: count('traveler'), merchant: count('merchant') },
    unsubscribed: db.prepare("SELECT COUNT(*) AS n FROM users WHERE email_opt_out_at IS NOT NULL AND role != 'admin'").get().n,
    daily_limit: DAILY_LIMIT,
    sent_last_24h: sent,
    left_today: Math.max(0, DAILY_LIMIT - sent),
    mail_configured: isConfigured(),
    site_url: siteUrl(),
    busy: !!running,
    campaigns
  });
});

router.post('/email/test', readPoster, async (req, res) => {
  const { c, error } = readForm({ ...req.body, has_poster: !!req.poster });
  if (error) return res.status(400).json({ error });
  const me = db.prepare('SELECT id, full_name, email FROM users WHERE id = ?').get(req.user.id);
  let posterName = null;
  try {
    if (req.poster) { posterName = savePoster(req.poster); c.poster = posterName; }
    const mail = buildEmail(c, me);
    const r = await sendMail({ to: me.email, subject: '[Test] ' + mail.subject, attachments: mail.attachments, ...withUnsubscribe(me.id, mail) });
    res.json({ message: r.sent ? `Test sent to ${me.email}. Check your inbox.` : 'Email is not set up on this server (SMTP_PASS is empty), so the test was printed in the server window instead.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Gmail did not accept the email: ' + err.message });
  } finally {
    if (posterName) fs.unlink(path.join(UPLOAD_DIR, posterName), () => {});   // test posters are not kept
  }
});

router.post('/email/send', readPoster, (req, res) => {
  const { c, error } = readForm({ ...req.body, has_poster: !!req.poster });
  if (error) return res.status(400).json({ error });
  if (running) return res.status(409).json({ error: 'Another email is still being sent. Wait until it finishes.' });
  const users = db.prepare(recipientsSql(c.audience)).all();
  if (!users.length) return res.status(400).json({ error: 'Nobody in that group can be emailed yet.' });
  c.poster = req.poster ? savePoster(req.poster) : null;
  const id = db.transaction(() => {
    const r = db.prepare('INSERT INTO email_campaigns (subject, message, button_text, button_url, greet, audience, poster) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(c.subject, c.message, c.button_text, c.button_url, c.greet, c.audience, c.poster);
    const add = db.prepare('INSERT INTO email_campaign_recipients (campaign_id, user_id) VALUES (?, ?)');
    users.forEach(u => add.run(r.lastInsertRowid, u.id));
    return Number(r.lastInsertRowid);
  })();
  runCampaign(id);
  const left = Math.max(0, DAILY_LIMIT - sentLast24h());
  res.json({ id, total: users.length,
    message: users.length > left
      ? `Sending to ${users.length} people. Only ${left} can go out today; press Continue tomorrow for the rest.`
      : `Sending to ${users.length} people. You can leave this page — it keeps going.` });
});

router.post('/email/:id/continue', (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT id FROM email_campaigns WHERE id = ?').get(id)) return res.status(404).json({ error: 'Email not found.' });
  if (running) return res.status(409).json({ error: 'Another email is still being sent. Wait until it finishes.' });
  if (!progress(id).waiting) return res.json({ message: 'Everyone has already been emailed.' });
  if (sentLast24h() >= DAILY_LIMIT) return res.status(429).json({ error: `Today's limit of ${DAILY_LIMIT} emails is used up. Try again tomorrow.` });
  runCampaign(id);
  res.json({ message: 'Sending again.' });
});

module.exports = router;
