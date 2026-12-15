const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib.js");
const { loadBackground } = require("./background-harness.js");

const ON = { ...L.FEATURES, allow: true };
const OFF = { ...L.FEATURES, allow: false };
const root = path.join(__dirname, "..");
const sample = (f) => fs.readFileSync(path.join(__dirname, "samples", f), "utf8");
const e = (o) => ({ added: 1, source: "card", ...o });
const LIB_ON = { ...L, FEATURES: Object.freeze(ON) };
const card = (o) => ({ links: [], nameText: "", collab: false, title: "", ...o });

test("A1-01: a word hit on a card whose channel is in 'Words don't hide' (by handle, by ID, by name) leaves the card visible", () => {
  const word = { words: ["gta"] };
  const cases = [
    ["handle", [e({ handle: "@fav" })], card({ links: [{ handle: "@fav" }], nameText: "Fav", title: "GTA 6 news" })],
    ["handle, other case", [e({ handle: "@FAV" })], card({ links: [{ handle: "@fav" }], nameText: "Fav", title: "GTA 6 news" })],
    ["id", [e({ id: "UCabcdefghijklmnopqrstuv" })], card({ links: [{ id: "UCabcdefghijklmnopqrstuv" }], nameText: "Fav", title: "GTA 6 news" })],
    ["name (next to the player, no link)", [e({ name: "Fav Channel" })], card({ nameText: "Fav Channel", title: "GTA 6 news" })],
  ];
  for (const [label, allow, c] of cases) {
    assert.equal(L.cardVerdict(L.compile({ ...word, allow }, ON), c), null, label);
    assert.equal(L.cardVerdict(L.compile({ ...word, allow }, OFF), c)?.kind, "word", `${label}: flag off, the section is ignored`);
  }
  const other = L.cardVerdict(L.compile({ ...word, allow: [e({ handle: "@fav" })] }, ON), card({ links: [{ handle: "@other" }], nameText: "Other", title: "GTA 6 news" }));
  assert.deepEqual(other, { kind: "word", word: "gta", channel: { handle: "@other", name: "Other" } }, "not allowed: the word verdict, carrying the channel the reveal button offers");
  const none = L.cardVerdict(L.compile({ ...word, allow: [e({ handle: "@fav" })] }, ON), card({ links: [{ handle: "@fav" }], nameText: "Fav", title: "Nothing here" }));
  assert.equal(none, null);
});

test("A1-07: a Shorts-row card (no channel) hidden by a word gets no channel to offer and is never spared", () => {
  const m = L.compile({ words: ["gta"], allow: [e({ name: "Fav" })] }, ON);
  assert.deepEqual(L.cardVerdict(m, card({ title: "GTA short", short: true })), { kind: "word", word: "gta", channel: null });
});

test("A1-08 / A1-09: collab 'A and B': a block on B beats A in the section; A in the section spares the card from a word", () => {
  const collab = card({ links: [{ handle: "@a" }], nameText: "Alpha and Beta", collab: true, title: "GTA collab" });
  const blocked = L.cardVerdict(L.compile({ channels: [e({ name: "Beta" })], words: ["gta"], allow: [e({ handle: "@a" })] }, ON), collab);
  assert.equal(blocked?.kind, "channel");
  assert.equal(blocked.entry.name, "Beta");
  assert.equal(L.cardVerdict(L.compile({ channels: [], words: ["gta"], allow: [e({ handle: "@a" })] }, ON), collab), null, "A allowed + word → shown");
  assert.equal(L.cardVerdict(L.compile({ words: ["gta"], allow: [e({ name: "Beta" })] }, ON), collab), null, "B allowed by name + word → shown");
  assert.equal(L.cardVerdict(L.compile({ channels: [e({ handle: "@a" })], words: [], allow: [e({ handle: "@a" })] }, ON), collab)?.kind, "channel", "a block always wins over the section");
});

test("A1-08 rule 3: the section is read only after a word hit (cost nothing otherwise)", () => {
  const m = L.compile({ words: ["gta"], allow: [e({ handle: "@fav" })] }, ON);
  let reads = 0;
  const spy = new Proxy(m.allow, { get: (o, k) => (reads++, o[k]) });
  const watched = { ...m, allow: spy };
  L.cardVerdict(watched, card({ links: [{ handle: "@fav" }], nameText: "Fav", title: "No hit" }));
  assert.equal(reads, 0);
  L.cardVerdict(watched, card({ links: [{ handle: "@fav" }], nameText: "Fav", title: "GTA hit" }));
  assert.ok(reads > 0);
});

