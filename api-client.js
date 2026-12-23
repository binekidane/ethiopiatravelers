// api-client.js
// Shared helper for talking to the backend (see /server) and for
// tracking whether a visitor is logged in. Loaded on every page.
//
// Where the backend is:
//  - On your computer the website runs on port 8080 and the backend on port 4000
//    (http://localhost:8080, or http://192.168.x.x:8080 from a phone on the same Wi-Fi).
//  - On the live site the backend serves the website itself, so it is at the same address + /api.
const IS_LOCAL_DEV = location.port === '8080' || location.protocol === 'file:';
const API_BASE_URL = !IS_LOCAL_DEV
  ? `${location.origin}/api`
  : (/^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname) ? `http://${location.hostname}:4000/api` : "http://localhost:4000/api");

// Uploaded photos live next to the API (at /uploads/...), so their base address
// is the API address without the trailing "/api".
const FILE_BASE_URL = API_BASE_URL.replace(/\/api\/?$/, '');

// Turns a stored path like "/uploads/ab12.jpg" into a full address the browser can load.
function imgUrl(path) {
  return path ? FILE_BASE_URL + path : '';
}

// Escapes text before putting it into HTML, so a title like  Tom & "Jerry" <b>
// is shown literally instead of being treated as markup.
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const Auth = {
  getToken() {
    return localStorage.getItem('et_token');
  },
  getUser() {
    const raw = localStorage.getItem('et_user');
    return raw ? JSON.parse(raw) : null;
  },
  isLoggedIn() {
    return !!this.getToken();
  },
  isAdmin() {
    const u = this.getUser();
    return !!u && u.role === 'admin';
  },
  isMerchant() {
    const u = this.getUser();
    return !!u && u.role === 'merchant';
  },
  setSession(token, user) {
    localStorage.setItem('et_token', token);
    localStorage.setItem('et_user', JSON.stringify(user));
  },
  logout() {
    // Tell the server too, so this device leaves the "Where you're logged in" list.
    const token = this.getToken();
    if (token) {
      try { fetch(`${API_BASE_URL}/auth/logout`, { method: 'POST', keepalive: true, headers: { Authorization: `Bearer ${token}` } }).catch(() => {}); } catch (e) { /* offline */ }
    }
    this.clear();
  },
  clear() {
    localStorage.removeItem('et_token');
    localStorage.removeItem('et_user');
  }
};

// "2026-12-12" + "2026-12-13"  ->  "12–13 December 2026"   (used for scheduled trips)
function tripDates(start, end) {
  const M = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const p = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null; };
  const a = p(start), b = p(end);
  if (!a) return '';
  if (!b || (a.y === b.y && a.m === b.m && a.d === b.d)) return `${a.d} ${M[a.m]} ${a.y}`;
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d} ${M[a.m]} ${a.y}`;
  return `${a.d} ${M[a.m]}${a.y === b.y ? '' : ' ' + a.y} – ${b.d} ${M[b.m]} ${b.y}`;
}

// Ethiopian calendar (E.C.) version of the same dates, e.g. "3–4 Tahsas 2019 E.C."
function ethDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const a = Math.floor((14 - mo) / 12), yy = y + 4800 - a, mm = mo + 12 * a - 3;
  const jdn = d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  const start = (yr) => 1724220 + 365 * (yr - 1) + Math.floor(yr / 4) + 1;   // JDN of 1 Meskerem of year yr
  let ey = Math.floor((jdn - 1724221) / 365.25) + 1;
  while (start(ey + 1) <= jdn) ey++;
  while (start(ey) > jdn) ey--;
  const n = jdn - start(ey);
  return { y: ey, m: Math.floor(n / 30), d: (n % 30) + 1 };
}
function tripDatesEth(start, end) {
  const M = ['Meskerem','Tikimt','Hidar','Tahsas','Tir','Yekatit','Megabit','Miazia','Ginbot','Sene','Hamle','Nehase','Pagume'];
  const a = ethDate(start), b = ethDate(end || start);
  if (!a) return '';
  if (a.y === b.y && a.m === b.m && a.d === b.d) return `${a.d} ${M[a.m]} ${a.y} E.C.`;
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d} ${M[a.m]} ${a.y} E.C.`;
  return `${a.d} ${M[a.m]}${a.y === b.y ? '' : ' ' + a.y} – ${b.d} ${M[b.m]} ${b.y} E.C.`;
}

