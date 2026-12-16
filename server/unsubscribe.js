// unsubscribe.js — lets people stop receiving invitations and news emails.
//
// Every group email (invitations, announcements) gets:
//   • an "Unsubscribe" link at the bottom, and
//   • List-Unsubscribe headers, so Gmail/Outlook show their own "Unsubscribe" button
//     (Gmail expects this from anyone emailing many people; without it emails go to spam).
// Account emails (sign-up codes, password resets, order updates) are always sent — they are not affected.
//
// The link carries a signature made with JWT_SECRET, so nobody can unsubscribe someone else.
const crypto = require('crypto');
const db = require('./db');
const { siteUrl } = require('./siteUrl');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

function tokenFor(userId) {
  return crypto.createHmac('sha256', SECRET).update('unsubscribe:' + userId).digest('hex').slice(0, 32);
}

function validToken(userId, token) {
  const a = Buffer.from(tokenFor(userId));
  const b = Buffer.from(String(token || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function unsubscribeLink(userId) {
  return `${siteUrl()}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=${tokenFor(userId)}`;
}

function isUnsubscribed(userId) {
  const row = db.prepare('SELECT email_opt_out_at FROM users WHERE id = ?').get(userId);
  return !!(row && row.email_opt_out_at);
}

function setUnsubscribed(userId, off) {
  db.prepare('UPDATE users SET email_opt_out_at = ? WHERE id = ?')
    .run(off ? new Date().toISOString() : null, userId);
}

// Adds the unsubscribe footer and headers to a group email for one user.
function withUnsubscribe(userId, { text = '', html }) {
  const link = unsubscribeLink(userId);
  return {
    text: `${text}\n\n—\nYou get this email because you have an EthiopiaTravelers account.\nUnsubscribe: ${link}`,
    html: html ? `${html}<hr style="border:none;border-top:1px solid #ddd;margin:24px 0 12px"><p style="font-size:12px;color:#777">You get this email because you have an EthiopiaTravelers account. <a href="${link}" style="color:#777">Unsubscribe</a></p>` : undefined,
    headers: {
      'List-Unsubscribe': `<${link}>, <mailto:${process.env.SMTP_USER || 'ethiopiatravelers@gmail.com'}?subject=unsubscribe>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
    }
  };
}

module.exports = { tokenFor, validToken, unsubscribeLink, isUnsubscribed, setUnsubscribed, withUnsubscribe };
