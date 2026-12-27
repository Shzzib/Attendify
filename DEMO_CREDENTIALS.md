# Attendify demo credentials

Default passwords: **`pass`** for all teachers and students below. Admin: **`admin`** / **`admin`**.

Data loads automatically on a **fresh** browser profile, or use **Admin → Load demo data**.

## Admin

| Username | Password |
|----------|----------|
| `admin` | `admin` |

## Teachers (10)

| Username | Name | Subject |
|----------|------|---------|
| `teacher01` | Priya Nair | Computer Science |
| `teacher02` | Rajesh Kumar | Mathematics |
| `teacher03` | Ananya Patel | Physics |
| `teacher04` | Vikram Singh | Chemistry |
| `teacher05` | Meera Iyer | English |
| `teacher06` | Arjun Reddy | Data Structures |
| `teacher07` | Kavitha Menon | Digital Electronics |
| `teacher08` | Suresh Babu | Operating Systems |
| `teacher09` | Divya Sharma | Database Systems |
| `teacher10` | Imran Khan | Computer Networks |

## Students (50)

Usernames `student01` … `student50`, password **`pass`**, branch **CSE**, rolls `2024CS001`–`2024CS050`.

## Classes and enrollments

| Class | Hour | Teacher | Students |
|-------|------|---------|----------|
| CSE-A Y3 (Mon) | Mon 09:00–10:00 | `teacher01` | `student01`–`student13` |
| CSE-A Y3 (Tue) | Tue 10:00–11:00 | `teacher02` | `student14`–`student26` |
| CSE-B Y3 (Wed) | Wed 11:00–12:00 | `teacher03` | `student27`–`student38` |
| CSE-B Y3 (Thu) | Thu 14:00–15:00 | `teacher04` | `student39`–`student50` |

Teachers `teacher05`–`teacher10` are available for admin to assign to new slots.

## Phone demo (same Wi‑Fi)

1. On your laptop, run `start.command` (macOS) or `start.bat` (Windows) — must use **Node** (`server.js`), not Python-only static hosting.
2. Note the **phone URL** printed in the terminal (e.g. `http://192.168.1.5:8080/login.html`).
3. On your phone, open that URL in the browser.
4. **Student:** `student01` / `pass` → complete face enrollment → scan teacher QR → enter 4-digit code when prompted → verify face.
5. **Teacher:** `teacher01` / `pass` → start session → share code → submit attendance to lock present/absent roster.

If the camera does not work on iPhone Safari over HTTP, try Chrome on Android on the same URL, or use `ngrok http 8080` for HTTPS.

### GitHub Pages

Static Pages **cannot** sync sessions. Set `window.ATTENDIFY_SYNC_BASE` in [sync-config.js](sync-config.js) to a hosted `server.js` (e.g. Render — see [README.md](README.md)). Load demo data on **each** phone/browser; catalog and sessions then pull from the sync API.