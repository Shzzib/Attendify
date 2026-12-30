
// Attendify app.js - localStorage backend v2
const DB_KEY = "attendify_db_v2";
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

function parseTimeToMinutes(hhmm) {
  if (!hhmm) return null;
  const parts = String(hhmm).split(":");
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) || 0;
  if (Number.isNaN(h)) return null;
  return h * 60 + m;
}

function normalizeSlot(slot) {
  return {
    ...slot,
    dayOfWeek: slot.dayOfWeek ?? null,
    periodIndex: slot.periodIndex != null ? Number(slot.periodIndex) : null,
    startTime: slot.startTime ?? null,
    endTime: slot.endTime ?? null,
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

function findSlotForTimetableCell(classId, dayOfWeek, periodIndex) {
  const pi = Number(periodIndex);
  const day = Number(dayOfWeek);
  const slots = getSlotsByClass(classId);
  const anchored = slots.find((slot) => {
    const s = normalizeSlot(slot);
    return s.dayOfWeek === day && s.periodIndex === pi;
  });
  if (anchored) return anchored;

  const period = getPeriodByIndex(periodIndex);
  if (!period) return null;
  const ps = parseTimeToMinutes(period.start);
  const pe = parseTimeToMinutes(period.end);
  return (
    slots.find((slot) => {
      const s = normalizeSlot(slot);
      if (s.dayOfWeek !== day) return false;
      if (s.periodIndex != null) return false;
      if (s.startTime === period.start) return true;
      const sm = parseTimeToMinutes(s.startTime);
      return sm != null && ps != null && pe != null && sm >= ps && sm < pe;
    }) || null
  );
}

function backfillClassEnrollments(db) {
  if (!db.classEnrollments) db.classEnrollments = [];
  const map = new Map(db.classEnrollments.map((e) => [classEnrollKey(e), e]));
  const slotIdsByClass = new Map();
  (db.slots || []).forEach((slot) => {
    if (!slotIdsByClass.has(slot.classId)) slotIdsByClass.set(slot.classId, []);
    slotIdsByClass.get(slot.classId).push(slot.id);
  });
  (db.slotEnrollments || []).forEach((e) => {
    const slot = (db.slots || []).find((s) => s.id === e.slotId);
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
  return getDB().sessions.find((s) => s.slotId === slotId && s.date === dateISO);
}

function isSlotSessionLocked(slotId, dateISO) {
  const sess = getSessionForSlotDate(slotId, dateISO);
  return !!(sess && sess.submitted);
}

function getTimetableRowStatus(slot, dateISO, now = Date.now()) {
  const s = normalizeSlot(slot);
  if (!slotOccursOnDate(s, dateISO)) return "no_schedule";
  if (isSlotSessionLocked(slot.id, dateISO)) return "locked";
  const active = getDB().sessions.find(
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

function uid(prefix = "id") {
  return prefix + "-" + Math.random().toString(36).slice(2, 9);
}

function migrateV1ToV2(raw) {
  const db = {
    version: 2,
    users: raw.users || [],
    classes: (raw.classes || []).map((c) => ({
      ...c,
      geoLat: c.geoLat ?? null,
      geoLng: c.geoLng ?? null,
      geoRadiusMeters: c.geoRadiusMeters ?? 150,
      ownerTeacherId: c.ownerTeacherId ?? null,
    })),
    slots: raw.slots || [],
    slotEnrollments: raw.slotEnrollments || [],
    classEnrollments: raw.classEnrollments || [],
    sessions: (raw.sessions || []).map((s) => ({
      ...s,
      sessionSecret: s.sessionSecret || uid("sec"),
      sessionCode: s.sessionCode || generateSessionCode(),
      submitted: !!s.submitted,
      submittedAt: s.submittedAt ?? null,
      submittedBy: s.submittedBy ?? null,
    })),
    attendance: (raw.attendance || []).map((a) => ({
      ...a,
      status: a.status || "present",
      verifyPhoto: a.verifyPhoto ?? null,
      faceMatchScore: a.faceMatchScore ?? null,
      faceMatchPassed: a.faceMatchPassed ?? true,
      verifiedBy: a.verifiedBy || "auto",
      networkOk: a.networkOk ?? true,
      geoOk: a.geoOk ?? true,
    })),
  };
  return db;
}

function initDB() {
  let raw = localStorage.getItem(DB_KEY);
  if (!raw) {
    const legacy = localStorage.getItem(DB_KEY_LEGACY);
    if (legacy) {
      const db = migrateV1ToV2(JSON.parse(legacy));
      localStorage.setItem(DB_KEY, JSON.stringify(db));
      return db;
    }
    const db = {
      version: 2,
      users: [
        {
          id: "u-admin",
          name: "Admin",
          email: "admin",
          password: "admin",
          role: "admin",
        },
      ],
      classes: [],
      slots: [],
      slotEnrollments: [],
      classEnrollments: [],
      sessions: [],
      attendance: [],
      demoSeeded: false,
    };
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    seedDemoData(db, { replace: false });
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    return JSON.parse(localStorage.getItem(DB_KEY));
  }
  const db = JSON.parse(raw);
  if (db.demoSeeded === undefined) db.demoSeeded = false;
  if (!db.version) {
    const migrated = migrateV1ToV2(db);
    localStorage.setItem(DB_KEY, JSON.stringify(migrated));
    return migrated;
  }
  return db;
}

function getDB() {
  const db = JSON.parse(localStorage.getItem(DB_KEY));
  db.slots = (db.slots || []).map(normalizeSlot);
  if (!db.classEnrollments) db.classEnrollments = [];
  backfillClassEnrollments(db);
  return db;
}

const SYNC_API =
  ((typeof window !== "undefined" ? window.ATTENDIFY_SYNC_BASE : "") || "").replace(
    /\/$/,
    ""
  ) + "/api/demo-sync";
let _syncPullPromise = null;
let _lastSyncOk = null;

function getSyncStatus() {
  return _lastSyncOk;
}

function setDBLocal(db) {
  db.version = 2;
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

function catalogSignature(db) {
  return JSON.stringify({
    classes: (db.classes || []).map((c) => c.id).sort(),
    slots: (db.slots || []).map((s) => s.id).sort(),
    enr: (db.slotEnrollments || [])
      .map((e) => e.slotId + "|" + e.studentId)
      .sort(),
    classEnr: (db.classEnrollments || [])
      .map((e) => e.classId + "|" + e.studentId)
      .sort(),
  });
}

function mergeLiveIntoDb(db, live) {
  const catBefore = catalogSignature(db);

  const classMap = new Map((db.classes || []).map((c) => [c.id, c]));
  for (const c of live.classes || []) {
    if (c && c.id) classMap.set(c.id, c);
  }
  db.classes = [...classMap.values()];

  const slotMap = new Map((db.slots || []).map((s) => [s.id, normalizeSlot(s)]));
  for (const s of live.slots || []) {
    if (s && s.id) slotMap.set(s.id, normalizeSlot(s));
  }
  db.slots = [...slotMap.values()];

  const enrollKey = (e) => e.slotId + "|" + e.studentId;
  const enrollMap = new Map((db.slotEnrollments || []).map((e) => [enrollKey(e), e]));
  for (const e of live.slotEnrollments || []) {
    if (e && e.slotId && e.studentId) enrollMap.set(enrollKey(e), e);
  }
  db.slotEnrollments = [...enrollMap.values()];

  const classEnrollMap = new Map(
    (db.classEnrollments || []).map((e) => [classEnrollKey(e), e])
  );
  for (const e of live.classEnrollments || []) {
    if (e && e.classId && e.studentId) classEnrollMap.set(classEnrollKey(e), e);
  }
  db.classEnrollments = [...classEnrollMap.values()];

  const sessionMap = new Map(db.sessions.map((s) => [s.id, s]));
  for (const s of live.sessions || []) {
    if (s && s.id) sessionMap.set(s.id, s);
  }
  const attnKey = (a) => a.studentId + "|" + a.sessionId;
  const attMap = new Map(db.attendance.map((a) => [attnKey(a), a]));
  for (const a of live.attendance || []) {
    if (a && a.studentId && a.sessionId) attMap.set(attnKey(a), a);
  }
  db.sessions = [...sessionMap.values()];
  db.attendance = [...attMap.values()];

  const catalogChanged = catalogSignature(db) !== catBefore;
  return { db, catalogChanged };
}

function livePayloadFromDb(db) {
  return {
    classes: db.classes || [],
    slots: db.slots || [],
    slotEnrollments: db.slotEnrollments || [],
    classEnrollments: db.classEnrollments || [],
    sessions: db.sessions || [],
    attendance: db.attendance || [],
  };
}

async function pushLiveToServer(db) {
  try {
    const r = await fetch(SYNC_API, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(livePayloadFromDb(db)),
    });
    _lastSyncOk = r.ok;
    return r.ok;
  } catch (e) {
    _lastSyncOk = false;
    return false;
  }
}

async function pullLiveFromServer() {
  if (_syncPullPromise) return _syncPullPromise;
  _syncPullPromise = (async () => {
    try {
      const r = await fetch(SYNC_API, { cache: "no-store" });
      if (!r.ok) {
        _lastSyncOk = false;
        return false;
      }
      const live = await r.json();
      const db = getDB();
      const { catalogChanged } = mergeLiveIntoDb(db, live);
      setDBLocal(db);
      if (catalogChanged) notifyUpdate();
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
  if (typeof window === "undefined") return;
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
  return getDB().users.find(
    (u) => u.email.toLowerCase() === email.toLowerCase()
  );
}
function login(email, password) {
  const u = findUserByEmail(email);
  if (u && u.password === password) {
    const fresh = getUserById(u.id) || u;
    sessionStorage.setItem("currentUser", JSON.stringify(fresh));
    return fresh;
  }
  return null;
}
function logout() {
  sessionStorage.removeItem("currentUser");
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
    location.href = "index.html";
  }
}

// Users
function createUser({
  name,
  email,
  password,
  role,
  roll,
  branch,
  subject,
  faceEnrollmentImage,
  faceDescriptor,
}) {
  const db = getDB();
  if (db.users.find((x) => x.email.toLowerCase() === email.toLowerCase())) {
    throw new Error("Email already exists");
  }
  const u = { id: uid("u"), name, email, password, role };
  if (role === "student") {
    u.roll = roll || "";
    u.branch = branch || "";
    u.faceEnrollmentImage = faceEnrollmentImage || null;
    u.faceDescriptor = faceDescriptor || null;
  }
  if (role === "teacher") u.subject = subject || "";
  db.users.push(u);
  setDB(db);
  notifyUpdate();
  return u;
}
function getUsersByRole(role) {
  return getDB().users.filter((u) => u.role === role);
}
function getUserById(id) {
  return getDB().users.find((u) => u.id === id);
}

function studentNeedsFaceEnrollment(user) {
  if (!user || user.role !== "student") return false;
  return !user.faceDescriptor || !user.faceDescriptor.length;
}

function saveStudentFaceEnrollment(userId, faceEnrollmentImage, faceDescriptor) {
  const db = getDB();
  const u = db.users.find((x) => x.id === userId);
  if (!u || u.role !== "student") throw new Error("Student not found");
  if (!faceEnrollmentImage || !faceDescriptor || !faceDescriptor.length) {
    throw new Error("Face capture failed");
  }
  u.faceEnrollmentImage = faceEnrollmentImage;
  u.faceDescriptor = faceDescriptor;
  setDB(db);
  const cur = currentUser();
  if (cur && cur.id === userId) {
    sessionStorage.setItem("currentUser", JSON.stringify(u));
  }
  notifyUpdate();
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

const DEMO_CLASSES = [
  {
    id: "c-demo1",
    name: "CSE-A Y3 (Mon)",
    teacherEmail: "teacher01",
    dayOfWeek: 0,
    startTime: "09:00",
    endTime: "10:00",
    studentFrom: 1,
    studentTo: 13,
  },
  {
    id: "c-demo2",
    name: "CSE-A Y3 (Tue)",
    teacherEmail: "teacher02",
    dayOfWeek: 1,
    startTime: "10:00",
    endTime: "11:00",
    studentFrom: 14,
    studentTo: 26,
  },
  {
    id: "c-demo3",
    name: "CSE-B Y3 (Wed)",
    teacherEmail: "teacher03",
    dayOfWeek: 2,
    startTime: "11:00",
    endTime: "12:00",
    studentFrom: 27,
    studentTo: 38,
  },
  {
    id: "c-demo4",
    name: "CSE-B Y3 (Thu)",
    teacherEmail: "teacher04",
    dayOfWeek: 3,
    startTime: "14:00",
    endTime: "15:00",
    studentFrom: 39,
    studentTo: 50,
  },
];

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
      password: "pass",
      role: "student",
      roll: "2024CS" + String(i).padStart(3, "0"),
      branch: "CSE",
      faceEnrollmentImage: null,
      faceDescriptor: null,
    });
  }
  return students;
}

function seedDemoData(db, { replace = false } = {}) {
  if (db.demoSeeded && !replace) return { ok: false, message: "Demo data already loaded." };

  db.users = db.users.filter((u) => u.role === "admin");
  db.classes = [];
  db.slots = [];
  db.slotEnrollments = [];
  db.classEnrollments = [];
  db.sessions = [];
  db.attendance = [];

  const pass = "pass";
  DEMO_TEACHERS.forEach((t) => {
    db.users.push({
      id: t.id,
      name: t.name,
      email: t.email,
      password: pass,
      role: "teacher",
      subject: t.subject,
    });
  });
  db.users.push(...buildDemoStudents());

  const teacherByEmail = (email) =>
    db.users.find((u) => u.email === email && u.role === "teacher");
  const studentByNum = (n) =>
    db.users.find((u) => u.email === "student" + padStudentNum(n));

  DEMO_CLASSES.forEach((spec, idx) => {
    const teacher = teacherByEmail(spec.teacherEmail);
    db.classes.push({
      id: spec.id,
      name: spec.name,
      geoLat: null,
      geoLng: null,
      geoRadiusMeters: 150,
      ownerTeacherId: teacher ? teacher.id : null,
    });
    const slotId = "slot-demo" + (idx + 1);
    const label = formatSlotLabel(spec.dayOfWeek, spec.startTime, spec.endTime);
    db.slots.push({
      id: slotId,
      classId: spec.id,
      teacherId: teacher ? teacher.id : null,
      label,
      dayOfWeek: spec.dayOfWeek ?? null,
      startTime: spec.startTime ?? null,
      endTime: spec.endTime ?? null,
    });
    for (let n = spec.studentFrom; n <= spec.studentTo; n++) {
      const st = studentByNum(n);
      if (st) {
        db.slotEnrollments.push({ slotId, studentId: st.id });
        const ck = classEnrollKey({ classId: spec.id, studentId: st.id });
        if (!db.classEnrollments.find((x) => classEnrollKey(x) === ck)) {
          db.classEnrollments.push({ classId: spec.id, studentId: st.id });
        }
      }
    }
  });

  db.demoSeeded = true;
  db.version = 2;
  return { ok: true, message: "Demo data loaded." };
}

function runSeedDemoData(replace = false) {
  const db = getDB();
  const result = seedDemoData(db, { replace });
  setDB(db);
  notifyUpdate();
  return result;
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
  db.slots.push(slot);
  const studentIds = opts.studentIds || [];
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
  return getDB().classes.find((c) => c.id === id);
}
function getClassesByTeacher(teacherId) {
  const db = getDB();
  const slotClassIds = new Set(
    db.slots.filter((s) => s.teacherId === teacherId).map((s) => s.classId)
  );
  return db.classes.filter(
    (c) => c.ownerTeacherId === teacherId || slotClassIds.has(c.id)
  );
}
function getSlotsByTeacher(tid) {
  return getDB().slots.filter((s) => s.teacherId === tid);
}
function getSlotsByStudent(sid) {
  const db = getDB();
  const ids = db.slotEnrollments
    .filter((e) => e.studentId === sid)
    .map((e) => e.slotId);
  return db.slots.filter((s) => ids.includes(s.id));
}
function enrollStudentToSlot(slotId, studentId) {
  const db = getDB();
  if (
    !db.slotEnrollments.find(
      (e) => e.slotId === slotId && e.studentId === studentId
    )
  ) {
    db.slotEnrollments.push({ slotId, studentId });
    setDB(db);
    notifyUpdate();
  }
}
function getEnrolledStudentIds(slotId) {
  return getDB()
    .slotEnrollments.filter((e) => e.slotId === slotId)
    .map((e) => e.studentId);
}
function getEnrolledStudents(slotId) {
  const ids = getEnrolledStudentIds(slotId);
  return getDB().users.filter((u) => u.role === "student" && ids.includes(u.id));
}

function getSlotsByClass(classId) {
  return getDB().slots.filter((s) => s.classId === classId);
}

function getClassRosterIds(classId) {
  return getDB()
    .classEnrollments.filter((e) => e.classId === classId)
    .map((e) => e.studentId);
}

function getClassRoster(classId) {
  const ids = getClassRosterIds(classId);
  return getDB().users.filter((u) => u.role === "student" && ids.includes(u.id));
}

function enrollStudentInAllClassSlots(db, classId, studentId) {
  const slots = db.slots.filter((s) => s.classId === classId);
  slots.forEach((slot) => {
    if (
      !db.slotEnrollments.find(
        (e) => e.slotId === slot.id && e.studentId === studentId
      )
    ) {
      db.slotEnrollments.push({ slotId: slot.id, studentId });
    }
  });
}

function enrollStudentInClass(classId, studentId) {
  const db = getDB();
  const key = classEnrollKey({ classId, studentId });
  if (!db.classEnrollments.find((e) => classEnrollKey(e) === key)) {
    db.classEnrollments.push({ classId, studentId });
  }
  enrollStudentInAllClassSlots(db, classId, studentId);
  setDB(db);
  notifyUpdate();
}

function unenrollStudentFromSlot(slotId, studentId) {
  const db = getDB();
  db.slotEnrollments = db.slotEnrollments.filter(
    (e) => !(e.slotId === slotId && e.studentId === studentId)
  );
  setDB(db);
  notifyUpdate();
}

function unenrollStudentFromClass(classId, studentId) {
  const db = getDB();
  db.classEnrollments = db.classEnrollments.filter(
    (e) => !(e.classId === classId && e.studentId === studentId)
  );
  const slotIds = new Set(
    db.slots.filter((s) => s.classId === classId).map((s) => s.id)
  );
  db.slotEnrollments = db.slotEnrollments.filter(
    (e) => !(slotIds.has(e.slotId) && e.studentId === studentId)
  );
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
  getClassRosterIds(classId).forEach((studentId) => {
    if (
      !db.slotEnrollments.find(
        (e) => e.slotId === slotId && e.studentId === studentId
      )
    ) {
      db.slotEnrollments.push({ slotId, studentId });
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

  let slot = findExactSlotForSchedule(classId, dayOfWeek, startTime);
  if (slot) {
    slot = db.slots.find((s) => s.id === slot.id);
    slot.teacherId = teacherId;
    if (subject !== undefined) slot.subject = subject || null;
    slot.endTime = endTime;
    if (periodIndex != null) slot.periodIndex = Number(periodIndex);
    slot.label = formatSlotLabel(dayOfWeek, startTime, endTime);
  } else {
    slot = {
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
    db.slots.push(slot);
  }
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
  if (patch.teacherId != null) slot.teacherId = patch.teacherId;
  if (patch.subject !== undefined) slot.subject = patch.subject || null;
  if (patch.dayOfWeek != null) slot.dayOfWeek = patch.dayOfWeek;
  if (patch.periodIndex != null) slot.periodIndex = Number(patch.periodIndex);
  if (patch.startTime != null) slot.startTime = patch.startTime;
  if (patch.endTime != null) slot.endTime = patch.endTime;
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
  db.slots = db.slots.filter((s) => s.id !== slotId);
  db.slotEnrollments = db.slotEnrollments.filter((e) => e.slotId !== slotId);
  db.sessions = db.sessions.filter((s) => s.slotId !== slotId);
  db.attendance = db.attendance.filter((a) => a.slotId !== slotId);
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
  const db = getDB();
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
    recentSessions: sessions
      .slice()
      .sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0))
      .slice(0, 15),
  };
}

function getStudentDashboard(studentId) {
  const db = getDB();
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
  attn.forEach((a) => {
    if (a.status === "pending_review") return;
    marked++;
    if (isPresentStatus(a.status)) present++;
  });
  return {
    studentId,
    classCount: classes.length,
    slotCount: slots.length,
    attendanceRate: marked ? Math.round((present / marked) * 100) : null,
    attendanceMarked: marked,
    attendancePresent: present,
    slots: sortSlotsByTime(slots),
    classes,
    recentAttendance: attn
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 20),
  };
}

// Sessions
async function startSessionForToday(slotId) {
  const db = getDB();
  const slot = db.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error("Slot not found");
  const date = todayISO();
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
    sessionSecret: uid("sec"),
    sessionCode: generateSessionCode(),
    submitted: false,
    submittedAt: null,
    submittedBy: null,
  };
  db.sessions.push(sess);
  setDBLocal(db);
  notifyUpdate();
  await pushLiveToServer(db);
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
  return getDB().sessions.find((s) => s.id === id);
}
function getActiveSessionForToday(slotId) {
  return getDB().sessions.find(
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
  return getDB().attendance.find(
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
    timestamp: Date.now(),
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
  return getDB().attendance.filter(
    (a) => a.slotId === slotId && a.date === date
  );
}
function getAttendanceForStudent(studentId) {
  return getDB().attendance.filter((a) => a.studentId === studentId);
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

function validateSessionCode(sessionId, code) {
  const sess = getSessionById(sessionId);
  if (!sess) return false;
  return String(sess.sessionCode) === String(code).trim();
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
  await pullLiveFromServer();
  let sess = getSessionById(payload.sessionId);
  if (!sess) {
    await pullLiveFromServer();
    sess = getSessionById(payload.sessionId);
  }
  if (!sess) return { ok: false, message: "Session not found." };
  if (!sess.active) return { ok: false, message: "Session not active." };
  if (sess.submitted) return { ok: false, message: "Session already submitted." };
  if (payload.date !== todayISO()) return { ok: false, message: "QR not for today." };
  if (payload.slotId !== sess.slotId || payload.sessionId !== sess.id) {
    return { ok: false, message: "Invalid session." };
  }
  const now = Date.now();
  if (now > payload.expiresAt + 2000) {
    return { ok: false, message: "QR expired. Ask teacher to show a fresh code." };
  }
  const epoch = payload.epoch ?? getQREpoch(now);
  const candidates = [epoch, epoch - 1];
  for (const e of candidates) {
    const expected = await hashToken(sess.id, e, sess.sessionSecret);
    if (expected === payload.token) return { ok: true, session: sess };
  }
  return { ok: false, message: "Invalid or expired QR token." };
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

initDB();
startLiveSyncPolling();