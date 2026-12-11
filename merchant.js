// merchant.js — logic for merchant.html (the artisan's own dashboard)
//
// Reuses the shared helpers in ui-kit.js (TableView, photo upload field, modal form).
// Photos go to /merchant/upload; products are saved through /merchant/products.
// The server decides what a merchant may do — this page only shows the right buttons.

UPLOAD_PATH = '/merchant/upload';

let productsView;
let me = null;
let phoneSmsCheck = false; // PHONE_SMS_CHECK in server/.env — the SMS phone step only shows when it's on
let lastOrders = null;

/* ----- Language: English or Amharic (አማርኛ) -----
   The switch at the top of the page. The Amharic words live in merchant-am.js.
   T('English text') gives the text in the chosen language (ut() comes from ui-kit.js).
   Static text in merchant.html is marked with data-t; placeholders with data-t-ph.
   The choice is saved as the site language, so picking አማርኛ here also shows the
   rest of the site in Amharic, and vice versa. */
let dashLang = localStorage.getItem('site-language') === 'am' ? 'am' : 'en';
const T = (text, vars) => ut(text, vars);

function applyDashLang() {
  UI_DICT = dashLang === 'am' ? MERCHANT_AM : null;
  document.documentElement.lang = dashLang;
  document.documentElement.dir = 'ltr';
  document.querySelectorAll('[data-t]').forEach(el => {
    if (!el.dataset.en) el.dataset.en = el.innerHTML.replace(/\s+/g, ' ').trim();
    el.innerHTML = T(el.dataset.en);
  });
  document.querySelectorAll('[data-t-ph]').forEach(el => {
    el.placeholder = T(el.dataset.tPh);
    el.setAttribute('aria-label', T(el.dataset.tPh));
  });
  document.querySelectorAll('[data-dash-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dashLang === dashLang)));
  translateAccountMenu();
}

// The account menu (top right) is drawn by api-client.js in English; swap its words.
function translateAccountMenu() {
  document.querySelectorAll('#userDropdown a, #userDropdown .role-chip').forEach(el => {
    if (!el.dataset.en) el.dataset.en = el.textContent.trim();
    el.textContent = T(el.dataset.en);
  });
}

function setDashLang(lang) {
  dashLang = lang;
  try { localStorage.setItem('site-language', lang); } catch (e) { /* private mode: lasts for this visit */ }
  applyDashLang();
  if (!me) return; // still on the login screen
  renderBanner();
  renderPhoneCard();
  if (productsView) { const rows = productsView.rows; buildView(); productsView.setRows(rows); }
  if (lastOrders) renderOrders(lastOrders);
}
document.querySelectorAll('[data-dash-lang]').forEach(b => b.addEventListener('click', () => setDashLang(b.dataset.dashLang)));
applyDashLang();

const APPROVAL = {
  pending: ['In review', 'draft'],
  approved: ['Approved', 'published'],
  rejected: ['Rejected', 'out']
}; // the words are translated with T() where they are shown

function isLive(r) {
  return r.approval_status === 'approved' && me.merchant_status === 'verified' && !!r.in_stock;
}

let sendCooldownTimer = null;
function renderPhoneCard() {
  const card = $('phoneCard');
  if (!phoneSmsCheck || me.phone_verified_at) { card.style.display = 'none'; return; }
  card.style.display = 'block';
  $('phoneCardText').innerHTML = me.phone
    ? T('We texted a 6-digit code to <strong>{phone}</strong>. Enter it below to confirm the number is yours. Wrong number? Fix it in <em>Shop Details</em>.', { phone: esc(me.phone) })
    : T('Add your mobile number in <em>Shop Details</em>, then we will text you a code.');
  $('phoneSendBtn').disabled = !me.phone;
}
function setPhoneMsg(text, kind) {
  const el = $('phoneMsg');
  el.textContent = text || '';
  el.className = 'phone-msg' + (kind ? ' ' + kind : '');
}
function startCooldown(seconds) {
  const btn = $('phoneSendBtn');
  clearInterval(sendCooldownTimer);
  let left = seconds;
  const tick = () => {
    btn.disabled = left > 0 || !me.phone;
    btn.textContent = left > 0 ? T('Send again in {n}s', { n: left }) : T('Send code again');
    if (left-- <= 0) clearInterval(sendCooldownTimer);
  };
  tick();
  sendCooldownTimer = setInterval(tick, 1000);
}
async function sendPhoneCode() {
  setPhoneMsg('');
  try {
    const r = await apiFetch('/merchant/phone/send-code', { method: 'POST' });
    if (r.already_verified) { me.phone_verified_at = 'now'; renderPhoneCard(); renderBanner(); return; }
    setPhoneMsg(T('Code sent — check your text messages.'), 'ok');
    startCooldown(r.wait || 60);
  } catch (err) {
    setPhoneMsg(err.message, 'bad');
    if (err.data && err.data.wait) startCooldown(err.data.wait);
  }
}

function renderBanner() {
  const el = $('statusBanner');
  const st = me.merchant_status;
  if (st === 'verified') {
    el.innerHTML = `<div class="merchant-status ok"><strong>${T('✓ Verified merchant')}</strong>${T('Your approved products are visible to everyone in the shop.')}</div>`;
  } else if (st === 'rejected') {
    el.innerHTML = `<div class="merchant-status bad"><strong>${T('Your application was not approved')}</strong>${esc(me.merchant_note || T('Please contact us for details.'))}<br>${T("You can't add or change products right now.")}</div>`;
  } else {
    el.innerHTML = `<div class="merchant-status wait"><strong>${T('Waiting for verification')}</strong>${(me.phone_verified_at || !phoneSmsCheck)
      ? T('Our team is checking your shop.')
      : T('First confirm your phone number below, then our team will check your shop.')} ${T('You can already add products — they will go live once you are verified and each product is approved.')}</div>`;
  }
  $('shopName').textContent = me.business_name || T('My Shop');
  $('addProductBtn').disabled = st === 'rejected';
}

async function openProductModal(item) {
  let cats = [];
  try { cats = (await apiFetch('/shop/categories')).categories.map(c => c.name); } catch (e) { /* the list stays empty */ }
  openEntityModal({
    label: T('Product'), item, withGallery: 'photos',
    fields: [
      { key: 'title', label: T('Product name'), required: true },
      { key: 'category', label: T('Category'), type: 'select', required: true,
        options: [{ value: '', label: cats.length ? T('Choose a category…') : T('No categories yet — ask the shop admin') }, ...cats.concat(item && item.category && !cats.includes(item.category) ? [item.category] : []).map(c => ({ value: c, label: c }))],
        hint: T('Categories are set by the shop admin. Choose the one that fits your product.') },
      { key: 'origin', label: T('Made in (e.g. Harar)') },
      { key: 'era', label: T('Era or style (optional, e.g. Traditional, Handmade 2025)') },
      { key: 'price_etb', label: T('Price (Ethiopian birr, Br)'), type: 'number', step: '0.01', min: 0, required: true, parse: 'float' },
      { key: 'stock_qty', label: T('How many do you have in stock?'), type: 'number', step: '1', min: 0, required: true, parse: 'int', default: 1, hint: T('When you sell out, set this to 0 — the product leaves the shop until you add more stock.') },
      { key: 'description', label: T('Description'), type: 'textarea', rows: 4, hint: T('Materials, size, how it is made, the story behind it.') },
    ],
    request: (payload, isEdit, it) => isEdit
      ? apiFetch(`/merchant/products/${it.id}`, { method: 'PUT', body: JSON.stringify(payload) })
      : apiFetch('/merchant/products', { method: 'POST', body: JSON.stringify(payload) }),
    onSaved: refreshProducts
  });
}

const ORDER_LABEL = { paid: ['Paid — please deliver', 'draft'], shipped: ['Shipped', 'published'], delivered: ['Delivered', 'published'] };
async function refreshOrders() {
  const { orders } = await apiFetch('/merchant/orders');
  lastOrders = orders;
  renderOrders(orders);
}
function renderOrders(orders) {
  const open = orders.filter(o => o.status === 'paid').length;
  const b = $('ordersBadge'); b.style.display = open ? '' : 'none'; b.textContent = open;
  $('ordersList').innerHTML = orders.length ? orders.map(o => {
    const [t, k] = ORDER_LABEL[o.status] || [o.status, 'draft'];
    return `<div class="order-card"><div class="order-head"><strong>${esc(o.code)}</strong> ${badge(T(t), k)}<span class="sub-note">${fmtDate(o.created_at)}</span></div>
      <div class="order-body"><div>${o.items.map(i => `<div>${esc(i.title)} × ${i.qty} <span class="sub-note">${money(i.price_etb * i.qty)}</span></div>`).join('')}
        <div class="order-sub">${T('Your items total:')} <strong>${money(o.subtotal_etb)}</strong></div></div>
        <div><strong>${esc(o.name)}</strong><br><a href="tel:${esc(o.phone)}">${esc(o.phone)}</a><br>${esc(o.address)}<br>${esc(o.city)}, ${esc(o.country)}${o.notes ? `<br><span class="sub-note">${T('Note:')} ${esc(o.notes)}</span>` : ''}</div></div></div>`;
  }).join('') : `<p class="overview-empty">${T('No paid orders yet.')}</p>`;
}
async function refreshProducts() {
  productsView.setRows((await apiFetch('/merchant/products')).items);
}

function buildView() {
  productsView = new TableView({
    mount: 'productsTable', searchPlaceholder: T('Search my products…'),
    emptyText: T('You have no products yet — click "+ Add Product".'),
    searchText: r => [r.title, r.category, r.origin, r.description].join(' ').toLowerCase(),
    filters: [
      { id: 'status', label: T('Review status'), allLabel: T('All statuses'),
        options: () => [{ value: 'pending', label: T('In review') }, { value: 'approved', label: T('Approved') }, { value: 'rejected', label: T('Rejected') }],
        test: (r, v) => r.approval_status === v }
    ],
    defaultSort: { key: 'added', dir: 'desc' },
    columns: [
      { key: 'photo', label: T('Photo'), html: r => thumb(r.image_url) },
      { key: 'title', label: T('Product'), sort: r => r.title, cls: 'wrap', html: r => `<strong>${esc(r.title)}</strong><span class="sub-note">${esc(r.category)}</span>` },
      { key: 'price', label: T('Price'), sort: r => r.price_etb, html: r => money(r.price_etb) },
      { key: 'stock', label: T('Stock'), sort: r => r.stock_qty, html: r => `<input type="number" class="stock-input" min="0" step="1" value="${r.stock_qty}" data-change="stock" data-id="${r.id}" aria-label="Stock for ${esc(r.title)}"><span class="sub-note">${r.stock_qty > 0 ? T('in stock') : T('sold out')}</span>` },
      { key: 'status', label: T('Review'), sort: r => r.approval_status, cls: 'wrap', html: r => {
          const [t, k] = APPROVAL[r.approval_status] || [r.approval_status, 'draft'];
          const reason = r.approval_status === 'rejected' && r.rejection_reason
            ? `<span class="sub-note">${T('Reason: {reason}', { reason: esc(r.rejection_reason) })}<br>${T('Edit the product to send it for review again.')}</span>` : '';
          return badge(T(t), k) + reason;
        } },
      { key: 'live', label: T('In shop?'), sort: r => isLive(r) ? 1 : 0, cls: 'wrap', html: r => {
          if (isLive(r)) return badge(T('Live'), 'published');
          if (r.approval_status === 'approved' && me.merchant_status !== 'verified') return `<span class="sub-note">${T('Hidden until you are verified')}</span>`;
          if (r.approval_status === 'approved' && !r.in_stock) return `<span class="sub-note">${T('Hidden: sold out — add stock to bring it back')}</span>`;
          return `<span class="sub-note">${T('Not yet')}</span>`;
        } },
      { key: 'added', label: T('Added'), sort: r => r.id, html: r => fmtDate(r.created_at) },
      { key: 'actions', label: '', html: r => me.merchant_status === 'rejected'
          ? `<div class="admin-row-actions"><button class="admin-delete-btn" data-action="delete" data-id="${r.id}">${T('Delete')}</button></div>`
          : rowButtons(r) }
    ],
    onChange: {
      stock: async (r, el) => {
        const n = Number(el.value);
        if (!Number.isInteger(n) || n < 0) { toast(T('Stock must be a whole number, 0 or more.'), 'error'); return refreshProducts(); }
        try { await apiFetch(`/merchant/products/${r.id}`, { method: 'PUT', body: JSON.stringify({ stock_qty: n }) }); toast(n > 0 ? T('Stock updated') : T('Marked sold out — hidden from the shop')); }
        catch (err) { toast(err.message, 'error'); }
        refreshProducts();
      }
    },
    actions: {
      edit: r => openProductModal(r),
      delete: r => confirmDelete(`"${r.title}"`, `/merchant/products/${r.id}`, refreshProducts)
    }
  });
}

function fillProfile() {
  $('p_business_name').value = me.business_name || '';
  $('p_location').value = me.location || '';
  $('p_phone').value = me.phone || '';
  $('p_bio').value = me.bio || '';
}

function wireControls() {
  $('adminTabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.admin-tab');
    if (tab) showPanel(tab.dataset.panel);
  });
  $('addProductBtn').addEventListener('click', () => openProductModal(null));
  $('phoneSendBtn').addEventListener('click', sendPhoneCode);
  $('phoneForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    setPhoneMsg('');
    const code = $('phoneCode').value.trim();
    if (!/^\d{6}$/.test(code)) { setPhoneMsg(T('Please enter the 6-digit code.'), 'bad'); return; }
    try {
      const r = await apiFetch('/merchant/phone/verify', { method: 'POST', body: JSON.stringify({ code }) });
      me = r.user; Auth.setSession(Auth.getToken(), me);
      $('phoneCode').value = '';
      renderPhoneCard(); renderBanner();
      toast(T('Phone number confirmed ✓'));
    } catch (err) { setPhoneMsg(err.message, 'bad'); }
  });
  $('modalOverlay').addEventListener('click', (e) => { if (e.target === $('modalOverlay')) $('entityCancel') ? $('entityCancel').click() : closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('modalOverlay').classList.contains('open')) { $('entityCancel') ? $('entityCancel').click() : closeModal(); } });

  $('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameChanged = $('p_business_name').value.trim() !== (me.business_name || '');
    const phoneNow = $('p_phone').value.replace(/[\s\-().]/g, '');
    const phoneChangedNow = phoneNow !== (me.phone || '').replace(/[\s\-().]/g, '') && phoneNow !== '0' + (me.phone || '').slice(4);
    if ((nameChanged || phoneChangedNow) && me.merchant_status === 'verified' &&
        !confirm(T('Changing your shop name or phone number removes your verified badge until our team checks it again, and your products are hidden meanwhile. Continue?'))) return;
    try {
      const res = await apiFetch('/merchant/profile', { method: 'PUT', body: JSON.stringify({
        business_name: $('p_business_name').value, location: $('p_location').value,
        phone: $('p_phone').value, bio: $('p_bio').value
      }) });
      const phoneChanged = res.user.phone !== me.phone;
      me = res.user;
      Auth.setSession(Auth.getToken(), me);
      renderBanner(); renderPhoneCard(); fillProfile(); refreshProducts(); refreshOrders().catch(() => {});
      toast(res.badge_reset ? T('Saved — your shop will be verified again') : T('Details saved'));
      if (phoneChanged && phoneSmsCheck) { showPanel('panel-products'); sendPhoneCode(); }
    } catch (err) { toast(err.message, 'error'); }
  });
}

function showGate(message) {
  const msgEl = $('adminGateMessage');
  msgEl.setAttribute('data-t', '');   // so the language switch re-translates it
  msgEl.dataset.en = message;
  msgEl.textContent = T(message);
  $('adminGateWrap').style.display = 'block';
  $('adminShell').style.display = 'none';
}

async function boot() {
  if (!Auth.isLoggedIn()) return showGate('Log in with your merchant account to manage your products.');
  try {
    const { user, features } = await apiFetch('/auth/me');
    phoneSmsCheck = !!(features && features.phone_sms_check);
    Auth.setSession(Auth.getToken(), user);
    renderAccountNav();
    translateAccountMenu();
    if (user.role !== 'merchant') return showGate("This page is for merchant accounts. Your account is not a merchant account.");
    me = user;
  } catch (err) {
    if (/reach the server/i.test(err.message)) return showGate(err.message);
    Auth.logout();
    renderAccountNav();
    return showGate('Your session has expired. Please log in again.');
  }

  $('adminShell').style.display = 'block';
  buildView();
  wireControls();
  renderBanner();
  renderPhoneCard();
  fillProfile();
  try { await refreshProducts(); } catch (err) { toast(err.message, 'error'); }
  refreshOrders().catch(() => {});
}

boot();
