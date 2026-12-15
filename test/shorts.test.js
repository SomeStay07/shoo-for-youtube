const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib.js");

const root = path.join(__dirname, "..");
const { FAST_MS, DECIDE_MS, MAX_IN_ROW, PICK_MS } = L.SHORTS;
const list = (channels, extra = {}) => ({ v: 1, channels: channels.map((c) => ({ added: 1, source: "card", ...c })), words: ["farm"], ...extra });
const M = L.shortsMatcher(list([{ handle: "@farm", name: "Farm" }, { handle: "@spam" }, { name: "Only A Name" }, { id: "UCaaaaaaaaaaaaaaaaaaaaaa" }]));
const farm = { handle: "@farm" };
const ok = { handle: "@ok" };

function play(visit, reels, m = M) {
  const out = [];
  for (const r of reels) {
    const s = L.shortsStep(visit, { ad: false, picked: false, ...r }, m);
    visit = s.visit;
    out.push(s);
  }
  return { visit, out, acts: out.map((s) => s.act) };
}

test("timing constants: 400 ms fast window, 1500 ms decision timeout, stop after 3, '!' after 5", () => {
  assert.deepEqual([FAST_MS, DECIDE_MS, MAX_IN_ROW, L.SHORTS.BROKEN_AFTER], [400, 1500, 3, 5]);
  assert.ok(Object.isFrozen(L.SHORTS));
});

test("shortsId reads the reel id from /shorts/<id> only", () => {
  assert.equal(L.shortsId("/shorts/VSgaeNjV2nE"), "VSgaeNjV2nE");
  assert.equal(L.shortsId("/shorts/eXoKJ-z1ES8"), "eXoKJ-z1ES8");
  for (const p of ["/shorts", "/shorts/", "/watch", "/@farm/shorts", "/results"]) assert.equal(L.shortsId(p), null, p);
});

test("source rule P: the panel link counts only if it changed from the nav-start baseline within 400 ms of the URL change", () => {
  const base = { since: 1000, panelBase: "/@prev" };
  assert.deepEqual(L.reelChannel({ ...base, now: 1021, panel: "/@farm", panelAt: 1021 }), { state: "known", channel: { handle: "@farm" }, via: "panel" });
  assert.deepEqual(L.reelChannel({ ...base, now: 1002, panel: "/@farm", panelAt: 998 }), { state: "known", channel: { handle: "@farm" }, via: "panel" }, "changed 2 ms before the URL, after nav-start");
  assert.deepEqual(L.reelChannel({ ...base, now: 1600, panel: "/@farm", panelAt: 1401 }), { state: "wait" }, "changed after the window: not proof");
  assert.deepEqual(L.reelChannel({ ...base, now: 1100, panel: "/@prev", panelAt: null }), { state: "wait" }, "unchanged panel: same channel or stale, not proof");
  assert.deepEqual(L.reelChannel({ ...base, now: 1100, panel: "/@PREV", panelAt: 1050 }), { state: "wait" }, "a re-render of the same channel is not a change");
  assert.deepEqual(L.reelChannel({ ...base, now: 1100, panel: null, panelAt: 1040 }), { state: "wait" }, "a cleared panel is not a channel");
  assert.deepEqual(L.reelChannel({ ...base, now: 1100, panel: "/watch?v=x", panelAt: 1040 }), { state: "wait" }, "a non-channel link is not a channel");
});

