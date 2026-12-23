// routes/auth.js
const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { sendMail } = require('../mailer');
const { siteUrl } = require('../siteUrl');
const { normalizePhone } = require('../phone');
const { issueCode } = require('../phoneVerification');
const { issueEmailCode, checkEmailCode } = require('../emailVerification');
const features = require('../features');
const db = require('../db');
const { signToken, requireAuth } = require('../middleware/auth');
const { startSession, listSessions, endSession, endOtherSessions } = require('../sessions');

const router = express.Router();

// What the browser is allowed to know about an account (never the password hash).
const PUBLIC_FIELDS = 'id, full_name, email, role, business_name, location, phone, phone_verified_at, email_verified_at, bio, merchant_status, verified_at, merchant_note';
const getPublicUser = (id) => db.prepare(`SELECT ${PUBLIC_FIELDS} FROM users WHERE id = ?`).get(id);

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const { rejectUnreachableEmail } = require('../emailCheck');
const clip = (v, max) => String(v ?? '').trim().slice(0, max);

// POST /api/auth/signup
// Public sign-up creates only 'traveler' or 'merchant' accounts. 'admin' can never be
// chosen here — admins are created by the seed script or promoted by another admin.
//
// The account is NOT usable straight away: we email a 6-digit code to the address given,
// and the person must type it (POST /verify-email) before they are logged in. This proves
// the email address is real and belongs to them.
router.post('/signup', async (req, res) => {
  const { full_name, email, password } = req.body || {};
  const accountType = req.body && req.body.account_type !== undefined ? req.body.account_type : 'traveler';

  if (!['traveler', 'merchant'].includes(accountType)) {
    return res.status(400).json({ error: "Account type must be 'traveler' or 'merchant'." });
  }
  if (!full_name || !email || !password) {
    return res.status(400).json({ error: 'Full name, email, and password are all required.' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }
  if (!EMAIL_RE.test(String(email))) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  // Stop addresses whose provider doesn't exist or takes no email (e.g. "hmail.com").
  if (await rejectUnreachableEmail(res, String(email).trim())) return;
  const emailLc = String(email).trim().toLowerCase();

  // An account with this email that was never confirmed can be signed up for again
  // (e.g. the person closed the page before typing the code). Its details are replaced.
  // A confirmed account can't be taken over this way.
  const existing = db.prepare('SELECT id, email_verified_at FROM users WHERE email = ?').get(emailLc);
  if (existing && existing.email_verified_at) {
    return res.status(409).json({ error: 'An account with that email already exists. Please log in instead.' });
  }
  const reuseId = existing ? existing.id : null;

  // Travelers may add a phone number if they like (optional, no text-message check).
  let travelerPhone = null;
  if (accountType === 'traveler' && String(req.body.phone || '').trim()) {
    travelerPhone = normalizePhone(req.body.phone);
    if (!travelerPhone) {
      return res.status(400).json({ error: 'That phone number does not look right. Use a format like 0911 234 567 or +251 911 234 567, or leave it empty.' });
    }
  }

  let merchant = {};
  if (accountType === 'merchant') {
    merchant = {
      business_name: clip(req.body.business_name, 80),
      location: clip(req.body.location, 80),
      phone: normalizePhone(req.body.phone),
      bio: clip(req.body.bio, 600)
    };
    if (!merchant.business_name || !merchant.location) {
      return res.status(400).json({ error: 'Merchants need a shop / business name and a location.' });
    }
    if (!String(req.body.phone || '').trim()) {
      return res.status(400).json({ error: 'Merchants must enter a mobile phone number.' });
    }
    if (!merchant.phone) {
      return res.status(400).json({ error: 'Please enter a valid mobile number, for example 0911 234 567 or +251 911 234 567.' });
    }
    if (db.prepare("SELECT id FROM users WHERE phone = ? AND role = 'merchant' AND id != ?").get(merchant.phone, reuseId || 0)) {
      return res.status(409).json({ error: 'That phone number is already used by another account.' });
    }
  }

  const hash = bcrypt.hashSync(password, 10);
  const isMerchant = accountType === 'merchant';
  const values = [
    clip(full_name, 100), hash, accountType,
    isMerchant ? merchant.business_name : null,
    isMerchant ? merchant.location : null,
    isMerchant ? merchant.phone : travelerPhone,
    isMerchant ? merchant.bio : null,
    isMerchant ? 'pending' : null
  ];
  let userId;
  if (reuseId) {
    db.prepare(`
      UPDATE users SET full_name=?, password_hash=?, role=?, business_name=?, location=?, phone=?, bio=?,
        merchant_status=?, verified_at=NULL, merchant_note=NULL, phone_verified_at=NULL
      WHERE id = ? AND email_verified_at IS NULL
    `).run(...values, reuseId);
    userId = reuseId;
  } else {
    userId = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, role, business_name, location, phone, bio, merchant_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(values[0], emailLc, ...values.slice(1)).lastInsertRowid;
  }

  const user = db.prepare('SELECT id, full_name, email, phone FROM users WHERE id = ?').get(userId);
  const sent = await issueEmailCode(user);

  // SMS phone check for merchants — only when turned on in .env (PHONE_SMS_CHECK=on).
  if (isMerchant && features.PHONE_SMS_CHECK) {
    await issueCode(user.id, user.phone);
  }

  res.status(201).json({
    needs_verification: true,
    email: user.email,
    code_sent: sent.ok,
    wait: sent.wait || 0,
    message: sent.ok ? undefined : (sent.wait ? 'We already sent you a code a moment ago. Use that code, or press "Send a new code" when the timer ends.' : sent.error)
  });
});

// POST /api/auth/verify-email  { email, code }
// Checks the 6-digit code. If it's right, the email is confirmed and the person is logged in.
router.post('/verify-email', (req, res) => {
  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  const code = String((req.body && req.body.code) || '').trim();
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Please enter the 6-digit code from the email.' });
  const row = db.prepare('SELECT id, full_name, email, email_verified_at FROM users WHERE email = ?').get(email);
  if (!row) return res.status(400).json({ error: 'That code is not correct.' });
  if (!row.email_verified_at) {
    const r = checkEmailCode(row, code);
    if (!r.ok) return res.status(400).json({ error: r.error });
  }
  const user = getPublicUser(row.id);
  res.json({ token: signToken(user, startSession(user.id, req)), user });
});

// POST /api/auth/resend-email-code  { email }
// Sends a fresh code to an account that hasn't been confirmed yet.
router.post('/resend-email-code', async (req, res) => {
  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  const row = db.prepare('SELECT id, full_name, email, email_verified_at FROM users WHERE email = ?').get(email);
  if (!row) return res.json({ sent: true, wait: 60 }); // same answer as success, so nobody can test which emails exist
  if (row.email_verified_at) return res.json({ already_verified: true });
  const r = await issueEmailCode(row);
  if (!r.ok) return res.status(r.status || 400).json({ error: r.error, wait: r.wait });
  res.json({ sent: true, wait: r.wait });
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
  if (!row || !bcrypt.compareSync(String(password), row.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }

  // Never confirmed their email: send a code (unless one was sent less than a minute ago)
  // and ask for it instead of logging in.
  if (!row.email_verified_at) {
    const r = await issueEmailCode(row);
    return res.status(403).json({
      error: 'Please confirm your email address first. We sent a 6-digit code to ' + row.email + '.',
      code: 'EMAIL_NOT_VERIFIED',
      email: row.email,
      wait: r.wait || 0
    });
  }

  const user = getPublicUser(row.id);
  res.json({ token: signToken(user, startSession(user.id, req)), user });
});

// GET /api/auth/me  — used by pages to check "am I still logged in?"
router.get('/me', requireAuth, (req, res) => {
  const user = getPublicUser(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({ user, features: { phone_sms_check: features.PHONE_SMS_CHECK } });
});

// PUT /api/auth/phone — travelers/admins can add, change or remove their (optional) phone number.
// Merchants manage theirs in Shop Details, because it is part of their verified-shop check.
router.put('/phone', requireAuth, (req, res) => {
  if (req.user.role === 'merchant') {
    return res.status(400).json({ error: 'Merchants change their phone number in Shop Details.' });
  }
  const raw = String((req.body && req.body.phone) || '').trim();
  let phone = null;
  if (raw) {
    phone = normalizePhone(raw);
    if (!phone) return res.status(400).json({ error: 'That phone number does not look right. Use a format like 0911 234 567 or +251 911 234 567, or leave it empty to remove it.' });
  }
  db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(phone, req.user.id);
  res.json({ user: getPublicUser(req.user.id) });
});

// POST /api/auth/change-password — for the logged-in user to change their own password
router.post('/change-password', requireAuth, (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password) {
    return res.status(400).json({ error: 'Current and new password are both required.' });
  }
  if (new_password.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user || !bcrypt.compareSync(current_password, user.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const newHash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, user.id);
  endOtherSessions(user.id, req.sessionId); // every other device must log in with the new password
  res.json({ success: true });
});

// --- WHERE YOU'RE LOGGED IN (account page) -----------------------------------
// GET    /sessions                    the devices this account is logged in on
// POST   /sessions/logout-others      log out every device except this one
// DELETE /sessions/:id                log out one device
// POST   /logout                      log out this device
router.get('/sessions', requireAuth, (req, res) => {
  res.json({ sessions: listSessions(req.user.id, req.sessionId) });
});
router.post('/sessions/logout-others', requireAuth, (req, res) => {
  endOtherSessions(req.user.id, req.sessionId);
  res.json({ success: true });
});
router.delete('/sessions/:id', requireAuth, (req, res) => {
  endSession(req.user.id, String(req.params.id)); // already logged out is fine too
  res.json({ success: true });
});
router.post('/logout', (req, res) => {
  if (req.user) endSession(req.user.id, req.sessionId);
  res.json({ success: true });
});

// --- FORGOT / RESET PASSWORD ------------------------------------------------
// 1. POST /forgot-password {email}  -> emails a single-use link, valid for 1 hour.
//    The answer is always the same, whether or not the email has an account, so the
//    form can't be used to find out who is registered.
// 2. POST /reset-password {token, new_password} -> sets the new password.
const RESET_MINUTES = 60;
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const GENERIC_REPLY = { message: 'If an account exists for that email, a reset link is on its way. Check your inbox (and spam folder).' };

router.post('/forgot-password', async (req, res) => {
  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });

  const user = db.prepare('SELECT id, full_name, email FROM users WHERE email = ?').get(email);
  if (user) {
    try {
      db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(user.id); // only the newest link works
      const token = crypto.randomBytes(32).toString('hex');
      const expires = new Date(Date.now() + RESET_MINUTES * 60 * 1000).toISOString();
      db.prepare('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(user.id, sha256(token), expires);

      const base = siteUrl();
      const link = `${base}/reset-password.html?token=${token}`;
      await sendMail({
        to: user.email,
        subject: 'Reset your EthiopiaTravelers password',
        text: `Hello ${user.full_name},\n\nSomeone asked to reset the password for your EthiopiaTravelers account. Open this link to choose a new one (valid for ${RESET_MINUTES} minutes):\n\n${link}\n\nIf this wasn't you, you can ignore this email — your password stays the same.`,
        html: `<p>Hello ${String(user.full_name).replace(/[<>&"]/g, '')},</p><p>Someone asked to reset the password for your EthiopiaTravelers account. Click the button to choose a new one (valid for ${RESET_MINUTES} minutes):</p><p><a href="${link}" style="background:#d8b24a;color:#111;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;">Choose a new password</a></p><p>If this wasn't you, ignore this email — your password stays the same.</p>`
      });
    } catch (err) {
      console.error('Could not send reset email:', err.message); // still answer generically
    }
  }
  res.json(GENERIC_REPLY);
});

router.post('/reset-password', (req, res) => {
  const { token, new_password } = req.body || {};
  if (!token || typeof token !== 'string') return res.status(400).json({ error: 'This reset link is not valid.' });
  if (!new_password || String(new_password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }
  const row = db.prepare('SELECT id, user_id, expires_at FROM password_resets WHERE token_hash = ?').get(sha256(token));
  if (!row || new Date(row.expires_at) < new Date()) {
    if (row) db.prepare('DELETE FROM password_resets WHERE id = ?').run(row.id);
    return res.status(400).json({ error: 'This reset link has expired or was already used. Please request a new one.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(new_password), 10), row.user_id);
  db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(row.user_id); // link is single-use
  endOtherSessions(row.user_id); // log out every device
  res.json({ success: true });
});

module.exports = router;
