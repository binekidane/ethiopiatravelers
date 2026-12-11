// phone.js — turn whatever a person types into one standard format (E.164, like +251911234567).
// Ethiopian numbers can be typed as 0911234567, 911234567 or +251 911 234 567.
// Set DEFAULT_COUNTRY_CODE in .env to change the assumed country (default 251 = Ethiopia).
function normalizePhone(raw) {
  let v = String(raw || '').trim().replace(/[\s\-().]/g, '');
  if (!v) return null;
  if (v.startsWith('00')) v = '+' + v.slice(2);
  const cc = String(process.env.DEFAULT_COUNTRY_CODE || '251').replace(/\D/g, '');
  if (!v.startsWith('+')) {
    if (/^0\d{9}$/.test(v)) v = '+' + cc + v.slice(1);       // 0911234567
    else if (/^[79]\d{8}$/.test(v)) v = '+' + cc + v;          // 911234567
    else return null;                                          // other countries: must start with +
  }
  return /^\+[1-9]\d{7,14}$/.test(v) ? v : null;
}
module.exports = { normalizePhone };