// Bank / mobile-money accounts (set in Admin → Payment), all shown together with Copy buttons.
// Falls back to the older single-account settings when no list has been saved.
function payAccountsList(s) {
  let list = [];
  try { list = JSON.parse((s && s.pay_accounts) || '[]'); } catch (e) { list = []; }
  list = (Array.isArray(list) ? list : []).filter(x => x && x.number);
  if (!list.length && s) {
    if (s.pay_account_number) list.push({ type: 'bank', provider: s.pay_bank_name || 'Bank', holder: s.pay_account_name || '', number: s.pay_account_number });
    if (s.pay_mobile) list.push({ type: 'mobile', provider: s.pay_mobile, holder: '', number: '' , legacy: true });
  }
  return list;
}
function payDetailsHtml(s) {
  const list = payAccountsList(s);
  const e = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  if (!list.length) return '<p class="co-fine">Our payment details will be shown here once they are set up. Contact us if you need them now.</p>';
  const cards = list.map(x => `<div class="pay-acct pay-${x.type === 'mobile' ? 'mobile' : 'bank'}">
      <span class="pay-kind">${x.type === 'mobile' ? 'Mobile banking' : 'Bank transfer'}</span>
      <strong class="pay-provider">${e(x.provider || (x.type === 'mobile' ? 'Mobile money' : 'Bank'))}</strong>
      ${x.holder ? `<span class="pay-holder">${e(x.holder)}</span>` : ''}
      ${x.number ? `<span class="pay-number"><span>${e(x.number)}</span> <button type="button" class="co-copy" data-copy="${e(x.number)}">Copy</button></span>` : ''}
    </div>`).join('');
  return `<div class="pay-accts">${cards}</div>${s && s.pay_instructions ? `<p class="co-fine">${e(s.pay_instructions)}</p>` : ''}`;
}

