// routes/settings.js
const express = require('express');
const db = require('../db');

const router = express.Router();

// GET /api/settings — public read-only version of site settings,
// used by the frontend to render hero text, accent color, etc.
router.get('/', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM site_settings').all();
  const settings = Object.fromEntries(rows.map(r => [r.key, r.value]));
  res.json({ settings });
});

module.exports = router;
