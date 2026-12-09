const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");

test("FEATURES: one build-time flag per 0.2 feature, each off until its lane merges green (allow: A1, every §13.3 scenario green; marks: N1, §13.4 green)", () => {
  assert.deepEqual(L.FEATURES, { allow: true, marks: true, comments: false, commentButton: false, shortsSkip: false });
  assert.ok(Object.isFrozen(L.FEATURES), "no code can switch a feature on at run time");
});
