const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");

const A = { handle: "@SlopFarm", name: "Slop Farm TV", added: 1, source: "card" };
const B = { id: "UCabcdefghijklmnopqrstuv", name: "AI Cats Daily", added: 2, source: "import" };
const C = { name: "Mr Fake Facts", added: 3, source: "import" };
const D = { id: "UCzyxwvutsrqponmlkjihgfe", added: 4, source: "import" };
const list = { v: 1, channels: [A, B, C, D], words: [] };
const m = L.compile(list);
const hit = (slot) => L.matchSlot(m, slot);

test("a handle link matches the listed handle, case-insensitive", () => {
  assert.deepEqual(hit({ handle: "@slopfarm" })?.entry, A);
  assert.equal(hit({ handle: "@SLOPFARM", name: "Something else" })?.by, "handle");
});

test("a UC link matches the listed id", () => {
  assert.equal(hit({ id: "UCabcdefghijklmnopqrstuv" })?.by, "id");
});

test("a namesake with another handle on a linked card is not hidden", () => {
  assert.equal(hit({ handle: "@SlopFarmFan", name: "Slop Farm TV" }), null);
  assert.equal(hit({ id: "UC0000000000000000000000", name: "AI Cats Daily" }), null);
});

test("a name-only slot (sidebar, collab partner) matches the exact remembered name of any entry", () => {
  assert.deepEqual(hit({ name: "Slop Farm TV" })?.entry, A);
  assert.equal(hit({ name: "  slop farm tv " })?.by, "name");
  assert.deepEqual(hit({ name: "Ｓｌｏｐ Farm TV" })?.entry, A, "NFKC");
  assert.equal(hit({ name: "Slop Farm" }), null, "exact name, not a prefix");
});

test("a name-only entry (Channel Blocker import) matches by name even on a linked card", () => {
  assert.deepEqual(hit({ handle: "@anything", name: "Mr Fake Facts" })?.entry, C);
  assert.deepEqual(hit({ name: "mr fake facts" })?.entry, C);
});

test("an id-only entry and a handle-only card can't compare links, so the remembered name decides", () => {
  assert.deepEqual(hit({ handle: "@aicats", name: "AI Cats Daily" })?.entry, B);
  assert.equal(hit({ handle: "@aicats", name: "AI Cats Weekly" }), null);
});

test("an entry with no name matches only by its link", () => {
  assert.deepEqual(hit({ id: "UCzyxwvutsrqponmlkjihgfe" })?.entry, D);
  assert.equal(hit({ name: "" }), null);
});

test("rename: a link match with a different name updates the stored name", () => {
  assert.deepEqual(L.learnFrom(A, { handle: "@SlopFarm", name: "Slop Farm Reloaded" }, "handle"), { name: "Slop Farm Reloaded" });
  assert.equal(L.learnFrom(A, { handle: "@slopfarm", name: "slop farm tv" }, "handle"), null, "same name in another case is not a rename");
});

test("a UC-only entry learns its handle and name from a card that shows its UC link", () => {
  assert.deepEqual(L.learnFrom(D, { id: D.id, handle: "@deedee", name: "Dee Dee" }, "id"), { handle: "@deedee", name: "Dee Dee" });
});

test("never learns a link or a name from a name match", () => {
  assert.equal(L.learnFrom(C, { handle: "@mrfake", name: "Mr Fake Facts" }, "name"), null);
  assert.equal(L.learnFrom(B, { handle: "@aicats", name: "AI Cats Daily" }, "name"), null);
});

test("cardVerdict: channel first, learning only from a single-channel linked card", () => {
  const v = L.cardVerdict(m, { links: [{ handle: "@SlopFarm" }], nameText: "Slop Farm New Name", collab: false, title: "x" });
  assert.equal(v.kind, "channel");
  assert.deepEqual(v.learn, { name: "Slop Farm New Name" });
  const c = L.cardVerdict(m, { links: [{ handle: "@SlopFarm" }], nameText: "Slop Farm New Name and Someone", collab: true, title: "x" });
  assert.equal(c.kind, "channel");
  assert.equal(c.learn, null);
});

test("cardVerdict: exempt entry (the channel's own page) is not hidden by channel", () => {
  const v = L.cardVerdict(m, { links: [{ handle: "@SlopFarm" }], nameText: "Slop Farm TV", title: "x" }, { exempt: L.entryKey(A) });
  assert.equal(v, null);
});

test("entryKey prefers handle, then id, then name", () => {
  assert.equal(L.entryKey(A), "h:slopfarm");
  assert.equal(L.entryKey(B), "i:UCabcdefghijklmnopqrstuv");
  assert.equal(L.entryKey(C), "n:mr fake facts");
});

test("addChannel stores handle/id and name, newest last; removeChannel and restore give the list back", () => {
  const start = L.emptyList();
  const { list: one, key } = L.addChannel(start, { handle: "@New", name: "New One" }, "card", 10);
  assert.deepEqual(one.channels, [{ handle: "@New", name: "New One", added: 10, source: "card" }]);
  const { list: two, removed, index } = L.removeChannel(one, key);
  assert.equal(two.channels.length, 0);
  assert.deepEqual(L.restoreChannel(two, removed, index), one);
  assert.deepEqual(start, L.emptyList(), "inputs are not mutated");
});

