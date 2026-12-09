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
  assert.deepEqual(kinds(body), ["channel", "word"]);
  for (const kind of kinds(body)) {
    const part = new RegExp(`^    ${kind}: \\{\\n([\\s\\S]*?)^    \\},?$`, "m").exec(body)[1];
    for (const field of [/^      text: /m, /^      id: /m, /^      action: "(\w+)",$/m, /^      remove\(v\) \{$/m, /undo: \{ next: /]) assert.match(part, field, `${kind} ${field}`);
    assert.ok(en[/^      action: "(\w+)",$/m.exec(part)[1]], `${kind} action string exists`);
  }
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
