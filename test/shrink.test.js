const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");
const { loadBackground } = require("./background-harness.js");

const LIST = {
  v: 1,
  channels: [
    { handle: "@one", name: "One", added: 1, source: "card" },
    { id: "UCabcdefghijklmnopqrstuv", name: "Two", added: 2, source: "import" },
  ],
  words: ["spoiler", "reaction"],
};

test("red example: a learnMany whose list op returns an empty list is refused and nothing is written", async () => {
  const broken = { ...L, patchChannel: () => L.emptyList() };
  const bg = loadBackground({ lib: broken, list: LIST });
  const res = await bg.send({ type: "learnMany", patches: [{ key: "h:one", patch: { name: "One Renamed" } }] }, { id: "shoo-test", tab: { id: 1 } });
  assert.equal(res, null, "the sender hears it failed");
  assert.deepEqual(bg.writes, [], "storage never written");
  assert.deepEqual(bg.store.list, LIST);
  assert.deepEqual(bg.warns, ["Shoo: learnMany would shrink the list: refused"], "the reason is logged in the service worker");
});

test("ops that may not shrink the list are refused when they would; the five that remove things still do", async () => {
  const shrinkTo = (keep) => ({ ...L, addChannel: (l) => ({ list: { ...L.readList(l), channels: L.readList(l).channels.slice(0, keep) }, key: "h:one", prev: null, index: 0 }), restoreWord: (l) => ({ ...L.readList(l), words: [] }), addWord: (l) => ({ ...L.readList(l), words: [] }), mergeImport: (l) => ({ list: L.emptyList(), added: { channels: 0, words: 0 }, idOnly: 0, undo: {} }) });
  for (const message of [{ type: "block", slot: { handle: "@three" } }, { type: "addWord", word: "x" }, { type: "restoreWord", word: "x", index: 0 }, { type: "import", text: "@x" }]) {
    const bg = loadBackground({ lib: shrinkTo(1), list: LIST });
    assert.equal(await bg.send(message), null, message.type);
    assert.deepEqual(bg.writes, [], message.type);
  }
  const removals = [
    [{ type: "unhide", key: "h:one" }, (l) => l.channels.length === 1],
    [{ type: "removeWord", word: "spoiler" }, (l) => l.words.length === 1],
    [{ type: "undoBlock", key: "h:one", prev: null, index: 0 }, (l) => l.channels.length === 1],
    [{ type: "undoImport", undo: { channels: ["h:one"], words: ["reaction"], filled: [] }, hadList: true }, (l) => l.channels.length === 1 && l.words.length === 1],
  ];
  for (const [message, ok] of removals) {
    const bg = loadBackground({ list: LIST });
    assert.notEqual(await bg.send(message), null, message.type);
    assert.ok(ok(bg.store.list), `${message.type}: ${JSON.stringify(bg.store.list)}`);
  }
});

test("shrinks(): which ops may make channels + words + allow shorter", () => {
  const two = L.readList(LIST);
  const one = { ...two, words: ["spoiler"] };
  for (const op of ["unhide", "removeWord", "undoImport", "undoBlock", "unallow", "pruneExpiredWords"]) assert.equal(L.shrinks(op, two, one), false, op);
  for (const op of ["learnMany", "block", "restore", "addWord", "restoreWord", "editWord", "import", "anything"]) assert.equal(L.shrinks(op, two, one), true, op);
  assert.equal(L.shrinks("learnMany", two, two), false, "same size");
  assert.equal(L.shrinks("block", one, two), false, "growing");
  assert.equal(L.shrinks("learnMany", { ...two, allow: [{ handle: "@a" }] }, two), true, "allow entries count");
  assert.equal(L.listSize({ channels: [1], words: [1, 2], allow: [1] }), 4);
  assert.equal(L.listSize({}), 0);
});
