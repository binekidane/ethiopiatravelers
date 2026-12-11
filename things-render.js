// things-render.js — draws "Things To Do": the region cards on tours.html and the region pages (region.html?r=<slug>).
// Uses the version saved in Admin Dashboard → Things To Do, or the built-in one (things-defaults.js) until then.
// Each text is kept per language; an empty language shows the English text.
// Needs api-client.js (apiFetch, esc, imgUrl) and things-defaults.js.

let THINGS = null;

function thingsText(v, lang) {
  lang = lang || localStorage.getItem('site-language') || 'en';
  return (v && (v[lang] || v.en)) || '';
}

// --- Tours page: the region cards ------------------------------------------
function renderThingsSection(lang) {
  const grid = document.getElementById('regionGrid');
  if (!grid || !THINGS) return;
  const t = (v) => esc(thingsText(v, lang));
  const head = document.getElementById('thingsHead');
  if (head && THINGS.saved) {
    // The saved text replaces the built-in translations, so stop i18n.js from writing over it.
    head.querySelectorAll('h2, p').forEach(el => el.removeAttribute('data-i18n'));
    head.querySelector('h2').textContent = thingsText(THINGS.heading, lang);
    head.querySelector('p').textContent = thingsText(THINGS.intro, lang);
  }
  grid.innerHTML = THINGS.regions.map(r => `
    <a href="region.html?r=${encodeURIComponent(r.slug)}" class="tour-card region-card">
      ${r.image ? `<div class="region-visual has-img"><img src="${esc(imgUrl(r.image))}" alt="${t(r.name)}" loading="lazy"></div>` : `<div class="region-visual">${t(r.name)}</div>`}
      ${thingsText(r.label, lang) ? `<div class="tour-tag">${t(r.label)}</div>` : ''}
      <h3>${t(r.name)}</h3>
      ${thingsText(r.summary, lang) ? `<p>${t(r.summary)}</p>` : ''}
      <span class="region-link">Explore ${t(r.name)} →</span>
    </a>`).join('');
}

// --- region.html: one region and its places --------------------------------
function renderRegionPage(lang) {
  const root = document.getElementById('regionPage');
  if (!root || !THINGS) return;
  const slug = new URLSearchParams(location.search).get('r');
  const r = THINGS.regions.find(x => x.slug === slug);
  if (!r) {
    root.innerHTML = `<section class="contact-hero"><div class="container"><h1>Region not found</h1>
      <p>This region may have been renamed or removed. <a href="tours.html#things-to-do">See all regions →</a></p></div></section>`;
    return;
  }
  const t = (v) => esc(thingsText(v, lang));
  const name = thingsText(r.name, lang);
  document.title = `${name} — EthiopiaTravelers`;
  root.innerHTML = `
    <section class="contact-hero region-hero ${r.image ? 'has-img' : ''}" ${r.image ? `style="--region-img:url('${esc(imgUrl(r.image))}')"` : ''}>
      <div class="container">
        <a href="tours.html#things-to-do" class="region-back">← All regions</a>
        ${thingsText(r.label, lang) ? `<div class="about-label" style="text-align:center;">${t(r.label)}</div>` : ''}
        <h1>${esc(name)}</h1>
        ${thingsText(r.intro, lang) ? `<p>${t(r.intro)}</p>` : ''}
      </div>
    </section>
    <section class="tours">
      <div class="container">
        <div class="section-head"><h2>Things to do in ${esc(name)}</h2></div>
        ${r.places.length ? `<div class="tour-grid place-grid">${r.places.map(p => `
          <div class="tour-card place-card">
            ${p.image ? `<img class="card-cover" src="${esc(imgUrl(p.image))}" alt="${t(p.title)}" loading="lazy">` : ''}
            ${thingsText(p.tag, lang) ? `<div class="tour-tag">${t(p.tag)}</div>` : ''}
            <h3>${t(p.title)}</h3>
            ${thingsText(p.text, lang) ? `<p>${t(p.text)}</p>` : ''}
          </div>`).join('')}</div>` : '<p style="color:var(--stone-dim);">Places for this region are coming soon.</p>'}
      </div>
    </section>
    <section class="cta">
      <div class="container">
        <h2>Want to visit ${esc(name)}?</h2>
        <p>Tell us what interests you and we'll help you plan the route.</p>
        <a href="contact.html" class="btn btn-primary">Get in Touch</a>
      </div>
    </section>`;
}

// Called again by i18n.js when the visitor changes language.
function applyThingsContent(lang) {
  renderThingsSection(lang);
  renderRegionPage(lang);
}

document.addEventListener('DOMContentLoaded', async () => {
  let saved = null;
  try { saved = (await apiFetch('/pages/things')).content; } catch (e) { /* backend not running: use the built-in content */ }
  THINGS = saved ? { ...saved, saved: true } : { ...thingsBuiltIn(), saved: false };
  applyThingsContent();
});