// Wrapper around fetch() that adds the API base URL, JSON headers, and
// the Authorization header automatically when the visitor is logged in.
// If the body is a FormData (a file upload) the browser sets the headers itself.
// Throws an Error with a readable message on non-2xx responses.
// ---- "Invalid email, please check" pop-up ----------------------------------------
const INVALID_EMAIL_TEXT = {
  en: { title: 'Invalid email, please check.', body: 'This email address cannot receive mail. Check the part after @ for typos — for example gmail.com, not hmail.com.', ok: 'OK, I\'ll fix it', mean: 'Did you mean', use: 'Yes, use this' },
  es: { title: 'Correo no válido, por favor revísalo.', body: 'Esta dirección no puede recibir correos. Revisa la parte después de la @ por si hay errores, por ejemplo gmail.com y no hmail.com.', ok: 'Vale, lo corrijo', mean: '¿Quisiste decir', use: 'Sí, usar este' },
  de: { title: 'Ungültige E-Mail – bitte prüfen.', body: 'An diese Adresse kann keine E-Mail zugestellt werden. Prüfe den Teil nach dem @ auf Tippfehler – zum Beispiel gmail.com statt hmail.com.', ok: 'OK, ich korrigiere es', mean: 'Meintest du', use: 'Ja, diese verwenden' },
  ar: { title: 'بريد إلكتروني غير صالح، يرجى التحقق.', body: 'لا يمكن لهذا العنوان استقبال الرسائل. تحقق من الجزء بعد @ بحثًا عن أخطاء إملائية، مثل gmail.com وليس hmail.com.', ok: 'حسنًا، سأصححه', mean: 'هل تقصد', use: 'نعم، استخدم هذا' },
  am: { title: 'ልክ ያልሆነ ኢሜይል፣ እባክዎ ያረጋግጡ።', body: 'ይህ የኢሜይል አድራሻ መልዕክት መቀበል አይችልም። ከ@ በኋላ ያለውን ክፍል የፊደል ስህተት ካለ ያረጋግጡ — ለምሳሌ hmail.com ሳይሆን gmail.com።', ok: 'እሺ፣ አስተካክላለሁ', mean: 'ይህን ማለትዎ ነው፦', use: 'አዎ፣ ይህን ተጠቀም' }
};
function invalidEmailText() {
  let lang = 'en';
  try { lang = localStorage.getItem('site-language') || 'en'; } catch (e) { /* storage blocked */ }
  return INVALID_EMAIL_TEXT[lang] || INVALID_EMAIL_TEXT.en;
}
function showInvalidEmailPopup(suggestion) {
  if (typeof document === 'undefined' || document.getElementById('invalidEmailPopup')) return;
  const tx = invalidEmailText();
  const wrap = document.createElement('div');
  wrap.id = 'invalidEmailPopup';
  wrap.setAttribute('role', 'alertdialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-labelledby', 'invalidEmailTitle');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.55);';
  const box = document.createElement('div');
  box.style.cssText = 'max-width:380px;width:100%;background:var(--surface,#fff);color:var(--stone,#222);border:1px solid var(--line-strong,#ddd);border-radius:12px;padding:24px 22px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.35);font-family:var(--font-body,sans-serif);';
  box.innerHTML = '<div style="width:46px;height:46px;margin:0 auto 12px;border-radius:50%;background:var(--clay,#C1573D);color:#fff;font-size:26px;font-weight:700;line-height:46px;">!</div>'
    + '<h3 id="invalidEmailTitle" style="margin:0 0 8px;font-family:var(--font-display,serif);font-size:1.25rem;"></h3>'
    + '<p style="margin:0 0 18px;color:var(--stone-dim,#666);line-height:1.5;font-size:.95rem;"></p>'
    + (suggestion ? '<p class="iep-mean" style="margin:0 0 14px;font-size:1rem;"><span></span> <strong style="word-break:break-all;"></strong>?</p>'
        + '<button type="button" class="btn btn-primary iep-use" style="min-width:140px;margin:0 6px 8px;"></button>' : '')
    + '<button type="button" class="btn ' + (suggestion ? 'btn-ghost' : 'btn-primary') + ' iep-ok" style="min-width:140px;margin:0 6px;"></button>';
  box.querySelector('h3').textContent = tx.title;
  box.querySelector('p').textContent = tx.body;
  if (suggestion) {
    box.querySelector('.iep-mean span').textContent = tx.mean;
    box.querySelector('.iep-mean strong').textContent = suggestion;
    box.querySelector('.iep-use').textContent = tx.use;
  }
  const btn = box.querySelector('.iep-ok');
  btn.textContent = tx.ok;
  wrap.appendChild(box);
  const close = () => {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    // Put the cursor back in the email box so it can be fixed right away.
    const field = document.querySelector('input[type="email"]:not([disabled])');
    if (field) { field.focus(); try { field.select(); } catch (e) {} }
  };
  const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); close(); } };
  btn.addEventListener('click', close);
  const use = box.querySelector('.iep-use');
  if (use) use.addEventListener('click', () => {
    // Put the corrected address in the email box; the person then presses the button again.
    const field = document.querySelector('input[type="email"]:not([disabled])');
    if (field) { field.value = suggestion; field.dispatchEvent(new Event('input', { bubbles: true })); }
    close();
    if (field) { try { field.setSelectionRange(field.value.length, field.value.length); } catch (e) {} }
  });
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(wrap);
  (use || btn).focus();
}