test("A1.2 rule 1: allowing a channel takes it off the blocked list; a block takes it off the section; one list per channel", () => {
  const start = { v: 1, channels: [e({ handle: "@fav", name: "Fav" }), e({ handle: "@x" })], words: ["w"] };
  const a = L.allowChannel(start, { handle: "@fav", name: "Fav" }, "list", 10);
  assert.deepEqual(a.list.channels.map((c) => c.handle), ["@x"]);
  assert.deepEqual(a.list.allow.map((c) => c.handle), ["@fav"]);
  assert.equal(a.key, "h:fav");
  assert.deepEqual(a.blockTaken, [{ entry: start.channels[0], index: 0 }]);
  const back = L.unallow(a.list, a).list;
  assert.deepEqual(back, L.readList(start), "Undo of an allow puts the block back where it was and drops the empty section");
  assert.equal("allow" in back, false);

  const b = L.addChannel(a.list, { handle: "@fav", name: "Fav" }, "card", 20, ON);
  assert.deepEqual(b.list.channels.map((c) => c.handle), ["@x", "@fav"]);
  assert.equal("allow" in b.list, false, "the section is empty again, so the key is gone");
  assert.deepEqual(b.allowTaken.map((t) => [t.entry.handle, t.index]), [["@fav", 0]]);
  const off = L.addChannel(a.list, { handle: "@fav", name: "Fav" }, "card", 20, OFF);
  assert.deepEqual(off.list.allow, a.list.allow, "A1-20: with the flag off a block never touches the stored section");
  assert.equal(off.allowTaken, undefined);
});

test("A1-10: Undo after ⊘ on a channel in the section puts it back there, through every Undo path", async () => {
  const start = { v: 1, channels: [e({ handle: "@x" })], words: [], allow: [e({ handle: "@y" }), e({ handle: "@fav", name: "Fav", added: 5, source: "list" })] };
  const local = L.addChannel(start, { handle: "@fav", name: "Fav" }, "card", 9, ON);
  const state = { key: local.key, prev: local.prev, index: local.index, allowTaken: local.allowTaken };
  assert.deepEqual(L.undoBlock(local.list, state), L.readList(start), "lib undoBlock (card slot and page control in content.js)");
  const settled = L.settleBlock(local, { key: local.key, prev: null, index: 1, allowTaken: local.allowTaken }, 9);
  assert.deepEqual(settled.allowTaken, local.allowTaken, "settleBlock keeps the section entries for Undo");

  const bg = loadBackground({ lib: LIB_ON, list: start });
  const res = await bg.send({ type: "block", slot: { handle: "@fav", name: "Fav" }, source: "card" }, { id: "shoo-test", tab: { id: 1 } });
  assert.deepEqual(res.allowTaken, [{ entry: start.allow[1], index: 1 }], "OPS.block answers with the section entries it took away");
  assert.equal(bg.store.list.allow.length, 1);
  await bg.send({ type: "undoBlock", key: res.key, prev: res.prev, index: res.index, allowTaken: res.allowTaken }, { id: "shoo-test", tab: { id: 1 } });
  assert.deepEqual(bg.store.list, L.readList(start), "OPS.undoBlock puts it back in the section at its place");
});

test("A1-12: a section row removed and restored; background ops allow / unallow / restoreAllow", async () => {
  const bg = loadBackground({ list: { v: 1, channels: [e({ handle: "@fav" })], words: ["w"] } });
  const a = await bg.send({ type: "allow", slot: { handle: "@fav" }, source: "list" });
  assert.equal(a.key, "h:fav");
  assert.deepEqual(bg.store.list.channels, []);
  assert.equal(bg.store.list.allow[0].handle, "@fav");
  await bg.send({ type: "allow", slot: { name: "Second" }, source: "list" });
  const r = await bg.send({ type: "unallow", key: "h:fav" });
  assert.equal(r.removed.handle, "@fav");
  assert.equal(r.index, 0);
  assert.deepEqual(bg.store.list.allow.map((x) => x.name), ["Second"]);
  assert.deepEqual(bg.store.list.channels, [], "Let words hide it again does not block the channel");
  await bg.send({ type: "restoreAllow", entry: r.removed, index: r.index });
  assert.deepEqual(bg.store.list.allow.map((x) => x.handle || x.name), ["@fav", "Second"]);
  await bg.send({ type: "unallow", key: "h:fav" });
  await bg.send({ type: "unallow", key: "n:second" });
  assert.equal("allow" in bg.store.list, false, "an empty section is not written");
});

test("A1.3: readList keeps the section and drops junk; an empty section is absent; 0.1.1-shaped lists read the same", () => {
  const r = L.readList({ v: 1, channels: [], words: [], allow: [null, 3, "x", {}, { handle: "NoAt" }, { name: " Fav " }, { id: "UCshort" }] });
  assert.deepEqual(r.allow.map((x) => x.handle || x.name), ["@NoAt", "Fav"]);
  assert.equal("allow" in L.readList({ v: 1, channels: [], words: [], allow: [] }), false);
  assert.equal("allow" in L.readList({ v: 1, channels: [], words: [], allow: "junk" }), false);
  assert.equal("allow" in L.readList({ v: 1, channels: [], words: [] }), false);
  assert.deepEqual(Object.keys(L.readList({ v: 1, channels: [], words: [], allow: [{ handle: "@a" }], later: 1 })), ["v", "channels", "words", "allow", "later"]);
});

