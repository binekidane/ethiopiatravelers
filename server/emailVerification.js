// emailVerification.js — proves an email address is real by emailing a 6-digit code.
//
// Used at sign-up (every new traveler and merchant) and at log-in for anyone who never
// finished confirming. Same safety rules as the SMS codes:
//   - the code is stored only as an HMAC hash, tied to the account and its email address
//   - it expires after 10 minutes, and 5 wrong guesses cancel it
//   - a new code can be requested once a minute, at most 8 times per day per account
// If email isn't set up yet (no SMTP_PASS in .env), the code is printed in the server window.
const crypto = require('crypto');
const db = require('./db');
const { JWT_SECRET } = require('./middleware/auth');
const { sendMail } = require('./mailer');

const CODE_MINUTES = 10, COOLDOWN_SECONDS = 60, MAX_SENDS_PER_DAY = 8, MAX_ATTEMPTS = 5;
const hashCode = (userId, email, code) => crypto.createHmac('sha256', JWT_SECRET).update(`email:${userId}:${email}:${code}`).digest('hex');
const safeName = (v) => String(v || '').replace(/[<>&"]/g, '');

async function issueEmailCode(user) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const prev = db.prepare('SELECT * FROM email_codes WHERE user_id = ?').get(user.id);
  let sendsToday = 1;
  if (prev) {
    const waited = (now - new Date(prev.sent_at)) / 1000;
    if (waited < COOLDOWN_SECONDS) {
      const wait = Math.ceil(COOLDOWN_SECONDS - waited);
      return { ok: false, status: 429, error: `Please wait ${wait} seconds before asking for another code.`, wait };
    }
    if (prev.sends_day === today) {
      if (prev.sends_today >= MAX_SENDS_PER_DAY) return { ok: false, status: 429, error: 'Too many codes requested today. Please try again tomorrow, or contact us.' };
      sendsToday = prev.sends_today + 1;
    }
  }
  const code = String(crypto.randomInt(100000, 1000000));
  db.prepare(`
    INSERT INTO email_codes (user_id, email, code_hash, expires_at, attempts, sent_at, sends_day, sends_today)
    VALUES (?, ?, ?, ?, 0, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET email=excluded.email, code_hash=excluded.code_hash, expires_at=excluded.expires_at,
      attempts=0, sent_at=excluded.sent_at, sends_day=excluded.sends_day, sends_today=excluded.sends_today
  `).run(user.id, user.email, hashCode(user.id, user.email, code), new Date(now.getTime() + CODE_MINUTES * 60000).toISOString(), now.toISOString(), today, sendsToday);
  try {
    await sendMail({
      to: user.email,
      subject: `${code} is your EthiopiaTravelers code`,
      text: `Hello ${user.full_name},\n\nYour EthiopiaTravelers confirmation code is: ${code}\n\nType it on the website to confirm your email address. It expires in ${CODE_MINUTES} minutes.\n\nIf you didn't create an account, you can ignore this email.`,
      html: `<p>Hello ${safeName(user.full_name)},</p><p>Your EthiopiaTravelers confirmation code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:12px 0;">${code}</p><p>Type it on the website to confirm your email address. It expires in ${CODE_MINUTES} minutes.</p><p style="color:#777;">If you didn't create an account, you can ignore this email.</p>`
    });
  } catch (err) {
    console.error('Could not send confirmation email:', err.message);
    return { ok: false, status: 502, error: 'We could not send the email right now. Please try again in a moment.' };
  }
  return { ok: true, wait: COOLDOWN_SECONDS };
}

function checkEmailCode(user, code) {
  const row = db.prepare('SELECT * FROM email_codes WHERE user_id = ?').get(user.id);
  if (!row || row.email !== user.email) return { ok: false, error: 'No code was sent yet. Please press "Send a new code".' };
  if (new Date(row.expires_at) < new Date()) return { ok: false, error: 'That code has expired. Please press "Send a new code".' };
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, error: 'Too many wrong tries. Please press "Send a new code".' };
  const given = Buffer.from(hashCode(user.id, user.email, String(code || '').trim()));
  const real = Buffer.from(row.code_hash);
  if (given.length !== real.length || !crypto.timingSafeEqual(given, real)) {
    db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE user_id = ?').run(user.id);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    return { ok: false, error: left > 0 ? `That code is not correct. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That code is not correct. Please press "Send a new code".' };
  }
  db.prepare('DELETE FROM email_codes WHERE user_id = ?').run(user.id);
  db.prepare("UPDATE users SET email_verified_at = datetime('now') WHERE id = ?").run(user.id);
  return { ok: true };
}

module.exports = { issueEmailCode, checkEmailCode };
