# EthiopiaTravelers — Code Guide

This is a full walkthrough of how the site is built: how the pieces fit
together, how a request travels from a click in the browser to the database
and back, and what every file does. It starts with the part you asked to
understand first — how the frontend and backend talk to each other — then
works outward to everything else.

---

## 1. The big picture

The project is two separate programs that happen to live in one folder:

```
ethiopiantravelers/
├── index.html, tours.html, shop.html, admin.html, ... ← THE FRONTEND
├── styles.css, translations.js, i18n.js, api-client.js, admin.js
└── server/                                             ← THE BACKEND
    ├── server.js, db.js, seed.js
    ├── routes/   (auth.js, shop.js, tours.js, magazine.js, admin.js, settings.js)
    ├── middleware/auth.js
    └── data/ethiopiatravelers.db   (created automatically — the actual database file)
```

**The frontend** is plain HTML/CSS/JavaScript — no framework, no build step.
Every `.html` file is a real, complete page. When you open one in a browser,
that's the whole page; nothing else needs to run to *view* it.

**The backend** is a small Node.js program (`server/`) that does three jobs:
1. Stores data permanently (in a SQLite database file)
2. Checks passwords and issues login sessions
3. Answers questions like "what's in the shop?" over HTTP, as JSON

These are two separate processes that run independently — that's why you
start them in two separate terminals. The frontend doesn't *contain* the
backend; it just knows how to *ask* the backend for things over the network.

```
 Your browser                    Your computer (or a server, once deployed)
┌─────────────┐  HTTP requests  ┌──────────────────────┐
│  shop.html   │ ───────────────▶ Node.js process        │
│  (frontend)  │ ◀─────────────── (server.js, port 4000) │
└─────────────┘   JSON responses └──────────┬───────────┘
                                             │ reads/writes
                                             ▼
                                  ethiopiatravelers.db
                                  (SQLite file on disk)
```

---

## 2. How the frontend and backend talk (the part you asked about first)

### 2.1 The one file that makes this possible: `api-client.js`

Every page that needs live data loads this file. It does two things:

**A. `apiFetch()`** — a wrapper around the browser's built-in `fetch()` that
every page uses instead of calling `fetch()` directly:

```js
async function apiFetch(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const token = Auth.getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
```

So instead of every page repeating boilerplate, `shop.html` just does:

```js
const data = await apiFetch('/shop');   // → GET http://localhost:4000/api/shop
```

This automatically: points at the right server (`API_BASE_URL`, defined at
the top of the file — **this is the one line you change when you deploy**),
attaches the login token if the visitor is logged in, and throws a
JavaScript error with a readable message if the server said no.

**B. The `Auth` object** — manages the logged-in state, entirely in the
browser's `localStorage` (a small key-value storage every browser gives a
webpage — it survives page reloads and closing the tab, but is private to
that one browser):

```js
const Auth = {
  getToken()   { return localStorage.getItem('et_token'); },
  getUser()    { return JSON.parse(localStorage.getItem('et_user') || 'null'); },
  isLoggedIn() { return !!this.getToken(); },
  isAdmin()    { return this.getUser()?.role === 'admin'; },
  setSession(token, user) {
    localStorage.setItem('et_token', token);
    localStorage.setItem('et_user', JSON.stringify(user));
  },
  logout() { localStorage.removeItem('et_token'); localStorage.removeItem('et_user'); }
};
```

### 2.2 What actually happens when someone logs in

This is the full round trip, step by step:

1. Visitor fills in the form on `login.html`, clicks submit.
2. JS calls `apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({email, password}) })`.
3. That request travels over HTTP to `server.js`, which routes `/api/auth/*`
   to `routes/auth.js`.
4. `routes/auth.js` looks up the user by email in the database, and checks
   the password using `bcrypt.compareSync()` — the database never stores
   the actual password, only a one-way scrambled version of it (a "hash").
   Even if someone stole the database file, they couldn't read passwords
   out of it directly.
5. If it matches, the server creates a **JWT** (JSON Web Token) — a signed,
   tamper-proof string that says "this is user #1, role admin, valid for
   7 days" — and sends it back as JSON along with the user's basic info.
6. Back in the browser, `login.html` calls `Auth.setSession(token, user)`,
   which stores that token in `localStorage`.
7. From then on, **every** `apiFetch()` call automatically attaches
   `Authorization: Bearer <token>` to its request headers.
8. On the server, `middleware/auth.js` reads that header on every incoming
   request, verifies the token's signature (proving it wasn't forged or
   tampered with), and — if valid — attaches the decoded info as `req.user`
   so route handlers know who's asking.

