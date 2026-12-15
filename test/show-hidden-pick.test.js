const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const pick = () => import(path.join(__dirname, "..", "tests/e2e/show-hidden-pick.mjs"));
const H = "@veritasium";
const card = (o) => ({ infoHref: null, nameHref: null, name: "", title: "", ...o });
const vt = (title, where = "info") => card({ [where === "info" ? "infoHref" : "nameHref"]: `/${H}`, name: "Veritasium", title });

test("green: listed cards found by their #channel-info link, a word from another channel's card", async () => {
  const { decidePick } = await pick();
  const r = decidePick([vt("The bizarre wormholes"), vt("Black holes explained"), card({ infoHref: "/@other", title: "A secret about stars" })], H);
  assert.equal(r.ok, true);
  assert.deepEqual(r.pick, { name: "Veritasium", mineCount: 2, otherWord: "secret", mineWord: "bizarre", via: "#channel-info" });
});

test("fallback: no #channel-info link (YouTube's other card layout), the ytd-channel-name link finds the listed cards", async () => {
  const { decidePick } = await pick();
  const r = decidePick([vt("The bizarre wormholes", "name"), vt("Black holes explained", "name"), card({ nameHref: "/@other", title: "A secret about stars" })], H);
  assert.equal(r.ok, true);
  assert.equal(r.pick.via, "ytd-channel-name");
  assert.equal(r.pick.mineCount, 2);
  assert.equal(r.pick.otherWord, "secret");
});

test("red: nothing to test on (no listed card by either link, one card only, or no usable title word) is NOT TESTABLE with the data, never a FAIL", async () => {
  const { decidePick } = await pick();
  const cases = [
    [card({ title: "untitled thing" }), card({ title: "another thing" })],
    [vt("The bizarre wormholes"), card({ infoHref: "/@other", title: "A secret" })],
    [vt("Hi"), vt("Ok"), card({ infoHref: "/@other", title: "Yes" })],
    [],
  ];
  for (const cards of cases) {
    const r = decidePick(cards, H);
    assert.equal(r.ok, false, JSON.stringify(cards));
    assert.match(r.reason, /^live: /);
    assert.ok("mineCount" in r.pick);
  }
});
