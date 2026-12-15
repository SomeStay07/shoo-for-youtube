const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");

test("FEATURES: one build-time flag per 0.2 feature, all on after M2-M6 merged green", () => {
  assert.deepEqual(L.FEATURES, { allow: true, marks: true, comments: true, commentButton: true, shortsSkip: true });
  assert.ok(Object.isFrozen(L.FEATURES), "no code can switch a feature on at run time");
});