test("addChannel merges into an existing entry instead of duplicating it", () => {
  const { list, key, prev } = L.addChannel({ v: 1, channels: [D], words: [] }, { id: D.id, name: "Dee" }, "card", 9);
  assert.equal(list.channels.length, 1);
  assert.equal(list.channels[0].name, "Dee");
  assert.deepEqual(prev, D);
  assert.equal(key, L.entryKey(list.channels[0]));
});

test("words: add, edit, remove; duplicates ignored case-insensitively", () => {
  let list = L.addWord(L.emptyList(), "Alpha");
  list = L.addWord(list, "alpha ");
  list = L.addWord(list, "  ");
  assert.deepEqual(list.words, ["Alpha"]);
  list = L.editWord(list, "Alpha", "beta");
  assert.deepEqual(list.words, ["beta"]);
  assert.deepEqual(L.removeWord(list, "BETA").words, []);
});

test("editing a word to nothing or to another listed word never loses it: the list stays as it was", () => {
  const list = { v: 1, channels: [], words: ["alpha", "beta"] };
  assert.deepEqual(L.editWord(list, "beta", "   "), list, "emptied: kept (the list page offers Remove with Undo instead)");
  assert.deepEqual(L.editWord(list, "beta", "Alpha"), list, "made a duplicate of another word: both kept as they were");
  assert.deepEqual(L.editWord(list, "beta", "BETA").words, ["alpha", "BETA"], "its own word in another case is a real edit");
  assert.deepEqual(L.editWord(list, "beta", "gamma ").words, ["alpha", "gamma"]);
});

test("a removed word comes back at its old place", () => {
  const list = { v: 1, channels: [], words: ["a1", "b2", "c3"] };
  const index = list.words.indexOf("b2");
  const removed = L.removeWord(list, "b2");
  assert.deepEqual(L.restoreWord(removed, "b2", index), list);
  assert.deepEqual(L.restoreWord(list, "b2", 0), list, "already there: unchanged");
});

test("a name that is only a handle (a header's '@handle' row) never replaces the stored name", () => {
  assert.equal(L.learnFrom(A, { handle: "@SlopFarm", name: "@SlopFarm" }, "handle"), null);
  assert.equal(L.learnFrom(D, { id: D.id, name: "@dee" }, "id"), null);
});

test("a card with one handle link and one id link: an id-only entry learns the handle and name", () => {
  const v = L.cardVerdict(m, { links: [{ handle: "@deedee" }, { id: D.id }], nameText: "Dee Dee", collab: false, title: "x" });
  assert.equal(v.by, "id");
  assert.deepEqual(v.learn, { handle: "@deedee", name: "Dee Dee" });
});

test("a card with one handle link and one id link: a handle entry learns the id", () => {
  const v = L.cardVerdict(m, { links: [{ handle: "@SlopFarm" }, { id: "UC1111111111111111111111" }], nameText: "Slop Farm TV", collab: false, title: "x" });
  assert.equal(v.by, "handle");
  assert.deepEqual(v.learn, { id: "UC1111111111111111111111" });
});

test("two different handles on one card: nothing is merged, nothing learned from the second", () => {
  const v = L.cardVerdict(m, { links: [{ handle: "@someoneelse" }, { handle: "@SlopFarm" }], nameText: "Someone Else", collab: false, title: "x" });
  assert.equal(v.by, "handle");
  assert.equal(v.learn, null);
});

test("channel page slot: handle from the URL, id from the page's identifier only while it is the page that was loaded", () => {
  assert.deepEqual(L.channelOfPage("/@veritasium/videos", { docPath: "/@veritasium", metaId: "UCHnyfMqiRRG1u-2MsSQLbXA" }), { handle: "@veritasium", id: "UCHnyfMqiRRG1u-2MsSQLbXA" });
  assert.deepEqual(L.channelOfPage("/@kurzgesagt", { docPath: "/@veritasium", metaId: "UCHnyfMqiRRG1u-2MsSQLbXA" }), { handle: "@kurzgesagt" }, "after an in-app navigation the identifier is stale");
  assert.deepEqual(L.channelOfPage("/c/veritasium/videos", { docPath: "/c/veritasium", metaId: "UCHnyfMqiRRG1u-2MsSQLbXA" }), { id: "UCHnyfMqiRRG1u-2MsSQLbXA" });
  assert.deepEqual(L.channelOfPage("/user/1veritasium", { docPath: "/user/1veritasium", metaId: "UCHnyfMqiRRG1u-2MsSQLbXA" }), { id: "UCHnyfMqiRRG1u-2MsSQLbXA" });
  assert.equal(L.channelOfPage("/c/other", { docPath: "/watch", metaId: "UCHnyfMqiRRG1u-2MsSQLbXA" }), null);
  assert.equal(L.channelOfPage("/c/other", { docPath: "/c/other", metaId: "junk" }), null);
  assert.deepEqual(L.channelOfPage("/channel/UCHnyfMqiRRG1u-2MsSQLbXA", { docPath: "/watch", metaId: "UCzzzzzzzzzzzzzzzzzzzzzz" }), { id: "UCHnyfMqiRRG1u-2MsSQLbXA" });
});

