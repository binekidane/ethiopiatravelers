# EthiopiaTravelers API

A small Node.js/Express + SQLite backend that powers the shop, login/signup,
and admin dashboard on the EthiopiaTravelers site.

## What's in here

- `server.js` — entry point, wires up all routes
- `db.js` — SQLite schema (auto-creates `data/ethiopiatravelers.db` on first run)
- `seed.js` — fills the database with starter content + one admin account
- `middleware/auth.js` — JWT auth (login sessions) and admin-only route protection
- `routes/` — one file per resource: `auth`, `shop`, `tours`, `magazine`, `admin`, `settings`


## Requirements

- **Node.js 22.13 or newer** (the database uses SQLite built into Node, so there is nothing to compile).
  Check with `node -v`. You'll see a harmless "ExperimentalWarning: SQLite" line when the server starts.

## Running it locally

```bash
cd server
npm install
node seed.js      # creates the database and starter content (run once)
npm start         # starts the API on http://localhost:4000
```

The seed script prints an admin login:

```
email: admin@ethiopiatravelers.com
password: ChangeMe123!
```

**Log in with that account and change the password immediately** (there's no
"change password" endpoint yet — for now, easiest is to re-run seed with your
own values, see below, or update the `users` table directly).

To seed a different admin email/password instead of the default:

```bash
SEED_ADMIN_EMAIL=you@yourdomain.com SEED_ADMIN_PASSWORD='SomethingStronger1!' node seed.js
```

## Connecting the frontend

The site's HTML/JS files call the API through `api-client.js`, which has one
line you'll want to change when you deploy:

```js
const API_BASE_URL = "http://localhost:4000/api";
```

While developing locally, serve the site folder with any static file server
(e.g. `npx --yes http-server -p 8080 -c-1`) alongside the API running on port 4000 —
they're two separate processes.

## Environment variables (optional)

Create a `.env` file in `server/` if you want to override defaults:

```
PORT=4000
JWT_SECRET=some-long-random-string
ALLOWED_ORIGINS=https://yourdomain.com
SEED_ADMIN_EMAIL=you@yourdomain.com
SEED_ADMIN_PASSWORD=SomethingStronger1!

# Where the database file and uploaded photos are stored. Defaults are
# server/data/ethiopiatravelers.db and server/uploads. On a host with a
# persistent disk, point both at that disk (see "Deploying").
DB_PATH=/var/data/ethiopiatravelers.db
UPLOAD_DIR=/var/data/uploads
```

**Set `JWT_SECRET` to something random before going live** — the default is
only meant for local development.

## Deploying

This is a normal Node.js app plus a SQLite file, so it runs on anything that
runs Node: Render, Railway, Fly.io, a VPS, etc. Two things to remember:

1. Your data lives in **two places on disk**: the SQLite file
   (`server/data/ethiopiatravelers.db`) and the uploaded photos
   (`server/uploads/`). Both must be on a disk that persists between deploys,
   or the shop/tours/magazine/users data **and every uploaded photo** will
   reset. Set `DB_PATH` and `UPLOAD_DIR` to locations on the host's persistent
   disk (e.g. a Render Disk mounted at `/var/data`). Most "free tier" platforms wipe the filesystem on redeploy,
   so for anything long-term you'll either want a host with a persistent disk
   or to swap SQLite for a managed Postgres database (the route files would
   need light changes, but the shape of the API stays the same).
2. Update `API_BASE_URL` in `api-client.js` to point at wherever the API ends
   up living, and enable HTTPS in front of it before handling real passwords.

