const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib.js");

const ID = "UCabcdefghijklmnopqrstuv";

test("the channel URL forms are written once in lib.js (the UC id, @handle, /c/, /user/ parts), every function builds on them", () => {
  const lib = fs.readFileSync(path.join(__dirname, "..", "lib.js"), "utf8");
  assert.equal(lib.match(/\[\\\\?w-\]\{22\}/g)?.length, 1, "the UC id pattern");
  assert.equal(lib.match(/c\\?\/\[\^\/\]\+/g)?.length, 1, "the /c/ form");
  assert.equal(lib.match(/user\\?\/\[\^\/\]\+/g)?.length, 1, "the /user/ form");
});

test("parseChannelHref: card links /@handle and /channel/UC…, relative or absolute (www., m.); /c/ and /user/ links name no handle or id", () => {
  const cases = [
    ["/@SomeChannel", { handle: "@SomeChannel" }],
    ["/@SomeChannel/videos", { handle: "@SomeChannel" }],
    ["/@SomeChannel?si=x", { handle: "@SomeChannel" }],
    ["/@SomeChannel#top", { handle: "@SomeChannel" }],
    ["/@%D0%BA%D0%B0%D0%BD%D0%B0%D0%BB", { handle: "@канал" }],
    [`/channel/${ID}`, { id: ID }],
    [`/channel/${ID}/featured`, { id: ID }],
    ["https://www.youtube.com/@SomeChannel", { handle: "@SomeChannel" }],
    ["https://m.youtube.com/@SomeChannel", { handle: "@SomeChannel" }],
    [`http://youtube.com/channel/${ID}`, { id: ID }],
    ["/c/SomeName", null],
    ["/user/SomeName", null],
    ["/channel/UCshort", null],
    [`/channel/${ID}x`, null],
    ["/watch?v=abc", null],
    ["https://example.com/@SomeChannel", null],
  ];
  for (const [href, want] of cases) assert.deepEqual(L.parseChannelHref(href), want, href);
});

test("pageOf: a channel page is /@handle, /channel/UC…, /c/name or /user/name, with or without a tab", () => {
  for (const p of ["/@SomeChannel", "/@SomeChannel/videos", `/channel/${ID}`, `/channel/${ID}/shorts`, "/c/SomeName", "/c/SomeName/videos", "/user/SomeName", "/user/SomeName/"]) assert.equal(L.pageOf(p), "channel", p);
  for (const p of ["/channel/UCshort", "/c/", "/user", "/channelx", "/@", "/shorts/abc", "/feed/subscriptions"]) assert.notEqual(L.pageOf(p), "channel", p);
});

test("channelRoot: the channel part of the path, lower-cased, for all four forms", () => {
  const cases = [
    ["/@SomeChannel/videos", "@somechannel"],
    [`/channel/${ID}`, `channel/${ID.toLowerCase()}`],
    ["/c/SomeName/videos", "c/somename"],
    ["/user/SomeName", "user/somename"],
    ["/watch", null],
    ["/channel/UCshort", null],
    ["", null],
  ];
  for (const [p, want] of cases) assert.equal(L.channelRoot(p), want, p);
});

test("channelOfPath: only the forms that name a channel (@handle, UC id); /c/ and /user/ give nothing to match", () => {
  const cases = [
    ["/@SomeChannel", { handle: "@SomeChannel" }],
    ["/@SomeChannel/shorts", { handle: "@SomeChannel" }],
    [`/channel/${ID}/videos`, { id: ID }],
    ["/c/SomeName", null],
    ["/user/SomeName", null],
    ["/channel/UCshort", null],
    ["/results", null],
  ];
  for (const [p, want] of cases) assert.deepEqual(L.channelOfPath(p), want, p);
});

test("channelFromText (import lines): channel URLs through parseChannelHref, /c/ and /user/ URLs and youtu.be links skipped, @handle, UC id, names", () => {
  const cases = [
    ["https://www.youtube.com/@SomeChannel", { handle: "@SomeChannel" }],
    [`youtube.com/channel/${ID}`, { id: ID }],
    ["https://www.youtube.com/c/SomeName", { skip: true }],
    ["https://www.youtube.com/user/SomeName", { skip: true }],
    ["https://youtu.be/abc", { skip: true }],
    ["@SomeChannel", { handle: "@SomeChannel" }],
    [ID, { id: ID }],
    ["Some Channel", { name: "Some Channel" }],
  ];
  for (const [line, want] of cases) assert.deepEqual(L.channelFromText(line), want, line);
});
