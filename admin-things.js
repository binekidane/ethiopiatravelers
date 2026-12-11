// admin-things.js — the "Things To Do" tab: edit the regions shown on the Tours page and each
// region's own page (region.html?r=<slug>) with its places and experiences.
// Texts are kept per language; an empty language shows the English text.
// Needs ui-kit.js (toast, prepareImage, UPLOAD_PATH, MAX_UPLOAD_BYTES, $), api-client.js
// (apiFetch, esc, imgUrl), translations.js and things-defaults.js (the built-in content).

const TD_LANGS = [['en', 'English'], ['es', 'Español'], ['de', 'Deutsch'], ['ar', 'العربية'], ['am', 'አማርኛ']];
const TD_LIMITS = { regions: 15, places: 20 };

let td = null, tdLang = 'en', tdSaved = false, tdOpen = new Set([0]);
const tdPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

// Every photo is kept as { url, file, obj } while editing: url = already uploaded, file = waiting to upload.
const tdImg = (url) => ({ url: url || null, file: null, obj: null });
function tdFromContent(c) {
  return {
    heading: c.heading || {}, intro: c.intro || {},
    regions: (c.regions || []).map(r => ({
      slug: r.slug, label: r.label || {}, name: r.name || {}, summary: r.summary || {}, intro: r.intro || {},
      image: tdImg(r.image),
      places: (r.places || []).map(p => ({ tag: p.tag || {}, title: p.title || {}, text: p.text || {}, image: tdImg(p.image) }))
    }))
  };
}

function tdField(path, label, rows, hint) {
  const t = tdPath(td, path) || {};
  const val = t[tdLang] || '', ph = tdLang !== 'en' ? (t.en || '') : (hint || '');
  const attrs = `data-t="${path}" ${tdLang === 'ar' ? 'dir="rtl"' : ''} placeholder="${esc(ph)}"`;
  return `<div class="form-field"><label>${label}</label>${rows
    ? `<textarea rows="${rows}" ${attrs}>${esc(val)}</textarea>`
    : `<input type="text" ${attrs} value="${esc(val)}">`}</div>`;
}
function tdTools(list, i, n) {
  return `<span class="ab-tools"><button type="button" data-act="up" data-list="${list}" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
    <button type="button" data-act="down" data-list="${list}" data-i="${i}" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
    <button type="button" class="danger" data-act="del" data-list="${list}" data-i="${i}" aria-label="Remove">✕</button></span>`;
}
function tdPhoto(path, label) {
  const im = tdPath(td, path);
  const src = im.obj || (im.url ? imgUrl(im.url) : '');
  return `<div class="form-field"><label>${label}</label>
    <div class="ab-photo">
      <div class="ab-photo-box">${src ? `<img src="${esc(src)}" alt="">` : '<span>No photo</span>'}</div>
      <div class="ab-photo-actions"><button type="button" class="btn-ghost" data-act="pick" data-img="${path}">${src ? 'Change photo' : 'Choose photo'}</button>
      ${src ? `<button type="button" class="btn-ghost" data-act="clear" data-img="${path}">Remove</button>` : ''}</div></div></div>`;
}

