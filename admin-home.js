// admin-home.js — the "Home Page" tab: edit the "Who We Are" section of the home page
// (label, heading, paragraphs, the numbers like "12+ Years Guiding", and the team photo).
// Texts are kept per language; an empty language shows the English text.
// Needs ui-kit.js (toast, prepareImage, UPLOAD_PATH, MAX_UPLOAD_BYTES, $), api-client.js
// (apiFetch, esc, imgUrl) and translations.js (the built-in text in every language).

const HM_LANGS = [['en', 'English'], ['es', 'Español'], ['de', 'Deutsch'], ['ar', 'العربية'], ['am', 'አማርኛ']];
const HM_LIMITS = { paragraphs: 6, stats: 4 };

// The built-in text, in every language, taken from translations.js.
function hmBuiltIn(key) {
  const out = {};
  for (const [l] of HM_LANGS) {
    const v = typeof translations !== 'undefined' && translations[l] && translations[l][key];
    if (v) out[l] = v;
  }
  return out;
}
const HOME_DEFAULT = () => ({
  who: {
    label: hmBuiltIn('about_label'),
    heading: hmBuiltIn('about_title'),
    paragraphs: [hmBuiltIn('about_p1'), hmBuiltIn('about_p2')],
    stats: [
      { num: '12+', label: hmBuiltIn('stat1_label') },
      { num: '40+', label: hmBuiltIn('stat2_label') },
      { num: '9', label: hmBuiltIn('stat3_label') }
    ],
    image: { url: null, file: null, obj: null }
  }
});

let hm = null, hmLang = 'en', hmSaved = false;
const hmPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

function hmFromServer(c) {
  const w = (c && c.who) || {};
  const d = HOME_DEFAULT().who;
  return { who: { ...d, ...w, image: { url: w.image || null, file: null, obj: null } } };
}

function hmField(path, label, rows) {
  const t = hmPath(hm, path) || {};
  const val = t[hmLang] || '', ph = hmLang !== 'en' ? (t.en || '') : '';
  const attrs = `data-t="${path}" ${hmLang === 'ar' ? 'dir="rtl"' : ''} placeholder="${esc(ph)}"`;
  return `<div class="form-field"><label>${label}</label>${rows
    ? `<textarea rows="${rows}" ${attrs}>${esc(val)}</textarea>`
    : `<input type="text" ${attrs} value="${esc(val)}">`}</div>`;
}
function hmTools(list, i, n) {
  return `<span class="ab-tools"><button type="button" data-act="up" data-list="${list}" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
    <button type="button" data-act="down" data-list="${list}" data-i="${i}" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
    <button type="button" class="danger" data-act="del" data-list="${list}" data-i="${i}" aria-label="Remove">✕</button></span>`;
}

function hmRender() {
  const root = $('homeEditor');
  const w = hm.who, im = w.image;
  const src = im.obj || (im.url ? imgUrl(im.url) : '');
  root.innerHTML = `
    <div class="ab-bar">
      <div class="ab-langs" role="tablist">${HM_LANGS.map(([c, n]) => `<button type="button" class="ab-lang ${c === hmLang ? 'on' : ''}" data-lang="${c}">${n}</button>`).join('')}</div>
      <a class="btn-ghost" href="index.html#about" target="_blank" rel="noopener">View home page ↗</a>
    </div>
    <p class="ab-note">${hmSaved ? 'Showing your saved version.' : 'Showing the built-in text — edit anything and save to make it yours.'}
      ${hmLang === 'en' ? '' : ` You are editing the <strong>${HM_LANGS.find(l => l[0] === hmLang)[1]}</strong> text. Anything you leave empty shows the English text (grey hints below).`}</p>

    <section class="ab-card"><h3>"Who We Are" section</h3>
      ${hmField('who.label', 'Small label above the heading')}
      ${hmField('who.heading', 'Heading', 2)}
      <div class="ab-list-head"><label>Paragraphs</label></div>
      ${w.paragraphs.map((x, i) => `<div class="ab-item"><div class="ab-item-top"><strong>Paragraph ${i + 1}</strong>${hmTools('who.paragraphs', i, w.paragraphs.length)}</div>
        ${hmField('who.paragraphs.' + i, 'Text', 4)}</div>`).join('')}
      <button type="button" class="btn-ghost" data-act="add" data-list="who.paragraphs" ${w.paragraphs.length >= HM_LIMITS.paragraphs ? 'disabled' : ''}>+ Add paragraph</button>
    </section>

    <section class="ab-card"><h3>Numbers</h3>
      <p class="ab-note" style="margin-top:0;">The big numbers under the text, for example <strong>12+</strong> Years Guiding. Up to ${HM_LIMITS.stats}.</p>
      ${w.stats.map((x, i) => `<div class="ab-item"><div class="ab-item-top"><strong>Number ${i + 1}</strong>${hmTools('who.stats', i, w.stats.length)}</div>
        <div class="form-field"><label>Number (same in every language)</label><input type="text" maxlength="12" data-v="who.stats.${i}.num" value="${esc(x.num)}" placeholder="e.g. 12+"></div>
        ${hmField('who.stats.' + i + '.label', 'Label')}</div>`).join('')}
      <button type="button" class="btn-ghost" data-act="add" data-list="who.stats" ${w.stats.length >= HM_LIMITS.stats ? 'disabled' : ''}>+ Add number</button>
    </section>

    <section class="ab-card"><h3>Photo</h3>
      <div class="form-field"><label>Shown beside the text (same for every language). Until you add one, the grey \"Photo of our guide team\" box shows there.</label>
        <div class="ab-photo">
          <div class="ab-photo-box">${src ? `<img src="${esc(src)}" alt="">` : '<span>No photo</span>'}</div>
          <div class="ab-photo-actions"><button type="button" class="btn-ghost" data-act="pick">${src ? 'Change photo' : 'Choose photo'}</button>
          ${src ? '<button type="button" class="btn-ghost" data-act="clear">Remove</button>' : ''}</div></div></div>
    </section>

    <div class="ab-save">
      <button type="button" class="btn btn-primary" id="homeSave">Save home page</button>
      ${hmSaved ? '<button type="button" class="btn-ghost" id="homeReset">Restore built-in text</button>' : ''}
      <span class="gallery-status" id="homeStatus"></span>
    </div>`;
}

