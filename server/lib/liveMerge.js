function emptyLive() {
  return {
    classes: [],
    slots: [],
    slotEnrollments: [],
    classEnrollments: [],
    sessions: [],
    attendance: [],
    substitutes: [],
    studentFaces: [],
    studentWeeklyFree: [],
    catalogResetAt: 0,
    demoVersion: 0,
    updatedAt: 0,
  };
}

function weeklyFreeKey(e) {
  return `${e.studentId}|${e.dayOfWeek}`;
}

function attnKey(a) {
  return `${a.studentId}|${a.sessionId}`;
}

function enrollKey(e) {
  return `${e.slotId}|${e.studentId}`;
}

function classEnrollKey(e) {
  return `${e.classId}|${e.studentId}`;
}

// Mirrors slotShape/shapesOverlap in app.js.
const PERIOD_STARTS = [540, 590, 640, 690, 740, 790, 840, 890];
function minutes(t) {
  if (t == null || t === "") return null;
  const [h, m] = String(t).trim().split(":");
  const hh = parseInt(h, 10);
  const mm = parseInt(m, 10) || 0;
  if (Number.isNaN(hh) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}
function shapeOf(s) {
  const day = s.dayOfWeek == null || s.dayOfWeek === "" ? null : Number(s.dayOfWeek);
  const start = minutes(s.startTime);
  const end = minutes(s.endTime);
  const timed = start != null && end != null && end > start;
  let period = s.periodIndex != null ? Number(s.periodIndex) : 0;
  if (!(period >= 1 && period <= 8)) {
    let i = start == null ? -1 : PERIOD_STARTS.findIndex((p) => start >= p && start < p + 45);
    if (i < 0 && timed) i = PERIOD_STARTS.findIndex((p) => start < p + 45 && end > p);
    period = i + 1;
  }
  return { day, start, end, timed, period };
}
function overlaps(a, b) {
  if (a.day != null && b.day != null && a.day !== b.day) return false;
  if (a.period && a.period === b.period) return true;
  return a.timed && b.timed && a.start < b.end && b.start < a.end;
}

/** Drops overlaps introduced by this write. Rejected records are tombstoned so clients drop them too. */
function rejectNewOverlaps(prev, slotMap, enrollMap, classEnrollMap) {
  const stamp = (r) => Math.max(Date.now(), (r.updatedAt || 0) + 1);
  const tomb = (r) => ({ ...r, removed: true, updatedAt: stamp(r) });
  const live = (r) => r && !r.removed;
  const prevSlots = new Map((prev.slots || []).filter(live).map((s) => [s.id, s]));
  const prevEnr = new Set((prev.slotEnrollments || []).filter(live).map(enrollKey));
  const prevClassEnr = new Set((prev.classEnrollments || []).filter(live).map(classEnrollKey));
  const sameTime = (a, b) =>
    a.dayOfWeek === b.dayOfWeek && a.startTime === b.startTime && a.endTime === b.endTime &&
    (a.periodIndex ?? null) === (b.periodIndex ?? null);

  const accepted = new Map();
  const changed = [];
  for (const s of slotMap.values()) {
    if (!live(s)) continue;
    const old = prevSlots.get(s.id);
    if (old && sameTime(old, s) && old.teacherId === s.teacherId) accepted.set(s.id, { s, shape: shapeOf(s) });
    else changed.push(s);
  }
  const byStudent = new Map();
  const fresh = [];
  const addTo = (e) => {
    if (!byStudent.has(e.studentId)) byStudent.set(e.studentId, []);
    byStudent.get(e.studentId).push(e.slotId);
  };
  for (const e of enrollMap.values()) {
    if (!live(e)) continue;
    if (prevEnr.has(enrollKey(e))) addTo(e);
    else fresh.push(e);
  }
  if (!changed.length && !fresh.length) return;

  for (const s of changed) {
    const shape = shapeOf(s);
    const old = prevSlots.get(s.id);
    const moved = !old || !sameTime(old, s);
    let clash = [...accepted.values()].some(
      (o) =>
        ((moved && o.s.classId === s.classId) || (s.teacherId && o.s.teacherId === s.teacherId)) &&
        overlaps(shape, o.shape)
    );
    if (!clash && moved && old) {
      clash = [...byStudent.values()].some(
        (ids) => ids.includes(s.id) && ids.some((id) => accepted.has(id) && overlaps(shape, accepted.get(id).shape))
      );
    }
    if (!clash) accepted.set(s.id, { s, shape });
    else if (old) {
      slotMap.set(s.id, { ...old, updatedAt: stamp(s) });
      accepted.set(s.id, { s: old, shape: shapeOf(old) });
    } else slotMap.set(s.id, tomb(s));
  }

  const rejected = new Set();
  for (const e of fresh) {
    const k = enrollKey(e);
    const slot = accepted.get(e.slotId);
    if (!slot) {
      if (slotMap.has(e.slotId)) enrollMap.set(k, tomb(e));
      continue;
    }
    const mine = byStudent.get(e.studentId) || [];
    if (mine.some((id) => id !== e.slotId && accepted.has(id) && overlaps(slot.shape, accepted.get(id).shape))) {
      enrollMap.set(k, tomb(e));
      rejected.add(classEnrollKey({ classId: slot.s.classId, studentId: e.studentId }));
    } else addTo(e);
  }
  // Joining a class is all or nothing.
  for (const ck of rejected) {
    const ce = classEnrollMap.get(ck);
    if (!live(ce) || prevClassEnr.has(ck)) continue;
    classEnrollMap.set(ck, tomb(ce));
    for (const e of fresh) {
      const slot = accepted.get(e.slotId);
      if (slot && e.studentId === ce.studentId && slot.s.classId === ce.classId) enrollMap.set(enrollKey(e), tomb(e));
    }
  }
}

function mergeLive(prev, incoming) {
  const prevResetAt = prev.catalogResetAt || 0;
  // Writes from a device that missed the last reset must not bring old data back.
  if (prevResetAt && (incoming.catalogResetAt || 0) !== prevResetAt) {
    incoming = { studentFaces: incoming.studentFaces };
  }
  const classMap = new Map((prev.classes || []).map((c) => [c.id, c]));
  for (const c of incoming.classes || []) {
    if (c && c.id) classMap.set(c.id, c);
  }

  // Newer stamps win, so a stale device cannot undo a removal or an edit.
  const mergeStamped = (before, after, keyOf, valid) => {
    const map = new Map((before || []).map((r) => [keyOf(r), r]));
    for (const r of after || []) {
      if (!r || !valid(r)) continue;
      const cur = map.get(keyOf(r));
      if (!cur || (r.updatedAt || 0) >= (cur.updatedAt || 0)) map.set(keyOf(r), r);
    }
    return map;
  };
  const slotMap = mergeStamped(prev.slots, incoming.slots, (s) => s.id, (s) => s.id);
  const enrollMap = mergeStamped(
    prev.slotEnrollments,
    incoming.slotEnrollments,
    enrollKey,
    (e) => e.slotId && e.studentId
  );
  const classEnrollMap = mergeStamped(
    prev.classEnrollments,
    incoming.classEnrollments,
    classEnrollKey,
    (e) => e.classId && e.studentId
  );
  rejectNewOverlaps(prev, slotMap, enrollMap, classEnrollMap);

  const sessionMap = new Map((prev.sessions || []).map((s) => [s.id, s]));
  for (const s of incoming.sessions || []) {
    if (s && s.id) sessionMap.set(s.id, s);
  }

  const attMap = new Map((prev.attendance || []).map((a) => [attnKey(a), a]));
  for (const a of incoming.attendance || []) {
    if (a && a.studentId && a.sessionId) attMap.set(attnKey(a), a);
  }

  const subMap = new Map();
  const addSub = (s) => {
    if (!s || !s.slotId || !s.date) return;
    const k = `${s.slotId}|${s.date}`;
    const cur = subMap.get(k);
    if (!cur || (s.updatedAt || 0) >= (cur.updatedAt || 0)) subMap.set(k, s);
  };
  (prev.substitutes || []).forEach(addSub);
  (incoming.substitutes || []).forEach(addSub);
  const substitutes = [...subMap.values()];

  const studentFaces = mergeStudentFaces(prev.studentFaces, incoming.studentFaces);

  const freeMap = new Map((prev.studentWeeklyFree || []).map((e) => [weeklyFreeKey(e), e]));
  for (const e of incoming.studentWeeklyFree || []) {
    if (e && e.studentId != null && e.dayOfWeek != null) {
      freeMap.set(weeklyFreeKey(e), e);
    }
  }
  const studentWeeklyFree = [...freeMap.values()];

  return {
    classes: [...classMap.values()],
    slots: [...slotMap.values()],
    slotEnrollments: [...enrollMap.values()],
    classEnrollments: [...classEnrollMap.values()],
    sessions: [...sessionMap.values()],
    attendance: [...attMap.values()],
    substitutes,
    studentFaces,
    studentWeeklyFree,
    catalogResetAt: prevResetAt,
    demoVersion: prev.demoVersion || 0,
  };
}

function mergeStudentFaces(prevFaces, incomingFaces) {
  const faceMap = new Map();
  const addFace = (f) => {
    if (!f || !f.studentId) return;
    const cur = faceMap.get(f.studentId);
    if (!cur || (f.updatedAt || 0) >= (cur.updatedAt || 0)) faceMap.set(f.studentId, f);
  };
  (prevFaces || []).forEach(addFace);
  (incomingFaces || []).forEach(addFace);
  return [...faceMap.values()];
}

/** Overwrite catalog/sessions; keep merging studentFaces so enrollments survive demo reload. */
function replaceCatalog(prev, incoming) {
  const n = normalizeLiveDoc(incoming);
  return {
    classes: n.classes,
    slots: n.slots,
    slotEnrollments: n.slotEnrollments,
    classEnrollments: n.classEnrollments,
    sessions: n.sessions,
    attendance: n.attendance,
    substitutes: n.substitutes,
    studentFaces: mergeStudentFaces(prev && prev.studentFaces, n.studentFaces),
    studentWeeklyFree: n.studentWeeklyFree,
    catalogResetAt: Math.max(Date.now(), ((prev && prev.catalogResetAt) || 0) + 1),
    demoVersion: n.demoVersion,
  };
}

function normalizeLiveDoc(o) {
  if (!o || typeof o !== "object") return emptyLive();
  return {
    classes: Array.isArray(o.classes) ? o.classes : [],
    slots: Array.isArray(o.slots) ? o.slots : [],
    slotEnrollments: Array.isArray(o.slotEnrollments) ? o.slotEnrollments : [],
    classEnrollments: Array.isArray(o.classEnrollments) ? o.classEnrollments : [],
    sessions: Array.isArray(o.sessions) ? o.sessions : [],
    attendance: Array.isArray(o.attendance) ? o.attendance : [],
    substitutes: Array.isArray(o.substitutes) ? o.substitutes : [],
    studentFaces: Array.isArray(o.studentFaces) ? o.studentFaces : [],
    studentWeeklyFree: Array.isArray(o.studentWeeklyFree) ? o.studentWeeklyFree : [],
    catalogResetAt: Number(o.catalogResetAt) || 0,
    demoVersion: Number(o.demoVersion) || 0,
    updatedAt: o.updatedAt || 0,
  };
}

module.exports = {
  emptyLive,
  mergeLive,
  replaceCatalog,
  normalizeLiveDoc,
};