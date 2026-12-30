
// Attendify app.js - localStorage backend v2
// The server owns all data. Each tab keeps a cache of what its signed-in user may see.
const DB_KEY = "attendify_cache_v3";
const DB_KEY_V2 = "attendify_db_v2";
const LEGACY_USERS_KEY = "attendify_legacy_users";
const TOKEN_KEY = "attendify_token";
const DB_KEY_LEGACY = "attendify_db_v1";
const QR_WINDOW_MS = 10000;
const FACE_MATCH_THRESHOLD = 0.6;

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Mon–Fri weekly grid: 8 standard period times (assignments snap to these starts). */
const SCHOOL_PERIODS = [
  { index: 1, start: "09:00", end: "09:45" },
  { index: 2, start: "09:50", end: "10:35" },
  { index: 3, start: "10:40", end: "11:25" },
  { index: 4, start: "11:30", end: "12:15" },
  { index: 5, start: "12:20", end: "13:05" },
  { index: 6, start: "13:10", end: "13:55" },
  { index: 7, start: "14:00", end: "14:45" },
  { index: 8, start: "14:50", end: "15:35" },
];
const TIMETABLE_DAYS = [0, 1, 2, 3, 4];
const ALL_PERIOD_INDICES = SCHOOL_PERIODS.map((p) => p.index);
const DEMO_CLASS_COUNT = 5;
const DEMO_VERSION = 3;
const DEMO_SUBJECT_SLOTS_PER_DAY = 6;
const DEMO_STUDENT_CLASSES_PER_DAY = 5;

function todaySlotDay() {
  const js = new Date().getDay();
  return js === 0 ? 6 : js - 1;
}

function formatSlotLabel(dayOfWeek, startTime, endTime) {
  const day =
    dayOfWeek != null && DAY_SHORT[dayOfWeek] ? DAY_SHORT[dayOfWeek] : "";
  const span =
    startTime && endTime ? `${startTime}–${endTime}` : startTime || endTime || "";
  if (day && span) return `${day} ${span}`;
  if (day) return day;
  return span || "Hour slot";
}

