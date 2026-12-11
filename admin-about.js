// admin-about.js — the "About Page" tab: edit the text and photos of about.html without touching code.
// Texts are kept per language (English, Español, Deutsch, العربية); an empty language shows the English text.
// Needs ui-kit.js (toast, prepareImage, UPLOAD_PATH, $) and api-client.js (apiFetch, esc, imgUrl).

const AB_LANGS = [['en', 'English'], ['es', 'Español'], ['de', 'Deutsch'], ['ar', 'العربية'], ['am', 'አማርኛ']];
const AB_LIMITS = { paragraphs: 12, cards: 9, members: 12 };
const tx = (s) => ({ en: s });
const ABOUT_DEFAULT = () => ({
  hero: { title: tx('About EthiopiaTravelers'), subtitle: tx('Guides from the places we take you — not a call center, not a franchise. Just people who know these roads personally.') },
  story: {
    label: tx('Our Story'), heading: tx('Started by guides, not a travel corporation'),
    paragraphs: [
      tx("EthiopiaTravelers began with a simple frustration: too many visitors saw Ethiopia through a bus window, rushed between landmarks by guides who'd never actually lived in the regions they were describing."),
      tx("We're a small team of Ethiopian guides, drivers, and local hosts who wanted to do it differently — slower, more personal, and led by people who grew up in the places you're visiting."),
      tx('Every itinerary is still planned by hand. No call centers, no templated packages — just a conversation about what you want to see, and a route built around it.')
    ],
    image: null
  },
  principles: {
    heading: tx('How We Work'), intro: tx('A few principles that shape every trip we plan.'),
    cards: [
      { tag: tx('Local First'), title: tx('Local Partners Only'), text: tx('We work with family-run lodges and independent drivers instead of big hotel chains — your money stays closer to the communities you visit.') },
      { tag: tx('Flexible'), title: tx('Routes Built Around You'), text: tx("No fixed departure dates or rigid group tours. Tell us your interests and timeframe, and we'll shape the trip to fit — not the other way around.") },
      { tag: tx('Respectful'), title: tx('Responsible Cultural Visits'), text: tx('Especially in places like the Omo Valley, visits are arranged with communities directly, on their terms, not as a photo-taking detour.') }
    ]
  },
  team: {
    heading: tx('Meet a Few of Our Guides'), intro: tx("The people who'll actually be walking beside you."),
    members: [
      { name: 'Yonas Bekele', role: tx('Founder & Lead Guide — 12 years guiding across the northern historic route.'), photo: null },
      { name: 'Selam Tesfaye', role: tx('Trekking Guide — Simien Mountains specialist and certified wilderness first responder.'), photo: null },
      { name: 'Dawit Alemu', role: tx('Cultural Guide — grew up in the Omo Valley region, coordinates all community visits.'), photo: null }
    ]
  },
  cta: { heading: tx('Want to plan a trip with us?'), text: tx("Tell us where you want to go — we'll take it from there."), button: tx('Get in Touch') }
});

let ab = null, abLang = 'en', abSaved = false;
const abPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const abImg = (url) => ({ url: url || null, file: null, obj: null });

// Turn what the server stores into the editor's shape (photos become small objects that can hold a pending file).
function abFromServer(c) {
  const d = ABOUT_DEFAULT();
  const out = {
    hero: { ...d.hero, ...(c.hero || {}) },
    story: { ...d.story, ...(c.story || {}) },
    principles: { ...d.principles, ...(c.principles || {}) },
    team: { ...d.team, ...(c.team || {}) },
    cta: { ...d.cta, ...(c.cta || {}) }
  };
  out.story.image = abImg(out.story.image);
  out.team.members = out.team.members.map(m => ({ ...m, photo: abImg(m.photo) }));
  return out;
}
function abDefault() { const d = ABOUT_DEFAULT(); d.story.image = abImg(null); d.team.members.forEach(m => { m.photo = abImg(null); }); return d; }