```
login.html          POST /api/auth/login           routes/auth.js
   │  {email, password}  ───────────────────▶   │  bcrypt.compare(password, hash)
   │                                              │  jwt.sign({id, role, ...})
   │  ◀───────────────────  {token, user}  ──────┘
   │
   │  Auth.setSession(token, user)
   │  → saved in localStorage
   │
   │  (later, on any page)
   │  apiFetch('/admin/users')
   │  → adds header: Authorization: Bearer <token>
   │                                              middleware/auth.js
   │  ─────────────────────────────────────▶    │  jwt.verify(token) → req.user
   │                                              │  requireAdmin checks req.user.role
   │  ◀────────────────── {users: [...]}  ───────┘
```

Nothing here involves cookies or server-side sessions — the token *is* the
session, and it lives entirely in the browser's `localStorage`. This is a
standard, simple approach (called "stateless auth") and is why the backend
doesn't need to remember who's logged in between requests — the proof comes
with every request.

### 2.3 Why some routes are public and some require login

Look at `middleware/auth.js`:

```js
function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
  next();
}
```

These are **guards** placed in front of specific routes. For example, in
`routes/shop.js`:

```js
router.get('/', (req, res) => { ... });              // no guard — anyone can list products
router.post('/', requireAdmin, (req, res) => { ... }); // guarded — only admins can add one
```

`requireAdmin` runs *before* the actual route code. If the check fails, it
sends back an error and stops — the route's own code never runs. This is
why, for example, a traveler account can browse the shop but gets a `403`
if they try to hit the "create product" endpoint directly, even though both
requests reach the same server.

---

## 3. The backend, file by file

### `server.js` — the entry point
Wires everything together: turns on JSON parsing, security headers
(`helmet`), CORS rules, rate limiting on login/signup, and mounts each
route file at its URL prefix (`/api/shop` → `routes/shop.js`, etc). This is
the file you run (`node server.js`) to start the whole backend.