test("source rule P: otherwise a bar link node that is new since nav-start; a stale bar never counts", () => {
  const base = { since: 1000, panelBase: "/@farm", panel: "/@farm" };
  assert.deepEqual(L.reelChannel({ ...base, now: 1010, bar: "/@farm/shorts", barFresh: false }), { state: "wait" }, "stale bar of the previous reel");
  assert.deepEqual(L.reelChannel({ ...base, now: 2010, bar: "/@farm/shorts", barFresh: true }), { state: "known", channel: { handle: "@farm" }, via: "bar" }, "same channel in a row: new bar node");
  assert.deepEqual(L.reelChannel({ ...base, now: 1030, bar: "/@ok/shorts", barFresh: true }), { state: "known", channel: { handle: "@ok" }, via: "bar" });
  assert.deepEqual(L.reelChannel({ since: 1000, panelBase: null, panel: "/@ok", panelAt: 1020, now: 1030, bar: "/@farm/shorts", barFresh: false }).channel, { handle: "@ok" }, "panel wins over a stale bar");
});

test("source rule P: nothing proven within 1500 ms gives none (fail open)", () => {
  assert.deepEqual(L.reelChannel({ since: 0, now: DECIDE_MS - 1, panelBase: "/@a", panel: "/@a" }), { state: "wait" });
  assert.deepEqual(L.reelChannel({ since: 0, now: DECIDE_MS, panelBase: "/@a", panel: "/@a", bar: "/@a/shorts", barFresh: false }), { state: "none", ad: false });
});

test("source rule P, ad guard: while ad tags are in the overlay nothing is decided, even a fresh link; at timeout it is an ad, not a miss", () => {
  const s = { since: 0, panelBase: "/@prev", panel: "/@farm", panelAt: 20, bar: "/@farm/shorts", barFresh: true, ad: true };
  assert.deepEqual(L.reelChannel({ ...s, now: 100 }), { state: "wait" });
  assert.deepEqual(L.reelChannel({ ...s, now: DECIDE_MS }), { state: "none", ad: true });
  assert.deepEqual(L.reelChannel({ ...s, ad: false, now: 900 }).via, "panel", "S1-13: ad tags gone, the panel change was inside the window");
});

test("matcher: channels by @handle (and UC id if a source ever gives one); never names, words or allowed channels", () => {
  assert.ok(L.reelListed(M, { handle: "@farm" }));
  assert.ok(L.reelListed(M, { handle: "@FARM" }), "case-insensitive like the rest of Shoo");
  assert.ok(!L.reelListed(M, { handle: "@ok" }));
  assert.ok(!L.reelListed(M, { handle: "@Only A Name" }), "S1-20: name-only entries never match");
  assert.ok(!L.reelListed(M, { name: "Only A Name" }));
  assert.ok(!L.reelListed(M, { handle: "@aaaaaaaaaaaaaaaaaaaaaaa" }), "S1-24: a UC-only entry has no handle to compare");
  assert.ok(L.reelListed(M, { id: "UCaaaaaaaaaaaaaaaaaaaaaa" }), "S1-24: it matches only if the source gives a UC id");
  assert.ok(!L.reelListed(M, null));
  const allowed = L.shortsMatcher(list([{ handle: "@farm" }], { allow: [{ handle: "@farm", added: 1, source: "card" }] }));
  assert.ok(!L.reelListed(allowed, farm), "S1-21: a channel in 'Words don't hide' is never skipped");
  assert.equal(L.shortsMatcher(undefined).size, 0);
});

test("S1-01/S1-02/S1-09: listed reels are skipped, full notice first, short after, the count grows per skip", () => {
  const { acts, out, visit } = play(L.shortsVisit(), [{ id: "a", channel: farm }, { id: "b", channel: farm }]);
  assert.deepEqual(acts, ["skip", "skip"]);
  assert.deepEqual(out.map((s) => s.notice), ["first", "short"]);
  assert.equal(visit.inRow, 2);
});

test("S1-10: unlisted reels are never skipped and reset the count", () => {
  const { acts, visit } = play(L.shortsVisit(), [{ id: "a", channel: farm }, { id: "b", channel: ok }, { id: "c", channel: ok }]);
  assert.deepEqual(acts, ["skip", "play", "play"]);
  assert.equal(visit.inRow, 0);
});