test("/c/ and /user/ pages reached in the app: the header's own @handle names the channel when the address has neither handle nor ID", () => {
  assert.deepEqual(L.channelOfPage("/c/veritasium", { docPath: "/watch", metaId: "UCzzzzzzzzzzzzzzzzzzzzzz", headerHandle: "@veritasium" }), { handle: "@veritasium", fromHeader: true });
  assert.deepEqual(L.channelOfPage("/user/1veritasium/videos", { docPath: "/results", headerHandle: " @veritasium " }), { handle: "@veritasium", fromHeader: true });
  assert.equal(L.channelOfPage("/c/other", { docPath: "/watch", headerHandle: "Veritasium" }), null, "a name is not a handle");
  assert.equal(L.channelOfPage("/c/other", { docPath: "/watch", headerHandle: "" }), null);
  assert.deepEqual(L.channelOfPage("/@kurzgesagt", { docPath: "/watch", headerHandle: "@veritasium" }), { handle: "@kurzgesagt" }, "the address wins over a stale header");
  assert.deepEqual(L.channelOfPage("/c/veritasium", { docPath: "/c/veritasium", metaId: "UCHnyfMqiRRG1u-2MsSQLbXA", headerHandle: "@veritasium" }), { id: "UCHnyfMqiRRG1u-2MsSQLbXA" });
  assert.equal(L.channelOfPage("/watch", { docPath: "/watch", headerHandle: "@veritasium" }), null);
});

test("channel header after an in-app move: the name is used and learned only when the header's own @handle is the page's", () => {
  const c = { handle: "@InGeniusOfficial" };
  assert.deepEqual(L.headerSlot(c, { name: "Veritasium", handle: "@veritasium" }), { slot: { handle: "@InGeniusOfficial" }, verified: false }, "stale header: no name at all");
  assert.deepEqual(L.headerSlot(c, { name: "InGenius by Veritasium", handle: "@ingeniusofficial" }), { slot: { handle: "@InGeniusOfficial", name: "InGenius by Veritasium" }, verified: true });
  assert.deepEqual(L.headerSlot(c, { name: "InGenius by Veritasium", handle: "" }), { slot: { handle: "@InGeniusOfficial", name: "InGenius by Veritasium" }, verified: false }, "no @handle row: shown, not learned");
  assert.deepEqual(L.headerSlot({ id: "UCHnyfMqiRRG1u-2MsSQLbXA" }, { name: "Veritasium", handle: "@veritasium" }), { slot: { id: "UCHnyfMqiRRG1u-2MsSQLbXA", name: "Veritasium" }, verified: false }, "/channel/ and /c/ pages: nothing to compare, never learned");
  assert.deepEqual(L.headerSlot(c, { name: "", handle: "@ingeniusofficial" }), { slot: { handle: "@InGeniusOfficial" }, verified: true });
});

test("/c/ and /user/ pages named by their own header: the header can't vouch for itself, so the name is shown but never learned", () => {
  const c = L.channelOfPage("/user/1veritasium", { docPath: "/results", headerHandle: "@veritasium" });
  assert.deepEqual(L.headerSlot(c, { name: "Veritasium", handle: "@veritasium" }), { slot: { handle: "@veritasium", name: "Veritasium" }, verified: false });
  assert.deepEqual(L.headerSlot(c, { name: "Veritasium", handle: "@VERITASIUM" }).verified, false);
  assert.deepEqual(L.headerSlot({ handle: "@veritasium" }, { name: "Veritasium", handle: "@veritasium" }).verified, true, "a handle from the address is still checked against the header");
});

test("after an in-app move the page is read only once the header is the new channel's", () => {
  const nav = { start: 1000, finish: null, root: "user/minutephysics", handles: ["minutephysics"] };
  const read = (n, now, pathname, headerHandle) => L.pageWait(n, { now, pathname, headerHandle });
  assert.equal(read(null, 0, "/user/1veritasium", "@minutephysics"), 0, "a full page load has no move to wait for");
  assert.ok(read(nav, 1300, "/user/minutephysics", "@minutephysics") > 0, "between yt-navigate-start and yt-navigate-finish nothing is read");
  const done = { ...nav, finish: 1400 };
  assert.ok(read(done, 1450, "/user/1veritasium", "@minutephysics") > 0, "the header still shows the channel just left");
  assert.equal(read(done, 1450, "/user/1veritasium", "@veritasium"), 0, "the header changed to another channel");
  assert.equal(read(done, 2400, "/user/1veritasium", "@minutephysics"), 0, "same handle after a second: a move between two addresses of one channel");
  assert.ok(read(done, 1450, "/user/1veritasium", "") > 0, "an empty header is not read yet");
  assert.equal(read(done, 1450, "/user/minutephysics/videos", "@minutephysics"), 0, "a tab of the same channel");
  assert.ok(read(done, 2400, "/@veritasium", "@minutephysics") > 0, "an address with a handle waits for a header that agrees with it");
  assert.equal(read(done, 4400, "/@veritasium", "@other"), 0, "…for three seconds at most");
  assert.equal(read(done, 1450, "/@veritasium", "@Veritasium"), 0);
  assert.equal(read(done, 1450, "/watch", ""), 0, "not a channel page");
  assert.equal(read(nav, 6100, "/user/minutephysics", "@minutephysics"), 0, "a move that never finished stops blocking after five seconds");
  const chain = { start: 5000, finish: 5300, root: "user/1veritasium", handles: ["minutephysics"] };
  assert.equal(read(chain, 5310, "/user/vsauce", "@vsauce"), 0, "A to B to C with C's header shown at once");
  assert.ok(read(chain, 5310, "/user/vsauce", "@minutephysics") > 0, "A to B to C while A's header is still on screen");
});

