const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");

test("FEATURES: one build-time flag per 0.2 feature, off until the feature's lane merges green (shortsSkip: S1 fixture, live and /shorts/ perf green)", () => {
  assert.deepEqual(L.FEATURES, { allow: false, marks: false, comments: false, commentButton: false, shortsSkip: true });
  assert.ok(Object.isFrozen(L.FEATURES), "no code can switch a feature on at run time");
});
