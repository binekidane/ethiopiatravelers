// routes/unsubscribe.js
//   GET  /api/unsubscribe?u=..&t=..   page with an "Unsubscribe" button (a click is needed, so
//                                     email scanners that open links don't unsubscribe people by accident)
//   POST /api/unsubscribe?u=..&t=..   does it (the button, and Gmail's one-click Unsubscribe)
//   POST /api/unsubscribe?u=..&t=..&again=1   subscribes again
const express = require('express');
const db = require('../db');
const { validToken, isUnsubscribed, setUnsubscribed } = require('../unsubscribe');

const router = express.Router();
router.use(express.urlencoded({ extended: false }));

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function page(title, body) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — EthiopiaTravelers</title>
<style>body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f3ea;color:#1d1d1d}
.box{max-width:460px;margin:60px auto;background:#fff;border-radius:12px;padding:32px;box-shadow:0 4px 20px rgba(0,0,0,.08);text-align:center}
h1{font-size:22px;color:#0F5132;margin:0 0 12px}p{line-height:1.5}
button{background:#0F5132;color:#fff;border:0;border-radius:8px;padding:12px 22px;font-size:15px;font-weight:600;cursor:pointer}
button.light{background:#eee;color:#333}a{color:#0F5132}</style></head>
<body><div class="box">${body}<p style="margin-top:24px"><a href="/">Go to EthiopiaTravelers</a></p></div></body></html>`;
}

function findUser(req) {
  const id = Number(req.query.u);
  if (!Number.isInteger(id) || !validToken(id, req.query.t)) return null;
  return db.prepare('SELECT id, email FROM users WHERE id = ?').get(id) || null;
}

const badLink = page('Link not valid', '<h1>This link is not valid</h1><p>Please use the Unsubscribe link from the latest email we sent you.</p>');
const actionUrl = (req, again) => `/api/unsubscribe?u=${encodeURIComponent(req.query.u)}&t=${encodeURIComponent(req.query.t)}${again ? '&again=1' : ''}`;

router.get('/', (req, res) => {
  const user = findUser(req);
  if (!user) return res.status(400).send(badLink);
  if (isUnsubscribed(user.id)) {
    return res.send(page('Unsubscribed', `<h1>You are unsubscribed</h1><p><b>${esc(user.email)}</b> will not get invitations or news from us.</p>
      <form method="post" action="${actionUrl(req, true)}"><button class="light" type="submit">Subscribe again</button></form>`));
  }
  res.send(page('Unsubscribe', `<h1>Unsubscribe?</h1><p>Stop invitations and news emails to <b>${esc(user.email)}</b>.</p>
    <p style="font-size:13px;color:#666">You will still get emails about your account, bookings and orders.</p>
    <form method="post" action="${actionUrl(req, false)}"><button type="submit">Unsubscribe</button></form>`));
});

router.post('/', (req, res) => {
  const user = findUser(req);
  if (!user) return res.status(400).send(badLink);
  const again = req.query.again === '1';
  setUnsubscribed(user.id, !again);
  if (again) {
    return res.send(page('Subscribed', `<h1>Welcome back</h1><p><b>${esc(user.email)}</b> will get our invitations and news again.</p>`));
  }
  res.send(page('Unsubscribed', `<h1>You are unsubscribed</h1><p><b>${esc(user.email)}</b> will not get invitations or news from us any more.</p>
    <form method="post" action="${actionUrl(req, true)}"><button class="light" type="submit">Oops, subscribe me again</button></form>`));
});

module.exports = router;