test("page key: what counts as another page for the page button", () => {
  assert.equal(L.pageKey("/@veritasium", ""), "/@veritasium");
  assert.equal(L.pageKey("/user/minutephysics", "?app=desktop"), "/user/minutephysics");
  assert.equal(L.pageKey("/watch", "?v=abc&t=30s&list=PL1&index=3"), "/watch?v=abc");
  assert.notEqual(L.pageKey("/watch", "?v=abc"), L.pageKey("/watch", "?v=xyz"));
  assert.equal(L.pageKey("/results", "?search_query=cats&sp=EgIQAQ"), "/results?search_query=cats");
  assert.notEqual(L.pageKey("/c/inanutshell", ""), L.pageKey("/user/minutephysics", ""));
});

test("Back/Forward between channel pages: a move first seen at yt-navigate-finish waits for the header like a forward move", () => {
  const back = { start: 1000, finish: 1000, root: "c/inanutshell", handles: ["vsauce"] };
  const read = (n, now, pathname, headerHandle) => L.pageWait(n, { now, pathname, headerHandle });
  assert.ok(read(back, 1010, "/user/minutephysics", "@Vsauce") > 0, "header of the page just left");
  assert.equal(read(back, 1060, "/user/minutephysics", "@MinutePhysics"), 0, "the page's own header");
  assert.ok(read({ ...back, root: "user/minutephysics", handles: ["minutephysics"] }, 1010, "/@Vsauce", "@MinutePhysics") > 0, "a handle in the address waits for a header that agrees");
});

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
test("grid ⊘ spot without an avatar: right after the name and badge, never on them, at least 24 px from every YouTube button; nothing fits → no ⊘ (never the thumbnail corner)", () => {
  const box = rect(96, 340, 315, 660);
  const row = rect(96, 596, 234, 616);
  const end = rect(219, 600, 231, 612);
  assert.deepEqual(L.pinSpot({ box, row, end, buttons: [] }), { kind: "pin", left: 139, top: 254 }, "free: 4 px after the badge, centred on the row");
  assert.deepEqual(L.pinSpot({ box, row, end, buttons: [rect(285, 566, 325, 606)] }), { kind: "pin", left: 139, top: 254 }, "⋮ 26 px away");
  assert.equal(L.pinSpot({ box, row, end, buttons: [rect(275, 566, 315, 606)] }).kind, "none", "⋮ 16 px away");
  assert.equal(L.pinSpot({ box: rect(813, 357, 976, 642), row: rect(813, 578, 976, 598), end: rect(962, 581, 976, 595), buttons: [rect(946, 526, 986, 566)] }).kind, "none", "/podcasts at 1000: ⋮ above-right, 10 px from where ⊘ would go");
  assert.equal(L.pinSpot({ box: rect(813, 357, 976, 642), row: rect(813, 578, 976, 598), end: rect(962, 581, 976, 595), buttons: [] }).kind, "none", "no room inside the card after the badge");
  assert.equal(L.pinSpot({ box: rect(16, 377, 299, 624), row: rect(16, 586, 299, 604), end: rect(233, 588, 247, 602), buttons: [rect(259, 584, 299, 624)] }).kind, "none", "watch grid: ⋮ level with the name row");
  assert.deepEqual(L.pinSpot({ box: rect(16, 377, 299, 624), row: rect(16, 565, 254, 583), end: rect(43, 567, 57, 581), buttons: [rect(259, 563, 299, 603)] }), { kind: "pin", left: 45, top: 185 });
  assert.deepEqual(L.pinSpot({ box, row: rect(96, 596, 234, 616), end: rect(150, 600, 400, 612), buttons: [] }).kind, "pin", "a name clipped by its row: after the row's visible end");
  const menu = L.menuSlot({ left: 325, top: 566, right: 325, bottom: 566 });
  assert.deepEqual(menu, { left: 285, right: 325, top: 566, bottom: 606 }, "⋮ not drawn yet: its empty slot marks where it will be");
  assert.equal(L.pinSpot({ box, row, end, buttons: [L.menuSlot({ left: 315, top: 566 })] }).kind, "none", "an undrawn ⋮ 16 px away counts like a drawn one");
  assert.deepEqual(L.pinSpot({ rtl: true, box: rect(100, 0, 400, 300), row: rect(200, 200, 400, 220), end: rect(250, 200, 300, 220), buttons: [] }), { kind: "pin", right: 154, top: 198 });
});

test("grid ⊘ spot under the channel avatar first: centred 6 px below it, inside the card, at most 8 px below the card when no gap is known, 24 px from every button", () => {
  const box = rect(16, 100, 300, 360);
  const row = rect(64, 300, 250, 320);
  const end = rect(200, 303, 214, 317);
  const avatar = rect(16, 300, 52, 336);
  assert.deepEqual(L.pinSpot({ box: rect(16, 100, 300, 380), row, end, avatar, buttons: [rect(268, 270, 308, 310)] }), { kind: "pin", left: 6, top: 242 }, "under the avatar, ⋮ far away");
  assert.deepEqual(L.pinSpot({ box: rect(16, 100, 300, 358), row, end, avatar, buttons: [] }), { kind: "pin", left: 6, top: 242 }, "may hang 8 px below the card (row gap)");
  assert.deepEqual(L.pinSpot({ box: rect(16, 100, 300, 357), row, end, avatar, buttons: [] }), { kind: "pin", left: 202, top: 198 }, "9 px below the card: falls back to after the name");
  assert.deepEqual(L.pinSpot({ box, row, end, avatar, buttons: [rect(16, 300, 52, 336)] }), { kind: "pin", left: 202, top: 198 }, "the avatar is part of a button (collab stack): after the name");
  assert.deepEqual(L.pinSpot({ box: rect(30, 100, 300, 360), row, end, avatar, buttons: [] }), { kind: "pin", left: 188, top: 198 }, "the spot would stick out of the card: after the name");
  assert.deepEqual(L.pinSpot({ box: rect(16, 100, 300, 340), row: rect(64, 300, 300, 320), end: rect(280, 303, 300, 317), avatar, buttons: [] }), { kind: "none" }, "neither fits: no ⊘");
  assert.deepEqual(L.pinSpot({ rtl: true, box: rect(16, 100, 300, 360), row: rect(66, 300, 252, 320), end: rect(100, 303, 114, 317), avatar: rect(264, 300, 300, 336), buttons: [] }), { kind: "pin", right: 6, top: 242 }, "RTL: centred under the avatar on the right");
});

