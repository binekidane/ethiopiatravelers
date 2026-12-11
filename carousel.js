// carousel.js — the photo/video slider on each tour card (used by tours.html).
//
//   carouselHtml(items, title, id)  → HTML for one tour's slider
//   initCarousels(rootElement)      → makes every slider inside it work (arrows, swipe, thumbnails, keys)
// items = [{ kind: 'image' | 'video' | 'embed', url }]   (needs lightbox.js for isSafeEmbed / mediaThumbHtml)

function carouselHtml(items, title, id) {
  items = items.filter(it => it.kind !== 'embed' || isSafeEmbed(it.url));
  if (!items.length) return `<div class="tour-item-visual">${esc(title)} photo</div>`;
  const many = items.length > 1;
  const slides = items.map((it, i) => {
    let inner;
    if (it.kind === 'image') inner = `<img src="${esc(imgUrl(it.url))}" alt="${esc(title)} — photo ${i + 1}" ${i ? 'loading="lazy"' : ''}>`;
    else if (it.kind === 'video') inner = `<video src="${esc(imgUrl(it.url))}" controls preload="metadata" playsinline></video>`;
    else inner = `<div class="tc-embed" data-src="${esc(it.url)}"></div>`;
    return `<div class="tc-slide" data-kind="${it.kind}" aria-hidden="${i ? 'true' : 'false'}">${inner}</div>`;
  }).join('');
  return `
  <div class="tour-carousel" data-gi="${id}" data-count="${items.length}" data-title="${esc(title)}" role="region" aria-roledescription="carousel" aria-label="${esc(title)} photos and videos" tabindex="0">
    <div class="tc-stage"><div class="tc-track">${slides}</div>
      ${many ? `<button type="button" class="tc-nav tc-prev" aria-label="Previous">‹</button><button type="button" class="tc-nav tc-next" aria-label="Next">›</button>` : ''}
      <span class="tc-count">${many ? `1 / ${items.length}` : ''}</span>
    </div>
    ${many ? `<div class="tc-thumbs">${items.map((it, i) => `<button type="button" class="tc-thumb${i ? '' : ' on'}" data-go="${i}" aria-label="Show ${it.kind === 'image' ? 'photo' : 'video'} ${i + 1}">${mediaThumbHtml(it, title)}</button>`).join('')}</div>` : ''}
  </div>`;
}

function initCarousels(root, galleries) {
  root.querySelectorAll(".tour-carousel").forEach((el) => {
    const items = galleries[Number(el.dataset.gi)];
    const track = el.querySelector('.tc-track'), slides = [...el.querySelectorAll('.tc-slide')];
    const thumbs = [...el.querySelectorAll('.tc-thumb')], count = el.querySelector('.tc-count');
    const n = slides.length; let cur = 0;

    function leave(s) {                       // stop playback on the slide we are leaving
      const v = s.querySelector('video'); if (v) v.pause();
      const box = s.querySelector('.tc-embed'); if (box) box.innerHTML = '';
    }
    function enter(s) {
      const box = s.querySelector('.tc-embed');
      if (box && !box.firstChild) {
        const f = document.createElement('iframe');
        f.src = box.dataset.src; f.title = el.dataset.title + ' video'; f.loading = 'lazy';
        f.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
        f.referrerPolicy = 'strict-origin-when-cross-origin';
        box.appendChild(f);
      }
    }
    function go(i) {
      i = (i + n) % n;
      if (i !== cur) leave(slides[cur]);
      cur = i;
      track.style.transform = `translateX(-${i * 100}%)`;
      slides.forEach((s, k) => s.setAttribute('aria-hidden', k === i ? 'false' : 'true'));
      thumbs.forEach((t, k) => t.classList.toggle('on', k === i));
      if (thumbs[i]) { const bar = thumbs[i].parentElement; bar.scrollTo({ left: thumbs[i].offsetLeft - bar.clientWidth / 2 + thumbs[i].clientWidth / 2, behavior: 'smooth' }); }
      if (count && n > 1) count.textContent = `${i + 1} / ${n}`;
      enter(slides[i]);
    }
    enter(slides[0]);
    const prev = el.querySelector('.tc-prev'), next = el.querySelector('.tc-next');
    if (prev) prev.addEventListener('click', () => go(cur - 1));
    if (next) next.addEventListener('click', () => go(cur + 1));
    thumbs.forEach(t => t.addEventListener('click', () => go(Number(t.dataset.go))));
    el.addEventListener('keydown', (e) => {
      if (e.target.closest('video, iframe')) return;
      if (e.key === 'ArrowLeft') { go(cur - 1); e.preventDefault(); } else if (e.key === 'ArrowRight') { go(cur + 1); e.preventDefault(); }
    });
    let x0 = null;                               // swipe on phones
    track.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    track.addEventListener('touchend', (e) => {
      if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 45) go(cur + (dx < 0 ? 1 : -1));
    });
  });
}
