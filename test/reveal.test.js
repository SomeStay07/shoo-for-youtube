const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const content = fs.readFileSync(path.join(root, "content.js"), "utf8");
const en = JSON.parse(fs.readFileSync(path.join(root, "_locales/en/messages.json"), "utf8"));

const table = () => {
  const m = /\n  const REVEAL = \{\n([\s\S]*?)\n  \};\n/.exec(content);
  assert.ok(m, "content.js has a REVEAL table");
  return m[1];
};
const kinds = (body) => [...body.matchAll(/^    (\w+): \{$/gm)].map((k) => k[1]);

test("'Show hidden on this page' reads one table by kind: each kind carries its reason text, its key, its action and its removal with Undo", () => {
  const body = table();
  assert.deepEqual(kinds(body), ["channel", "word", "comment"]);
  for (const kind of kinds(body)) {
    const part = new RegExp(`^    ${kind}: \\{\\n([\\s\\S]*?)^    \\},?$`, "m").exec(body)[1];
    const remove = kind === "comment" ? /^      remove: \(v\) => REVEAL\.channel\.remove\(v\),$/m : /^      remove\(v\) \{$/m;
    for (const field of [/^      text: /m, /^      id: /m, /^      action: "(\w+)",$/m, remove, kind === "comment" ? /./ : /undo: \{ next: /]) assert.match(part, field, `${kind} ${field}`);
    assert.ok(en[/^      action: "(\w+)",$/m.exec(part)[1]], `${kind} action string exists`);
  }
});

test("a hidden comment reveals like a channel's card: same reason, same 'Stop hiding this channel', same removal with Undo (C1.4)", () => {
  const part = /^    comment: \{\n([\s\S]*?)^    \},?$/m.exec(table())[1];
  assert.match(part, /text: \(v\) => t\("reasonChannel", labelOf\(v\.entry\)\)/);
  assert.match(part, /action: "unhideChannel"/);
});

test("the reveal code dispatches by kind through the table, with no per-kind branches left", () => {
  for (const fn of ["syncReason", "unhideEntry"]) {
    const body = new RegExp(`function ${fn}\\(box, v\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(content)?.[1];
    assert.ok(body, fn);
    assert.match(body, /REVEAL\[v\.kind\]/, fn);
    assert.doesNotMatch(body, /v\.kind ===|kind === "(channel|word)"/, fn);
  }
  assert.doesNotMatch(content, /function reasonText\(/);
});

const verdictKinds = (libText) => {
  const out = new Set();
  for (const [body] of libText.matchAll(/\n  function \w+Verdict\([\s\S]*?\n  \}\n/g)) for (const m of body.matchAll(/kind: "(\w+)"/g)) out.add(m[1]);
  return [...out];
};
const missingKinds = (libText, table) => verdictKinds(libText).filter((kind) => !new RegExp(`^    ${kind}: \\{$`, "m").test(table));

test("every kind any *Verdict function can return has a REVEAL entry (a new kind without one would throw inside an observer)", () => {
  const L = require("../lib.js");
  const lib = fs.readFileSync(path.join(root, "lib.js"), "utf8");
  const table = /\n  const REVEAL = \{\n([\s\S]*?)\n  \};\n/.exec(content)[1];
  const m = L.compile({ v: 1, channels: [{ handle: "@one", name: "One", added: 1, source: "card" }], words: ["spoiler"] });
  const seen = [L.cardVerdict(m, { links: [{ handle: "@one" }], nameText: "One", title: "x" }), L.cardVerdict(m, { links: [], nameText: "Other", title: "big spoiler" }), L.commentVerdict(m, { handle: "@one" })].map((v) => v.kind);
  const kinds = verdictKinds(lib);
  for (const kind of seen) assert.ok(kinds.includes(kind), `the scan finds ${kind}`);
  assert.ok(kinds.length >= 3, `found ${kinds}`);
  assert.deepEqual(missingKinds(lib, table), []);
  const red = '\n  function cardVerdict(m, card) {\n    return { kind: "channel" };\n  }\n\n  function postVerdict(m, post) {\n    return { kind: "post" };\n  }\n';
  assert.deepEqual(missingKinds(red, table), ["post"], "red: a verdict kind without a REVEAL entry is caught");
});

test("reveal code returns quietly for a kind it doesn't know instead of throwing", () => {
  for (const fn of ["syncReason", "unhideEntry"]) {
    const body = new RegExp(`function ${fn}\\(box, v\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(content)[1];
    assert.match(body, /const kind = REVEAL\[v\.kind\];\n    if \(!kind\) return;/, fn);
  }
});