test("under-avatar ⊘ may hang into the gap below the card (the card's margin-bottom) while it keeps 8 px clear of the next row; without a known gap, 8 px at most", () => {
  const box = rect(96, 1917, 622, 2268);
  const avatar = rect(96, 2225, 132, 2261);
  const row = rect(140, 2249, 510, 2269);
  const end = rect(140, 2251, 206, 2267);
  const next = rect(210, 2253, 222, 2265);
  const kebab = rect(591, 2219, 631, 2259);
  const live = { box, row, end, avatar, next, buttons: [kebab] };
  const s = L.pinSpot({ ...live, below: 32 });
  assert.deepEqual(s, { kind: "pin", left: 6, top: 350 }, "live Subs RU, one-line title, 32 px row gap: ⊘ 6 px under the avatar, 23 px into the gap");
  assert.ok(box.bottom + 32 - (box.top + s.top + 24) >= 8, "…at least 8 px clear of the next row");
  assert.deepEqual(L.pinSpot({ ...live, below: 31 }), { kind: "pin", left: 6, top: 350 }, "31 px gap: exactly 8 px clear");
  assert.deepEqual(L.pinSpot({ ...live, below: 30 }), { kind: "none" }, "30 px gap: 7 px clear is too close to the next row");
  assert.deepEqual(L.pinSpot({ ...live, below: 0 }), { kind: "none" }, "no gap below the card: at most 8 px below it, as before");
  assert.deepEqual(L.pinSpot(live), { kind: "none" }, "gap unknown: at most 8 px below the card");
  assert.deepEqual(L.pinSpot({ ...live, below: NaN }), { kind: "none" }, "unreadable gap counts as none");
  assert.deepEqual(L.pinSpot({ ...live, below: 32, buttons: [kebab, avatar] }), { kind: "none" }, "an avatar that is also passed as a button blocks its own spot (the caller exempts the avatar and a button that wraps it)");
  assert.deepEqual(L.pinSpot({ ...live, box: rect(96, 1917, 622, 2321), below: 32, buttons: [kebab, rect(140, 2277, 340, 2313)] }), { kind: "pin", left: 6, top: 350 }, "R1-02 premiere: «Прислать уведомление» sits below the name row from the row start, 14 px from the spot: 12 px clearance is enough, ⊘ under the avatar");
  assert.deepEqual(L.pinSpot({ rtl: true, box: rect(96, 1917, 622, 2268), row: rect(208, 2249, 578, 2269), end: rect(512, 2251, 578, 2267), avatar: rect(586, 2225, 622, 2261), next: rect(496, 2253, 508, 2265), buttons: [rect(87, 2219, 127, 2259)], below: 32 }), { kind: "pin", right: 6, top: 350 }, "RTL: the same under the avatar on the right");
});

