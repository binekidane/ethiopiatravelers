// middleware/upload.js
// Handles image uploads from the admin panel.
//
//  - Files are saved to UPLOAD_DIR (default: server/uploads) with a random
//    filename, so nobody can guess or overwrite another file's name.
//  - Only JPG / PNG / WEBP / GIF up to 8 MB are accepted. We check the file's
//    declared type AND its first bytes ("magic numbers"), so a renamed
//    non-image file is rejected.
//  - The database stores only the web path (e.g. "/uploads/ab12....jpg"), never
//    a full URL, so moving the site to a new domain doesn't break images.

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const MAX_BYTES = 8 * 1024 * 1024;
const URL_PATTERN = /^\/uploads\/[A-Za-z0-9._-]+$/;

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + EXT[file.mimetype])
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (EXT[file.mimetype]) return cb(null, true);
    cb(new Error('Only JPG, PNG, WEBP or GIF images are allowed.'));
  }
});

function looksLikeImage(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(12);
  fs.readSync(fd, buf, 0, 12, 0);
  fs.closeSync(fd);
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isGif = buf.slice(0, 4).toString('ascii') === 'GIF8';
  const isWebp = buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  return isJpeg || isPng || isGif || isWebp;
}

// Express middleware: expects a form field named "image".
function handleUpload(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'That image is too large (maximum 8 MB).' : err.message;
      return res.status(400).json({ error: msg });
    }
    if (!req.file) return res.status(400).json({ error: 'No image file was received.' });
    if (!looksLikeImage(req.file.path)) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'That file does not look like a valid image.' });
    }
    next();
  });
}

// ---- Videos (tour galleries) ----
// MP4 or WEBM, up to MAX_VIDEO_MB (default 80 MB). Checked by first bytes, like images.
const VIDEO_EXT = { 'video/mp4': '.mp4', 'video/webm': '.webm' };
// Some browsers/tools send a generic mimetype, so fall back to the file extension.
function videoExtFor(file) {
  if (VIDEO_EXT[file.mimetype]) return VIDEO_EXT[file.mimetype];
  const e = path.extname(file.originalname || '').toLowerCase();
  return (e === '.mp4' || e === '.webm') && /^(video\/|application\/octet-stream)/.test(file.mimetype || '') ? e : '';
}
const MAX_VIDEO_BYTES = (Number(process.env.MAX_VIDEO_MB) || 80) * 1024 * 1024;
const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + videoExtFor(file))
  }),
  limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
  fileFilter: (req, file, cb) => videoExtFor(file) ? cb(null, true) : cb(new Error('Only MP4 or WEBM videos are allowed.'))
});
function looksLikeVideo(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(12);
  fs.readSync(fd, buf, 0, 12, 0);
  fs.closeSync(fd);
  const isMp4 = buf.slice(4, 8).toString('ascii') === 'ftyp';
  const isWebm = buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  return isMp4 || isWebm;
}
// Express middleware: expects a form field named "video".
function handleVideoUpload(req, res, next) {
  videoUpload.single('video')(req, res, (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? `That video is too large (maximum ${Math.round(MAX_VIDEO_BYTES / 1048576)} MB). For longer videos, paste a YouTube or Vimeo link instead.` : err.message;
      return res.status(400).json({ error: msg });
    }
    if (!req.file) return res.status(400).json({ error: 'No video file was received.' });
    if (!looksLikeVideo(req.file.path)) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'That file does not look like a valid MP4 or WEBM video.' });
    }
    next();
  });
}

// Removes a previously uploaded file from disk (ignores anything that isn't one of ours).
function deleteUploadedFile(url) {
  if (!url || !URL_PATTERN.test(url)) return;
  fs.unlink(path.join(UPLOAD_DIR, path.basename(url)), () => {});
}

