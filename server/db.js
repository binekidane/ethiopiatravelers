// db.js
// Sets up the SQLite database and creates tables if they don't exist yet.
// SQLite keeps everything in one file (data/ethiopiatravelers.db) — no
// separate database server to install.
//
// This uses the SQLite engine that is BUILT INTO Node.js (the "node:sqlite"
// module, available in Node 22.13+). That means there is nothing extra to
// download or compile — important on Windows, where compiling native
// packages usually fails without Python and C++ build tools installed.
//
// If the site grows a lot, this can be swapped for Postgres/MySQL later
// without changing much outside this file and the route files.

const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

// DB_PATH lets a host with a persistent disk (e.g. Render) keep the database
// somewhere that survives redeploys. Default: server/data/ethiopiatravelers.db
const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'ethiopiatravelers.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

// First start on a new server: if server/starter-data/ holds a copy of your database
// (and photos), start from that instead of an empty site. It only happens once — as soon
// as a database exists at DB_PATH, starter-data is ignored.
const starterDir = path.join(__dirname, 'starter-data');
if (!fs.existsSync(dbPath) && fs.existsSync(path.join(starterDir, 'ethiopiatravelers.db'))) {
  fs.copyFileSync(path.join(starterDir, 'ethiopiatravelers.db'), dbPath);
  const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
  const starterUploads = path.join(starterDir, 'uploads');
  if (fs.existsSync(starterUploads)) {
    fs.mkdirSync(uploadDir, { recursive: true });
    for (const f of fs.readdirSync(starterUploads)) {
      const to = path.join(uploadDir, f);
      if (!fs.existsSync(to)) fs.copyFileSync(path.join(starterUploads, f), to);
    }
  }
  console.log('Copied the starter database and photos from server/starter-data.');
}