test("R1-02 the 12 px clearance is only for a button entirely below the name row and starting at or after the row start (a reminder), only for the under-avatar spot; ⋮ and anything else keep 24 px", () => {
  const box = rect(96, 1917, 622, 2321);
  const avatar = rect(96, 2225, 132, 2261);
  const row = rect(140, 2249, 510, 2269);
  const end = rect(140, 2251, 206, 2267);
  const next = rect(210, 2253, 222, 2265);
  const kebab = rect(591, 2219, 631, 2259);
  const live = { box, row, end, avatar, next, below: 32 };
  assert.deepEqual(L.pinSpot({ ...live, buttons: [kebab, rect(140, 2277, 340, 2313)] }), { kind: "pin", left: 6, top: 350 }, "live 1728 px: Notify 14 px away");
  assert.deepEqual(L.pinSpot({ ...live, buttons: [kebab, rect(144, 2277, 344, 2313)] }), { kind: "pin", left: 6, top: 350 }, "Notify 18 px away (measured live in the mock at 1728)");
  assert.deepEqual(L.pinSpot({ ...live, buttons: [kebab, rect(137, 2277, 337, 2313)] }), { kind: "none" }, "a button below the row that starts 3 px before the row start: 24 px applies, 11 px is too close");
  assert.deepEqual(L.pinSpot({ ...live, buttons: [kebab, rect(136.5, 2277, 336, 2313)] }), { kind: "none" }, "…sub-pixel: starting more than 0.5 px before the row start is not a reminder");
  assert.deepEqual(L.pinSpot({ ...live, buttons: [kebab, rect(140, 2268, 340, 2304)] }), { kind: "none" }, "a button that starts above the row bottom (level with the name row): 24 px applies");
  assert.deepEqual(L.pinSpot({ ...live, buttons: [kebab, rect(137, 2268, 337, 2304), rect(140, 2277, 340, 2313)] }), { kind: "none" }, "one close non-reminder button is enough to refuse the spot");
  assert.deepEqual(L.pinSpot({ ...live, buttons: [kebab, rect(96, 2306, 132, 2342)] }), { kind: "none" }, "a button under the avatar column, 15 px below the spot: not a reminder, 24 px applies");
  assert.deepEqual(L.pinSpot({ rtl: true, box, row: rect(208, 2249, 578, 2269), end: rect(512, 2251, 578, 2267), avatar: rect(586, 2225, 622, 2261), next: rect(496, 2253, 508, 2265), below: 32, buttons: [rect(87, 2219, 127, 2259), rect(378, 2277, 578, 2313)] }), { kind: "pin", right: 6, top: 350 }, "RTL: Notify ends at the row's right edge, 14 px from the spot");
  assert.deepEqual(L.pinSpot({ ...live, avatar: null, buttons: [kebab, rect(140, 2277, 340, 2313)] }).kind, "none", "without an avatar the after-name spot keeps 24 px from Notify (here the views text leaves no room anyway)");
  assert.deepEqual(L.pinSpot({ box: rect(912, 68, 1264, 192), row: rect(1144, 130, 1264, 148), end: rect(1144, 130, 1160, 148), foot: rect(1144, 68, 1264, 140), buttons: [rect(1180, 150, 1220, 190)] }), { kind: "none" }, "sidebar: ⋮ below the row 12–24 px from the foot spot still blocks it (24 px, not 12)");
});

test("R1-03 / R1.1 grid cards: after-name first, then the third spot under the text (foot), then none; it may hang into the gap below the card only while it keeps 8 px clear of the next row", () => {
  const box = rect(96, 357, 259, 642);
  const row = rect(96, 578, 259, 598);
  const end = rect(96, 580, 259, 596);
  const foot = rect(96, 532, 259, 642);
  const kebab = rect(229, 526, 269, 566);
  const live = { box, row, end, foot, buttons: [kebab], footLast: true };
  assert.deepEqual(L.pinSpot({ ...live, below: 0 }), { kind: "none" }, "live /podcasts at 1000 px, three rows fill the card, nothing known below: no ⊘ (as before)");
  const s = L.pinSpot({ ...live, below: 40 });
  assert.deepEqual(s, { kind: "pin", left: 0, top: 289, foot: true }, "a 40 px gap below: ⊘ 4 px under the last row at the text start");
  assert.ok(box.bottom + 40 - (box.top + s.top + 24) >= 8, "…at least 8 px clear of the next row");
  assert.deepEqual(L.pinSpot({ ...live, below: 35 }), { kind: "pin", left: 0, top: 288, foot: true }, "a 35 px gap: as low as 8 px clear allows");
  assert.deepEqual(L.pinSpot({ ...live, below: 30 }), { kind: "none" }, "a 30 px gap: the spot would come within 8 px of the next row or overlap the text");
  assert.deepEqual(L.pinSpot({ box: rect(16, 379, 299, 622), row: rect(16, 584, 299, 602), end: rect(16, 586, 299, 600), foot: rect(16, 546, 299, 622), buttons: [rect(259, 582, 299, 622)], below: 32, footLast: true }), { kind: "pin", left: 0, top: 243, foot: true }, "live watch grid at 1280 px (name fills the row, 32 px row gap): under the text, 8 px clear of the next row, 219 px from ⋮");
  const roomy = { box: rect(264, 301, 539, 698), row: rect(264, 612, 534, 632), end: rect(264, 614, 380, 630), foot: rect(264, 588, 534, 676), buttons: [rect(509, 582, 549, 622)], below: 40 };
  assert.deepEqual(L.pinSpot({ ...roomy, footLast: true }), { kind: "pin", left: 120, top: 309 }, "live /podcasts at 1728 px: after-name fits, so it stays there (grid order)");
  assert.deepEqual(L.pinSpot(roomy), { kind: "pin", left: 0, top: 379, foot: true }, "sidebar order (default) is unchanged: under the text first");
  assert.deepEqual(L.pinSpot({ box: rect(905, 68.4, 1249, 189.6), row: rect(1144, 130.4, 1249, 148.4), end: rect(1144, 130.4, 1200, 148.4), foot: rect(1144, 68.4, 1249, 165.6), buttons: [rect(1209, 149.6, 1249, 189.6)], below: 8 }), { kind: "pin", left: 239, top: 98, foot: true }, "sub-pixel fractional sidebar: button top never overlaps foot.bottom (68.4 + 98 = 166.4 >= 165.6)");
  assert.deepEqual(L.pinSpot({ ...live, below: 40, buttons: [kebab, rect(96, 650, 136, 690)] }), { kind: "none" }, "a button under the text: neither spot is clear");
  assert.deepEqual(L.pinSpot({ ...live, rtl: true, row: rect(96, 578, 259, 598), end: rect(96, 580, 259, 596), buttons: [rect(86, 526, 126, 566)], below: 40 }), { kind: "pin", right: 0, top: 289, foot: true }, "RTL: under the text at its right edge");
});

