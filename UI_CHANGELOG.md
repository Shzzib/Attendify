# Attendify UI changelog

## Preview

```bash
npm start
```

Open `http://127.0.0.1:8080/login.html` or `index.html`.

## Latest: Teacher timetable, session lock, theme toggle

- **Teacher timetable** — Today (default), weekly (prev/next week), or pick a date. Rows sorted by time; statuses: Live, Upcoming, Ended, Missed, Scheduled.
- **Start session** — Only when today’s row is **Live** (inside the scheduled window) and not already closed.
- **End / Submit** — Both finalize attendance (unmarked → absent), lock the slot for that day, no reopen, no restart.
- **Theme** — Nav **Dark mode** / **Light mode** toggle on all pages; choice stored in `localStorage` (`attendify_theme`). Uses `data-theme` on `<html>`.

### Files

- `app.js` — Timetable helpers, `isSlotSessionLocked`, `endSession` → `finalizeSession`, `reopenSession` disabled.
- `teacher.html` — Timetable table replaces slot cards; reopen removed.
- `theme.js` — Theme init + toggle.
- `style.css` — `[data-theme="dark"]`, `.btn-ghost`, `.timetable-row-selected`.
- All main HTML pages — `theme.js` + `#themeToggle`.

## Earlier: Premium SaaS refresh

| Token | Light |
|-------|--------|
| Background | `#f4f6f9` |
| Primary | `#4f46e5` |
| Type | DM Sans, IBM Plex Mono |

## Compatibility

Element `id`s preserved. Script order: `theme.js` → fonts → `style.css` → page scripts (`sync-config.js` → `app.js` where used).