test("S1-03: unknown channel = zero skips, ten reels in a row", () => {
  const { acts } = play(L.shortsVisit(), Array.from({ length: 10 }, (_, i) => ({ id: `u${i}`, channel: null })));
  assert.deepEqual(acts, Array(10).fill("play"));
});

test("S1-11/G2: an id already seen this visit is never skipped (going back up)", () => {
  const { acts, out } = play(L.shortsVisit(), [{ id: "a", channel: ok }, { id: "b", channel: farm }, { id: "a", channel: ok }, { id: "b", channel: farm }]);
  assert.deepEqual(acts, ["play", "skip", "play", "play"]);
  assert.equal(out[3].why, "seen");
});

test("S1-12: an ad reel is never skipped and doesn't touch the count", () => {
  const { acts, visit } = play(L.shortsVisit(), [{ id: "a", channel: farm }, { id: "ad", channel: null, ad: true }, { id: "b", channel: farm }]);
  assert.deepEqual(acts, ["skip", "play", "skip"]);
  assert.equal(visit.inRow, 2);
});

test("S1-14: the Short I opened plays even if listed; the next listed reel is skipped", () => {
  const { acts, out } = play(L.shortsVisit({ picked: "a" }), [{ id: "a", channel: farm }, { id: "b", channel: farm }]);
  assert.deepEqual(acts, ["play", "skip"]);
  assert.equal(out[0].why, "picked");
});

test("S1-14: a reel reached by clicking its link inside the feed counts as opened", () => {
  const { acts } = play(L.shortsVisit(), [{ id: "a", channel: farm, picked: true }]);
  assert.deepEqual(acts, ["play"]);
});

test("S1-15: YouTube-picked first reel (guide entry, bare /shorts) is skipped when listed", () => {
  assert.deepEqual(play(L.shortsVisit({ picked: null }), [{ id: "a", channel: farm }]).acts, ["skip"]);
});

test("S1-16: opened from the channel's own page: that channel is spared for the rest of the visit, others are not", () => {
  const { acts } = play(L.shortsVisit({ picked: "a", fromChannel: true }), [{ id: "a", channel: farm }, { id: "b", channel: farm }, { id: "c", channel: { handle: "@spam" } }, { id: "d", channel: farm }]);
  assert.deepEqual(acts, ["play", "play", "skip", "play"]);
});

test("S1-18: three skips in a row, then the 4th listed reel plays with the stop notice; S1-19: an unlisted reel resumes", () => {
  const reels = [1, 2, 3, 4, 5].map((i) => ({ id: `f${i}`, channel: farm }));
  const { acts, out, visit } = play(L.shortsVisit(), [...reels, { id: "o", channel: ok }, { id: "f6", channel: farm }]);
  assert.deepEqual(acts, ["skip", "skip", "skip", "play", "play", "play", "skip"]);
  assert.deepEqual(out.map((s) => s.notice), ["first", "short", "short", "stopped", null, null, "short"]);
  assert.equal(out[3].why, "stopped");
  assert.equal(visit.inRow, 1);
});

test("S1-19: G4 resets when Shorts is opened again (a new visit)", () => {
  const first = play(L.shortsVisit(), [1, 2, 3, 4].map((i) => ({ id: `f${i}`, channel: farm })));
  assert.equal(first.visit.stopped, true);
  const again = play(L.shortsVisit({ misses: first.visit.misses }), [{ id: "g1", channel: farm }]);
  assert.deepEqual(again.acts, ["skip"]);
  assert.equal(again.out[0].notice, "first", "the full notice once per visit");
});

