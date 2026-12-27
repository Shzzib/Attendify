#!/usr/bin/env node
/**
 * Serves static Attendify files + shared catalog/sessions/attendance for phone ↔ laptop sync.
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;
const LIVE_FILE = path.join(ROOT, "attendify_live.json");
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function emptyLive() {
  return {
    classes: [],
    slots: [],
    slotEnrollments: [],
    classEnrollments: [],
    sessions: [],
    attendance: [],
    updatedAt: 0,
  };
}

function readLive() {
  try {
    const raw = fs.readFileSync(LIVE_FILE, "utf8");
    const o = JSON.parse(raw);
    return {
      classes: Array.isArray(o.classes) ? o.classes : [],
      slots: Array.isArray(o.slots) ? o.slots : [],
      slotEnrollments: Array.isArray(o.slotEnrollments) ? o.slotEnrollments : [],
      classEnrollments: Array.isArray(o.classEnrollments) ? o.classEnrollments : [],
      sessions: Array.isArray(o.sessions) ? o.sessions : [],
      attendance: Array.isArray(o.attendance) ? o.attendance : [],
      updatedAt: o.updatedAt || 0,
    };
  } catch {
    return emptyLive();
  }
}

function writeLive(data) {
  fs.writeFileSync(
    LIVE_FILE,
    JSON.stringify({ ...data, updatedAt: Date.now() }, null, 0)
  );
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

function mergeLive(prev, incoming) {
  const classMap = new Map((prev.classes || []).map((c) => [c.id, c]));
  for (const c of incoming.classes || []) {
    if (c && c.id) classMap.set(c.id, c);
  }

  const slotMap = new Map((prev.slots || []).map((s) => [s.id, s]));
  for (const s of incoming.slots || []) {
    if (s && s.id) slotMap.set(s.id, s);
  }

  const enrollMap = new Map((prev.slotEnrollments || []).map((e) => [enrollKey(e), e]));
  for (const e of incoming.slotEnrollments || []) {
    if (e && e.slotId && e.studentId) enrollMap.set(enrollKey(e), e);
  }

  const classEnrollMap = new Map(
    (prev.classEnrollments || []).map((e) => [classEnrollKey(e), e])
  );
  for (const e of incoming.classEnrollments || []) {
    if (e && e.classId && e.studentId) classEnrollMap.set(classEnrollKey(e), e);
  }

  const sessionMap = new Map(prev.sessions.map((s) => [s.id, s]));
  for (const s of incoming.sessions || []) {
    if (s && s.id) sessionMap.set(s.id, s);
  }

  const attMap = new Map(prev.attendance.map((a) => [attnKey(a), a]));
  for (const a of incoming.attendance || []) {
    if (a && a.studentId && a.sessionId) attMap.set(attnKey(a), a);
  }

  return {
    classes: [...classMap.values()],
    slots: [...slotMap.values()],
    slotEnrollments: [...enrollMap.values()],
    classEnrollments: [...classEnrollMap.values()],
    sessions: [...sessionMap.values()],
    attendance: [...attMap.values()],
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", CORS_ORIGIN);
  res.setHeader("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  setCors(res);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(req.url.split("?")[0]);
  if (urlPath === "/") urlPath = "/index.html";
  const filePath = path.normalize(path.join(ROOT, urlPath));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith("/api/demo-sync")) {
    if (req.method === "OPTIONS") {
      setCors(res);
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === "GET") {
      return sendJson(res, 200, readLive());
    }
    if (req.method === "PUT" || req.method === "POST") {
      try {
        const raw = await readBody(req);
        const incoming = JSON.parse(raw || "{}");
        const merged = mergeLive(readLive(), incoming);
        writeLive(merged);
        return sendJson(res, 200, { ok: true, ...merged, updatedAt: Date.now() });
      } catch (e) {
        return sendJson(res, 400, { ok: false, error: String(e.message || e) });
      }
    }
    res.writeHead(405);
    res.end();
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    res.end();
    return;
  }
  serveStatic(req, res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Attendify server http://127.0.0.1:${PORT}`);
  console.log(`Shared sync: GET/PUT http://127.0.0.1:${PORT}/api/demo-sync`);
});