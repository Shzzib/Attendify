const fs = require("fs");
const path = require("path");
const vm = require("vm");

/** Reuses the demo generator in app.js so the server and browser agree on IDs. */
function buildDemoData() {
  const src = fs.readFileSync(path.join(__dirname, "..", "..", "public", "js", "app.js"), "utf8");
  const ctx = vm.createContext({ ATTENDIFY_HEADLESS: true, console });
  vm.runInContext(src + "\n;globalThis.demo = buildDemoDataset();", ctx);
  return JSON.parse(JSON.stringify(ctx.demo));
}

module.exports = { buildDemoData };
