const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib.js");

const TROLL = { handle: "@TrollFace", name: "Troll Face", added: 1, source: "card" };
const BYID = { id: "UCabcdefghijklmnopqrstuv", name: "AI Cats Daily", added: 2, source: "import" };
const NAMED = { name: "Mr Fake Facts", added: 3, source: "import" };
const UCONLY = { id: "UCzyxwvutsrqponmlkjihgfe", added: 4, source: "import" };
const list = { v: 1, channels: [TROLL, BYID, NAMED, UCONLY], words: ["spoiler", "gta"] };
const m = L.compile(list);
const verdict = (c) => L.commentVerdict(m, c);

test("C1.1 commentVerdict: a listed @handle and a listed UC id hide the comment, by link only", () => {
  const h = verdict({ handle: "@trollface" });
  assert.equal(h?.kind, "comment");
  assert.deepEqual(h.entry, TROLL);
  assert.equal(h.by, "handle");
  assert.equal(verdict({ handle: "@TROLLFACE" })?.by, "handle", "case-insensitive");
  assert.equal(verdict(L.parseChannelHref("/@TrollFace"))?.by, "handle", "from the author link");
  const i = verdict(L.parseChannelHref("/channel/UCabcdefghijklmnopqrstuv"));
  assert.equal(i?.by, "id");
  assert.deepEqual(i.entry, BYID);
});

test("C1.1 commentVerdict: an unlisted author, or no author link, leaves the comment alone", () => {
  assert.equal(verdict({ handle: "@someoneelse" }), null);
  assert.equal(verdict({ id: "UC0000000000000000000000" }), null);
  assert.equal(verdict(null), null);
  assert.equal(verdict({}), null);
  assert.equal(verdict(L.parseChannelHref("/watch?v=abc")), null);
});

test("C1-07 commentVerdict: words never touch comments, even a comment that is all listed words", () => {
  assert.equal(verdict({ handle: "@someoneelse", text: "spoiler gta spoiler", title: "gta spoiler" }), null);
  assert.equal(verdict({ handle: "@spoiler" }), null, "a handle that equals a listed word");
});

test("C1-08 commentVerdict: a name-only entry equal to the commenter's display name hides nothing", () => {
  assert.equal(verdict({ name: "Mr Fake Facts" }), null);
  assert.equal(verdict({ handle: "@anyone", name: "Mr Fake Facts" }), null);
  assert.equal(verdict({ handle: "@anyone", name: "Troll Face" }), null, "a namesake of a linked entry");
});

test("C1-09 commentVerdict: a UC-only entry doesn't match a comment that carries only the @handle; after its handle is learned (L1-03) it does", () => {
  const handleOnly = { handle: "@zyxchannel" };
  assert.equal(verdict(handleOnly), null);
  const patch = L.learnFrom(UCONLY, { handle: "@zyxchannel", id: UCONLY.id, name: "Zyx Channel" }, "id");
  assert.deepEqual(patch, { name: "Zyx Channel", handle: "@zyxchannel" });
  const learned = L.patchChannel(list, L.entryKey(UCONLY), patch);
  assert.equal(L.commentVerdict(L.compile(learned), handleOnly)?.by, "handle");
});

test("C1-10 commentVerdict: a channel in 'Words don't hide these channels' is never hidden in comments", () => {
  const allowed = { handle: "@friendly", name: "Friendly", added: 5, source: "card" };
  const withAllow = L.compile({ ...list, allow: [allowed] });
  assert.equal(L.commentVerdict(withAllow, { handle: "@friendly" }), null);
  const both = L.compile({ ...list, channels: [...list.channels, allowed], allow: [{ ...allowed, handle: "@FRIENDLY" }] });
  assert.equal(L.commentVerdict(both, { handle: "@friendly" }), null, "allow is checked after a hit");
  const allowedId = L.compile({ ...list, allow: [{ id: BYID.id }] });
  assert.equal(L.commentVerdict(allowedId, { id: BYID.id }), null);
  assert.equal(L.commentVerdict(withAllow, { handle: "@trollface" })?.by, "handle", "other channels still hide");
});

test("C2-09 ⊘ on a comment whose author links by /channel/UC… stores a UC entry", () => {
  const slot = L.parseChannelHref("/channel/UC0123456789abcdefghijkl");
  const r = L.addChannel(L.emptyList(), slot, "comment", 100);
  assert.equal(r.key, "i:UC0123456789abcdefghijkl");
  assert.deepEqual(r.list.channels, [{ id: "UC0123456789abcdefghijkl", added: 100, source: "comment" }]);
  const h = L.addChannel(L.emptyList(), L.parseChannelHref("/@cmt7"), "comment", 100);
  assert.deepEqual(h.list.channels, [{ handle: "@cmt7", added: 100, source: "comment" }]);
});

