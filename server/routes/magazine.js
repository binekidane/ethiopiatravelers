// routes/magazine.js
const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { cleanImageUrl, releaseUploadedFile, cleanArticleBlocks, blockImages } = require('../middleware/upload');

const router = express.Router();

// Posts are stored with the article layout as JSON text; the API always hands it out as a real list.
function out(post) {
  let blocks = [];
  try { blocks = post.blocks ? JSON.parse(post.blocks) : []; } catch (e) { blocks = []; }
  return { ...post, blocks };
}

// GET /api/magazine — public
router.get('/', (req, res) => {
  const showAll = req.query.all === '1' && req.user && req.user.role === 'admin';
  const posts = showAll
    ? db.prepare('SELECT * FROM magazine_posts ORDER BY created_at DESC, id DESC').all()
    : db.prepare('SELECT * FROM magazine_posts WHERE published = 1 ORDER BY created_at DESC, id DESC').all();
  // The list only needs a count of the pictures, not the whole article.
  res.json({ posts: posts.map(p => { const o = out(p); const n = blockImages(o.blocks).length; delete o.blocks; return { ...o, photo_count: n + (p.image_url ? 1 : 0) }; }) });
});

// GET /api/magazine/:id — public, single post (unpublished ones only for admins)
router.get('/:id', (req, res) => {
  const post = db.prepare('SELECT * FROM magazine_posts WHERE id = ?').get(req.params.id);
  const isAdmin = req.user && req.user.role === 'admin';
  if (!post || (!post.published && !isAdmin)) return res.status(404).json({ error: 'Article not found.' });
  res.json({ post: out(post) });
});

// POST /api/magazine — admin only
router.post('/', requireAdmin, (req, res) => {
  const { tag, title, excerpt, body, published } = req.body;
  if (!tag || !title || !excerpt) {
    return res.status(400).json({ error: 'tag, title, and excerpt are required.' });
  }
  let image_url, blocks;
  try { image_url = cleanImageUrl(req.body.image_url); blocks = cleanArticleBlocks(req.body.blocks); }
  catch (e) { return res.status(400).json({ error: e.message }); }

  const result = db.prepare(`
    INSERT INTO magazine_posts (tag, title, excerpt, body, published, image_url, blocks)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(tag, title, excerpt, body || '', published === false ? 0 : 1, image_url || null, blocks ? JSON.stringify(blocks) : null);
  const post = db.prepare('SELECT * FROM magazine_posts WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ post: out(post) });
});

// PUT /api/magazine/:id — admin only
router.put('/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM magazine_posts WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Post not found.' });

  let image_url, blocks;
  try { image_url = cleanImageUrl(req.body.image_url); blocks = cleanArticleBlocks(req.body.blocks); }
  catch (e) { return res.status(400).json({ error: e.message }); }

  const updated = { ...existing, ...req.body };
  const finalImage = image_url === undefined ? existing.image_url : image_url;
  const finalBlocks = blocks === undefined ? existing.blocks : JSON.stringify(blocks);

  db.prepare(`
    UPDATE magazine_posts SET tag=?, title=?, excerpt=?, body=?, published=?, image_url=?, blocks=?
    WHERE id=?
  `).run(updated.tag, updated.title, updated.excerpt, updated.body, updated.published ? 1 : 0, finalImage || null, finalBlocks || null, req.params.id);

  // Delete only files nothing refers to any more (a photo moved between cover and article must survive).
  const dropped = [];
  if (existing.image_url && existing.image_url !== finalImage) dropped.push(existing.image_url);
  if (blocks !== undefined) { let before = []; try { before = blockImages(JSON.parse(existing.blocks || '[]')); } catch (e) { /* ignore */ } dropped.push(...before); }
  dropped.forEach(releaseUploadedFile);
  const post = db.prepare('SELECT * FROM magazine_posts WHERE id = ?').get(req.params.id);
  res.json({ post: out(post) });
});

// DELETE /api/magazine/:id — admin only
router.delete('/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT image_url, blocks FROM magazine_posts WHERE id = ?').get(req.params.id);
  const result = db.prepare('DELETE FROM magazine_posts WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Post not found.' });
  if (existing) {
    let imgs = []; try { imgs = blockImages(JSON.parse(existing.blocks || '[]')); } catch (e) { /* ignore */ }
    [existing.image_url, ...imgs].forEach(releaseUploadedFile);
  }
  res.json({ success: true });
});

module.exports = router;
