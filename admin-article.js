// admin-article.js — the magazine "Article builder" used in the Post form (admin.js → openPostModal).
// An article is an ordered list of parts: Text, Heading, Photo, Photo row, Quote, Video link.
// Photos are uploaded when the post is saved. Needs ui-kit.js (toast, prepareImage, UPLOAD_PATH, parseVideoLink, openEntityModal).

const ART_MAX = 60;
const ART_LAYOUTS = [
  ['wide', 'Wide — page width'],
  ['full', 'Full width — edge to edge'],
  ['left', 'Half width — text wraps on the right'],
  ['right', 'Half width — text wraps on the left']
];
const ART_TYPE_NAMES = { text: 'Text', heading: 'Heading', image: 'Photo', photos: 'Photo row', quote: 'Quote', video: 'Video' };

function articleFieldHtml() {
  return `
    <div class="form-field article-field">
      <label>Article — build it like a magazine</label>
      <p class="hint" style="margin:0 0 12px;">Add parts one after another: write a paragraph, then a photo, then a quote, then more text. Readers see them in this order, so the pictures can tell the story along the way.</p>
      <div id="artBlocks"></div>
      <div class="art-add" id="artAdd">
        <span>Add:</span>
        <button type="button" class="btn-ghost" data-add="text">¶ Text</button>
        <button type="button" class="btn-ghost" data-add="heading">H Heading</button>
        <button type="button" class="btn-ghost" data-add="image">🖼️ Photo</button>
        <button type="button" class="btn-ghost" data-add="photos">▦ Photo row</button>
        <button type="button" class="btn-ghost" data-add="quote">❝ Quote</button>
        <button type="button" class="btn-ghost" data-add="video">▶ Video link</button>
      </div>
      <p class="hint gallery-status" id="artStatus"></p>
    </div>`;
}

