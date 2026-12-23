// middleware/auth.js
const jwt = require('jsonwebtoken');
const db = require('../db');
const { checkSession } = require('../sessions');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
if (process.env.RENDER && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is not set. Add it in Render → Environment before starting the live site.');
}

// Reads the "Authorization: Bearer <token>" header, verifies it, and
// attaches the decoded user info to req.user. If there's no valid token,
// it just moves on with req.user left unset (routes decide if that's ok).
const RENEW_AFTER_S = 24 * 60 * 60; // renew logins older than one day

function attachUser(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    let decoded = null;
    try { decoded = jwt.verify(token, JWT_SECRET); } catch (err) { /* invalid or expired */ }
    if (decoded) {
      // Re-read the account from the database on every request, so a role change,
      // a merchant being verified/rejected, or a deleted account takes effect
      // immediately instead of waiting for the token to expire.
      const fresh = db.prepare('SELECT id, email, full_name, role, merchant_status FROM users WHERE id = ?').get(decoded.id);
      // The device may have been logged out from another one (see sessions.js).
      const session = fresh ? checkSession(decoded, token, req) : null;
      req.user = session ? fresh : null;
      req.sessionId = session ? session.id : null;
      // Stay logged in: once a login is more than a day old, hand the browser a fresh one
      // (good for another year). api-client.js saves it. So people are only logged out
      // when they press Log Out, or after a whole year without visiting.
      if (session && (session.isNew || (decoded.iat && Date.now() / 1000 - decoded.iat > RENEW_AFTER_S))) {
        res.setHeader('X-Refreshed-Token', signToken(fresh, session.id));
      }
    }
    // Tell the browser its login no longer works, so api-client.js can clear it.
    if (!req.user) res.setHeader('X-Login-Ended', '1');
  }
  next();
}

// Use on routes that require ANY logged-in user
function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  next();
}

// Use on routes that require an admin account
function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
  next();
}

// Use on routes that require a merchant account (pending, verified or rejected —
// routes decide what each status may do).
function requireMerchant(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  if (req.user.role !== 'merchant') return res.status(403).json({ error: 'Merchant accounts only.' });
  next();
}

// sid = the login_sessions row this login belongs to (see sessions.js)
function signToken(user, sid) {
  return jwt.sign(
    { id: user.id, email: user.email, full_name: user.full_name, role: user.role, sid },
    JWT_SECRET,
    { expiresIn: '365d' }
  );
}

module.exports = { attachUser, requireAuth, requireAdmin, requireMerchant, signToken, JWT_SECRET };
