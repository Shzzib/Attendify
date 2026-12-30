const crypto = require("crypto");
const { promisify } = require("util");
const store = require("./userStore");

const scrypt = promisify(crypto.scrypt);
const SESSION_MS = 12 * 60 * 60 * 1000;
const COST = 16384;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64, { N: COST });
  return `scrypt$${COST}$${salt.toString("base64")}$${key.toString("base64")}`;
}

async function verifyPassword(password, stored) {
  const [kind, cost, salt, key] = String(stored || "").split("$");
  if (kind !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  const actual = await scrypt(password, Buffer.from(salt, "base64"), expected.length, { N: Number(cost) });
  return crypto.timingSafeEqual(actual, expected);
}

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const text = (v, max = 120) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");

function publicUser(u) {
  const out = { id: u._id, name: u.name, email: u.username, role: u.role };
  if (u.role === "student") Object.assign(out, { roll: u.roll || "", branch: u.branch || "" });
  if (u.role === "teacher") out.subject = u.subject || "";
  return out;
}

/* Accounts are read on every sync poll, so keep them in memory. */
let cache = null;
let version = 0;
async function allUsers() {
  if (!cache) {
    const seen = version;
    const list = await store.listUsers();
    if (seen !== version) return allUsers();
    cache = list;
  }
  return cache;
}
const invalidate = () => { cache = null; version++; };
const usersVersion = () => `${BOOT}-${version}`;
const BOOT = crypto.randomBytes(4).toString("hex");

function normalize(input) {
  const u = input || {};
  const name = text(u.name);
  const username = text(u.email || u.username);
  const password = typeof u.password === "string" ? u.password : "";
  if (!name || !username) throw new HttpError(400, "Fill name and username");
  if (!password || password.length > 200) throw new HttpError(400, `Enter a valid password for ${username}`);
  if (u.role !== "student" && u.role !== "teacher") throw new HttpError(400, "Role must be student or teacher");
  const doc = { name, username, usernameKey: username.toLowerCase(), role: u.role };
  if (u.role === "student") Object.assign(doc, { roll: text(u.roll), branch: text(u.branch) });
  else doc.subject = text(u.subject);
  return { doc, password, wantedId: typeof u.id === "string" && /^u-[\w-]{1,60}$/.test(u.id) ? u.id : null };
}

async function insertDocs(items) {
  const batch = crypto.randomBytes(6).toString("hex");
  const now = Date.now();
  const docs = [];
  for (let i = 0; i < items.length; i += 8) {
    docs.push(...(await Promise.all(items.slice(i, i + 8).map(async (it, j) => ({
      _id: it.id || "u-" + crypto.randomBytes(8).toString("hex"),
      ...it.doc,
      passwordHash: await hashPassword(it.password),
      createdAt: new Date(now + i + j),
      batch,
    })))));
  }
  try {
    await store.insertUsers(docs);
  } catch (e) {
    if (e.code === 11000) throw new HttpError(409, "That username is already taken");
    throw e;
  } finally {
    invalidate();
  }
  return docs;
}

/** Creates accounts. With `migrate`, keeps old IDs and skips accounts that already exist. */
async function createUsers(list, { migrate = false } = {}) {
  if (!Array.isArray(list) || !list.length) throw new HttpError(400, "No users provided");
  if (list.length > 1000) throw new HttpError(400, "Add at most 1000 users at a time");
  const existing = await allUsers();
  const taken = new Set(existing.map((u) => u.usernameKey));
  const ids = new Set(existing.map((u) => u._id));
  const items = [];
  for (const raw of list) {
    let n;
    try { n = normalize(raw); } catch (e) { if (migrate) continue; throw e; }
    if (taken.has(n.doc.usernameKey) || (migrate && ids.has(n.wantedId))) {
      if (migrate) continue;
      throw new HttpError(409, `The username "${n.doc.username}" is already taken`);
    }
    taken.add(n.doc.usernameKey);
    const id = migrate ? n.wantedId : null;
    if (id) ids.add(id);
    items.push({ ...n, id });
  }
  return (await insertDocs(items)).map(publicUser);
}

async function ensureDemoUsers(demoUsers) {
  const existing = await allUsers();
  const taken = new Set(existing.map((u) => u.usernameKey));
  const ids = new Set(existing.map((u) => u._id));
  const items = demoUsers
    .map((u) => ({ ...normalize({ ...u, password: "pass" }), id: u.id }))
    .filter((it) => !ids.has(it.id) && !taken.has(it.doc.usernameKey));
  await insertDocs(items);
}

async function bootstrap(demoUsers) {
  await store.init();
  const configured = process.env.ADMIN_PASSWORD;
  const admin = (await allUsers()).find((u) => u.role === "admin");
  if (!admin) {
    await insertDocs([{ id: "u-admin", doc: { name: "Admin", username: "admin", usernameKey: "admin", role: "admin" }, password: configured || "admin" }]);
    await ensureDemoUsers(demoUsers);
    console.log(`Created the admin account and ${demoUsers.length} demo accounts in MongoDB.`);
  } else if (configured && !(await verifyPassword(configured, admin.passwordHash))) {
    await store.setPassword(admin._id, await hashPassword(configured));
    await store.deleteUserSessions(admin._id);
    invalidate();
    console.log("Updated the admin password from ADMIN_PASSWORD.");
  }
  if (!configured) console.log("Tip: set ADMIN_PASSWORD in .env to replace the default admin password.");
}

/* Simple in-memory limiter for repeated failures. */
const failures = new Map();
function checkLimit(key, max) {
  const f = failures.get(key);
  if (f && f.until > Date.now() && f.count >= max) throw new HttpError(429, "Too many attempts. Wait a few minutes and try again.");
}
function fail(key, windowMs = 5 * 60 * 1000) {
  if (failures.size > 5000) for (const [k, f] of failures) if (f.until < Date.now()) failures.delete(k);
  const f = failures.get(key);
  if (f && f.until > Date.now()) f.count++;
  else failures.set(key, { count: 1, until: Date.now() + windowMs });
}

let dummyHash = null;
async function login(username, password, ip) {
  const key = text(username).toLowerCase();
  const limitKey = `login|${ip}|${key}`;
  checkLimit(limitKey, 10);
  checkLimit(`ip|${ip}`, 100);
  const user = key ? await store.findByUsername(key) : null;
  dummyHash = dummyHash || (await hashPassword(crypto.randomBytes(8).toString("hex")));
  const ok = await verifyPassword(typeof password === "string" ? password.slice(0, 200) : "", user ? user.passwordHash : dummyHash);
  if (!user || !ok) {
    fail(limitKey);
    fail(`ip|${ip}`);
    throw new HttpError(401, "That username or password is incorrect.");
  }
  failures.delete(limitKey);
  const token = crypto.randomBytes(32).toString("base64url");
  await store.createSession({ _id: sha256(token), userId: user._id, createdAt: new Date(), expiresAt: new Date(Date.now() + SESSION_MS) });
  return { token, user: publicUser(user) };
}

const tokenOf = (req) => {
  const m = /^Bearer ([\w-]{20,100})$/.exec(req.get("authorization") || "");
  return m ? sha256(m[1]) : null;
};

function requireRole(...roles) {
  return async (req, res, next) => {
    try {
      const id = tokenOf(req);
      const session = id && (await store.findSession(id));
      const user = session && (await allUsers()).find((u) => u._id === session.userId);
      if (!user) return res.status(401).json({ error: "Please sign in again." });
      if (roles.length && !roles.includes(user.role)) return res.status(403).json({ error: "You don't have permission to do that." });
      req.user = publicUser(user);
      req.sessionId = id;
      next();
    } catch (e) {
      next(e);
    }
  };
}

async function removeUser(id) {
  const user = await store.findUser(id);
  if (!user) throw new HttpError(404, "User not found");
  if (user.role === "admin") throw new HttpError(400, "The admin account can't be deleted");
  await store.deleteUser(id);
  await store.deleteUserSessions(id);
  invalidate();
  return publicUser(user);
}

module.exports = {
  HttpError, bootstrap, ensureDemoUsers, createUsers, removeUser, login, requireRole,
  logout: (id) => store.deleteSession(id),
  listUsers: async () => (await allUsers()).map(publicUser),
  usersVersion, checkLimit, fail,
};