test("H1-01/H1-02/H1-03: '!' after 5 non-ad reels in a row with no channel; ads don't count; the next good read clears it", () => {
  const reels = [{ id: "1", channel: null }, { id: "2", channel: null }, { id: "ad", channel: null, ad: true }, { id: "3", channel: null }, { id: "4", channel: null }];
  let r = play(L.shortsVisit(), reels);
  assert.deepEqual(r.out.map((s) => s.health), [null, null, null, null, null], "4 misses and an ad: no '!'");
  r = play(r.visit, [{ id: "5", channel: null }, { id: "6", channel: null }]);
  assert.deepEqual(r.out.map((s) => s.health), ["bad", "bad"], "5th miss raises, later misses keep it raised");
  r = play(r.visit, [{ id: "7", channel: ok }]);
  assert.deepEqual(r.out.map((s) => s.health), ["good"]);
  assert.equal(r.visit.misses, 0);
});

test("review #1: the mismatch alarm replayed in runtime order (step, then the bar's cross-check, per reel): a later reel's step doesn't wipe it; 1 mismatch turns the panel off for the visit; 2 raise '!'; a matching check clears", () => {
  let v = L.shortsVisit();
  const reel = (id, agree) => {
    const s = L.shortsStep(v, { id, channel: ok, ad: false, picked: false }, M);
    v = s.visit;
    const c = L.shortsCheck(v, agree);
    v = c.visit;
    return [s.health, c.health];
  };
  assert.deepEqual(reel("a", false), [null, null]);
  assert.equal(v.barOnly, true, "after one mismatch the panel isn't trusted for the rest of the visit");
  assert.deepEqual(reel("b", true), [null, null], "a matching check resets the count");
  assert.equal(v.mismatches, 0);
  reel("c", false);
  assert.equal(v.mismatches, 1, "the next reel's step left the count alone");
  assert.deepEqual(reel("d", false), [null, "bad"], "the 2nd mismatch in a row raises '!'");
  assert.deepEqual(reel("e", true), [null, "good"], "a matching check clears it");
  const next = L.shortsVisit({ misses: 0, mismatches: 1 });
  assert.equal(next.barOnly, false, "a new visit tries the panel again");
  assert.equal(next.mismatches, 1, "the count carries over like misses");
  assert.equal(L.MISMATCH_BANG ?? L.SHORTS.MISMATCH_BANG, 2);
});

test("review #2: after an undecided, ad or no-channel reel the next one is judged strictly: no panel path, and only a bar node first seen after the previous reel's late-render window", () => {
  const base = { since: 1000, now: 1100, panelBase: "/@x", panel: "/@farm", panelAt: 1020, bar: "/@farm/shorts", barFresh: true };
  assert.equal(L.reelChannel({ ...base, panelOk: false, barAt: 1050, barAfter: 1600 }).state, "wait", "a late panel and a late bar of the previous reel are both ignored");
  assert.deepEqual(L.reelChannel({ ...base, now: 2100, panelOk: false, panel: "/@x", panelAt: null, bar: "/@ok/shorts", barAt: 2000, barAfter: 1600 }).channel, { handle: "@ok" }, "a bar first seen after the window counts");
  assert.equal(L.reelChannel({ ...base, panelOk: false, barAt: 1050, barAfter: 1600, now: 2500 }).state, "none");
  assert.equal(L.SHORTS.LATE_MS, 1200);
});

test("review #9: a reel judged without a fair chance (strict or bar not allowed) that ends with no channel is not a miss", () => {
  let v = L.shortsVisit();
  for (let i = 0; i < 8; i++) v = L.shortsStep(v, { id: `u${i}`, channel: null, uncounted: true }, M).visit;
  assert.equal(v.misses, 0);
});

test("review #4: a reel left before it was judged counts as seen, so going back up never skips it", () => {
  let v = L.shortsLeave(L.shortsVisit(), "x");
  const s = L.shortsStep(v, { id: "x", channel: farm, ad: false, picked: false }, M);
  assert.deepEqual([s.act, s.why], ["play", "seen"]);
  assert.equal(L.shortsLeave(v, "x").seen.length, 1);
});