function normalizeTimeHHMM(hhmm) {
  if (hhmm == null || hhmm === "") return null;
  const parts = String(hhmm).trim().split(":");
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) || 0;
  if (Number.isNaN(h) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function parseTimeToMinutes(hhmm) {
  const norm = normalizeTimeHHMM(hhmm);
  if (!norm) return null;
  const parts = norm.split(":");
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

function normalizeSlot(slot) {
  const startTime = slot.startTime != null ? normalizeTimeHHMM(slot.startTime) : null;
  const endTime = slot.endTime != null ? normalizeTimeHHMM(slot.endTime) : null;
  return {
    ...slot,
    dayOfWeek: slot.dayOfWeek ?? null,
    periodIndex: slot.periodIndex != null ? Number(slot.periodIndex) : null,
    startTime: startTime ?? slot.startTime ?? null,
    endTime: endTime ?? slot.endTime ?? null,
    subject: slot.subject ?? null,
  };
}

function classEnrollKey(e) {
  return `${e.classId}|${e.studentId}`;
}

function getPeriodByIndex(periodIndex) {
  const idx = Number(periodIndex);
  return SCHOOL_PERIODS.find((p) => p.index === idx) || SCHOOL_PERIODS[idx] || null;
}

const PERIOD_RANGES = SCHOOL_PERIODS.map((p) => ({
  index: p.index,
  start: parseTimeToMinutes(p.start),
  end: parseTimeToMinutes(p.end),
}));

/** Day, time range and grid row of a slot. Every timetable view uses this. */
function slotShape(slot) {
  const day = slot.dayOfWeek == null || slot.dayOfWeek === "" ? null : Number(slot.dayOfWeek);
  const start = parseTimeToMinutes(slot.startTime);
  const end = parseTimeToMinutes(slot.endTime);
  const timed = start != null && end != null && end > start;
  let period = null;
  const anchored =
    slot.periodIndex != null && PERIOD_RANGES.some((p) => p.index === Number(slot.periodIndex));
  if (anchored) period = Number(slot.periodIndex);
  else if (start != null) {
    const hit =
      PERIOD_RANGES.find((p) => start >= p.start && start < p.end) ||
      (timed ? PERIOD_RANGES.find((p) => start < p.end && end > p.start) : null);
    if (hit) period = hit.index;
  }
  return { day, start, end, timed, period, anchored };
}

function shapesOverlap(a, b) {
  if (a.day != null && b.day != null && a.day !== b.day) return false;
  if (a.period != null && a.period === b.period) return true;
  return a.timed && b.timed && a.start < b.end && b.start < a.end;
}

function slotsOverlap(a, b) {
  if (a.id && a.id === b.id) return false;
  return shapesOverlap(slotShape(a), slotShape(b));
}

/** Lower rank wins when two slots claim the same cell or time. */
function slotPriority(slot) {
  if (/^slot-c\d+-d\d-p\d$/.test(slot.id || "")) return 0;
  return slot.periodIndex != null ? 1 : 2;
}

function sortSlotsByPriority(slots) {
  return slots
    .map((slot, i) => ({ slot, i, r: slotPriority(slot) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.slot);
}

/** Places slots on the Mon–Fri grid. Slots that fit no cell are returned in `outside`. */
function buildTimetableGrid(slots) {
  const cells = new Map();
  const outside = [];
  const placed = [];
  sortSlotsByPriority(slots).forEach((slot) => {
    const shape = slotShape(slot);
    if (shape.day == null || !TIMETABLE_DAYS.includes(shape.day) || shape.period == null) {
      outside.push(slot);
      return;
    }
    const key = shape.day + "|" + shape.period;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(slot);
    placed.push({ slot, shape });
  });
  return {
    outside,
    slotsAt: (day, period) => cells.get(day + "|" + period) || [],
    at: (day, period) => (cells.get(day + "|" + period) || [])[0] || null,
    /** A longer slot anchored in another row whose time runs through this cell. */
    covering: (day, period) => {
      const row = PERIOD_RANGES.find((p) => p.index === Number(period));
      if (!row) return null;
      const hit = placed.find(
        ({ shape }) =>
          shape.day === Number(day) &&
          shape.period !== row.index &&
          shape.timed &&
          shape.start < row.end &&
          row.start < shape.end
      );
      return hit ? hit.slot : null;
    },
  };
}

function slotHasCustomTime(slot) {
  const shape = slotShape(slot);
  const p = SCHOOL_PERIODS.find((x) => x.index === shape.period);
  if (!p || !shape.timed) return false;
  return normalizeTimeHHMM(slot.startTime) !== p.start || normalizeTimeHHMM(slot.endTime) !== p.end;
}

function findSlotForTimetableCell(classId, dayOfWeek, periodIndex) {
  return buildTimetableGrid(getSlotsByClass(classId)).at(Number(dayOfWeek), Number(periodIndex));
}

function backfillClassEnrollments(db) {
  if (!db.classEnrollments) db.classEnrollments = [];
  const map = new Map(db.classEnrollments.map((e) => [classEnrollKey(e), e]));
  const slotById = new Map((db.slots || []).map((slot) => [slot.id, slot]));
  (db.slotEnrollments || []).forEach((e) => {
    const slot = slotById.get(e.slotId);
    if (!slot) return;
    const key = classEnrollKey({ classId: slot.classId, studentId: e.studentId });
    if (!map.has(key)) map.set(key, { classId: slot.classId, studentId: e.studentId });
  });
  db.classEnrollments = [...map.values()];
  return db;
}

function isSlotScheduledToday(slot) {
  if (slot.dayOfWeek == null) return true;
  return todaySlotDay() === slot.dayOfWeek;
}

function dateISOToSlotDay(dateISO) {
  const [y, m, d] = dateISO.split("-").map(Number);
  const js = new Date(y, m - 1, d).getDay();
  return js === 0 ? 6 : js - 1;
}

function slotOccursOnDate(slot, dateISO) {
  const s = normalizeSlot(slot);
  if (s.dayOfWeek == null) return true;
  return dateISOToSlotDay(dateISO) === s.dayOfWeek;
}

function addDaysToISO(dateISO, days) {
  const [y, m, d] = dateISO.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function getMondayOfWeekContaining(dateISO) {
  const slotDay = dateISOToSlotDay(dateISO);
  return addDaysToISO(dateISO, -slotDay);
}

function getWeekDates(weekOffset = 0) {
  const monday = getMondayOfWeekContaining(todayISO());
  const start = addDaysToISO(monday, weekOffset * 7);
  const dates = [];
  for (let i = 0; i < 7; i++) dates.push(addDaysToISO(start, i));
  return dates;
}

function formatDateShort(dateISO) {
  const [y, m, d] = dateISO.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function sortSlotsByTime(slots) {
  return [...slots].sort((a, b) => {
    const sa = normalizeSlot(a);
    const sb = normalizeSlot(b);
    const ta = parseTimeToMinutes(sa.startTime) ?? 9999;
    const tb = parseTimeToMinutes(sb.startTime) ?? 9999;
    if (ta !== tb) return ta - tb;
    const ca = getClassById(a.classId);
    const cb = getClassById(b.classId);
    return (ca?.name || "").localeCompare(cb?.name || "");
  });
}

function isWithinSlotTimeWindowForDate(slot, dateISO, now = Date.now()) {
  const s = normalizeSlot(slot);
  const holiday = getIndiaNationalHoliday(dateISO);
  if (holiday) {
    return { ok: false, message: `National holiday (${holiday}). No classes today.` };
  }
  if (dateISO !== todayISO()) {
    return {
      ok: false,
      message: "Sessions can only be started on the scheduled day (today).",
    };
  }
  if (!slotOccursOnDate(s, dateISO)) {
    return {
      ok: false,
      message: `This slot is not scheduled for ${formatDateShort(dateISO)}.`,
    };
  }
  if (!s.startTime || !s.endTime) return { ok: true };
  const d = new Date(now);
  const mins = d.getHours() * 60 + d.getMinutes();
  const start = parseTimeToMinutes(s.startTime);
  const end = parseTimeToMinutes(s.endTime);
  if (start == null || end == null) return { ok: true };
  if (mins < start) {
    return {
      ok: false,
      message: `Session starts at ${s.startTime}. Please wait until the slot begins.`,
    };
  }
  if (mins > end) {
    return {
      ok: false,
      message: `Session window ended at ${s.endTime}.`,
    };
  }
  return { ok: true };
}

function isWithinSlotTimeWindow(slot, now = Date.now()) {
  return isWithinSlotTimeWindowForDate(slot, todayISO(), now);
}

function getSessionForSlotDate(slotId, dateISO) {
  return readDB().sessions.find((s) => s.slotId === slotId && s.date === dateISO);
}

function isSlotSessionLocked(slotId, dateISO) {
  const sess = getSessionForSlotDate(slotId, dateISO);
  return !!(sess && sess.submitted);
}

function getTimetableRowStatus(slot, dateISO, now = Date.now()) {
  const s = normalizeSlot(slot);
  if (getIndiaNationalHoliday(dateISO)) return "holiday";
  if (!slotOccursOnDate(s, dateISO)) return "no_schedule";
  if (isSlotSessionLocked(slot.id, dateISO)) return "locked";
  const active = readDB().sessions.find(
    (x) => x.slotId === slot.id && x.date === dateISO && x.active && !x.submitted
  );
  if (active) return "live";
  if (dateISO !== todayISO()) return "scheduled";
  if (!s.startTime || !s.endTime) {
    const w = isWithinSlotTimeWindowForDate(s, dateISO, now);
    return w.ok ? "live" : "upcoming";
  }
  const d = new Date(now);
  const mins = d.getHours() * 60 + d.getMinutes();
  const start = parseTimeToMinutes(s.startTime);
  const end = parseTimeToMinutes(s.endTime);
  if (start != null && mins < start) return "upcoming";
  if (end != null && mins > end) return "missed";
  return "live";
}

function canStartSessionOnDate(slot, dateISO, now = Date.now()) {
  if (dateISO !== todayISO()) return false;
  if (isSlotSessionLocked(slot.id, dateISO)) return false;
  if (getSessionForSlotDate(slot.id, dateISO)?.active) return false;
  const w = isWithinSlotTimeWindowForDate(slot, dateISO, now);
  return w.ok;
}

function slotStartWindowHint(slot) {
  const s = normalizeSlot(slot);
  if (s.dayOfWeek == null && !s.startTime) return "";
  const day =
    s.dayOfWeek != null ? DAY_SHORT[s.dayOfWeek] : "any day";
  if (s.startTime && s.endTime) {
    return `Scheduled: ${day}, ${s.startTime}–${s.endTime}`;
  }
  if (s.dayOfWeek != null) return `Scheduled: ${day}`;
  return "";
}

function notifyUpdate() {
  localStorage.setItem("attendify_last_update", String(Date.now()));
}

/** Storage events skip the tab that wrote them, so replay one for background sync. */
function notifySyncUpdate() {
  notifyUpdate();
  if (typeof StorageEvent === "function" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new StorageEvent("storage", { key: "attendify_last_update" }));
  }
}

function uid(prefix = "id") {
  return prefix + "-" + Math.random().toString(36).slice(2, 9);
}

function emptyCache() {
  return {
    version: 2, users: [], classes: [], slots: [], slotEnrollments: [], classEnrollments: [],
    sessions: [], attendance: [], substitutes: [], studentWeeklyFree: [], demoSeeded: true,
  };
}

/** Sets aside accounts made before they moved to the server, then clears the old local copy. */
function retireLocalDB() {
  for (const key of [DB_KEY_V2, DB_KEY_LEGACY]) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const old = (JSON.parse(raw).users || []).filter(
        (u) => u && u.password && (u.role === "student" || u.role === "teacher") && !/^u-[ts]\d\d$/.test(u.id)
      ).map(({ id, name, email, password, role, roll, branch, subject }) => ({ id, name, email, password, role, roll, branch, subject }));
      if (old.length) localStorage.setItem(LEGACY_USERS_KEY, JSON.stringify(old));
    } catch (e) {}
    localStorage.removeItem(key);
  }
}

function initDB() {
  retireLocalDB();
  if (!sessionStorage.getItem(TOKEN_KEY)) sessionStorage.removeItem("currentUser");
  if (!sessionStorage.getItem(DB_KEY)) sessionStorage.setItem(DB_KEY, JSON.stringify(emptyCache()));
}

function parseDB(raw) {
  const db = raw ? JSON.parse(raw) : emptyCache();
  db.slots = (db.slots || []).map(normalizeSlot);
  if (!db.classEnrollments) db.classEnrollments = [];
  if (!db.substitutes) db.substitutes = [];
  if (!db.studentWeeklyFree) db.studentWeeklyFree = [];
  if (!db.removed) db.removed = emptyRemoved();
  backfillClassEnrollments(db);
  return db;
}

/** Fresh copy for callers that mutate and save. */
function getDB() {
  return parseDB(sessionStorage.getItem(DB_KEY));
}

let _dbCacheRaw = null;
let _dbCache = null;

/** Shared parsed copy for lookups only. Never mutate the result. */
function readDB() {
  const raw = sessionStorage.getItem(DB_KEY);
  if (!_dbCache || raw !== _dbCacheRaw) {
    _dbCache = parseDB(raw);
    _dbCacheRaw = raw;
  }
  return _dbCache;
}

function isLocalHost(host) {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host || "");
}

// Pages served by the local server sync with that server; the hosted URL is for static hosting.
const SYNC_API =
  ((typeof window !== "undefined" && !isLocalHost(window.location && window.location.hostname)
    ? window.ATTENDIFY_SYNC_BASE
    : "") || ""
  ).replace(/\/$/, "") + "/api/demo-sync";
const API_BASE = SYNC_API.replace(/demo-sync$/, "");

function authHeaders(extra = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY);
  return token ? { ...extra, Authorization: "Bearer " + token } : extra;
}

function clearSession() {
  [TOKEN_KEY, "currentUser", DB_KEY].forEach((k) => sessionStorage.removeItem(k));
  Object.keys(sessionStorage).filter((k) => k.startsWith("attendify_session_code_")).forEach((k) => sessionStorage.removeItem(k));
}

/** Calls the server and throws its error message. */
async function api(path, { method = "GET", body } = {}) {
  let r;
  try {
    r = await fetch(API_BASE + path, {
      method, cache: "no-store",
      headers: authHeaders(body ? { "Content-Type": "application/json" } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new Error("Can't reach the server. Check that it is running and try again.");
  }
  const data = await r.json().catch(() => null);
  if (!data) throw new Error("The server is out of date. Restart npm start or redeploy it.");
  if (r.status === 401 && path !== "auth/login") sessionExpired();
  if (!r.ok) throw Object.assign(new Error(data.error || "Request failed."), { status: r.status });
  return data;
}

function sessionExpired() {
  clearSession();
  if (!location.pathname.endsWith("login.html")) location.href = "login.html";
}

let _syncPullPromise = null;
let _lastSyncOk = null;

function getSyncStatus() {
  return _lastSyncOk;
}

function setDBLocal(db) {
  db.version = 2;
  sessionStorage.setItem(DB_KEY, JSON.stringify(db));
}

const CATALOG_KEYS = [
  "classes",
  "slots",
  "slotEnrollments",
  "classEnrollments",
  "sessions",
  "attendance",
  "substitutes",
  "studentWeeklyFree",
];

// Sync merges by union, so deletions travel as `removed` records with a timestamp.
const REMOVABLE_KEYS = {
  slots: (s) => s.id,
  slotEnrollments: (e) => e.slotId + "|" + e.studentId,
  classEnrollments: (e) => classEnrollKey(e),
};

function emptyRemoved() {
  return { slots: [], slotEnrollments: [], classEnrollments: [] };
}

function recordStamp(rec) {
  return Math.max(Date.now(), ((rec && rec.updatedAt) || 0) + 1);
}

function removeRecords(db, key, shouldRemove, extra = {}) {
  if (!db.removed) db.removed = emptyRemoved();
  const kept = [];
  db[key].forEach((rec) => {
    if (shouldRemove(rec)) {
      db.removed[key].push({ ...rec, ...extra, removed: true, updatedAt: recordStamp(rec) });
    } else kept.push(rec);
  });
  db[key] = kept;
}

function addRecord(db, key, rec) {
  const idOf = REMOVABLE_KEYS[key];
  const id = idOf(rec);
  const gone = db.removed && db.removed[key].find((r) => idOf(r) === id);
  if (gone) {
    db.removed[key] = db.removed[key].filter((r) => idOf(r) !== id);
    rec.updatedAt = recordStamp(gone);
  }
  db[key].push(rec);
}

function recordsForSync(db, key) {
  return [...(db[key] || []), ...((db.removed && db.removed[key]) || [])];
}

function mergeRemovable(db, key, incoming, valid, map = (r) => r) {
  if (!db.removed) db.removed = emptyRemoved();
  const idOf = REMOVABLE_KEYS[key];
  const merged = new Map();
  recordsForSync(db, key).forEach((r) => merged.set(idOf(r), map(r)));
  (incoming || []).forEach((r) => {
    if (!r || !valid(r)) return;
    const cur = merged.get(idOf(r));
    if (!cur || (r.updatedAt || 0) >= (cur.updatedAt || 0)) merged.set(idOf(r), map(r));
  });
  const all = [...merged.values()];
  db[key] = all.filter((r) => !r.removed);
  db.removed[key] = all.filter((r) => r.removed);
}

/** Slot lookup for attendance history, including periods retired by conflict cleanup. */
function getHistorySlots() {
  const db = readDB();
  return [...db.slots, ...db.removed.slots.filter((s) => s.keepHistory)];
}

function mergeSubstituteLists(prev, incoming) {
  const map = new Map();
  const add = (s) => {
    if (!s || !s.slotId || !s.date) return;
    const k = s.slotId + "|" + s.date;
    const cur = map.get(k);
    if (!cur || (s.updatedAt || 0) >= (cur.updatedAt || 0)) map.set(k, s);
  };
  (prev || []).forEach(add);
  (incoming || []).forEach(add);
  return [...map.values()];
}

function catalogSignature(db) {
  return JSON.stringify({
    resetAt: db.catalogResetAt || 0,
    users: db.usersVersion || "",
    classes: (db.classes || []).map((c) => c.id + "|" + c.name).sort(),
    slots: (db.slots || [])
      .map((s) => [s.id, s.teacherId, s.subject, s.dayOfWeek, s.startTime, s.endTime].join("|"))
      .sort(),
    enr: (db.slotEnrollments || [])
      .map((e) => e.slotId + "|" + e.studentId)
      .sort(),
    classEnr: (db.classEnrollments || [])
      .map((e) => e.classId + "|" + e.studentId)
      .sort(),
    subs: (db.substitutes || [])
      .map((s) => s.slotId + "|" + s.date + "|" + s.teacherId)
      .sort(),
  });
}

function mergeLiveIntoDb(db, live) {
  const catBefore = catalogSignature(db);
  const me = currentUser();
  const scoped = me && me.role !== "admin";
  // Teachers and students hold a read-only copy of the catalog, so take the server's as is.
  if (scoped) {
    ["classes", "slots", "slotEnrollments", "classEnrollments", "substitutes", "studentWeeklyFree"].forEach((k) => (db[k] = []));
    db.removed = emptyRemoved();
    if (!_pendingWrites && !_unsynced) { db.sessions = []; db.attendance = []; }
  }
  if (Array.isArray(live.users)) setCachedUsers(db, live.users);
  if (live.usersVersion) db.usersVersion = live.usersVersion;

  // Another device replaced the catalog: drop this device's outdated copy.
  if ((live.catalogResetAt || 0) > (db.catalogResetAt || 0)) {
    CATALOG_KEYS.forEach((k) => {
      db[k] = [];
    });
    db.removed = emptyRemoved();
    db.catalogResetAt = live.catalogResetAt;
    db.demoVersion = live.demoVersion || 0;
  }

  const classMap = new Map((db.classes || []).map((c) => [c.id, c]));
  for (const c of live.classes || []) {
    if (c && c.id) classMap.set(c.id, c);
  }
  db.classes = [...classMap.values()];

  mergeRemovable(db, "slots", live.slots, (s) => s.id, normalizeSlot);
  mergeRemovable(db, "slotEnrollments", live.slotEnrollments, (e) => e.slotId && e.studentId);
  mergeRemovable(db, "classEnrollments", live.classEnrollments, (e) => e.classId && e.studentId);
  const goneSlots = new Set(db.removed.slots.map((s) => s.id));
  const purgedSlots = new Set(db.removed.slots.filter((s) => !s.keepHistory).map((s) => s.id));
  if (goneSlots.size) {
    db.slotEnrollments = db.slotEnrollments.filter((e) => !goneSlots.has(e.slotId));
  }

  if (Array.isArray(live.substitutes)) {
    db.substitutes = mergeSubstituteLists(db.substitutes, live.substitutes);
  }

  const sessionMap = new Map(db.sessions.map((s) => [s.id, s]));
  for (const s of live.sessions || []) {
    if (!s || !s.id) continue;
    const cur = sessionMap.get(s.id);
    if (scoped && cur && cur.submitted && !s.submitted) continue;
    sessionMap.set(s.id, s);
  }
  const attnKey = (a) => a.studentId + "|" + a.sessionId;
  const attMap = new Map(db.attendance.map((a) => [attnKey(a), a]));
  for (const a of live.attendance || []) {
    if (!a || !a.studentId || !a.sessionId) continue;
    const cur = attMap.get(attnKey(a));
    if (scoped && cur && (cur.timestamp || 0) > (a.timestamp || 0)) continue;
    attMap.set(attnKey(a), a);
  }
  db.sessions = [...sessionMap.values()].filter((s) => !purgedSlots.has(s.slotId));
  db.attendance = [...attMap.values()].filter((a) => !purgedSlots.has(a.slotId));

  mergeStudentFacesIntoDb(db, live);

  if (Array.isArray(live.studentWeeklyFree) && live.studentWeeklyFree.length) {
    const freeMap = new Map(
      (db.studentWeeklyFree || []).map((e) => [`${e.studentId}|${e.dayOfWeek}`, e])
    );
    live.studentWeeklyFree.forEach((e) => {
      if (e && e.studentId != null && e.dayOfWeek != null) {
        freeMap.set(`${e.studentId}|${e.dayOfWeek}`, e);
      }
    });
    db.studentWeeklyFree = [...freeMap.values()];
  }

  const catalogChanged = catalogSignature(db) !== catBefore;
  return { db, catalogChanged };
}

function studentFaceRecordFromUser(u, updatedAt = Date.now()) {
  if (!u || u.role !== "student" || !u.faceDescriptor || !u.faceDescriptor.length) {
    return null;
  }
  return {
    studentId: u.id,
    faceDescriptor: u.faceDescriptor,
    faceEnrollmentImage: u.faceEnrollmentImage || null,
    updatedAt,
  };
}

function mergeStudentFacesIntoDb(db, live) {
  if (!Array.isArray(live.studentFaces) || !live.studentFaces.length) return;
  db.users = db.users || [];
  live.studentFaces.forEach((rec) => {
    if (!rec || !rec.studentId || !rec.faceDescriptor?.length) return;
    const u = db.users.find((x) => x.id === rec.studentId && x.role === "student");
    if (!u) return;
    const localAt = u.faceEnrollmentUpdatedAt || 0;
    const incomingAt = rec.updatedAt || 0;
    if (incomingAt >= localAt || !u.faceDescriptor?.length) {
      u.faceDescriptor = rec.faceDescriptor;
      u.faceEnrollmentImage = rec.faceEnrollmentImage ?? u.faceEnrollmentImage;
      u.faceEnrollmentUpdatedAt = incomingAt || Date.now();
      const cur = currentUser();
      if (cur && cur.id === u.id) {
        sessionStorage.setItem("currentUser", JSON.stringify(u));
      }
    }
  });
}

function studentFacesPayloadFromDb(db) {
  return (db.users || [])
    .filter((u) => u.role === "student" && u.faceDescriptor && u.faceDescriptor.length)
    .map((u) =>
      studentFaceRecordFromUser(u, u.faceEnrollmentUpdatedAt || Date.now())
    )
    .filter(Boolean);
}

function livePayloadFromDb(db) {
  return {
    classes: db.classes || [],
    slots: recordsForSync(db, "slots"),
    slotEnrollments: recordsForSync(db, "slotEnrollments"),
    classEnrollments: recordsForSync(db, "classEnrollments"),
    sessions: db.sessions || [],
    attendance: db.attendance || [],
    substitutes: db.substitutes || [],
    studentFaces: studentFacesPayloadFromDb(db),
    studentWeeklyFree: db.studentWeeklyFree || [],
    catalogResetAt: db.catalogResetAt || 0,
    demoVersion: db.demoVersion || 0,
  };
}

function setCachedUsers(db, users) {
  const old = new Map((db.users || []).map((u) => [u.id, u]));
  db.users = users.map((u) => {
    if (u.role !== "student") return u;
    const o = old.get(u.id) || {};
    return { ...u, faceDescriptor: o.faceDescriptor || null, faceEnrollmentImage: o.faceEnrollmentImage || null, faceEnrollmentUpdatedAt: o.faceEnrollmentUpdatedAt || 0 };
  });
}

let _liveWritePromise = null;
let _pendingWrites = 0;
let _unsynced = false;
let _catalogResetSeq = 0;
let _resetUnsupported = false;

async function pushLiveToServer() {
  const run = async () => {
    try {
      const me = currentUser();
      if (!me || me.role === "student") return false;
      // Read the latest copy so a queued write carries the current catalog generation.
      const current = readDB();
      const body = me.role === "admin"
        ? livePayloadFromDb(current)
        : { sessions: current.sessions, attendance: current.attendance.filter((a) => a.verifiedBy === "teacher"), catalogResetAt: current.catalogResetAt || 0 };
      const replacing = me.role === "admin" && !!current.pendingCatalogReset;
      if (replacing) {
        if (_resetUnsupported) return false;
        body.replaceCatalog = true;
      }
      const r = await fetch(SYNC_API, {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body),
      });
      if (r.status === 401) sessionExpired();
      _lastSyncOk = r.ok;
      _unsynced = me.role === "teacher" && r.status >= 500;
      if (!r.ok) return false;
      if (replacing) {
        const saved = await r.json();
        // Older servers ignore replaceCatalog and keep the old classes.
        if (!saved.catalogResetAt || saved.catalogResetAt <= (current.catalogResetAt || 0)) {
          _resetUnsupported = true;
          return false;
        }
        _catalogResetSeq++;
        const latest = getDB();
        latest.catalogResetAt = saved.catalogResetAt;
        delete latest.pendingCatalogReset;
        mergeStudentFacesIntoDb(latest, saved);
        setDBLocal(latest);
      }
      return true;
    } catch (e) {
      _lastSyncOk = false;
      _unsynced = (currentUser() || {}).role === "teacher";
      return false;
    }
  };
  _pendingWrites++;
  _liveWritePromise = (_liveWritePromise || Promise.resolve()).then(run, run).finally(() => _pendingWrites--);
  return _liveWritePromise;
}

async function pullLiveFromServer() {
  if (!sessionStorage.getItem(TOKEN_KEY)) return false;
  if (_syncPullPromise) return _syncPullPromise;
  _syncPullPromise = (async () => {
    try {
      if (_liveWritePromise) await _liveWritePromise;
      if (_unsynced && !(await pushLiveToServer())) return false;
      if (readDB().pendingCatalogReset) {
        return await pushLiveToServer(readDB());
      }
      const seq = _catalogResetSeq;
      const r = await fetch(SYNC_API + "?users=" + encodeURIComponent(readDB().usersVersion || ""), { cache: "no-store", headers: authHeaders() });
      if (r.status === 401) sessionExpired();
      if (!r.ok) {
        _lastSyncOk = false;
        return false;
      }
      const live = await r.json();
      // The catalog was replaced while this pull was in flight; drop the stale copy.
      if (seq !== _catalogResetSeq || readDB().pendingCatalogReset) return true;
      const db = getDB();
      if (hasOutdatedDemoCatalog(live) && (currentUser() || {}).role === "admin") {
        if ((db.demoVersion || 0) < DEMO_VERSION || hasOutdatedDemoCatalog(db)) {
          seedDemoData(db, { replace: true });
        }
        _catalogResetSeq++;
        db.catalogResetAt = live.catalogResetAt || 0;
        db.pendingCatalogReset = true;
        setDBLocal(db);
        notifySyncUpdate();
        return await pushLiveToServer(db);
      }
      const before = JSON.stringify(db);
      const { catalogChanged } = mergeLiveIntoDb(db, live);
      if (JSON.stringify(db) !== before) setDBLocal(db);
      if (catalogChanged) notifySyncUpdate();
      _lastSyncOk = true;
      return true;
    } catch (e) {
      _lastSyncOk = false;
      return false;
    } finally {
      _syncPullPromise = null;
    }
  })();
  return _syncPullPromise;
}

function setDB(db) {
  setDBLocal(db);
  pushLiveToServer(db);
}

function startLiveSyncPolling() {
  if (typeof window === "undefined" || location.pathname.endsWith("login.html")) return;
  pullLiveFromServer();
  setInterval(() => pullLiveFromServer(), 1500);
}

function generateSessionCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function getQREpoch(now = Date.now()) {
  return Math.floor(now / QR_WINDOW_MS);
}

async function hashToken(sessionId, epoch, sessionSecret) {
  const data = `${sessionId}|${epoch}|${sessionSecret}`;
  const enc = new TextEncoder().encode(data);
  const buf = await crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
}

// Auth
function findUserByEmail(email) {
  return readDB().users.find(
    (u) => u.email.toLowerCase() === email.toLowerCase()
  );
}
async function login(email, password) {
  clearSession();
  const { token, user } = await api("auth/login", { method: "POST", body: { username: email, password } });
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem("currentUser", JSON.stringify(user));
  try {
    if (user.role === "admin") await migrateLegacyUsers();
    const db = getDB();
    mergeLiveIntoDb(db, await api("demo-sync"));
    setDBLocal(db);
  } catch (e) {
    clearSession();
    throw e;
  }
  return currentUser();
}

async function migrateLegacyUsers() {
  const raw = localStorage.getItem(LEGACY_USERS_KEY);
  if (!raw) return;
  try {
    const users = JSON.parse(raw);
    for (let i = 0; i < users.length; i += 500) await api("users", { method: "POST", body: { users: users.slice(i, i + 500), migrate: true } });
    localStorage.removeItem(LEGACY_USERS_KEY);
  } catch (e) {
    console.warn("Couldn't move old accounts to the server:", e.message);
  }
}

function logout() {
  const headers = authHeaders();
  clearSession();
  fetch(API_BASE + "auth/logout", { method: "POST", headers, keepalive: true }).catch(() => {});
  location.href = "index.html";
}
function currentUser() {
  const v = sessionStorage.getItem("currentUser");
  return v ? JSON.parse(v) : null;
}
function requireRole(role) {
  const u = currentUser();
  if (
    !u ||
    (Array.isArray(role) ? !role.includes(u.role) : u.role !== role)
  ) {
    document.documentElement.style.visibility = "hidden";
    location.replace(u ? "index.html" : "login.html");
    return false;
  }
  return true;
}

// Users
async function createUser(user) {
  return (await createUsersBulk([user]))[0];
}
/** Creates many users in one request. */
async function createUsersBulk(list) {
  if (!list.length) return [];
  const users = list.map(({ name, email, password, role, roll, branch, subject }) => ({ name, email, password, role, roll, branch, subject }));
  const { users: made } = await api("users", { method: "POST", body: { users } });
  const db = getDB();
  const ids = new Set(db.users.map((u) => u.id));
  db.users.push(...made.filter((u) => !ids.has(u.id)));
  setDBLocal(db);
  notifyUpdate();
  return made;
}
async function deleteUser(id) {
  if (_liveWritePromise) await _liveWritePromise;
  await api("users/" + encodeURIComponent(id), { method: "DELETE" });
  const db = getDB();
  db.users = db.users.filter((u) => u.id !== id);
  db.studentWeeklyFree = db.studentWeeklyFree.filter((e) => e.studentId !== id);
  db.usersVersion = "";
  setDBLocal(db);
  if (_syncPullPromise) await _syncPullPromise;
  await pullLiveFromServer();
  notifyUpdate();
}
function getUsersByRole(role) {
  return readDB().users.filter((u) => u.role === role);
}
function getUserById(id) {
  return readDB().users.find((u) => u.id === id);
}

function studentNeedsFaceEnrollment(user) {
  if (!user || user.role !== "student") return false;
  return !user.faceDescriptor || !user.faceDescriptor.length;
}

async function saveStudentFaceEnrollment(userId, faceEnrollmentImage, faceDescriptor) {
  if ((getUserById(userId) || {}).role !== "student") throw new Error("Student not found");
  if (!faceEnrollmentImage || !faceDescriptor || !faceDescriptor.length) {
    throw new Error("Face capture failed");
  }
  let image = faceEnrollmentImage;
  if (typeof compressDataUrl === "function") {
    image = await compressDataUrl(faceEnrollmentImage);
  }
  const saved = await api("demo-sync", { method: "PUT", body: { studentFaces: [{ studentId: userId, faceDescriptor, faceEnrollmentImage: image }] } });
  const db = getDB();
  mergeStudentFacesIntoDb(db, saved);
  setDBLocal(db);
  notifyUpdate();
  const u = db.users.find((x) => x.id === userId);
  return u;
}

const DEMO_TEACHERS = [
  { id: "u-t01", email: "teacher01", name: "Priya Nair", subject: "Computer Science" },
  { id: "u-t02", email: "teacher02", name: "Rajesh Kumar", subject: "Mathematics" },
  { id: "u-t03", email: "teacher03", name: "Ananya Patel", subject: "Physics" },
  { id: "u-t04", email: "teacher04", name: "Vikram Singh", subject: "Chemistry" },
  { id: "u-t05", email: "teacher05", name: "Meera Iyer", subject: "English" },
  { id: "u-t06", email: "teacher06", name: "Arjun Reddy", subject: "Data Structures" },
  { id: "u-t07", email: "teacher07", name: "Kavitha Menon", subject: "Digital Electronics" },
  { id: "u-t08", email: "teacher08", name: "Suresh Babu", subject: "Operating Systems" },
  { id: "u-t09", email: "teacher09", name: "Divya Sharma", subject: "Database Systems" },
  { id: "u-t10", email: "teacher10", name: "Imran Khan", subject: "Computer Networks" },
];

/** India national / commonly observed holidays (MM-DD, recurring). */
const INDIA_NATIONAL_HOLIDAYS_MD = [
  { md: "01-01", name: "New Year's Day" },
  { md: "01-26", name: "Republic Day" },
  { md: "03-25", name: "Holi" },
  { md: "04-14", name: "Dr. Ambedkar Jayanti" },
  { md: "05-01", name: "May Day" },
  { md: "08-15", name: "Independence Day" },
  { md: "10-02", name: "Gandhi Jayanti" },
  { md: "10-24", name: "Dussehra (Vijayadashami)" },
  { md: "11-12", name: "Diwali" },
  { md: "12-25", name: "Christmas" },
];

function demoHash(str) {
  let h = 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function demoPickFrom(pool, k, seed) {
  const arr = pool.slice();
  let h = demoHash(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    h = (h * 1664525 + 1013904223) >>> 0;
    const j = h % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr.slice(0, Math.min(k, arr.length));
}

function getIndiaNationalHoliday(dateISO) {
  if (!dateISO || dateISO.length < 10) return null;
  const md = dateISO.slice(5, 10);
  const hit = INDIA_NATIONAL_HOLIDAYS_MD.find((h) => h.md === md);
  return hit ? hit.name : null;
}

function isSchoolHoliday(dateISO) {
  return !!getIndiaNationalHoliday(dateISO);
}

function listIndiaHolidaysBetween(startISO, endISO) {
  const out = [];
  let cur = startISO;
  while (cur <= endISO) {
    const name = getIndiaNationalHoliday(cur);
    if (name) out.push({ dateISO: cur, name });
    cur = addDaysToISO(cur, 1);
  }
  return out;
}

function padStudentNum(n) {
  return String(n).padStart(2, "0");
}

function buildDemoStudents() {
  const students = [];
  for (let i = 1; i <= 50; i++) {
    const num = padStudentNum(i);
    students.push({
      id: "u-s" + num,
      email: "student" + num,
      name: "Student " + num,
      role: "student",
      roll: "2024CS" + String(i).padStart(3, "0"),
      branch: "CSE",
      faceEnrollmentImage: null,
      faceDescriptor: null,
    });
  }
  return students;
}

/** True when a catalog still holds demo classes from an earlier version of the seed. */
function hasOutdatedDemoCatalog(data) {
  if ((data.demoVersion || 0) >= DEMO_VERSION) return false;
  return (data.classes || []).some((c) => c && /^c-demo\d+$/.test(c.id));
}

function seedDemoData(db, { replace = false } = {}) {
  if (db.demoSeeded && !replace) return { ok: false, message: "Demo data already loaded." };

  const savedFaces = studentFacesPayloadFromDb(db);
  const custom = db.users.filter((u) => !/^u-[ts]\d\d$/.test(u.id));
  db.users = custom;
  db.classes = [];
  db.slots = [];
  db.slotEnrollments = [];
  db.classEnrollments = [];
  db.sessions = [];
  db.attendance = [];
  db.substitutes = [];
  db.studentWeeklyFree = [];
  db.removed = emptyRemoved();

  DEMO_TEACHERS.forEach((t) => {
    db.users.push({
      id: t.id,
      name: t.name,
      email: t.email,
      role: "teacher",
      subject: t.subject,
    });
  });
  db.users.push(...buildDemoStudents());
  mergeStudentFacesIntoDb(db, { studentFaces: savedFaces });

  const teacherByEmail = (email) =>
    db.users.find((u) => u.id === "u-t" + email.slice(-2));
  const studentByNum = (n) =>
    db.users.find((u) => u.id === "u-s" + padStudentNum(n));

  const classSlotsByClass = new Map();
  const busyTeachers = new Set();

  for (let ci = 1; ci <= DEMO_CLASS_COUNT; ci++) {
    const classId = `c-demo${ci}`;
    const homeroom = teacherByEmail(`teacher${String(ci).padStart(2, "0")}`);
    db.classes.push({
      id: classId,
      name: `Class${ci}`,
      geoLat: null,
      geoLng: null,
      geoRadiusMeters: 150,
      ownerTeacherId: homeroom ? homeroom.id : null,
    });
    const slotsForClass = [];
    TIMETABLE_DAYS.forEach((day) => {
      // Keep P1 and P8 so the class's free slots always fall between subjects.
      const teachIndices = [
        1,
        ...demoPickFrom(
          ALL_PERIOD_INDICES.slice(1, -1),
          DEMO_SUBJECT_SLOTS_PER_DAY - 2,
          `class${ci}|d${day}`
        ),
        ALL_PERIOD_INDICES[ALL_PERIOD_INDICES.length - 1],
      ].sort((a, b) => a - b);
      const subjectTeachers = demoPickFrom(
        DEMO_TEACHERS,
        DEMO_TEACHERS.length,
        `subj|c${ci}|d${day}`
      );
      const usedToday = new Set();
      teachIndices.forEach((pi) => {
        const period = SCHOOL_PERIODS.find((p) => p.index === pi);
        if (!period) return;
        // Each subject once per day, and no teacher in two classes at once.
        const subjectMeta = subjectTeachers.find(
          (t) => !usedToday.has(t.id) && !busyTeachers.has(`${t.id}|${day}|${pi}`)
        );
        usedToday.add(subjectMeta.id);
        busyTeachers.add(`${subjectMeta.id}|${day}|${pi}`);
        const subjectTeacher = teacherByEmail(subjectMeta.email);
        const slotId = `slot-c${ci}-d${day}-p${pi}`;
        const slot = {
          id: slotId,
          classId,
          teacherId: subjectTeacher ? subjectTeacher.id : null,
          label: formatSlotLabel(day, period.start, period.end),
          dayOfWeek: day,
          periodIndex: pi,
          startTime: period.start,
          endTime: period.end,
          subject: subjectMeta.subject,
        };
        db.slots.push(slot);
        slotsForClass.push(slot);
      });
    });
    classSlotsByClass.set(classId, slotsForClass);

    const studentFrom = (ci - 1) * 10 + 1;
    const studentTo = ci * 10;
    for (let n = studentFrom; n <= studentTo; n++) {
      const st = studentByNum(n);
      if (!st) continue;
      db.classEnrollments.push({ classId, studentId: st.id });
      TIMETABLE_DAYS.forEach((day) => {
        const daySlots = slotsForClass.filter((slot) => slot.dayOfWeek === day);
        const skipSlot = demoPickFrom(
          daySlots,
          daySlots.length - DEMO_STUDENT_CLASSES_PER_DAY,
          `${st.id}|d${day}`
        )[0];
        const freePi = skipSlot ? skipSlot.periodIndex : null;
        if (freePi != null) {
          db.studentWeeklyFree.push({
            studentId: st.id,
            dayOfWeek: day,
            periodIndex: freePi,
          });
        }
        daySlots
          .filter((slot) => slot.periodIndex !== freePi)
          .forEach((slot) => {
            db.slotEnrollments.push({ slotId: slot.id, studentId: st.id });
          });
      });
    }
  }

  db.demoSeeded = true;
  db.demoVersion = DEMO_VERSION;
  db.version = 2;
  return { ok: true, message: "Demo data loaded." };
}

/** Used by the server to create the first accounts and classes. */
function buildDemoDataset() {
  const db = emptyCache();
  seedDemoData(db, { replace: true });
  return { users: db.users, ...livePayloadFromDb(db) };
}

async function runSeedDemoData(replace = false) {
  if (readDB().demoSeeded && !replace) return { ok: false, message: "Demo data already loaded." };
  try {
    const { users } = await api("users/demo", { method: "POST" });
    const db = getDB();
    setCachedUsers(db, users);
    const result = seedDemoData(db, { replace });
    db.pendingCatalogReset = true;
    _catalogResetSeq++;
    _resetUnsupported = false;
    setDBLocal(db);
    result.synced = pushLiveToServer(db);
    notifyUpdate();
    return result;
  } catch (e) {
    return { ok: false, message: e.message };
  }
}

// Schedule conflicts
let _scheduleIndex = null;

function buildScheduleIndex(db) {
  const slotById = new Map();
  const shapeById = new Map();
  const byStudent = new Map();
  const bySlot = new Map();
  db.slots.forEach((s) => {
    slotById.set(s.id, s);
    shapeById.set(s.id, slotShape(s));
  });
  const push = (map, k, v) => {
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  };
  db.slotEnrollments.forEach((e) => {
    const slot = slotById.get(e.slotId);
    if (!slot) return;
    push(byStudent, e.studentId, slot);
    push(bySlot, e.slotId, e.studentId);
  });
  return {
    db,
    slotById,
    shapeById,
    studentSlots: (id) => byStudent.get(id) || [],
    slotStudents: (id) => bySlot.get(id) || [],
    userName: (id, fallback) => (db.users.find((u) => u.id === id) || {}).name || fallback,
    className: (id) => (db.classes.find((c) => c.id === id) || {}).name || "another class",
  };
}

function scheduleIndex(db) {
  if (db && db !== readDB()) return buildScheduleIndex(db);
  const cur = readDB();
  if (!_scheduleIndex || _scheduleIndex.db !== cur) _scheduleIndex = buildScheduleIndex(cur);
  return _scheduleIndex;
}

function describeSlot(slot, idx = scheduleIndex()) {
  const shape = slotShape(slot);
  const when =
    shape.timed
      ? formatSlotLabel(shape.day, normalizeTimeHHMM(slot.startTime), normalizeTimeHHMM(slot.endTime))
      : slot.label || "an unscheduled period";
  const teacher = idx.userName(slot.teacherId, "");
  return `${idx.className(slot.classId)} (${when}${teacher ? ", " + teacher : ""})`;
}

function findOverlappingSlot(idx, candidate, slots) {
  const shape = slotShape(candidate);
  return (
    slots.find(
      (s) => s.id !== candidate.id && shapesOverlap(shape, idx.shapeById.get(s.id) || slotShape(s))
    ) || null
  );
}

function findStudentConflict(studentId, candidate, idx = scheduleIndex()) {
  return findOverlappingSlot(idx, candidate, idx.studentSlots(studentId));
}

function studentConflictMessage(studentId, clash, idx = scheduleIndex()) {
  return `${idx.userName(studentId, "This student")} already has ${describeSlot(clash, idx)}.`;
}

/** Returns { count, first } when joining classId would double-book the student. */
function findStudentClassConflict(classId, studentId, idx = scheduleIndex()) {
  const mine = idx.studentSlots(studentId).filter((s) => s.classId !== classId);
  if (!mine.length) return null;
  let count = 0;
  let first = null;
  idx.db.slots.forEach((slot) => {
    if (slot.classId !== classId) return;
    const clash = findOverlappingSlot(idx, slot, mine);
    if (clash) {
      count++;
      if (!first) first = clash;
    }
  });
  return count ? { count, first } : null;
}

function activeSubstitutes(db) {
  return (db.substitutes || []).filter((s) => !s.removed && s.teacherId);
}

function teacherOnDate(db, slot, dateISO) {
  const sub = activeSubstitutes(db).find((s) => s.slotId === slot.id && s.date === dateISO);
  return sub ? sub.teacherId : slot.teacherId;
}

/** Overlapping slot this teacher teaches on a given date, counting substitutes. */
function findTeacherConflictOnDate(teacherId, candidate, dateISO, idx = scheduleIndex()) {
  return findOverlappingSlot(
    idx,
    candidate,
    idx.db.slots.filter(
      (s) => slotOccursOnDate(s, dateISO) && teacherOnDate(idx.db, s, dateISO) === teacherId
    )
  );
}

/** Message explaining why this teacher cannot take `candidate` every week, or "". */
function getTeacherConflictMessage(teacherId, candidate, idx = scheduleIndex()) {
  if (!teacherId) return "";
  const name = idx.userName(teacherId, "This teacher");
  const clash = findOverlappingSlot(
    idx,
    candidate,
    idx.db.slots.filter((s) => s.teacherId === teacherId)
  );
  if (clash) return `${name} already teaches ${describeSlot(clash, idx)}.`;
  const today = todayISO();
  for (const sub of activeSubstitutes(idx.db)) {
    if (sub.teacherId !== teacherId || sub.date < today) continue;
    const other = idx.slotById.get(sub.slotId);
    if (other && slotsOverlap(candidate, other)) {
      return `${name} is covering ${describeSlot(other, idx)} on ${formatDateShort(sub.date)}.`;
    }
  }
  return "";
}

/**
 * Message explaining why `candidate` cannot be saved, or "".
 * `before` is the saved version when editing; unchanged aspects are not rechecked.
 */
function getSlotConflictMessage(candidate, { studentIds, before, idx = scheduleIndex(), skipTeacher } = {}) {
  const a = slotShape(candidate);
  const b = before ? slotShape(before) : null;
  const moved = !b || a.day !== b.day || a.start !== b.start || a.end !== b.end || a.period !== b.period;
  if (moved) {
    const clash = findOverlappingSlot(
      idx,
      candidate,
      idx.db.slots.filter((s) => s.classId === candidate.classId)
    );
    if (clash) return `This time overlaps ${describeSlot(clash, idx)}.`;
  }
  if (!skipTeacher && (moved || before.teacherId !== candidate.teacherId)) {
    const msg = getTeacherConflictMessage(candidate.teacherId, candidate, idx);
    if (msg) return msg;
  }
  if (moved) {
    const ids = studentIds || idx.slotStudents(candidate.id);
    const hits = [];
    ids.forEach((id) => {
      const clash = findStudentConflict(id, candidate, idx);
      if (clash) hits.push({ id, clash });
    });
    if (hits.length) {
      const more = hits.length - 1;
      return (
        studentConflictMessage(hits[0].id, hits[0].clash, idx) +
        (more ? ` ${more} more student${more > 1 ? "s are" : " is"} also busy.` : "")
      );
    }
  }
  return "";
}

function assertNoSlotConflict(db, candidate, opts = {}) {
  const msg = getSlotConflictMessage(candidate, { ...opts, idx: scheduleIndex(db) });
  if (msg) throw new Error("Schedule conflict: " + msg);
}

function rosterIdsIn(db, classId) {
  return db.classEnrollments.filter((e) => e.classId === classId).map((e) => e.studentId);
}

/** The class a student mainly belongs to: most seeded periods, then most periods, then first joined. */
function rankStudentClasses(studentId, idx) {
  const ids = [];
  idx.db.classEnrollments.forEach((e) => {
    if (e.studentId === studentId && !ids.includes(e.classId)) ids.push(e.classId);
  });
  const mine = idx.studentSlots(studentId);
  mine.forEach((s) => {
    if (!ids.includes(s.classId)) ids.push(s.classId);
  });
  return ids
    .map((id, i) => {
      const own = mine.filter((s) => s.classId === id);
      return { id, i, seeded: own.filter((s) => slotPriority(s) === 0).length, total: own.length };
    })
    .sort((x, y) => y.seeded - x.seeded || y.total - x.total || x.i - y.i)
    .map((x) => x.id);
}

let _conflictPlan = null;

/** Existing overlaps and the removals that clear them. */
function getScheduleConflictPlan() {
  const idx = scheduleIndex();
  if (_conflictPlan && _conflictPlan.db === idx.db) return _conflictPlan;
  const db = idx.db;
  const dropSlots = [];
  const keptSlots = [];
  sortSlotsByPriority(db.slots).forEach((slot) => {
    const clash = findOverlappingSlot(
      idx,
      slot,
      keptSlots.filter((k) => k.classId === slot.classId || (slot.teacherId && k.teacherId === slot.teacherId))
    );
    if (clash) dropSlots.push({ slot, clash });
    else keptSlots.push(slot);
  });
  const dropped = new Set(dropSlots.map((d) => d.slot.id));

  const dropMemberships = [];
  const dropEnrollments = [];
  const studentIds = new Set([
    ...db.classEnrollments.map((e) => e.studentId),
    ...db.slotEnrollments.map((e) => e.studentId),
  ]);
  studentIds.forEach((studentId) => {
    const mine = idx.studentSlots(studentId);
    const kept = [];
    rankStudentClasses(studentId, idx).forEach((classId, rank) => {
      const all = mine.filter((s) => s.classId === classId);
      const live = sortSlotsByPriority(all.filter((s) => !dropped.has(s.id)));
      if (rank > 0) {
        const clash = live.map((s) => findOverlappingSlot(idx, s, kept)).find(Boolean);
        const emptied = all.length > 0 && live.length === 0;
        if (clash || emptied) {
          dropMemberships.push({ studentId, classId, clash: clash || null });
          return;
        }
      }
      live.forEach((slot) => {
        const clash = findOverlappingSlot(idx, slot, kept);
        if (clash) dropEnrollments.push({ studentId, slot, clash });
        else kept.push(slot);
      });
    });
  });
  _conflictPlan = {
    db,
    dropSlots,
    dropMemberships,
    dropEnrollments,
    total: dropSlots.length + dropMemberships.length + dropEnrollments.length,
  };
  return _conflictPlan;
}

function resolveScheduleConflicts() {
  const plan = getScheduleConflictPlan();
  if (!plan.total) return plan;
  const db = getDB();
  const slotIds = new Set(plan.dropSlots.map((d) => d.slot.id));
  const memberships = new Set(plan.dropMemberships.map(classEnrollKey));
  const classOf = new Map(db.slots.map((s) => [s.id, s.classId]));
  const enrollments = new Set(
    plan.dropEnrollments.map((d) => d.slot.id + "|" + d.studentId)
  );
  // Attendance already recorded for retired periods stays in history and reports.
  removeRecords(db, "slots", (s) => slotIds.has(s.id), { keepHistory: true });
  removeRecords(
    db,
    "slotEnrollments",
    (e) =>
      slotIds.has(e.slotId) ||
      enrollments.has(e.slotId + "|" + e.studentId) ||
      memberships.has(classEnrollKey({ classId: classOf.get(e.slotId), studentId: e.studentId }))
  );
  removeRecords(db, "classEnrollments", (e) => memberships.has(classEnrollKey(e)));
  db.sessions.forEach((s) => {
    if (slotIds.has(s.slotId)) s.active = false;
  });
  setDB(db);
  notifyUpdate();
  return plan;
}

// Classes & slots
function createClass(name, opts = {}) {
  const db = getDB();
  const c = {
    id: uid("c"),
    name,
    geoLat: opts.geoLat ?? null,
    geoLng: opts.geoLng ?? null,
    geoRadiusMeters: opts.geoRadiusMeters ?? 150,
    ownerTeacherId: opts.ownerTeacherId ?? null,
  };
  db.classes.push(c);
  setDB(db);
  notifyUpdate();
  return c;
}
function updateClassGeo(classId, { geoLat, geoLng, geoRadiusMeters }) {
  const db = getDB();
  const c = db.classes.find((x) => x.id === classId);
  if (!c) throw new Error("Class not found");
  if (geoLat != null) c.geoLat = geoLat;
  if (geoLng != null) c.geoLng = geoLng;
  if (geoRadiusMeters != null) c.geoRadiusMeters = geoRadiusMeters;
  setDB(db);
  return c;
}
function createSlot(classId, teacherId, scheduleOrLabel) {
  const db = getDB();
  let fields;
  if (typeof scheduleOrLabel === "string") {
    fields = {
      label: scheduleOrLabel,
      dayOfWeek: null,
      startTime: null,
      endTime: null,
    };
  } else {
    const { dayOfWeek, startTime, endTime } = scheduleOrLabel;
    fields = {
      dayOfWeek,
      startTime,
      endTime,
      label: formatSlotLabel(dayOfWeek, startTime, endTime),
    };
  }
  const s = { id: uid("slot"), classId, teacherId, ...fields };
  assertNoSlotConflict(db, s, { studentIds: [] });
  db.slots.push(s);
  setDB(db);
  notifyUpdate();
  return s;
}

function createClassWithSchedule(opts) {
  const name = (opts.name || "").trim();
  if (!name) throw new Error("Class name is required");
  if (!opts.teacherId) throw new Error("Teacher is required");
  if (opts.dayOfWeek == null || opts.dayOfWeek === "")
    throw new Error("Day of week is required");
  if (!opts.startTime || !opts.endTime)
    throw new Error("Start and end time are required");
  const start = parseTimeToMinutes(opts.startTime);
  const end = parseTimeToMinutes(opts.endTime);
  if (start == null || end == null || end <= start)
    throw new Error("End time must be after start time");

  const db = getDB();
  const c = {
    id: uid("c"),
    name,
    geoLat: opts.geoLat ?? null,
    geoLng: opts.geoLng ?? null,
    geoRadiusMeters: opts.geoRadiusMeters ?? 150,
    ownerTeacherId: opts.teacherId,
  };
  db.classes.push(c);
  const slot = {
    id: uid("slot"),
    classId: c.id,
    teacherId: opts.teacherId,
    dayOfWeek: Number(opts.dayOfWeek),
    startTime: opts.startTime,
    endTime: opts.endTime,
    label: formatSlotLabel(Number(opts.dayOfWeek), opts.startTime, opts.endTime),
  };
  const studentIds = [...new Set(opts.studentIds || [])];
  assertNoSlotConflict(db, slot, { studentIds });
  db.slots.push(slot);
  studentIds.forEach((studentId) => {
    const ck = classEnrollKey({ classId: c.id, studentId });
    if (!db.classEnrollments.find((x) => classEnrollKey(x) === ck)) {
      db.classEnrollments.push({ classId: c.id, studentId });
    }
    if (
      !db.slotEnrollments.find(
        (e) => e.slotId === slot.id && e.studentId === studentId
      )
    ) {
      db.slotEnrollments.push({ slotId: slot.id, studentId });
    }
  });
  setDB(db);
  notifyUpdate();
  return { class: c, slot };
}
function getClassById(id) {
  return readDB().classes.find((c) => c.id === id);
}
function getClassesByTeacher(teacherId) {
  const db = readDB();
  const slotClassIds = new Set(
    db.slots.filter((s) => s.teacherId === teacherId).map((s) => s.classId)
  );
  return db.classes.filter(
    (c) => c.ownerTeacherId === teacherId || slotClassIds.has(c.id)
  );
}
function getSlotsByTeacher(tid) {
  return readDB().slots.filter((s) => s.teacherId === tid);
}

function nextISOForSlotDay(dayOfWeek, fromISO = todayISO()) {
  let d = fromISO;
  for (let i = 0; i < 8; i++) {
    if (dateISOToSlotDay(d) === Number(dayOfWeek)) return d;
    d = addDaysToISO(d, 1);
  }
  return fromISO;
}

function getSubstituteForSlotDate(slotId, dateISO) {
  const s = (readDB().substitutes || []).find(
    (x) => x.slotId === slotId && x.date === dateISO
  );
  if (!s || s.removed || !s.teacherId) return null;
  return s;
}

function getTeacherIdForSlotDate(slot, dateISO) {
  const sub = getSubstituteForSlotDate(slot.id, dateISO);
  return sub ? sub.teacherId : slot.teacherId;
}

function setSubstitute(slotId, dateISO, teacherId) {
  if (!slotId || !dateISO) throw new Error("Slot and date are required");
  const db = getDB();
  const slot = db.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error("Slot not found");
  if (!slotOccursOnDate(slot, dateISO)) {
    throw new Error("That date is not a scheduled day for this period.");
  }
  db.substitutes = db.substitutes || [];
  const clearing = !teacherId || teacherId === slot.teacherId;
  if (!clearing) {
    const cover = db.users.find((u) => u.id === teacherId && u.role === "teacher");
    if (!cover) throw new Error("Teacher not found");
  }
  const existing = db.substitutes.find(
    (s) => s.slotId === slotId && s.date === dateISO
  );
  const wasCovered = existing && !existing.removed && existing.teacherId;
  if (!clearing || wasCovered) {
    const idx = scheduleIndex(db);
    const next = clearing ? slot.teacherId : teacherId;
    const clash = next && findTeacherConflictOnDate(next, slot, dateISO, idx);
    if (clash) {
      throw new Error(
        `Schedule conflict: ${idx.userName(next, "This teacher")} already teaches ${describeSlot(clash, idx)} on ${formatDateShort(dateISO)}.`
      );
    }
  }
  const rec = {
    id: existing ? existing.id : uid("sub"),
    slotId,
    date: dateISO,
    teacherId: clearing ? "" : teacherId,
    removed: clearing,
    updatedAt: Date.now(),
  };
  if (existing) Object.assign(existing, rec);
  else db.substitutes.push(rec);
  setDB(db);
  notifyUpdate();
  return getSubstituteForSlotDate(slotId, dateISO);
}

function clearSubstitute(slotId, dateISO) {
  return setSubstitute(slotId, dateISO, null);
}

function getSubstitutesByClass(classId) {
  const slotIds = new Set(getSlotsByClass(classId).map((s) => s.id));
  return (readDB().substitutes || [])
    .filter((s) => slotIds.has(s.slotId) && !s.removed && s.teacherId)
    .slice()
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.slotId.localeCompare(b.slotId)
    );
}

function getTeacherTimetableEntries(teacherId, dateISO) {
  const entries = [];
  readDB().slots.forEach((slot) => {
    if (!slotOccursOnDate(slot, dateISO)) return;
    const effective = getTeacherIdForSlotDate(slot, dateISO);
    const isOwner = slot.teacherId === teacherId;
    if (effective !== teacherId && !isOwner) return;
    let cover = "own";
    if (effective === teacherId && !isOwner) cover = "covering";
    else if (effective !== teacherId && isOwner) cover = "covered";
    entries.push({ slot, dateISO, cover });
  });
  return entries.sort((a, b) => {
    const ta = parseTimeToMinutes(normalizeSlot(a.slot).startTime) ?? 9999;
    const tb = parseTimeToMinutes(normalizeSlot(b.slot).startTime) ?? 9999;
    return ta - tb;
  });
}

function getTeacherStartAction(teacherId, slot, dateISO, now = Date.now()) {
  const holiday = getIndiaNationalHoliday(dateISO);
  if (holiday) {
    return { type: "disabled", reason: `National holiday (${holiday}).` };
  }
  if (getTeacherIdForSlotDate(slot, dateISO) !== teacherId) {
    const sub = getSubstituteForSlotDate(slot.id, dateISO);
    if (sub && slot.teacherId === teacherId) {
      return {
        type: "disabled",
        reason: "A substitute is teaching this period today.",
      };
    }
    return { type: "disabled", reason: "You are not assigned to teach this period on this date." };
  }
  if (dateISO !== todayISO()) {
    return { type: "disabled", reason: "Sessions can only be started on the scheduled day (today)." };
  }
  if (isSlotSessionLocked(slot.id, dateISO)) {
    return { type: "disabled", reason: "Today's session for this slot is already closed." };
  }
  const active = getSessionForSlotDate(slot.id, dateISO);
  if (active?.active) {
    return { type: "resume", sessionId: active.id };
  }
  const windowCheck = isWithinSlotTimeWindowForDate(slot, dateISO, now);
  if (!windowCheck.ok) {
    return { type: "disabled", reason: windowCheck.message || "Outside the scheduled time window." };
  }
  return { type: "start" };
}

function canTeacherStartSlotOnDate(teacherId, slot, dateISO) {
  const action = getTeacherStartAction(teacherId, slot, dateISO);
  return action.type === "start";
}

function getStudentClasses(studentId) {
  return rankStudentClasses(studentId, scheduleIndex()).map(getClassById).filter(Boolean);
}

function getStudentHomeClass(studentId) {
  return getStudentClasses(studentId)[0] || null;
}

function getClassTeacher(classId) {
  const c = getClassById(classId);
  if (!c || !c.ownerTeacherId) return null;
  return getUserById(c.ownerTeacherId);
}

function getHomeroomClassesForTeacher(teacherId) {
  return (readDB().classes || []).filter((c) => c.ownerTeacherId === teacherId);
}

function formatStudentClassSummary(studentId) {
  const classes = getStudentClasses(studentId);
  const cls = classes[0];
  if (!cls) return { className: "—", teacherName: "—" };
  const t = getClassTeacher(cls.id);
  return {
    className: classes.map((c) => c.name).join(", "),
    teacherName: t ? t.name : "—",
  };
}

function getStudentFreePeriod(studentId, dayOfWeek) {
  const row = (readDB().studentWeeklyFree || []).find(
    (e) => e.studentId === studentId && Number(e.dayOfWeek) === Number(dayOfWeek)
  );
  return row ? Number(row.periodIndex) : null;
}

function getStudentFreePeriodIndices(studentId, dayOfWeek) {
  const grid = buildTimetableGrid(getSlotsByStudent(studentId));
  const day = Number(dayOfWeek);
  return ALL_PERIOD_INDICES.filter((i) => !grid.at(day, i) && !grid.covering(day, i));
}

function periodRowLabel(periodOrIndex) {
  const p =
    periodOrIndex && periodOrIndex.start != null
      ? periodOrIndex
      : getPeriodByIndex(periodOrIndex);
  if (!p) return `Period ${periodOrIndex}`;
  return `Period ${p.index}<br>${p.start}–${p.end}`;
}

function periodTimeLabel(periodIndex) {
  const p = SCHOOL_PERIODS.find((x) => x.index === Number(periodIndex));
  if (!p) return `Period ${periodIndex}`;
  return `Period ${p.index} (${p.start}–${p.end})`;
}

function findStudentSlotForPeriod(studentId, dayOfWeek, periodIndex) {
  return buildTimetableGrid(getSlotsByStudent(studentId)).at(Number(dayOfWeek), Number(periodIndex));
}

function getAttendanceStatusForSlotOnDate(studentId, slotId, dateISO) {
  if (!slotId || !dateISO) return null;
  const recs = getAttendanceForStudent(studentId).filter(
    (a) => a.slotId === slotId && a.date === dateISO
  );
  if (!recs.length) return null;
  const rec = recs.reduce((best, a) =>
    !best || a.timestamp > best.timestamp ? a : best
  );
  if (rec.status === "pending_review") return "pending";
  if (isPresentStatus(rec.status)) return "present";
  if (isAbsentStatus(rec.status)) return "absent";
  return null;
}

function getSlotsForStudentOnDate(studentId, dateISO) {
  if (getIndiaNationalHoliday(dateISO)) return [];
  return sortSlotsByTime(
    getSlotsByStudent(studentId).filter((s) => slotOccursOnDate(s, dateISO))
  );
}

function getStudentTeachers(studentId) {
  const slots = getSlotsByStudent(studentId);
  const teacherIds = new Set();
  slots.forEach((slot) => {
    if (slot.teacherId) teacherIds.add(slot.teacherId);
  });
  return [...teacherIds]
    .map((id) => getUserById(id))
    .filter((t) => t && t.role === "teacher")
    .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}

function getTeacherStudents(teacherId) {
  const slots = getSlotsByTeacher(teacherId);
  const slotIds = new Set(slots.map((s) => s.id));
  const studentIds = new Set();
  readDB().slotEnrollments.forEach((e) => {
    if (slotIds.has(e.slotId)) studentIds.add(e.studentId);
  });
  return [...studentIds]
    .map((id) => getUserById(id))
    .filter((u) => u && u.role === "student")
    .sort((a, b) => {
      const ra = (a.roll || a.name || "").localeCompare(b.roll || b.name || "");
      if (ra !== 0) return ra;
      return (a.name || "").localeCompare(b.name || "");
    });
}

function getStudentWeekPlan(studentId, weekOffset = 0) {
  const dates = getWeekDates(weekOffset).filter(
    (d, i) => i < 5 || getSlotsForStudentOnDate(studentId, d).length > 0
  );
  return dates.map((dateISO) => {
    const holidayName = getIndiaNationalHoliday(dateISO);
    const slotDay = dateISOToSlotDay(dateISO);
    const freeIndices = holidayName
      ? []
      : getStudentFreePeriodIndices(studentId, slotDay);
    const slots = holidayName ? [] : getSlotsForStudentOnDate(studentId, dateISO);
    return {
      dateISO,
      isToday: dateISO === todayISO(),
      dayName: DAY_SHORT[slotDay] || "",
      holidayName,
      freePeriodIndices: freeIndices,
      freePeriodLabel: freeIndices.length
        ? freeIndices.map((i) => periodTimeLabel(i)).join(", ")
        : null,
      periods: slots.map((slot) => {
        const ns = normalizeSlot(slot);
        const sub = getSubstituteForSlotDate(slot.id, dateISO);
        const teacherId = sub ? sub.teacherId : slot.teacherId;
        const teacher = getUserById(teacherId);
        const orig = getUserById(slot.teacherId);
        const cls = getClassById(slot.classId);
        return {
          slot,
          className: cls ? cls.name : "Class",
          subject: slotDisplaySubject(slot),
          startTime: ns.startTime,
          endTime: ns.endTime,
          teacherName: teacher ? teacher.name : "Teacher",
          isSubstitute: !!sub,
          originalTeacherName: orig ? orig.name : "",
        };
      }),
    };
  });
}
function getSlotsByStudent(sid) {
  return scheduleIndex().studentSlots(sid).slice();
}
function enrollStudentToSlot(slotId, studentId) {
  const db = getDB();
  const idx = scheduleIndex(db);
  const slot = idx.slotById.get(slotId);
  if (!slot) throw new Error("Slot not found");
  if (
    !db.slotEnrollments.find(
      (e) => e.slotId === slotId && e.studentId === studentId
    )
  ) {
    const clash = findStudentConflict(studentId, slot, idx);
    if (clash) throw new Error("Schedule conflict: " + studentConflictMessage(studentId, clash, idx));
    addRecord(db, "slotEnrollments", { slotId, studentId });
    setDB(db);
    notifyUpdate();
  }
}
function getEnrolledStudentIds(slotId) {
  return readDB()
    .slotEnrollments.filter((e) => e.slotId === slotId)
    .map((e) => e.studentId);
}
function getEnrolledStudents(slotId) {
  const ids = getEnrolledStudentIds(slotId);
  return readDB().users.filter((u) => u.role === "student" && ids.includes(u.id));
}

function getSlotsByClass(classId) {
  return readDB().slots.filter((s) => s.classId === classId);
}

function getClassRosterIds(classId) {
  return readDB()
    .classEnrollments.filter((e) => e.classId === classId)
    .map((e) => e.studentId);
}

function getClassRoster(classId) {
  const ids = getClassRosterIds(classId);
  return readDB().users.filter((u) => u.role === "student" && ids.includes(u.id));
}

function enrollStudentInAllClassSlots(db, classId, studentId) {
  const slots = db.slots.filter((s) => s.classId === classId);
  slots.forEach((slot) => {
    if (
      !db.slotEnrollments.find(
        (e) => e.slotId === slot.id && e.studentId === studentId
      )
    ) {
      addRecord(db, "slotEnrollments", { slotId: slot.id, studentId });
    }
  });
}

function enrollStudentInClass(classId, studentId) {
  const db = getDB();
  const idx = scheduleIndex(db);
  const conflict = findStudentClassConflict(classId, studentId, idx);
  if (conflict) {
    const more = conflict.count - 1;
    throw new Error(
      "Schedule conflict: " +
        studentConflictMessage(studentId, conflict.first, idx) +
        (more ? ` ${more} more period${more > 1 ? "s" : ""} also overlap${more > 1 ? "" : "s"}.` : "")
    );
  }
  const key = classEnrollKey({ classId, studentId });
  if (!db.classEnrollments.find((e) => classEnrollKey(e) === key)) {
    addRecord(db, "classEnrollments", { classId, studentId });
  }
  enrollStudentInAllClassSlots(db, classId, studentId);
  setDB(db);
  notifyUpdate();
}

function unenrollStudentFromSlot(slotId, studentId) {
  const db = getDB();
  removeRecords(db, "slotEnrollments", (e) => e.slotId === slotId && e.studentId === studentId);
  setDB(db);
  notifyUpdate();
}

function unenrollStudentFromClass(classId, studentId) {
  const db = getDB();
  removeRecords(db, "classEnrollments", (e) => e.classId === classId && e.studentId === studentId);
  const slotIds = new Set(
    db.slots.filter((s) => s.classId === classId).map((s) => s.id)
  );
  removeRecords(db, "slotEnrollments", (e) => slotIds.has(e.slotId) && e.studentId === studentId);
  setDB(db);
  notifyUpdate();
}

function findExactSlotForSchedule(classId, dayOfWeek, startTime) {
  return getSlotsByClass(classId).find((slot) => {
    const s = normalizeSlot(slot);
    return s.dayOfWeek === dayOfWeek && s.startTime === startTime;
  });
}

function enrollClassRosterIntoSlot(db, slotId, classId) {
  rosterIdsIn(db, classId).forEach((studentId) => {
    if (
      !db.slotEnrollments.find(
        (e) => e.slotId === slotId && e.studentId === studentId
      )
    ) {
      addRecord(db, "slotEnrollments", { slotId, studentId });
    }
  });
}

function createSlotForClass(classId, teacherId, opts = {}) {
  const { dayOfWeek, startTime, endTime, subject, periodIndex } = opts;
  if (dayOfWeek == null || !startTime || !endTime) {
    throw new Error("Day and period times are required");
  }
  const db = getDB();
  const cls = db.classes.find((c) => c.id === classId);
  if (!cls) throw new Error("Class not found");
  if (!teacherId) throw new Error("Teacher is required");

  const existing = findExactSlotForSchedule(classId, dayOfWeek, startTime);
  // An existing period keeps its own enrollment list.
  if (existing) return updateSlot(existing.id, { teacherId, subject, endTime, periodIndex });

  const slot = {
    id: uid("slot"),
    classId,
    teacherId,
    dayOfWeek,
    periodIndex: periodIndex != null ? Number(periodIndex) : null,
    startTime,
    endTime,
    subject: subject || null,
    label: formatSlotLabel(dayOfWeek, startTime, endTime),
  };
  assertNoSlotConflict(db, slot, { studentIds: rosterIdsIn(db, classId) });
  db.slots.push(slot);
  if (!cls.ownerTeacherId) cls.ownerTeacherId = teacherId;
  enrollClassRosterIntoSlot(db, slot.id, classId);
  setDB(db);
  notifyUpdate();
  return slot;
}

function updateSlot(slotId, patch = {}) {
  const db = getDB();
  const slot = db.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error("Slot not found");
  const before = { ...slot };
  if (patch.teacherId != null) slot.teacherId = patch.teacherId;
  if (patch.subject !== undefined) slot.subject = patch.subject || null;
  if (patch.dayOfWeek != null) slot.dayOfWeek = patch.dayOfWeek;
  if (patch.periodIndex != null) slot.periodIndex = Number(patch.periodIndex);
  if (patch.startTime != null) {
    const t = normalizeTimeHHMM(patch.startTime);
    if (!t) throw new Error("Invalid start time (use HH:MM)");
    slot.startTime = t;
  }
  if (patch.endTime != null) {
    const t = normalizeTimeHHMM(patch.endTime);
    if (!t) throw new Error("Invalid end time (use HH:MM)");
    slot.endTime = t;
  }
  if (
    patch.dayOfWeek != null ||
    patch.startTime != null ||
    patch.endTime != null
  ) {
    slot.label = formatSlotLabel(
      slot.dayOfWeek,
      slot.startTime,
      slot.endTime
    );
  }
  assertNoSlotConflict(db, slot, { before });
  slot.updatedAt = recordStamp(before);
  setDB(db);
  notifyUpdate();
  return slot;
}

function deleteSlot(slotId) {
  const db = getDB();
  const slot = db.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error("Slot not found");
  const hasSubmitted = db.sessions.some(
    (s) => s.slotId === slotId && s.submitted
  );
  if (hasSubmitted) {
    throw new Error("Cannot remove a period that has submitted attendance.");
  }
  removeRecords(db, "slots", (s) => s.id === slotId);
  removeRecords(db, "slotEnrollments", (e) => e.slotId === slotId);
  db.sessions = db.sessions.filter((s) => s.slotId !== slotId);
  db.attendance = db.attendance.filter((a) => a.slotId !== slotId);
  db.substitutes = (db.substitutes || []).filter((s) => s.slotId !== slotId);
  setDB(db);
  notifyUpdate();
}

function clearSlotAtPeriod(classId, dayOfWeek, periodIndex) {
  const slot = findSlotForTimetableCell(classId, dayOfWeek, periodIndex);
  if (!slot) return null;
  deleteSlot(slot.id);
  return true;
}

function validateSlotTimes(startTime, endTime) {
  if (!startTime || !endTime) {
    throw new Error("Start and end times are required");
  }
  const ss = parseTimeToMinutes(startTime);
  const se = parseTimeToMinutes(endTime);
  if (ss == null || se == null) {
    throw new Error("Invalid time format (use HH:MM)");
  }
  if (ss >= se) throw new Error("Start time must be before end time");
}

function assignSlotAtPeriod(
  classId,
  dayOfWeek,
  periodIndex,
  teacherId,
  subject,
  timeOverrides
) {
  const period = getPeriodByIndex(periodIndex);
  if (!period) throw new Error("Invalid period");
  const startTime = timeOverrides?.startTime ?? period.start;
  const endTime = timeOverrides?.endTime ?? period.end;
  validateSlotTimes(startTime, endTime);
  const pi = Number(periodIndex);
  const existing = findSlotForTimetableCell(classId, dayOfWeek, periodIndex);
  if (existing) {
    const patch = { teacherId, startTime, endTime, periodIndex: pi };
    if (subject !== undefined) patch.subject = subject || null;
    return updateSlot(existing.id, patch);
  }
  return createSlotForClass(classId, teacherId, {
    dayOfWeek: Number(dayOfWeek),
    startTime,
    endTime,
    subject,
    periodIndex: pi,
  });
}

function slotDisplaySubject(slot) {
  const s = normalizeSlot(slot);
  if (s.subject) return s.subject;
  const t = getUserById(s.teacherId);
  return (t && t.subject) || "";
}

function getTeacherDashboard(teacherId) {
  const db = readDB();
  const slots = getSlotsByTeacher(teacherId);
  const slotIds = new Set(slots.map((s) => s.id));
  const classes = getClassesByTeacher(teacherId);
  const studentIds = new Set();
  db.slotEnrollments.forEach((e) => {
    if (slotIds.has(e.slotId)) studentIds.add(e.studentId);
  });
  const sessions = db.sessions.filter((sess) => {
    if (!slotIds.has(sess.slotId)) return false;
    return sess.submitted;
  });
  const sessionIds = new Set(sessions.map((s) => s.id));
  const attn = db.attendance.filter((a) => sessionIds.has(a.sessionId));
  let marked = 0;
  let present = 0;
  attn.forEach((a) => {
    marked++;
    if (isPresentStatus(a.status)) present++;
  });
  const now = new Date();
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const sessionsThisMonth = sessions.filter((s) =>
    String(s.date).startsWith(monthPrefix)
  );
  const today = todayISO();
  const todayEntries = getTeacherTimetableEntries(teacherId, today);
  const liveNow =
    todayEntries.find(
      (e) => getTimetableRowStatus(e.slot, today) === "live"
    ) || null;
  const upNext =
    liveNow ||
    todayEntries.find(
      (e) => getTimetableRowStatus(e.slot, today) === "upcoming"
    ) ||
    null;

  return {
    teacherId,
    classCount: classes.length,
    slotCount: slots.length,
    studentCount: studentIds.size,
    sessionsSubmitted: sessions.length,
    sessionsThisMonth: sessionsThisMonth.length,
    attendanceMarked: marked,
    attendancePresent: present,
    attendanceRate: marked ? Math.round((present / marked) * 100) : null,
    slots,
    classes,
    todayEntries,
    todayHighlight: upNext,
    recentSessions: sessions
      .slice()
      .sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0))
      .slice(0, 15),
  };
}

function getStudentDashboard(studentId) {
  const db = readDB();
  const classIds = new Set();
  db.classEnrollments
    .filter((e) => e.studentId === studentId)
    .forEach((e) => classIds.add(e.classId));
  const slots = getSlotsByStudent(studentId);
  slots.forEach((s) => classIds.add(s.classId));
  const classes = [...classIds]
    .map((id) => getClassById(id))
    .filter(Boolean);
  const attn = getAttendanceForStudent(studentId);
  let marked = 0;
  let present = 0;
  let pendingReview = 0;
  attn.forEach((a) => {
    if (a.status === "pending_review") {
      pendingReview++;
      return;
    }
    marked++;
    if (isPresentStatus(a.status)) present++;
  });
  const weekPlan = getStudentWeekPlan(studentId, 0);
  const todayRow = weekPlan.find((d) => d.isToday) || { periods: [] };
  const periodsThisWeek = weekPlan.reduce((n, d) => n + d.periods.length, 0);

  return {
    studentId,
    classCount: classes.length,
    slotCount: slots.length,
    attendanceRate: marked ? Math.round((present / marked) * 100) : null,
    attendanceMarked: marked,
    attendancePresent: present,
    pendingReview,
    periodsThisWeek,
    todayPeriods: todayRow.periods,
    slots: sortSlotsByTime(slots),
    classes,
    recentAttendance: attn
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 20),
  };
}

function getAdminDashboard() {
  const db = readDB();
  const today = todayISO();
  const teachers = getUsersByRole("teacher");
  const students = getUsersByRole("student");
  const classes = db.classes || [];
  const slots = db.slots || [];
  const sessionsToday = db.sessions.filter((s) => s.date === today);
  const liveNow = sessionsToday.filter((s) => s.active && !s.submitted).length;
  const submittedToday = sessionsToday.filter((s) => s.submitted).length;
  const facePending = students.filter(
    (s) => !s.faceDescriptor || !s.faceDescriptor.length
  ).length;
  const substitutesToday = (db.substitutes || []).filter(
    (s) => s.date === today && !s.removed && s.teacherId
  ).length;

  let marked = 0;
  let present = 0;
  db.attendance.forEach((a) => {
    if (a.status === "pending_review") return;
    marked++;
    if (isPresentStatus(a.status)) present++;
  });

  const todaySessionsDetail = sessionsToday
    .slice()
    .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))
    .map((sess) => {
      const slot = db.slots.find((s) => s.id === sess.slotId);
      const cls = slot ? getClassById(slot.classId) : null;
      const tid = slot ? getTeacherIdForSlotDate(slot, today) : null;
      const t = tid ? getUserById(tid) : null;
      let status = "Scheduled";
      if (sess.submitted) status = "Submitted";
      else if (sess.active) status = "Live";
      return {
        sessionId: sess.id,
        className: cls ? cls.name : "—",
        teacherName: t ? t.name : "—",
        slotLabel: slot ? slot.label : "",
        status,
      };
    });

  const lowAttendanceStudents = students
    .map((s) => {
      const dash = getStudentDashboard(s.id);
      return {
        id: s.id,
        name: s.name,
        roll: s.roll,
        rate: dash.attendanceRate,
        facePending: !s.faceDescriptor || !s.faceDescriptor.length,
      };
    })
    .filter((x) => x.facePending || (x.rate != null && x.rate < 75))
    .slice(0, 12);

  return {
    classCount: classes.length,
    teacherCount: teachers.length,
    studentCount: students.length,
    periodCount: slots.length,
    liveNow,
    submittedToday,
    substitutesToday,
    attendanceRate: marked ? Math.round((present / marked) * 100) : null,
    facePending,
    todaySessionsDetail,
    lowAttendanceStudents,
  };
}

