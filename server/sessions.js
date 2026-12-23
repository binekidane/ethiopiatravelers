// sessions.js — remembers each device an account is logged in on ("Where you're logged in"
// on the account page), so a device can be logged out from another one.
//
// Every login gets one row in login_sessions, and its login token carries that row's id (sid).
// A token only works while its row is not revoked (logged out).
//
// Logins from before this feature have no sid. They keep working: the first time such a device
// visits, it gets a row whose id is made from its token, and a new token that carries it.
// Rows are marked revoked instead of deleted, so an old token can't bring its row back.
const crypto = require('crypto');
const fs = require('fs');
const db = require('./db');

db.exec(`
  CREATE TABLE IF NOT EXISTS login_sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    device TEXT,                    -- 'phone', 'tablet' or 'computer'
    system TEXT,                    -- e.g. 'iPhone', 'Windows'
    browser TEXT,                   -- e.g. 'Safari'
    country TEXT,                   -- two letters, e.g. 'ET' (worked out from the connection; the IP address is not kept)
    created_at INTEGER NOT NULL,    -- times are in milliseconds
    last_seen_at INTEGER NOT NULL,
    revoked_at INTEGER,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS login_sessions_user ON login_sessions(user_id);
`);
// Logins without a sid made before this moment (in seconds) no longer work for this account.
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'old_logins_end_at')) {
  db.exec('ALTER TABLE users ADD COLUMN old_logins_end_at INTEGER');
}

const YEAR_MS = 365 * 24 * 60 * 60 * 1000; // a login lasts a year without visits
const TOUCH_MS = 5 * 60 * 1000;            // "last used" is saved at most every 5 minutes

// --- Which device and browser ---
function describeDevice(ua) {
  ua = String(ua || '');
  let device = 'computer', system = '';
  if (/iPhone|iPod/.test(ua)) { device = 'phone'; system = 'iPhone'; }
  else if (/iPad/.test(ua)) { device = 'tablet'; system = 'iPad'; }
  else if (/Android/.test(ua)) { device = /Mobile/.test(ua) ? 'phone' : 'tablet'; system = 'Android'; }
  else if (/Windows/.test(ua)) system = 'Windows';
  else if (/CrOS/.test(ua)) system = 'Chromebook';
  else if (/Macintosh|Mac OS X/.test(ua)) system = 'Mac';
  else if (/Linux/.test(ua)) system = 'Linux';
  const browsers = [
    [/Instagram/, 'Instagram'], [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'], [/FBAN|FBAV/, 'Facebook'],
    [/EdgA?\/|EdgiOS\//, 'Edge'], [/OPR\/|OPiOS\/|Opera/, 'Opera'], [/SamsungBrowser\//, 'Samsung Internet'],
    [/Firefox\/|FxiOS\//, 'Firefox'], [/Chrome\/|CriOS\//, 'Chrome'], [/Safari\//, 'Safari']
  ];
  const hit = browsers.find(([re]) => re.test(ua));
  return { device, system, browser: hit ? hit[1] : '' };
}

// --- Which country (approximate) ---
// Looked up in a free database file on this server; nothing is sent to another company.
let geo; // undefined = not opened yet, null = not available
function countryOf(req) {
  try {
    if (geo === undefined) {
      const { Reader } = require('mmdb-lib');
      geo = new Reader(fs.readFileSync(require.resolve('@ip-location-db/geo-whois-asn-country-mmdb/geo-whois-asn-country.mmdb')));
    }
    // Behind the host's proxy, the visitor's own address is in these headers.
    const proxied = req.app.get('trust proxy')
      ? req.get('cf-connecting-ip') || String(req.get('x-forwarded-for') || '').split(',')[0].trim() : '';
    const ip = String(proxied || req.ip || '').replace(/^::ffff:/, '');
    const hit = geo && ip ? geo.get(ip) : null;
    return (hit && hit.country_code) || null;
  } catch (e) {
    if (geo === undefined) { geo = null; console.log('Country lookup is not available: ' + e.message); }
    return null;
  }
}

// --- Creating and checking ---
function insertSession(id, userId, req) {
  const d = describeDevice(req.get('user-agent'));
  const now = Date.now();
  db.prepare('DELETE FROM login_sessions WHERE last_seen_at < ?').run(now - YEAR_MS - 7 * 24 * 60 * 60 * 1000);
  db.prepare(`INSERT OR IGNORE INTO login_sessions (id, user_id, device, system, browser, country, created_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, userId, d.device, d.system, d.browser, countryOf(req), now, now);
}
function startSession(userId, req) {
  const id = crypto.randomBytes(16).toString('hex');
  insertSession(id, userId, req);
  return id;
}

const findSession = (id, userId) => db.prepare('SELECT * FROM login_sessions WHERE id = ? AND user_id = ?').get(id, userId);

// Returns { id, isNew } when this login may be used, or null when it has been logged out.
function checkSession(decoded, token, req) {
  let isNew = false;
  let id = decoded.sid;
  let row;
  if (id) {
    row = findSession(id, decoded.id);
  } else {
    id = 'old-' + crypto.createHash('sha256').update(token).digest('hex').slice(0, 32);
    row = findSession(id, decoded.id);
    if (!row) {
      const { old_logins_end_at: end } = db.prepare('SELECT old_logins_end_at FROM users WHERE id = ?').get(decoded.id);
      if (end && decoded.iat < end) return null;
      insertSession(id, decoded.id, req);
      row = findSession(id, decoded.id);
    }
    isNew = true; // hand this device a token that carries the sid
  }
  if (!row || row.revoked_at) return null;
  if (Date.now() - row.last_seen_at > TOUCH_MS) {
    const d = describeDevice(req.get('user-agent'));
    db.prepare('UPDATE login_sessions SET last_seen_at = ?, device = ?, system = ?, browser = ?, country = COALESCE(?, country) WHERE id = ?')
      .run(Date.now(), d.device, d.system, d.browser, countryOf(req), id);
  }
  return { id, isNew };
}

// --- Listing and logging out ---
function listSessions(userId, currentId) {
  return db.prepare(`SELECT id, device, system, browser, country, last_seen_at FROM login_sessions
    WHERE user_id = ? AND revoked_at IS NULL AND last_seen_at > ? ORDER BY last_seen_at DESC`)
    .all(userId, Date.now() - YEAR_MS)
    .map(s => ({ ...s, current: s.id === currentId }))
    .sort((a, b) => b.current - a.current);
}
function endSession(userId, id) {
  return db.prepare('UPDATE login_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL')
    .run(Date.now(), id, userId).changes > 0;
}
// Logs the account out everywhere, except (if given) the session keepId.
function endOtherSessions(userId, keepId) {
  db.prepare('UPDATE login_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id != ?')
    .run(Date.now(), userId, keepId || '');
  db.prepare('UPDATE users SET old_logins_end_at = ? WHERE id = ?').run(Math.floor(Date.now() / 1000) + 1, userId);
}

module.exports = { startSession, checkSession, listSessions, endSession, endOtherSessions, describeDevice };