test("review #6: opened from @farm's channel page, @farm is spared even if the first reel's channel was never read", () => {
  let v = L.shortsVisit({ picked: "a", fromChannel: true, spared: "h:farm" });
  v = L.shortsStep(v, { id: "a", channel: null }, M).visit;
  assert.deepEqual(L.shortsStep(v, { id: "b", channel: farm }, M).act, "play");
});

test("S1-04..S1-08: at fire time the click needs the same id in the URL, the channel still listed, a live extension and a visible tab; one click per id", () => {
  const p = { id: "a" };
  const good = { urlId: "a", listed: true, alive: true, hidden: false, clicked: false };
  assert.equal(L.shortsFire(p, good), "click");
  assert.equal(L.shortsFire(p, { ...good, urlId: "b" }), "moved", "S1-04");
  assert.equal(L.shortsFire(p, { ...good, listed: false }), "unlisted", "S1-05");
  assert.equal(L.shortsFire(p, { ...good, alive: false }), "dead", "S1-06");
  assert.equal(L.shortsFire(p, { ...good, hidden: true }), "hidden", "S1-07");
  assert.equal(L.shortsFire(p, { ...good, clicked: true }), "done", "S1-08: never a second click");
  assert.equal(L.shortsFire(p, { ...good, navigating: true }), "moved", "review #3: a navigation started after the decision: no Next on top of it");
});

test("G1 arrival: a click on a /shorts/<id> link or a full load of /shorts/<id> picks that reel; the guide entry or bare /shorts lets YouTube pick; unknown arrivals spare the first reel", () => {
  const now = 10_000;
  assert.deepEqual(L.shortsArrival({ now, click: { path: "/shorts/abcdefghijk", from: "/results", at: now - 300 } }), { picked: "abcdefghijk", fromChannel: false, spared: null });
  assert.deepEqual(L.shortsArrival({ now, click: { path: "/shorts/abcdefghijk", from: "/@farm/shorts", at: now - 300 } }), { picked: "abcdefghijk", fromChannel: true, spared: "h:farm" });
  assert.deepEqual(L.shortsArrival({ now, click: { path: "/shorts/", from: "/", at: now - 300 } }), { picked: null, fromChannel: false, spared: null });
  assert.deepEqual(L.shortsArrival({ now, click: { path: "/shorts", from: "/watch", at: now - 300 } }), { picked: null, fromChannel: false, spared: null });
  assert.deepEqual(L.shortsArrival({ now, docPath: "/shorts/abcdefghijk" }), { picked: "abcdefghijk", fromChannel: false, spared: null });
  assert.deepEqual(L.shortsArrival({ now, docPath: "/shorts/" }), { picked: null, fromChannel: false, spared: null });
  assert.deepEqual(L.shortsArrival({ now }), { picked: "first", fromChannel: false, spared: null });
  assert.deepEqual(L.shortsArrival({ now, click: { path: "/shorts/", from: "/", at: now - PICK_MS - 1 } }), { picked: "first", fromChannel: false, spared: null }, "an old click says nothing");
  assert.deepEqual(L.shortsArrival({ now, click: { path: "/@farm", from: "/", at: now - 100 } }), { picked: "first", fromChannel: false, spared: null }, "a click on something else says nothing");
});

test("surfaces: shorts and comments join SURFACES only with their flags on (H1-07)", () => {
  const base = ["search", "subs", "home", "sidebar"];
  assert.deepEqual(L.surfacesFor({}), base);
  assert.deepEqual(L.surfacesFor({ shortsSkip: true }), [...base, "shorts"]);
  assert.deepEqual(L.surfacesFor({ comments: true }), [...base, "comments"]);
  assert.deepEqual(L.surfacesFor({ shortsSkip: true, comments: true }), [...base, "shorts", "comments"]);
  assert.deepEqual(L.SURFACES, L.surfacesFor(L.FEATURES));
});