// Sessions
async function startSessionForToday(slotId, teacherId) {
  const db = getDB();
  const slot = db.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error("Slot not found");
  const date = todayISO();
  if (teacherId && getTeacherIdForSlotDate(slot, date) !== teacherId) {
    throw new Error("This period is assigned to another teacher for today.");
  }
  if (isSlotSessionLocked(slotId, date)) {
    throw new Error("Today's session for this slot is already closed.");
  }
  const windowCheck = isWithinSlotTimeWindowForDate(slot, date);
  if (!windowCheck.ok) throw new Error(windowCheck.message);

  db.sessions.forEach((s) => {
    if (s.slotId === slotId && s.date === date && s.active) s.active = false;
  });
  const sess = {
    id: uid("s"),
    classId: slot.classId,
    slotId,
    date: todayISO(),
    startedAt: Date.now(),
    active: true,
    sessionSecret: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""),
    sessionCode: generateSessionCode(),
    submitted: false,
    submittedAt: null,
    submittedBy: null,
  };
  db.sessions.push(sess);
  setDBLocal(db);
  notifyUpdate();
  if (!(await pushLiveToServer(db))) {
    _unsynced = false;
    const latest = getDB();
    latest.sessions = latest.sessions.filter((s) => s.id !== sess.id);
    setDBLocal(latest);
    throw new Error("Couldn't start the session. Check your connection and try again.");
  }
  return sess;
}
function endSession(sessionId, teacherId) {
  if (!teacherId) throw new Error("Teacher id required");
  return finalizeSession(sessionId, teacherId, true);
}
function reopenSession(sessionId) {
  throw new Error("Closed sessions cannot be reopened.");
}
function getSessionById(id) {
  return readDB().sessions.find((s) => s.id === id);
}
function getActiveSessionForToday(slotId) {
  return readDB().sessions.find(
    (s) => s.slotId === slotId && s.date === todayISO() && s.active
  );
}
function isSessionSubmitted(sessionId) {
  const s = getSessionById(sessionId);
  return !!(s && s.submitted);
}

