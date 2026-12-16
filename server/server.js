// server.js
// Entry point for the EthiopiaTravelers API.
//
// Run it with:  npm start   (or: node server.js)
// It listens on PORT (default 4000) and exposes:
//
//   POST /api/auth/signup
//   POST /api/auth/login
//   POST /api/auth/verify-email, POST /api/auth/resend-email-code   (6-digit email code)
//   GET  /api/auth/me
//
//   GET  /api/shop
//   GET  /api/shop/:id
//   POST /api/shop/inquire/submit
//   (admin) POST/PUT/DELETE /api/shop/:id
//
//   GET  /api/tours
//   (admin) POST/PUT/DELETE /api/tours/:id
//
//   GET  /api/magazine
//   GET  /api/magazine/:id
//   (admin) POST/PUT/DELETE /api/magazine/:id
//
//   GET  /api/settings                 (public, read-only)
//   (admin) GET/PUT /api/admin/settings
//   (admin) GET /api/admin/users, PUT /api/admin/users/:id/role
//   (admin) GET /api/admin/merchants, PUT /api/admin/merchants/:id/status   (verified badge)
//   (admin) PUT /api/admin/products/:id/approval                          (product review)
//   (merchant) GET/POST/PUT/DELETE /api/merchant/products, PUT /api/merchant/profile, POST /api/merchant/upload
//   (admin) GET /api/admin/inquiries, PUT /api/admin/inquiries/:id/status
//   GET/POST /api/unsubscribe          (Unsubscribe link in invitation/news emails)
//   (admin) /api/admin/email/...       Email Users tab (see routes/emailUsers.js)

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { attachUser } = require('./middleware/auth');
const { UPLOAD_DIR } = require('./middleware/upload');

const authRoutes = require('./routes/auth');
const shopRoutes = require('./routes/shop');
const toursRoutes = require('./routes/tours');
const magazineRoutes = require('./routes/magazine');
const adminRoutes = require('./routes/admin');
const merchantRoutes = require('./routes/merchant');
const settingsRoutes = require('./routes/settings');
const pagesRoutes = require('./routes/pages');
const ordersRoutes = require('./routes/orders');
const bookingsRoutes = require('./routes/bookings');
const requestsRoutes = require('./routes/requests');
const backupRoutes = require('./routes/backup');
const unsubscribeRoutes = require('./routes/unsubscribe');
const emailUsersRoutes = require('./routes/emailUsers');

const path = require('path');
const fs = require('fs');

const app = express();

// On Render (and most hosts) visitors reach the app through a proxy; this lets the
// rate limits see each visitor's real address instead of the proxy's.
if (process.env.RENDER || process.env.TRUST_PROXY) app.set('trust proxy', 1);

// CORS: only allow requests from your actual site's origin(s), not from
// anywhere on the internet. Set ALLOWED_ORIGINS in .env once you know your
// real domain, e.g.  ALLOWED_ORIGINS=https://ethiopiatravelers.com
// Comma-separate multiple origins if needed (e.g. www + non-www).
// If ALLOWED_ORIGINS isn't set at all, we fall back to allowing anything —
// convenient for local development, but you should set it before launch.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: allowedOrigins.length > 0
    ? function (origin, callback) {
        // requests with no origin (curl, server-to-server, some mobile apps) are allowed
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        callback(new Error('Not allowed by CORS'));
      }
    : true // no ALLOWED_ORIGINS configured -> allow all (local dev convenience)
}));
// Standard security headers. crossOriginResourcePolicy is relaxed so the website
// (served from a different address than the API) is allowed to display the
// uploaded photos.
// contentSecurityPolicy is off because the pages use inline scripts, Google Fonts and
// YouTube/Vimeo embeds; the other protective headers stay on.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));

// Uploaded photos are publicly viewable. Filenames are random + unique, so they
// can be cached by browsers for a long time.
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d' }));
app.use(express.json());
app.use(attachUser); // decodes the JWT (if any) into req.user for every request

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// Rate-limit login/signup so someone can't hammer the endpoint guessing
// passwords or spamming fake accounts. 20 attempts per 15 minutes per IP.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/signup', authLimiter);
// Password-reset endpoints get a tighter limit so nobody can use them to spam an inbox.
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  message: { error: 'Too many reset attempts. Please wait a few minutes and try again.' },
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api/auth/forgot-password', resetLimiter);
app.use('/api/auth/reset-password', resetLimiter);
// Email confirmation codes: enough tries for typos, too few to guess a 6-digit code.
const codeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api/auth/verify-email', codeLimiter);
app.use('/api/auth/resend-email-code', codeLimiter);
// Contact-page trip requests: plenty for real visitors, too few for a spam bot.
const requestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { error: 'Too many requests sent. Please wait a while, or email us directly.' },
  standardHeaders: true,
  legacyHeaders: false
});
app.post('/api/requests', requestLimiter);

app.use('/api/auth', authRoutes);
app.use('/api/shop', shopRoutes);
app.use('/api/tours', toursRoutes);
app.use('/api/magazine', magazineRoutes);
app.use('/api/bookings', bookingsRoutes.router);
app.use('/api/admin', bookingsRoutes.adminRouter);
app.use('/api/orders', ordersRoutes.router);
app.use('/api/admin', ordersRoutes.adminRouter);
app.use('/api/merchant', ordersRoutes.merchantRouter);
app.use('/api/admin', pagesRoutes.adminRouter);
app.use('/api/admin', requestsRoutes.adminRouter);
app.use('/api/requests', requestsRoutes.router);
app.use('/api/admin', backupRoutes);
app.use('/api/admin', emailUsersRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/merchant', merchantRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/pages', pagesRoutes.router);
app.use('/api/unsubscribe', unsubscribeRoutes);

// --- The website itself ---------------------------------------------------------
// On the live site this one server also sends the pages (index.html, styles.css, …),
// so everything is at one address. Only files directly in the website folder with
// these types (plus an images/ folder) are served — never anything inside server/ (.env, the database) or _archive/.
const SITE_DIR = path.join(__dirname, '..');
const SITE_FILE = /^\/(images\/)?[A-Za-z0-9][A-Za-z0-9._-]*\.(html|css|js|svg|png|jpe?g|webp|ico|txt|webmanifest)$/;
app.get('/', (req, res) => res.sendFile(path.join(SITE_DIR, 'index.html')));
app.use((req, res, next) => {
  if ((req.method !== 'GET' && req.method !== 'HEAD') || !SITE_FILE.test(req.path)) return next();
  const file = path.join(SITE_DIR, req.path);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return next();
    // Pages are re-checked on every visit; styles and scripts carry ?v= version tags, so they can be cached.
    res.setHeader('Cache-Control', req.path.endsWith('.html') ? 'no-cache' : 'public, max-age=86400');
    res.sendFile(file);
  });
});

// Fallback error handler so unexpected errors return JSON, not an HTML crash page
app.use((err, req, res, next) => {
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'This origin is not allowed to access the API.' });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

// Unknown addresses: JSON for the API, a simple page for everything else.
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found.' });
  res.status(404).send('<!DOCTYPE html><meta charset="utf-8"><title>Page not found</title><p style="font-family:sans-serif;padding:40px;text-align:center">Page not found. <a href="/">Go to the home page</a></p>');
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`EthiopiaTravelers API running on http://localhost:${PORT}`);
});