test("A1-16: export → import keeps the section; an empty section writes no allow key", () => {
  const list = { v: 1, channels: [e({ handle: "@b", name: "B" })], words: ["gta"], allow: [e({ handle: "@fav", name: "Fav", source: "list" }), e({ name: "Dust", source: "reveal" })] };
  const file = JSON.stringify(L.exportList(list));
  assert.deepEqual(JSON.parse(file).allow, list.allow);
  const p = L.parseImport(file, ON);
  assert.deepEqual(p.allow, list.allow);
  const r = L.mergeImport(L.emptyList(), p, 99);
  assert.deepEqual(r.list, list);
  assert.deepEqual(r.added, { channels: 1, words: 1, allow: 2 });
  const plain = JSON.parse(JSON.stringify(L.exportList({ v: 1, channels: [], words: ["a"] })));
  assert.equal("allow" in plain, false);
  assert.equal("allow" in L.mergeImport(L.emptyList(), L.parseImport(JSON.stringify(plain), ON), 1).list, false);
  assert.deepEqual(L.parseImport(file, OFF).allow, [], "A1-20: with the flag off an import adds no section entries");
});

test("A1-14: Channel Blocker excludedChannels land in the section, read like typed input; a bare handle without @ is a name; section rows count on no report line", () => {
  const text = JSON.stringify({ version: "1.0", blockedChannels: ["Slop"], excludedChannels: ["Dust", "somecreator", "@WithAt", "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv", "https://youtu.be/xyz"], blockedVideoTitles: {}, blockedChannelsRegExp: {}, blockedComments: {} });
  const p = L.parseImport(text, ON);
  assert.deepEqual(p.allow.map((c) => c.handle || c.id || c.name), ["Dust", "somecreator", "@WithAt", "UCabcdefghijklmnopqrstuv"]);
  assert.equal(p.skipped.other, 1, "the video link is skipped and counted");
  const r = L.mergeImport(L.emptyList(), p, 5);
  assert.equal(r.added.allow, 4);
  assert.deepEqual([r.nameOnly, r.idOnly], [1, 0], "only the hidden name-only Slop counts; section rows are on neither line (spec decision 2026-12-09, overrides A1-14's last clause)");
  const m = L.compile({ words: ["gta"], allow: r.list.allow }, ON);
  assert.equal(L.cardVerdict(m, card({ nameText: "DUST", title: "GTA" })), null, "'Dust' also spares 'DUST'");
  const off = L.parseImport(text, OFF);
  assert.deepEqual(off.allow, []);
  assert.equal(off.skipped.other, 5, "flag off: exceptions stay counted as skipped, as in 0.1.1");
});

test("A1.3: Channel Blocker sample: one exception into the section; skipped.other 2 → 1 (pins test/import.test.js Channel Blocker 1.0)", () => {
  const p = L.parseImport(sample("ChannelBlocker-2026-11-15.save"), ON);
  assert.deepEqual(p.allow.map((c) => c.name), ["Good Channel"]);
  assert.equal(p.skipped.other, 1);
  const old = L.parseImport(sample("channelblocker-old.save"), ON);
  assert.deepEqual(old.allow.map((c) => c.name), ["Good Channel"]);
  assert.equal(old.skipped.other, 0);
});

test("A1-15: nothing moves between lists on import; each conflict is counted", () => {
  const list = { v: 1, channels: [e({ handle: "@blocked", name: "Blocked" })], words: [], allow: [e({ name: "Dust" })] };
  const shoo = JSON.stringify({ format: "shoo-list", version: 1, channels: [{ handle: "@dust", name: "DUST" }, { handle: "@new" }], words: [], allow: [{ handle: "@blocked" }, { name: "Fresh" }] });
  const r = L.mergeImport(list, L.parseImport(shoo, ON), 7, ON);
  assert.equal(r.conflicts.hidden.count + r.conflicts.allowed.count, 2);
  assert.deepEqual(r.list.channels.map((c) => c.handle), ["@blocked", "@new"]);
  assert.deepEqual(r.list.allow.map((c) => c.name), ["Dust", "Fresh"]);
  assert.deepEqual(r.added, { channels: 1, words: 0, allow: 1 });
  const cb = L.mergeImport({ v: 1, channels: [e({ name: "Good Channel" })], words: [] }, L.parseImport(sample("ChannelBlocker-2026-11-15.save"), ON), 7, ON);
  assert.equal(cb.conflicts.hidden.count, 1, "Channel Blocker exception already blocked: left blocked, counted");
  assert.equal("allow" in cb.list, false);
});

test("A1-17: Undo import removes exactly the section entries it added, and puts back what it filled in", () => {
  const before = { v: 1, channels: [], words: [], allow: [e({ handle: "@keep" })] };
  const r = L.mergeImport(before, { channels: [], words: [], allow: [{ handle: "@keep", name: "Keep Name" }, { handle: "@new1" }, { name: "New Two" }] }, 10);
  const meanwhile = L.allowChannel(r.list, { handle: "@later" }, "list", 11).list;
  const undone = L.undoImport(meanwhile, r.undo);
  assert.deepEqual(undone.allow.map((c) => c.handle || c.name), ["@keep", "@later"]);
  assert.equal(undone.allow[0].name, undefined, "the name the import filled in is taken back");
  assert.deepEqual(L.undoImport(r.list, r.undo), L.readList(before));
});

