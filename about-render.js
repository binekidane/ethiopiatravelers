// about-render.js — shows the About page text the admin saved ("About Page" tab in the admin panel).
// If nothing has been saved yet, the built-in text in about.html stays as it is.
// Each text is stored per language; a language left empty falls back to English.

let ABOUT_CONTENT = null;

function applyPageContent(lang) {
  const c = ABOUT_CONTENT, body = document.getElementById('aboutBody');
  if (!c || !body) return;
  lang = lang || localStorage.getItem('site-language') || 'en';
  const t = (v) => (v && (v[lang] || v.en)) || '';
  const e = (v) => esc(t(v));
  const title = document.getElementById('aboutTitle'), sub = document.getElementById('aboutSubtitle');
  if (title && t(c.hero.title)) { title.removeAttribute('data-i18n'); title.textContent = t(c.hero.title); }
  if (sub && t(c.hero.subtitle)) { sub.removeAttribute('data-i18n'); sub.textContent = t(c.hero.subtitle); }

  const photo = (url, alt, extra) => url ? `<div class="about-visual has-photo" ${extra || ''}><img src="${esc(imgUrl(url))}" alt="${esc(alt)}" loading="lazy"></div>` : '';
  const s = c.story, p = c.principles, m = c.team, k = c.cta;
  let html = '';
  if (t(s.heading) || s.paragraphs.length || s.image) {
    html += `<section class="about"><div class="container about-grid"${s.image ? '' : ' style="grid-template-columns:1fr;"'}>
      <div>${t(s.label) ? `<div class="about-label">${e(s.label)}</div>` : ''}${t(s.heading) ? `<h2>${e(s.heading)}</h2>` : ''}
        ${s.paragraphs.map(x => t(x) ? `<p>${e(x)}</p>` : '').join('')}</div>
      ${photo(s.image, t(s.heading))}</div></section>`;
  }
  if (p.cards.length) {
    html += `<section class="tours"><div class="container"><div class="section-head">${t(p.heading) ? `<h2>${e(p.heading)}</h2>` : ''}${t(p.intro) ? `<p>${e(p.intro)}</p>` : ''}</div>
      <div class="tour-grid">${p.cards.map(x => `<div class="tour-card">${t(x.tag) ? `<div class="tour-tag">${e(x.tag)}</div>` : ''}<h3>${e(x.title)}</h3><p>${e(x.text)}</p></div>`).join('')}</div></div></section>`;
  }
  if (m.members.length) {
    html += `<section class="about" style="border-top: none;"><div class="container"><div class="section-head">${t(m.heading) ? `<h2>${e(m.heading)}</h2>` : ''}${t(m.intro) ? `<p>${e(m.intro)}</p>` : ''}</div>
      <div class="tour-grid">${m.members.map(x => `<div class="tour-card">${x.photo ? photo(x.photo, x.name, 'style="aspect-ratio: 1/1; margin-bottom: 20px;"') : ''}<h3>${esc(x.name)}</h3><p>${e(x.role)}</p></div>`).join('')}</div></div></section>`;
  }
  if (t(k.heading)) {
    html += `<section class="cta"><div class="container"><h2>${e(k.heading)}</h2>${t(k.text) ? `<p>${e(k.text)}</p>` : ''}<a href="contact.html" class="btn btn-primary">${e(k.button) || 'Get in Touch'}</a></div></section>`;
  }
  if (html) body.innerHTML = html;
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const res = await apiFetch('/pages/about');
    if (res && res.content) { ABOUT_CONTENT = res.content; applyPageContent(); }
  } catch (err) { /* backend not running: keep the built-in text */ }
});
