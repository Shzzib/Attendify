/** Decides which shared records each role may read and write. */
const crypto = require("crypto");
const { HttpError } = require("./auth");

const QR_WINDOW_MS = 10000;
const TICKET_MS = 5 * 60 * 1000;
const live = (r) => r && !r.removed;
const arr = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === "object") : []);
const isPresent = (s) => s === "present" || s === "present_manual";
const isOpen = (s) => s && s.active && !s.submitted;

function index(data) {
  const slots = new Map(data.slots.map((s) => [s.id, s]));
  const subs = new Map(data.substitutes.filter((s) => live(s) && s.teacherId).map((s) => [`${s.slotId}|${s.date}`, s.teacherId]));
  return {
    slots,
    teacherFor: (slotId, date) => subs.get(`${slotId}|${date}`) || (slots.get(slotId) || {}).teacherId,
  };
}

const hideSecrets = ({ sessionSecret, sessionCode, ...rest }) => rest;
const enrolled = (data, slotId, studentId) => data.slotEnrollments.some((e) => live(e) && e.slotId === slotId && e.studentId === studentId);

function viewFor(user, data) {
  if (user.role === "admin") return data;
  const base = { classes: data.classes, catalogResetAt: data.catalogResetAt, demoVersion: data.demoVersion, updatedAt: data.updatedAt };

  if (user.role === "student") {
    const mine = (r) => r.studentId === user.id;
    const slotEnrollments = data.slotEnrollments.filter(mine);
    const attendance = data.attendance.filter(mine);
    const slotIds = new Set([...slotEnrollments, ...attendance].map((r) => r.slotId));
    return {
      ...base,
      slots: data.slots.filter((s) => slotIds.has(s.id)),
      slotEnrollments,
      classEnrollments: data.classEnrollments.filter(mine),
      sessions: data.sessions.filter((s) => slotIds.has(s.slotId)).map(hideSecrets),
      attendance,
      substitutes: data.substitutes.filter((s) => slotIds.has(s.slotId)),
      studentFaces: data.studentFaces.filter(mine),
      studentWeeklyFree: data.studentWeeklyFree.filter(mine),
    };
  }

  const idx = index(data);
  const slotIds = new Set([
    ...data.slots.filter((s) => s.teacherId === user.id).map((s) => s.id),
    ...data.substitutes.filter((s) => live(s) && s.teacherId === user.id).map((s) => s.slotId),
  ]);
  const slotEnrollments = data.slotEnrollments.filter((e) => slotIds.has(e.slotId));
  const students = new Set(slotEnrollments.map((e) => e.studentId));
  const sessions = data.sessions
    .filter((s) => slotIds.has(s.slotId))
    .map((s) => (idx.teacherFor(s.slotId, s.date) === user.id ? s : hideSecrets(s)));
  return {
    ...base,
    slots: data.slots,
    slotEnrollments,
    classEnrollments: data.classEnrollments.filter((e) => students.has(e.studentId)),
    sessions,
    attendance: data.attendance.filter((a) => slotIds.has(a.slotId)),
    substitutes: data.substitutes,
    studentFaces: [],
    studentWeeklyFree: [],
  };
}

function usersFor(user, users, view) {
  if (user.role === "admin") return users;
  const students = new Set(user.role === "teacher" ? view.slotEnrollments.map((e) => e.studentId) : []);
  return users.filter((u) => u.id === user.id || u.role === "teacher" || students.has(u.id));
}

const isPhoto = (v) => typeof v === "string" && v.length < 2e6 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
const isDescriptor = (v) => Array.isArray(v) && v.length > 0 && v.length <= 1024 && v.every(Number.isFinite);

/** Drops stale copies so an older device can't undo a newer check-in or reopen a session. */
function freshOnly(prev, incoming) {
  const sessions = new Map(prev.sessions.map((s) => [s.id, s]));
  const att = new Map(prev.attendance.map((a) => [`${a.studentId}|${a.sessionId}`, a]));
  return {
    sessions: arr(incoming.sessions).filter((s) => {
      const cur = sessions.get(s.id);
      return !cur || (!cur.submitted && (cur.active || !s.active));
    }),
    attendance: arr(incoming.attendance).filter((a) => {
      const cur = att.get(`${a.studentId}|${a.sessionId}`);
      return !cur || (a.timestamp || 0) > (cur.timestamp || 0);
    }),
  };
}