test("A1.3: found, hadList and the 20,000 entry cap count the section", async () => {
  const allow = Array.from({ length: 20_001 }, (_, i) => ({ handle: `@a${i}` }));
  assert.equal(L.parseImport(JSON.stringify({ format: "shoo-list", version: 1, channels: [], words: [], allow }), ON).format, "too-big");
  const half = JSON.stringify({ format: "shoo-list", version: 1, channels: Array.from({ length: 10_000 }, (_, i) => ({ handle: `@c${i}` })), words: [], allow: allow.slice(0, 10_001) });
  assert.equal(L.parseImport(half, ON).format, "too-big");
  const bg = loadBackground({ lib: LIB_ON });
  const res = await bg.send({ type: "import", text: JSON.stringify({ format: "shoo-list", version: 1, channels: [], words: [], allow: [{ handle: "@only" }] }) });
  assert.equal(res.found, 1);
  assert.equal(res.added.allow, 1);
  await bg.send({ type: "undoImport", undo: res.undo, hadList: res.hadList });
  assert.equal("list" in bg.store, false, "nothing was there before: Undo leaves no list behind");
  const offBg = loadBackground({ lib: { ...L, FEATURES: Object.freeze(OFF) } });
  assert.equal((await offBg.send({ type: "import", text: JSON.stringify({ format: "shoo-list", version: 1, channels: [], words: [], allow: [{ handle: "@only" }] }) })).found, 0, "flag off: the section in a file is not imported");
  const kept = loadBackground({ lib: LIB_ON });
  const r2 = await kept.send({ type: "import", text: "@x" });
  await kept.send({ type: "allow", slot: { handle: "@later" }, source: "list" });
  await kept.send({ type: "undoImport", undo: r2.undo, hadList: r2.hadList });
  assert.deepEqual(kept.store.list?.allow?.map((c) => c.handle), ["@later"], "no list before the import, but a section entry added since: Undo import keeps the list");
});

test("A1-19: 'whitelist' and 'allow list' appear in no locale, page or listing", () => {
  const files = [...fs.readdirSync(path.join(root, "_locales")).map((l) => `_locales/${l}/messages.json`), "list.html", "popup.html", "welcome.html", "README.md", "PRIVACY.md"];
  for (const dir of ["store"]) {
    const walk = (d) => (fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(`${d}/${x.name}`) : /\.(md|txt|json)$/.test(x.name) ? [`${d}/${x.name}`] : [])) : []);
    files.push(...walk(dir));
  }
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(root, f), "utf8"), /white-?list|allow[- ]?list/i, f);
});

test("A1-20: with the flag off a stored section is kept as it is through every read and write", async () => {
  const stored = { v: 1, channels: [e({ handle: "@b" })], words: ["w"], allow: [e({ handle: "@fav", name: "Fav" })] };
  assert.deepEqual(L.readList(stored), stored);
  assert.deepEqual(L.exportList(stored).allow, stored.allow);
  const bg = loadBackground({ list: stored });
  await bg.send({ type: "addWord", word: "more" });
  await bg.send({ type: "unhide", key: "h:b" });
  assert.deepEqual(bg.store.list.allow, stored.allow);
});

test("strings that name the section quote each locale's listAllowed heading exactly", () => {
  const keys = ["cardHiddenWasAllowed", "importAllowed", "importAllowedChannelBlocker", "importConflictsHidden", "importConflictsAllowed", ...(L.FEATURES.allow ? ["listWordHint"] : [])];
  for (const loc of fs.readdirSync(path.join(root, "_locales"))) {
    const m = JSON.parse(fs.readFileSync(path.join(root, "_locales", loc, "messages.json"), "utf8"));
    for (const k of keys) assert.ok(m[k].message.includes(`"${m.listAllowed.message}"`), `${loc}.${k}`);
  }
});