// Admin → Backup → "Replace the database" leaves the uploaded file at <DB_PATH>.restore
// and restarts the server; it is swapped in here, before the database is opened.
if (fs.existsSync(dbPath + '.restore')) {
  for (const extra of ['-wal', '-shm']) { try { fs.unlinkSync(dbPath + extra); } catch (e) { /* not there */ } }
  fs.renameSync(dbPath + '.restore', dbPath);
  console.log('Restored the database from an uploaded backup.');
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL');

// --- Updates never lose or change your content ---
// 1) Safety copy: every time the server starts (that is, after every update), a copy of the
//    database is saved next to it in backups/ before anything else runs. The newest 10 are kept.
const isExistingDb = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
(function startupBackup() {
  if (!isExistingDb) return;
  try {
    const dir = path.join(path.dirname(dbPath), 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const old = fs.readdirSync(dir).filter(f => /^before-update-.*\.db$/.test(f)).sort();
    const newest = old[old.length - 1];
    // seed.js and server.js both open the database at start-up: one copy per update is enough.
    if (newest && Date.now() - fs.statSync(path.join(dir, newest)).mtimeMs < 10 * 60 * 1000) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const file = path.join(dir, `before-update-${stamp}.db`);
    db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
    old.push(path.basename(file));
    while (old.length > 10) { try { fs.unlinkSync(path.join(dir, old.shift())); } catch (e) { /* ignore */ } }
    console.log('Safety copy of the database saved: backups/' + path.basename(file));
  } catch (e) { console.log('Could not save the start-up safety copy: ' + e.message); }
})();

// 2) One-time fixes: old clean-up steps that change data run once ever, never again on later updates.
db.exec("CREATE TABLE IF NOT EXISTS startup_fixes (name TEXT PRIMARY KEY, done_at TEXT DEFAULT (datetime('now')))");
const LEGACY_FIXES = ['shop_price_etb_fill', 'shop_price_150_to_190', 'shop_stock_fill'];
if (isExistingDb && !db.prepare('SELECT 1 FROM startup_fixes LIMIT 1').get()) {
  // A database from before this change already went through these fixes on earlier starts.
  for (const n of LEGACY_FIXES) db.prepare('INSERT OR IGNORE INTO startup_fixes (name) VALUES (?)').run(n);
}
function runOnce(name, fn) {
  if (db.prepare('SELECT 1 FROM startup_fixes WHERE name = ?').get(name)) return;
  fn();
  db.prepare('INSERT OR IGNORE INTO startup_fixes (name) VALUES (?)').run(name);
}
db.exec('PRAGMA foreign_keys = ON');

// node:sqlite has no built-in db.transaction() helper, so we add a small one.
// Usage:  const run = db.transaction((rows) => rows.forEach(...));  run(rows);
// Either everything inside succeeds, or everything is rolled back.
db.transaction = function (fn) {
  return (...args) => {
    db.exec('BEGIN');
    try {
      const result = fn(...args);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
};

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'traveler', -- 'traveler', 'merchant' or 'admin'
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS shop_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,        -- e.g. "Textiles", "Coffee Ware", "Jewelry"
    era TEXT,                      -- e.g. "Early 20th Century"
    origin TEXT,                   -- e.g. "Harar"
    price_usd REAL NOT NULL,
    description TEXT,
    image_note TEXT,               -- placeholder text until real photos are added
    in_stock INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tours (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,     -- used for #anchor and contact.html?tour=
    tag TEXT NOT NULL,
    title TEXT NOT NULL,
    duration TEXT NOT NULL,
    pace TEXT NOT NULL,
    group_size TEXT NOT NULL,
    description TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS magazine_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tag TEXT NOT NULL,
    title TEXT NOT NULL,
    excerpt TEXT NOT NULL,
    body TEXT,
    published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shop_inquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    items_json TEXT NOT NULL,      -- snapshot of cart at time of inquiry
    message TEXT,
    status TEXT NOT NULL DEFAULT 'new', -- 'new', 'contacted', 'closed'
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

// --- Small migrations: add columns introduced after the first release. ---
// CREATE TABLE IF NOT EXISTS never alters a table that already exists, so older
// databases get new columns added here. Safe to run on every start.
function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(c => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
    return true;   // the column was just added
  }
  return false;
}
ensureColumn('shop_items', 'image_url', 'TEXT');
// Prices are in Ethiopian birr (price_etb). price_usd is the old column — kept only because it can't be dropped; new products store 0 there.
ensureColumn('shop_items', 'price_etb', 'REAL');
ensureColumn('shop_items', 'stock_qty', 'INTEGER NOT NULL DEFAULT 0');   // how many are for sale; in_stock is always (stock_qty > 0)
ensureColumn('shop_items', 'gallery', 'TEXT');                           // JSON list of the extra photo addresses (the cover is image_url)
const USD_TO_ETB = 190;                                                   // one-time conversion of products created before prices moved to birr
runOnce('shop_price_etb_fill', () => db.exec(`UPDATE shop_items SET price_etb = ROUND(price_usd * ${USD_TO_ETB}) WHERE price_etb IS NULL`));
// Fix for databases converted earlier at 150: untouched converted prices are moved to the 190 rate (edited prices are left alone).
runOnce('shop_price_150_to_190', () => db.exec(`UPDATE shop_items SET price_etb = ROUND(price_usd * ${USD_TO_ETB}) WHERE price_usd > 0 AND price_etb = ROUND(price_usd * 150)`));
runOnce('shop_stock_fill', () => db.exec(`UPDATE shop_items SET stock_qty = 10 WHERE in_stock = 1 AND stock_qty = 0`));
ensureColumn('tours', 'image_url', 'TEXT');
// Scheduled group trips (e.g. "12–13 December, Br 8,000 per person"): bookable online until the trip date has passed.
ensureColumn('tours', 'trip_start', 'TEXT');
ensureColumn('tours', 'trip_end', 'TEXT');
ensureColumn('tours', 'price_single', 'REAL');
ensureColumn('tours', 'price_couple', 'REAL');
ensureColumn('tours', 'seats', 'INTEGER');            // no longer used: the admin closes a full trip by hand (booking_closed)
ensureColumn('tours', 'booking_closed', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('magazine_posts', 'image_url', 'TEXT');
ensureColumn('magazine_posts', 'blocks', 'TEXT');   // article layout as JSON: text, headings, photos, quotes, videos

// --- Three account types: admin / traveler / merchant ---
// Merchant details live on the users table (NULL for everyone else).
ensureColumn('users', 'business_name', 'TEXT');
ensureColumn('users', 'location', 'TEXT');
ensureColumn('users', 'phone', 'TEXT');
ensureColumn('users', 'bio', 'TEXT');
ensureColumn('users', 'merchant_status', 'TEXT');   // 'pending' | 'verified' | 'rejected'
ensureColumn('users', 'verified_at', 'TEXT');
ensureColumn('users', 'merchant_note', 'TEXT');     // admin's reason when rejecting
ensureColumn('users', 'phone_verified_at', 'TEXT'); // set when the merchant typed the SMS code correctly
ensureColumn('users', 'email_opt_out_at', 'TEXT');  // set when the person unsubscribed from invitations/news emails

// Group emails sent from Admin → Email Users. One row per email, so sending can stop at
// the daily limit and continue later without anyone getting the same email twice.
db.exec(`
  CREATE TABLE IF NOT EXISTS email_campaigns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    button_text TEXT,
    button_url TEXT,
    greet INTEGER NOT NULL DEFAULT 1,
    audience TEXT NOT NULL,
    poster TEXT,                              -- file name of the poster image in the uploads folder
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS email_campaign_recipients (
    campaign_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'waiting',   -- 'waiting' | 'sent' | 'failed' | 'skipped'
    sent_at TEXT,
    PRIMARY KEY (campaign_id, user_id),
    FOREIGN KEY (campaign_id) REFERENCES email_campaigns(id) ON DELETE CASCADE
  );
`);
ensureColumn('email_campaigns', 'poster', 'TEXT');

// Products: who owns them and whether the admin has approved them.
// Existing products (added by the admin) default to 'approved'.
ensureColumn('shop_items', 'merchant_id', 'INTEGER');
ensureColumn('shop_items', 'approval_status', "TEXT NOT NULL DEFAULT 'approved'"); // 'pending' | 'approved' | 'rejected'
ensureColumn('shop_items', 'rejection_reason', 'TEXT');

// One pending SMS code per user (hashed). Used to prove a merchant's phone number is real.
db.exec(`
  CREATE TABLE IF NOT EXISTS phone_codes (
    user_id INTEGER PRIMARY KEY,
    phone TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    sent_at TEXT NOT NULL,
    sends_day TEXT NOT NULL,
    sends_today INTEGER NOT NULL DEFAULT 1
  )
`);

// Extra photos and videos for a tour (the tour's own image_url stays the cover picture).
//   kind = 'image' | 'video' (uploaded file) | 'embed' (YouTube / Vimeo link)
db.exec(`
  CREATE TABLE IF NOT EXISTS tour_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tour_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    url TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  )
`);
db.exec('CREATE INDEX IF NOT EXISTS idx_tour_media_tour ON tour_media(tour_id)');

// "Forgot password" links. Only a SHA-256 hash of each token is stored, so a copy of
// the database can't be used to reset anyone's password.
db.exec(`
  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )
`);

// The normal account type was first called 'customer', then 'tourist'; it is now 'traveler'.
db.exec("UPDATE users SET role = 'traveler' WHERE role IN ('customer', 'tourist')");

// --- Email confirmation (6-digit code sent by email at sign-up) ---
// email_verified_at is set once the person types the code we emailed them. Accounts without it
// cannot log in. When this column is first added, every account that already exists is marked
// as confirmed, so nobody who signed up before this feature gets locked out.
if (ensureColumn('users', 'email_verified_at', 'TEXT')) {
  db.exec("UPDATE users SET email_verified_at = datetime('now') WHERE email_verified_at IS NULL");
}
// Admins are created by seed.js / reset-admin.js with the owner's own email, so they never need a code.
db.exec("UPDATE users SET email_verified_at = datetime('now') WHERE role = 'admin' AND email_verified_at IS NULL");

// One pending email code per account (stored only as a hash, like the SMS codes).
db.exec(`
  CREATE TABLE IF NOT EXISTS email_codes (
    user_id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    sent_at TEXT NOT NULL,
    sends_day TEXT NOT NULL,
    sends_today INTEGER NOT NULL DEFAULT 1
  )
`);
db.exec('CREATE INDEX IF NOT EXISTS idx_shop_items_merchant ON shop_items(merchant_id)');

module.exports = db;
