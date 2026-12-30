# Attendify demo credentials

Default passwords: **`pass`** for all teachers and students below. Admin: **`admin`** / **`admin`**.

The server creates these accounts in MongoDB on first start. Use **Admin → Load demo data** to reset the catalog.

## Admin

| Username | Password |
|----------|----------|
| `admin` | `admin` |

## Teachers (10)

| Username | Name | Role in demo |
|----------|------|----------------|
| `teacher01` | Priya Nair | **Class teacher** — Class1 |
| `teacher02` | Rajesh Kumar | **Class teacher** — Class2 |
| `teacher03` | Ananya Patel | **Class teacher** — Class3 |
| `teacher04` | Vikram Singh | **Class teacher** — Class4 |
| `teacher05` | Meera Iyer | **Class teacher** — Class5 |
| `teacher06` | Arjun Reddy | Subject periods (rotated) |
| `teacher07` | Kavitha Menon | Subject periods (rotated) |
| `teacher08` | Suresh Babu | Subject periods (rotated) |
| `teacher09` | Divya Sharma | Subject periods (rotated) |
| `teacher10` | Imran Khan | Subject periods (rotated) |

## Students (50)

Usernames `student01` … `student50`, password **`pass`**, branch **CSE**, rolls `2024CS001`–`2024CS050`.

| Students | Class | Class teacher |
|----------|-------|----------------|
| `student01`–`student10` | Class1 | `teacher01` |
| `student11`–`student20` | Class2 | `teacher02` |
| `student21`–`student30` | Class3 | `teacher03` |
| `student31`–`student40` | Class4 | `teacher04` |
| `student41`–`student50` | Class5 | `teacher05` |

## Schedule

- **Mon–Fri**, **8 period slots** per day. **6** of those are subject hours for the class (gaps in between); the rest are free.
- Each student attends **5 different subjects** per day and has free periods in the remaining slots (same pattern every Monday, etc.; pattern differs by student).
- Subject teachers rotate across periods; `teacher01`–`teacher05` are class teachers.
- **India national holidays** appear on the student **Week** timetable as a grey **Holiday** day.

Re-load after changes: **Admin → Load demo data**.

## Phone demo (same Wi‑Fi)

1. On your laptop, run `start.command` (macOS) or `start.bat` (Windows) — must use **Node** (`server.js`), not Python-only static hosting.
2. Note the **phone URL** printed in the terminal (e.g. `https://192.168.1.5:8080/login.html`).
3. On your phone, open that URL in the browser.
4. **Student:** `student01` / `pass` → complete face enrollment → scan teacher QR → enter 4-digit code when prompted → verify face.
5. **Teacher:** `teacher01` / `pass` → start session → share code → submit attendance to lock present/absent roster.

If the camera does not work on iPhone Safari over HTTP, try Chrome on Android on the same URL, or use `ngrok http 8080` for HTTPS.

### GitHub Pages

Static Pages **cannot** sync sessions. Set `window.ATTENDIFY_SYNC_BASE` in [sync-config.js](../public/js/sync-config.js) to a hosted `server.js` (e.g. Render — see [README.md](../README.md)). Accounts, catalog and sessions then come from that server.