async function hmSave() {
  const btn = $('homeSave'), status = $('homeStatus');
  btn.disabled = true;
  try {
    const im = hm.who.image;
    let imageUrl = im.url || null;
    if (im.file) {
      status.textContent = 'Uploading photo…';
      const fd = new FormData(); fd.append('image', im.file, im.file.name || 'photo.jpg');
      imageUrl = (await apiFetch(UPLOAD_PATH, { method: 'POST', body: fd })).url;
    }
    status.textContent = 'Saving…';
    const payload = { who: { ...hm.who, image: imageUrl } };
    const res = await apiFetch('/admin/pages/home', { method: 'PUT', body: JSON.stringify(payload) });
    if (im.obj) URL.revokeObjectURL(im.obj);
    hm = hmFromServer(res.content); hmSaved = true;
    hmRender(); toast('Home page saved — it is now live');
  } catch (err) { toast(err.message, 'error'); btn.disabled = false; status.textContent = ''; }
}

async function loadHome() {
  try {
    const res = await apiFetch('/pages/home');
    hmSaved = !!(res && res.content);
    hm = hmSaved ? hmFromServer(res.content) : HOME_DEFAULT();
  } catch (e) { hmSaved = false; hm = HOME_DEFAULT(); }
  hmRender();
}

const HM_NEW = {
  'who.paragraphs': () => ({ en: '' }),
  'who.stats': () => ({ num: '', label: { en: '' } })
};

function initHomeEditor() {
  const root = $('homeEditor');
  if (!root) return;
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.t) { const t = hmPath(hm, el.dataset.t); if (t) t[hmLang] = el.value; }
    else if (el.dataset.v) { const parts = el.dataset.v.split('.'); const key = parts.pop(); hmPath(hm, parts.join('.'))[key] = el.value; }
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.lang) { hmLang = b.dataset.lang; hmRender(); return; }
    if (b.id === 'homeSave') return hmSave();
    if (b.id === 'homeReset') {
      if (!window.confirm('Go back to the built-in home page text? Your edits and the uploaded photo will be removed.')) return;
      try { await apiFetch('/admin/pages/home', { method: 'DELETE' }); hm = HOME_DEFAULT(); hmSaved = false; hmRender(); toast('Built-in home page text restored'); }
      catch (err) { toast(err.message, 'error'); }
      return;
    }
    const act = b.dataset.act; if (!act) return;
    if (act === 'pick' || act === 'clear') {
      const im = hm.who.image;
      if (act === 'clear') { if (im.obj) URL.revokeObjectURL(im.obj); im.url = null; im.file = null; im.obj = null; hmRender(); return; }
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/gif';
      input.addEventListener('change', async () => {
        const f = input.files[0]; if (!f) return;
        if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { toast('Please choose a JPG, PNG, WEBP or GIF image.', 'error'); return; }
        const prepared = await prepareImage(f);
        if (prepared.size > MAX_UPLOAD_BYTES) { toast('That image is too large (maximum 8 MB).', 'error'); return; }
        if (im.obj) URL.revokeObjectURL(im.obj);
        im.file = prepared; im.obj = URL.createObjectURL(prepared); hmRender();
      });
      input.click(); return;
    }
    const list = hmPath(hm, b.dataset.list), i = Number(b.dataset.i);
    if (act === 'add') list.push(HM_NEW[b.dataset.list]());
    if (act === 'del') list.splice(i, 1);
    if (act === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
    if (act === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
    hmRender();
  });
}
