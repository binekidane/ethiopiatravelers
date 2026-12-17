// ui-kit.js — shared building blocks for the admin page AND the merchant dashboard
//
// Used by admin.js and merchant.js (load it after api-client.js).
//
// Layout of this file:
//   1. small helpers (toast messages, dates, thumbnails)
//   2. TableView: a reusable table with search, filters and click-to-sort headers
//   3. image upload field (pick a photo from your computer, shrink it, upload it)
//   4. a reusable add/edit form (modal) used for products, tours and posts

// It relies on api-client.js (apiFetch, Auth, esc, imgUrl, ...) loaded before it.

const $ = (id) => document.getElementById(id);

// Page language for these shared pieces. merchant.js sets UI_DICT to its Amharic
// word list when the artisan picks አማርኛ; the admin page leaves it empty (English).
// ut('Showing {a} of {b}', { a: 3, b: 9 }) looks up the text, then fills in the {names}.
let UI_DICT = null;
function ut(text, vars) {
  const out = (UI_DICT && UI_DICT[text]) || text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : out;
}

/* ------------------------------------------------------------------ */
/* 1. Helpers                                                          */
/* ------------------------------------------------------------------ */
function toast(message, type = 'ok') {
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' error' : '');
  el.textContent = message;
  $('toastWrap').appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3000);
}