function finalizeSession(sessionId, teacherId, markRemainingAbsent = true) {
  const db = getDB();
  const sess = db.sessions.find((x) => x.id === sessionId);
  if (!sess) throw new Error("Session not found");
  if (sess.submitted) throw new Error("Already submitted");

  const enrolled = getEnrolledStudentIds(sess.slotId);
  if (markRemainingAbsent) {
    enrolled.forEach((studentId) => {
      const exists = db.attendance.find(
        (a) => a.studentId === studentId && a.sessionId === sessionId
      );
      if (!exists) {
        db.attendance.push({
          studentId,
          classId: sess.classId,
          slotId: sess.slotId,
          sessionId,
          date: sess.date,
          timestamp: Date.now(),
          status: "absent",
          verifyPhoto: null,
          faceMatchScore: null,
          faceMatchPassed: false,
          verifiedBy: "teacher",
          networkOk: false,
          geoOk: false,
        });
      }
    });
  }

  sess.submitted = true;
  sess.submittedAt = Date.now();
  sess.submittedBy = teacherId;
  sess.active = false;
  setDB(db);
  notifyUpdate();
  return sess;
}

// Attendance
function isPresentStatus(status) {
  return status === "present" || status === "present_manual";
}
function isAbsentStatus(status) {
  return status === "absent" || status === "absent_manual";
}
function attendanceLabel(status) {
  if (isPresentStatus(status)) return "Present";
  if (isAbsentStatus(status)) return "Absent";
  if (status === "pending_review") return "Pending review";
  return status || "—";
}

