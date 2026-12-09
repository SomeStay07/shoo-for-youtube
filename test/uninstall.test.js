const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib.js");
const { loadBackground, EXT } = require("./background-harness.js");

const plain = (v) => JSON.parse(JSON.stringify(v));
const BYE = "https://somestay07.github.io/errand-for-youtube/shoo/bye/";

test("BYE_URL is the Shoo bye page on the project site: https, the same for everyone, nothing about the user in it", () => {
  assert.equal(L.BYE_URL, BYE);
  const u = new URL(L.BYE_URL);
  assert.equal(u.protocol, "https:");
  assert.equal(u.search, "");
  assert.equal(u.hash, "");
});

test("onInstalled sets the uninstall page for every reason; only a fresh install opens the welcome page", async () => {
  for (const reason of ["install", "update", "chrome_update", "shared_module_update"]) {
    const bg = loadBackground();
    bg.hooks.installed({ reason });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(bg.calls.uninstallUrls, [BYE], reason);
    assert.deepEqual(plain(bg.calls.tabs), reason === "install" ? [{ url: `${EXT}welcome.html` }] : [], reason);
  }
});

test("a refused setUninstallURL never surfaces as an error and the welcome page still opens", async () => {
  const seen = [];
  const onRejection = (e) => seen.push(e);
  process.on("unhandledRejection", onRejection);
  try {
    const bg = loadBackground({ uninstall: () => Promise.reject(new Error("refused")) });
    assert.doesNotThrow(() => bg.hooks.installed({ reason: "install" }));
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(plain(bg.calls.tabs), [{ url: `${EXT}welcome.html` }]);
  } finally {
    process.off("unhandledRejection", onRejection);
  }
  assert.deepEqual(seen, []);
});

test("in background.js the setUninstallURL call sits in onInstalled, outside the install branch", () => {
  const text = fs.readFileSync(path.join(__dirname, "..", "background.js"), "utf8");
  const listener = /^chrome\.runtime\.onInstalled\.addListener\(\(details\) => \{\n([\s\S]*?)\n\}\);$/m.exec(text);
  assert.ok(listener, "onInstalled listener");
  const lines = listener[1].split("\n");
  assert.ok(lines.includes("  chrome.runtime.setUninstallURL(L.BYE_URL).catch(() => {});"), listener[1]);
  assert.ok(lines.includes('  if (details.reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });'), "the install branch is one statement");
  assert.equal(text.match(/setUninstallURL/g).length, 1);
});
