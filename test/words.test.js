const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");

const w = (words) => L.compileWords(words);

test("a word hides titles with a word that starts with it", () => {
  const f = w(["alpha"]);
  assert.equal(f("Alphas are here"), "alpha");
  assert.equal(f("ALPHA test"), "alpha");
  assert.equal(f("the alpha-male myth"), "alpha");
  assert.equal(f("betaalpha"), null, "not inside a word");
});

test("word starts cover Russian and German inflections", () => {
  assert.equal(w(["котик"])("Смешные котики 2026"), "котик");
  assert.equal(w(["Katze"])("Lustige Katzen"), "Katze");
});

test("words of 3 letters or fewer match whole words only", () => {
  const f = w(["AI"]);
  assert.equal(f("AI tools you need"), "AI");
  assert.equal(f("New ai: the end"), "AI");
  assert.equal(f("ai-generated stories"), "AI");
  for (const t of ["Aim higher", "Fresh air", "First aid", "Thai food", "Said it"]) assert.equal(f(t), null, t);
  assert.equal(w(["cat"])("Cats and category"), null);
  assert.equal(w(["cat"])("My cat"), "cat");
});

test("case-insensitive and NFKC-normalized on both sides", () => {
  assert.equal(w(["ＡＩ"])("AI tools"), "ＡＩ");
  assert.equal(w(["ai"])("ＡＩ tools"), "ai");
  assert.equal(w(["ﬁnance"])("Finance news"), "ﬁnance");
});

test("regex characters are taken literally", () => {
  assert.equal(w(["c++"])("C++ tutorial"), "c++");
  assert.equal(w(["c++"])("C tutorial"), null);
  assert.equal(w(["a.b"])("axb"), null);
  assert.equal(w(["(ai)"])("Video (AI) test"), "(ai)");
  assert.equal(w(["[x]"])("x"), null);
  assert.doesNotThrow(() => w(["\\", "$", "^", "|", "?", "*", "+", "{1}", "/"]));
});

test("phrases match with any whitespace between words", () => {
  assert.equal(w(["10 hours"])("10  Hours of rain"), "10 hours");
  assert.equal(w(["10 hours"])("10 minutes"), null);
});

test("scripts without spaces match as substrings", () => {
  assert.equal(w(["猫"])("かわいい猫の動画"), "猫");
  assert.equal(w(["ゲーム"])("ゲーム実況まとめ"), "ゲーム");
  assert.equal(w(["แมว"])("วิดีโอแมวตลก"), "แมว");
  assert.equal(w(["ai"])("AIツール"), "ai", "CJK next to a Latin word counts as a boundary");
});

test("empty and blank words are ignored; no words means nothing matches", () => {
  assert.equal(w([])("anything"), null);
  assert.equal(w(["", "  "])("anything"), null);
});

test("titles only: a word in the channel name or description never hides the card", () => {
  const m = L.compile({ v: 1, channels: [], words: ["slop"] });
  assert.equal(L.cardVerdict(m, { links: [], nameText: "Slop Farm TV", title: "Nice video", description: "slop slop" }), null);
  assert.equal(L.cardVerdict(m, { links: [], nameText: "Nice", title: "Slop compilation" })?.word, "slop");
});

test("E1: temporary spoiler words (wordUntil) compile, edit, remove/restore, export/import, and prune cleanly", async () => {
  const { loadBackground } = require("./background-harness.js");
  const now = 1_700_000_000_000;
  const future = now + 7 * 86_400_000;
  const past = now - 1000;

  // setWordUntil + clean orphan pruning + absence when empty
  let l = L.readList({ v: 1, channels: [], words: ["Spoiler", "KeepMe"] });
  assert.equal("wordUntil" in l, false, "absent when empty");
  l = L.setWordUntil(l, "spoiler", future);
  assert.deepEqual(l.wordUntil, { spoiler: future });

  // compile respects expiry time
  const active = L.compile(l, L.FEATURES, now);
  assert.equal(active.words("Big spoiler ahead"), "Spoiler");
  const expiredCompile = L.compile(l, L.FEATURES, future + 1);
  assert.equal(expiredCompile.words("Big spoiler ahead"), null, "expired word stops matching immediately");
  assert.equal(expiredCompile.words("KeepMe here"), "KeepMe");

  // editWord migrates wordUntil to the renamed key
  const edited = L.editWord(l, "Spoiler", "Finale");
  assert.deepEqual(edited.wordUntil, { finale: future });

  // removeWord cleans orphan wordUntil, restoreWord restores it
  const removed = L.removeWord(edited, "Finale");
  assert.equal("wordUntil" in removed, false);
  const restored = L.restoreWord(removed, "Finale", 0, future);
  assert.deepEqual(restored.wordUntil, { finale: future });

  // exportList + parseImport + mergeImport carry wordUntil
  const exported = JSON.stringify(L.exportList(restored));
  const parsed = L.parseImport(exported, L.FEATURES);
  assert.deepEqual(parsed.wordUntil, { finale: future });
  const merged = L.mergeImport(L.emptyList(), parsed, now, L.FEATURES);
  assert.deepEqual(merged.list.wordUntil, { finale: future });

  // pruneExpiredWords removes only expired words and returns them
  const mixed = L.readList({ v: 1, channels: [], words: ["OldSpoiler", "ActiveSpoiler", "Permanent"], wordUntil: { oldspoiler: past, activespoiler: future, orphan: past } });
  assert.equal("orphan" in mixed.wordUntil, false, "readList strips orphan keys");
  const pruned = L.pruneExpiredWords(mixed, now);
  assert.deepEqual(pruned.list.words, ["ActiveSpoiler", "Permanent"]);
  assert.deepEqual(pruned.list.wordUntil, { activespoiler: future });
  assert.equal(pruned.expired.length, 1);
  assert.equal(pruned.expired[0].word, "OldSpoiler");

  // background PAGE_OPS setWordUntil + pruneExpiredWords + onStartup
  const bg = loadBackground({ list: { v: 1, channels: [], words: ["Gone", "Stays"], wordUntil: { gone: 1000, stays: Date.now() + 86_400_000 } } });
  const res = await bg.send({ type: "pruneExpiredWords" });
  assert.equal(res.expired.length, 1);
  assert.equal(res.expired[0].word, "Gone");
  assert.deepEqual(bg.store.list.words, ["Stays"]);
  await bg.send({ type: "setWordUntil", word: "Stays", until: null });
  assert.equal("wordUntil" in bg.store.list, false);
});