test("import report lines, one per channel: nameOnly = hidden name-only entries, idOnly = hidden ID-only entries; section rows on neither (spec decision + addendum 2026-12-09)", () => {
  const cbOnly = JSON.stringify({ version: "1.0", blockedChannels: [], excludedChannels: ["Dust", "somecreator", "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv"], blockedVideoTitles: {}, blockedChannelsRegExp: {}, blockedComments: {} });
  const r = L.mergeImport(L.emptyList(), L.parseImport(cbOnly, ON), 1);
  assert.equal(r.added.allow, 3);
  assert.deepEqual([r.nameOnly, r.idOnly], [0, 0], "a Channel Blocker file with only exceptions: both lines stay hidden");
  const bt = L.mergeImport(L.emptyList(), L.parseImport(sample("blocktube_backup.json"), ON), 1);
  assert.deepEqual([bt.nameOnly, bt.idOnly], [1, 1], "BlockTube sample: Mr Fake Facts by name, one bare UC ID; the two UC ids that carry a name are on neither line");
  const mixed = L.mergeImport(L.emptyList(), { channels: [{ name: "N" }, { id: "UCabcdefghijklmnopqrstuv" }, { handle: "@h" }, { handle: "@h2", name: "H2" }, { id: "UC0123456789abcdefghijkl", name: "Named" }], words: [], allow: [{ name: "A" }, { id: "UCzyxwvutsrqponmlkjihgfe" }] }, 1);
  assert.deepEqual([mixed.nameOnly, mixed.idOnly], [1, 1], "no entry on two lines, section rows on none");
  assert.equal("noLink" in mixed, false);
});

test("the import report passes N1's counters through (converted, namesExact, titlesWhole), 0 when the parser has none", async () => {
  const bg = loadBackground({ lib: { ...LIB_ON, parseImport: (text, f) => ({ ...L.parseImport(text, f), converted: 2, namesExact: 3, titlesWhole: 4 }) } });
  const res = await bg.send({ type: "import", text: "@a\nSome Name" });
  assert.deepEqual([res.converted, res.namesExact, res.titlesWhole], [2, 3, 4]);
  assert.deepEqual([res.nameOnly, res.idOnly], [1, 0]);
  const plain = await loadBackground({ lib: LIB_ON }).send({ type: "import", text: "@a" });
  assert.deepEqual([plain.converted, plain.namesExact, plain.titlesWhole], [0, 0, 0]);
});

test("one list per channel, every duplicate: allowing takes every matching entry off the blocked list, a block takes every match off the section, Undo puts them all back in place", () => {
  const start = { v: 1, channels: [e({ handle: "@x" }), e({ handle: "@fav", name: "Fav" }), e({ name: "Fav" })], words: [] };
  const a = L.allowChannel(start, { handle: "@fav", name: "Fav" }, "list", 5);
  assert.deepEqual(a.list.channels.map((c) => c.handle || c.name), ["@x"], "the @handle entry and the name-only entry both leave");
  assert.equal(L.cardVerdict(L.compile({ ...a.list, words: ["gta"] }, ON), card({ links: [{ handle: "@fav" }], nameText: "Fav", title: "GTA" })), null, "and the card is no longer blocked by the leftover name");
  assert.deepEqual(L.unallow(a.list, a).list, L.readList(start));
  const s2 = { v: 1, channels: [], words: [], allow: [e({ name: "Fav" }), e({ handle: "@y" }), e({ handle: "@fav" })] };
  const b = L.addChannel(s2, { handle: "@fav", name: "Fav" }, "card", 6, ON);
  assert.deepEqual(b.list.allow.map((c) => c.handle), ["@y"]);
  assert.equal(b.allowTaken.length, 2);
  assert.deepEqual(L.undoBlock(b.list, b), L.readList(s2));
});

test("A1-02 / L1-07 'Paste a list': a paste that adds one channel says how it was read (one: handle / link / name); several entries use the count lines instead", async () => {
  const one = async (text) => (await loadBackground({ lib: LIB_ON }).send({ type: "import", text })).one;
  assert.equal(await one("@solo"), "handle");
  assert.equal(await one("https://www.youtube.com/@solo"), "handle", "a youtube.com/@x link is read as a handle");
  assert.equal(await one("https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv"), "link");
  assert.equal(await one("Solo Name"), "name");
  assert.equal(await one("@a\n@b"), null);
  assert.equal(await one(JSON.stringify({ format: "shoo-list", version: 1, channels: [{ handle: "@x" }], words: [] })), null, "files keep the report lines");
  const bg = loadBackground({ lib: LIB_ON, list: { v: 1, channels: [e({ handle: "@solo" })], words: [] } });
  assert.equal((await bg.send({ type: "import", text: "@solo" })).one, null, "nothing added, nothing to echo");
});

test("code r1 #1: no 'Don't hide X by words' while X is blocked (its own channel page exempts its cards, a word still hides them)", () => {
  const m = L.compile({ channels: [e({ handle: "@own", name: "Own" })], words: ["gta"] }, ON);
  const v = L.cardVerdict(m, card({ links: [{ handle: "@own" }], nameText: "Own", title: "GTA" }), { exempt: "h:own" });
  assert.equal(v.kind, "word");
  assert.equal(v.channel, null);
});

