// features.js — on/off switches read from server/.env
//
// PHONE_SMS_CHECK: when "on", merchants must type a 6-digit code sent to their phone by SMS
// before the admin can give them the verified badge. Default: off (merchants still have to
// enter a phone number at sign-up, it just isn't checked by text message).
// To turn it back on later, add   PHONE_SMS_CHECK=on   to server/.env and set up SMS_PROVIDER.
const on = (v) => /^(on|true|yes|1)$/i.test(String(v || '').trim());

module.exports = {
  get PHONE_SMS_CHECK() { return on(process.env.PHONE_SMS_CHECK); }
};