function getAttendanceRecord(studentId, sessionId) {
  return readDB().attendance.find(
    (a) => a.studentId === studentId && a.sessionId === sessionId
  );
}

function canStudentScanSession(sessionId, studentId) {
  const sess = getSessionById(sessionId);
  if (!sess || !sess.active || sess.submitted) return false;
  const rec = getAttendanceRecord(studentId, sessionId);
  if (rec && isPresentStatus(rec.status)) return false;
  return true;
}

function upsertAttendanceRecord(studentId, payload) {
  const db = getDB();
  const {
    classId,
    slotId,
    sessionId,
    date,
    status,
    verifyPhoto,
    faceMatchScore,
    faceMatchPassed,
    verifiedBy,
    networkOk,
    geoOk,
  } = payload;

  let rec = db.attendance.find(
    (a) => a.studentId === studentId && a.sessionId === sessionId
  );
  if (rec && isPresentStatus(rec.status) && verifiedBy === "auto") {
    return { updated: false, record: rec };
  }
  const row = {
    studentId,
    classId,
    slotId,
    sessionId,
    date,
    timestamp: Math.max(Date.now(), ((rec && rec.timestamp) || 0) + 1),
    status,
    verifyPhoto: verifyPhoto ?? null,
    faceMatchScore: faceMatchScore ?? null,
    faceMatchPassed: !!faceMatchPassed,
    verifiedBy: verifiedBy || "auto",
    networkOk: !!networkOk,
    geoOk: !!geoOk,
  };
  if (rec) {
    Object.assign(rec, row);
  } else {
    db.attendance.push(row);
    rec = row;
  }
  setDB(db);
  notifyUpdate();
  return { updated: true, record: rec };
}