test("R1-08 a collab avatar stack is the avatar when it is 24–48 px tall, at least 24 px wide and at most 1.6× as wide as tall; a single avatar keeps the square rule", () => {
  const row = rect(64, 300, 250, 320);
  const head = 270;
  assert.equal(L.avatarBeside(rect(20, 272, 52, 304), row, { head, stack: true }), true, "live Subs: 32×32 stack");
  assert.equal(L.avatarBeside(rect(4, 272, 55, 304), row, { head, stack: true }), true, "51×32 (1.59×)");
  assert.equal(L.avatarBeside(rect(4, 272, 56, 304), row, { head, stack: true }), false, "52×32 (1.625×): too wide, next spot");
  assert.equal(L.avatarBeside(rect(20, 272, 52, 294), row, { head, stack: true }), false, "22 px tall: too small");
  assert.equal(L.avatarBeside(rect(40, 272, 62, 302), row, { head, stack: true }), false, "22 px wide: too small");
  assert.equal(L.avatarBeside(rect(10, 272, 60, 322), row, { head, stack: true }), false, "50 px tall: too big");
  assert.equal(L.avatarBeside(rect(4, 272, 55, 304), row, { head }), false, "51×32 is not a single avatar");
  assert.equal(L.avatarBeside(rect(70, 272, 102, 304), row, { head, stack: true }), false, "not left of the name row");
  assert.equal(L.avatarBeside(rect(20, 260, 52, 292), row, { head, stack: true }), false, "starts 10 px above the title");
  assert.equal(L.avatarBeside(rect(260, 272, 292, 304), row, { head, stack: true, rtl: true }), true, "RTL: right of the row");
});

test("R1-01 a button that wraps the avatar (within 2 px on every side) is the avatar's own control, not a button to keep away from", () => {
  const stack = rect(96, 2225, 128, 2257);
  assert.equal(L.wraps(rect(96, 2225, 128, 2257), stack), true, "same box");
  assert.equal(L.wraps(rect(94, 2223, 130, 2259), stack), true, "2 px larger on every side");
  assert.equal(L.wraps(rect(93, 2225, 128, 2257), stack), false, "3 px wider on the left");
  assert.equal(L.wraps(rect(96, 2225, 128, 2290), stack), false, "reaches down to where ⊘ goes");
  assert.equal(L.wraps(rect(96, 1917, 622, 2321), stack), false, "a button around the whole card");
});

test("after-name ⊘ never covers the rest of a one-line row (name · views · date): it needs PIN_AFTER clear on both sides, else no ⊘", () => {
  const box = rect(1179, 148, 1704, 521);
  const row = rect(1223, 479, 1660, 499);
  const end = rect(1223, 481, 1290, 497);
  assert.deepEqual(L.pinSpot({ box, row, end, next: rect(1294, 482, 1308, 496), buttons: [] }), { kind: "none" }, "live Subs 1728 px: the ▷ views icon starts 4 px after the name");
  assert.deepEqual(L.pinSpot({ box, row, end, next: rect(1314, 481, 1360, 497), buttons: [] }), { kind: "none" }, "views text 24 px after the name: ⊘ would touch it");
  assert.deepEqual(L.pinSpot({ box, row, end, next: rect(1322, 481, 1360, 497), buttons: [] }), { kind: "pin", left: 115, top: 329 }, "32 px free after the name: fits with 4 px on both sides");
  assert.deepEqual(L.pinSpot({ box, row, end, next: null, buttons: [] }), { kind: "pin", left: 115, top: 329 }, "nothing after the name in the row");
  const avatar = rect(1179, 455, 1215, 491);
  assert.deepEqual(L.pinSpot({ box, row, end, avatar, next: rect(1294, 482, 1308, 496), buttons: [] }), { kind: "pin", left: 6, top: 349 }, "under the avatar still wins on that row");
  assert.deepEqual(L.pinSpot({ rtl: true, box: rect(100, 0, 400, 300), row: rect(200, 200, 400, 220), end: rect(250, 200, 300, 220), next: rect(230, 202, 246, 218), buttons: [] }), { kind: "none" }, "RTL: views just left of the name");
  assert.deepEqual(L.pinSpot({ rtl: true, box: rect(100, 0, 400, 300), row: rect(200, 200, 400, 220), end: rect(250, 200, 300, 220), next: rect(200, 202, 218, 218), buttons: [] }), { kind: "pin", right: 154, top: 198 }, "RTL: 32 px free");
});