// Like deleteUploadedFile, but first checks that no product, tour or post still uses
// the file. Needed once merchants can submit image paths: nobody should be able to
// delete a photo that another product is showing.
// Editable page content (About page) is stored as JSON text; a photo in use appears in it as a quoted path.
function pageContentUses(db, url) {
  const q = '"' + url + '"';
  try { if (db.prepare('SELECT 1 FROM page_content WHERE instr(content, ?) > 0 LIMIT 1').get(q)) return true; } catch (e) { /* table not created yet */ }
  try { if (db.prepare('SELECT 1 FROM magazine_posts WHERE instr(blocks, ?) > 0 LIMIT 1').get(q)) return true; } catch (e) { /* column not created yet */ }
  return false;
}

function releaseUploadedFile(url) {
  if (!url || !URL_PATTERN.test(url)) return;
  const db = require('../db');
  const inUse = ['shop_items', 'tours', 'magazine_posts']
    .some(t => db.prepare(`SELECT 1 FROM ${t} WHERE image_url = ? LIMIT 1`).get(url))
    || db.prepare('SELECT 1 FROM tour_media WHERE url = ? LIMIT 1').get(url)
    || (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'orders'").get() && db.prepare('SELECT 1 FROM orders WHERE receipt_url = ? LIMIT 1').get(url))
    || (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'bookings'").get() && db.prepare('SELECT 1 FROM bookings WHERE receipt_url = ? LIMIT 1').get(url))
    || db.prepare('SELECT 1 FROM shop_items WHERE instr(gallery, ?) > 0 LIMIT 1').get('"' + url + '"')
    || db.prepare('SELECT 1 FROM site_settings WHERE value = ? LIMIT 1').get(url)
    || pageContentUses(db, url);
  if (!inUse) deleteUploadedFile(url);
}

// Validates an image_url coming from the browser. Returns undefined (not provided),
// null (remove the image) or a safe "/uploads/..." path. Throws on anything else.
function cleanImageUrl(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value === 'string' && URL_PATTERN.test(value)) return value;
  throw new Error('Invalid image path.');
}

// Turns a pasted video link (YouTube, Vimeo, Facebook, TikTok, Instagram) into a safe embed address, or returns null.
function toEmbedUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch (e) { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/); id = m && m[1]; }
  }
  if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return 'https://www.youtube-nocookie.com/embed/' + id;
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = u.pathname.match(/(?:^\/video\/|^\/)(\d{5,12})(?:\/|$)/);
    if (m) return 'https://player.vimeo.com/video/' + m[1];
  }
  if (host === 'tiktok.com') {
    const m = u.pathname.match(/\/(?:video|embed\/v2)\/(\d{8,25})/);
    if (m) return 'https://www.tiktok.com/embed/v2/' + m[1];
  }
  if (host === 'instagram.com') {
    const m = u.pathname.match(/\/(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,20})/);
    if (m) return 'https://www.instagram.com/' + (m[1] === 'reels' ? 'reel' : m[1]) + '/' + m[2] + '/embed';
  }
  if (host === 'facebook.com' || host === 'fb.com' || host === 'web.facebook.com') {
    if (u.pathname === '/plugins/video.php' && u.searchParams.get('href')) return toEmbedUrl(u.searchParams.get('href'));
    if (/\/(videos|reel|watch)\b/.test(u.pathname) && (/\/(videos|reel)\/\d+/.test(u.pathname) || u.searchParams.get('v'))) {
      const clean = 'https://www.facebook.com' + u.pathname + (u.searchParams.get('v') ? '?v=' + encodeURIComponent(u.searchParams.get('v')) : '');
      return 'https://www.facebook.com/plugins/video.php?show_text=false&href=' + encodeURIComponent(clean);
    }
  }
  return null;
}