function abField(path, label, rows) {
  const t = abPath(ab, path) || {};
  const val = t[abLang] || '', ph = abLang !== 'en' ? (t.en || '') : '';
  const attrs = `data-t="${path}" ${abLang === 'ar' ? 'dir="rtl"' : ''} placeholder="${esc(ph)}"`;
  return `<div class="form-field"><label>${label}</label>${rows
    ? `<textarea rows="${rows}" ${attrs}>${esc(val)}</textarea>`
    : `<input type="text" ${attrs} value="${esc(val)}">`}</div>`;
}
function abPhoto(path, label) {
  const im = abPath(ab, path);
  const src = im.obj || (im.url ? imgUrl(im.url) : '');
  return `<div class="form-field"><label>${label}</label>
    <div class="ab-photo" data-img="${path}">
      <div class="ab-photo-box">${src ? `<img src="${esc(src)}" alt="">` : '<span>No photo</span>'}</div>
      <div class="ab-photo-actions"><button type="button" class="btn-ghost" data-act="pick" data-img="${path}">${src ? 'Change photo' : 'Choose photo'}</button>
      ${src ? `<button type="button" class="btn-ghost" data-act="clear" data-img="${path}">Remove</button>` : ''}</div></div></div>`;
}
function abTools(list, i, n) {
  return `<span class="ab-tools"><button type="button" data-act="up" data-list="${list}" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
    <button type="button" data-act="down" data-list="${list}" data-i="${i}" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
    <button type="button" class="danger" data-act="del" data-list="${list}" data-i="${i}" aria-label="Remove">✕</button></span>`;
}

function abRender() {
  const root = $('aboutEditor');
  const s = ab.story, p = ab.principles, m = ab.team;
  root.innerHTML = `
    <div class="ab-bar">
      <div class="ab-langs" role="tablist">${AB_LANGS.map(([c, n]) => `<button type="button" class="ab-lang ${c === abLang ? 'on' : ''}" data-lang="${c}">${n}</button>`).join('')}</div>
      <a class="btn-ghost" href="about.html" target="_blank" rel="noopener">View About page ↗</a>
    </div>
    <p class="ab-note">${abSaved ? 'Showing your saved version.' : 'Showing the built-in text — edit anything and save to make it yours.'}
      ${abLang === 'en' ? '' : ` You are editing the <strong>${AB_LANGS.find(l => l[0] === abLang)[1]}</strong> text. Anything you leave empty shows the English text (grey hints below).`}</p>

    <section class="ab-card"><h3>Page top</h3>
      ${abField('hero.title', 'Title')}${abField('hero.subtitle', 'Subtitle', 3)}</section>

    <section class="ab-card"><h3>Our story</h3>
      ${abField('story.label', 'Small label above the heading')}${abField('story.heading', 'Heading')}
      <div class="ab-list-head"><label>Paragraphs</label></div>
      ${s.paragraphs.map((x, i) => `<div class="ab-item"><div class="ab-item-top"><strong>Paragraph ${i + 1}</strong>${abTools('story.paragraphs', i, s.paragraphs.length)}</div>
        ${abField('story.paragraphs.' + i, 'Text', 4)}</div>`).join('')}
      <button type="button" class="btn-ghost" data-act="add" data-list="story.paragraphs" ${s.paragraphs.length >= AB_LIMITS.paragraphs ? 'disabled' : ''}>+ Add paragraph</button>
      ${abPhoto('story.image', 'Story photo (shown beside the text — same for every language)')}</section>

    <section class="ab-card"><h3>How we work</h3>
      ${abField('principles.heading', 'Heading')}${abField('principles.intro', 'Intro line')}
      ${p.cards.map((x, i) => `<div class="ab-item"><div class="ab-item-top"><strong>Card ${i + 1}</strong>${abTools('principles.cards', i, p.cards.length)}</div>
        ${abField('principles.cards.' + i + '.tag', 'Small tag')}${abField('principles.cards.' + i + '.title', 'Title')}${abField('principles.cards.' + i + '.text', 'Text', 3)}</div>`).join('')}
      <button type="button" class="btn-ghost" data-act="add" data-list="principles.cards" ${p.cards.length >= AB_LIMITS.cards ? 'disabled' : ''}>+ Add card</button></section>

    <section class="ab-card"><h3>Meet the team</h3>
      ${abField('team.heading', 'Heading')}${abField('team.intro', 'Intro line')}
      ${m.members.map((x, i) => `<div class="ab-item"><div class="ab-item-top"><strong>${esc(x.name) || 'Team member ' + (i + 1)}</strong>${abTools('team.members', i, m.members.length)}</div>
        ${abPhoto('team.members.' + i + '.photo', 'Photo')}
        <div class="form-field"><label>Name (same in every language)</label><input type="text" data-v="team.members.${i}.name" value="${esc(x.name)}"></div>
        ${abField('team.members.' + i + '.role', 'Role / short bio', 3)}</div>`).join('')}
      <button type="button" class="btn-ghost" data-act="add" data-list="team.members" ${m.members.length >= AB_LIMITS.members ? 'disabled' : ''}>+ Add team member</button></section>

    <section class="ab-card"><h3>Bottom call-to-action</h3>
      ${abField('cta.heading', 'Heading')}${abField('cta.text', 'Text')}${abField('cta.button', 'Button label')}</section>

    <div class="ab-save">
      <button type="button" class="btn btn-primary" id="aboutSave">Save About page</button>
      ${abSaved ? '<button type="button" class="btn-ghost" id="aboutReset">Restore built-in text</button>' : ''}
      <span class="gallery-status" id="aboutStatus"></span>
    </div>`;
}

