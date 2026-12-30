const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawnSync } = require("child_process");

function lanAddresses() {
  try {
    const out = [];
    const ifs = os.networkInterfaces();
    for (const name of Object.keys(ifs)) {
      for (const info of ifs[name] || []) {
        if (info.family === "IPv4" && !info.internal) out.push(info.address);
      }
    }
    return [...new Set(out)];
  } catch {
    return [];
  }
}

function certPaths(rootDir) {
  const keyPath =
    process.env.SSL_KEY_PATH || path.join(rootDir, "certs", "key.pem");
  const certPath =
    process.env.SSL_CERT_PATH || path.join(rootDir, "certs", "cert.pem");
  return { keyPath, certPath };
}

function readCertSan(certPath) {
  const r = spawnSync(
    "openssl",
    ["x509", "-in", certPath, "-noout", "-ext", "subjectAltName"],
    { encoding: "utf8" }
  );
  if (r.status !== 0) return "";
  return r.stdout || "";
}

function sanCoversRequired(sanText, requiredIps) {
  const san = sanText.toLowerCase();
  if (!san.includes("dns:localhost")) return false;
  if (!san.includes("ip:127.0.0.1")) return false;
  for (const ip of requiredIps) {
    if (!san.includes(`ip:${ip.toLowerCase()}`)) return false;
  }
  return true;
}

function generateCerts(rootDir, lanIps) {
  const { keyPath, certPath } = certPaths(rootDir);
  fs.mkdirSync(path.dirname(keyPath), { recursive: true });

  let san = "DNS:localhost,IP:127.0.0.1";
  for (const ip of lanIps) {
    san += `,IP:${ip}`;
  }

  const r = spawnSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-keyout",
      keyPath,
      "-out",
      certPath,
      "-days",
      "365",
      "-nodes",
      "-subj",
      "/CN=Attendify Local Dev",
      "-addext",
      `subjectAltName=${san}`,
    ],
    { encoding: "utf8" }
  );

  if (r.status !== 0) {
    const msg = (r.stderr || r.stdout || "openssl failed").trim();
    if (msg.includes("openssl: command not found") || r.error?.code === "ENOENT") {
      throw new Error(
        "openssl not found. Install Xcode Command Line Tools (macOS: xcode-select --install) then restart npm start."
      );
    }
    throw new Error(msg);
  }

  console.log(`Generated dev TLS certificate (SAN: ${san})`);
  return { keyPath, certPath };
}

/**
 * Ensure self-signed certs exist for local HTTPS on LAN + localhost.
 * @param {string} rootDir
 * @param {{ force?: boolean }} opts
 */
function ensureDevCerts(rootDir, opts = {}) {
  const { keyPath, certPath } = certPaths(rootDir);
  const lanIps = lanAddresses();
  const requiredLan = lanIps;

  if (!opts.force && fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    const sanText = readCertSan(certPath);
    if (sanCoversRequired(sanText, requiredLan)) {
      return {
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath),
        keyPath,
        certPath,
      };
    }
    console.log("Regenerating TLS certificate (Wi‑Fi IP changed or SAN outdated).");
  }

  generateCerts(rootDir, lanIps);
  return {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
    keyPath,
    certPath,
  };
}

module.exports = {
  ensureDevCerts,
  lanAddresses,
};