## API reference

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | /api/auth/signup | — | Create a `traveler` or `merchant` account (`account_type`). `admin` can never be chosen here |
| POST | /api/auth/login | — | Log in, get a JWT |
| POST | /api/auth/forgot-password | — | Email a single-use reset link (valid 1 hour); same reply whether or not the email exists |
| POST | /api/auth/reset-password | — | Set a new password using the emailed token |
| GET | /api/auth/me | logged in | Check current session |
| GET | /api/shop | — | List products that are in stock, **admin-approved**, and from the shop itself or a **verified** merchant (`?all=1` as admin shows everything) |
| GET | /api/shop/:id | — | One product |
| POST/PUT/DELETE | /api/shop/:id | admin | Manage products |
| POST | /api/shop/inquire/submit | — | Submit a cart inquiry |
| POST | /api/admin/upload | admin | Upload one photo (multipart field `image`, max 8 MB) → returns `{ url }` |
| GET | /uploads/:file | — | Serves an uploaded photo |
| GET | /api/admin/stats | admin | Counts + recent activity for the admin Overview |
| GET | /api/tours | — | List published tours |
| POST/PUT/DELETE | /api/tours/:id | admin | Manage tours |
| GET | /api/magazine | — | List published posts |
| POST/PUT/DELETE | /api/magazine/:id | admin | Manage posts |
| GET | /api/settings | — | Public site settings (hero text, colors, contact info) |
| GET/PUT | /api/admin/settings | admin | Read/write site settings |
| GET | /api/admin/users | admin | List all users |
| PUT | /api/admin/users/:id/role | admin | Promote a traveler to admin / demote an admin to traveler |
| GET | /api/admin/merchants | admin | List merchants with product counts |
| PUT | /api/admin/merchants/:id/status | admin | Give / remove / refuse the verified badge (`verified`, `pending`, `rejected` + note) |
| PUT | /api/admin/products/:id/approval | admin | Approve or reject a product (`approved`, `rejected` + reason, `pending`) |
| GET/POST | /api/merchant/products | merchant | List my products / add one (starts as `pending`) |
| PUT/DELETE | /api/merchant/products/:id | merchant (owner) | Edit (re-review if visible details change) / delete my product |
| POST | /api/merchant/phone/send-code | merchant | Text a 6-digit code to the merchant's phone (60 s between sends, 5 per day) |
| POST | /api/merchant/phone/verify | merchant | Check the code (`{ code }`); 5 wrong tries cancels it |
| PUT | /api/merchant/profile | merchant | Edit shop details (a verified merchant who changes the name goes back to `pending`) |
| POST | /api/merchant/upload | merchant | Upload a product photo (60 per hour) |
| GET | /api/admin/inquiries | admin | List shop inquiries |
| PUT | /api/admin/inquiries/:id/status | admin | Update inquiry status |

## Account types

| Type | How you get it | Can do |
|---|---|---|
| **Admin** | Created by `seed.js`, or promoted by another admin (Admin → Users). Never from the public sign-up page. | Everything: shop, tours, magazine, appearance, users, merchants, product review |
| **Traveler** | Public sign-up | Browse, shop cart/inquiries, account |
| **Merchant** | Public sign-up (extra fields: shop name, location…). Starts `pending`. | Manage **their own** products at `merchant.html` |

A merchant product reaches the public shop only when **all** are true:
the merchant has the ✓ Verified badge (admin → Merchants), the product is
**approved** (admin → Shop → Approve), and it is marked in stock.
Editing a product's title, price, photo or text sends it back for review.
Existing databases are migrated automatically on start (`customer`/`tourist` → `traveler`,
old products stay approved).

## Forgot-password emails

Any user (admin, merchant, traveler) can use **Forgot your password?** on the login page.
The link is sent by `mailer.js` using the `SMTP_*` settings in `server/.env`
(copy `.env.example` to `.env`). For a Gmail sender: turn on 2-Step Verification, create an
**App password** (Google Account → Security → App passwords) and put those 16 letters in
`SMTP_PASS` — never your normal Gmail password. With `SMTP_*` empty (local testing) the link
is printed in the server window instead of emailed. Set `SITE_URL` to your real domain at launch,
so links point to the live site. Reset tokens are stored only as hashes, expire after 60 minutes,
work once, and the endpoints are rate-limited.

Locked out and email not set up yet? `node reset-admin.js` lists admins; 
`node reset-admin.js old@email NewPassword new@email` resets the password and can change the login email.

## Phone confirmation by text message (SMS)

