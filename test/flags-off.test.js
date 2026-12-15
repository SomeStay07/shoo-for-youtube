const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib.js");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const onYouTube = [...new Set(manifest.content_scripts.flatMap((c) => c.js || []))];
const footprint = () => import(path.join(root, "tests/e2e/flag-footprint.mjs"));

function observersInCode(text) {
  const out = { MutationObserver: 0, ResizeObserver: 0, IntersectionObserver: 0 };
  for (const [, kind] of text.matchAll(/new\s+(MutationObserver|ResizeObserver|IntersectionObserver)\s*\(/g)) out[kind]++;
  return out;
}

test("every FEATURES flag has a footprint entry: the UI selectors and observers it adds when on", async () => {
  const { FOOTPRINT } = await footprint();
  assert.deepEqual(Object.keys(FOOTPRINT).sort(), Object.keys(L.FEATURES).sort());
  for (const [flag, f] of Object.entries(FOOTPRINT)) {
    assert.ok(Array.isArray(f.ui) && f.ui.every((s) => typeof s === "string" && s.trim()), `${flag}.ui`);
    assert.deepEqual(Object.keys(f.observers).sort(), ["IntersectionObserver", "MutationObserver", "ResizeObserver"], `${flag}.observers`);
  }
});

const total = (base, fp, code) => {
  const want = { ...base };
  for (const f of Object.values(fp)) for (const [k, n] of Object.entries(f.observers)) want[k] += n;
  return [code, want];
};

test("observers in the content scripts = the base set + what each flag declares, so a feature can't add one unseen", async () => {
  const { BASE_OBSERVERS, FOOTPRINT } = await footprint();
  const code = { MutationObserver: 0, ResizeObserver: 0, IntersectionObserver: 0 };
  for (const file of onYouTube) for (const [k, n] of Object.entries(observersInCode(fs.readFileSync(path.join(root, file), "utf8")))) code[k] += n;
  const [got, want] = total(BASE_OBSERVERS, FOOTPRINT, code);
  assert.deepEqual(got, want);
});

test("expectedObservers: base with every flag off, plus the declared footprint of each flag that is on", async () => {
  const { expectedObservers, BASE_OBSERVERS, FOOTPRINT } = await footprint();
  assert.deepEqual(expectedObservers(Object.fromEntries(Object.keys(L.FEATURES).map((f) => [f, false]))), BASE_OBSERVERS);
  const want = { ...BASE_OBSERVERS };
  for (const [flag, on] of Object.entries(L.FEATURES)) if (on) for (const [k, n] of Object.entries(FOOTPRINT[flag].observers)) want[k] += n;
  assert.deepEqual(expectedObservers(L.FEATURES), want);
  const red = "const comments = new MutationObserver(timed(() => {}));";
  assert.equal(observersInCode(red).MutationObserver, 1, "a new observer in code is counted");
});

test("the flags-off fixture run is part of the fast e2e gate", () => {
  assert.match(fs.readFileSync(path.join(root, "scripts/run-e2e.mjs"), "utf8"), /\["flags-off", "T7"\]/);
});
