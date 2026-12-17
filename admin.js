// admin.js — logic for admin.html
//
// Shared helpers (toast, TableView, photo upload field, add/edit modal, badge, ...)
// live in ui-kit.js, which admin.html loads first. This file holds one section per tab
// plus the boot code that checks the visitor really is an admin.
//
/* ------------------------------------------------------------------ */
/* 5. Tabs                                                              */
/* ------------------------------------------------------------------ */
let shopView, toursView, tripsView, magazineView, usersView, inquiriesView, requestsView, merchantsView, ordersView, bookingsView;

/* ---------- Overview ---------- */
function setTabBadge(id, count) {
  const el = $(id);
  if (!el) return;
  el.style.display = count > 0 ? '' : 'none';
  el.textContent = count;
}
const ROLE_LABEL = { admin: 'Admin', traveler: 'Traveler', merchant: 'Merchant' };
const APPROVAL_BADGE = { pending: ['Needs review', 'draft'], approved: ['Approved', 'published'], rejected: ['Rejected', 'out'] };
const MERCHANT_BADGE = { pending: ['Awaiting verification', 'draft'], verified: ['✓ Verified', 'published'], rejected: ['Rejected', 'out'] };

async function refreshStats() {
  const data = await apiFetch('/admin/stats');
  const s = data.stats;
  const cards = [
    { label: 'Products', value: s.products_total, sub: `${s.products_in_stock} in stock`, go: 'panel-shop' },
    { label: 'Tours', value: s.tours_total, sub: `${s.tours_published} published`, go: 'panel-tours' },
    { label: 'Magazine posts', value: s.posts_total, sub: `${s.posts_published} published`, go: 'panel-magazine' },
    { label: 'Products to review', value: s.products_pending, sub: 'waiting for your approval', go: 'panel-shop', attention: s.products_pending > 0, filter: { view: 'shop', id: 'approval', value: 'pending' } },
    { label: 'Merchants to verify', value: s.merchants_pending, sub: `${s.merchants_total} merchants in total`, go: 'panel-merchants', attention: s.merchants_pending > 0 },
    { label: 'Travelers', value: s.travelers_total, sub: `${s.users_total} accounts in total` + (s.unconfirmed_total ? ` · ${s.unconfirmed_total} unfinished sign-up${s.unconfirmed_total === 1 ? '' : 's'} not counted` : ''), go: 'panel-users' },
    { label: 'New trip requests', value: s.requests_new, sub: `${s.requests_total} in total`, go: 'panel-requests', attention: s.requests_new > 0 },
    { label: 'New inquiries', value: s.inquiries_new, sub: `${s.inquiries_total} in total`, go: 'panel-inquiries', attention: s.inquiries_new > 0 }
  ];
  $('statGrid').innerHTML = cards.map(c => `
    <button class="stat-card ${c.attention ? 'attention' : ''}" data-go="${c.go}" ${c.filter ? `data-filter-view="${c.filter.view}" data-filter-id="${c.filter.id}" data-filter-value="${c.filter.value}"` : ''}>
      <span class="stat-value">${c.value}</span>
      <span class="stat-label">${esc(c.label)}</span>
      <span class="stat-sub">${esc(c.sub)}</span>
    </button>`).join('');

  const bb = $('bookingBadge'); bb.style.display = s.bookings_new > 0 ? '' : 'none'; bb.textContent = s.bookings_new;
  const ob = $('orderBadge'); ob.style.display = s.orders_new > 0 ? '' : 'none'; ob.textContent = s.orders_new;
  const badgeEl = $('inquiryBadge');
  badgeEl.style.display = s.inquiries_new > 0 ? '' : 'none';
  badgeEl.textContent = s.inquiries_new;

  setTabBadge('merchantBadge', s.merchants_pending);
  setTabBadge('requestBadge', s.requests_new);
  setTabBadge('shopBadge', s.products_pending);

  $('recentInquiries').innerHTML = data.recent_inquiries.length
    ? data.recent_inquiries.map(i => `
        <div class="overview-row">
          <div><strong>${esc(i.name)}</strong>
            <div class="sub">${esc(i.items.map(it => it.title).join(', '))}</div></div>
          <div style="text-align:right">${badge(i.status, i.status)}<div class="sub">${fmtDate(i.created_at)}</div></div>
        </div>`).join('')
    : '<p class="overview-empty">No inquiries yet. They appear here when visitors send their cart from the shop.</p>';

  $('recentUsers').innerHTML = data.recent_users.length
    ? data.recent_users.map(u => `
        <div class="overview-row">
          <div><strong>${esc(u.full_name)}</strong><div class="sub">${esc(u.email)}</div></div>
          <div style="text-align:right">${badge(ROLE_LABEL[u.role] || u.role, u.role)}<div class="sub">${fmtDate(u.created_at)}</div></div>
        </div>`).join('')
    : '<p class="overview-empty">No accounts yet.</p>';
}

