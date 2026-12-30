# Attendify

QR-based attendance for schools and colleges: rotating session codes, geofencing, face verification, and teacher finalization.

## Quick start

1. **MongoDB:** create a free [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) cluster, copy the connection string, and set it locally:
   - Copy [`.env.example`](.env.example) to `.env` and set **`MONGODB_URI`**.
2. Install dependencies once: **`npm install`**
3. Start the server (HTTPS on port **8080** — required for camera on Wi‑Fi):
   - **macOS:** in Terminal, `cd` to this folder, then **`./start.command`** (the `./` is required), or double-click `start.command` in Finder
   - **Windows:** `start.bat`
   - Or: **`npm start`** then open **`https://127.0.0.1:8080/login.html`** (dev TLS certs are created automatically)
2. **Admin:** `admin` / `admin`
3. Demo users (teachers, students, classes): see **[DEMO_CREDENTIALS.md](docs/DEMO_CREDENTIALS.md)** — loaded automatically on first visit, or **Admin → Load demo data**.

There is **no public sign-up**. Admin creates teachers and students; students complete **one-time face verification** on first login.

## Phone demo

Phones must reach your laptop on the **same Wi‑Fi**. Local dev uses **one port: 8080** with **`https://`** (camera and QR do not work on `http://192.168.x.x`).

1. Run `npm start` or `./start.command` — a self-signed certificate is created on first run.
2. **This Mac:** `https://127.0.0.1:8080/login.html`
3. **Phone:** `https://<YOUR_LAPTOP_IP>:8080/login.html` (URL printed in the terminal)
4. On each device, the first time: accept the **certificate warning** (Advanced → proceed), then allow **camera** and **location**.

If your Mac’s Wi‑Fi IP changes, restart `npm start` or run `./scripts/gen-https-cert.sh` to regenerate the cert.

Use **`npm start`** (Node `server/server.js`), not plain `python -m http.server` — only the Node server provides `/api/demo-sync` so students can validate the teacher’s session.

## GitHub Pages + phone

GitHub Pages serves **static files only**. There is no `/api/demo-sync`, so a teacher session on a laptop will not reach a student phone (“Session not found”).

1. Deploy this repo as a **Render** web service (`render.yaml` included): `node server/server.js` — note the URL (e.g. `https://attendify-xxxx.onrender.com`).
2. Host the **`public/`** folder as a static site. GitHub Pages can't publish that folder directly from a branch, so use a GitHub Actions workflow that deploys `public/`, or simply use the site served by Render.
3. Edit **[sync-config.js](public/js/sync-config.js)** (committed) or copy from [sync-config.example.js](public/js/sync-config.example.js):

   ```js
   window.ATTENDIFY_SYNC_BASE = "https://attendify-xxxx.onrender.com";
   ```

4. In the Render dashboard, add env var **`MONGODB_URI`** (Atlas connection string; do not commit secrets).
5. Sign in on any device. Accounts, classes, slots, enrollments, and sessions all come from the server.

Sync state is stored in **MongoDB**, so sessions survive Render restarts and free-tier disk resets.

Every `/api` route except login requires a sign-in token. Admins can change everything, teachers can only run sessions for their own periods, and students can only see their own records and check in. QR tokens and session codes are verified on the server. Teacher/student pages show **Sync: connected** or **offline** when the API is unreachable.

## Security flow (v2)

1. **Admin** uses **Create class with schedule** (day + time + teacher + students) or advanced class/slot forms.
2. **Student** logs in once, enrolls face, then for each session: scan QR → enter 4-digit code when prompted → geofence → selfie match → Present or Pending review.
3. **Teacher** starts session **only inside the slot’s scheduled day and time** (local clock), shows rotating **QR** (10s) and **4-digit code**, reviews roster, **Submit attendance** (unmarked → absent).
4. **Admin** runs reports per slot/date (Present / Absent).

## Data storage

Accounts live in the MongoDB **`users`** collection (database `attendify`), one document per person. Passwords are stored only as salted scrypt hashes. Sign-in sessions live in `auth_sessions` and expire after 12 hours. On first start the server creates the admin and the demo accounts. Set **`ADMIN_PASSWORD`** in `.env` (or on Render) to replace the default admin password. Accounts created in a browser before this change are moved to MongoDB the next time an admin signs in on that browser.

**Classes, slots, enrollments, sessions, attendance**, and **student face enrollment** (`studentFaces`: descriptor + photo) are stored in the `live_state` collection. The browser keeps only a per-tab cache. On first run, if `attendify_live.json` exists locally, the server imports it once into MongoDB.

## Project structure

- `public/` — pages, with `css/` and `js/` for the browser code
- `server/` — Express server, with `lib/` for auth, access checks and MongoDB storage
- `docs/` — demo credentials and changelog
- `samples/` — sample file for testing bulk user import
- `scripts/` — helper scripts

## Tech

- Node.js, Express, MongoDB (sync API)
- Vanilla HTML/CSS/JS
- [html5-qrcode](https://github.com/mebjas/html5-qrcode) (student scan)
- [qrcodejs](https://github.com/davidshimjs/qrcodejs) (teacher display)
- [@vladmandic/face-api](https://github.com/vladmandic/face-api) (face enrollment & verification)

## Roles

| Role | Page |
|------|------|
| Admin | `admin.html` — users, classes, slots, enrollments, reports, demo seed |
| Teacher | `teacher.html` — assigned slots, session QR, roster, submit |
| Student | `student.html` — first-login face, scan, verify face, history |