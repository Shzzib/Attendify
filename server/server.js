#!/usr/bin/env node
/**
 * Serves static Attendify files + shared catalog/sessions/attendance for phone ↔ laptop sync.
 * Sync state persisted in MongoDB (see MONGODB_URI).
 * Local dev: HTTPS on PORT (8080) for camera on Wi‑Fi. Render: HTTP (TLS at edge).
 */
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
require("dotenv").config({ path: path.join(ROOT, ".env") });

const express = require("express");
const http = require("http");
const https = require("https");
const { mergeLive, replaceCatalog } = require("./lib/liveMerge");
const liveStore = require("./lib/liveStore");
const auth = require("./lib/auth");
const access = require("./lib/access");
const { buildDemoData } = require("./lib/demoData");
const { ensureDevCerts, lanAddresses } = require("./lib/ensureDevCerts");

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC_DIR = path.join(ROOT, "public");
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const ON_RENDER = process.env.RENDER === "true";

const app = express();
if (ON_RENDER) app.set("trust proxy", 1);

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", CORS_ORIGIN);
  res.setHeader("Access-Control-Allow-Methods", "GET, PUT, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "10mb" }));

const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const signedIn = auth.requireRole();
const adminOnly = auth.requireRole("admin");
const studentOnly = auth.requireRole("student");

/* ---------- Accounts ---------- */
app.post("/api/auth/login", route(async (req, res) => {
  const { username, password } = req.body || {};
  res.json(await auth.login(username, password, req.ip));
}));
app.post("/api/auth/logout", signedIn, route(async (req, res) => {
  await auth.logout(req.sessionId);
  res.json({ ok: true });
}));
app.get("/api/auth/me", signedIn, (req, res) => res.json({ user: req.user }));

app.get("/api/users", adminOnly, route(async (req, res) => {
  const users = await auth.listUsers();
  res.json({ users: req.query.role ? users.filter((u) => u.role === req.query.role) : users });
}));
app.post("/api/users", adminOnly, route(async (req, res) => {
  const body = req.body || {};
  const users = await auth.createUsers(body.users || [body], { migrate: body.migrate === true });
  res.status(201).json({ users });
}));
app.post("/api/users/demo", adminOnly, route(async (req, res) => {
  await auth.ensureDemoUsers(buildDemoData().users);
  res.json({ users: await auth.listUsers() });
}));
app.delete("/api/users/:id", adminOnly, route(async (req, res) => {
  await queueWrite(async () => {
    const user = (await auth.listUsers()).find((u) => u.id === req.params.id);
    if (!user) throw new auth.HttpError(404, "User not found");
    const data = await liveStore.readLive();
    if (user.role === "teacher" && data.slots.some((s) => !s.removed && s.teacherId === user.id)) {
      throw new auth.HttpError(409, "Reassign or remove this teacher's periods before deleting the account.");
    }
    await auth.removeUser(user.id);
    await liveStore.writeLive(access.withoutUser(data, user));
  });
  res.json({ ok: true });
}));

/* ---------- Shared data ---------- */
// Serialize writes so a concurrent merge cannot undo a catalog replacement.
let writeQueue = Promise.resolve();
function queueWrite(fn) {
  const run = writeQueue.then(fn);
  writeQueue = run.catch(() => {});
  return run;
}

async function viewResponse(req, data) {
  const view = access.viewFor(req.user, data);
  const usersVersion = auth.usersVersion();
  const out = { ...view, usersVersion };
  // Admins get the full list only when it changed. Other roles depend on enrollments too.
  if (req.user.role !== "admin" || req.query.users !== usersVersion) {
    out.users = access.usersFor(req.user, await auth.listUsers(), view);
  }
  return out;
}

app.get("/api/demo-sync", signedIn, route(async (req, res) => {
  res.json(await viewResponse(req, await liveStore.readLive()));
}));

const handleSyncWrite = route(async (req, res) => {
  const incoming = req.body || {};
  const saved = await queueWrite(async () => {
    const prev = await liveStore.readLive();
    const replacing = req.user.role === "admin" && incoming.replaceCatalog;
    const allowed = replacing ? incoming : access.allowedWrite(req.user, prev, incoming);
    if (req.user.role !== "admin" && !Object.values(allowed).some((v) => Array.isArray(v) && v.length)) return prev;
    const merged = replacing ? replaceCatalog(prev, allowed) : mergeLive(prev, allowed);
    await liveStore.writeLive(merged);
    return { ...merged, updatedAt: Date.now() };
  });
  res.json({ ok: true, ...(await viewResponse(req, saved)) });
});

/* ---------- Student check-in ---------- */
app.post("/api/checkin/qr", studentOnly, route(async (req, res) => {
  res.json(access.verifyQr(req.user, await liveStore.readLive(), req.body || {}));
}));
app.post("/api/checkin/code", studentOnly, route(async (req, res) => {
  const body = req.body || {};
  const key = `code|${req.user.id}|${body.sessionId}`;
  auth.checkLimit(key, 8);
  const ok = access.verifyCode(req.user, await liveStore.readLive(), body);
  if (!ok) auth.fail(key);
  res.json({ ok });
}));
app.post("/api/checkin/attend", studentOnly, route(async (req, res) => {
  const record = await queueWrite(async () => {
    const prev = await liveStore.readLive();
    const rec = access.checkInRecord(req.user, prev, req.body || {});
    await liveStore.writeLive(mergeLive(prev, { attendance: [rec], catalogResetAt: prev.catalogResetAt }));
    return rec;
  });
  res.json({ record });
}));

// Fetches a shared Google Sheet or Doc for bulk user import. Only Google export URLs are built here.
app.get("/api/google-import", adminOnly, async (req, res) => {
  const { kind, id } = req.query;
  if (typeof id !== "string" || !/^(e\/)?[\w-]{10,200}$/.test(id)) return res.status(400).json({ error: "Invalid link" });
  let url;
  if (kind === "sheet") url = id.startsWith("e/") ? `https://docs.google.com/spreadsheets/d/${id}/pub?output=xlsx` : `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`;
  else if (kind === "doc") url = `https://docs.google.com/document/d/${id}/export?format=docx`;
  else if (kind === "drive") url = `https://drive.google.com/uc?export=download&id=${id}`;
  else return res.status(400).json({ error: "Invalid link" });
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    const type = r.headers.get("content-type") || "";
    if (!r.ok || type.includes("text/html")) return res.status(403).json({ error: "Not shared" });
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 20e6) return res.status(413).json({ error: "File too large" });
    res.setHeader("Content-Type", "application/octet-stream");
    res.send(buf);
  } catch (e) {
    res.status(502).json({ error: "Could not reach Google" });
  }
});

