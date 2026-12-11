// routes/backup.js — Admin → Backup: download a copy of the database, and move
// data onto a new server (e.g. from your PC to the live site) without GitHub.
//
//   GET  /api/admin/backup/database   download a copy of the whole database (.db file)
//   POST /api/admin/backup/database   upload a .db file to replace the current one (field "database")
//                                     → saved next to the live one, swapped in on restart (db.js),
//                                       then the server restarts itself
//   POST /api/admin/backup/photos     upload photos from another copy of the site (field "photos"),
//                                     keeping their file names so the database still finds them
//
// All admin-only (mounted under /api/admin, which requires an admin).
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { DatabaseSync } = require('node:sqlite');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { UPLOAD_DIR } = require('../middleware/upload');

const router = express.Router();
router.use(requireAdmin);

// --- Download a copy ---------------------------------------------------------
router.get('/backup/database', (req, res) => {
  const tmp = path.join(os.tmpdir(), `et-backup-${Date.now()}.db`);
  try {
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);   // a complete, consistent copy in one file
  } catch (err) {
    return res.status(500).json({ error: 'Could not make the backup: ' + err.message });
  }
  const stamp = new Date().toISOString().slice(0, 10);
  res.download(tmp, `ethiopiatravelers-backup-${stamp}.db`, () => fs.unlink(tmp, () => {}));
});

// --- Replace the database ----------------------------------------------------
const dbUpload = multer({ dest: os.tmpdir(), limits: { fileSize: 200 * 1024 * 1024, files: 1 } });
router.post('/backup/database', dbUpload.single('database'), (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Please choose a .db backup file.' });
  const fail = (msg) => { fs.unlink(file.path, () => {}); res.status(400).json({ error: msg }); };

  // Check it really is one of this site's databases, with at least one admin who can log in.
  const head = Buffer.alloc(16); const fd = fs.openSync(file.path, 'r'); fs.readSync(fd, head, 0, 16, 0); fs.closeSync(fd);
  if (head.toString('latin1') !== 'SQLite format 3\u0000') return fail('That file is not a database backup.');
  let admins = 0;
  try {
    const check = new DatabaseSync(file.path, { readOnly: true });
    if (check.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') { check.close(); return fail('That backup file is damaged.'); }
    admins = check.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get().n;
    check.close();
  } catch (e) { return fail('That file is not a backup of this website.'); }
  if (!admins) return fail('That backup has no admin account, so nobody could log in. Choose another file.');

  // db.js swaps this in the next time the server starts.
  const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'ethiopiatravelers.db');
  fs.copyFileSync(file.path, dbPath + '.restore');
  fs.unlink(file.path, () => {});
  res.json({ message: 'Backup received. The site is restarting with it — wait about a minute, then log in again with an admin account from that backup.' });
  // Render (and most hosts) start the server again automatically after it stops.
  setTimeout(() => process.exit(0), 1500);
});

// --- Add photos ----------------------------------------------------------------
// Only the random names this site gives its photos are accepted, and existing files are never replaced.
const PHOTO_NAME = /^[0-9a-f]{24}\.(jpg|png|webp|gif|mp4|webm|mov)$/i;
const photoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, f, cb) => cb(null, UPLOAD_DIR),
    filename: (req, f, cb) => cb(null, path.basename(f.originalname).toLowerCase())
  }),
  limits: { fileSize: 60 * 1024 * 1024, files: 200 },
  fileFilter: (req, f, cb) => {
    const name = path.basename(f.originalname).toLowerCase();
    cb(null, PHOTO_NAME.test(name) && !fs.existsSync(path.join(UPLOAD_DIR, name)));
  }
});
router.post('/backup/photos', photoUpload.array('photos', 200), (req, res) => {
  const saved = (req.files || []).length;
  res.json({ saved, message: `${saved} photo${saved === 1 ? '' : 's'} added. Files that were already there, or not from this site, were skipped.` });
});

module.exports = router;
