// lightbox.js — full-screen viewer for a tour's photos and videos (used by tours.html).
//
//   openLightbox(items, startIndex)
//   items = [{ kind: 'image' | 'video' | 'embed', url, alt }]
// Keys: ← → to move, Esc to close. On phones: swipe. Videos stop when you close or move on.

const EMBED_HOSTS = ['https://www.youtube-nocookie.com/embed/', 'https://player.vimeo.com/video/', 'https://www.tiktok.com/embed/v2/', 'https://www.instagram.com/', 'https://www.facebook.com/plugins/video.php'];
const isSafeEmbed = (u) => typeof u === 'string' && EMBED_HOSTS.some(h => u.startsWith(h));

// Small picture used in strips: a photo, a video's first frame, or a YouTube thumbnail.
function mediaThumbHtml(it, alt) {
  if (it.kind === 'image') return `<img src="${esc(imgUrl(it.url))}" alt="${esc(alt || '')}" loading="lazy">`;
  if (it.kind === 'video') return `<video src="${esc(imgUrl(it.url))}#t=0.5" preload="metadata" muted playsinline tabindex="-1"></video><span class="mt-play">▶</span>`;
  const yt = String(it.url).match(/youtube-nocookie\.com\/embed\/([\w-]+)/);
  return (yt ? `<img src="https://img.youtube.com/vi/${esc(yt[1])}/mqdefault.jpg" alt="" loading="lazy">` : `<div class="mt-vimeo">${/tiktok/.test(it.url) ? 'TikTok' : /instagram/.test(it.url) ? 'Instagram' : /facebook/.test(it.url) ? 'Facebook' : 'Video'}</div>`) + '<span class="mt-play">▶</span>';
}

let lbState = null;
function openLightbox(items, start) {
  items = items.filter(it => it.kind !== 'embed' || isSafeEmbed(it.url));
  if (!items.length) return;
  closeLightbox();
  const overlay = document.createElement('div');
  overlay.className = 'lb';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Photo and video gallery');
  overlay.innerHTML = `
    <button class="lb-close" type="button" aria-label="Close">✕</button>
    <button class="lb-nav lb-prev" type="button" aria-label="Previous">‹</button>
    <div class="lb-stage" id="lbStage"></div>
    <button class="lb-nav lb-next" type="button" aria-label="Next">›</button>
    <div class="lb-count" id="lbCount"></div>`;
  document.body.appendChild(overlay);
  document.body.classList.add('lb-open');
  let i = Math.min(Math.max(start || 0, 0), items.length - 1);
  const stage = overlay.querySelector('#lbStage');

  function show() {
    const it = items[i];
    stage.innerHTML = '';                       // removing the old node also stops any playing video
    let el;
    if (it.kind === 'image') { el = document.createElement('img'); el.src = imgUrl(it.url); el.alt = it.alt || ''; }
    else if (it.kind === 'video') { el = document.createElement('video'); el.src = imgUrl(it.url); el.controls = true; el.playsInline = true; el.autoplay = false; }
    else {
      el = document.createElement('iframe');
      el.src = it.url;
      el.allow = 'fullscreen; picture-in-picture; encrypted-media';
      el.allowFullscreen = true;
      el.referrerPolicy = 'strict-origin-when-cross-origin';
      el.title = 'Tour video';
    }
    el.className = 'lb-media';
    stage.appendChild(el);
    overlay.querySelector('#lbCount').textContent = `${i + 1} / ${items.length}`;
    overlay.querySelector('.lb-prev').style.visibility = items.length > 1 ? '' : 'hidden';
    overlay.querySelector('.lb-next').style.visibility = items.length > 1 ? '' : 'hidden';
  }
  const go = (d) => { i = (i + d + items.length) % items.length; show(); };
  overlay.querySelector('.lb-close').addEventListener('click', closeLightbox);
  overlay.querySelector('.lb-prev').addEventListener('click', () => go(-1));
  overlay.querySelector('.lb-next').addEventListener('click', () => go(1));
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target === stage) closeLightbox(); });
  const onKey = (e) => {
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  };
  document.addEventListener('keydown', onKey);
  let x0 = null;
  overlay.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  overlay.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
  });
  lbState = { overlay, onKey, opener: document.activeElement };
  show();
  overlay.querySelector('.lb-close').focus();
}

function closeLightbox() {
  if (!lbState) return;
  document.removeEventListener('keydown', lbState.onKey);
  lbState.overlay.remove();
  document.body.classList.remove('lb-open');
  if (lbState.opener && lbState.opener.focus) lbState.opener.focus();
  lbState = null;
}