function tdRender() {
  const root = $('thingsEditor');
  const en = (v) => (v && (v.en || v[tdLang])) || '';
  root.innerHTML = `
    <div class="ab-bar">
      <div class="ab-langs" role="tablist">${TD_LANGS.map(([c, n]) => `<button type="button" class="ab-lang ${c === tdLang ? 'on' : ''}" data-lang="${c}">${n}</button>`).join('')}</div>
      <a class="btn-ghost" href="tours.html#things-to-do" target="_blank" rel="noopener">View on site ↗</a>
    </div>
    <p class="ab-note">${tdSaved ? 'Showing your saved version.' : 'Showing the built-in regions — edit anything and save to make it yours.'}
      ${tdLang === 'en' ? '' : ` You are editing the <strong>${TD_LANGS.find(l => l[0] === tdLang)[1]}</strong> text. Anything you leave empty shows the English text (grey hints).`}</p>

    <section class="ab-card"><h3>Section on the Tours page</h3>
      ${tdField('heading', 'Heading')}
      ${tdField('intro', 'Text under the heading', 2)}
    </section>

    <section class="ab-card"><h3>Regions <span class="sub-note" style="font-weight:400;">(${td.regions.length} of up to ${TD_LIMITS.regions})</span></h3>
      <p class="ab-note" style="margin-top:0;">Each region is a card on the Tours page and has its own page with its places. Tap a region to open it.</p>
      ${td.regions.map((r, i) => `
        <details class="ab-item td-region" data-i="${i}" ${tdOpen.has(i) ? 'open' : ''}>
          <summary class="ab-item-top"><strong>${esc(en(r.name) || 'New region')}</strong>
            <span class="sub-note">${r.places.length} place${r.places.length === 1 ? '' : 's'}</span>${tdTools('regions', i, td.regions.length)}</summary>
          ${tdField(`regions.${i}.name`, 'Region name', 0, 'e.g. Amhara')}
          ${tdField(`regions.${i}.label`, 'Small label', 0, 'e.g. Ancient Highlands')}
          ${tdField(`regions.${i}.summary`, 'Short description (on the card)', 2)}
          ${tdField(`regions.${i}.intro`, 'Introduction (top of the region page)', 4)}
          ${tdPhoto(`regions.${i}.image`, 'Region photo (card and top of the region page)')}
          ${r.slug ? `<p class="sub-note">Page address: <a href="region.html?r=${encodeURIComponent(r.slug)}" target="_blank" rel="noopener">region.html?r=${esc(r.slug)}</a></p>` : ''}

          <div class="ab-list-head"><label>Places &amp; experiences</label></div>
          ${r.places.map((p, j) => `
            <div class="ab-item td-place"><div class="ab-item-top"><strong>${esc(en(p.title) || 'Place ' + (j + 1))}</strong>${tdTools(`regions.${i}.places`, j, r.places.length)}</div>
              ${tdField(`regions.${i}.places.${j}.tag`, 'Tag', 0, 'e.g. Museum, Trekking, Culture')}
              ${tdField(`regions.${i}.places.${j}.title`, 'Name')}
              ${tdField(`regions.${i}.places.${j}.text`, 'Description', 3)}
              ${tdPhoto(`regions.${i}.places.${j}.image`, 'Photo (optional)')}
            </div>`).join('')}
          <button type="button" class="btn-ghost" data-act="add" data-list="regions.${i}.places" ${r.places.length >= TD_LIMITS.places ? 'disabled' : ''}>+ Add place</button>
        </details>`).join('')}
      <button type="button" class="btn-ghost" data-act="add" data-list="regions" ${td.regions.length >= TD_LIMITS.regions ? 'disabled' : ''}>+ Add region</button>
    </section>

    <div class="ab-save">
      <button type="button" class="btn btn-primary" id="thingsSave">Save Things To Do</button>
      ${tdSaved ? '<button type="button" class="btn-ghost" id="thingsReset">Restore built-in regions</button>' : ''}
      <span class="gallery-status" id="thingsStatus"></span>
    </div>`;
}

// Uploads any new photos, then saves everything.
async function tdSave() {
  const btn = $('thingsSave'), status = $('thingsStatus');
  const missing = td.regions.findIndex(r => !(r.name.en || '').trim());
  if (missing !== -1) { toast(`Region ${missing + 1} needs an English name.`, 'error'); tdLang = 'en'; tdOpen.add(missing); tdRender(); return; }
  btn.disabled = true;
  try {
    const all = td.regions.flatMap(r => [r.image, ...r.places.map(p => p.image)]).filter(im => im.file);
    for (let k = 0; k < all.length; k++) {
      status.textContent = `Uploading photo ${k + 1} of ${all.length}…`;
      const fd = new FormData(); fd.append('image', all[k].file, all[k].file.name || 'photo.jpg');
      all[k].url = (await apiFetch(UPLOAD_PATH, { method: 'POST', body: fd })).url;
      if (all[k].obj) URL.revokeObjectURL(all[k].obj);
      all[k].file = null; all[k].obj = null;
    }
    status.textContent = 'Saving…';
    const payload = {
      heading: td.heading, intro: td.intro,
      regions: td.regions.map(r => ({ ...r, image: r.image.url, places: r.places.map(p => ({ ...p, image: p.image.url })) }))
    };
    const res = await apiFetch('/admin/pages/things', { method: 'PUT', body: JSON.stringify(payload) });
    td = tdFromContent(res.content); tdSaved = true;
    tdRender(); toast('Things To Do saved — it is now live');
  } catch (err) { toast(err.message, 'error'); btn.disabled = false; status.textContent = ''; }
}