// SQLite stores times as "YYYY-MM-DD HH:MM:SS" in UTC.
function fmtDateTime(s) {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T') + 'Z');
  return isNaN(d) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
function fmtDate(s) {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T') + 'Z');
  return isNaN(d) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
// All prices on the site are in Ethiopian birr.
function money(n) { return 'Br ' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
function unique(list) { return [...new Set(list.filter(Boolean))]; }

function thumb(url) {
  return url
    ? `<img class="thumb" src="${esc(imgUrl(url))}" alt="" loading="lazy">`
    : `<div class="thumb thumb-empty">${ut('No photo')}</div>`;
}
function badge(text, kind) { return `<span class="badge badge-${kind}">${esc(text)}</span>`; }
function publishedBadge(r) { return r.published ? badge('Published', 'published') : badge('Draft', 'draft'); }

function showPanel(id) {
  document.querySelectorAll('.admin-tab').forEach(t => t.classList.toggle('active', t.dataset.panel === id));
  document.querySelectorAll('.admin-panel').forEach(p => p.classList.toggle('active', p.id === id));
}

/* ---- modal ---- */
function openModal(html) {
  $('modalContent').innerHTML = html;
  $('modalOverlay').classList.add('open');
}
function closeModal() {
  $('modalOverlay').classList.remove('open');
  $('modalContent').innerHTML = '';
}

/* ------------------------------------------------------------------ */
/* 2. TableView — search + filters + sortable headers                   */
/* ------------------------------------------------------------------ */
class TableView {
  /*
    cfg = {
      mount: 'elementId',            where the table is drawn
      searchPlaceholder, searchText(row) -> string used for searching,
      filters: [{ id, label, allLabel, options(rows) -> [{value,label}], test(row,value) -> bool }],
      columns: [{ key, label, html(row), sort(row) (optional: makes the header clickable) }],
      defaultSort: { key, dir },
      emptyText,
      actions:  { name: (row, element) => ... }   buttons with data-action="name" data-id="<row id>"
      onChange: { name: (row, element) => ... }   inputs with data-change="name" data-id="<row id>"
    }
  */
  constructor(cfg) {
    this.cfg = cfg;
    this.rows = [];
    this.query = '';
    this.filterValues = {};
    this.sortKey = cfg.defaultSort ? cfg.defaultSort.key : null;
    this.sortDir = cfg.defaultSort ? cfg.defaultSort.dir : 'asc';

    this.mount = $(cfg.mount);
    this.mount.innerHTML = `
      <div class="table-controls">
        <input type="search" placeholder="${esc(cfg.searchPlaceholder || ut('Search…'))}" aria-label="Search">
        ${(cfg.filters || []).map(f => `<select data-filter="${esc(f.id)}" aria-label="${esc(f.label)}"></select>`).join('')}
        <span class="result-count"></span>
      </div>
      <div class="admin-table-wrap">
        <table class="admin-table"><thead></thead><tbody></tbody></table>
      </div>`;
    this.searchEl = this.mount.querySelector('input[type="search"]');
    this.thead = this.mount.querySelector('thead');
    this.tbody = this.mount.querySelector('tbody');
    this.countEl = this.mount.querySelector('.result-count');

    this.searchEl.addEventListener('input', () => {
      this.query = this.searchEl.value.trim().toLowerCase();
      this.renderBody();
    });
    this.mount.querySelectorAll('select[data-filter]').forEach(sel => {
      sel.addEventListener('change', () => { this.filterValues[sel.dataset.filter] = sel.value; this.renderBody(); });
    });
    this.thead.addEventListener('click', (e) => {
      const th = e.target.closest('th[data-sort]');
      if (!th) return;
      if (this.sortKey === th.dataset.sort) this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
      else { this.sortKey = th.dataset.sort; this.sortDir = 'asc'; }
      this.renderHead();
      this.renderBody();
    });
    this.tbody.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      const row = el && this.rowFor(el);
      if (row && cfg.actions && cfg.actions[el.dataset.action]) cfg.actions[el.dataset.action](row, el);
    });
    this.tbody.addEventListener('change', (e) => {
      const el = e.target.closest('[data-change]');
      const row = el && this.rowFor(el);
      if (row && cfg.onChange && cfg.onChange[el.dataset.change]) cfg.onChange[el.dataset.change](row, el);
    });

    this.renderHead();
  }

  rowFor(el) { return this.rows.find(r => String(r.id) === el.dataset.id); }

  setRows(rows) {
    this.rows = rows;
    this.rebuildFilterOptions();
    this.renderBody();
  }

  rebuildFilterOptions() {
    (this.cfg.filters || []).forEach(f => {
      const sel = this.mount.querySelector(`select[data-filter="${f.id}"]`);
      const options = f.options(this.rows);
      const current = this.filterValues[f.id] || '';
      sel.innerHTML = `<option value="">${esc(f.allLabel)}</option>` +
        options.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
      const stillValid = options.some(o => o.value === current);
      sel.value = stillValid ? current : '';
      this.filterValues[f.id] = sel.value;
    });
  }

  visibleRows() {
    let rows = this.rows.filter(r => {
      if (this.query && !this.cfg.searchText(r).includes(this.query)) return false;
      return (this.cfg.filters || []).every(f => {
        const v = this.filterValues[f.id];
        return v ? f.test(r, v) : (!f.whenAll || f.whenAll(r)); // whenAll: what "All" shows (default: everything)
      });
    });
    const col = this.cfg.columns.find(c => c.key === this.sortKey);
    if (col && col.sort) {
      const dir = this.sortDir === 'asc' ? 1 : -1;
      rows = [...rows].sort((a, b) => {
        const va = col.sort(a), vb = col.sort(b);
        const c = (typeof va === 'number' && typeof vb === 'number')
          ? va - vb
          : String(va ?? '').localeCompare(String(vb ?? ''), undefined, { numeric: true, sensitivity: 'base' });
        return c * dir;
      });
    }
    return rows;
  }

  renderHead() {
    this.thead.innerHTML = '<tr>' + this.cfg.columns.map(c => {
      if (!c.sort) return `<th>${esc(c.label)}</th>`;
      const arrow = this.sortKey === c.key ? `<span class="sort-arrow">${this.sortDir === 'asc' ? '▲' : '▼'}</span>` : '';
      return `<th class="sortable" data-sort="${esc(c.key)}">${esc(c.label)}${arrow}</th>`;
    }).join('') + '</tr>';
  }

  renderBody() {
    const rows = this.visibleRows();
    const cols = this.cfg.columns;
    if (rows.length === 0) {
      const msg = this.rows.length ? ut('No matches for your search or filters.') : (this.cfg.emptyText || ut('Nothing here yet.'));
      this.tbody.innerHTML = `<tr><td class="empty-row" colspan="${cols.length}">${esc(msg)}</td></tr>`;
    } else {
      this.tbody.innerHTML = rows.map(r =>
        '<tr>' + cols.map(c => `<td${c.cls ? ` class="${c.cls}"` : ''}>${c.html(r)}</td>`).join('') + '</tr>'
      ).join('');
    }
    const total = this.rows.filter(r => (this.cfg.filters || []).every(f => !f.whenAll || this.filterValues[f.id] || f.whenAll(r))).length;
    this.countEl.textContent = ut('Showing {a} of {b}', { a: rows.length, b: Math.max(total, rows.length) });
  }
}

function rowButtons(r, extra = '') {
  return `<div class="admin-row-actions">${extra}
    <button class="admin-edit-btn" data-action="edit" data-id="${r.id}">${ut('Edit')}</button>
    <button class="admin-delete-btn" data-action="delete" data-id="${r.id}">${ut('Delete')}</button>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* 3. Image field — choose a photo from your computer                   */
/* ------------------------------------------------------------------ */
// Where photos are uploaded. merchant.js changes this to '/merchant/upload'.
let UPLOAD_PATH = '/admin/upload';
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

// Phone/camera photos are often 4–10 MB. Shrink big ones in the browser before
// uploading (max 1600px on the longest side) so pages load fast and storage stays small.
async function prepareImage(file) {
  if (file.type === 'image/gif') return file; // keep animations as they are
  try {
    const bitmap = await createImageBitmap(file);
    const MAX_SIDE = 1600;
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file; // already small enough
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (blob && blob.size < file.size) return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  } catch (e) { /* if anything fails, just upload the original */ }
  return file;
}

function imageFieldHtml() {
  return `
    <div class="form-field image-field">
      <label>Photo</label>
      <div class="image-preview" id="imgPreview"></div>
      <div class="image-field-actions">
        <label class="btn-file">Choose photo from your computer
          <input type="file" id="imgInput" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
        </label>
        <button type="button" class="btn-ghost" id="imgRemove">Remove photo</button>
      </div>
      <p class="hint">JPG, PNG, WEBP or GIF. Large photos are shrunk automatically. You can also drag a photo onto the box.</p>
    </div>`;
}

// Wires up the HTML from imageFieldHtml(). Nothing is uploaded until the form is saved.
function setupImageField(existingUrl) {
  const state = { file: null, objectUrl: null, uploadedUrl: null, removed: false, existing: existingUrl || null };
  const preview = $('imgPreview'), input = $('imgInput'), removeBtn = $('imgRemove');

  function render() {
    let src = null;
    if (state.file) src = state.objectUrl;
    else if (!state.removed && state.existing) src = imgUrl(state.existing);
    preview.innerHTML = src ? `<img src="${esc(src)}" alt="Preview">` : 'No photo yet — choose one from your computer or drag it here.';
    removeBtn.style.display = src ? '' : 'none';
  }

  async function pick(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { toast('Please choose a JPG, PNG, WEBP or GIF image.', 'error'); return; }
    const prepared = await prepareImage(file);
    if (prepared.size > MAX_UPLOAD_BYTES) { toast('That image is too large (maximum 8 MB).', 'error'); return; }
    if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
    state.file = prepared;
    state.objectUrl = URL.createObjectURL(prepared);
    state.uploadedUrl = null;
    state.removed = false;
    render();
  }

  input.addEventListener('change', () => { pick(input.files[0]); input.value = ''; });
  removeBtn.addEventListener('click', () => {
    if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
    state.file = null; state.objectUrl = null; state.uploadedUrl = null; state.removed = true;
    render();
  });
  ['dragenter', 'dragover'].forEach(ev => preview.addEventListener(ev, (e) => { e.preventDefault(); preview.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(ev => preview.addEventListener(ev, (e) => { e.preventDefault(); preview.classList.remove('dragover'); }));
  preview.addEventListener('drop', (e) => pick(e.dataTransfer && e.dataTransfer.files[0]));

  render();

  return {
    // Called when the form is saved. Returns:
    //   undefined → leave the photo as it is,  null → remove it,  "/uploads/…" → use this new photo
    async resolve() {
      if (state.file) {
        if (!state.uploadedUrl) {
          const fd = new FormData();
          fd.append('image', state.file, state.file.name || 'photo.jpg');
          const res = await apiFetch(UPLOAD_PATH, { method: 'POST', body: fd });
          state.uploadedUrl = res.url; // remembered, so a retry after a failed save doesn't upload twice
        }
        return state.uploadedUrl;
      }
      if (state.removed && state.existing) return null;
      return undefined;
    },
    dispose() { if (state.objectUrl) URL.revokeObjectURL(state.objectUrl); }
  };
}


/* ------------------------------------------------------------------ */
/* 3b. Gallery field — several photos + videos for one item (tours)      */
/* ------------------------------------------------------------------ */
const MAX_VIDEO_UPLOAD_BYTES = 80 * 1024 * 1024;
const MAX_GALLERY_ITEMS = 40;

// Same rules the server applies to pasted YouTube / Vimeo links. The server re-checks everything.
function parseVideoLink(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch (e) { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/); id = m && m[1]; }
  }
  if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return 'https://www.youtube-nocookie.com/embed/' + id;
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = u.pathname.match(/(?:^\/video\/|^\/)(\d{5,12})(?:\/|$)/);
    if (m) return 'https://player.vimeo.com/video/' + m[1];
  }
  if (host === 'tiktok.com') {
    const m = u.pathname.match(/\/(?:video|embed\/v2)\/(\d{8,25})/);
    if (m) return 'https://www.tiktok.com/embed/v2/' + m[1];
  }
  if (host === 'instagram.com') {
    const m = u.pathname.match(/\/(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,20})/);
    if (m) return 'https://www.instagram.com/' + (m[1] === 'reels' ? 'reel' : m[1]) + '/' + m[2] + '/embed';
  }
  if (host === 'facebook.com' || host === 'fb.com' || host === 'web.facebook.com') {
    if (u.pathname === '/plugins/video.php' && u.searchParams.get('href')) return parseVideoLink(u.searchParams.get('href'));
    if (/\/(videos|reel|watch)\b/.test(u.pathname) && (/\/(videos|reel)\/\d+/.test(u.pathname) || u.searchParams.get('v'))) {
      const clean = 'https://www.facebook.com' + u.pathname + (u.searchParams.get('v') ? '?v=' + encodeURIComponent(u.searchParams.get('v')) : '');
      return 'https://www.facebook.com/plugins/video.php?show_text=false&href=' + encodeURIComponent(clean);
    }
  }
  return null;
}

function embedLabel(u) {
  u = String(u);
  return /vimeo/.test(u) ? 'Vimeo' : /tiktok/.test(u) ? 'TikTok' : /instagram/.test(u) ? 'Instagram' : /facebook/.test(u) ? 'Facebook' : 'Video';
}

function galleryFieldHtml(photosOnly) {
  return `
    <div class="form-field gallery-field">
      <label>${photosOnly ? ut('Photos') : 'Photos &amp; videos'}</label>
      <div class="gal-drop" id="galDrop">
        <div class="gal-grid" id="galGrid"></div>
        <p class="gal-drop-hint" id="galDropHint">${photosOnly ? ut('Drag photos here, or use the button below.') : 'Drag photos or videos here, or use the buttons below.'}</p>
      </div>
      <div class="image-field-actions">
        <label class="btn-file">${photosOnly ? ut('+ Choose photos') : '+ Choose photos &amp; videos'}
          <input type="file" id="galFiles" accept="${photosOnly ? 'image/png,image/jpeg,image/webp,image/gif' : 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm'}" multiple hidden>
        </label>
        ${photosOnly ? '' : '<button type="button" class="btn-ghost" id="galLinkBtn">🔗 Add video link</button>'}
      </div>
      ${photosOnly ? '' : `<div class="gallery-link-row" id="galLinkRow" style="display:none;">
        <input type="url" id="galLinkInput" placeholder="Paste a YouTube, Vimeo, Facebook, TikTok or Instagram video address">
        <button type="button" class="btn-ghost" id="galLinkAdd">Add</button>
      </div>`}
      ${photosOnly ? `<p class="hint">${ut('Select several photos at once — hold Ctrl (or Shift) in the file window to pick many. The first photo is the <strong>cover</strong> shown in the shop; shoppers can slide through the rest. Use ★ to choose the cover and the arrows to reorder.')}</p><p class="hint gallery-status" id="galStatus"></p>` : ''}
      ${photosOnly ? '' : `<p class="hint">Select as many as you like — hold Ctrl (or Shift) in the file window to pick several. The first photo is the <strong>cover</strong> shown on the Tours page; the rest appear in the tour's gallery. Use ★ to make a photo the cover and the arrows to reorder. Videos: MP4 or WEBM up to 80 MB; for longer ones use a link.</p>
      <p class="hint gallery-status" id="galStatus"></p>`}
    </div>`;
}

// existing = the tour's gallery list [{kind,url}], cover = its main photo url (shown first, as the cover).
function setupGalleryField(existing, cover) {
  let seq = 0;
  const items = [];
  if (cover) items.push({ id: ++seq, kind: 'image', url: cover });
  (existing || []).forEach(m => items.push({ id: ++seq, kind: m.kind, url: m.url }));
  const grid = $('galGrid');
  const setStatus = (t) => { $('galStatus').textContent = t || ''; };
  const coverId = () => { const c = items.find(x => x.kind === 'image'); return c && c.id; };

  function tileMedia(it) {
    if (it.kind === 'image') return `<img src="${esc(it.objectUrl || imgUrl(it.url))}" alt="">`;
    if (it.kind === 'video') return `<video src="${esc(it.objectUrl || imgUrl(it.url))}#t=0.5" preload="metadata" muted playsinline></video><span class="gal-badge">▶ Video</span>`;
    const yt = String(it.url).match(/youtube-nocookie\.com\/embed\/([\w-]+)/);
    return (yt ? `<img src="https://img.youtube.com/vi/${esc(yt[1])}/mqdefault.jpg" alt="">` : `<div class="gal-vimeo">${esc(embedLabel(it.url))}</div>`) + '<span class="gal-badge">▶ Link</span>';
  }
  function render() {
    const cid = coverId();
    grid.innerHTML = items.map((it, i) => `
      <div class="gal-tile" data-id="${it.id}">
        ${tileMedia(it)}
        ${it.id === cid ? `<span class="gal-cover">${ut('★ Cover')}</span>` : ''}
        <div class="gal-tools">
          <button type="button" data-act="left" ${i === 0 ? 'disabled' : ''} aria-label="Move earlier">←</button>
          ${it.kind === 'image' && it.id !== cid ? `<button type="button" data-act="cover" title="${ut('Make this the cover photo')}" aria-label="${ut('Make this the cover photo')}">★</button>` : ''}
          <button type="button" data-act="right" ${i === items.length - 1 ? 'disabled' : ''} aria-label="Move later">→</button>
          <button type="button" data-act="del" aria-label="Remove">✕</button>
        </div>
      </div>`).join('');
    $('galDropHint').style.display = items.length ? 'none' : '';
  }
  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = Number(btn.closest('.gal-tile').dataset.id);
    const i = items.findIndex(x => x.id === id);
    if (btn.dataset.act === 'del') { const [gone] = items.splice(i, 1); if (gone.objectUrl) URL.revokeObjectURL(gone.objectUrl); }
    if (btn.dataset.act === 'cover') { const [it] = items.splice(i, 1); items.unshift(it); }
    if (btn.dataset.act === 'left' && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
    if (btn.dataset.act === 'right' && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
    render();
  });

  async function addFiles(fileList) {
    const files = [...fileList];
    if (items.length + files.length > MAX_GALLERY_ITEMS) { toast(ut('A tour can have at most {n} photos and videos.', { n: MAX_GALLERY_ITEMS }), 'error'); return; }
    for (const file of files) {
      if (/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
        const prepared = await prepareImage(file);
        if (prepared.size > MAX_UPLOAD_BYTES) { toast(ut('"{name}" is too large (maximum 8 MB).', { name: file.name }), 'error'); continue; }
        items.push({ id: ++seq, kind: 'image', file: prepared, objectUrl: URL.createObjectURL(prepared) });
      } else if (/^video\/(mp4|webm)$/.test(file.type) || /\.(mp4|webm)$/i.test(file.name)) {
        if (file.size > MAX_VIDEO_UPLOAD_BYTES) { toast(`"${file.name}" is larger than 80 MB. Upload it to YouTube or Vimeo and add the link instead.`, 'error'); continue; }
        items.push({ id: ++seq, kind: 'video', file, objectUrl: URL.createObjectURL(file) });
      } else toast(ut('"{name}" is not a supported photo (JPG, PNG, WEBP, GIF) or video (MP4, WEBM).', { name: file.name }), 'error');
    }
    render();
  }
  $('galFiles').addEventListener('change', (e) => { const f = e.target.files; addFiles(f).then(() => { e.target.value = ''; }); });
  const drop = $('galDrop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('dragover'); }));
  drop.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });

  if ($('galLinkBtn')) $('galLinkBtn').addEventListener('click', () => {
    const row = $('galLinkRow'); row.style.display = row.style.display === 'none' ? 'flex' : 'none';
    if (row.style.display === 'flex') $('galLinkInput').focus();
  });
  const addLink = () => {
    const embed = parseVideoLink($('galLinkInput').value);
    if (!embed) { toast('That video link is not supported. Use a YouTube, Vimeo, Facebook, TikTok or Instagram video address.', 'error'); return; }
    if (items.length + 1 > MAX_GALLERY_ITEMS) { toast(ut('A tour can have at most {n} photos and videos.', { n: MAX_GALLERY_ITEMS }), 'error'); return; }
    items.push({ id: ++seq, kind: 'embed', url: embed });
    $('galLinkInput').value = ''; $('galLinkRow').style.display = 'none';
    render();
  };
  if ($('galLinkAdd')) {
    $('galLinkAdd').addEventListener('click', addLink);
    $('galLinkInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } });
  }

  render();
  return {
    // Uploads new files one by one, then returns { cover, media }: cover = first photo (or null), media = everything else in order.
    async resolve() {
      const pending = items.filter(it => it.file && !it.url);
      let n = 0;
      for (const it of pending) {
        ++n;
        setStatus(it.kind === 'video' ? `Uploading ${n} of ${pending.length} (video — this can take a moment)…` : ut('Uploading {n} of {m}…', { n, m: pending.length }));
        const fd = new FormData();
        fd.append(it.kind === 'video' ? 'video' : 'image', it.file, it.file.name || (it.kind === 'video' ? 'video.mp4' : 'photo.jpg'));
        const res = await apiFetch(it.kind === 'video' ? '/admin/upload-video' : UPLOAD_PATH, { method: 'POST', body: fd });
        it.url = res.url; // remembered, so a retry after a failed save doesn't upload twice
      }
      setStatus('');
      const cid = coverId();
      const c = items.find(x => x.id === cid);
      return { cover: c ? c.url : null, media: items.filter(x => x.id !== cid).map(it => ({ kind: it.kind, url: it.url })) };
    },
    dispose() { items.forEach(it => it.objectUrl && URL.revokeObjectURL(it.objectUrl)); }
  };
}

/* ------------------------------------------------------------------ */
/* 4. Reusable add/edit form                                            */
/* ------------------------------------------------------------------ */
/*
  openEntityModal({
    label: 'Product',            used in the heading ("Add Product" / "Edit Product")
    item: existingRowOrNull,
    fields: [{ key, label, type: 'text'|'email'|'number'|'textarea'|'checkbox'|'select'|'checkboxes', required, step, min, max, rows,
               parse: 'int'|'float', default, pattern, title, suggestions: [...], hint,
               options: [{ value, label }]   (for select / checkboxes),
               lockOnEdit: true              (can be typed when adding, read-only afterwards) }],
    withImage: true,
    withGallery: true,           optional: adds the "more photos & videos" manager (tours)
    onOpen: (formElement) => ...,          optional: runs once the form is on screen
    request: (payload, isEdit, item) => promise,   sends the data to the API
    onSaved: () => ...
  })
*/
function openEntityModal({ label, item, fields, withImage, withGallery, withArticle, request, onSaved, onOpen }) {
  const isEdit = !!item;
  const data = item || {};

  const hintHtml = (f) => f.hint ? `<p class="field-hint">${esc(f.hint)}</p>` : '';
  const fieldHtml = fields.map(f => {
    const id = 'f_' + f.key;
    const value = data[f.key] ?? (f.default ?? '');
    if (f.type === 'checkbox') {
      const checked = item ? !!data[f.key] : (f.default !== false);
      return `<div class="form-field"><label><input type="checkbox" id="${id}" ${checked ? 'checked' : ''} style="width:auto; display:inline-block; margin-right:8px;">${esc(f.label)}</label>${hintHtml(f)}</div>`;
    }
    if (f.type === 'select') {
      const current = String(data[f.key] ?? f.default ?? '');
      return `<div class="form-field"><label for="${id}">${esc(f.label)}</label>
        <select id="${id}" ${f.required ? 'required' : ''}>${f.options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === current ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>${hintHtml(f)}</div>`;
    }
    if (f.type === 'checkboxes') {
      const current = Array.isArray(data[f.key]) ? data[f.key] : (f.default || []);
      return `<div class="form-field"><label>${esc(f.label)}</label>
        <div class="checkbox-group" id="${id}">${f.options.length ? f.options.map(o => `
          <label class="check-chip"><input type="checkbox" value="${esc(o.value)}" ${current.includes(o.value) ? 'checked' : ''}> ${esc(o.label)}</label>`).join('') : `<span class="field-hint">${ut('Nothing to choose from yet.')}</span>`}</div>${hintHtml(f)}</div>`;
    }
    if (f.type === 'textarea') {
      return `<div class="form-field"><label for="${id}">${esc(f.label)}</label><textarea id="${id}" rows="${f.rows || 3}" ${f.required ? 'required' : ''}>${esc(value)}</textarea>${hintHtml(f)}</div>`;
    }
    const list = f.suggestions ? `list="dl_${f.key}"` : '';
    const datalist = f.suggestions ? `<datalist id="dl_${f.key}">${f.suggestions.map(sg => `<option value="${esc(sg)}">`).join('')}</datalist>` : '';
    const locked = f.lockOnEdit && isEdit ? 'readonly style="opacity:0.6; cursor:not-allowed;"' : '';
    const chips = f.chips && f.chips.length
      ? `<div class="cat-chips" aria-label="Existing choices">${f.chips.map(c => `<button type="button" class="cat-chip" data-v="${esc(c)}" onclick="var i=document.getElementById('${id}');i.value=this.dataset.v;i.dispatchEvent(new Event('input'));i.focus()">${esc(c)}</button>`).join('')}</div>` : '';
    return `<div class="form-field"><label for="${id}">${esc(f.label)}</label>
      <input type="${f.type || 'text'}" id="${id}" value="${esc(value)}" ${list} ${locked}
        ${f.required ? 'required' : ''} ${f.step ? `step="${f.step}"` : ''} ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `max="${f.max}"` : ''}
        ${f.pattern ? `pattern="${f.pattern}" title="${esc(f.title || '')}"` : ''}>${datalist}${chips}${hintHtml(f)}</div>`;
  }).join('');

  openModal(`
    <h2>${esc(ut(isEdit ? 'Edit {label}' : 'Add {label}', { label }))}</h2>
    <form id="entityForm">
      ${withGallery ? galleryFieldHtml(withGallery === 'photos') : (withImage ? imageFieldHtml() : '')}
      ${fieldHtml}
      ${withArticle ? articleFieldHtml() : ''}
      <div class="admin-modal-actions">
        <button type="button" id="entityCancel">${ut('Cancel')}</button>
        <button type="submit" class="btn btn-primary" id="entitySave">${isEdit ? ut('Save Changes') : esc(ut('Add {label}', { label }))}</button>
      </div>
    </form>`);

  const image = withImage ? setupImageField(item && item.image_url) : null;
  const article = withArticle ? setupArticleField(item && item.blocks, item && item.body) : null;
  const gallery = withGallery ? setupGalleryField(item && (item.media || (item.gallery || []).map(url => ({ kind: 'image', url }))), item && item.image_url) : null;
  if (onOpen) onOpen($('entityForm'));
  const dismiss = () => { if (image) image.dispose(); if (gallery) gallery.dispose(); if (article) article.dispose(); closeModal(); };
  $('entityCancel').addEventListener('click', dismiss);

  $('entityForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = $('entitySave');
    const original = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = ut('Saving…');
    try {
      const payload = {};
      fields.forEach(f => {
        const el = $('f_' + f.key);
        if (f.type === 'checkbox') payload[f.key] = el.checked;
        else if (f.type === 'checkboxes') payload[f.key] = [...el.querySelectorAll('input:checked')].map(i => i.value);
        else if (f.type === 'select') payload[f.key] = f.parse === 'int' ? parseInt(el.value, 10) : el.value;
        else if (f.parse === 'float') payload[f.key] = parseFloat(el.value);
        else if (f.parse === 'int') payload[f.key] = parseInt(el.value, 10) || 0;
        else payload[f.key] = el.value.trim();
      });
      if (image) {
        const imageValue = await image.resolve();
        if (imageValue !== undefined) payload.image_url = imageValue;
      }
      if (article) payload.blocks = await article.resolve();
      if (gallery) { const g = await gallery.resolve(); payload.media = g.media; payload.image_url = g.cover; }
      await request(payload, isEdit, item);
      toast(ut(isEdit ? '{label} updated' : '{label} added', { label }));
      dismiss();
      onSaved();
    } catch (err) {
      toast(err.message, 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = original;
    }
  });
}

async function confirmDelete(what, path, onDone) {
  if (!confirm(ut("Delete {what}? This can't be undone.", { what }))) return;
  try {
    await apiFetch(path, { method: 'DELETE' });
    toast(ut('Deleted'));
    onDone();
  } catch (err) { toast(err.message, 'error'); }
}