Merchants must give a mobile number at signup (Ethiopian formats like `0911 234 567` are accepted and stored as
`+251911234567`; one number per account). They then confirm it by typing a 6-digit code we text them.
The admin cannot give the ✓ Verified badge until the phone is confirmed — unless the admin chooses
"Verify anyway" (e.g. after calling the merchant, useful if a text doesn't arrive). Changing the phone number
later removes the badge and requires a new code.

`SMS_PROVIDER` in `.env` picks how texts are sent:
- `console` (default) — nothing is sent; the code is printed in the server window. Use this while testing.
- `twilio` — set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`.
- `africastalking` — set `AT_USERNAME`, `AT_API_KEY` (and `AT_SENDER_ID` if you have one). Username `sandbox` uses their test environment.

Before launch: create the provider account, top up credit, and send a test code to a real Ethiopian number —
delivery and sender-name rules differ by country and mobile network, and I could only test the request format,
not live delivery. Each text costs a small fee.

**Travelers and phone numbers:** a phone number is optional for travelers (and admins). They can add, change or remove it at
signup or on the Account page (`PUT /api/auth/phone`). It is not text-message verified, and unlike merchants'
numbers it doesn't have to be unique.

## Tour galleries (photos & videos)
In the admin Tour form there is one **Photos & videos** box (drag files in, or **Choose photos & videos** and select several at once). The first photo is the cover on the Tours page, ★ makes another photo the cover, arrows reorder.
- **Photos** — JPG/PNG/WEBP/GIF, 8 MB each.
- **Videos** — MP4 or WEBM, up to `MAX_VIDEO_MB` (default 80). Stored in the uploads folder, so mind your disk space when hosting.
- **Add video link** (separate button) — YouTube, Vimeo, Facebook, TikTok or Instagram addresses (embedded, no file stored; best for long videos).

Up to 40 items per tour. API: `POST /api/admin/upload-video` (field `video`); tours accept `media: [{kind: image|video|embed, url}]` in order and return it on `GET /api/tours`.

On the Tours page each tour's cover is a slider: all photos and videos in order, with ‹ › arrows, thumbnails, swipe on phones, and a full-screen button (`carousel.js`, `lightbox.js`).

## Editing the About page
Admin panel → **About Page** tab. Edit the title, story text and photo, the "How we work" cards, the team members (with photos) and the bottom call-to-action, in English, Español, Deutsch and العربية (an empty language shows the English text). Until you save, the page keeps its built-in text; **Restore built-in text** goes back to it. API: `GET /api/pages/about` (public), `PUT` / `DELETE /api/admin/pages/about` (admin). Files: `server/routes/pages.js`, `admin-about.js`, `about-render.js`.

## Magazine articles
In the admin **Magazine** tab, a post now has an **Article builder**: add Text, Heading, Photo (wide, full width, or half width with text wrapping), Photo row (2–4 side by side), Quote and Video link parts in any order, so pictures can sit in different places through the story. Readers open a story from the Magazine page (`article.html?id=…`); clicking any photo opens a viewer that moves through all of the story's pictures. Older posts that only have plain text still show. API: posts accept `blocks` (list of parts). Files: `admin-article.js`, `article.html`, `article.js`, `server/routes/magazine.js`.

## Light and dark mode
Every page has a sun/moon button in the header. Visitors switch between the dark look (default) and a light look; the choice is remembered in their browser. Your accent color (Admin → Site Appearance) is used in both modes — in light mode it is automatically darkened so it stays readable. Files: `theme.js` (loaded in every page's `<head>`), and section "21. LIGHT / DARK THEME" in `styles.css`.

## Logo
Admin → Site Appearance → **Logo**: upload a PNG/JPG/WEBP for dark mode and (optionally) a different one for light mode. It replaces the text logo in the header and footer of every page and becomes the browser-tab icon. **Remove** brings back the text logo. Settings keys: `logo_url`, `logo_light_url`.

## Orders & payment
Orders live in the `orders` table. Statuses: awaiting_payment, payment_submitted, paid, shipped, delivered, cancelled. Set `CARD_PAYMENTS_ENABLED=1` only after a card provider is wired into `routes/orders.js`.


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


## Contact page trip requests (added 2026-12-09)

The Contact page form ("Send Request") now really sends. Before this it only showed a thank-you message.

- `contact.html` posts to `POST /api/requests` (`server/routes/requests.js`). It is saved in the `trip_requests` table,
  and emailed to `NOTIFY_EMAIL` (or `SMTP_USER`) with Reply-To set to the visitor, so pressing Reply answers them.
- At most 10 requests an hour from one connection (spam protection, in `server.js`).
- Admin Dashboard → **Trip Requests** tab lists them with a badge for new ones. Status: New → Replied → Done.
  The Overview tab shows "New trip requests" too.
- Logged-in visitors send with their account's name and email. Phone/WhatsApp is optional.
