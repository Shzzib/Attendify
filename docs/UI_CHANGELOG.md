# Attendify UI changelog

## Preview

```bash
npm start
```

Open `http://127.0.0.1:8080/login.html` or `index.html`.

## Timetable conflicts

- Class, teacher, and student timetables share one grid placement (`buildTimetableGrid` in `app.js`). Weekend and off-hours periods are listed below the grid.
- Assignments that would double-book a class, teacher, substitute, or student are rejected in `app.js` and in `server/lib/liveMerge.js`.
- Existing overlaps are listed in the admin panel with a **Fix all conflicts** action. Recorded attendance is kept.
- Removed periods and enrollments sync as `removed` records so they stay removed.

## Redesign: interactive UI

- New visual system in `style.css` (dark by default, light theme available) with a sidebar on desktop and bottom navigation on mobile.
- `motion.js` holds shared icons, toasts, dialogs, confetti, sliding tab indicators and the `⌘K` command palette. Load it before `dashboard.js`.
- `landing.css` and `landing.js` drive the home and sign-in pages.
- Polled regions render through `FX.patch` / `AttendifyUI.render` so unchanged content is not redrawn.

## Earlier: Teacher timetable, session lock, theme toggle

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