test("C2-05 Undo after ⊘ on a comment removes the entry; a ⊘ that filled an existing entry is restored as it was", () => {
  const added = L.addChannel(list, { handle: "@newtroll" }, "comment", 9);
  const undone = L.removeChannel(added.list, added.key).list;
  assert.deepEqual(undone.channels, list.channels);
  const filled = L.addChannel(list, { handle: "@trollface" }, "comment", 9);
  const back = L.restoreChannel(L.removeChannel(filled.list, filled.key).list, filled.prev, filled.index);
  assert.deepEqual(back.channels, list.channels);
});

test("L1-01 'This is the channel': a name-only entry takes the channel page's @handle and UC; the entry then matches by link", () => {
  const page = { handle: "@SlopFarmTV", id: "UC1111111111111111111111", name: "Mr Fake Facts" };
  const patch = L.linkPatch(NAMED, page);
  assert.deepEqual(patch, { handle: "@SlopFarmTV", id: "UC1111111111111111111111" });
  const next = L.patchChannel(list, L.entryKey(NAMED), patch);
  const entry = next.channels[2];
  assert.deepEqual({ handle: entry.handle, id: entry.id, name: entry.name }, { handle: "@SlopFarmTV", id: "UC1111111111111111111111", name: "Mr Fake Facts" });
  assert.equal(L.entryKey(entry), "h:slopfarmtv");
  assert.equal(L.commentVerdict(L.compile(next), { handle: "@slopfarmtv" })?.by, "handle", "L1-09: its comments hide");
  assert.equal(L.linkPatch(NAMED, { name: "Mr Fake Facts" }), null, "no @handle on the page: nothing to store");
});

test("L1-02 'This is the channel' on a different same-name channel stores that channel's link, and Undo restores the name-only entry in place", () => {
  const other = { handle: "@NotTheOne", name: "Mr Fake Facts" };
  const next = L.patchChannel(list, L.entryKey(NAMED), L.linkPatch(NAMED, other));
  const key = L.entryKey(next.channels[2]);
  assert.equal(key, "h:nottheone");
  const index = 2;
  const undone = L.restoreChannel(L.removeChannel(next, key).list, NAMED, index);
  assert.deepEqual(undone.channels, list.channels);
  assert.equal(L.shrinks("undoBlock", next, undone), false, "the Undo goes through undoBlock, which the shrink guard allows");
});

test("L1-03 a UC-only entry learns its @handle on its channel page (learnFrom by id)", () => {
  assert.deepEqual(L.learnFrom(UCONLY, { handle: "@zyx", id: UCONLY.id }, "id"), { handle: "@zyx" });
  assert.equal(L.learnFrom(UCONLY, { handle: "@zyx", id: UCONLY.id }, "name"), null, "never from a name match");
});

test("L1-04 a UC + @old entry takes @new from its own channel page (matched by UC); the UC stays; cards never re-point a handle", () => {
  const old = { handle: "@OldName", id: "UC2222222222222222222222", name: "Renamed", added: 6, source: "card" };
  const l = { ...list, channels: [...list.channels, old] };
  const page = { handle: "@NewName", id: old.id, name: "Renamed" };
  assert.equal(L.matchSlot(L.compile(l), page)?.by, "id");
  assert.equal(L.learnFrom(old, page, "id"), null, "without the channel-page option nothing changes");
  const patch = L.learnFrom(old, page, "id", { rehandle: true });
  assert.deepEqual(patch, { handle: "@NewName", was: "@OldName" });
  const next = L.patchChannel(l, L.entryKey(old), patch);
  assert.deepEqual({ handle: next.channels[4].handle, id: next.channels[4].id }, { handle: "@NewName", id: old.id });
  assert.equal(L.patchChannel(l, L.entryKey(old), { handle: "@NewName", was: "@Other" }).channels[4].handle, "@OldName", "a stale patch is refused");
  assert.equal(L.patchChannel(l, L.entryKey(old), { handle: "@TrollFace", was: "@OldName" }).channels[4].handle, "@OldName", "never takes a handle another entry has");
  assert.equal(L.learnFrom(old, page, "handle", { rehandle: true }), null, "only a UC match re-points");
});

