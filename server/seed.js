// seed.js
// Populates the database with starter content so the site isn't empty:
// the 5 existing tours, the 6 existing magazine articles, a handful of
// sample antique shop items, default site settings, and one admin account.
//
// Run this once after setting up the server:  node seed.js
// It's safe to re-run — it checks if data already exists first.

const db = require('./db');
const bcrypt = require('bcryptjs');

// Sample content (tours, magazine posts, shop products) is only for a brand-new local copy.
// It is added at most ONCE, and never on the live site — so deleting every product does not
// bring the demo products back after the next update. (Set SEED_SAMPLE_DATA=1 to allow it.)
const SAMPLES_ALLOWED = !process.env.RENDER || process.env.SEED_SAMPLE_DATA === '1';
db.exec('CREATE TABLE IF NOT EXISTS seed_log (name TEXT PRIMARY KEY, done_at TEXT DEFAULT CURRENT_TIMESTAMP)');
const seedDone = (name) => !!db.prepare('SELECT 1 FROM seed_log WHERE name = ?').get(name);
const markSeeded = (name) => db.prepare('INSERT OR IGNORE INTO seed_log (name) VALUES (?)').run(name);
// true = go ahead and add the samples for this table
function shouldSeedSamples(name, table) {
  if (seedDone(name)) { console.log(`${name}: samples were handled before, skipping.`); return false; }
  const count = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  if (count > 0 || !SAMPLES_ALLOWED) {
    markSeeded(name);
    console.log(`${name}: ${count > 0 ? 'already has content' : 'live site, no sample content'}, skipping.`);
    return false;
  }
  return true;
}

function seedTours() {
  if (!shouldSeedSamples('tours', 'tours')) return;

  const insert = db.prepare(`
    INSERT INTO tours (slug, tag, title, duration, pace, group_size, description, sort_order)
    VALUES (@slug, @tag, @title, @duration, @pace, @group_size, @description, @sort_order)
  `);

  const tours = [
    { slug: 'lalibela', tag: 'Historic North', title: 'Lalibela & Aksum', duration: '7 days', pace: 'Easy pace', group_size: 'Small group', description: "Walk among 800-year-old rock-hewn churches carved directly into the earth, then trace the roots of the Aksumite kingdom among its ancient obelisks and royal tombs.", sort_order: 1 },
    { slug: 'simien', tag: 'Highland Trek', title: 'Simien Mountains', duration: '5 days', pace: 'Moderate–Challenging', group_size: 'Trekking', description: "Trek dramatic escarpments and jagged peaks alongside herds of gelada monkeys found nowhere else on Earth.", sort_order: 2 },
    { slug: 'omo', tag: 'Far South', title: 'Omo Valley', duration: '6 days', pace: 'Easy pace', group_size: 'Cultural', description: "Meet the communities of the Omo Valley, one of the most culturally diverse regions in Africa, home to dozens of distinct groups.", sort_order: 3 },
    { slug: 'danakil', tag: 'Adventure', title: 'Danakil Depression', duration: '4 days', pace: 'Challenging', group_size: 'Small group', description: "One of the hottest and most alien landscapes on the planet — sulfur springs, active lava lakes, and vast salt flats.", sort_order: 4 },
    { slug: 'addis', tag: 'City & Culture', title: 'Addis Ababa City Tour', duration: '1 day', pace: 'Easy pace', group_size: 'Half or full day', description: "A perfect first or last day in Ethiopia — the National Museum (home to Lucy), the Mercato market, and a coffee ceremony.", sort_order: 5 }
  ];

  const insertMany = db.transaction((rows) => rows.forEach(r => insert.run(r)));
  insertMany(tours);
  console.log('Seeded tours.'); markSeeded('tours');
}

function seedMagazine() {
  if (!shouldSeedSamples('magazine_posts', 'magazine_posts')) return;

  const insert = db.prepare(`
    INSERT INTO magazine_posts (tag, title, excerpt, body)
    VALUES (@tag, @title, @excerpt, @body)
  `);

  const posts = [
    { tag: 'Trip Planning', title: 'When to Visit Ethiopia: A Season-by-Season Guide', excerpt: 'The highlands, the Danakil, and the south all have different best seasons — here\'s how to time your trip around them.', body: '' },
    { tag: 'Culture', title: 'Inside the Ethiopian Coffee Ceremony', excerpt: 'Coffee was born here. A look at the ritual behind the cup, and where to experience it properly.', body: '' },
    { tag: 'Trekking', title: 'Packing for the Simien Mountains', excerpt: 'Altitude, sudden weather shifts, and rocky trails — what actually belongs in your bag.', body: '' },
    { tag: 'History', title: 'The Rock Churches of Lalibela, Explained', excerpt: 'Carved downward into solid rock 800 years ago — the story of how, and why.', body: '' },
    { tag: 'Responsible Travel', title: 'Visiting the Omo Valley Respectfully', excerpt: 'Practical guidance on cultural visits that benefit — rather than intrude on — local communities.', body: '' },
    { tag: 'Food', title: "A First-Timer's Guide to Ethiopian Food", excerpt: 'Injera, wot, and what to order if you\'re not sure where to start.', body: '' }
  ];

  const insertMany = db.transaction((rows) => rows.forEach(r => insert.run(r)));
  insertMany(posts);
  console.log('Seeded magazine posts.'); markSeeded('magazine_posts');
}

