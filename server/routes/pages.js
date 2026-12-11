// routes/pages.js — editable page content: the About page, the home page's "Who We Are" section, and Things To Do.
//
//   GET    /api/pages/about | /home | /things         public: { content } (null until an admin saves one → built-in text shows)
//   PUT    /api/admin/pages/about | /pages/home      admin:  save it
//   DELETE /api/admin/pages/about | /pages/home      admin:  go back to the built-in text
//
// Things To Do (Tours page section + one page per region, region.html?r=<slug>):
//   { heading:T, intro:T, regions:[{ slug, label:T, name:T, summary:T, intro:T, image:url|null,
//                                     places:[{ tag:T, title:T, text:T, image:url|null }] }] }
//
// Home ("Who We Are" on index.html):
//   { who:{ label:T, heading:T, paragraphs:[T], stats:[{ num, label:T }], image:url|null } }
//
// Content shape (every "T" is a text per language: { en, es, de, ar, am } — empty languages fall back to English):
//   { hero:{ title:T, subtitle:T },
//     story:{ label:T, heading:T, paragraphs:[T], image:url|null },
//     principles:{ heading:T, intro:T, cards:[{ tag:T, title:T, text:T }] },
//     team:{ heading:T, intro:T, members:[{ name, role:T, photo:url|null }] },
//     cta:{ heading:T, text:T, button:T } }
const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { cleanImageUrl, releaseUploadedFile } = require('../middleware/upload');

const LANGS = ['en', 'es', 'de', 'ar', 'am'];

