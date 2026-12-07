const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const shipped = ["lib.js", "content.js", "background.js", "popup.js", "list.js", "welcome.js", "importui.js"];

test("permissions are exactly storage and the YouTube host", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["storage"]);
  assert.deepEqual(manifest.host_permissions, ["https://www.youtube.com/*"]);
  for (const key of ["optional_permissions", "optional_host_permissions", "externally_connectable", "web_accessible_resources", "content_security_policy"]) assert.equal(manifest[key], undefined, key);
});

test("one content script on YouTube at document_start, embeds excluded, isolated world", () => {
  assert.equal(manifest.content_scripts.length, 1);
  const cs = manifest.content_scripts[0];
  assert.deepEqual(cs.matches, ["https://www.youtube.com/*"]);
  assert.deepEqual(cs.exclude_matches, ["https://www.youtube.com/embed/*"]);
  assert.equal(cs.run_at, "document_start");
  assert.equal(cs.world, undefined);
  assert.equal(manifest.minimum_chrome_version, "120");
});

test("shipped JS makes no network requests and never reads YouTube's page data", () => {
  const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /ytInitialData/, /__data\b/, /\bworld\s*:\s*["']MAIN/, /["']MAIN["']/, /\bsendBeacon\b/, /\bWebSocket\b/, /\bEventSource\b/, /\beval\s*\(/, /new Function\b/, /chrome\.scripting/, /\.polymer\b|\.__dataHost|\binst\.data\b/, /innerHTML|outerHTML\s*=|insertAdjacentHTML|document\.write/];
  for (const file of shipped) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const re of banned) assert.ok(!re.test(text), `${file} contains ${re}`);
  }
});

const REVIEWS = "https://chromewebstore.google.com/detail/pcihlbcfalicbiclgcfndjhigpeffbcl/reviews";
const pages = fs.readdirSync(root).filter((f) => f.endsWith(".html"));

test("HTML pages load nothing from outside: every src/href/srcset/data/poster/action is local, except the one reviews link in list.html", () => {
  for (const file of pages) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const [, attr, ref] of text.matchAll(/\b(src|href|srcset|data|poster|action)="([^"]+)"/g)) {
      if (file === "list.html" && attr === "href" && ref === REVIEWS) continue;
      assert.ok(!/(^|[\s,])(https?:)?\/\//.test(ref), `${file} ${attr}="${ref}"`);
    }
  }
});

test("the only outside link is Rate Shoo in the list page footer: exact reviews URL, new tab, no opener", () => {
  const outside = [];
  for (const file of pages) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const [tag] of text.matchAll(/<a\b[^>]*>/g)) if (/href="(https?:)?\/\//.test(tag)) outside.push({ file, tag });
  }
  assert.equal(outside.length, 1, JSON.stringify(outside));
  const [{ file, tag }] = outside;
  assert.equal(file, "list.html");
  assert.equal(/href="([^"]+)"/.exec(tag)[1], REVIEWS);
  assert.match(tag, /target="_blank"/);
  assert.match(tag, /rel="noopener"/);
  assert.match(tag, /data-i18n="rateShoo"/);
  const list = fs.readFileSync(path.join(root, "list.html"), "utf8");
  const footer = /<footer\b[^>]*>([\s\S]*?)<\/footer>/.exec(list);
  assert.ok(footer && footer[1].includes(REVIEWS), "the link sits in <footer>");
  const links = [...footer[1].matchAll(/<a\b[^>]*>/g)].map(([a]) => a);
  assert.equal(links.length, 2, "footer: Report a problem · Rate Shoo");
  assert.match(links[0], /id="report"/);
  assert.match(links[0], /data-i18n="report"/);
  assert.match(links[0], /target="_blank"/);
  assert.match(links[0], /rel="noopener"/);
  assert.doesNotMatch(links[0], /href=/, "the report link gets its address from L.reportUrl, like the popup");
  assert.match(links[1], /data-i18n="rateShoo"/);
  assert.match(fs.readFileSync(path.join(root, "list.js"), "utf8"), /L\.reportUrl\(/);
  for (const file of ["list.js", "lib.js", "importui.js", "popup.js", "background.js", "content.js", "welcome.js"]) assert.ok(!fs.readFileSync(path.join(root, file), "utf8").includes("rateShoo"), `${file} must not show or trigger the rate link`);
});

test("version 0.1.1 in manifest.json, package.json and package-lock.json", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
  assert.equal(manifest.version, "0.1.1");
  assert.equal(pkg.version, manifest.version);
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages[""].version, manifest.version);
});

test("store name (en) is the one chosen for 0.1.1", () => {
  const en = JSON.parse(fs.readFileSync(path.join(root, "_locales/en/messages.json"), "utf8"));
  assert.equal(en.extName.message, "Shoo for YouTube: Block Channels & Filter by Title Keywords");
  assert.equal(en.extNameShort.message, "Shoo for YouTube: Block Channels");
});