/* ---------- Shop ---------- */
let shopCategories = [];
async function loadCategories() {
  try { shopCategories = (await apiFetch('/shop/categories')).categories; } catch (e) { /* keep the old list */ }
  return shopCategories;
}
async function openShopModal(item) {
  await loadCategories();
  openEntityModal({
    label: 'Product', item, withGallery: 'photos',
    fields: [
      { key: 'title', label: 'Title', required: true },
      { key: 'category', label: 'Category', required: true, hint: 'Click one below, or type a new name — it is added to your list automatically.',
        chips: shopCategories.map(c => c.name) },
      { key: 'era', label: 'Era (e.g. Early 20th Century)' },
      { key: 'origin', label: 'Origin (e.g. Harar)' },
      { key: 'price_etb', label: 'Price (Ethiopian birr, Br)', type: 'number', step: '0.01', min: 0, required: true, parse: 'float' },
      { key: 'stock_qty', label: 'Quantity in stock', type: 'number', step: '1', min: 0, required: true, parse: 'int', default: 1, hint: 'When this reaches 0 the product is hidden from the shop until you add more.' },
      { key: 'description', label: 'Description', type: 'textarea', rows: 3 }
    ],
    request: (payload, isEdit, it) => isEdit
      ? apiFetch(`/shop/${it.id}`, { method: 'PUT', body: JSON.stringify(payload) })
      : apiFetch('/shop', { method: 'POST', body: JSON.stringify(payload) }),
    onSaved: () => { refreshShop(); refreshMerchants(); refreshStats(); }
  });
}
/* Manage categories: add new ones, rename, delete unused ones */
async function openCategoryManager() {
  await loadCategories();
  const draw = (msg = '') => {
    openModal(`
      <h3>Product categories</h3>
      <p class="field-hint">These are the choices shown when adding a product and the filter buttons in the shop. Renaming a category also moves its products to the new name. A category can be deleted once no product uses it.</p>
      <form id="catAddForm" class="cat-add"><input id="catNew" maxlength="40" placeholder="New category, e.g. Spices" aria-label="New category name"><button class="btn btn-primary" type="submit">Add</button></form>
      <div class="cat-msg" id="catMsg" role="status">${esc(msg)}</div>
      <ul class="cat-list">${shopCategories.length ? shopCategories.map(c => `
        <li data-id="${c.id}"><span class="cat-name">${esc(c.name)}</span><span class="cat-count">${c.products} product${c.products === 1 ? '' : 's'}</span>
          <button class="btn btn-ghost cat-edit" data-id="${c.id}" data-name="${esc(c.name)}" type="button">Rename</button>
          <button class="btn btn-ghost cat-del" data-id="${c.id}" data-name="${esc(c.name)}" type="button">Delete</button></li>`).join('') : '<li class="cat-empty">No categories yet.</li>'}</ul>
      <div class="admin-modal-actions"><button class="btn btn-primary" type="button" id="catDone">Done</button></div>`);
    $('catDone').addEventListener('click', closeModal);
    $('catAddForm').addEventListener('submit', async e => {
      e.preventDefault();
      try { shopCategories = (await apiFetch('/shop/categories', { method: 'POST', body: JSON.stringify({ name: $('catNew').value }) })).categories; draw('Category added.'); }
      catch (err) { $('catMsg').textContent = err.message; $('catMsg').classList.add('error'); }
    });
    document.querySelectorAll('.cat-edit').forEach(b => b.addEventListener('click', () => {
      const li = b.closest('li');
      li.innerHTML = `<form class="cat-rename"><input maxlength="40" value="${esc(b.dataset.name)}" aria-label="New name for ${esc(b.dataset.name)}">
        <button class="btn btn-primary" type="submit">Save</button><button class="btn btn-ghost cat-cancel" type="button">Cancel</button></form>`;
      const input = li.querySelector('input');
      input.focus(); input.select();
      li.querySelector('.cat-cancel').addEventListener('click', () => draw());
      li.querySelector('form').addEventListener('submit', async e => {
        e.preventDefault();
        const name = input.value.trim();
        if (!name || name === b.dataset.name) return draw();
        try { shopCategories = (await apiFetch(`/shop/categories/${b.dataset.id}`, { method: 'PUT', body: JSON.stringify({ name }) })).categories; draw(`Renamed to "${name}".`); refreshShop(); }
        catch (err) { $('catMsg').textContent = err.message; $('catMsg').classList.add('error'); }
      });
    }));
    document.querySelectorAll('.cat-del').forEach(b => b.addEventListener('click', async () => {
      if (!confirm(`Delete the category "${b.dataset.name}"?`)) return;
      try { shopCategories = (await apiFetch(`/shop/categories/${b.dataset.id}`, { method: 'DELETE' })).categories; draw('Category deleted.'); }
      catch (err) { $('catMsg').textContent = err.message; $('catMsg').classList.add('error'); }
    }));
    $('catNew').focus();
  };
  draw();
}
let phoneSmsCheck = false; // PHONE_SMS_CHECK in server/.env — when off, phone numbers aren't confirmed by SMS
async function refreshMerchants() { const r = await apiFetch('/admin/merchants'); phoneSmsCheck = !!r.phone_sms_check; merchantsView.setRows(r.merchants); }
async function setMerchantStatus(r, status, note = '', forcePhone = false) {
  try {
    await apiFetch(`/admin/merchants/${r.id}/status`, { method: 'PUT', body: JSON.stringify({ status, note, force_phone: forcePhone }) });
    toast(status === 'verified' ? `${r.business_name} is now verified` : 'Merchant updated');
    refreshMerchants(); refreshShop(); refreshUsers(); refreshStats();
  } catch (err) {
    if (err.code === 'PHONE_NOT_CONFIRMED') {
      // Texts sometimes fail to arrive; let the admin verify anyway if they confirmed the number another way.
      if (confirm(`${r.business_name} has not confirmed their phone (${r.phone || 'none'}) by SMS yet.\n\nVerify anyway? Only do this if you have checked the number another way, e.g. by calling them.`)) {
        setMerchantStatus(r, status, note, true);
      }
      return;
    }
    toast(err.message, 'error');
  }
}
async function reviewProduct(r, status) {
  let reason = '';
  if (status === 'rejected') {
    reason = prompt(`Why is "${r.title}" being rejected? The merchant will see this.`, '');
    if (reason === null) return;
    if (!reason.trim()) { toast('Please give a short reason.', 'error'); return; }
  }
  try {
    await apiFetch(`/admin/products/${r.id}/approval`, { method: 'PUT', body: JSON.stringify({ status, reason }) });
    toast(status === 'approved' ? 'Product approved' : 'Product rejected');
    refreshShop(); refreshMerchants(); refreshStats();
  } catch (err) { toast(err.message, 'error'); }
}
async function refreshShop() { shopView.setRows((await apiFetch('/shop?all=1')).items); }