/** Reduces a sync write to the records this user is allowed to change. */
function allowedWrite(user, prev, incoming) {
  const fresh = freshOnly(prev, incoming);
  if (user.role === "admin") return { ...incoming, ...fresh };
  if (incoming.replaceCatalog) throw new HttpError(403, "Only an admin can replace the catalog.");

  if (user.role === "student") {
    const has = prev.studentFaces.some((f) => f.studentId === user.id && f.faceDescriptor && f.faceDescriptor.length);
    const f = arr(incoming.studentFaces).find((x) => x.studentId === user.id);
    if (has || !f) return {};
    if (!isDescriptor(f.faceDescriptor) || !isPhoto(f.faceEnrollmentImage)) throw new HttpError(400, "Face capture failed");
    return { studentFaces: [{ studentId: user.id, faceDescriptor: f.faceDescriptor, faceEnrollmentImage: f.faceEnrollmentImage, updatedAt: Date.now() }] };
  }

  const idx = index(prev);
  const owns = (slotId, date) => idx.teacherFor(slotId, date) === user.id;
  const byId = new Map(prev.sessions.map((s) => [s.id, s]));
  const sessions = [];
  for (const s of fresh.sessions) {
    const cur = byId.get(s.id);
    if (cur) {
      if (!owns(cur.slotId, cur.date)) continue;
      const next = { ...cur, active: !!s.active, submitted: !!s.submitted, submittedAt: s.submitted ? Date.now() : null, submittedBy: s.submitted ? user.id : null };
      if (next.submitted) next.active = false;
      if (next.active !== cur.active || next.submitted !== !!cur.submitted) sessions.push(next);
      continue;
    }
    const slot = idx.slots.get(s.slotId);
    if (typeof s.id !== "string" || !live(slot) || typeof s.date !== "string" || !owns(slot.id, s.date)) continue;
    const sameDay = [...prev.sessions, ...sessions].filter((o) => o.slotId === slot.id && o.date === s.date);
    if (sameDay.some((o) => o.submitted || o.active)) continue;
    sessions.push({
      id: s.id, classId: slot.classId, slotId: slot.id, date: s.date, startedAt: Number(s.startedAt) || Date.now(),
      active: !!s.active && !s.submitted, sessionSecret: String(s.sessionSecret || crypto.randomBytes(16).toString("hex")),
      sessionCode: /^\d{4}$/.test(String(s.sessionCode)) ? String(s.sessionCode) : String(crypto.randomInt(1000, 10000)),
      submitted: !!s.submitted, submittedAt: s.submitted ? Date.now() : null, submittedBy: s.submitted ? user.id : null,
    });
  }
  const known = new Map([...byId, ...sessions.map((s) => [s.id, s])]);
  const attendance = [];
  for (const a of fresh.attendance) {
    const s = known.get(a.sessionId);
    if (!s || !owns(s.slotId, s.date) || (byId.get(s.id) || {}).submitted) continue;
    if (!["present_manual", "absent_manual", "absent"].includes(a.status) || !enrolled(prev, s.slotId, a.studentId)) continue;
    const cur = prev.attendance.find((x) => x.studentId === a.studentId && x.sessionId === s.id);
    // Auto-absent on submit must not replace a check-in that just arrived.
    if (a.status === "absent" && cur) continue;
    attendance.push({
      studentId: a.studentId, classId: s.classId, slotId: s.slotId, sessionId: s.id, date: s.date,
      timestamp: Number(a.timestamp) || Date.now(), status: a.status, verifyPhoto: null, faceMatchScore: null,
      faceMatchPassed: a.status === "present_manual", verifiedBy: "teacher", networkOk: !!a.networkOk, geoOk: !!a.geoOk,
    });
  }
  return { sessions, attendance, catalogResetAt: incoming.catalogResetAt };
}

/* ---------- Student check-in ---------- */
const tickets = new Map();
const qrToken = (s, epoch) => crypto.createHash("sha256").update(`${s.id}|${epoch}|${s.sessionSecret}`).digest("hex").slice(0, 16);

function openSession(data, sessionId) {
  const s = data.sessions.find((x) => x.id === sessionId);
  if (!s) throw new HttpError(404, "Session not found.");
  if (s.submitted) throw new HttpError(409, "Session already submitted.");
  if (!isOpen(s)) throw new HttpError(409, "Session not active.");
  return s;
}