db.exec(`CREATE TABLE IF NOT EXISTS page_content (
  page TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);

const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };

// One text in up to four languages.
function T(v, max, what) {
  const out = {};
  const src = typeof v === 'string' ? { en: v } : (v && typeof v === 'object' ? v : {});
  for (const l of LANGS) {
    const s = typeof src[l] === 'string' ? src[l].trim() : '';
    if (s.length > max) bad(`"${what}" is too long (maximum ${max} characters).`);
    if (s) out[l] = s;
  }
  return out;
}
function list(v, max, what) {
  if (v === undefined) return [];
  if (!Array.isArray(v)) bad(`"${what}" must be a list.`);
  if (v.length > max) bad(`"${what}" can have at most ${max} items.`);
  return v;
}
const img = (v) => { try { return cleanImageUrl(v || null) || null; } catch (e) { bad('Invalid image.'); } };

function cleanAbout(b) {
  if (!b || typeof b !== 'object') bad('Nothing to save.');
  const s = b.story || {}, p = b.principles || {}, t = b.team || {};
  return {
    hero: { title: T(b.hero && b.hero.title, 150, 'Page title'), subtitle: T(b.hero && b.hero.subtitle, 400, 'Page subtitle') },
    story: {
      label: T(s.label, 60, 'Story label'), heading: T(s.heading, 160, 'Story heading'),
      paragraphs: list(s.paragraphs, 12, 'Story paragraphs').map(x => T(x, 1500, 'Story paragraph')),
      image: img(s.image)
    },
    principles: {
      heading: T(p.heading, 120, 'Principles heading'), intro: T(p.intro, 300, 'Principles intro'),
      cards: list(p.cards, 9, 'Principle cards').map(c => ({ tag: T(c && c.tag, 40, 'Card tag'), title: T(c && c.title, 100, 'Card title'), text: T(c && c.text, 600, 'Card text') }))
    },
    team: {
      heading: T(t.heading, 120, 'Team heading'), intro: T(t.intro, 300, 'Team intro'),
      members: list(t.members, 12, 'Team members').map(m => {
        const name = String((m && m.name) || '').trim();
        if (name.length > 80) bad('A team member name is too long (maximum 80 characters).');
        return { name, role: T(m && m.role, 300, 'Team member role'), photo: img(m && m.photo) };
      })
    },
    cta: { heading: T(b.cta && b.cta.heading, 120, 'Call-to-action heading'), text: T(b.cta && b.cta.text, 300, 'Call-to-action text'), button: T(b.cta && b.cta.button, 40, 'Call-to-action button') }
  };
}

function cleanHome(b) {
  if (!b || typeof b !== 'object') bad('Nothing to save.');
  const w = b.who || {};
  return {
    who: {
      label: T(w.label, 60, 'Small label'), heading: T(w.heading, 160, 'Heading'),
      paragraphs: list(w.paragraphs, 6, 'Paragraphs').map(x => T(x, 1500, 'Paragraph')),
      stats: list(w.stats, 4, 'Numbers').map(x => {
        const num = String((x && x.num) || '').trim();
        if (num.length > 12) bad('A number is too long (maximum 12 characters, e.g. "12+").');
        return { num, label: T(x && x.label, 60, 'Number label') };
      }),
      image: img(w.image)
    }
  };
}

// A web-address-safe name for a region, made from its English name (unique within the list).
function slugify(v) {
  return String(v || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'region';
}
function cleanThings(b) {
  if (!b || typeof b !== 'object') bad('Nothing to save.');
  const used = new Set();
  return {
    heading: T(b.heading, 120, 'Section heading'), intro: T(b.intro, 400, 'Section intro'),
    regions: list(b.regions, 15, 'Regions').map(r => {
      r = r || {};
      const name = T(r.name, 80, 'Region name');
      if (!name.en) bad('Every region needs an English name.');
      let slug = slugify(r.slug || name.en), n = 2;
      while (used.has(slug)) slug = `${slugify(r.slug || name.en)}-${n++}`;
      used.add(slug);
      return {
        slug, name, label: T(r.label, 60, 'Region label'),
        summary: T(r.summary, 300, 'Region summary'), intro: T(r.intro, 1500, 'Region introduction'),
        image: img(r.image),
        places: list(r.places, 20, 'Places').map(x => ({
          tag: T(x && x.tag, 40, 'Place tag'), title: T(x && x.title, 120, 'Place name'),
          text: T(x && x.text, 1200, 'Place description'), image: img(x && x.image)
        }))
      };
    })
  };
}

const PAGES = {
  things: {
    clean: cleanThings,
    images: (c) => (c.regions || []).flatMap(r => [r.image, ...(r.places || []).map(p => p.image)])
  },
  about: {
    clean: cleanAbout,
    images: (c) => [c.story && c.story.image, ...((c.team && c.team.members) || []).map(m => m.photo)]
  },
  home: {
    clean: cleanHome,
    images: (c) => [c.who && c.who.image]
  }
};
const imagesOf = (page, c) => (c ? PAGES[page].images(c).filter(Boolean) : []);
function readPage(page) {
  const row = db.prepare('SELECT content FROM page_content WHERE page = ?').get(page);
  if (!row) return null;
  try { return JSON.parse(row.content); } catch (e) { return null; }
}
const known = (req, res, next) => (PAGES[req.params.page] ? next() : res.status(404).json({ error: 'Unknown page.' }));

const router = express.Router();          // public
router.get('/:page', known, (req, res) => res.json({ content: readPage(req.params.page) }));

const adminRouter = express.Router();     // mounted under /api/admin
adminRouter.use(requireAdmin);
adminRouter.put('/pages/:page', known, (req, res) => {
  const page = req.params.page;
  let clean;
  try { clean = PAGES[page].clean(req.body); } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
  const before = imagesOf(page, readPage(page));
  db.prepare(`INSERT INTO page_content (page, content, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(page) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`).run(page, JSON.stringify(clean));
  const now = imagesOf(page, clean);
  before.filter(u => !now.includes(u)).forEach(releaseUploadedFile);   // delete photos that were removed
  res.json({ content: clean });
});
// DELETE /api/admin/pages/:page — go back to the page's built-in text
adminRouter.delete('/pages/:page', known, (req, res) => {
  const page = req.params.page;
  const before = imagesOf(page, readPage(page));
  db.prepare('DELETE FROM page_content WHERE page = ?').run(page);
  before.forEach(releaseUploadedFile);
  res.json({ ok: true });
});

module.exports = { router, adminRouter };