test("code r1 #3: a block wins on every Undo path; the both-lists state is never left behind, and if storage has it, block and allow still go through", async () => {
  const both = { v: 1, channels: [e({ handle: "@x", name: "X" })], words: [], allow: [] };
  assert.equal("allow" in L.restoreAllow(both, e({ handle: "@x" }), 0), false, "restoreAllow skips a channel that is blocked now");
  const r = L.restoreChannel({ v: 1, channels: [], words: [], allow: [e({ handle: "@x" }), e({ handle: "@y" })] }, e({ handle: "@x" }), 0);
  assert.deepEqual([r.channels.map((c) => c.handle), r.allow.map((c) => c.handle)], [["@x"], ["@y"]], "restoreChannel takes it out of the section");
  const blocked = L.addChannel({ v: 1, channels: [], words: [], allow: [e({ handle: "@z" })] }, { handle: "@z" }, "card", 1, ON);
  const allowedMeanwhile = L.allowChannel(blocked.list, { handle: "@z" }, "list", 2).list;
  const onBoth = (l) => l.channels.some((c) => c.handle === "@z") && (l.allow || []).some((c) => c.handle === "@z");
  const reblocked = L.addChannel(allowedMeanwhile, { handle: "@z" }, "card", 3, ON).list;
  assert.equal(onBoth(L.undoBlock(reblocked, blocked)), false, "undoBlock of an old block never leaves @z on both lists");
  assert.equal(onBoth(L.unallow(L.restoreChannel(allowedMeanwhile, e({ handle: "@z" }), 0), { key: "h:z", blockTaken: [{ entry: e({ handle: "@z" }), index: 0 }] }).list), false, "unallow with a block to put back");
  assert.equal(onBoth(L.undoBlock({ v: 1, channels: [e({ handle: "@z" }), e({ handle: "@k" })], words: [] }, { key: "h:k", allowTaken: [{ entry: e({ handle: "@z" }), index: 0 }] })), false, "undoBlock never restores a section entry whose channel is blocked meanwhile");
  const tampered = { v: 1, channels: [e({ handle: "@x", name: "X" })], words: [], allow: [e({ handle: "@x", name: "X" })] };
  const tb = L.addChannel(tampered, { handle: "@x", name: "X" }, "card", 4, ON);
  assert.equal(L.shrinks("block", tampered, tb.list, { from: "allow", count: tb.allowTaken.length }), false, "a block of a channel stored on both lists is not refused (it declares the entry it moved)");
  const ta = L.allowChannel(tampered, { handle: "@x", name: "X" }, "list", 4);
  assert.equal(L.shrinks("allow", tampered, ta.list, { from: "channels", count: ta.blockTaken.length }), false, "nor an allow");
  assert.equal(L.shrinks("allow", tampered, ta.list), true, "undeclared, the same shrink is refused");
  const bg = loadBackground({ lib: LIB_ON, list: tampered });
  assert.notEqual(await bg.send({ type: "block", slot: { handle: "@x", name: "X" }, source: "card" }, { id: "shoo-test", tab: { id: 1 } }), null);
  assert.deepEqual([bg.store.list.channels.length, bg.store.list.allow?.length ?? 0], [1, 0]);
});

test("code r1 #6: with the flag off, import never checks the section for conflicts", () => {
  const list = { v: 1, channels: [], words: [], allow: [e({ handle: "@a" })] };
  const r = L.mergeImport(list, { channels: [{ handle: "@a" }], words: [] }, 1, OFF);
  assert.deepEqual([r.added.channels, r.conflicts.hidden.count + r.conflicts.allowed.count], [1, 0]);
});

test("UX r1 W3: a channel in both lists of one file goes to 'Words don't hide' (Channel Blocker's exception wins); conflict lines name up to 3 channels and count the rest", () => {
  const file = JSON.stringify({ version: "1.0", blockedChannels: ["Both One", "Plain"], excludedChannels: ["Both One", "Only Kept"], blockedVideoTitles: {}, blockedChannelsRegExp: {}, blockedComments: {} });
  const r = L.mergeImport(L.emptyList(), L.parseImport(file, ON), 1, ON);
  assert.deepEqual(r.list.channels.map((c) => c.name), ["Plain"]);
  assert.deepEqual(r.list.allow.map((c) => c.name), ["Both One", "Only Kept"]);
  assert.deepEqual(r.conflicts, { hidden: { names: [], count: 0 }, allowed: { names: ["Both One"], count: 1 } });
  const list = { v: 1, channels: ["A", "B", "C", "D", "E"].map((n) => e({ name: `Hidden ${n}` })), words: [], allow: [e({ name: "Kept" })] };
  const many = L.mergeImport(list, { channels: [{ name: "Kept" }], words: [], allow: ["A", "B", "C", "D", "E"].map((n) => ({ name: `Hidden ${n}` })) }, 1, ON);
  assert.deepEqual(many.conflicts, { hidden: { names: ["Hidden A", "Hidden B", "Hidden C"], count: 5 }, allowed: { names: ["Kept"], count: 1 } });
});

