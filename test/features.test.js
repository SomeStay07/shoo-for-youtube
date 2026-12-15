const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");

test("FEATURES: one build-time flag per 0.2 feature, off until the feature's lane merges green (allow: A1; comments/commentButton: C1/C2; shortsSkip: S1)", () => {
  assert.deepEqual(L.FEATURES, { allow: true, marks: false, comments: true, commentButton: true, shortsSkip: true });
  assert.ok(Object.isFrozen(L.FEATURES), "no code can switch a feature on at run time");
});