### `db.js` — the database connection + schema
Opens (or creates, if it doesn't exist yet) `data/ethiopiatravelers.db` using the SQLite engine built into Node.js (`node:sqlite`, so nothing needs compiling) and
runs `CREATE TABLE IF NOT EXISTS ...` for six tables: `users`, `shop_items`,
`tours`, `magazine_posts`, `site_settings`, `shop_inquiries`. Every other
backend file imports `db` from here to run queries.

### `seed.js` — starter content
A one-time script (`node seed.js` or `npm run seed`) that fills empty tables
with the original 5 tours, 6 magazine articles, 6 sample antiques, default
site settings, and one admin account. It checks if data already exists
before inserting, so re-running it is harmless.

### `middleware/upload.js` — photo uploads
Saves admin-uploaded photos safely (type + size + real-image checks, random
filenames), serves as the single place that deletes old files, and validates
the `image_url` paths the browser sends.

### `middleware/auth.js` — the security layer
Four exports used throughout the routes:
- `attachUser` — runs on *every* request, decodes the JWT, then **re-reads the account from the database** (so a role change, a merchant being verified or rejected, or a deleted account takes effect immediately, not after 7 days)
- `requireAuth` — blocks the request unless someone is logged in
- `requireAdmin` — blocks the request unless the logged-in user is an admin
- `requireMerchant` — blocks the request unless the logged-in user is a merchant

### `routes/auth.js`
`POST /signup` (account type `traveler` or `merchant` only — `admin` is rejected, which is what stops anyone taking over the site), `POST /login`, `GET /me`, `POST /change-password`. This is
the only file that touches passwords directly (hashing them with `bcrypt`
before storing, comparing them on login).

`POST /forgot-password` and `POST /reset-password` handle email password resets
(`mailer.js` sends the message; the `password_resets` table keeps hashed, expiring,
single-use tokens; pages `forgot-password.html` / `reset-password.html`).

### `routes/shop.js`, `routes/tours.js`, `routes/magazine.js`
All three follow the same shape:
- `GET /` — public, lists published/in-stock items (admins can pass `?all=1`
  to see drafts/out-of-stock too)
- `POST /`, `PUT /:id`, `DELETE /:id` — behind `requireAdmin`
- `shop.js` additionally has `POST /inquire/submit` (public) for the
  cart-checkout inquiry form

### `routes/admin.js`
Everything in this file requires admin access (`router.use(requireAdmin)`
at the top applies it to the whole file at once). Handles site settings,
listing/promoting users, **merchant verification** (`/merchants`), **product
approval** (`/products/:id/approval`), and viewing/updating shop inquiries.

### `routes/merchant.js`
Everything a merchant can do, behind `requireMerchant`: add/edit/delete **only
their own** products (every query includes `AND merchant_id = <me>`), upload
photos, edit their shop details. It never writes `approval_status` or
`merchant_status` from the browser's data — new products are always `pending`,
and only `routes/admin.js` can approve or verify. That is the rule that keeps
merchants from approving themselves.

### `routes/settings.js`
A tiny public, read-only version of site settings — used by the frontend to
read things like the contact email without needing to be an admin.

---

## 4. The database — what's actually stored

SQLite keeps the whole database as one file (`ethiopiatravelers.db`). Think
of each table as a spreadsheet:

| Table | Holds | Key columns |
|---|---|---|
| `users` | every account (travelers, merchants, admins) | `email`, `password_hash`, `role`; merchants also `business_name`, `location`, `merchant_status` (`pending`/`verified`/`rejected`) |
| `shop_items` | products (ours and merchants') | `title`, `category`, `price_usd`, `in_stock`, `image_url`, `merchant_id`, `approval_status` (`pending`/`approved`/`rejected`) |
| `tours` | the 5 (or more) tour packages | `slug`, `title`, `duration`, `published`, `image_url` |
| `magazine_posts` | articles | `title`, `excerpt`, `published`, `image_url` |
| `site_settings` | key-value config | e.g. `hero_title` → "Ethiopia, from..." |
| `shop_inquiries` | submitted cart checkouts | `items_json`, `status` |

`published` and `in_stock` are just `0`/`1` flags — that's how "draft" posts
or "out of stock" items stay in the database but don't show up on the
public site (the `GET` routes filter `WHERE published = 1`).

**Why this matters for editing:** anything you change through the admin
panel writes directly to this file. There's no separate "content" folder to
edit — the file *is* the content. That's also why backing it up matters
once it holds real data (see the README's launch checklist).

---

## 5. The frontend, file by file

### `styles.css`
One shared stylesheet for the entire site, organized into numbered sections
(look for `/* === 1. ... === */` comments). Uses CSS custom properties
(`--sulfur`, `--stone`, `--basalt`, etc., defined near the top) so colors
are consistent everywhere — change a value once, it updates everywhere.

### `translations.js` + `i18n.js`
`translations.js` is just data: one object per language (`en`, `es`, `de`,
`ar`), each with the same set of keys. `i18n.js` is the logic: it finds
every element with a `data-i18n="someKey"` attribute and swaps its text for
`translations[currentLanguage][someKey]`. It also drives the language
dropdown in the header (open/close, remembering the choice in
`localStorage`). These two files have nothing to do with the backend —
translation happens entirely in the browser.

### `api-client.js`
Covered in depth in section 2 — the shared bridge to the backend, loaded on
every page that needs it.

### The HTML pages
Each page follows the same skeleton: header/nav → page content → footer →
script tags at the bottom (`api-client.js`, `translations.js`, `i18n.js`,
then any page-specific inline `<script>`). Pages that show live data
(`tours.html`, `magazine.html`, `shop.html`, `admin.html`) have a small
inline script at the bottom that calls `apiFetch()` on page load and builds
HTML strings from the response.

**Example — how `magazine.html` renders articles:**
```js
async function loadMagazineGrid() {
  const data = await apiFetch('/magazine');          // 1. ask the backend
  document.getElementById('magazineGrid').innerHTML =  // 2. build HTML from the result
    data.posts.map(p => `
      <article class="tour-card">
        <div class="tour-tag">${p.tag}</div>
        <h3>${p.title}</h3>
        <p>${p.excerpt}</p>
      </article>
    `).join('');
}
loadMagazineGrid();
```
That's the entire pattern used across the dynamic pages: fetch → map data
to an HTML template string → drop it into the page.

### `ui-kit.js` — shared by the admin page and the merchant page
Sections 1–4 below (helpers, `TableView`, photo field, `openEntityModal`)
live in `ui-kit.js`, so `admin.html` and `merchant.html` use identical tables
and forms. `merchant.js` only changes where photos are uploaded
(`UPLOAD_PATH = '/merchant/upload'`).

### `signup.html`, `merchant.html` + `merchant.js`
`signup.html` offers **Traveler** or **Merchant** (merchant shows extra fields).
`merchant.html` is the artisan's dashboard: a status banner (waiting / verified /
rejected), their products with review status and the admin's rejection reason,
and a "Shop Details" form.

### `admin.html` + `admin.js`
`admin.html` is just the page skeleton (tabs and empty containers); all the
logic is in `admin.js`, which is organised in numbered sections you can read
top to bottom (1–4 now live in `ui-kit.js`). Two tabs matter for merchants:
**Merchants** (Verify / Remove badge / Reject) and **Shop** (Seller + Review
columns with Approve / Reject buttons; the Overview card "Products to review"
opens it pre-filtered):

1. **Helpers** — toast messages, date/money formatting, the modal.
2. **`TableView`** — one reusable class that draws every table (Shop, Tours,
   Magazine, Users, Inquiries) with a search box, filter dropdowns and
   click-to-sort column headers. Each table is just a small config object
   (which columns, how to search, what the buttons do).
3. **Image field** — the "Choose photo from your computer" widget (see
   "Photo uploads" below).
4. **`openEntityModal`** — one reusable add/edit form used for products,
   tours and posts; you describe the fields, it builds the form.
5. **Tabs** — Overview stats, Shop, Tours, Magazine, Site Appearance, Users,
   Inquiries.
6. **Boot** — asks the server `GET /auth/me` who you really are. If you're
   not an admin you see the "Admins Only" gate instead of the dashboard.
   (The *real* protection is `requireAdmin` on every admin API route — the
   gate just avoids showing an admin screen to someone who'd be rejected
   anyway. Editing the browser's saved copy of your role does nothing,
   because the server decides.)

### `server/sessions.js`
Remembers each device an account is logged in on. The account page lists them ("Where you're logged in") and can log
them out. Changing or resetting a password logs out the other devices. Only the device type, browser, country and
last-used time are stored, not the IP address.

### `account.html`
The simplest dynamic page — one form, one `apiFetch('/auth/change-password', ...)`
call. Good file to read first if you want to see the full pattern
(fetch → handle success/error → update the page) in its smallest form.

---

## 5b. Photo uploads, start to finish

1. In an add/edit form you click **Choose photo from your computer** (or drag
   a photo onto the box). `admin.js` checks the type, and if the photo is big
   it shrinks it in the browser (longest side 1600px) so it uploads fast.
   You see a preview straight away — **nothing is sent yet**.
2. When you click **Save**, `admin.js` first uploads the photo:
   `POST /api/admin/upload` as a multipart form (a `FormData`; `apiFetch`
   detects this and lets the browser set the headers).
3. On the server, `routes/admin.js` runs `requireAdmin`, then
   `middleware/upload.js`: it accepts only JPG/PNG/WEBP/GIF up to 8 MB,
   checks the file's first bytes really are an image, and saves it under a
   random name in `server/uploads/`. It replies `{ "url": "/uploads/ab12….jpg" }`.
4. `admin.js` then saves the product/tour/post with `image_url` set to that
   path. Only the **path** is stored in the database, never a full address.
5. Public pages show it with `imgUrl(path)` (in `api-client.js`), which adds
   the server's address in front. `server.js` serves the folder at `/uploads`.
6. Replacing or removing a photo, or deleting the item, deletes the old file
   from disk (`deleteUploadedFile`), so storage doesn't fill up with orphans.

Because the photos are files on the server's disk, **a host with a persistent
disk is required** (see the README's Deploying section).

## 5c. Site Appearance settings

Settings (hero text, accent color, contact email/phone) are saved in the
`site_settings` table. Every page loads `api-client.js`, which fetches
`GET /api/settings`, remembers them in `localStorage` (so there's no flash of
old text), and applies them: elements tagged `data-setting="hero_title"` get
the text, and the accent color sets the `--sulfur` CSS variable. Hero text
applies in English only — other languages keep their built-in translations.
To make another piece of text editable this way, add a key in `seed.js`,
a field in the admin Settings form, and a `data-setting="key"` attribute on
the element.

---

## 5d. "Prepare Your Tour" — removed for now

The rule-based trip planner that used to sit on the Tours page (and its admin tab) was
taken out of the live site so a more advanced AI-based planner can be built later.
It is **not deleted**: everything is saved in `_archive/prepare-your-tour/` together with
step-by-step instructions for putting it back (`README.md` in that folder). The website
doesn't load anything from `_archive`; don't upload that folder when you deploy.

---

## 6. Following one feature start to finish: adding a shop item

To tie it all together, here's everything that happens when you add a
product through the admin panel:

1. You click **"+ Add Product"** on `admin.html` → `openShopModal(null)` builds
   and shows a form (the "modal").
2. You fill it in, submit → the form's `submit` handler builds a JS object
   from the input values and calls:
   ```js
   apiFetch('/shop', { method: 'POST', body: JSON.stringify(payload) })
   ```
3. That request hits `server.js`, gets routed to `routes/shop.js`'s
   `router.post('/', requireAdmin, ...)`.
4. `requireAdmin` checks your JWT — you're an admin, so it lets the request
   through.
5. The route handler runs `db.prepare('INSERT INTO shop_items ...').run(...)`
   — SQLite writes a new row to `ethiopiatravelers.db` on disk.
6. The server responds with the newly created item as JSON.
7. Back in `admin.js`, the modal closes and `refreshShop()` runs again,
   fetching the fresh list (now including your new item) and re-rendering
   the table.
8. Separately, anyone who opens `shop.html` calls `apiFetch('/shop')`,
   which now includes your new product — because it's reading from the
   same database row you just created.

That's the whole model used throughout the site: **the database is the
single source of truth**, the admin panel writes to it, and every public
page reads from it fresh on each visit.

---

## 7. Quick reference: "I want to change X, where do I look?"

| I want to... | Edit this |
|---|---|
| Change colors, fonts, spacing | `styles.css` |
| Change nav links, footer text, static page copy | the relevant `.html` file directly |
| Change/add shop products, tours, or magazine posts | **don't edit HTML** — use the admin panel (or edit the database directly if you're comfortable with SQL) |
| Add a new language | `translations.js` (add a new key block), then `data-i18n="key"` on elements in the HTML |
| Change what counts as "logged in", "admin" or "merchant" | `middleware/auth.js` |
| Change what merchants can do / the approval rules | `routes/merchant.js` (their side), `routes/shop.js` (`PUBLIC_WHERE` = what the public sees), `routes/admin.js` (admin side) |
| Bring back the old trip planner | see `_archive/prepare-your-tour/README.md` |
| Add a new kind of content (e.g. "testimonials") | new table in `db.js`, new route file modeled on `routes/tours.js`, new admin tab in `admin.html`, new fetch on whichever page displays it |
| Point the site at a deployed (not local) backend | one line: `API_BASE_URL` in `api-client.js` |
| Lock down who can call the API | `ALLOWED_ORIGINS` in `server/.env` |

---

If anything here is unclear or you want to go deeper on one specific piece
(the SQL queries, how the modal
system works, anything), just point me at it.


---

## Appendix: header, "Things To Do" and product photos

- **Header** — every page has the same three zones: logo, centred menu (`.nav-links`), and a right-hand
  cluster (`.nav-right`: language + account). `api-client.js` draws the account area
  (`renderAccountNav`: Log In / Sign Up, or an avatar dropdown with Dashboard / Account / Log Out) and
  `initNav` (highlights the current page, adds the phone menu button). Styles: section 19 of `styles.css`.
- **Things To Do** moved to the bottom of `tours.html` (`#things-to-do`). `gallery.html` only forwards there,
  so old links still work. Region pages' "All Regions" link goes to that section.
- **Product photos** — shop cards use a fixed 4:3 frame; the photo is shown whole (`object-fit: contain`)
  over a soft blurred copy of itself (`--bg` in `shop.html`, `.product-visual.has-image` in `styles.css`).

## Appendix: phone confirmation

`phone.js` (tidy number format) → `phoneVerification.js` (make/check the code: hashed, 10-minute expiry, 5 tries,
resend limits) → `sms.js` (actually send: console / Twilio / Africa's Talking). Merchant side: `routes/merchant.js`
`/phone/send-code` and `/phone/verify`, shown on `merchant.html` as the "Confirm your phone number" card.
Admin side: `routes/admin.js` refuses to verify a merchant whose `phone_verified_at` is empty (unless `force_phone`).

## Appendix: tour galleries
- `server/db.js` → `tour_media` table; `server/routes/tours.js` → `getMedia/saveMedia`; `server/middleware/upload.js` → `handleVideoUpload`, `toEmbedUrl` (allowed video sites), `cleanMediaList`.
- Admin side: `ui-kit.js` → `galleryFieldHtml/setupGalleryField/parseVideoLink` (used by the Tour form in `admin.js`).
- Traveler side: `tours.html` (strip + badge) and `lightbox.js` (full-screen viewer; add new embed sites to `EMBED_HOSTS`).

## Appendix: editable About page
- Stored as JSON in the `page_content` table (created automatically). `server/routes/pages.js` validates it; text fields are `{en,es,de,ar}` objects.
- Admin editor: `admin-about.js` (tab in `admin.html`). Public page: `about.html` keeps built-in text, `about-render.js` replaces `#aboutBody` with the saved content and `i18n.js` calls `applyPageContent(lang)` on language change.
- To make another page editable the same way, copy this pattern (new key in `page_content`, new editor, new renderer).

## Appendix: magazine articles
- `magazine_posts.blocks` holds the article as JSON (validated by `cleanArticleBlocks` in `server/middleware/upload.js`). `releaseUploadedFile` also looks inside it, so photos are only deleted when no post/page uses them.
- Admin builder: `admin-article.js` (used via `withArticle: true` in `openPostModal`). Reader page: `article.html` + `article.js`; styles are the "MAGAZINE: article pages" section of `styles.css`.

## Appendix: light / dark theme
- `theme.js` sets `data-theme="light"` on `<html>` and adds the header button. All colors come from the variables at the top of `styles.css`; the light values are in section 21 (`html[data-theme="light"]`). When writing new CSS, use `var(--stone)`, `var(--surface)`, `var(--line)` etc. instead of fixed colors so both modes work.
- The accent color is stored in `--sulfur-custom` (set by `api-client.js`); `--sulfur` is derived from it per theme.

## Appendix: Brand logo
- The Ethiopia Travelers logo (pin mark + "ethiopia / TRAVELERS" wordmark) is built in: `BRAND_LOGO_HTML` in `api-client.js`, styled in the "BRAND LOGO" section of `styles.css`, colours switch with light/dark mode.
- Font: Plus Jakarta Sans (loaded by `theme.js`). Tab icons: `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`; also `logo-mark.svg`, `app-icon.svg`, `icon-512.png`.
- An admin-uploaded logo (Admin → Site Appearance → Logo) overrides the built-in one; removing it restores the built-in logo.

## Appendix: Product categories
- Table `shop_categories` (created in `server/routes/shop.js`). `GET /api/shop/categories` (public), `POST` / `DELETE /api/shop/categories/:id` (admin).
- Admin → Shop → "Manage categories" adds/deletes. A category used by products can't be deleted (change those products first).
- Typing a new category in the product form (admin or merchant) adds it automatically; spelling/case matches an existing one.

## Appendix: Social links
- Settings `social_tiktok`, `social_instagram`, `social_youtube` (Admin → Site Appearance). `applySiteSettings` in `api-client.js` fills the `data-social` icons on the contact page; icons without a link stay hidden.

## Appendix: Birr prices, stock and product photos
- Prices are Ethiopian birr: `shop_items.price_etb` (shown as "Br 1,234" by `money()` in `ui-kit.js` and `birr()` in `shop.html`). The old `price_usd` column is unused (0 for new products); older products were converted once at 1 USD = 190 Br in `server/db.js`.
- Stock: `stock_qty` is the number for sale; `in_stock` is always `stock_qty > 0`. At 0 the product leaves the shop; restocking brings it back. Merchants edit the number right in their table (no re-review needed).
- Photos: cover = `image_url`, extra photos = JSON list in `shop_items.gallery` (max 10 in total). The shop card turns into a slider when there is more than one.

## Appendix: Checkout and orders
- `shop.html` cart (with quantities) → `checkout.html` (delivery details + payment choice) → `POST /api/orders` (`server/routes/orders.js`). Prices and stock are always checked in the database; stock is taken off at once and returned if the order is cancelled.
- Payment by bank transfer / mobile money: bank details come from Admin → Site Appearance → "Payment details" (`pay_*` settings). The customer enters their transfer reference; the admin sets the order to **Paid** (Admin → Orders). The merchant then sees the delivery details (Merchant → Orders).
- Card payments are switched off (`CARD_PAYMENTS_ENABLED` unset). Turning them on needs a payment company (Stripe, Chapa, …): add a payment-session route in `orders.js` that returns the provider's checkout address, and a webhook that sets the order to `paid`.

## Appendix: Delivery fee and transfer receipts
- Delivery zones (checkout): `addis` = fixed fee (setting `delivery_fee_addis`, default Br 600, added to the total); `ethiopia_other` and `international` = status `awaiting_fee` until the admin types the fee on the order (Admin → Orders → Delivery fee). Only then can the customer pay.
- At checkout, choosing "Bank transfer / mobile money" shows the `pay_*` account details with Copy buttons. After ordering, the customer uploads a receipt image (`POST /api/orders/:code/receipt?email=`, order number + email checked before the file is accepted) and/or a transaction number; the order becomes "Payment sent". The admin sees "View receipt" and sets Paid.
- Customers can return with the "Check my order" form (order number + email) at the bottom of `checkout.html`.

## Appendix: Dated trips and bookings
- A tour becomes a dated trip when the admin fills `trip_start` (+ optional `trip_end`), `price_single` and/or `price_couple`, and optional `seats` (Admin → Tours). Dated trips show the date, prices and a **Book & Pay** button on the Tours page; after the last day (Ethiopian time) they disappear from the public page and can't be booked (`routes/tours.js`, `withTrip`).
- Booking: `book.html?tour=ID` → `POST /api/bookings` (`routes/bookings.js`): individuals and/or couples, total calculated on the server, seats checked. Payment is the same as shop orders (bank details with Copy buttons, receipt upload and/or transaction number) but nothing is delivered. Admin → Bookings: View receipt → set **Paid — confirmed**. Cancelling releases the places.
- Travellers can come back with "Check my booking" (booking number `TR-…` + email).
- The Tours page shows dated trips first in an **Upcoming trips** strip under the title (`#upcomingSection` in `tours.html`); they also keep their full entry (gallery, description) in the list below.


## Closing a dated trip by hand
Places are no longer counted. In Admin → Tours each dated trip has a **Close booking / Reopen booking** link (or untick *Accept bookings* in the edit form). This sets `tours.booking_closed`; the Tours page and the Upcoming strip then show "Booking closed" and `POST /api/bookings` answers "Booking for this trip is closed." The `seats` column is kept but unused.


## Two kinds of tour (admin)
Admin -> Tours now has two tables: **Tours** (ordinary, enquiry only) and **Upcoming trips** (set date + price, Book & Pay). The split is by `trip_start`: a tour with a date is an upcoming trip. The Tours page shows upcoming trips under the title and only ordinary tours in the list below; a trip leaves the page after its last day.


## Ethiopian calendar dates
`ethDate()` / `tripDatesEth()` in api-client.js convert a trip date to the Ethiopian calendar. They are shown beside the Gregorian date on the Tours page, booking page and admin; the admin trip form shows a live Ethiopian preview under the date fields. Dates are stored once, as Gregorian.


## Payment accounts
Admin -> Payment holds a list of bank and mobile banking accounts (setting `pay_accounts`, JSON). `payDetailsHtml()` in api-client.js shows them all together with Copy buttons on book.html and checkout.html; the old single-account fields are used only if the list is empty. Tours page: upcoming trips sit beside the title (`.tours-hero-grid.has-upcoming`).


## Approve / reject payments
Bookings and orders have a `rejected` status. Admin dropdown: Awaiting payment / Approve (paid) / Reject / Cancelled ("Payment sent" shows only while a row is in it). Rejected is final: the customer page says the payment was not accepted, a rejected order puts its items back in stock once, and neither can be reopened.


## Payment uploaded date
`bookings.payment_at` / `orders.payment_at` (UTC) are set whenever the customer sends a receipt or reference; the admin Bookings and Orders lists show it as "Payment uploaded" (local date and time). Rows from before this update show "Not yet".


## Categories are admin-only
Merchants pick the product category from a dropdown of the admin-created list (`shop_categories`). `readProduct()` in server/routes/merchant.js rejects any other name (an existing product may keep its old category). Only Admin -> Shop -> Categories can create or delete categories.


## Amharic (am)
Added to translations.js (same 43 keys as the other languages), the language menu on every page, i18n.js label, the About-page editor (admin-about.js / routes/pages.js LANGS) and an Ethiopic font. To translate more text, add the key to all five languages and a data-i18n attribute on the element.


## Testing on a phone
Phone and computer on the same Wi-Fi. Start the server (npm start) and the site folder server (e.g. `python -m http.server 8080`), find the computer's IP (Windows: `ipconfig` -> IPv4 Address) and open `http://THAT-IP:8080` on the phone. api-client.js uses that same IP for the API automatically. Allow Node/Python through the firewall if asked.


## Mobile spacing
The last block of styles.css (`@media (max-width: 600px)`, "MOBILE: compact, proportional spacing") tightens paddings, headings and filter chips on phones. Adjust the numbers there if a page feels too tight or too loose.


## Log in / Sign up in the header
Logged out: only a "Log In" button is shown (Sign up is a link on the login page); on phones it moves into the menu list (added by initNav() in api-client.js as `.nav-account-item`) so the top bar has room. Logged in: the account menu is unchanged.


## Animations
`motion.js` (loaded by theme.js) adds scroll reveal (class `mv` -> `mv-in`), stat count-up, header shadow and hero parallax; the matching CSS is the last block of styles.css ("MOTION"). To animate another element, add its selector to SELECTORS in motion.js. Everything is switched off for visitors who set "reduce motion" on their device.


## Email confirmation codes (added 2026-12-09)

Every new **traveler** and **merchant** must confirm their email address before the account works:

1. `signup.html` sends the form to `POST /api/auth/signup`. The account is created but **not logged in**; the server emails a 6-digit code (`server/emailVerification.js`, sent with `mailer.js`).
2. The page switches to "Check your email" (`email-verify.js`). The person types the code → `POST /api/auth/verify-email` → they are logged in.
3. "Send a new code" → `POST /api/auth/resend-email-code` (once a minute, at most 8 per day).
4. If someone never typed the code and later logs in with the right password, `POST /api/auth/login` answers `EMAIL_NOT_VERIFIED`, emails a fresh code, and `login.html` shows the same code step.
5. Signing up again with an email that was never confirmed replaces that unfinished account, so a mistyped or abandoned sign-up never blocks the real owner.

Safety: codes are stored only as a hash, expire after 10 minutes, and 5 wrong tries cancel a code.
The column `users.email_verified_at` records the confirmation. When it was first added, every
existing account (and every admin) was marked as confirmed, so nobody was locked out.

**Without the Gmail App Password** (`SMTP_PASS` empty in `server/.env`) the code is printed in the
server window instead of emailed — fine for testing on your computer.

**Merchant phone numbers:** required at sign-up and must look like a real number, but the SMS
code check is switched off (`PHONE_SMS_CHECK=off`, the default). To turn it back on, put
`PHONE_SMS_CHECK=on` in `server/.env` and set up `SMS_PROVIDER`. Traveler phone numbers are optional.

**Account type renamed:** "Tourist" is now "Traveler" everywhere (stored role `traveler`;
older `tourist`/`customer` accounts are converted automatically when the server starts).

## Home page "Who We Are" section is editable (added 2026-12-09)

Admin Dashboard → **Home Page** tab (`admin-home.js`) edits the "Who We Are" section of `index.html`:
small label, heading, paragraphs (up to 6), the big numbers with their labels (up to 4, e.g. "12+ Years Guiding"),
and a team photo. Each text is kept per language; an empty language shows the English text.

- Saved with `PUT /api/admin/pages/home`, read with `GET /api/pages/home` (same table and code as the About page, `server/routes/pages.js`).
- `home-render.js` swaps the saved version into the page. Until something is saved, the built-in text from `translations.js` shows.
- "Restore built-in text" (`DELETE /api/admin/pages/home`) goes back to the original text and deletes the uploaded photo.


## Contact page trip requests (added 2026-12-09)

The Contact page form ("Send Request") now really sends. Before this it only showed a thank-you message.

- `contact.html` posts to `POST /api/requests` (`server/routes/requests.js`). It is saved in the `trip_requests` table,
  and emailed to `NOTIFY_EMAIL` (or `SMTP_USER`) with Reply-To set to the visitor, so pressing Reply answers them.
- At most 10 requests an hour from one connection (spam protection, in `server.js`).
- Admin Dashboard → **Trip Requests** tab lists them with a badge for new ones. Status: New → Replied → Done.
  The Overview tab shows "New trip requests" too.
- Logged-in visitors send with their account's name and email. Phone/WhatsApp is optional.

## Things To Do is editable (added 2026-12-11)

Admin Dashboard → **Things To Do** tab (`admin-things.js`) edits:
- the section on the Tours page (heading, text under it) and its region cards
- every region (name, small label, short card description, introduction, photo) — up to 15
- each region's places & experiences (tag, name, description, optional photo) — up to 20 per region

All texts are per language; an empty language shows the English text.

- Saved with `PUT /api/admin/pages/things`, read with `GET /api/pages/things` (`server/routes/pages.js`).
- `things-render.js` draws the cards on `tours.html` (`#regionGrid`) and the region page `region.html?r=<slug>`.
  The slug is made from the English name when a region is first saved, and kept after renames so links don't break.
- Until something is saved, the built-in content in `things-defaults.js` is shown (the original six regions).
- The old pages (`addis-ababa.html`, `amhara.html`, `tigray.html`, `afar.html`, `oromia.html`, `south-peoples.html`)
  now just forward to `region.html?r=…`, so old links still work.