test("UX r2 W: a /channel/UC… page loaded in full (its own identifier in the page) is identified with its header @handle, so learning can run there; after an in-app move it stays ID-only", () => {
  const id = "UCabcdefghijklmnopqrstuv";
  assert.deepEqual(L.channelOfPage(`/channel/${id}`, { docPath: `/channel/${id}`, metaId: id, headerHandle: "@learned" }), { id, handle: "@learned" });
  assert.deepEqual(L.channelOfPage(`/channel/${id}/videos`, { docPath: `/channel/${id}`, metaId: id, headerHandle: "@learned" }), { id, handle: "@learned" });
  assert.deepEqual(L.channelOfPage(`/channel/${id}`, { docPath: "/watch", metaId: id, headerHandle: "@stale" }), { id }, "in-app move: header may be stale");
  assert.deepEqual(L.channelOfPage(`/channel/${id}`, { docPath: `/channel/${id}`, metaId: "UC0123456789abcdefghijkl", headerHandle: "@other" }), { id }, "identifier of another channel");
  assert.deepEqual(L.channelOfPage(`/channel/${id}`, { docPath: `/channel/${id}`, metaId: id, headerHandle: "Not a handle" }), { id });
  const { slot, verified } = L.headerSlot(L.channelOfPage(`/channel/${id}`, { docPath: `/channel/${id}`, metaId: id, headerHandle: "@learned" }), { name: "Learned Name", handle: "@learned" });
  assert.equal(verified, true);
  assert.deepEqual(L.learnFrom({ id, added: 1, source: "list" }, slot, "id"), { name: "Learned Name", handle: "@learned" });
});

test("UX r2 W: section entries learn too: learnMany patches a 'Words don't hide' entry when the patch says list: allow; sizes unchanged", async () => {
  const id = "UCabcdefghijklmnopqrstuv";
  const start = { v: 1, channels: [e({ id, name: "Blocked Twin" })], words: [], allow: [e({ id: "UC0123456789abcdefghijkl", source: "list" })] };
  const bg = loadBackground({ lib: LIB_ON, list: start });
  assert.equal(await bg.send({ type: "learnMany", patches: [{ key: "i:UC0123456789abcdefghijkl", list: "allow", patch: { name: "Kept Name", handle: "@kept" } }] }, { id: "shoo-test", tab: { id: 1 } }), true);
  assert.deepEqual(bg.store.list.allow.map((x) => [x.handle, x.name]), [["@kept", "Kept Name"]]);
  assert.deepEqual(bg.store.list.channels, start.channels, "the blocked list is untouched");
  assert.equal(L.shrinks("learnMany", start, bg.store.list), false);
});

test("UX r2 S2: allowing a channel that was blocked by exactly one entry keeps that entry's @handle and ID", () => {
  const r = L.allowChannel({ v: 1, channels: [e({ handle: "@dustclips", name: "Dust" })], words: [] }, { name: "Dust" }, "list", 5);
  assert.deepEqual([r.list.allow[0].handle, r.list.allow[0].name, r.list.allow[0].source], ["@dustclips", "Dust", "list"]);
  const two = L.allowChannel({ v: 1, channels: [e({ handle: "@a1", name: "Same" }), e({ id: "UCabcdefghijklmnopqrstuv", name: "Same" })], words: [] }, { name: "Same" }, "list", 5);
  assert.equal(two.list.allow[0].handle, undefined, "two taken entries: nothing guessed");
});

const UCA = "UCabcdefghijklmnopqrstuv";
const UCB = "UC0123456789abcdefghijkl";
const tab = { id: "shoo-test", tab: { id: 1 } };

test("code r2 #1 (background harness): a move that takes 2+ entries off the other list is not refused by the shrink guard", async () => {
  const a = loadBackground({ lib: LIB_ON, list: { v: 1, channels: [e({ handle: "@dust1", name: "Dust" }), e({ id: UCA, name: "Dust" })], words: [] } });
  const ra = await a.send({ type: "allow", slot: { name: "Dust" }, source: "list" });
  assert.notEqual(ra, null, "allow 'Dust' with two blocked Dusts");
  assert.deepEqual([a.store.list.channels.length, a.store.list.allow.length, ra.blockTaken.length], [0, 1, 2]);
  assert.notEqual(await a.send({ type: "unallow", key: ra.key, prev: ra.prev, index: ra.index, blockTaken: ra.blockTaken }), null);
  assert.deepEqual(a.store.list.channels.map((c) => c.handle || c.id), ["@dust1", UCA], "Undo puts both back");

  const b = loadBackground({ lib: LIB_ON, list: { v: 1, channels: [], words: [], allow: [e({ handle: "@same1", name: "Same" }), e({ id: UCB, name: "Same" })] } });
  const rb = await b.send({ type: "block", slot: { name: "Same" }, source: "sidebar" }, tab);
  assert.notEqual(rb, null, "⊘ name-only against two section entries");
  assert.deepEqual([b.store.list.channels.length, b.store.list.allow?.length ?? 0, rb.allowTaken.length], [1, 0, 2]);

  const c = loadBackground({ lib: LIB_ON, list: { v: 1, channels: [], words: [], allow: [e({ handle: "@x1", name: "X" }), e({ id: UCA, name: "X" })] } });
  assert.notEqual(await c.send({ type: "restore", entry: e({ name: "X" }), index: 0 }), null, "restore of a hidden entry that takes 2 section entries");
  assert.deepEqual([c.store.list.channels.length, c.store.list.allow?.length ?? 0], [1, 0]);

  const bad = loadBackground({ lib: { ...LIB_ON, allowChannel: (l, s, src, now) => ({ ...L.allowChannel(l, s, src, now), list: { ...L.readList(l), channels: [] } }) }, list: { v: 1, channels: [e({ handle: "@k1" }), e({ handle: "@k2" })], words: [] } });
  assert.equal(await bad.send({ type: "allow", slot: { handle: "@nomatch" }, source: "list" }), null, "red example: an allow that drops entries it never declared is still refused");
  assert.equal(bad.store.list.channels.length, 2);
});

