// phoneVerification.js — proves a merchant's phone number is real by texting them a 6-digit code.
//
// Safety rules: the code is stored only as an HMAC hash and is tied to the exact phone number;
// it expires after 10 minutes; 5 wrong guesses cancel it; a new code can be requested once per
// minute and at most 5 times per day per account.
const crypto = require('crypto');
const db = require('./db');
const { JWT_SECRET } = require('./middleware/auth');
const { sendSms } = require('./sms');

const CODE_MINUTES = 10, COOLDOWN_SECONDS = 60, MAX_SENDS_PER_DAY = 5, MAX_ATTEMPTS = 5;
const hashCode = (userId, phone, code) => crypto.createHmac('sha256', JWT_SECRET).update(`${userId}:${phone}:${code}`).digest('hex');

async function issueCode(userId, phone) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const prev = db.prepare('SELECT * FROM phone_codes WHERE user_id = ?').get(userId);
  let sendsToday = 1;
  if (prev) {
    const waited = (now - new Date(prev.sent_at)) / 1000;
    if (waited < COOLDOWN_SECONDS) {
      return { ok: false, status: 429, error: `Please wait ${Math.ceil(COOLDOWN_SECONDS - waited)} seconds before asking for another code.`, wait: Math.ceil(COOLDOWN_SECONDS - waited) };
    }
    if (prev.sends_day === today) {
      if (prev.sends_today >= MAX_SENDS_PER_DAY) return { ok: false, status: 429, error: 'Too many codes requested today. Please try again tomorrow, or contact us.' };
      sendsToday = prev.sends_today + 1;
    }
  }
  const code = String(crypto.randomInt(100000, 1000000));
  db.prepare(`
    INSERT INTO phone_codes (user_id, phone, code_hash, expires_at, attempts, sent_at, sends_day, sends_today)
    VALUES (?, ?, ?, ?, 0, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone, code_hash=excluded.code_hash, expires_at=excluded.expires_at,
      attempts=0, sent_at=excluded.sent_at, sends_day=excluded.sends_day, sends_today=excluded.sends_today
  `).run(userId, phone, hashCode(userId, phone, code), new Date(now.getTime() + CODE_MINUTES * 60000).toISOString(), now.toISOString(), today, sendsToday);
  try {
    await sendSms(phone, `EthiopiaTravelers: your verification code is ${code}. It expires in ${CODE_MINUTES} minutes. Do not share it.`);
  } catch (err) {
    console.error('SMS failed:', err.message);
    return { ok: false, status: 502, error: 'We could not send the text message right now. Please try again in a moment.' };
  }
  return { ok: true, wait: COOLDOWN_SECONDS };
}

function checkCode(userId, phone, code) {
  const row = db.prepare('SELECT * FROM phone_codes WHERE user_id = ?').get(userId);
  if (!row || row.phone !== phone) return { ok: false, error: 'No code was sent to this number yet. Please request a code first.' };
  if (new Date(row.expires_at) < new Date()) return { ok: false, error: 'That code has expired. Please request a new one.' };
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, error: 'Too many wrong tries. Please request a new code.' };
  const given = Buffer.from(hashCode(userId, phone, String(code || '').trim()));
  const real = Buffer.from(row.code_hash);
  if (given.length !== real.length || !crypto.timingSafeEqual(given, real)) {
    db.prepare('UPDATE phone_codes SET attempts = attempts + 1 WHERE user_id = ?').run(userId);
    return { ok: false, error: 'That code is not correct.' };
  }
  db.prepare('DELETE FROM phone_codes WHERE user_id = ?').run(userId);
  db.prepare("UPDATE users SET phone_verified_at = datetime('now') WHERE id = ?").run(userId);
  return { ok: true };
}

module.exports = { issueCode, checkCode };
