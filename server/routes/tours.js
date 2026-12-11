// routes/tours.js
const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { cleanImageUrl, cleanMediaList, releaseUploadedFile } = require('../middleware/upload');

const router = express.Router();

// ---- Scheduled trips: optional date + prices on a tour. After the last day the trip disappears from the public Tours page. ----
// "Today" is taken in Ethiopian time (UTC+3), so a trip stays bookable through its last day there.
const TODAY_SQL = "date('now', '+3 hours')";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => DATE_RE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
function cleanTrip(body, existing) {
  const pick = (k) => (body[k] === undefined ? (existing ? existing[k] : null) : body[k]);
  const norm = (v) => (v === '' || v === undefined || (typeof v === 'number' && Number.isNaN(v)) ? null : v);
  let start = norm(pick('trip_start')), end = norm(pick('trip_end'));
  let single = norm(pick('price_single')), couple = norm(pick('price_couple')), seats = norm(pick('seats'));
  if (start != null && !validDate(String(start))) throw new Error('The trip start date is not valid.');
  if (end != null && !validDate(String(end))) throw new Error('The trip end date is not valid.');
  if (end != null && start == null) throw new Error('Add a start date too (or clear the end date).');
  if (start != null && end != null && end < start) throw new Error('The trip end date is before the start date.');
  const money = (v, what) => { if (v == null) return null; const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > 1e8) throw new Error(`${what} must be an amount in birr.`); return Math.round(n * 100) / 100; };
  single = money(single, 'The price per person'); couple = money(couple, 'The price per couple');
  seats = null;   // places are not counted any more — the admin closes a full trip by hand
  if (start != null && single == null && couple == null) throw new Error('A dated trip needs a price per person and/or a price per couple.');
  if (start == null) { end = null; single = null; couple = null; seats = null; }   // not a dated trip: no booking fields
  return { trip_start: start, trip_end: end, price_single: single, price_couple: couple, seats };
}
const withTrip = (t) => {
  const last = t.trip_end || t.trip_start;
  const today = db.prepare(`SELECT ${TODAY_SQL} AS d`).get().d;
  const expired = !!last && last < today;
  return { ...t, expired, bookings_open: !t.booking_closed, bookable: !!t.trip_start && !expired && !t.booking_closed };
};

// Gallery items (extra photos + videos) for a tour, in the order the admin arranged them.
const getMedia = (tourId) => db.prepare('SELECT kind, url FROM tour_media WHERE tour_id = ? ORDER BY sort_order ASC, id ASC').all(tourId);
function saveMedia(tourId, list) {
  db.prepare('DELETE FROM tour_media WHERE tour_id = ?').run(tourId);
  const ins = db.prepare('INSERT INTO tour_media (tour_id, kind, url, sort_order) VALUES (?, ?, ?, ?)');
  list.forEach((m, i) => ins.run(tourId, m.kind, m.url, i));
}

// GET /api/tours — public (each tour includes its gallery in `media`)
router.get('/', (req, res) => {
  const showAll = req.query.all === '1' && req.user && req.user.role === 'admin';
  const tours = showAll
    ? db.prepare('SELECT * FROM tours ORDER BY sort_order ASC, id ASC').all()
    : db.prepare(`SELECT * FROM tours WHERE published = 1 AND (trip_start IS NULL OR COALESCE(trip_end, trip_start) >= ${TODAY_SQL}) ORDER BY COALESCE(trip_start, '9999') ASC, sort_order ASC, id ASC`).all();
  res.json({ tours: tours.map(t => ({ ...withTrip(t), media: getMedia(t.id) })) });
});

// POST /api/tours — admin only
router.post('/', requireAdmin, (req, res) => {
  const { slug, tag, title, duration, pace, group_size, description, sort_order, published } = req.body;
  if (!slug || !tag || !title || !duration || !pace || !group_size || !description) {
    return res.status(400).json({ error: 'slug, tag, title, duration, pace, group_size, and description are all required.' });
  }
  let image_url, media, trip;
  try { image_url = cleanImageUrl(req.body.image_url); media = cleanMediaList(req.body.media); trip = cleanTrip(req.body, null); }
  catch (e) { return res.status(400).json({ error: e.message }); }

  try {
    const result = db.prepare(`
      INSERT INTO tours (slug, tag, title, duration, pace, group_size, description, sort_order, published, image_url, trip_start, trip_end, price_single, price_couple, seats, booking_closed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(slug, tag, title, duration, pace, group_size, description, sort_order || 0, published === false ? 0 : 1, image_url || null, trip.trip_start, trip.trip_end, trip.price_single, trip.price_couple, trip.seats, req.body.bookings_open === false ? 1 : 0);
    if (media) saveMedia(result.lastInsertRowid, media);
    const tour = db.prepare('SELECT * FROM tours WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ tour: { ...withTrip(tour), media: getMedia(tour.id) } });
  } catch (err) {
    if (String(err).includes('UNIQUE')) return res.status(409).json({ error: 'A tour with that slug already exists.' });
    res.status(500).json({ error: 'Could not create tour.' });
  }
});

// PUT /api/tours/:id — admin only
router.put('/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM tours WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Tour not found.' });

  let image_url, media, trip;
  try { image_url = cleanImageUrl(req.body.image_url); media = cleanMediaList(req.body.media); trip = cleanTrip(req.body, existing); }
  catch (e) { return res.status(400).json({ error: e.message }); }

  const updated = { ...existing, ...req.body };
  const finalImage = image_url === undefined ? existing.image_url : image_url;

  try {
    db.prepare(`
      UPDATE tours SET slug=?, tag=?, title=?, duration=?, pace=?, group_size=?, description=?, sort_order=?, published=?, image_url=?, trip_start=?, trip_end=?, price_single=?, price_couple=?, seats=?, booking_closed=?
      WHERE id=?
    `).run(updated.slug, updated.tag, updated.title, updated.duration, updated.pace, updated.group_size, updated.description, updated.sort_order, updated.published ? 1 : 0, finalImage || null, trip.trip_start, trip.trip_end, trip.price_single, trip.price_couple, trip.seats, (req.body.bookings_open === undefined ? existing.booking_closed : (req.body.bookings_open ? 0 : 1)), req.params.id);
  } catch (err) {
    if (String(err).includes('UNIQUE')) return res.status(409).json({ error: 'A tour with that slug already exists.' });
    return res.status(500).json({ error: 'Could not update tour.' });
  }

  // Save the new gallery first, then delete only the files nothing refers to any more
  // (a photo moved between "cover" and "gallery" must survive).
  const dropped = [];
  if (media) {
    getMedia(existing.id).forEach(m => dropped.push(m.url));
    saveMedia(existing.id, media);
  }
  if (existing.image_url && existing.image_url !== finalImage) dropped.push(existing.image_url);
  dropped.forEach(releaseUploadedFile);
  const tour = db.prepare('SELECT * FROM tours WHERE id = ?').get(req.params.id);
  res.json({ tour: { ...withTrip(tour), media: getMedia(tour.id) } });
});

// DELETE /api/tours/:id — admin only
router.delete('/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT image_url FROM tours WHERE id = ?').get(req.params.id);
  const files = getMedia(req.params.id).map(m => m.url);
  const result = db.prepare('DELETE FROM tours WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Tour not found.' });
  db.prepare('DELETE FROM tour_media WHERE tour_id = ?').run(req.params.id);
  if (existing) releaseUploadedFile(existing.image_url);
  files.forEach(releaseUploadedFile);
  res.json({ success: true });
});

module.exports = router;