test("L1-05 an entry that already has a link never gets 'This is the channel' and is never re-pointed by it", () => {
  assert.equal(L.linkPatch(TROLL, { handle: "@other", name: "Troll Face" }), null);
  assert.equal(L.linkPatch(UCONLY, { handle: "@other", name: "x" }), null);
  assert.equal(L.patchChannel(list, L.entryKey(TROLL), { handle: "@other" }).channels[0].handle, "@TrollFace");
});

test("C2-07 / C2-11 commentFits: ⊘ sits on the @handle's row, inside the comment, never over the text, and ≥ 24 px from ⋮; otherwise no ⊘", () => {
  const R = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });
  const row = R(72, 10, 60, 20);
  const box = R(56, 0, 760, 120);
  const menu = R(776, 0, 40, 40);
  const text = R(72, 32, 700, 40);
  const btn = R(220, 8, 24, 24);
  assert.equal(L.commentFits({ btn, row, box, menu, text }), true, "1280 px: after the date, far from ⋮");
  assert.equal(L.commentFits({ btn: R(740, 8, 24, 24), row, box, menu, text }), false, "12 px from ⋮");
  assert.equal(L.commentFits({ btn: R(750, 8, 24, 24), row, box, menu, text }), false, "touching ⋮");
  assert.equal(L.commentFits({ btn: R(80, 36, 24, 24), row, box, menu, text }), false, "wrapped to the next line, over the comment text");
  assert.equal(L.commentFits({ btn: R(800, 8, 24, 24), row, box, menu: null, text }), false, "past the comment's right edge");
  assert.equal(L.commentFits({ btn: R(0, 0, 0, 0), row, box, menu, text }), false, "not laid out");
  assert.equal(L.commentFits({ btn, row, box, menu: R(0, 0, 0, 0), text: null }), true, "no ⋮ rendered yet: only the row and box rules apply");
  const narrow = { row: R(64, 10, 200, 20), box: R(48, 0, 420, 120), menu: R(428, 0, 40, 40), text: R(64, 32, 360, 60) };
  assert.equal(L.commentFits({ ...narrow, btn: R(300, 8, 24, 24) }), true, "1000 px column: fits after the date");
  assert.equal(L.commentFits({ ...narrow, btn: R(390, 8, 24, 24) }), false, "1000 px column, long handle: omitted, never overlapping");
});

test("L1 strings: listMisses quotes that locale's 'This is the channel' button exactly", () => {
  const dir = path.join(__dirname, "..", "_locales");
  for (const loc of fs.readdirSync(dir).filter((d) => !d.startsWith("."))) {
    const m = JSON.parse(fs.readFileSync(path.join(dir, loc, "messages.json"), "utf8"));
    assert.ok(m.listMisses.message.includes(`"${m.pageLinkChannel.message}"`), loc);
  }
});

test("W2-comments (0.3.0): commentWords is off by default; when enabled, matches comment text and respects allow list", async () => {
  const base = L.compile({ v: 1, channels: [], words: ["crypto", '"ai"'], allow: [{ handle: "@trusted", added: 1, source: "list" }] });
  assert.equal(base.commentWords, false);
  assert.equal(L.commentVerdict(base, { handle: "@anyone" }, "Check out this crypto coin!"), null, "off by default");

  const on = L.compile({ v: 1, channels: [], words: ["crypto", '"ai"'], allow: [{ handle: "@trusted", added: 1, source: "list" }], commentWords: true });
  assert.equal(on.commentWords, true);
  assert.deepEqual(L.commentVerdict(on, { handle: "@anyone" }, "Check out this crypto coin!"), { kind: "word", word: "crypto", channel: { handle: "@anyone" } });
  assert.equal(L.commentVerdict(on, { handle: "@trusted" }, "Check out this crypto coin!"), null, "allowed channel spared");
  assert.equal(L.commentVerdict(on, { handle: "@anyone" }, "Air quality is good"), null, "whole-word quotes still respected");
  assert.equal(L.exportList(on.list).commentWords, true);

  const { loadBackground } = require("./background-harness.js");
  const bg = loadBackground({ list: { v: 1, channels: [], words: ["crypto"] } });
  await bg.send({ type: "setCommentWords", on: true });
  assert.equal(bg.store.list.commentWords, true);
  await bg.send({ type: "setCommentWords", on: false });
  assert.equal(bg.store.list.commentWords, undefined, "omitted when false");
});
