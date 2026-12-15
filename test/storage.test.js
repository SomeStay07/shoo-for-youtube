const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");

const listBytes = (list) => Buffer.byteLength(JSON.stringify(list));
const uc = (i) => "UC" + String(i).padStart(22, "x").slice(-22);
function bigList(n, words) {
  const channels = [];
  for (let i = 0; i < n; i++) {
    const e = { added: 1763200000000 + i, source: i % 3 ? "card" : "import" };
    if (i % 2) e.handle = `@SomeLongChannelHandle${i}`;
    if (i % 3 === 0) e.id = uc(i);
    e.name = `Some Channel Name ${i} – Official`;
    channels.push(e);
  }
  return { v: 1, channels, words: Array.from({ length: words }, (_, i) => `keyword number ${i}`) };
}

test("5,000 channels + 500 words stay under 1 MB", () => {
  const bytes = listBytes(bigList(5000, 500));
  assert.ok(bytes < 1024 * 1024, `${bytes} bytes`);
});

test("500 channels + 50 words are at most 100 KB", () => {
  const bytes = listBytes(bigList(500, 50));
  assert.ok(bytes <= 100 * 1024, `${bytes} bytes`);
});

const COMPILE_BUDGET_MS = 50;
const COMPILE_FAIL_MS = 150;
test(`compiling a 5,000 + 500 list: best of 3 under ${COMPILE_FAIL_MS} ms (budget ${COMPILE_BUDGET_MS} ms, reported) and matching stays cheap`, (t) => {
  const list = bigList(5000, 500);
  const tries = [];
  let m;
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    m = L.compile(list);
    tries.push(performance.now() - t0);
  }
  const compileMs = Math.min(...tries);
  t.diagnostic(`compile best of 3: ${compileMs.toFixed(1)} ms (budget ${COMPILE_BUDGET_MS} ms${compileMs > COMPILE_BUDGET_MS ? ", OVER BUDGET" : ""}; fails over ${COMPILE_FAIL_MS} ms) · tries ${tries.map((x) => x.toFixed(1)).join(", ")}`);
  assert.ok(compileMs < COMPILE_FAIL_MS, `compile best of 3: ${compileMs.toFixed(1)} ms`);
  const t1 = performance.now();
  for (let i = 0; i < 1000; i++) L.cardVerdict(m, { links: [{ handle: `@nobody${i}` }], nameText: `Nobody ${i}`, title: `A perfectly ordinary video title ${i}` });
  const perCard = (performance.now() - t1) / 1000;
  assert.ok(perCard < 0.5, `${perCard.toFixed(3)} ms per card`);
});

test("dismissRate writes rateDismissed only from extension pages and leaves list untouched", async () => {
  const { loadBackground } = require("./background-harness.js");
  const initial = { v: 1, channels: [{ handle: "@a", name: "A", added: 1, source: "card" }], words: ["x"], allow: [] };
  const bg = loadBackground({ list: initial });
  const fromYt = await bg.send({ type: "dismissRate" }, { id: "shoo-test", url: "https://www.youtube.com/results" });
  assert.equal(fromYt, undefined);
  assert.equal(bg.store.rateDismissed, undefined);
  const fromList = await bg.send({ type: "dismissRate" });
  assert.equal(fromList, true);
  assert.equal(bg.store.rateDismissed, true);
  assert.deepEqual(bg.store.list, initial);
});
