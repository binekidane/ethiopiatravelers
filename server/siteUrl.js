// siteUrl.js — the web address used in links inside emails (password reset, unsubscribe, invitations).
//
// Order: SITE_URL from .env  →  the live domain when running on a server  →  localhost while testing.
// On the live site set SITE_URL=https://ethiopiatravelers.com (render.yaml already does).
const LIVE_SITE = 'https://ethiopiatravelers.com';

function isLive() {
  return !!(process.env.RENDER || process.env.NODE_ENV === 'production');
}

function siteUrl() {
  const fromEnv = (process.env.SITE_URL || '').trim();
  return (fromEnv || (isLive() ? LIVE_SITE : 'http://localhost:8080')).replace(/\/+$/, '');
}

// Warn on the live server if emails would point to a computer instead of the real site.
if (isLive() && /localhost|127\.0\.0\.1|192\.168\./.test(siteUrl())) {
  console.warn(`WARNING: SITE_URL is ${siteUrl()} — links in emails will not work for your users. Set SITE_URL=${LIVE_SITE}`);
}

module.exports = { siteUrl, LIVE_SITE };
