const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");

test("FEATURES: one build-time flag per feature, all on", () => {
  assert.deepEqual(L.FEATURES, { allow: true, marks: true, comments: true, commentButton: true, shortsSkip: true, shortsButton: true, commentWords: true, wordExpiry: true, nameLinkHelper: true });
  assert.ok(Object.isFrozen(L.FEATURES), "no code can switch a feature on at run time");
});