function teacherSetAttendance(studentId, sessionId, present, teacherId) {
  const sess = getSessionById(sessionId);
  if (!sess) throw new Error("Session not found");
  if (sess.submitted) throw new Error("Session already submitted");
  const manual = present ? "present_manual" : "absent_manual";
  return upsertAttendanceRecord(studentId, {
    classId: sess.classId,
    slotId: sess.slotId,
    sessionId,
    date: sess.date,
    status: manual,
    verifyPhoto: null,
    faceMatchPassed: present,
    verifiedBy: "teacher",
    networkOk: true,
    geoOk: true,
  });
}

function markAttendance(studentId, payload) {
  return upsertAttendanceRecord(studentId, {
    ...payload,
    status: "present",
    faceMatchPassed: true,
    verifiedBy: "auto",
    networkOk: true,
    geoOk: true,
  }).updated;
}

function getAttendanceForSlotDate(slotId, date) {
  return readDB().attendance.filter(
    (a) => a.slotId === slotId && a.date === date
  );
}
function getAttendanceForStudent(studentId) {
  return readDB().attendance.filter((a) => a.studentId === studentId);
}

// Geo
function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function checkGeofenceForClass(classId) {
  const c = getClassById(classId);
  if (!c || c.geoLat == null || c.geoLng == null) {
    return Promise.resolve({ ok: true, skipped: true });
  }
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve({ ok: false, message: "Geolocation not supported." });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const dist = haversineMeters(
          pos.coords.latitude,
          pos.coords.longitude,
          c.geoLat,
          c.geoLng
        );
        const radius = c.geoRadiusMeters || 150;
        if (dist <= radius) resolve({ ok: true, distance: dist });
        else
          resolve({
            ok: false,
            message: `Outside class area (${Math.round(dist)}m away, max ${radius}m).`,
          });
      },
      () => resolve({ ok: false, message: "Location permission denied." }),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  });
}

