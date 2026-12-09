const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const measure = () => import(path.join(root, "tests/e2e/measure.mjs"));

test("perf gate: Shoo's own script time at most 3% of the no-extension baseline (Timur, D5)", () => {
  const perf = read("tests/e2e/perf.mjs");
  assert.match(perf, /^const MAX_SHARE = 0\.03;$/m);
  assert.match(perf, /share <= MAX_SHARE/);
  assert.doesNotMatch(perf, /share <= 0\.0\d/);
  assert.match(perf, /<= \$\{MAX_SHARE \* 100\}%/, "the check's label states the gate");
});

test("failedSteps names the steps that threw, without the error text", async () => {
  const { failedSteps } = await measure();
  assert.deepEqual(failedSteps(["load", "masthead:ERR Timeout 15000ms exceeded", "back", "watch-load:ERR net::ERR_ABORTED"]), ["masthead", "watch-load"]);
  assert.deepEqual(failedSteps([]), []);
});

test("cleanCycles keeps per-cycle checks off cycles where a step threw (YouTube search timed out) and lists what it dropped", async () => {
  const { cleanCycles } = await measure();
  const log = [
    { i: 0, steps: ["search", "hide"], hid: true },
    { i: 3, steps: ["search:ERR Timeout 20000ms exceeded", "hide"], hid: false },
    { i: 4, steps: ["search", "hide"], hid: true },
    { i: 13, steps: ["search", "channel:ERR locator.click: Timeout"], hid: true },
  ];
  const { clean, dropped } = cleanCycles(log);
  assert.deepEqual(clean.map((r) => r.i), [0, 4]);
  assert.deepEqual(dropped, [{ i: 3, failed: ["search"] }, { i: 13, failed: ["channel"] }]);
  assert.ok(clean.every((r) => r.hid), "a timed-out search no longer reads as 'hide via ⊘ failed'");
});

test("bestTiming: storage timing is the best of the tries; size is the largest and every try must round-trip", async () => {
  const { bestTiming } = await measure();
  const best = bestTiming([
    { setMs: 67.3, getMs: 12.1, bytesInUse: 900000, same: true },
    { setMs: 21.0, getMs: 30.4, bytesInUse: 900000, same: true },
    { setMs: 25.5, getMs: 9.8, bytesInUse: 900010, same: true },
  ]);
  assert.deepEqual({ ...best, tries: best.tries.length }, { setMs: 21.0, getMs: 9.8, bytesInUse: 900010, same: true, tries: 3 });
  assert.equal(bestTiming([{ setMs: 1, getMs: 1, bytesInUse: 1, same: true }, { setMs: 1, getMs: 1, bytesInUse: 1, same: false }]).same, false);
});

test("list-page times storage 3 times and judges the best; churn and perf use the helpers", () => {
  const list = read("tests/e2e/list-page.mjs");
  assert.match(list, /import \{ bestTiming \} from "\.\/measure\.mjs";/);
  assert.match(list, /TRIES = 3\b/);
  assert.match(list, /bestTiming\(/);
  const churn = read("tests/e2e/qa/qa-011-churn.mjs");
  assert.match(churn, /cleanCycles\(log\)/);
  assert.doesNotMatch(churn, /log\.every\(\(r\) => r\.(hid|pageControl)/, "per-cycle checks run on clean cycles only");
  assert.match(read("tests/e2e/perf.mjs"), /failedSteps\(done\)/, "perf logs which steps failed");
});

test("channel-name waits 6 s for the control after a channel→channel move: the control itself waits up to 3 s (lib.js HEADER_OTHER_MS) while the old header is on screen", () => {
  const cn = read("tests/e2e/channel-name.mjs");
  assert.match(read("lib.js"), /const HEADER_OTHER_MS = 3000;/);
  assert.match(cn, /\(t\) => t\?\.startsWith\(ctx\.msg\("pageHidden"\)\), 6000\);/);
});
