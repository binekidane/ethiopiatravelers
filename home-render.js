// home-render.js — shows the home page "Who We Are" section the admin saved
// (Admin Dashboard → "Home Page" tab). If nothing has been saved yet, the built-in
// text in index.html stays as it is. Texts are stored per language; an empty
// language falls back to English.

let HOME_CONTENT = null;

function applyHomeContent(lang) {
  const c = HOME_CONTENT && HOME_CONTENT.who, box = document.getElementById('whoText');
  if (!c || !box) return;
  lang = lang || localStorage.getItem('site-language') || 'en';
  const t = (v) => (v && (v[lang] || v.en)) || '';
  const e = (v) => esc(t(v));

  box.innerHTML = `
    ${t(c.label) ? `<div class="about-label">${e(c.label)}</div>` : ''}
    ${t(c.heading) ? `<h2>${e(c.heading)}</h2>` : ''}
    ${c.paragraphs.map(p => t(p) ? `<p>${e(p)}</p>` : '').join('')}
    ${c.stats.length ? `<div class="stats">${c.stats.map(s => `<div><div class="stat-num">${esc(s.num)}</div><div class="stat-label">${e(s.label)}</div></div>`).join('')}</div>` : ''}`;

  const visual = document.getElementById('whoVisual');
  // With a photo saved it replaces the placeholder box; without one, the placeholder stays.
  if (visual && c.image) {
    visual.className = 'about-visual has-photo';
    visual.innerHTML = `<img src="${esc(imgUrl(c.image))}" alt="${e(c.heading)}" loading="lazy">`;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const res = await apiFetch('/pages/home');
    if (res && res.content) { HOME_CONTENT = res.content; applyHomeContent(); }
  } catch (err) { /* backend not running: keep the built-in text */ }
});