test("H1-08: the report form lists the shorts surface", () => {
  const url = new URL(L.reportUrl({ version: "0.2.0", browser: "Chrome 150", page: "shorts", missing: ["shorts"] }));
  assert.equal(url.searchParams.get("entry.820481797"), "shorts");
  assert.equal(url.searchParams.get("entry.593235433"), "shorts");
});

const shorts = fs.readFileSync(path.join(root, "shorts.js"), "utf8");
const css = fs.readFileSync(path.join(root, "shorts.css"), "utf8");

test("S1-25/G9 + S2: shorts.js keeps its state in memory: no storage writes, only health/block/undoBlock messages", () => {
  assert.doesNotMatch(shorts, /storage\.(?:local|sync|session)\.(?:set|remove|clear)\b/);
  assert.doesNotMatch(shorts, /localStorage|sessionStorage|indexedDB|document\.cookie/);
  const sends = [...shorts.matchAll(/sendMessage\(\s*\{\s*type:\s*"(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(sends)].sort(), ["block", "health", "undoBlock"]);
});

test("shorts.js never reads YouTube's script data or event details (event.detail is a test oracle only)", () => {
  assert.doesNotMatch(shorts.split("\n").filter((l) => !l.includes('"shoo:stats"')).join("\n"), /\.detail\b/);
  assert.doesNotMatch(shorts, /ytInitial|ytcfg|ytplayer|\.response\b|\.endpoint\b/);
});

test("shorts.js is inert with the flag off: it checks FEATURES.shortsSkip before creating anything", () => {
  const gate = shorts.indexOf("FEATURES.shortsSkip");
  assert.ok(gate > 0);
  for (const what of ["new MutationObserver", "addEventListener", "addListener", "setTimeout", "setInterval"]) {
    const at = shorts.indexOf(what);
    assert.ok(at < 0 || at > gate, `${what} before the flag check`);
  }
});

test("S1-32: the one .click( in shorts.js is on YouTube's Next button", () => {
  const clicks = [...shorts.matchAll(/\.click\s*\(/g)];
  assert.equal(clicks.length, 1);
  assert.match(shorts, /const NEXT = "ytd-shorts #navigation-button-down button";/);
  assert.match(shorts, /const next = document\.querySelector\(NEXT\);[^\n]*\n[^\n]*next\.click\(\)/);
});

test("S1-23 + S2: shorts.css styles only Shoo's own notice and Shorts button, and hides nothing of YouTube's", () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{([\s\S]*?\})\s*\}/g, "$1");
  const selectors = [...rules.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).flatMap((s) => s.split(",").map((x) => x.trim()));
  assert.ok(selectors.length > 0);
  for (const s of selectors) assert.match(s, /^(?:html\[dark\] )?\.(?:shoo-toast(?:-undo)?|shoo-short-btn)\b/, s);
  assert.doesNotMatch(css, /display\s*:\s*none|visibility\s*:\s*hidden/);
});

test("gates: the shorts fixture and live runs are in the fast e2e suite, the /shorts/ perf arm (3%) in the long one", () => {
  const run = fs.readFileSync(path.join(root, "scripts/run-e2e.mjs"), "utf8");
  assert.match(run, /\["shorts-fixture", "S1\/H1"\]/);
  assert.match(run, /\["shorts-live", "S1\.3"/);
  assert.match(run, /\["perf-shorts", "S1\.6"/);
  assert.match(fs.readFileSync(path.join(root, "tests/e2e/perf-shorts.mjs"), "utf8"), /^const MAX_SHARE = 0\.03;$/m);
});

test("review #7/#8: content.js stays quiet on /shorts/ and the popup drops 'Nothing hidden' there only when shortsSkip is on", () => {
  assert.match(fs.readFileSync(path.join(root, "content.js"), "utf8"), /\n    if \(page === "shorts" && L\.FEATURES\.shortsSkip\) return;\n/);
  assert.match(fs.readFileSync(path.join(root, "popup.js"), "utf8"), /L\.FEATURES\.shortsSkip && \/\^https:/);
});
