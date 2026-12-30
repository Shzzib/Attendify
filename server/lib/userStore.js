/** MongoDB storage for accounts and sign-in sessions. */
const liveStore = require("./liveStore");

let users = null;
let sessions = null;

async function init() {
  const db = liveStore.getDb();
  users = db.collection("users");
  sessions = db.collection("auth_sessions");
  await users.createIndex({ usernameKey: 1 }, { unique: true });
  await users.createIndex({ role: 1 });
  await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await sessions.createIndex({ userId: 1 });
}

const listUsers = () => users.find({}).sort({ createdAt: 1, _id: 1 }).toArray();
const findUser = (id) => users.findOne({ _id: id });
const findByUsername = (key) => users.findOne({ usernameKey: key });

async function insertUsers(docs) {
  if (!docs.length) return;
  try {
    await users.insertMany(docs, { ordered: true });
  } catch (e) {
    if (e.code === 11000) {
      // Undo the partial batch so an import is all or nothing.
      await users.deleteMany({ _id: { $in: docs.map((d) => d._id) }, batch: docs[0].batch });
    }
    throw e;
  }
}

const setPassword = (id, passwordHash) => users.updateOne({ _id: id }, { $set: { passwordHash } });
const deleteUser = async (id) => (await users.deleteOne({ _id: id })).deletedCount > 0;

const createSession = (doc) => sessions.insertOne(doc);
const findSession = (id) => sessions.findOne({ _id: id, expiresAt: { $gt: new Date() } });
const deleteSession = (id) => sessions.deleteOne({ _id: id });
const deleteUserSessions = (userId) => sessions.deleteMany({ userId });

module.exports = {
  init, listUsers, findUser, findByUsername, insertUsers, setPassword, deleteUser,
  createSession, findSession, deleteSession, deleteUserSessions,
};
