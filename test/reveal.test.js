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
  const body = /\n  function cardVerdict\([\s\S]*?\n  \}\n/.exec(libText)[0];
  return [...new Set([...body.matchAll(/kind: "(\w+)"/g)].map((m) => m[1]))];
};

test("every kind cardVerdict can return has a REVEAL entry (a new kind without one would throw inside the card observer)", () => {
  const L = require("../lib.js");
  const lib = fs.readFileSync(path.join(root, "lib.js"), "utf8");
  const m = L.compile({ v: 1, channels: [{ handle: "@one", name: "One", added: 1, source: "card" }], words: ["spoiler"] });
  const seen = [L.cardVerdict(m, { links: [{ handle: "@one" }], nameText: "One", title: "x" }), L.cardVerdict(m, { links: [], nameText: "Other", title: "big spoiler" })].map((v) => v.kind);
  const kinds = [...new Set([...verdictKinds(lib), ...seen])];
  assert.deepEqual(kinds.sort(), ["channel", "word"]);
  const table = kinds && /\n  const REVEAL = \{\n([\s\S]*?)\n  \};\n/.exec(content)[1];
  for (const kind of kinds) assert.match(table, new RegExp(`^    ${kind}: \\{$`, "m"), `REVEAL.${kind}`);
  assert.deepEqual(verdictKinds('\n  function cardVerdict(m, card) {\n    return { kind: "comment" };\n  }\n'), ["comment"], "red: a kind the table lacks is found");
});

test("reveal code returns quietly for a kind it doesn't know instead of throwing", () => {
  for (const fn of ["syncReason", "unhideEntry"]) {
    const body = new RegExp(`function ${fn}\\(box, v\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(content)[1];
    assert.match(body, /const kind = REVEAL\[v\.kind\];\n    if \(!kind\) return;/, fn);
  }
});