async function apiFetch(path, options = {}) {
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = { ...(isForm ? {} : { 'Content-Type': 'application/json' }), ...(options.headers || {}) };
  const token = Auth.getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch (err) {
    throw new Error('Could not reach the server. Is the backend running?');
  }

  // The server renews long-lived logins now and then; keep the newest one so nobody gets logged out.
  const renewed = res.headers.get('X-Refreshed-Token');
  if (renewed && Auth.getToken()) { try { localStorage.setItem('et_token', renewed); } catch (e) { /* storage blocked */ } }

  // This device was logged out from another one (or its login ran out): forget the login and
  // show the page as a logged-out visitor. Not while logging in or resetting a password.
  if (token && res.headers.get('X-Login-Ended') && Auth.getToken() === token) {
    Auth.clear();
    if (!/^\/auth\/(login|signup|verify-email|resend-email-code|forgot-password|reset-password)/.test(path)) location.reload();
  }

  let data = null;
  try { data = await res.json(); } catch (e) { /* no body */ }

  if (!res.ok) {
    // The server's own reason is shown whenever it gives one. Otherwise say what the status means in plain words.
    const plain = res.status === 404 ? 'The server does not know this feature yet — it is probably running an older version. Stop it (Ctrl+C), start it again with npm start, then try again.'
      : res.status === 429 ? 'Too many attempts. Please wait a few minutes and try again.'
      : res.status >= 500 ? 'Something went wrong on the server. Please try again in a moment.'
      : res.status === 413 ? 'That file or request is too large.'
      : `The request could not be completed (error ${res.status}).`;
    const err = new Error((data && data.error) || plain);
    err.status = res.status;
    err.code = data && data.code;
    err.data = data;
    // The server found that the email's provider doesn't exist or takes no mail (e.g. "hmail.com"):
    // tell the visitor straight away in a pop-up, in their language.
    if (err.code === 'email_unreachable') {
      showInvalidEmailPopup(data && data.suggestion);
      err.message = invalidEmailText().title + ' ' + invalidEmailText().body;
    }
    throw err;
  }
  return data;
}

