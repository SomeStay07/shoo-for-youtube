const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib.js");

const root = path.join(__dirname, "..");
const BUILD_FILES = JSON.parse(/^export const FILES = (\[[^\]]*\]);$/m.exec(fs.readFileSync(path.join(root, "scripts/build.mjs"), "utf8"))[1]);
const shipped = BUILD_FILES.filter((f) => f.endsWith(".js"));

const SITES = [
  "lib.js: const UC = new RegExp(`^${UC_ID}$`);",
  'lib.js: const pathRoot = (...forms) => new RegExp(`^/(${forms.map((f) => PATH_FORMS[f]).join("|")})(?=/|$)`);',
  "lib.js: const HREF = new RegExp(`^(?:https?://(?:www\\\\.|m\\\\.)?youtube\\\\.com)?/(?:(@[^/?#\\\\s]+)|channel/(${UC_ID}))(?=$|[/?#])`);",
  'lib.js: const NO_SPACE_RE = new RegExp(`[${NO_SPACE_SCRIPTS}]`, "v");',
  'lib.js: return { re: new RegExp(parts.join("|"), "v"), order };',
  'lib.js: const SEPARATOR = new RegExp(`\\\\s*,\\\\s*|\\\\s+(?:${AND})\\\\s+`, "u");',
  'lib.js: const LEADING_AND = new RegExp(`^(?:${AND})\\\\s+`, "u");',
  'lib.js: const COLLAB_PART = new RegExp(`^(?:,|(?:${AND})\\\\s)`, "u");',
];

function sites(files) {
  const out = [];
  for (const [file, text] of files) for (const line of text.split("\n")) if (/\bRegExp\s*\(/.test(line)) out.push(`${file}: ${line.trim()}`);
  return out;
}
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test(`N1-19 shipped JS builds a RegExp in exactly ${SITES.length} pinned places, each from constants or escapeWord output`, (t) => {
  t.diagnostic(SITES.join("\n"));
  assert.deepEqual(sites(shipped.map((f) => [f, read(f)])), SITES);
  const red = [["list.js", 'const re = new RegExp(input.value, "i");'], ["lib.js", "const f = RegExp(line.slice(1, -1));"]];
  for (const example of red) assert.notDeepEqual(sites([example]), [], `red example caught: ${example[1]}`);
});

test("N1-19 the one RegExp built from words gets only escapeWord output and constant edges", () => {
  const src = read("lib.js");
  const compile = /function compileWords\(words, opts\) \{([\s\S]*?)\n  \}\n/.exec(src)?.[1];
  const regex = /function wordsRegex\(groups\) \{([\s\S]*?)\n  \}\n/.exec(src)?.[1];
  assert.ok(compile && regex);
  assert.deepEqual([...compile.matchAll(/groups\[[^\]]+\] = (.*);$/gm)].map((m) => m[1]), ["[...byKind[kind].keys()].sort((a, b) => b.length - a.length).map(escapeWord)"]);
  assert.deepEqual([...regex.matchAll(/parts\.push\((.*)\);$/gm)].map((m) => m[1]), ['`${edge[kind][0]}(${groups[kind].join("|")})${edge[kind][1]}`']);
  assert.match(regex, /const pre = `\(\?<!\$\{WORD_CHAR\}\)`;/);
  assert.match(regex, /const post = `\(\?!\$\{WORD_CHAR\}\)`;/);
});

test("N1-19 escapeWord output is always a literal: 5,000 generated lines compile and match only themselves", () => {
  const chars = "abcxyzабв猫 \\^$.*+?()[]{}|/-&!#%=<>~`'\",;:@_—«»„“”'’";
  let s = 12345;
  const r = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < 5000; i++) {
    const w = L.norm(Array.from({ length: 1 + Math.floor(r() * 12) }, () => chars[Math.floor(r() * chars.length)]).join(""));
    if (!w) continue;
    const re = new RegExp(`^(?:${L.escapeWord(w)})$`, "v");
    assert.ok(re.test(w), JSON.stringify(w));
    if (w.length > 1) assert.ok(!re.test(w.slice(1)), JSON.stringify(w));
  }
});
