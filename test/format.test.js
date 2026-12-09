const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib.js");

const UC = "UCabcdefghijklmnopqrstuv";
const future = () => ({
  v: 2,
  channels: [
    { handle: "@later", name: "Later", added: 1, source: "card", until: 99, tags: ["x"] },
    { id: UC, added: 2, source: "import", note: "kept" },
  ],
  words: ["w1"],
  wordMeta: { w1: { until: 5 } },
  settings: { mode: "strict" },
});
const kept = (list) => {
  assert.equal(list.v, 2, "list version");
  assert.deepEqual(list.wordMeta, { w1: { until: 5 } }, "unknown top-level key");
  assert.deepEqual(list.settings, { mode: "strict" }, "second unknown top-level key");
  const later = list.channels.find((e) => e.handle === "@later");
  if (later) assert.deepEqual([later.until, later.tags], [99, ["x"]], "unknown entry fields");
};

test("a list written by a newer Shoo keeps its unknown fields through readList", () => {
  const list = L.readList(future());
  kept(list);
  assert.deepEqual(list.channels[0], { handle: "@later", name: "Later", added: 1, source: "card", until: 99, tags: ["x"] });
  assert.deepEqual(list.channels[1], { id: UC, added: 2, source: "import", note: "kept" });
  assert.deepEqual(L.readList({ channels: [{ handle: "x", name: " X ", extra: 1 }] }).channels[0], { handle: "@x", name: "X", added: 0, source: "import", extra: 1 }, "known fields are still cleaned");
});

test("every write keeps the unknown fields: block, merge, undo, learn, unhide, restore, words", () => {
  const start = future();
  const one = L.addChannel(start, { handle: "@new", name: "New" }, "card", 10);
  kept(one.list);
  const merged = L.addChannel(start, { handle: "@later", id: "UCzyxwvutsrqponmlkjihgfe", name: "Later Renamed" }, "card", 11);
  kept(merged.list);
  assert.equal(merged.list.channels[0].id, "UCzyxwvutsrqponmlkjihgfe");
  const gone = L.removeChannel(start, "h:later");
  kept(gone.list);
  assert.deepEqual(gone.removed.until, 99);
  kept(L.restoreChannel(gone.list, gone.removed, gone.index));
  assert.deepEqual(L.restoreChannel(gone.list, gone.removed, gone.index).channels[0], future().channels[0], "unhide then Undo gives the entry back whole");
  kept(L.patchChannel(start, "h:later", { name: "Renamed" }));
  kept(L.patchChannel(start, `i:${UC}`, { handle: "@learned" }));
  assert.equal(L.patchChannel(start, `i:${UC}`, { handle: "@learned" }).channels[1].note, "kept");
  for (const list of [L.addWord(start, "w2"), L.removeWord(start, "w1"), L.restoreWord(start, "w0", 0), L.editWord(start, "w1", "w9")]) kept(list);
});

test("import and its Undo keep the unknown fields of the list and of the entries they fill", () => {
  const parsed = L.parseImport(fs.readFileSync(path.join(__dirname, "samples", "blocktube_backup.json"), "utf8"));
  const m = L.mergeImport(future(), parsed, 20);
  kept(m.list);
  assert.equal(m.list.channels[1].note, "kept", "an entry the import filled keeps its extra field");
  kept(L.undoImport(m.list, m.undo));
  assert.deepEqual(L.undoImport(m.list, m.undo).channels, future().channels);
});

test("export carries the unknown fields; importing that file into another browser keeps the entries' fields", () => {
  const out = L.exportList(future());
  assert.equal(out.format, "shoo-list");
  assert.deepEqual(out.wordMeta, { w1: { until: 5 } });
  assert.deepEqual(out.channels[0].tags, ["x"]);
  const parsed = L.parseImport(JSON.stringify(out));
  assert.equal(parsed.format, "shoo");
  const into = L.mergeImport(L.emptyList(), parsed, 30).list;
  assert.deepEqual(into.channels[0], future().channels[0]);
  assert.deepEqual(L.exportList({ v: 1, channels: [], words: [], format: "x", version: 7 }).format, "shoo-list", "an unknown key never overrides the export's own markers");
});

test("unknown fields named __proto__ never change an object's prototype", () => {
  const list = L.readList(JSON.parse('{"v":1,"channels":[{"name":"x","__proto__":{"polluted":1}}],"words":[],"__proto__":{"polluted":1}}'));
  assert.equal(Object.getPrototypeOf(list), Object.prototype);
  assert.equal(Object.getPrototypeOf(list.channels[0]), Object.prototype);
  assert.equal({}.polluted, undefined);
  assert.equal(list.channels[0].polluted, undefined);
});

test("an entry's unknown fields are carried only up to about 1 KB: a huge one is dropped, the entry and its small fields stay", () => {
  const blob = "x".repeat(4 * 1024 * 1024);
  const list = L.readList({ v: 1, channels: [{ handle: "@big", name: "Big", added: 1, source: "import", blob, small: 1 }], words: [] });
  assert.deepEqual(list.channels[0], { handle: "@big", name: "Big", added: 1, source: "import", small: 1 });
  const file = L.parseImport(JSON.stringify({ format: "shoo-list", version: 1, channels: [{ handle: "@big", blob, note: "ok" }], words: [] }));
  assert.deepEqual(L.mergeImport(L.emptyList(), file, 5).list.channels[0], { handle: "@big", added: 0, source: "import", note: "ok" }, "from a file too");
  assert.ok(JSON.stringify(L.readList({ channels: [{ name: "n", a: "y".repeat(600), b: "z".repeat(600) }] }).channels[0]).length < 1300, "two fields that fit alone don't both fit");
});

test("an 'added' time out of the Date range reads as unknown (0), so the list page can still show the list", () => {
  assert.equal(L.readList({ channels: [{ name: "n", added: 1e16 }] }).channels[0].added, 0);
  assert.equal(L.readList({ channels: [{ name: "n", added: -1e16 }] }).channels[0].added, 0);
  assert.equal(L.readList({ channels: [{ name: "n", added: 8.64e15 }] }).channels[0].added, 8.64e15);
});

test("one Shoo-file import carries at most ~256 KB of unknown entry fields in total: every channel is imported, the fields past the budget are dropped", () => {
  const channels = Array.from({ length: 400 }, (_, i) => ({ handle: `@c${i}`, name: `C ${i}`, note: "n".repeat(990) }));
  const p = L.parseImport(JSON.stringify({ format: "shoo-list", version: 1, channels, words: [] }));
  assert.equal(p.channels.length, 400);
  const carried = p.channels.filter((c) => "note" in c).length;
  const bytes = p.channels.reduce((a, c) => a + ("note" in c ? JSON.stringify({ note: c.note }).length : 0), 0);
  assert.ok(carried >= 250 && carried < 270 && bytes <= 256 * 1024, `${carried} entries, ${bytes} bytes of extras`);
  assert.ok(!("note" in p.channels[399]) && p.channels[399].handle === "@c399", "the last entries come in with their known fields only");
  const small = L.parseImport(JSON.stringify({ format: "shoo-list", version: 1, channels: [{ handle: "@a", tags: ["x"] }], words: [] }));
  assert.deepEqual(small.channels[0].tags, ["x"], "a normal file keeps its fields");
});
