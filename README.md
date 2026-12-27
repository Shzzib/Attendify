# Attendify

QR-based attendance for schools and colleges: rotating session codes, geofencing, face verification, and teacher finalization.

## Quick start

1. Serve the folder over HTTP (required for camera access):
   - **macOS:** in Terminal, `cd` to this folder, then **`./start.command`** (the `./` is required), or double-click `start.command` in Finder
   - **Windows:** `start.bat`
   - Or: **`npm start`** (recommended — enables phone/laptop session sync) then open `http://127.0.0.1:8080/login.html`
2. **Admin:** `admin` / `admin`
3. Demo users (teachers, students, classes): see **[DEMO_CREDENTIALS.md](DEMO_CREDENTIALS.md)** — loaded automatically on first visit, or **Admin → Load demo data**.

There is **no public sign-up**. Admin creates teachers and students; students complete **one-time face verification** on first login.

## Phone demo

Phones must reach your laptop on the **same Wi‑Fi**:

1. Run `start.command` or `start.bat` and read the **LAN URL** in the terminal.
2. On the phone, open `http://<YOUR_LAPTOP_IP>:8080/login.html`
3. Allow camera and location when prompted.

Cameras often require **HTTPS** on iOS Safari; Android Chrome on LAN HTTP usually works. Optional: `ngrok http 8080` and open the HTTPS link on the phone.

Use **`npm start`** (Node `server.js`), not plain `python -m http.server` — only the Node server provides `/api/demo-sync` so students can validate the teacher’s session.

## GitHub Pages + phone

GitHub Pages serves **static files only**. There is no `/api/demo-sync`, so a teacher session on a laptop will not reach a student phone (“Session not found”).

1. Deploy this repo as a **Render** web service (`render.yaml` included): `node server.js` — note the URL (e.g. `https://attendify-xxxx.onrender.com`).
2. Host the HTML on **GitHub Pages** as today.
3. Edit **[sync-config.js](sync-config.js)** (committed) or copy from [sync-config.example.js](sync-config.example.js):

   ```js
   window.ATTENDIFY_SYNC_BASE = "https://attendify-xxxx.onrender.com";
   ```

4. On **each device**, load demo users (first visit or Admin → Load demo data). Classes, slots, enrollments, and sessions sync via the API; **login accounts are still per-browser** unless you create the same users on each device or use demo seed.

Free Render disks are **ephemeral** — synced sessions reset when the service sleeps; fine for demos.

Teacher/student pages show **Sync: connected** or **offline** when the API is unreachable.

## Security flow (v2)

1. **Admin** uses **Create class with schedule** (day + time + teacher + students) or advanced class/slot forms.
2. **Student** logs in once, enrolls face, then for each session: scan QR → enter 4-digit code when prompted → geofence → selfie match → Present or Pending review.
3. **Teacher** starts session **only inside the slot’s scheduled day and time** (local clock), shows rotating **QR** (10s) and **4-digit code**, reviews roster, **Submit attendance** (unmarked → absent).
4. **Admin** runs reports per slot/date (Present / Absent).

## Data storage

Users and face data live in browser **`localStorage`** (`attendify_db_v2`). **Classes, slots, enrollments, sessions, and attendance** also sync through `server.js` → `attendify_live.json` when `/api/demo-sync` is reachable (local `npm start` or Render + `sync-config.js`).

## Tech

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