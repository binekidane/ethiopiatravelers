// mailer.js — sends email (password-reset links).
//
// Set these in server/.env to send real email (example for Gmail in .env.example):
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
// If SMTP isn't configured (normal on your own computer while testing), nothing is
// sent: the message, including the reset link, is printed in the server window instead.
const nodemailer = require('nodemailer');

function isConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transporter = null;
function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 465;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
  }
  return transporter;
}

async function sendMail({ to, subject, text, html, replyTo }) {
  if (!isConfigured()) {
    console.log('\n[mail not configured — printing instead of sending]');
    console.log('To:', to, '\nSubject:', subject, '\n' + text + '\n');
    return { sent: false };
  }
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM || `EthiopiaTravelers <${process.env.SMTP_USER}>`,
    to, subject, text, html,
    ...(replyTo ? { replyTo } : {})   // so pressing Reply answers the visitor, not yourself
  });
  return { sent: true };
}

module.exports = { sendMail, isConfigured };