/* ---------- Tours ---------- */
function openTourModal(item, kind) {
  const isTrip = kind ? kind === 'trip' : !!(item && item.trip_start);
  const common = [
    { key: 'slug', label: 'Short name for links (lowercase letters, numbers, dashes)', required: true, pattern: '[a-z0-9\\-]+', title: 'Lowercase letters, numbers and dashes only' },
    { key: 'tag', label: 'Tag (e.g. Historic North)', required: true },
    { key: 'title', label: 'Title', required: true },
    { key: 'duration', label: 'Duration (e.g. 2 days)', required: true },
    { key: 'pace', label: 'Pace (e.g. Easy pace)', required: true },
    { key: 'group_size', label: 'Group size / style (e.g. Small group)', required: true },
    { key: 'description', label: 'Description', type: 'textarea', rows: 4, required: true }
  ];
  const tripFields = [
    { key: 'trip_start', label: 'Trip date — first day (pick the Gregorian date; the Ethiopian date is shown below)', type: 'date', required: true, hint: 'After the last day this trip disappears from the Tours page automatically.' },
    { key: 'trip_end', label: 'Trip date — last day (if it lasts more than one day)', type: 'date' },
    { key: 'price_single', label: 'Price per person (birr)', type: 'number', step: '1', min: 0, parse: 'float', required: true },
    { key: 'price_couple', label: 'Price per couple (birr, optional)', type: 'number', step: '1', min: 0, parse: 'float' },
    { key: 'bookings_open', label: 'Accept bookings (untick to close this trip, e.g. when it is full)', type: 'checkbox' }
  ];
  const tail = [
    { key: 'sort_order', label: 'Sort order (smaller numbers appear first)', type: 'number', parse: 'int', default: 0 },
    { key: 'published', label: 'Published (visible on the Tours page)', type: 'checkbox' }
  ];
  openEntityModal({
    label: isTrip ? 'Upcoming trip' : 'Tour', item, withGallery: true,
    fields: [...common, ...(isTrip ? tripFields : []), ...tail],
    request: async (payload, isEdit, it) => {
      const res = await (isEdit
        ? apiFetch(`/tours/${it.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : apiFetch('/tours', { method: 'POST', body: JSON.stringify(payload) }));
      // Safety net: an old server that was not restarted silently ignores the extra photos/videos.
      const saved = res && res.tour && res.tour.media;
      if (payload.media && payload.media.length && (!Array.isArray(saved) || saved.length !== payload.media.length)) {
        throw new Error('The server did not save the extra photos and videos. It is probably still running the old version — close the server window, run "npm start" again, then try once more.');
      }
      return res;
    },
    onSaved: () => { refreshTours(); refreshStats(); }
  });
}
async function refreshTours() {
  const all = (await apiFetch('/tours?all=1')).tours;
  toursView.setRows(all.filter(t => !t.trip_start));
  tripsView.setRows(all.filter(t => !!t.trip_start));
}

/* ---------- Magazine ---------- */
function openPostModal(item) {
  openEntityModal({
    label: 'Post', item, withImage: true, withArticle: true,
    fields: [
      { key: 'tag', label: 'Tag (e.g. Culture)', required: true, suggestions: unique(magazineView.rows.map(r => r.tag)) },
      { key: 'title', label: 'Title', required: true },
      { key: 'excerpt', label: 'Short summary shown on the Magazine page', type: 'textarea', rows: 2, required: true },
      { key: 'published', label: 'Published', type: 'checkbox' }
    ],
    request: (payload, isEdit, it) => isEdit
      ? apiFetch(`/magazine/${it.id}`, { method: 'PUT', body: JSON.stringify(payload) })
      : apiFetch('/magazine', { method: 'POST', body: JSON.stringify(payload) }),
    onSaved: () => { refreshMagazine(); refreshStats(); }
  });
}
async function refreshMagazine() { magazineView.setRows((await apiFetch('/magazine?all=1')).posts); }

/* ---------- Payment accounts ---------- */
let payAccounts = [];
function renderPayList() {
  $('payList').innerHTML = payAccounts.length ? payAccounts.map((x, i) => `<div class="pay-acct pay-${x.type}">
      <span class="pay-kind">${x.type === 'mobile' ? 'Mobile banking' : 'Bank transfer'}</span>
      <strong class="pay-provider">${esc(x.provider)}</strong>
      ${x.holder ? `<span class="pay-holder">${esc(x.holder)}</span>` : ''}
      <span class="pay-number">${esc(x.number)}</span>
      <button type="button" class="admin-link-btn" data-pay-del="${i}">Remove</button></div>`).join('')
    : '<p class="sub-note">No accounts yet — add your first one below.</p>';
}
function initPayment() {
  $('payList').addEventListener('click', e => { const b = e.target.closest('[data-pay-del]'); if (b) { payAccounts.splice(+b.dataset.payDel, 1); renderPayList(); } });
  $('payForm').addEventListener('submit', e => {
    e.preventDefault();
    if (payAccounts.length >= 12) return toast('You can add up to 12 accounts.', 'error');
    payAccounts.push({ type: $('payType').value, provider: $('payProvider').value.trim(), holder: $('payHolder').value.trim(), number: $('payNumber').value.trim() });
    ['payProvider', 'payHolder', 'payNumber'].forEach(id => { $(id).value = ''; });
    renderPayList();
    toast('Added — press "Save payment details" to publish it');
  });
  $('paySave').addEventListener('click', async () => {
    try {
      const res = await apiFetch('/admin/settings', { method: 'PUT', body: JSON.stringify({ pay_accounts: JSON.stringify(payAccounts), pay_instructions: $('payInstructions').value.trim() }) });
      updateCachedSettings(res.settings);
      toast('Payment details saved — customers can see them now');
    } catch (err) { toast(/Unknown setting/i.test(err.message) ? 'The server is running old code. Stop it (Ctrl+C) and start it again with npm start, then save again.' : err.message, 'error'); }
  });
}

/* ---------- Site Appearance ---------- */
const SETTING_FIELDS = ['hero_title', 'hero_subtitle', 'accent_color', 'contact_email', 'contact_phone', 'social_tiktok', 'social_instagram', 'social_youtube', 'delivery_fee_addis'];

// Logo pictures: { url (saved), file (chosen, not yet uploaded), obj (preview address) } for each slot.
const LOGO_SLOTS = [['logo_url', 'Logo for dark mode', 'on-dark', 'Shown on the dark background'], ['logo_light_url', 'Logo for light mode (optional)', 'on-light', 'Shown on the light background']];
const logoState = { logo_url: { url: '', file: null, obj: null }, logo_light_url: { url: '', file: null, obj: null } };

function renderLogoPickers() {
  const src = (k) => logoState[k].obj || (logoState[k].url ? imgUrl(logoState[k].url) : '');
  $('logoPickers').innerHTML = LOGO_SLOTS.map(([k, title, cls, note]) => {
    // The light slot previews the dark-mode logo when it has none of its own, so you can see how it will look.
    const shown = src(k) || (k === 'logo_light_url' ? src('logo_url') : '');
    return `<div class="logo-pick"><h4>${title}</h4>
      <div class="logo-prev ${cls}">${shown ? `<img src="${esc(shown)}" alt="">` : `<span>${k === 'logo_url' ? 'Built-in Ethiopia Travelers logo' : 'Same as dark-mode logo'}</span>`}</div>
      <div class="logo-actions"><button type="button" class="btn-ghost" data-logo-pick="${k}">${src(k) ? 'Change' : 'Choose'} picture</button>
      ${src(k) ? `<button type="button" class="btn-ghost" data-logo-clear="${k}">Remove</button>` : ''}</div></div>`;
  }).join('');
}
function initLogoPickers() {
  $('logoPickers').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-logo-pick]'), clear = e.target.closest('[data-logo-clear]');
    if (clear) { const st = logoState[clear.dataset.logoClear]; st.obj && URL.revokeObjectURL(st.obj); Object.assign(st, { url: '', file: null, obj: null }); renderLogoPickers(); return; }
    if (!pick) return;
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp';
    input.addEventListener('change', async () => {
      const f = input.files[0]; if (!f) return;
      if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast('Please choose a PNG, JPG or WEBP picture.', 'error'); return; }
      if (f.size > MAX_UPLOAD_BYTES) { toast('That picture is too large (maximum 8 MB).', 'error'); return; }
      const st = logoState[pick.dataset.logoPick]; st.obj && URL.revokeObjectURL(st.obj);
      st.file = f; st.obj = URL.createObjectURL(f); renderLogoPickers();
    });
    input.click();
  });
}

async function loadSettings() {
  const s = (await apiFetch('/admin/settings')).settings;
  LOGO_SLOTS.forEach(([k]) => { Object.assign(logoState[k], { url: s[k] || '', file: null, obj: null }); });
  renderLogoPickers();
  SETTING_FIELDS.forEach(k => { $('set_' + k).value = s[k] || (k === 'accent_color' ? '#d8b24a' : ''); });
  payAccounts = payAccountsList(s).filter(x => !x.legacy);
  $('payInstructions').value = s.pay_instructions || '';
  renderPayList();
}

/* ---------- Users ---------- */
async function refreshUsers() { usersView.setRows((await apiFetch('/admin/users')).users); }

/* ---------- Inquiries ---------- */
async function refreshBookings() { bookingsView.setRows((await apiFetch('/admin/bookings')).bookings); }
const BOOKING_STATUS = { awaiting_payment: 'Awaiting payment', payment_submitted: 'Payment sent — check it', paid: 'Approve — payment correct', rejected: 'Reject — fake / wrong payment', cancelled: 'Cancelled' };
// In the status dropdown, states the customer sets by themselves are shown only while the row is in them.
const STATUS_ONLY_WHEN_CURRENT = ['payment_submitted', 'awaiting_fee'];
const statusOptions = (map, cur) => Object.entries(map).filter(([v]) => !STATUS_ONLY_WHEN_CURRENT.includes(v) || v === cur).map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}</option>`).join('');
async function refreshOrders() { ordersView.setRows((await apiFetch('/admin/orders')).orders); }
const ORDER_STATUS = { awaiting_fee: 'Delivery fee needed', awaiting_payment: 'Awaiting payment', payment_submitted: 'Payment sent — check it', paid: 'Approve — payment correct', rejected: 'Reject — fake / wrong payment', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
async function refreshRequests() { requestsView.setRows((await apiFetch('/admin/requests')).requests); }
async function refreshInquiries() { inquiriesView.setRows((await apiFetch('/admin/inquiries')).inquiries); }
// Older inquiries were saved in dollars; they are shown converted at the same 190 rate used for the products.
function inquiryTotal(i) { return i.items.reduce((sum, it) => sum + (it.price_etb != null ? Number(it.price_etb) || 0 : (Number(it.price_usd) || 0) * 190), 0); }

/* ------------------------------------------------------------------ */
/* 6. Boot                                                              */
/* ------------------------------------------------------------------ */
function buildViews() {
  shopView = new TableView({
    mount: 'shopTable', searchPlaceholder: 'Search products…', emptyText: 'No products yet — click "+ Add Product".',
    searchText: r => [r.title, r.category, r.era, r.origin, r.description, r.merchant_name].join(' ').toLowerCase(),
    filters: [
      { id: 'category', label: 'Category', allLabel: 'All categories',
        options: rows => unique(rows.map(r => r.category)).sort().map(v => ({ value: v, label: v })),
        test: (r, v) => r.category === v },
      { id: 'stock', label: 'Stock', allLabel: 'All stock',
        options: () => [{ value: 'in', label: 'In stock' }, { value: 'out', label: 'Out of stock' }],
        test: (r, v) => v === 'in' ? !!r.in_stock : !r.in_stock },
      { id: 'approval', label: 'Review status', allLabel: 'All review statuses',
        options: () => [{ value: 'pending', label: 'Needs review' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }],
        test: (r, v) => r.approval_status === v },
      { id: 'seller', label: 'Seller', allLabel: 'All sellers',
        options: rows => [{ value: '__shop', label: 'EthiopiaTravelers (us)' }, ...unique(rows.filter(r => r.merchant_id).map(r => r.merchant_name)).sort().map(v => ({ value: v, label: v }))],
        test: (r, v) => v === '__shop' ? !r.merchant_id : r.merchant_name === v }
    ],
    defaultSort: { key: 'added', dir: 'desc' },
    columns: [
      { key: 'photo', label: 'Photo', html: r => thumb(r.image_url) },
      { key: 'title', label: 'Title', cls: 'wrap', sort: r => r.title, html: r => `<strong>${esc(r.title)}</strong>` },
      { key: 'category', label: 'Category', sort: r => r.category, html: r => esc(r.category) },
      { key: 'price', label: 'Price', sort: r => r.price_etb, html: r => money(r.price_etb) },
      { key: 'seller', label: 'Seller', cls: 'wrap', sort: r => r.merchant_name || '', html: r => r.merchant_id
          ? `${esc(r.merchant_name)} ${r.merchant_status === 'verified' ? '<span class="verified-tick" title="Verified merchant">✓</span>' : '<span class="sub-note">(not verified)</span>'}`
          : '<span class="sub-note">Our shop</span>' },
      { key: 'approval', label: 'Review', sort: r => r.approval_status, html: r => {
          const [t, k] = APPROVAL_BADGE[r.approval_status] || [r.approval_status, 'draft'];
          return badge(t, k) + (r.approval_status === 'rejected' && r.rejection_reason ? `<div class="sub-note">${esc(r.rejection_reason)}</div>` : '');
        } },
      { key: 'stock', label: 'Stock', sort: r => r.stock_qty, html: r => r.stock_qty > 0 ? badge(`${r.stock_qty} in stock`, 'published') : badge('Sold out', 'out') },
      { key: 'added', label: 'Added', sort: r => r.id, html: r => fmtDate(r.created_at) },
      { key: 'actions', label: '', html: r => rowButtons(r,
          (r.approval_status !== 'approved' ? `<button class="admin-edit-btn" data-action="approve" data-id="${r.id}">Approve</button>` : '') +
          (r.approval_status !== 'rejected' && r.merchant_id ? `<button class="admin-delete-btn" data-action="reject" data-id="${r.id}">Reject</button>` : '')) }
    ],
    actions: {
      approve: r => reviewProduct(r, 'approved'),
      reject: r => reviewProduct(r, 'rejected'),
      edit: r => openShopModal(r),
      delete: r => confirmDelete(`"${r.title}"`, `/shop/${r.id}`, () => { refreshShop(); refreshMerchants(); refreshStats(); })
    }
  });

  toursView = new TableView({
    mount: 'toursTable', searchPlaceholder: 'Search tours…', emptyText: 'No tours yet — click "+ Add Tour".',
    searchText: r => [r.title, r.tag, r.slug, r.description].join(' ').toLowerCase(),
    filters: [
      { id: 'status', label: 'Status', allLabel: 'All statuses',
        options: () => [{ value: 'pub', label: 'Published' }, { value: 'draft', label: 'Draft' }],
        test: (r, v) => v === 'pub' ? !!r.published : !r.published }
    ],
    defaultSort: { key: 'order', dir: 'asc' },
    columns: [
      { key: 'photo', label: 'Photo', html: r => thumb(r.image_url) },
      { key: 'title', label: 'Title', sort: r => r.title, html: r => `<strong>${esc(r.title)}</strong>${(r.media && r.media.length) ? `<span class="sub-note">${r.media.filter(m => m.kind === 'image').length} photos · ${r.media.filter(m => m.kind !== 'image').length} videos in gallery</span>` : ''}` },
      { key: 'tag', label: 'Tag', sort: r => r.tag, html: r => esc(r.tag) },
      { key: 'duration', label: 'Duration', sort: r => r.duration, html: r => esc(r.duration) },
      { key: 'order', label: 'Order', sort: r => r.sort_order, html: r => r.sort_order },
      { key: 'status', label: 'Status', sort: r => r.published ? 1 : 0, html: publishedBadge },
      { key: 'actions', label: '', html: r => rowButtons(r) }
    ],
    actions: {
      edit: r => openTourModal(r, 'tour'),
      delete: r => confirmDelete(`the tour "${r.title}"`, `/tours/${r.id}`, () => { refreshTours(); refreshStats(); })
    }
  });

  tripsView = new TableView({
    mount: 'tripsTable', searchPlaceholder: 'Search upcoming trips…', emptyText: 'No upcoming trips yet — click "+ Add Upcoming Trip".',
    searchText: r => [r.title, r.tag, r.slug, r.description].join(' ').toLowerCase(),
    filters: [
      { id: 'state', label: 'State', allLabel: 'All trips',
        options: () => [{ value: 'up', label: 'Upcoming' }, { value: 'closed', label: 'Booking closed' }, { value: 'past', label: 'Past (expired)' }],
        test: (r, v) => v === 'past' ? !!r.expired : v === 'closed' ? (!r.expired && !r.bookings_open) : !r.expired }
    ],
    defaultSort: { key: 'trip', dir: 'asc' },
    columns: [
      { key: 'photo', label: 'Photo', html: r => thumb(r.image_url) },
      { key: 'title', label: 'Title', sort: r => r.title, html: r => `<strong>${esc(r.title)}</strong>` },
      { key: 'trip', label: 'Dated trip', sort: r => r.trip_start || '', html: r => !r.trip_start ? '<span class="sub-note">—</span>' : `${esc(tripDates(r.trip_start, r.trip_end))}<span class="sub-note">${esc(tripDatesEth(r.trip_start, r.trip_end))}</span>${r.expired ? ' ' + badge('Expired', 'out') : (r.bookings_open ? '' : ' ' + badge('Booking closed', 'draft'))}<span class="sub-note">${[r.price_single != null ? money(r.price_single) + ' / person' : '', r.price_couple != null ? money(r.price_couple) + ' / couple' : ''].filter(Boolean).join(' · ')}</span>${r.expired ? '' : `<button type="button" class="admin-link-btn" data-action="togglebook" data-id="${r.id}">${r.bookings_open ? 'Close booking' : 'Reopen booking'}</button>`}` },
      { key: 'status', label: 'Status', sort: r => r.published ? 1 : 0, html: publishedBadge },
      { key: 'actions', label: '', html: r => rowButtons(r) }
    ],
    actions: {
      togglebook: async r => {
        try { await apiFetch(`/tours/${r.id}`, { method: 'PUT', body: JSON.stringify({ bookings_open: !r.bookings_open }) }); toast(r.bookings_open ? 'Booking closed for this trip' : 'Booking reopened'); refreshTours(); }
        catch (err) { toast(err.message, 'error'); }
      },
      edit: r => openTourModal(r, 'trip'),
      delete: r => confirmDelete(`the trip "${r.title}"`, `/tours/${r.id}`, () => { refreshTours(); refreshStats(); })
    }
  });

  magazineView = new TableView({
    mount: 'magazineTable', searchPlaceholder: 'Search posts…', emptyText: 'No posts yet — click "+ Add Post".',
    searchText: r => [r.title, r.tag, r.excerpt, r.body].join(' ').toLowerCase(),
    filters: [
      { id: 'tag', label: 'Tag', allLabel: 'All tags',
        options: rows => unique(rows.map(r => r.tag)).sort().map(v => ({ value: v, label: v })),
        test: (r, v) => r.tag === v },
      { id: 'status', label: 'Status', allLabel: 'All statuses',
        options: () => [{ value: 'pub', label: 'Published' }, { value: 'draft', label: 'Draft' }],
        test: (r, v) => v === 'pub' ? !!r.published : !r.published }
    ],
    defaultSort: { key: 'date', dir: 'desc' },
    columns: [
      { key: 'photo', label: 'Photo', html: r => thumb(r.image_url) },
      { key: 'title', label: 'Title', sort: r => r.title, html: r => `<strong>${esc(r.title)}</strong>` },
      { key: 'tag', label: 'Tag', sort: r => r.tag, html: r => esc(r.tag) },
      { key: 'date', label: 'Date', sort: r => r.id, html: r => fmtDate(r.created_at) },
      { key: 'status', label: 'Status', sort: r => r.published ? 1 : 0, html: publishedBadge },
      { key: 'actions', label: '', html: r => rowButtons(r) }
    ],
    actions: {
      edit: r => openPostModal(r),
      delete: r => confirmDelete(`the post "${r.title}"`, `/magazine/${r.id}`, () => { refreshMagazine(); refreshStats(); })
    }
  });

  const me = Auth.getUser();
  const isCountedUser = r => r.role === 'admin' || !!r.email_verified_at;
  usersView = new TableView({
    mount: 'usersTable', searchPlaceholder: 'Search users…', emptyText: 'No users yet.',
    searchText: r => [r.full_name, r.email].join(' ').toLowerCase(),
    filters: [
      // People who never typed their email code aren't counted as users: "All users" hides them,
      // and "Unfinished sign-ups" lists them so they can be deleted.
      { id: 'role', label: 'Role', allLabel: 'All users',
        options: (rows) => {
          const unfinished = rows.filter(r => !isCountedUser(r)).length;
          return [{ value: 'admin', label: 'Admins' }, { value: 'traveler', label: 'Travelers' }, { value: 'merchant', label: 'Merchants' },
            ...(unfinished ? [{ value: 'unfinished', label: `Unfinished sign-ups (${unfinished})` }] : [])];
        },
        whenAll: r => isCountedUser(r),
        test: (r, v) => v === 'unfinished' ? !isCountedUser(r) : (r.role === v && isCountedUser(r)) }
    ],
    defaultSort: { key: 'joined', dir: 'desc' },
    columns: [
      { key: 'name', label: 'Name', sort: r => r.full_name, html: r => `<strong>${esc(r.full_name)}</strong>${me && r.id === me.id ? ' <span style="color:var(--stone-dim)">(you)</span>' : ''}` },
      { key: 'email', label: 'Email', sort: r => r.email, cls: 'wrap', html: r => esc(r.email) + (r.email_verified_at ? '' : '<div class="sub-note"><span class="warn-text">email not confirmed yet</span></div>') },
      { key: 'role', label: 'Role', sort: r => r.role, html: r => badge(ROLE_LABEL[r.role] || r.role, r.role) },
      { key: 'joined', label: 'Joined', sort: r => r.id, html: r => fmtDate(r.created_at) },
      // No "Make admin" button: new admins can't be created from the website.
      // Another admin (never yourself) can still have admin access removed.
      // Admins can't be deleted (remove admin access first) and nobody can delete themselves.
      { key: 'actions', label: '', html: r => (me && r.id === me.id) ? '' :
          r.role === 'admin' ? `<div class="admin-row-actions"><button class="admin-edit-btn" data-action="removeAdmin" data-id="${r.id}">Remove admin</button></div>`
          : `<div class="admin-row-actions"><button class="admin-delete-btn" data-action="deleteUser" data-id="${r.id}">Delete</button></div>` }
    ],
    actions: {
      deleteUser: async (r) => {
        let p;
        try { p = await apiFetch(`/admin/users/${r.id}/delete-preview`); } catch (err) { return toast(err.message, 'error'); }
        const kept = [p.orders && `${p.orders} order${p.orders === 1 ? '' : 's'}`, p.bookings && `${p.bookings} booking${p.bookings === 1 ? '' : 's'}`,
          p.requests && `${p.requests} trip request${p.requests === 1 ? '' : 's'}`].filter(Boolean);
        const lines = [`Delete the account of ${r.full_name} (${r.email})?`, '', 'They will be logged out and can no longer log in. This cannot be undone.'];
        if (p.products) lines.push(`Their ${p.products} product${p.products === 1 ? '' : 's'} will be removed from the shop.`);
        if (kept.length) lines.push(`Their ${kept.join(', ')} will be kept in your records.`);
        if (!confirm(lines.join('\n'))) return;
        try {
          const res = await apiFetch(`/admin/users/${r.id}`, { method: 'DELETE' });
          toast(`Account deleted${res.products_removed ? ` (and ${res.products_removed} product${res.products_removed === 1 ? '' : 's'})` : ''}`);
          refreshUsers(); refreshStats();
          refreshMerchants();
          if (res.products_removed) refreshShop();
        } catch (err) { toast(err.message, 'error'); }
      },
      removeAdmin: async (r) => {
        if (!confirm(`Remove admin access from ${r.full_name}?`)) return;
        try {
          await apiFetch(`/admin/users/${r.id}/role`, { method: 'PUT', body: JSON.stringify({ role: 'traveler' }) });
          toast('Role updated');
          refreshUsers();
        } catch (err) { toast(err.message, 'error'); }
      }
    }
  });

  merchantsView = new TableView({
    mount: 'merchantsTable', searchPlaceholder: 'Search merchants…', emptyText: 'No merchants have signed up yet.',
    searchText: r => [r.full_name, r.email, r.business_name, r.location, r.phone].join(' ').toLowerCase(),
    filters: [
      { id: 'status', label: 'Status', allLabel: 'All statuses',
        options: () => [{ value: 'pending', label: 'Awaiting verification' }, { value: 'verified', label: 'Verified' }, { value: 'rejected', label: 'Rejected' }],
        test: (r, v) => r.merchant_status === v }
    ],
    defaultSort: { key: 'joined', dir: 'desc' },
    columns: [
      { key: 'biz', label: 'Shop', sort: r => r.business_name || '', cls: 'wrap', html: r => `<strong>${esc(r.business_name)}</strong><div class="sub-note">${esc(r.location)}</div>` },
      { key: 'owner', label: 'Owner', sort: r => r.full_name, cls: 'wrap', html: r => `${esc(r.full_name)}<div class="sub-note">${esc(r.email)}</div><div class="sub-note">${r.phone ? `<a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>` : 'no phone'} ${!phoneSmsCheck ? '' : r.phone_verified_at ? '<span class="verified-tick" title="Confirmed by SMS code">✓ confirmed</span>' : '<span class="warn-text">not confirmed</span>'}</div>` },
      { key: 'bio', label: 'About', cls: 'wrap', html: r => r.bio ? `<span class="clamp">${esc(r.bio)}</span>` : '—' },
      { key: 'products', label: 'Products', sort: r => r.products_total, html: r => `${r.products_total}${r.products_pending ? ` <span class="sub-note">(${r.products_pending} to review)</span>` : ''}` },
      { key: 'status', label: 'Badge', sort: r => r.merchant_status || '', html: r => {
          const [t, k] = MERCHANT_BADGE[r.merchant_status] || [r.merchant_status, 'draft'];
          return badge(t, k) + (r.merchant_status === 'rejected' && r.merchant_note ? `<div class="sub-note">${esc(r.merchant_note)}</div>` : '');
        } },
      { key: 'joined', label: 'Joined', sort: r => r.id, html: r => fmtDate(r.created_at) },
      { key: 'actions', label: '', html: r => `<div class="admin-row-actions">
          ${r.merchant_status !== 'verified' ? `<button class="admin-edit-btn" data-action="verify" data-id="${r.id}">Verify</button>` : `<button class="admin-edit-btn" data-action="revoke" data-id="${r.id}">Remove badge</button>`}
          ${r.merchant_status !== 'rejected' ? `<button class="admin-delete-btn" data-action="rejectMerchant" data-id="${r.id}">Reject</button>` : ''}
        </div>` }
    ],
    actions: {
      verify: r => setMerchantStatus(r, 'verified'),
      revoke: r => { if (confirm(`Remove the verified badge from ${r.business_name}? Their products will disappear from the shop until they are verified again.`)) setMerchantStatus(r, 'pending'); },
      rejectMerchant: r => {
        const note = prompt(`Why is ${r.business_name} being rejected? The merchant will see this.`, '');
        if (note === null) return;
        if (!note.trim()) { toast('Please give a short reason.', 'error'); return; }
        setMerchantStatus(r, 'rejected', note.trim());
      }
    }
  });

  bookingsView = new TableView({
    mount: 'bookingsTable', searchPlaceholder: 'Search bookings (number, name, phone, trip…)', emptyText: 'No bookings yet. They appear here when travellers book a dated trip.',
    searchText: r => [r.code, r.name, r.email, r.phone, r.tour_title, r.payment_ref].join(' ').toLowerCase(),
    filters: [{ id: 'status', label: 'Status', allLabel: 'All statuses', options: () => Object.entries(BOOKING_STATUS).map(([value, label]) => ({ value, label })), test: (r, v) => r.status === v }],
    defaultSort: { key: 'date', dir: 'desc' },
    columns: [
      { key: 'code', label: 'Booking', sort: r => r.id, html: r => `<strong>${esc(r.code)}</strong><br><span class="sub-note">${fmtDate(r.created_at)}</span>` },
      { key: 'trip', label: 'Trip', cls: 'wrap', sort: r => r.trip_start, html: r => `<strong>${esc(r.tour_title)}</strong><br><span class="sub-note">${esc(tripDates(r.trip_start, r.trip_end))}</span>` },
      { key: 'who', label: 'Traveller', cls: 'wrap', html: r => `<strong>${esc(r.name)}</strong><br><span class="sub-note">${esc(r.phone)}<br>${esc(r.email)}</span>${r.notes ? `<br><span class="sub-note">Note: ${esc(r.notes)}</span>` : ''}` },
      { key: 'people', label: 'People', sort: r => r.people, html: r => `${r.people}<span class="sub-note">${[r.singles ? r.singles + ' single' : '', r.couples ? r.couples + ' couple' + (r.couples > 1 ? 's' : '') : ''].filter(Boolean).join(' + ')}</span>` },
      { key: 'total', label: 'Total', sort: r => r.total_etb, html: r => `<strong>${money(r.total_etb)}</strong>` },
      { key: 'pay', label: 'Payment', cls: 'wrap', html: r => `${r.payment_ref ? `Ref: ${esc(r.payment_ref)}<br>` : ''}${r.receipt_url ? `<a href="${esc(imgUrl(r.receipt_url))}" target="_blank" rel="noopener">View receipt</a>` : (r.payment_ref ? '' : '<span class="sub-note">Nothing sent yet</span>')}` },
      { key: 'paidat', label: 'Payment uploaded', sort: r => r.payment_at || '', html: r => r.payment_at ? `<strong>${esc(fmtDateTime(r.payment_at))}</strong>` : '<span class="sub-note">Not yet</span>' },
      { key: 'status', label: 'Status', sort: r => r.status, html: r => `
          <select data-change="bstatus" data-id="${r.id}" style="padding:6px 10px; font-size:0.82rem;" ${['cancelled', 'rejected'].includes(r.status) ? 'disabled' : ''}>
            ${statusOptions(BOOKING_STATUS, r.status)}
          </select>` }
    ],
    onChange: {
      bstatus: async (r, el) => {
        if (el.value === 'rejected' && !confirm(`Reject the payment for booking ${r.code}? Use this for a fake or wrong receipt. The customer is told the payment was not accepted, and it cannot be reopened.`)) { el.value = r.status; return; }
        if (el.value === 'cancelled' && !confirm(`Cancel booking ${r.code}? The places are released and it cannot be reopened.`)) { el.value = r.status; return; }
        try {
          await apiFetch(`/admin/bookings/${r.id}/status`, { method: 'PUT', body: JSON.stringify({ status: el.value }) });
          toast('Booking updated');
          refreshBookings(); refreshTours(); refreshStats();
        } catch (err) { toast(err.message, 'error'); el.value = r.status; }
      }
    }
  });

  ordersView = new TableView({
    mount: 'ordersTable', searchPlaceholder: 'Search orders (number, name, phone…)', emptyText: 'No orders yet. They appear here when customers check out.',
    searchText: r => [r.code, r.name, r.email, r.phone, r.city, r.payment_ref, r.items.map(i => i.title).join(' ')].join(' ').toLowerCase(),
    filters: [{ id: 'status', label: 'Status', allLabel: 'All statuses', options: () => Object.entries(ORDER_STATUS).map(([value, label]) => ({ value, label })), test: (r, v) => r.status === v }],
    defaultSort: { key: 'date', dir: 'desc' },
    columns: [
      { key: 'code', label: 'Order', sort: r => r.id, html: r => `<strong>${esc(r.code)}</strong><br><span class="sub-note">${fmtDate(r.created_at)}</span>` },
      { key: 'who', label: 'Customer', cls: 'wrap', html: r => `<strong>${esc(r.name)}</strong><br><span class="sub-note">${esc(r.phone)}<br>${esc(r.email)}</span>` },
      { key: 'to', label: 'Deliver to', cls: 'wrap', html: r => `${esc(r.address)}<br><span class="sub-note">${esc(r.city)}, ${esc(r.country)}</span>${r.notes ? `<br><span class="sub-note">Note: ${esc(r.notes)}</span>` : ''}` },
      { key: 'items', label: 'Items', cls: 'wrap', html: r => r.items.map(i => `${esc(i.title)} × ${i.qty}<span class="sub-note"> ${i.merchant_name ? '· ' + esc(i.merchant_name) : '· our shop'}</span>`).join('<br>') },
      { key: 'fee', label: 'Delivery fee', html: r => {
          const locked = ['paid', 'shipped', 'delivered', 'cancelled', 'rejected'].includes(r.status);
          const zone = r.delivery_zone === 'addis' ? 'Addis Ababa' : r.delivery_zone === 'international' ? 'Outside Ethiopia' : 'Other Ethiopian town';
          return `<input type="number" min="0" step="1" class="stock-input" style="width:96px" value="${r.delivery_fee == null ? '' : r.delivery_fee}" placeholder="Set fee" data-change="ofee" data-id="${r.id}" ${locked ? 'disabled' : ''} aria-label="Delivery fee for ${esc(r.code)}"><span class="sub-note">${zone}${r.delivery_fee == null ? ' — enter the fee to let the customer pay' : ''}</span>`;
        } },
      { key: 'total', label: 'Total', sort: r => r.total_etb, html: r => `<strong>${money(r.total_etb)}</strong>` },
      { key: 'pay', label: 'Payment', cls: 'wrap', html: r => `${r.payment_method === 'card' ? 'Card' : 'Transfer'}${r.payment_ref ? `<br><span class="sub-note">Ref: ${esc(r.payment_ref)}</span>` : ''}${r.receipt_url ? `<br><a href="${esc(imgUrl(r.receipt_url))}" target="_blank" rel="noopener">View receipt</a>` : ''}` },
      { key: 'paidat', label: 'Payment uploaded', sort: r => r.payment_at || '', html: r => r.payment_at ? `<strong>${esc(fmtDateTime(r.payment_at))}</strong>` : '<span class="sub-note">Not yet</span>' },
      { key: 'status', label: 'Status', sort: r => r.status, html: r => `
          <select data-change="ostatus" data-id="${r.id}" style="padding:6px 10px; font-size:0.82rem;" ${['cancelled', 'rejected'].includes(r.status) ? 'disabled' : ''}>
            ${statusOptions(ORDER_STATUS, r.status)}
          </select>` }
    ],
    onChange: {
      ofee: async (r, el) => {
        if (el.value === '') return;
        try {
          await apiFetch(`/admin/orders/${r.id}/fee`, { method: 'PUT', body: JSON.stringify({ delivery_fee: el.value }) });
          toast('Delivery fee saved — the customer can now pay');
          refreshOrders(); refreshStats();
        } catch (err) { toast(err.message, 'error'); refreshOrders(); }
      },
      ostatus: async (r, el) => {
        if (el.value === 'rejected' && !confirm(`Reject the payment for order ${r.code}? Use this for a fake or wrong receipt. The items go back in stock and it cannot be reopened.`)) { el.value = r.status; return; }
        if (el.value === 'cancelled' && !confirm(`Cancel order ${r.code}? The items go back in stock and the order cannot be reopened.`)) { el.value = r.status; return; }
        try {
          await apiFetch(`/admin/orders/${r.id}/status`, { method: 'PUT', body: JSON.stringify({ status: el.value }) });
          toast('Order updated');
          refreshOrders(); refreshShop(); refreshStats();
        } catch (err) { toast(err.message, 'error'); el.value = r.status; }
      }
    }
  });

  // Trip requests from the Contact page form
  const REQ_STATUS = { new: 'New', replied: 'Replied', done: 'Done' };
  requestsView = new TableView({
    mount: 'requestsTable', searchPlaceholder: 'Search requests…', emptyText: 'No trip requests yet. They appear here when visitors send the form on the Contact page.',
    searchText: r => [r.name, r.email, r.phone, r.tour_title, r.dates, r.message].join(' ').toLowerCase(),
    filters: [
      { id: 'status', label: 'Status', allLabel: 'All statuses',
        options: () => Object.entries(REQ_STATUS).map(([value, label]) => ({ value, label })),
        test: (r, v) => r.status === v }
    ],
    defaultSort: { key: 'date', dir: 'desc' },
    columns: [
      { key: 'from', label: 'From', sort: r => r.name, cls: 'wrap', html: r => `<strong>${esc(r.name)}</strong>
          <div class="sub-note"><a href="mailto:${esc(r.email)}?subject=${encodeURIComponent('Your EthiopiaTravelers trip request' + (r.tour_title ? ' — ' + r.tour_title : ''))}">${esc(r.email)}</a></div>
          ${r.phone ? `<div class="sub-note"><a href="tel:${esc(r.phone)}">${esc(r.phone)}</a></div>` : ''}` },
      { key: 'tour', label: 'Tour', sort: r => r.tour_title || '', cls: 'wrap', html: r => esc(r.tour_title || 'Not sure yet') },
      { key: 'travelers', label: 'People', sort: r => r.travelers || 0, html: r => esc(String(r.travelers || 1)) },
      { key: 'dates', label: 'Dates', cls: 'wrap', html: r => esc(r.dates || '—') },
      { key: 'message', label: 'Message', cls: 'wrap', html: r => r.message ? esc(r.message).replace(/\n/g, '<br>') : '—' },
      { key: 'status', label: 'Status', sort: r => r.status, html: r => `
          <select data-change="status" data-id="${r.id}" style="padding:6px 10px; font-size:0.82rem;">
            ${Object.entries(REQ_STATUS).map(([v, l]) => `<option value="${v}" ${r.status === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>` },
      { key: 'date', label: 'Received', sort: r => r.id, html: r => fmtDate(r.created_at) }
    ],
    onChange: {
      status: async (r, el) => {
        try {
          await apiFetch(`/admin/requests/${r.id}/status`, { method: 'PUT', body: JSON.stringify({ status: el.value }) });
          r.status = el.value;
          toast('Status updated');
          refreshStats();
        } catch (err) { toast(err.message, 'error'); el.value = r.status; }
      }
    }
  });

  inquiriesView = new TableView({
    mount: 'inquiriesTable', searchPlaceholder: 'Search inquiries…', emptyText: 'No inquiries yet.',
    searchText: r => [r.name, r.email, r.message, r.items.map(i => i.title).join(' ')].join(' ').toLowerCase(),
    filters: [
      { id: 'status', label: 'Status', allLabel: 'All statuses',
        options: () => [{ value: 'new', label: 'New' }, { value: 'contacted', label: 'Contacted' }, { value: 'closed', label: 'Closed' }],
        test: (r, v) => r.status === v }
    ],
    defaultSort: { key: 'date', dir: 'desc' },
    columns: [
      { key: 'from', label: 'From', sort: r => r.name, html: r => `<strong>${esc(r.name)}</strong><br><span style="color:var(--stone-dim); font-size:0.8rem;">${esc(r.email)}</span>` },
      { key: 'items', label: 'Items', cls: 'wrap', html: r => esc(r.items.map(i => i.title).join(', ')) },
      { key: 'value', label: 'Value', sort: r => inquiryTotal(r), html: r => money(inquiryTotal(r)) },
      { key: 'message', label: 'Message', cls: 'wrap', html: r => esc(r.message) || '—' },
      { key: 'status', label: 'Status', sort: r => r.status, html: r => `
          <select data-change="status" data-id="${r.id}" style="padding:6px 10px; font-size:0.82rem;">
            ${['new', 'contacted', 'closed'].map(s => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}
          </select>` },
      { key: 'date', label: 'Date', sort: r => r.id, html: r => fmtDate(r.created_at) }
    ],
    onChange: {
      status: async (r, el) => {
        try {
          await apiFetch(`/admin/inquiries/${r.id}/status`, { method: 'PUT', body: JSON.stringify({ status: el.value }) });
          r.status = el.value;
          toast('Status updated');
          refreshStats();
        } catch (err) { toast(err.message, 'error'); el.value = r.status; }
      }
    }
  });
}

function wireStaticControls() {
  // tabs
  $('adminTabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.admin-tab');
    if (tab) showPanel(tab.dataset.panel);
  });
  // clickable stat cards on the Overview
  $('statGrid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-go]');
    if (!card) return;
    showPanel(card.dataset.go);
    if (card.dataset.filterId && shopView) {           // e.g. "Products to review" opens the Shop tab pre-filtered
      const sel = shopView.mount.querySelector(`select[data-filter="${card.dataset.filterId}"]`);
      if (sel) { sel.value = card.dataset.filterValue; shopView.filterValues[card.dataset.filterId] = sel.value; shopView.renderBody(); }
    }
  });
  // add buttons
  $('addShopBtn').addEventListener('click', () => openShopModal(null));
  $('manageCatsBtn').addEventListener('click', openCategoryManager);
  $('addTourBtn').addEventListener('click', () => openTourModal(null, 'tour'));
  $('addTripBtn').addEventListener('click', () => openTourModal(null, 'trip'));
  $('addPostBtn').addEventListener('click', () => openPostModal(null));
  $('quickAddProduct').addEventListener('click', () => openShopModal(null));
  $('quickAddTour').addEventListener('click', () => openTourModal(null, 'tour'));
  $('quickAddPost').addEventListener('click', () => openPostModal(null));
  // modal: click outside / Escape to close
  $('modalOverlay').addEventListener('click', (e) => { if (e.target === $('modalOverlay')) $('entityCancel') ? $('entityCancel').click() : closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('modalOverlay').classList.contains('open')) { $('entityCancel') ? $('entityCancel').click() : closeModal(); } });

  initAboutEditor();
  initHomeEditor();
  initBackupPanel();
  initEmailPanel();
  initThingsEditor();
  initLogoPickers();
  initPayment();

  // settings form
  $('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {};
    SETTING_FIELDS.forEach(k => { payload[k] = $('set_' + k).value.trim(); });
    ['social_tiktok', 'social_instagram', 'social_youtube'].forEach(k => { if (payload[k] && !/^https?:\/\//i.test(payload[k])) payload[k] = 'https://' + payload[k]; });   // allow typing without https://
    try {
      for (const [k] of LOGO_SLOTS) {                       // upload newly chosen logo pictures first
        const st = logoState[k];
        if (st.file) { const fd = new FormData(); fd.append('image', st.file, st.file.name); st.url = (await apiFetch(UPLOAD_PATH, { method: 'POST', body: fd })).url; st.file = null; }
        payload[k] = st.url || '';
      }
      const res = await apiFetch('/admin/settings', { method: 'PUT', body: JSON.stringify(payload) });
      updateCachedSettings(res.settings); // the accent color changes immediately on this page too
      LOGO_SLOTS.forEach(([k]) => { const st = logoState[k]; st.obj && URL.revokeObjectURL(st.obj); st.obj = null; });
      renderLogoPickers();
      toast('Settings saved — they are now live on the site');
    } catch (err) {
      // "Unknown setting" = the server is still running older code: it must be restarted after updating the site files.
      toast(/Unknown setting/i.test(err.message) ? 'The server is running old code. Stop it (Ctrl+C) and start it again with npm start, then save again.' : err.message, 'error');
    }
  });
}

function showGate(message) {
  $('adminGateMessage').textContent = message;
  $('adminGateWrap').style.display = 'block';
  $('adminShell').style.display = 'none';
}

async function boot() {
  if (!Auth.isLoggedIn()) return showGate('You need to log in with an admin account to view this page.');

  // Ask the server who we are (the browser's saved copy could be old or edited).
  try {
    const { user } = await apiFetch('/auth/me');
    Auth.setSession(Auth.getToken(), user);
    renderAccountNav();
    if (user.role !== 'admin') return showGate("You're logged in, but this account doesn't have admin access.");
  } catch (err) {
    if (/reach the server/i.test(err.message)) return showGate(err.message);
    Auth.logout();
    renderAccountNav();
    return showGate('Your session has expired. Please log in again.');
  }

  $('adminShell').style.display = 'block';
  buildViews();
  wireStaticControls();

  const jobs = [refreshStats(), refreshShop(), refreshTours(), refreshMagazine(), loadSettings(), loadAbout(), loadHome(), loadThings(), refreshUsers(), refreshInquiries(), refreshRequests(), refreshMerchants(), refreshOrders(), refreshBookings()];
  const results = await Promise.allSettled(jobs);
  const failed = results.find(r => r.status === 'rejected');
  if (failed) toast(failed.reason.message || 'Some data could not be loaded.', 'error');
}

boot();


/* Live Ethiopian-calendar preview under the trip date fields */
document.addEventListener('input', e => {
  if (!e.target || (e.target.id !== 'f_trip_start' && e.target.id !== 'f_trip_end')) return;
  const s = document.getElementById('f_trip_start'), en = document.getElementById('f_trip_end');
  let box = document.getElementById('ethPreview');
  if (!box) { box = document.createElement('p'); box.id = 'ethPreview'; box.className = 'field-hint'; en.closest('.form-field').appendChild(box); }
  box.textContent = s.value ? 'Ethiopian calendar: ' + tripDatesEth(s.value, en.value || s.value) : '';
});