const AB_NEW = {
  'story.paragraphs': () => tx(''),
  'principles.cards': () => ({ tag: tx(''), title: tx(''), text: tx('') }),
  'team.members': () => ({ name: '', role: tx(''), photo: abImg(null) })
};

function abToPayload(uploaded) {
  const url = (im) => (uploaded.get(im) !== undefined ? uploaded.get(im) : im.url) || null;
  return {
    hero: ab.hero,
    story: { ...ab.story, image: url(ab.story.image) },
    principles: ab.principles,
    team: { ...ab.team, members: ab.team.members.map(x => ({ ...x, photo: url(x.photo) })) },
    cta: ab.cta
  };
}

async function abSave() {
  const btn = $('aboutSave'), status = $('aboutStatus');
  btn.disabled = true;
  try {
    const images = [ab.story.image, ...ab.team.members.map(x => x.photo)].filter(im => im.file);
    const uploaded = new Map();
    let n = 0;
    for (const im of images) {
      status.textContent = `Uploading photo ${++n} of ${images.length}…`;
      const fd = new FormData(); fd.append('image', im.file, im.file.name || 'photo.jpg');
      uploaded.set(im, (await apiFetch(UPLOAD_PATH, { method: 'POST', body: fd })).url);
    }
    status.textContent = 'Saving…';
    const res = await apiFetch('/admin/pages/about', { method: 'PUT', body: JSON.stringify(abToPayload(uploaded)) });
    ab.story.image.obj && URL.revokeObjectURL(ab.story.image.obj);
    ab = abFromServer(res.content); abSaved = true;
    abRender(); toast('About page saved — it is now live');
  } catch (err) { toast(err.message, 'error'); btn.disabled = false; status.textContent = ''; }
}

async function loadAbout() {
  try {
    const res = await apiFetch('/pages/about');
    abSaved = !!(res && res.content);
    ab = abSaved ? abFromServer(res.content) : abDefault();
  } catch (e) { abSaved = false; ab = abDefault(); }
  abRender();
}

function initAboutEditor() {
  const root = $('aboutEditor');
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.t) { const t = abPath(ab, el.dataset.t); if (t) t[abLang] = el.value; }
    else if (el.dataset.v) { const parts = el.dataset.v.split('.'); const key = parts.pop(); abPath(ab, parts.join('.'))[key] = el.value; }
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.lang) { abLang = b.dataset.lang; abRender(); return; }
    if (b.id === 'aboutSave') return abSave();
    if (b.id === 'aboutReset') {
      if (!window.confirm('Go back to the built-in About page text? Your edits and uploaded photos will be removed.')) return;
      try { await apiFetch('/admin/pages/about', { method: 'DELETE' }); ab = abDefault(); abSaved = false; abRender(); toast('Built-in About page restored'); }
      catch (err) { toast(err.message, 'error'); }
      return;
    }
    const act = b.dataset.act; if (!act) return;
    if (act === 'pick' || act === 'clear') {
      const im = abPath(ab, b.dataset.img);
      if (act === 'clear') { if (im.obj) URL.revokeObjectURL(im.obj); im.url = null; im.file = null; im.obj = null; abRender(); return; }
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/gif';
      input.addEventListener('change', async () => {
        const f = input.files[0]; if (!f) return;
        if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { toast('Please choose a JPG, PNG, WEBP or GIF image.', 'error'); return; }
        const prepared = await prepareImage(f);
        if (prepared.size > MAX_UPLOAD_BYTES) { toast('That image is too large (maximum 8 MB).', 'error'); return; }
        if (im.obj) URL.revokeObjectURL(im.obj);
        im.file = prepared; im.obj = URL.createObjectURL(prepared); abRender();
      });
      input.click(); return;
    }
    const list = abPath(ab, b.dataset.list), i = Number(b.dataset.i);
    if (act === 'add') list.push(AB_NEW[b.dataset.list]());
    if (act === 'del') list.splice(i, 1);
    if (act === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
    if (act === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
    abRender();
  });
}
