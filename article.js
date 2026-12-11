// article.js — shows one magazine story (article.html?id=…) laid out like a magazine feature:
// a full-width cover, then the parts the admin built (text, headings, photos, photo rows, quotes, videos) in order.

(async function () {
  const root = document.getElementById('articleRoot');
  const id = Number(new URLSearchParams(location.search).get('id'));
  const paragraphs = (t) => String(t).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const fail = (msg) => { root.innerHTML = `<section class="contact-hero"><div class="container"><h1>Story not found</h1><p>${esc(msg)}</p><p><a class="btn btn-primary" href="magazine.html">Back to the Magazine</a></p></div></section>`; };
  if (!id) return fail('That link is missing the story number.');

  let post;
  try { post = (await apiFetch('/magazine/' + id)).post; }
  catch (err) { return fail(err.status === 404 ? 'This story is not available — it may have been removed.' : `Couldn't load it right now (${err.message}).`); }
  document.title = post.title + ' — EthiopiaTravelers Magazine';

  // Every picture in reading order, so clicking any photo opens a viewer that can move through them all.
  const gallery = [];
  const addPic = (url, alt) => gallery.push({ kind: 'image', url, alt: alt || post.title }) - 1;
  const coverIdx = post.image_url ? addPic(post.image_url, post.title) : -1;

  let blocks = post.blocks || [];
  if (!blocks.length && post.body) blocks = [{ type: 'text', text: post.body }];     // older posts with plain text only

  let firstText = true;
  const fig = (url, caption, cls) => {
    const i = addPic(url, caption);
    return `<figure class="art-fig ${cls}"><button type="button" class="art-zoom" data-pic="${i}" aria-label="Open photo"><img src="${esc(imgUrl(url))}" alt="${esc(caption || post.title)}" loading="lazy"></button>${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
  };
  const parts = blocks.map(b => {
    if (b.type === 'text') { const h = `<div class="art-text${firstText ? ' art-first' : ''}">${paragraphs(b.text)}</div>`; firstText = false; return h; }
    if (b.type === 'heading') return `<h2 class="art-h">${esc(b.text)}</h2>`;
    if (b.type === 'quote') return `<blockquote class="art-quote"><p>${esc(b.text)}</p>${b.by ? `<cite>— ${esc(b.by)}</cite>` : ''}</blockquote>`;
    if (b.type === 'image') return fig(b.url, b.caption, 'art-' + (b.layout || 'wide'));
    if (b.type === 'photos') {
      const cells = b.images.map(u => { const i = addPic(u, b.caption); return `<button type="button" class="art-zoom" data-pic="${i}" aria-label="Open photo"><img src="${esc(imgUrl(u))}" alt="${esc(b.caption || post.title)}" loading="lazy"></button>`; }).join('');
      return `<figure class="art-fig art-row art-row-${b.images.length}"><div class="art-row-grid">${cells}</div>${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`;
    }
    if (b.type === 'video' && typeof isSafeEmbed === 'function' && isSafeEmbed(b.url)) {
      return `<figure class="art-fig art-wide art-video"><div class="art-video-frame"><iframe src="${esc(b.url)}" title="${esc(b.caption || 'Video')}" loading="lazy" allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`;
    }
    return '';
  }).join('');

  const date = post.created_at ? new Date(post.created_at.replace(' ', 'T') + 'Z').toLocaleDateString(document.documentElement.lang || 'en', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const words = blocks.reduce((n, b) => n + (b.text ? b.text.split(/\s+/).length : 0), 0) + String(post.body || '').split(/\s+/).filter(Boolean).length * (blocks.length ? 0 : 1);
  const mins = Math.max(1, Math.round(words / 200));
  root.innerHTML = `
    <header class="art-hero${post.image_url ? ' has-cover' : ''}">
      ${post.image_url ? `<img src="${esc(imgUrl(post.image_url))}" alt="">` : ''}
      <div class="art-hero-inner container">
        <a class="art-back" href="magazine.html">← Magazine</a>
        <div class="tour-tag">${esc(post.tag)}</div>
        <h1>${esc(post.title)}</h1>
        <p class="art-dek">${esc(post.excerpt)}</p>
        <div class="art-meta">${[date, words > 60 ? mins + ' min read' : '', gallery.length > 1 ? gallery.length + ' photos' : ''].filter(Boolean).join(' · ')}</div>
      </div>
    </header>
    <article class="art-body">${parts || '<p class="art-empty">This story has no text yet.</p>'}</article>
    <div class="art-end container"><a class="btn btn-primary" href="magazine.html">← Back to the Magazine</a> <a class="btn" href="contact.html">Plan a trip like this</a></div>`;

  root.addEventListener('click', (e) => {
    const z = e.target.closest('.art-zoom'); if (z) openLightbox(gallery, Number(z.dataset.pic));
  });
  if (coverIdx >= 0) root.querySelector('.art-hero img').addEventListener('click', () => openLightbox(gallery, coverIdx));

  // More stories
  try {
    const others = (await apiFetch('/magazine')).posts.filter(p => p.id !== post.id).slice(0, 3);
    if (others.length) {
      document.getElementById('moreGrid').innerHTML = others.map(p => `
        <article class="tour-card mag-card">
          ${p.image_url ? `<a href="article.html?id=${p.id}" class="mag-cover-link" tabindex="-1" aria-hidden="true"><img class="card-cover" src="${esc(imgUrl(p.image_url))}" alt="" loading="lazy"></a>` : ''}
          <div class="mag-card-text"><div class="tour-tag">${esc(p.tag)}</div><h3><a href="article.html?id=${p.id}">${esc(p.title)}</a></h3><p>${esc(p.excerpt)}</p>
          <a class="mag-read" href="article.html?id=${p.id}">Read the story →</a></div></article>`).join('');
      document.getElementById('moreStories').style.display = '';
    }
  } catch (e) { /* the story itself is already shown */ }
})();
