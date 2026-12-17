// emailCheck.js — catches email addresses that can never receive mail, such as
// "name@hmail.com" (a typo for gmail.com). It asks the internet's address book (DNS)
// whether the part after the @ exists and accepts email.
//
// What it can catch:   a domain that doesn't exist, or one that says "I take no email".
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
      // The domain exists but lists no mail server. Mail can still go to its main address.
      try {
        const a = await withTimeout(dns.resolve4(domain).catch(() => dns.resolve6(domain)));
        ok = Array.isArray(a) && a.length > 0;
      } catch (e2) {
        ok = (e2.code === 'ENOTFOUND' || e2.code === 'ENODATA') ? false : null;
      }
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

// For routes: sends the "Invalid email" reply and returns true when the address is bad.
async function rejectUnreachableEmail(res, email) {
  if ((await emailCanReceive(email)) === false) {
    res.status(400).json({ error: INVALID_EMAIL_MESSAGE, code: INVALID_EMAIL_CODE });
    return true;
  }
  return false;
}

module.exports = { emailCanReceive, domainAcceptsMail, rejectUnreachableEmail, INVALID_EMAIL_MESSAGE, INVALID_EMAIL_CODE, _setResolver };
