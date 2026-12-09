const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const L = require("../lib.js");
const OLD = require("./vendor/lib-0.1.1.js");

const root = path.join(__dirname, "..");
const ALLOWED_DIFFERENCES = ["allow", "converted", "apostrophes"];
const ENTRY = ["handle", "id", "name", "added", "source"];
const fold = (s) => (typeof s === "string" ? s.replace(/[’ʼ‘`´]/g, "'") : s);
const entry = (e) => Object.fromEntries(ENTRY.filter((k) => e[k] !== undefined).map((k) => [k, fold(e[k])]));
const shape = (o) => ({ ...(o.format !== undefined ? { format: o.format } : {}), channels: (o.channels || []).map(entry), words: (o.words || []).map(fold) });

const samples = fs.readdirSync(path.join(__dirname, "samples")).map((f) => [f, fs.readFileSync(path.join(__dirname, "samples", f), "utf8")]);
const big = JSON.parse(fs.readFileSync(path.join(root, "tests/e2e/data/list-500.json"), "utf8"));
const stored = [
  ["missing", undefined],
  ["null", null],
  ["garbage", "not a list"],
  ["empty", { v: 1, channels: [], words: [] }],
  ["list-500", big],
  ["messy", { channels: [null, 7, "x", {}, { handle: "NoAt", name: "  Spaced  " }, { handle: "@a", id: "UCshort" }, { id: "UCabcdefghijklmnopqrstuv", added: "1", source: 3 }, { name: "Ann’s Channel", added: 5, source: "card" }, { name: "  " }], words: ["ok", "", "  ", 3, null, "don’t", "Spoiler"], v: 0 }],
  ["real words", { v: 1, channels: [{ handle: "@Канал_Тест", name: "Канал Тест", added: 1765000000000, source: "sidebar" }, { name: "日本のチャンネル", added: 1, source: "import" }], words: ["GTA VI trailer reaction", "minecraft speedrun", "ИИ озвучка", "10 hours", "日本語", "c++", "AI", "spoiler!!", "rock ’n’ roll"] }],
  ["future fields", { v: 2, channels: [{ handle: "@b", name: "B", added: 9, source: "card", note: "x" }], words: ["w"], allow: [{ handle: "@c" }], extra: true }],
  ...samples.map(([f, text]) => [`imported ${f}`, OLD.mergeImport(OLD.emptyList(), OLD.parseImport(text), 1765000000000).list]),
];

test("the vendored lib is v0.1.1's lib.js byte for byte", (t) => {
  let tagged;
  try {
    tagged = execFileSync("git", ["show", "v0.1.1:lib.js"], { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString();
  } catch {
    return t.skip("no git tag v0.1.1 here");
  }
  assert.equal(fs.readFileSync(path.join(__dirname, "vendor/lib-0.1.1.js"), "utf8"), tagged);
});

const titlePatterns = (text) => {
  try {
    const title = JSON.parse(text)?.filterData?.title;
    return new Set((Array.isArray(title) ? title : []).filter((t) => typeof t === "string").flatMap((t) => L.patternWords(t.trim()) || []));
  } catch {
    return new Set();
  }
};
const unconvert = (p, text) => (p.format !== "blocktube" ? p : { ...p, words: p.words.filter((w) => !titlePatterns(text).has(w)).map((w) => /^"(.*)"$/s.exec(w)?.[1] ?? w) });

test(`parseImport: every sample and every 0.1.1 export gives the same channels and words as 0.1.1 (allowed: ${ALLOWED_DIFFERENCES.join(", ")})`, () => {
  const texts = [...samples, ...stored.map(([label, list]) => [`0.1.1 export of ${label}`, JSON.stringify(OLD.exportList(list))])];
  for (const [label, text] of texts) {
    assert.deepEqual(shape(L.parseImport(text, { marks: false })), shape(OLD.parseImport(text)), `${label}, marks off`);
    assert.deepEqual(shape(unconvert(L.parseImport(text, { marks: true }), text)), shape(OLD.parseImport(text)), `${label}, marks on: converted (BlockTube title lines quoted, simple patterns turned into words) is the only difference`);
  }
});

test(`readList and exportList: every stored list reads and exports with the same channels and words as 0.1.1 (allowed: ${ALLOWED_DIFFERENCES.join(", ")})`, () => {
  for (const [label, list] of stored) {
    assert.deepEqual(shape(L.readList(list)), shape(OLD.readList(list)), `readList ${label}`);
    assert.deepEqual(shape(L.exportList(list)), shape(OLD.exportList(list)), `exportList ${label}`);
  }
});

test("allowed difference 'apostrophes': names and words that differ only by a curly apostrophe are one entry in 0.2 (merged on import), two in 0.1.1", () => {
  const text = JSON.stringify({ format: "shoo-list", version: 1, channels: [{ name: "Ann's Channel", added: 1, source: "card" }, { name: "Ann’s Channel", added: 2, source: "card" }], words: ["don't", "don’t"] });
  const now = L.mergeImport(L.emptyList(), L.parseImport(text), 3).list;
  const then = OLD.mergeImport(OLD.emptyList(), OLD.parseImport(text), 3).list;
  assert.deepEqual([now.channels.length, now.words.length], [1, 1]);
  assert.deepEqual([then.channels.length, then.words.length], [2, 2]);
  assert.ok(ALLOWED_DIFFERENCES.includes("apostrophes"));
});

test("a 0.2 list read by 0.1.1 after a rollback keeps every channel and word", () => {
  for (const [label, list] of stored) assert.deepEqual(shape(OLD.readList(L.readList(list))), shape(L.readList(list)), label);
});