test("sidebar ⊘: under the card's text at its start, ≥ 24 px from the ⋮ YouTube puts at the bottom right; never the after-name spot 1 px above ⋮", () => {
  const box = rect(912, 68, 1264, 192);
  const row = rect(1144, 130, 1264, 148);
  const end = rect(1144, 130, 1194, 148);
  const kebab = rect(1224, 152, 1264, 192);
  const foot = rect(1144, 68, 1264, 168);
  assert.deepEqual(L.pinSpot({ box, row, end, buttons: [kebab] }), { kind: "none" }, "live sidebar 1280 px: after the name the ⊘ would be 2 px from ⋮");
  const s = L.pinSpot({ box, row, end, foot, buttons: [kebab] });
  assert.deepEqual(s, { kind: "pin", left: 232, top: 100, foot: true }, "three-line title: the 24 px left under the text, flush with the card bottom");
  assert.ok(kebab.left - (box.left + s.left + 24) >= 24, "…56 px left of ⋮");
  assert.deepEqual(L.pinSpot({ box: rect(912, 439, 1264, 562), row: rect(1144, 481, 1264, 499), end: rect(1144, 481, 1220, 499), foot: rect(1144, 439, 1264, 519), buttons: [rect(1224, 522, 1264, 562)] }), { kind: "pin", left: 232, top: 84, foot: true }, "two-line title: 4 px under the text");
  assert.deepEqual(L.pinSpot({ box: rect(0, 0, 475, 167), row: rect(309, 62, 475, 80), end: rect(309, 62, 385, 80), foot: rect(309, 0, 475, 100), buttons: [rect(435, 127, 475, 167)] }), { kind: "pin", left: 309, top: 104, foot: true }, "1728 px: room after the name too, but the spot under the text comes first, so every card has ⊘ in the same place");
  assert.deepEqual(L.pinSpot({ box, row, end, foot: rect(1144, 68, 1264, 175), buttons: [kebab] }), { kind: "none" }, "17 px under the text: no room, and after the name is too close to ⋮");
  assert.deepEqual(L.pinSpot({ box, row, end, foot, buttons: [rect(1144, 152, 1184, 192)] }), { kind: "none" }, "a button under the text: neither spot is clear");
  assert.deepEqual(L.pinSpot({ rtl: true, box: rect(0, 0, 352, 124), row: rect(0, 62, 120, 80), end: rect(70, 62, 120, 80), foot: rect(0, 0, 120, 100), buttons: [rect(0, 84, 40, 124)] }), { kind: "pin", right: 232, top: 100, foot: true }, "RTL: under the text at its right edge, ⋮ at the bottom left");
});

test("sidebar ⊘ under the text: sub-pixel layout still fits; it may hang into the gap below the card only while it keeps 8 px clear of the next card", () => {
  const row = rect(1144, 130, 1264, 148);
  const end = rect(1144, 130, 1194, 148);
  const kebab = rect(1224.2, 152.3, 1264.2, 192.3);
  assert.deepEqual(L.pinSpot({ box: rect(912, 68.3, 1264, 192.3), row, end, foot: rect(1144, 68.3, 1264, 168.8), buttons: [kebab] }), { kind: "pin", left: 232, top: 100, foot: true }, "live 1280 px, cards loaded on scroll: 23.5 px under the text");
  const tight = { box: rect(912, 68, 1264, 192), row, end, foot: rect(1144, 68, 1264, 177), buttons: [rect(1224, 152, 1264, 192)] };
  assert.deepEqual(L.pinSpot({ ...tight, below: 8 }), { kind: "none" }, "15 px under the text, YouTube's 8 px between sidebar cards: no room without touching the next card");
  assert.deepEqual(L.pinSpot({ ...tight, below: 32 }), { kind: "pin", left: 232, top: 113, foot: true }, "a 32 px gap: 4 px under the text, 13 px into the gap, 19 px clear of the next card");
  assert.deepEqual(L.pinSpot({ ...tight, below: 20 }), { kind: "pin", left: 232, top: 112, foot: true }, "a 20 px gap: as low as 8 px clear of the next card allows");
  assert.deepEqual(L.pinSpot({ ...tight, below: 18 }), { kind: "pin", left: 232, top: 110, foot: true }, "an 18 px gap: right under the text, 8 px clear of the next card");
  assert.deepEqual(L.pinSpot({ ...tight, below: 12 }), { kind: "none" }, "a 12 px gap: 4 px of spill is not enough");
  assert.deepEqual(L.pinSpot({ ...tight, below: NaN }), { kind: "none" }, "unreadable gap counts as none");
});

test("the avatar for the under-avatar ⊘: a 24–48 px square beside the name row, level with the title or below it, never a square link up in the thumbnail", () => {
  const row = rect(64, 300, 250, 320);
  const head = 270;
  assert.equal(L.avatarBeside(rect(16, 270, 52, 306), row, { head }), true, "36 px avatar level with the title");
  assert.equal(L.avatarBeside(rect(16, 266, 52, 302), row, { head }), true, "4 px above the title still counts");
  assert.equal(L.avatarBeside(rect(16, 265, 52, 301), row, { head }), false, "5 px above the title: not the lockup avatar");
  assert.equal(L.avatarBeside(rect(16, 110, 48, 142), row, { head }), false, "a square channel link in the thumbnail corner");
  assert.equal(L.avatarBeside(rect(16, 270, 36, 290), row, { head }), false, "20 px: too small");
  assert.equal(L.avatarBeside(rect(16, 270, 66, 320), row, { head }), false, "50 px: too big");
  assert.equal(L.avatarBeside(rect(16, 270, 52, 300), row, { head }), false, "not square");
  assert.equal(L.avatarBeside(rect(40, 270, 76, 306), row, { head }), false, "overlaps the row");
  assert.equal(L.avatarBeside(rect(264, 270, 300, 306), row, { rtl: true, head }), true, "RTL: right of the row");
  assert.equal(L.avatarBeside(rect(16, 270, 52, 306), row, { rtl: true, head }), false, "RTL: left of the row is not beside it");
  assert.equal(L.avatarBeside(rect(16, 110, 48, 142), row, {}), true, "no title found: only the side and size count");
});

test("page kinds: a /playlist page is its own kind, not a channel page or a surface", () => {
  assert.equal(L.pageOf("/playlist"), "playlist");
  assert.equal(L.pageOf("/@someone/playlists"), "channel");
  assert.equal(L.pageOf("/watch"), "watch");
  assert.equal(L.pageOf("/feed/playlists"), "other");
});
