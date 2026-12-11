// middleware/auth.js
const jwt = require('jsonwebtoken');
const db = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
if (process.env.RENDER && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is not set. Add it in Render → Environment before starting the live site.');
}

// Reads the "Authorization: Bearer <token>" header, verifies it, and
// attaches the decoded user info to req.user. If there's no valid token,
// it just moves on with req.user left unset (routes decide if that's ok).
function attachUser(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      // Re-read the account from the database on every request, so a role change,
      // a merchant being verified/rejected, or a deleted account takes effect
      // immediately instead of waiting for the 7-day token to expire.
      const fresh = db.prepare('SELECT id, email, full_name, role, merchant_status FROM users WHERE id = ?').get(decoded.id);
      req.user = fresh || null;
    } catch (err) {
      // invalid/expired token — treat as logged out rather than erroring
      req.user = null;
    }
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

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, full_name: user.full_name, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

module.exports = { attachUser, requireAuth, requireAdmin, requireMerchant, signToken, JWT_SECRET };