app.put("/api/demo-sync", signedIn, handleSyncWrite);
app.post("/api/demo-sync", signedIn, handleSyncWrite);
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));
app.use("/api", (err, req, res, next) => {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server." });
});

// Pages served from here use this server's API. sync-config.js on disk is for static hosting.
app.get("/js/sync-config.js", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.type("application/javascript").send('window.ATTENDIFY_SYNC_BASE = "";\n');
});

// Only the front-end folder is public.
app.use(express.static(PUBLIC_DIR));

function printStartupLogs(scheme) {
  const base = `${scheme}://127.0.0.1:${PORT}`;
  console.log(`Attendify  ${base}/login.html`);
  console.log(`Sync API    ${base}/api/demo-sync`);
  const lan = lanAddresses();
  if (lan.length) {
    console.log("");
    console.log("Phone (same Wi‑Fi):");
    lan.forEach((ip) => {
      console.log(`  ${scheme}://${ip}:${PORT}/login.html`);
    });
  }
  if (scheme === "https") {
    console.log("");
    console.log(
      "First visit on each device: accept the certificate warning (Advanced → proceed), then allow camera."
    );
  }
  console.log("");
}

async function main() {
  await liveStore.connect({ rootDir: ROOT });
  const { users, ...catalog } = buildDemoData();
  await auth.bootstrap(users);
  const current = await liveStore.readLive();
  if (!current.updatedAt) await liveStore.writeLive(replaceCatalog(current, catalog));

  if (ON_RENDER) {
    http.createServer(app).listen(PORT, "0.0.0.0", () => {
      printStartupLogs("http");
    });
    return;
  }

  let tls;
  try {
    tls = ensureDevCerts(ROOT);
  } catch (e) {
    console.error(e.message || e);
    process.exit(1);
  }

  https.createServer({ key: tls.key, cert: tls.cert }, app).listen(PORT, "0.0.0.0", () => {
    printStartupLogs("https");
  });
}

main().catch((e) => {
  console.error("Failed to start server:", e.message || e);
  process.exit(1);
});

process.on("SIGINT", () => {
  liveStore.close().finally(() => process.exit(0));
});
process.on("SIGTERM", () => {
  liveStore.close().finally(() => process.exit(0));
});