async function loadThings() {
  try {
    const res = await apiFetch('/pages/things');
    tdSaved = !!(res && res.content);
    td = tdFromContent(tdSaved ? res.content : thingsBuiltIn());
  } catch (e) { tdSaved = false; td = tdFromContent(thingsBuiltIn()); }
  tdRender();
}

const TD_NEW = (list) => list === 'regions'
  ? { label: {}, name: { en: '' }, summary: {}, intro: {}, image: tdImg(), places: [] }
  : { tag: {}, title: { en: '' }, text: {}, image: tdImg() };

function initThingsEditor() {
  const root = $('thingsEditor');
  if (!root) return;
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.t) { const t = tdPath(td, el.dataset.t); if (t) t[tdLang] = el.value; }
  });
  // Remember which regions are open, so they stay open after re-drawing.
  root.addEventListener('toggle', (e) => {
    const d = e.target; if (!d.classList || !d.classList.contains('td-region')) return;
    const i = Number(d.dataset.i); d.open ? tdOpen.add(i) : tdOpen.delete(i);
  }, true);
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.closest('summary')) e.preventDefault();   // the ↑ ↓ ✕ buttons shouldn't also open/close the region
    if (b.dataset.lang) { tdLang = b.dataset.lang; tdRender(); return; }
    if (b.id === 'thingsSave') return tdSave();
    if (b.id === 'thingsReset') {
      if (!window.confirm('Go back to the built-in regions? Your edits and uploaded photos here will be removed.')) return;
      try { await apiFetch('/admin/pages/things', { method: 'DELETE' }); td = tdFromContent(thingsBuiltIn()); tdSaved = false; tdRender(); toast('Built-in regions restored'); }
      catch (err) { toast(err.message, 'error'); }
      return;
    }
    const act = b.dataset.act; if (!act) return;
    if (act === 'pick' || act === 'clear') {
      const im = tdPath(td, b.dataset.img);
      if (act === 'clear') { if (im.obj) URL.revokeObjectURL(im.obj); im.url = null; im.file = null; im.obj = null; tdRender(); return; }
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/gif';
      input.addEventListener('change', async () => {
        const f = input.files[0]; if (!f) return;
        if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { toast('Please choose a JPG, PNG, WEBP or GIF image.', 'error'); return; }
        const prepared = await prepareImage(f);
        if (prepared.size > MAX_UPLOAD_BYTES) { toast('That image is too large (maximum 8 MB).', 'error'); return; }
        if (im.obj) URL.revokeObjectURL(im.obj);
        im.file = prepared; im.obj = URL.createObjectURL(prepared); tdRender();
      });
      input.click(); return;
    }
    const listPath = b.dataset.list, list = tdPath(td, listPath), i = Number(b.dataset.i);
    const isRegions = listPath === 'regions';
    if (act === 'add') { list.push(TD_NEW(isRegions ? 'regions' : 'places')); if (isRegions) tdOpen.add(list.length - 1); }
    if (act === 'del') {
      const what = isRegions ? `the region "${(list[i].name.en || '').trim() || 'New region'}" and all its places` : 'this place';
      if (!window.confirm(`Remove ${what}? (Nothing changes on the site until you press Save.)`)) return;
      list.splice(i, 1); if (isRegions) tdOpen = new Set([...tdOpen].filter(x => x !== i).map(x => (x > i ? x - 1 : x)));
    }
    if (act === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
    if (act === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
    if (isRegions && (act === 'up' || act === 'down')) tdOpen = new Set();
    tdRender();
  });
}