let _checkin = null;

async function validateSessionCode(sessionId, code) {
  if (!code || !_checkin) return false;
  const { ok } = await api("checkin/code", { method: "POST", body: { ticket: _checkin, sessionId, code } });
  return ok;
}

async function submitCheckIn(sessionId, { verifyPhoto, faceMatchScore, faceMatchPassed, geoOk }) {
  const { record } = await api("checkin/attend", { method: "POST", body: { ticket: _checkin, sessionId, verifyPhoto, faceMatchScore, faceMatchPassed, geoOk } });
  _checkin = null;
  const db = getDB();
  db.attendance = db.attendance.filter((a) => !(a.studentId === record.studentId && a.sessionId === sessionId));
  db.attendance.push(record);
  setDBLocal(db);
  notifyUpdate();
  return record;
}

function getStoredSessionCodeForStudent(sessionId) {
  return sessionStorage.getItem("attendify_session_code_" + sessionId);
}
function storeSessionCodeForStudent(sessionId, code) {
  sessionStorage.setItem("attendify_session_code_" + sessionId, code);
}

// QR payload
async function buildQRPayload(session, now = Date.now()) {
  const epoch = getQREpoch(now);
  const token = await hashToken(session.id, epoch, session.sessionSecret);
  const expiresAt = (epoch + 1) * QR_WINDOW_MS;
  return JSON.stringify({
    type: "attendance",
    classId: session.classId,
    slotId: session.slotId,
    sessionId: session.id,
    date: session.date,
    token,
    expiresAt,
    epoch,
  });
}

