// emailCheck.js — catches email addresses that can never receive mail, such as
// "name@hmail.com" (a typo for gmail.com). It asks the internet's address book (DNS)
// whether the part after the @ exists and accepts email.
//
// What it can catch:   a domain that doesn't exist, has no mail server, or says "I take no email",
//                      and typos of big providers (gmial.com, gmail.con, yahooo.com).
// What it can't catch: a wrong name on a real domain (e.g. "wrongname@gmail.com").
//                      Gmail won't say whether a mailbox exists; the 6-digit sign-up
//                      code covers that case, because the code never arrives.
//
// If the lookup itself fails (slow or broken internet), the address is allowed, so a
// network hiccup never stops a real customer.
const dnsDefault = require('dns').promises;

const INVALID_EMAIL_MESSAGE = 'Invalid email, please check. This address cannot receive email.';
const INVALID_EMAIL_CODE = 'email_unreachable';

const cache = new Map();            // domain -> { ok, at }
const CACHE_MS = 6 * 60 * 60 * 1000; // remember answers for 6 hours
const LOOKUP_TIMEOUT_MS = 4000;

let dns = dnsDefault;               // tests can swap in a fake
function _setResolver(fake) { dns = fake || dnsDefault; cache.clear(); }

function withTimeout(promise) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), LOOKUP_TIMEOUT_MS))
  ]);
}

// true  = the domain can receive email
// false = it definitely can't (doesn't exist, or publishes a "null MX")
// null  = we couldn't tell (lookup failed) — treat as fine
async function domainAcceptsMail(domain) {
  domain = String(domain || '').trim().toLowerCase().replace(/\.$/, '');
  if (!domain || !domain.includes('.')) return false;
  const hit = cache.get(domain);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.ok;

  let ok;
  try {
    const mx = await withTimeout(dns.resolveMx(domain));
    // A "null MX" (exchange "" or ".") is the domain saying it never accepts email — hmail.com does this.
    ok = mx.some(r => r.exchange && r.exchange !== '.');
  } catch (err) {
    if (err.code === 'ENOTFOUND' || err.code === 'NXDOMAIN') {
      ok = false;                                   // the domain doesn't exist at all
    } else if (err.code === 'ENODATA') {
      // The domain exists (often just a parked web page, like gmol.com) but has no mail server,
      // so in practice it can't receive email.
      ok = false;
    } else {
      ok = null;                                    // timeout / server trouble: don't block anyone
    }
  }
  if (ok !== null) cache.set(domain, { ok, at: Date.now() });
  return ok;
}

async function emailCanReceive(email) {
  const at = String(email || '').lastIndexOf('@');
  if (at < 1) return false;
  return domainAcceptsMail(String(email).slice(at + 1));
}

// --- Typos of the big email providers ("gmial.com", "gmail.con", "yahooo.com") ---
// Some of these typo domains do receive mail (someone bought them), so the check above can't
// catch them. A domain one or two letters away from a big provider is treated as a typo,
// and the reply suggests the right one.
const POPULAR = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com'];
// Real providers that happen to look like typos of the ones above — never flagged.
const REAL_LOOKALIKES = new Set(['mail.com', 'email.com', 'ymail.com', 'gmx.com', 'aol.com', 'live.com', 'msn.com',
  'me.com', 'mac.com', 'zoho.com', 'yandex.com', 'outlook.fr', 'outlook.de', 'outlook.es', 'yahoo.fr', 'yahoo.de',
  'yahoo.es', 'yahoo.ca', 'hotmail.fr', 'hotmail.de', 'hotmail.es', 'hotmail.it', 'gmail.co.uk', 'icloud.co']);

// Letters to add, remove or change (swapping two neighbours counts as one) to turn a into b.
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// "name@gmial.com" -> "name@gmail.com"; null when the domain doesn't look like a typo.
function suggestFix(email) {
  const at = String(email || '').lastIndexOf('@');
  if (at < 1) return null;
  const domain = String(email).slice(at + 1).trim().toLowerCase();
  if (POPULAR.includes(domain) || REAL_LOOKALIKES.has(domain)) return null;
  let best = null, bestD = 3;
  for (const p of POPULAR) {
    const dist = editDistance(domain, p);
    if (dist < bestD) { best = p; bestD = dist; }
  }
  return best ? String(email).slice(0, at + 1) + best : null;
}

// For routes: sends the "Invalid email" reply and returns true when the address is bad.
async function rejectUnreachableEmail(res, email) {
  const suggestion = suggestFix(email);
  if (suggestion || (await emailCanReceive(email)) === false) {
    res.status(400).json({ error: INVALID_EMAIL_MESSAGE, code: INVALID_EMAIL_CODE, suggestion });
    return true;
  }
  return false;
}

module.exports = { emailCanReceive, domainAcceptsMail, suggestFix, rejectUnreachableEmail, INVALID_EMAIL_MESSAGE, INVALID_EMAIL_CODE, _setResolver };
