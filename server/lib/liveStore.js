const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");
const { emptyLive, normalizeLiveDoc } = require("./liveMerge");

const LIVE_DOC_ID = "default";
const COLLECTION = "live_state";

let client = null;
let collection = null;
let database = null;
let bootstrapDone = false;

function liveFilePath(rootDir) {
  return path.join(rootDir, "attendify_live.json");
}

function readLiveFromFile(filePath) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return normalizeLiveDoc(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function connect({ rootDir } = {}) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error(
      "MONGODB_URI is not set. Copy .env.example to .env and add your MongoDB Atlas connection string."
    );
    process.exit(1);
  }

  client = new MongoClient(uri);
  await client.connect();
  const dbName = process.env.MONGODB_DB || "attendify";
  const db = client.db(dbName);
  database = db;
  collection = db.collection(COLLECTION);

  if (!bootstrapDone && rootDir) {
    bootstrapDone = true;
    const existing = await collection.findOne({ _id: LIVE_DOC_ID });
    if (!existing) {
      const fromFile = readLiveFromFile(liveFilePath(rootDir));
      if (fromFile) {
        const payload = { _id: LIVE_DOC_ID, ...fromFile, updatedAt: Date.now() };
        await collection.replaceOne({ _id: LIVE_DOC_ID }, payload, { upsert: true });
        console.log("Imported sync state from attendify_live.json into MongoDB.");
      }
    }
  }
}

async function readLive() {
  if (!collection) throw new Error("MongoDB not connected");
  const doc = await collection.findOne({ _id: LIVE_DOC_ID });
  if (!doc) return emptyLive();
  return normalizeLiveDoc(doc);
}

async function writeLive(data) {
  if (!collection) throw new Error("MongoDB not connected");
  const { updatedAt: _drop, ...rest } = data || {};
  const payload = {
    _id: LIVE_DOC_ID,
    ...rest,
    updatedAt: Date.now(),
  };
  await collection.replaceOne({ _id: LIVE_DOC_ID }, payload, { upsert: true });
}

async function close() {
  if (client) {
    await client.close();
    client = null;
    collection = null;
  }
}

function getDb() {
  if (!database) throw new Error("MongoDB not connected");
  return database;
}

module.exports = {
  getDb,
  connect,
  readLive,
  writeLive,
  close,
};