// ---------------------------------------------------------------
// BRAND LOGO — the Ethiopia Travelers mark + wordmark (see styles.css "BRAND LOGO").
// Used in every header/footer unless the admin uploads a custom logo (Admin → Site Appearance → Logo).
// ---------------------------------------------------------------
const BRAND_MARK_SVG = `<svg class="brand-mark" viewBox="0 0 100 128" aria-hidden="true" focusable="false"><circle cx="50" cy="48" r="33" fill="#FAF6EE"></circle><circle cx="55" cy="34" r="5.5" fill="#E3A21A"></circle><g fill="#A9733F" stroke="#FAF6EE" stroke-width="1.4" paint-order="stroke"><path d="M64.7 66L65.1 28.2L71.9 28.2L72.3 66Z"></path><path d="M65.1 27.6A3.4 3.4 0 0 1 71.9 27.6Z"></path></g><g fill="#FAF6EE"><rect x="65.4" y="31.0" width="6.2" height="0.6"></rect><rect x="66.4" y="32.2" width="1.3" height="3"></rect><rect x="69.3" y="32.2" width="1.3" height="3"></rect><rect x="65.4" y="36.0" width="6.2" height="0.6"></rect><rect x="66.4" y="37.2" width="1.3" height="3"></rect><rect x="69.3" y="37.2" width="1.3" height="3"></rect><rect x="65.4" y="41.0" width="6.2" height="0.6"></rect><rect x="66.4" y="42.2" width="1.3" height="3"></rect><rect x="69.3" y="42.2" width="1.3" height="3"></rect><rect x="65.4" y="46.0" width="6.2" height="0.6"></rect><rect x="66.4" y="47.2" width="1.3" height="3"></rect><rect x="69.3" y="47.2" width="1.3" height="3"></rect><rect x="65.4" y="51.0" width="6.2" height="0.6"></rect><rect x="66.4" y="52.2" width="1.3" height="3"></rect><rect x="69.3" y="52.2" width="1.3" height="3"></rect><rect x="65.4" y="56.0" width="6.2" height="0.6"></rect><rect x="66.4" y="57.2" width="1.3" height="3"></rect><rect x="69.3" y="57.2" width="1.3" height="3"></rect></g><path d="M66.8 27.6A1.7 1.7 0 0 1 70.2 27.6" fill="none" stroke="#FAF6EE" stroke-width="0.55"></path><path d="M21 61.5L20.85 59.5L25.1 58.65L28.5 57.8L31.05 56.27L32.75 54.4L33.43 54.23L34.45 54.4L35.73 51.0L38.28 46.75L40.83 43.77L42.78 42.5L45.08 42.33L46.78 44.03L48.48 46.75L49.33 49.73L49.92 49.98L51.28 48.11L51.96 48.62L52.73 51.42L54.43 51.42L56.55 50.15L58.68 48.62L61.65 48.45L63.35 49.73L65.05 52.27L66.75 54.83L68.03 56.95L70.15 57.12L72.7 58.23L76.1 59.5L78.65 61.2L79 61.5" fill="none" stroke="#FAF6EE" stroke-width="2.4" stroke-linejoin="round"></path><path d="M21 61.5L20.85 59.5L25.1 58.65L28.5 57.8L31.05 56.27L32.75 54.4L33.43 54.23L34.45 54.4L35.73 51.0L38.28 46.75L40.83 43.77L42.78 42.5L45.08 42.33L46.78 44.03L48.48 46.75L49.33 49.73L49.92 49.98L51.28 48.11L51.96 48.62L52.73 51.42L54.43 51.42L56.55 50.15L58.68 48.62L61.65 48.45L63.35 49.73L65.05 52.27L66.75 54.83L68.03 56.95L70.15 57.12L72.7 58.23L76.1 59.5L78.65 61.2L79 61.5A32 32 0 0 1 21 61.5Z" fill="#0F5132"></path><path d="M50 124C38 110 6 80 6 48A44 44 0 0 1 94 48C94 80 62 110 50 124ZM18 48A32 32 0 1 0 82 48A32 32 0 1 0 18 48Z" fill="#C2462E" fill-rule="evenodd"></path></svg>`;
const BRAND_LOGO_HTML = `<span class="brand-logo" role="img" aria-label="Ethiopia Travelers">${BRAND_MARK_SVG}<span class="brand-text"><span class="brand-name">ethiopia</span><span class="brand-sub">TRAVELERS</span></span></span>`;

// ---------------------------------------------------------------
// SITE SETTINGS (edited in Admin → Site Appearance)
// ---------------------------------------------------------------
// Elements marked  data-setting="hero_title"  (etc.) get their text from the
// settings; the accent color changes the --sulfur CSS variable site-wide.
// Settings are cached in the browser so pages don't flash the old text.
const SETTINGS_CACHE_KEY = 'et_settings';
let SITE_SETTINGS = null;
try { SITE_SETTINGS = JSON.parse(localStorage.getItem(SETTINGS_CACHE_KEY)); } catch (e) { /* ignore */ }

// Hero text is only overridden in English — other languages keep the built-in
// translations, since we can't translate custom text automatically.
const ENGLISH_ONLY_SETTINGS = ['hero_title', 'hero_subtitle'];