function seedShop() {
  if (!shouldSeedSamples('shop_items', 'shop_items')) return;

  const insert = db.prepare(`
    INSERT INTO shop_items (title, category, era, origin, price_usd, price_etb, stock_qty, description, image_note)
    VALUES (@title, @category, @era, @origin, @price_usd, ROUND(@price_usd * 190), 10, @description, @image_note)
  `);

  // PLACEHOLDER PRODUCTS — replace with your real inventory via the admin panel.
  const items = [
    { title: 'Hand-Woven Habesha Shawl', category: 'Textiles', era: 'Mid-20th Century', origin: 'Gondar', price_usd: 145, description: 'A traditional netela shawl, hand-woven in cotton with a woven border pattern.', image_note: 'Photo needed' },
    { title: 'Brass Coffee Ceremony Set', category: 'Coffee Ware', era: 'Early 20th Century', origin: 'Harar', price_usd: 220, description: 'A jebena (coffee pot) and matching cups, hand-hammered brass with etched detailing.', image_note: 'Photo needed' },
    { title: 'Silver Coptic Cross Pendant', category: 'Jewelry', era: '19th Century', origin: 'Lalibela', price_usd: 310, description: 'An antique hand-forged Ethiopian Orthodox cross, silver, on a leather cord.', image_note: 'Photo needed' },
    { title: 'Carved Wooden Prayer Stick', category: 'Religious Art', era: 'Early 20th Century', origin: 'Aksum', price_usd: 95, description: 'A meqamia (prayer staff) used during long Orthodox church services, hand-carved.', image_note: 'Photo needed' },
    { title: 'Konso Waga Figure (Replica-Grade Carving)', category: 'Sculpture', era: 'Contemporary, traditional style', origin: 'Konso', price_usd: 180, description: 'A carved wooden figure in the style of Konso memorial statues, made by local artisans.', image_note: 'Photo needed' },
    { title: 'Antique Leather Shield', category: 'Militaria', era: 'Late 19th Century', origin: 'Amhara', price_usd: 275, description: 'A ceremonial hide shield with tooled geometric patterning, once used in regional ceremonies.', image_note: 'Photo needed' }
  ];

  const insertMany = db.transaction((rows) => rows.forEach(r => insert.run(r)));
  insertMany(items);
  console.log('Seeded shop items.'); markSeeded('shop_items');
}

function seedSettings() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM site_settings').get().n;
  if (count > 0) return console.log('Settings already seeded, skipping.');

  const insert = db.prepare('INSERT INTO site_settings (key, value) VALUES (?, ?)');
  const defaults = {
    hero_title: 'Ethiopia, from Highland to Horizon',
    hero_subtitle: "Rock-hewn churches, ancient kingdoms, and landscapes found nowhere else on Earth — guided by people who call this place home.",
    accent_color: '#d8b24a',
    contact_email: 'hello@ethiopiatravelers.com',
    contact_phone: '+251 900 000 000'
  };
  const insertMany = db.transaction((obj) => {
    Object.entries(obj).forEach(([k, v]) => insert.run(k, v));
  });
  insertMany(defaults);
  console.log('Seeded site settings.');
}

function seedAdmin() {
  const existing = db.prepare('SELECT id FROM users WHERE role = ?').get('admin');
  if (existing) return console.log('Admin account already exists, skipping.');

  // On the live site, only create the admin if a real email and password were given.
  if (process.env.RENDER && (!process.env.SEED_ADMIN_EMAIL || !process.env.SEED_ADMIN_PASSWORD)) {
    return console.log('No admin yet: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in Render, then redeploy.');
  }
  const email = (process.env.SEED_ADMIN_EMAIL || 'admin@ethiopiatravelers.com').trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || 'ChangeMe123!';
  const hash = bcrypt.hashSync(password, 10);

  db.prepare(`
    INSERT INTO users (full_name, email, password_hash, role)
    VALUES (?, ?, ?, 'admin')
  `).run('Site Admin', email, hash);

  console.log(`Seeded admin account -> email: ${email}` + (process.env.RENDER ? '' : `  password: ${password}`));
  console.log('IMPORTANT: log in and change this password, or set SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD before seeding.');
}

seedTours();
seedMagazine();
seedShop();
seedSettings();
seedAdmin();

console.log('\nSeeding complete.');