const IMAGE_EXTS = /\.(jpe?g|png|webp|gif)$/i, VIDEO_EXTS = /\.(mp4|webm)$/i;
const MAX_MEDIA_ITEMS = 40;
// Validates a tour's gallery list coming from the browser: [{ kind, url }, ...] in display order.
// Returns a clean array or throws an Error with a message fit to show the admin.
function cleanMediaList(list) {
  if (list === undefined) return undefined;
  if (!Array.isArray(list)) throw new Error('Gallery must be a list.');
  if (list.length > MAX_MEDIA_ITEMS) throw new Error(`A tour can have at most ${MAX_MEDIA_ITEMS} gallery items.`);
  return list.map((m) => {
    const kind = m && m.kind, url = m && m.url;
    if (kind === 'image' && typeof url === 'string' && URL_PATTERN.test(url) && IMAGE_EXTS.test(url)) return { kind, url };
    if (kind === 'video' && typeof url === 'string' && URL_PATTERN.test(url) && VIDEO_EXTS.test(url)) return { kind, url };
    if (kind === 'embed') {
      const embed = toEmbedUrl(url);
      if (!embed) throw new Error('That video link is not supported. Use a YouTube, Vimeo, Facebook, TikTok or Instagram video address.');
      return { kind, url: embed };
    }
    throw new Error('One of the gallery items is not valid.');
  });
}

// ---- Magazine articles: an ordered list of blocks (text, heading, photo, photo row, quote, video) ----
const MAX_BLOCKS = 60;
const PHOTO_LAYOUTS = ['full', 'wide', 'left', 'right'];
const photoUrl = (u) => {
  if (typeof u === 'string' && URL_PATTERN.test(u) && IMAGE_EXTS.test(u)) return u;
  throw new Error('One of the article photos is missing or not valid.');
};
const str = (v, max, what) => {
  const t = typeof v === 'string' ? v.trim() : '';
  if (t.length > max) throw new Error(`${what} is too long (maximum ${max} characters).`);
  return t;
};
// Returns a clean array or throws an Error with a message fit to show the admin. undefined = "not provided".
function cleanArticleBlocks(list) {
  if (list === undefined) return undefined;
  if (!Array.isArray(list)) throw new Error('Article content must be a list.');
  if (list.length > MAX_BLOCKS) throw new Error(`An article can have at most ${MAX_BLOCKS} parts.`);
  const out = [];
  for (const b of list) {
    const type = b && b.type;
    if (type === 'text') { const text = str(b.text, 8000, 'A text part'); if (text) out.push({ type, text }); }
    else if (type === 'heading') { const text = str(b.text, 160, 'A heading'); if (text) out.push({ type, text }); }
    else if (type === 'quote') { const text = str(b.text, 500, 'A quote'); if (text) out.push({ type, text, by: str(b.by, 80, 'A quote credit') }); }
    else if (type === 'image') out.push({ type, url: photoUrl(b.url), caption: str(b.caption, 300, 'A caption'), layout: PHOTO_LAYOUTS.includes(b.layout) ? b.layout : 'wide' });
    else if (type === 'photos') {
      if (!Array.isArray(b.images) || b.images.length < 1 || b.images.length > 4) throw new Error('A photo row needs 1 to 4 photos.');
      out.push({ type, images: b.images.map(photoUrl), caption: str(b.caption, 300, 'A caption') });
    }
    else if (type === 'video') {
      const url = toEmbedUrl(b.url);
      if (!url) throw new Error('That video link is not supported. Use a YouTube, Vimeo, Facebook, TikTok or Instagram video address.');
      out.push({ type, url, caption: str(b.caption, 300, 'A caption') });
    }
    else throw new Error('One of the article parts is not valid.');
  }
  return out;
}
const blockImages = (blocks) => (blocks || []).flatMap(b => b.type === 'image' ? [b.url] : b.type === 'photos' ? b.images : []);

module.exports = { cleanArticleBlocks, blockImages, handleVideoUpload, toEmbedUrl, cleanMediaList, UPLOAD_DIR, handleUpload, deleteUploadedFile, releaseUploadedFile, cleanImageUrl };