function applySiteSettings() {
  const s = SITE_SETTINGS;
  applyLogo(s || {});          // the logo is shown even before the settings have loaded
  if (!s) return;

  if (/^#[0-9a-fA-F]{6}$/.test(s.accent_color || '')) {
    document.documentElement.style.setProperty('--sulfur-custom', s.accent_color);   // the theme (light/dark) derives --sulfur from this
  }

  // Social icons (contact page): shown only when the admin has entered a link
  let anySocial = false;
  document.querySelectorAll('[data-social]').forEach(el => {
    const url = s[el.dataset.social];
    if (/^https?:\/\//i.test(url || '')) { el.href = url; el.hidden = false; anySocial = true; } else { el.hidden = true; }
  });
  const ft = document.getElementById('followTitle'); if (ft) ft.hidden = !anySocial;
  // Footer "Follow Us" row (every page except contact): hidden when no links are set
  document.querySelectorAll('.footer-follow').forEach(el => { el.hidden = !anySocial; });

  const lang = document.documentElement.lang || 'en';
  document.querySelectorAll('[data-setting]').forEach(el => {
    const key = el.dataset.setting;
    const value = s[key];
    if (!value) return;
    if (ENGLISH_ONLY_SETTINGS.includes(key) && lang !== 'en') return;
    el.textContent = value;
  });

  // The footer line comes from the translations and contains the default email.
  if (s.contact_email) {
    document.querySelectorAll('[data-i18n="footer_location"]').forEach(el => {
      el.textContent = el.textContent.replace('hello@ethiopiatravelers.com', s.contact_email);
    });
  }
}

// Puts the logo in the header + footer: the built-in brand logo, or the admin's uploaded picture.
// (Old comment:) Replaces the text logo (header + footer) with the uploaded picture, and uses it as the browser-tab icon.
// logo_url = the logo for dark mode, logo_light_url = optional different one for light mode.
function applyLogo(s) {
  const dark = s.logo_url, light = s.logo_light_url;
  const custom = !!(dark || light);
  const forDark = dark || light, forLight = light || dark;
  const img = (u, cls) => `<img class="logo-img ${cls}" src="${esc(imgUrl(u))}" alt="Ethiopia Travelers">`;
  const inner = !custom ? BRAND_LOGO_HTML : (forDark === forLight ? img(forDark, 'logo-both') : img(forDark, 'logo-dark') + img(forLight, 'logo-light'));
  const html = `<a class="logo-link" href="index.html" title="Home" aria-label="Ethiopia Travelers – Home">${inner}</a>`;   // the logo always links to the home page
  document.querySelectorAll('.logo').forEach(el => {
    if (el.dataset.logoHtml === html) return;
    if (el.dataset.textLogo === undefined) el.dataset.textLogo = el.innerHTML;     // remember the text version in case the picture fails
    el.dataset.logoHtml = html;
    el.innerHTML = html;
    el.querySelectorAll('img').forEach(i => i.addEventListener('error', () => { el.dataset.logoHtml = ''; el.innerHTML = `<a class="logo-link" href="index.html" title="Home">${BRAND_LOGO_HTML}</a>`; }, { once: true }));
  });
  // Browser-tab icon: the uploaded logo, otherwise the built-in favicon (set by theme.js)
  const icon = document.querySelector('link[rel="icon"]');
  if (icon) icon.href = custom ? imgUrl(forDark) : (icon.dataset.builtin || icon.getAttribute('href'));
}

function updateCachedSettings(settings) {
  SITE_SETTINGS = settings;
  try { localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
  applySiteSettings();
}

async function loadSiteSettings() {
  try {
    const res = await fetch(`${API_BASE_URL}/settings`);
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.settings) updateCachedSettings(data.settings);
  } catch (e) { /* backend offline: keep cached/default text */ }
}

// Renders the header's account area. Call once per page after the header exists.
function renderAccountNav() {
  const slot = document.getElementById('accountNavSlot');
  if (!slot) return;

  if (Auth.isLoggedIn()) {
    const user = Auth.getUser();
    const first = user.full_name.split(' ')[0];
    const roleLabel = { admin: 'Administrator', merchant: 'Merchant', traveler: 'Traveler' }[user.role] || 'Member';
    slot.innerHTML = `
      <div class="user-menu">
        <button type="button" class="user-toggle" id="userToggle" aria-haspopup="true" aria-expanded="false">
          <span class="user-avatar">${esc(first.charAt(0))}</span>
          <span class="user-name">${esc(first)}</span>
          <svg class="lang-caret" viewBox="0 0 12 8" width="10" height="7" fill="none"><path d="M1 1l5 5 5-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="user-dropdown" id="userDropdown">
          <div class="who"><strong>${esc(user.full_name)}</strong><span>${esc(user.email)}</span><span class="role-chip">${roleLabel}</span></div>
          ${user.role === 'admin' ? '<a href="admin.html" class="admin-link">Admin Dashboard</a>' : ''}
          ${user.role === 'merchant' ? '<a href="merchant.html" class="admin-link">My Shop</a>' : ''}
          <a href="account.html">Account &amp; Password</a>
          <hr>
          <a href="#" id="logoutLink" class="danger">Log Out</a>
        </div>
      </div>
    `;
    const toggle = document.getElementById('userToggle');
    const menu = document.getElementById('userDropdown');
    const setOpen = (open) => { menu.classList.toggle('open', open); toggle.setAttribute('aria-expanded', String(open)); };
    toggle.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!menu.classList.contains('open')); });
    document.addEventListener('click', (e) => { if (!menu.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
    document.getElementById('logoutLink').addEventListener('click', (e) => {
      e.preventDefault();
      Auth.logout();
      window.location.href = 'index.html';
    });
  } else {
    // Only "Log In" is shown (people without an account find "Sign up" on the login page).
    // On phones it moves into the menu list (see initNav) to save room in the top bar.
    slot.innerHTML = `<a href="login.html" class="account-link primary">Log In</a>`;
  }
}

// Menu extras shared by every page: highlight the current page, and a menu button on small screens.
function initNav() {
  const header = document.querySelector('header');
  const links = document.querySelector('.nav-links');
  if (!header || !links) return;
  const here = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  links.querySelectorAll('a').forEach(a => {
    const target = (a.getAttribute('href') || '').split('#')[0].toLowerCase();
    if (target && target === here) a.setAttribute('aria-current', 'page');
  });
  // On a phone the account options live inside the menu list instead of the top bar:
  // logged-out visitors get "Log in"; logged-in people get their name and account links.
  if (!links.querySelector('.nav-account-item')) {
    if (!Auth.isLoggedIn()) {
      links.insertAdjacentHTML('beforeend', `<li class="nav-account-item"><a href="login.html">Log in</a></li>`);
      header.classList.add('logged-out');
    } else {
      const user = Auth.getUser() || {};
      const roleLabel = { admin: 'Administrator', merchant: 'Merchant', traveler: 'Traveler' }[user.role] || 'Member';
      links.insertAdjacentHTML('beforeend', `
        <li class="nav-account-item nav-account-who"><span class="user-avatar">${esc((user.full_name || '?').charAt(0))}</span><span><strong>${esc(user.full_name || '')}</strong><small>${esc(user.email || '')}</small><span class="role-chip">${roleLabel}</span></span></li>
        ${user.role === 'admin' ? '<li class="nav-account-item"><a href="admin.html">Admin Dashboard</a></li>' : ''}
        ${user.role === 'merchant' ? '<li class="nav-account-item"><a href="merchant.html">My Shop</a></li>' : ''}
        <li class="nav-account-item nav-account-plain"><a href="account.html">Account &amp; Password</a></li>
        <li class="nav-account-item nav-account-plain"><a href="#" class="nav-logout">Log Out</a></li>`);
      links.querySelector('.nav-logout').addEventListener('click', (e) => {
        e.preventDefault();
        Auth.logout();
        window.location.href = 'index.html';
      });
      header.classList.add('logged-in');
    }
  }
  if (header.querySelector('.nav-toggle')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'nav-toggle';
  btn.setAttribute('aria-label', 'Menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = '<svg width="18" height="14" viewBox="0 0 18 14" fill="none"><path d="M1 1h16M1 7h16M1 13h16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  header.querySelector('nav').appendChild(btn);
  btn.addEventListener('click', () => {
    const open = header.classList.toggle('nav-open');
    btn.setAttribute('aria-expanded', String(open));
  });
  links.addEventListener('click', (e) => { if (e.target.closest('a')) header.classList.remove('nav-open'); });
}

applySiteSettings(); // instantly, from the cached copy (scripts load at the end of <body>)
document.addEventListener('DOMContentLoaded', () => {
  renderAccountNav();
  initNav();
  applySiteSettings();
  loadSiteSettings(); // then refresh from the server
});
