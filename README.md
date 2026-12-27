# Attendify

QR-based attendance for schools and colleges: rotating session codes, geofencing, face verification, and teacher finalization.

## Quick start

1. Serve the folder over HTTP (required for camera access):
   - **macOS:** in Terminal, `cd` to this folder, then **`./start.command`** (the `./` is required), or double-click `start.command` in Finder
   - **Windows:** `start.bat`
   - Or: **`npm start`** or `python3 -m http.server 8080 --bind 0.0.0.0` then open `http://127.0.0.1:8080/login.html`
2. **Admin:** `admin` / `admin`
3. Demo users (teachers, students, classes): see **[DEMO_CREDENTIALS.md](DEMO_CREDENTIALS.md)** — loaded automatically on first visit, or **Admin → Load demo data**.

There is **no public sign-up**. Admin creates teachers and students; students complete **one-time face verification** on first login.

## Phone demo

Phones must reach your laptop on the **same Wi‑Fi**:

1. Run `start.command` or `start.bat` and read the **LAN URL** in the terminal.
2. On the phone, open `http://<YOUR_LAPTOP_IP>:8080/login.html`
3. Allow camera and location when prompted.

Cameras often require **HTTPS** on iOS Safari; Android Chrome on LAN HTTP usually works. Optional: `ngrok http 8080` and open the HTTPS link on the phone.

## Security flow (v2)

1. **Admin** creates users, classes, hour slots, enrollments, and assigns teachers.
2. **Student** logs in once, enrolls face, then for each session: scan QR → enter 4-digit code when prompted → geofence → selfie match → Present or Pending review.
3. **Teacher** starts session, shows rotating **QR** (10s) and **4-digit code**, reviews roster, **Submit attendance** (unmarked → absent).
4. **Admin** runs reports per slot/date (Present / Absent).

## Data storage

All data is in the browser **`localStorage`** (`attendify_db_v2`). Same machine / browser profile only unless you add a backend later.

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