function parseQRPayload(text) {
  try {
    const o = JSON.parse(text);
    if (
      o &&
      o.type === "attendance" &&
      o.classId &&
      o.slotId &&
      o.sessionId &&
      o.date &&
      o.token &&
      o.expiresAt
    ) {
      return o;
    }
  } catch (e) {}
  return null;
}

async function validateQRPayload(payload) {
  if (payload.date !== todayISO()) return { ok: false, message: "QR not for today." };
  try {
    const [res] = await Promise.all([api("checkin/qr", { method: "POST", body: payload }), pullLiveFromServer()]);
    _checkin = res.ticket || null;
    if (res.enrolled && !getSessionById(payload.sessionId)) await pullLiveFromServer();
    return { ok: true, enrolled: res.enrolled, session: getSessionById(payload.sessionId) };
  } catch (e) {
    return { ok: false, message: e.message };
  }
}

// CSV export
function downloadCSV(filename, rows) {
  const csv = rows
    .map((r) =>
      r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(",")
    )
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function compressDataUrl(dataUrl, maxW = 480, quality = 0.72) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let w = img.width;
      let h = img.height;
      if (w > maxW) {
        h = (h * maxW) / w;
        w = maxW;
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.src = dataUrl;
  });
}

if (typeof ATTENDIFY_HEADLESS === "undefined") {
  initDB();
  startLiveSyncPolling();
}