test("code r2 #2 (background harness): learnMany and import are not refused when they make or meet a both-lists state", async () => {
  const bg = loadBackground({ lib: LIB_ON, list: { v: 1, channels: [e({ handle: "@b", name: "B" })], words: [], allow: [e({ id: UCA, name: "Kept" })] } });
  assert.equal(await bg.send({ type: "learnMany", patches: [{ key: `i:${UCA}`, list: "allow", patch: { handle: "@b" } }] }, tab), true, "a learned @handle that now equals a hidden entry's");
  assert.equal(bg.store.list.allow[0].handle, "@b");
  assert.notEqual(await bg.send({ type: "import", text: "@zz\nSome Name" }), null);
  assert.equal(bg.store.list.channels.length, 3);
});

test("code r2 #3: an allow that leaves the channel hidden by another Channels entry says so (stillHidden); a bare @handle vs an {ID, name} entry can't be tied without a lookup", async () => {
  const bg = loadBackground({ lib: LIB_ON, list: { v: 1, channels: [e({ handle: "@hiddenfoo", name: "Foo" })], words: [] } });
  const r = await bg.send({ type: "allow", slot: { id: UCB, name: "Foo" }, source: "reveal" });
  assert.deepEqual([r.blockTaken.length, r.stillHidden], [0, "Foo"], "{ID, name} vs {@handle, same name}: nothing taken, the name still hides it");
  const bg2 = loadBackground({ lib: LIB_ON, list: { v: 1, channels: [e({ id: UCA, name: "Kept Name" })], words: [] } });
  const r2 = await bg2.send({ type: "allow", slot: { handle: "@keptname" }, source: "list" });
  assert.deepEqual([r2.blockTaken.length, r2.stillHidden], [0, null], "known limit (UX r2 S1): no name typed, nothing ties them");
  const bg3 = loadBackground({ lib: LIB_ON, list: { v: 1, channels: [e({ handle: "@dust", name: "Dust" })], words: [] } });
  const r3 = await bg3.send({ type: "allow", slot: { name: "Dust" }, source: "list" });
  assert.deepEqual([r3.blockTaken.length, r3.stillHidden], [1, null], "a real move is not 'still hidden'");
});

test("strings that name the Channels list quote each locale's listChannels heading exactly", () => {
  for (const loc of fs.readdirSync(path.join(root, "_locales"))) {
    const m = JSON.parse(fs.readFileSync(path.join(root, "_locales", loc, "messages.json"), "utf8"));
    assert.ok(m.allowStillHidden?.message.includes(`"${m.listChannels.message}"`), `${loc}.allowStillHidden`);
  }
});

test("hardening: the shrink tolerance applies only to the op's declared source list; words never shrink (background harness)", async () => {
  const start = { v: 1, channels: [e({ handle: "@dust", name: "Dust" })], words: ["keep"] };
  const wordEater = { ...LIB_ON, allowChannel: (l, s, src, now) => { const r = L.allowChannel(l, s, src, now); return { ...r, list: { ...r.list, words: [] } }; } };
  const a = loadBackground({ lib: wordEater, list: start });
  assert.equal(await a.send({ type: "allow", slot: { name: "Dust" }, source: "list" }), null, "an allow that moves 1 channel but also drops a word is refused");
  assert.deepEqual(a.store.list, start, "nothing written");
  const allowEater = { ...LIB_ON, addChannel: (l, s, src, now, f) => { const r = L.addChannel(l, s, src, now, f); return { ...r, allowTaken: [{ entry: e({ handle: "@x" }), index: 0 }], list: { ...r.list, channels: [] } }; } };
  const b = loadBackground({ lib: allowEater, list: { v: 1, channels: [e({ handle: "@k" })], words: [], allow: [e({ handle: "@x" })] } });
  assert.equal(await b.send({ type: "block", slot: { handle: "@new" }, source: "card" }, tab), null, "a block may shrink only the section, never the Channels list");
  assert.equal(L.shrinks("allow", { channels: [1, 2], words: [1], allow: [] }, { channels: [], words: [1], allow: [1] }, { from: "channels", count: 2 }), false);
  assert.equal(L.shrinks("allow", { channels: [1, 2], words: [1], allow: [] }, { channels: [], words: [1], allow: [1] }, { from: "allow", count: 2 }), true, "declared on the wrong list");
});