function verifyQr(user, data, p) {
  const s = openSession(data, p.sessionId);
  if (p.slotId !== s.slotId || p.date !== s.date) throw new HttpError(400, "Invalid session.");
  const now = Date.now();
  const current = Math.floor(now / QR_WINDOW_MS);
  const epoch = Number(p.epoch);
  if (!Number.isInteger(epoch) || epoch > current + 1) throw new HttpError(400, "Invalid or expired QR token.");
  // Allow a little clock drift between devices.
  if (now > (epoch + 1) * QR_WINDOW_MS + 5000) throw new HttpError(400, "QR expired. Ask teacher to show a fresh code.");
  if (![epoch, epoch - 1].some((e) => qrToken(s, e) === p.token)) throw new HttpError(400, "Invalid or expired QR token.");
  if (!enrolled(data, s.slotId, user.id)) return { enrolled: false };
  for (const [k, t] of tickets) if (t.expires < now) tickets.delete(k);
  const ticket = crypto.randomBytes(18).toString("base64url");
  tickets.set(ticket, { userId: user.id, sessionId: s.id, codeOk: false, expires: now + TICKET_MS });
  return { enrolled: true, ticket };
}

function ticketFor(user, ticket, sessionId) {
  const t = tickets.get(String(ticket));
  if (!t || t.userId !== user.id || t.sessionId !== sessionId || t.expires < Date.now()) throw new HttpError(400, "Check-in timed out. Scan the QR code again.");
  return t;
}

function verifyCode(user, data, { ticket, sessionId, code }) {
  const t = ticketFor(user, ticket, sessionId);
  const s = openSession(data, sessionId);
  t.codeOk = String(code || "").trim() === String(s.sessionCode);
  return t.codeOk;
}

function checkInRecord(user, data, b) {
  const t = ticketFor(user, b.ticket, b.sessionId);
  if (!t.codeOk) throw new HttpError(403, "Enter the session code first.");
  const s = openSession(data, b.sessionId);
  if (!enrolled(data, s.slotId, user.id)) throw new HttpError(403, "You are not enrolled in this period.");
  if (!data.studentFaces.some((f) => f.studentId === user.id)) throw new HttpError(400, "Enroll your face first.");
  if (!isPhoto(b.verifyPhoto)) throw new HttpError(400, "Couldn't read the photo. Try again.");
  const cur = data.attendance.find((a) => a.studentId === user.id && a.sessionId === s.id);
  if (cur && isPresent(cur.status)) throw new HttpError(409, "You are already marked present for this session.");
  const passed = b.faceMatchPassed === true;
  tickets.delete(String(b.ticket));
  return {
    studentId: user.id, classId: s.classId, slotId: s.slotId, sessionId: s.id, date: s.date,
    timestamp: Math.max(Date.now(), ((cur && cur.timestamp) || 0) + 1),
    status: passed ? "present" : "pending_review", verifyPhoto: b.verifyPhoto,
    faceMatchScore: Number.isFinite(b.faceMatchScore) ? b.faceMatchScore : null,
    faceMatchPassed: passed, verifiedBy: "auto", networkOk: true, geoOk: !!b.geoOk,
  };
}

/** Removes a deleted account's links to classes. */
function withoutUser(data, user) {
  const stamp = (r) => ({ ...r, removed: true, updatedAt: Math.max(Date.now(), (r.updatedAt || 0) + 1) });
  if (user.role === "teacher") {
    return {
      ...data,
      classes: data.classes.map((c) => (c.ownerTeacherId === user.id ? { ...c, ownerTeacherId: null } : c)),
      substitutes: data.substitutes.map((s) => (s.teacherId === user.id && live(s) ? { ...stamp(s), teacherId: "" } : s)),
    };
  }
  const drop = (r) => (r.studentId === user.id && live(r) ? stamp(r) : r);
  return {
    ...data,
    slotEnrollments: data.slotEnrollments.map(drop),
    classEnrollments: data.classEnrollments.map(drop),
    studentFaces: data.studentFaces.filter((f) => f.studentId !== user.id),
    studentWeeklyFree: data.studentWeeklyFree.filter((f) => f.studentId !== user.id),
  };
}

module.exports = { viewFor, usersFor, allowedWrite, verifyQr, verifyCode, checkInRecord, withoutUser };