function setupArticleField(existing, legacyBody) {
  const noImg = () => ({ url: null, file: null, obj: null });
  const mk = {
    text: () => ({ type: 'text', text: '' }),
    heading: () => ({ type: 'heading', text: '' }),
    quote: () => ({ type: 'quote', text: '', by: '' }),
    image: () => ({ type: 'image', img: noImg(), caption: '', layout: 'wide' }),
    photos: () => ({ type: 'photos', imgs: [], caption: '' }),
    video: () => ({ type: 'video', link: '', caption: '' })
  };
  let blocks = (existing || []).map(b => {
    if (b.type === 'image') return { type: 'image', img: { url: b.url, file: null, obj: null }, caption: b.caption || '', layout: b.layout || 'wide' };
    if (b.type === 'photos') return { type: 'photos', imgs: b.images.map(u => ({ url: u, file: null, obj: null })), caption: b.caption || '' };
    if (b.type === 'video') return { type: 'video', link: b.url, caption: b.caption || '' };
    return { ...b };
  });
  // An older post that only has plain text: start the builder with its paragraphs.
  if (!blocks.length && legacyBody && legacyBody.trim()) blocks = legacyBody.split(/\n\s*\n/).map(t => t.trim()).filter(Boolean).map(text => ({ type: 'text', text }));

  const root = $('artBlocks'), status = $('artStatus');
  const src = (im) => im.obj || (im.url ? imgUrl(im.url) : '');
  const thumb = (im, i) => `<div class="art-thumb"><img src="${esc(src(im))}" alt="">${i === undefined ? '' : `<button type="button" data-act="rmimg" data-k="${i}" aria-label="Remove photo">✕</button>`}</div>`;
  const tools = (i) => `<span class="ab-tools"><button type="button" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button><button type="button" data-act="down" ${i === blocks.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button><button type="button" class="danger" data-act="del" aria-label="Remove">✕</button></span>`;
  const caption = (b) => `<input type="text" data-f="caption" placeholder="Caption (optional)" value="${esc(b.caption || '')}" maxlength="300">`;

  function body(b) {
    if (b.type === 'text') return `<textarea data-f="text" rows="5" placeholder="Write a paragraph. Leave a blank line between paragraphs." maxlength="8000">${esc(b.text)}</textarea>`;
    if (b.type === 'heading') return `<input type="text" data-f="text" placeholder="Section heading" value="${esc(b.text)}" maxlength="160">`;
    if (b.type === 'quote') return `<textarea data-f="text" rows="2" placeholder="A line worth pulling out of the story" maxlength="500">${esc(b.text)}</textarea><input type="text" data-f="by" placeholder="Who said it (optional)" value="${esc(b.by || '')}" maxlength="80">`;
    if (b.type === 'video') return `<input type="url" data-f="link" placeholder="YouTube, Vimeo, Facebook, TikTok or Instagram video address" value="${esc(b.link)}">${caption(b)}`;
    if (b.type === 'image') return `<div class="art-photo-row">${src(b.img) ? thumb(b.img) : '<div class="art-thumb empty">No photo</div>'}
        <div class="art-photo-side"><button type="button" class="btn-ghost" data-act="pick">${src(b.img) ? 'Change photo' : 'Choose photo'}</button>
        <select data-f="layout" aria-label="Photo size and position">${ART_LAYOUTS.map(([v, n]) => `<option value="${v}" ${b.layout === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>${caption(b)}`;
    // photos
    return `<div class="art-thumbs">${b.imgs.map((im, k) => thumb(im, k)).join('')}${b.imgs.length < 4 ? '<button type="button" class="art-thumb add" data-act="pickmany">+ Add photos</button>' : ''}</div>
        <p class="hint" style="margin:6px 0;">2 to 4 photos shown side by side.</p>${caption(b)}`;
  }
  function render() {
    root.innerHTML = blocks.length ? blocks.map((b, i) => `
      <div class="art-block" data-i="${i}" data-type="${b.type}">
        <div class="art-block-top"><strong>${ART_TYPE_NAMES[b.type]}</strong>${tools(i)}</div>${body(b)}
      </div>`).join('') : '<p class="gallery-empty" style="padding:10px 0;">Nothing here yet — use the buttons below to add the first part.</p>';
    $('artAdd').querySelectorAll('button').forEach(x => { x.disabled = blocks.length >= ART_MAX; });
  }

  $('artAdd').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-add]'); if (!b) return;
    blocks.push(mk[b.dataset.add]()); render();
    const last = root.lastElementChild; if (last) last.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  root.addEventListener('input', (e) => {
    const el = e.target, f = el.dataset.f; if (!f) return;
    blocks[Number(el.closest('.art-block').dataset.i)][f] = el.value;
  });
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]'); if (!btn) return;
    const i = Number(btn.closest('.art-block').dataset.i), b = blocks[i], act = btn.dataset.act;
    if (act === 'del') { dropObjs(b); blocks.splice(i, 1); }
    else if (act === 'up' && i > 0) [blocks[i - 1], blocks[i]] = [blocks[i], blocks[i - 1]];
    else if (act === 'down' && i < blocks.length - 1) [blocks[i + 1], blocks[i]] = [blocks[i], blocks[i + 1]];
    else if (act === 'rmimg') { const [gone] = b.imgs.splice(Number(btn.dataset.k), 1); gone.obj && URL.revokeObjectURL(gone.obj); }
    else if (act === 'pick' || act === 'pickmany') {
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/gif';
      if (act === 'pickmany') input.multiple = true;
      input.addEventListener('change', async () => {
        const files = [...input.files].slice(0, act === 'pickmany' ? 4 - b.imgs.length : 1);
        for (const f of files) {
          if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { toast(`"${f.name}" is not a JPG, PNG, WEBP or GIF image.`, 'error'); continue; }
          const p = await prepareImage(f);
          if (p.size > MAX_UPLOAD_BYTES) { toast(`"${f.name}" is too large (maximum 8 MB).`, 'error'); continue; }
          const im = { url: null, file: p, obj: URL.createObjectURL(p) };
          if (act === 'pick') { b.img.obj && URL.revokeObjectURL(b.img.obj); b.img = im; } else b.imgs.push(im);
        }
        render();
      });
      input.click(); return;
    }
    render();
  });
  function dropObjs(b) { [b.img, ...(b.imgs || [])].forEach(im => im && im.obj && URL.revokeObjectURL(im.obj)); }
  render();

  return {
    // Checks every part, uploads new photos one by one, then returns the clean list for the server.
    async resolve() {
      blocks.forEach((b, i) => {
        const n = `Part ${i + 1} (${ART_TYPE_NAMES[b.type]})`;
        if (b.type === 'image' && !src(b.img)) throw new Error(`${n} has no photo — choose one or remove the part.`);
        if (b.type === 'photos' && b.imgs.length < 1) throw new Error(`${n} has no photos — add some or remove the part.`);
        if (b.type === 'video' && !parseVideoLink(b.link)) throw new Error(`${n}: that video link is not supported. Use a YouTube, Vimeo, Facebook, TikTok or Instagram address.`);
      });
      const pending = blocks.flatMap(b => [b.img, ...(b.imgs || [])]).filter(im => im && im.file && !im.url);
      let n = 0;
      for (const im of pending) {
        status.textContent = `Uploading photo ${++n} of ${pending.length}…`;
        const fd = new FormData(); fd.append('image', im.file, im.file.name || 'photo.jpg');
        im.url = (await apiFetch(UPLOAD_PATH, { method: 'POST', body: fd })).url;   // remembered, so a retry doesn't upload twice
      }
      status.textContent = '';
      return blocks.map(b => {
        if (b.type === 'image') return { type: 'image', url: b.img.url, caption: b.caption, layout: b.layout };
        if (b.type === 'photos') return { type: 'photos', images: b.imgs.map(im => im.url), caption: b.caption };
        if (b.type === 'video') return { type: 'video', url: parseVideoLink(b.link), caption: b.caption };
        return b.type === 'quote' ? { type: 'quote', text: b.text, by: b.by } : { type: b.type, text: b.text };
      });
    },
    dispose() { blocks.forEach(dropObjs); }
  };
}
