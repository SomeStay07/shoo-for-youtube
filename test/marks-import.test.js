const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib.js");

const ON = { marks: true };
const OFF = { marks: false };
const bt = (title, channelName = []) => JSON.stringify({ filterData: { channelId: [], channelName, title, videoId: [], comment: [] } });

const FORMS = [
  ["/\\bai\\b/i", ['"ai"']],
  ["/\\bgta\\b/", null],
  ["/\\bUS\\b/", null],
  ["/GTA/", null],
  ["/\\b2077\\b/", ['"2077"']],
  ["/\\b(18\\+|21\\+)/", ["18+", "21+"]],
  ["/\\bкот\\b/u", null],
  ["/\\bgta 6\\b/i", ['"gta 6"']],
  ["/\\b(gta|grand theft auto)\\b/i", ['"gta"', '"grand theft auto"']],
  ["/\\b(?:minecraft|roblox)\\b/gi", ['"minecraft"', '"roblox"']],
  ["/\\bai\\b|\\bml\\b/i", ['"ai"', '"ml"']],
  ["/\\bкот\\b/iu", ['"кот"']],
  ["/\\bfußball\\b/i", ['"fußball"']],
  ["/\\bação\\b/ius", ['"ação"']],
  ["/\\bminecraft/i", ["minecraft"]],
  ["/\\bcat/i", ["cat*"]],
  ["/\\bai/i", ["ai*"]],
  ["/ai/i", ["*ai*"]],
  ["/\\bgo/i", ["go*"]],
  ["/\\b18/i", ["18*"]],
  ["/\\b(cat|dog)/i", ["cat*", "dog*"]],
  ["/\\bc\\+\\+/i", ["c++"]],
  ["/reaction/i", ["*reaction"]],
  ["/cat/m", null],
  ["/cat/im", ["*cat*"]],
  ["/(reaction|react)/i", ["*reaction", "*react"]],
  ["/here's why/i", ["*here's why"]],
  ["/c\\+\\+/i", ["*c++"]],
  ["/foo\\/bar/i", ["*foo/bar"]],
  ["/gta\\b/i", ["*gta"]],
  ["/^gta/i", null],
  ["/gta$/i", null],
  ["/[0-9]+ hours/", null],
  ["/ai\\s*story/i", null],
  ["/(?<!not )gta/i", null],
  ["/(?=gta)gta/i", null],
  ["/(gta)\\1/", null],
  ["/\\p{sc=Cyrillic}+/u", null],
  ["/gta.*trailer/i", null],
  ["/gta./i", null],
  ["/\\d+ hours/", null],
  ["/\\bgta\\b/y", null],
  ["/(a|(b|c))/", null],
  ["/\\bgta\\b|^x/", null],
  ["/a|/", null],
  ["/(?:)/", null],
  ["/\\b-\\b/", null],
  ["/gta\\*/", null],
  ["/trailer\\b/i", null],
  ["/\\Bgta/", null],
  ["/\\Bgta/i", null],
  ["/\\dgta/i", null],
  ["/gta\\w/i", null],
  ["/(?<name>gta)/", null],
  ["/gta{2}/", null],
];

test(`N1-16 BlockTube regex forms: ${FORMS.length} patterns, each converted or skipped as listed`, () => {
  assert.ok(FORMS.length >= 20);
  for (const [line, want] of FORMS) {
    assert.deepEqual(L.patternWords(line), want, line);
    const p = L.parseImport(bt([line]), ON);
    assert.deepEqual(p.words, want || [], `${line} words`);
    assert.equal(p.converted, want ? 1 : 0, `${line} converted`);
    assert.equal(p.skipped.patterns, want ? 0 : 1, `${line} skipped`);
  }
});

test("code review #1: a pattern without the i flag converts only when it has no cased letters (Shoo can't match case)", () => {
  const p = L.parseImport(bt(["/\\bUS\\b/", "/\\bUS\\b/i", "/\\b2077\\b/"]), ON);
  assert.deepEqual(p.words, ['"US"', '"2077"']);
  assert.equal(p.converted, 2);
  assert.equal(p.skipped.patterns, 1);
  assert.equal(L.compileWords(L.patternWords("/\\bUS\\b/i"), ON)("Join us"), '"US"', "with i, hiding 'Join us' is what the pattern meant");
});

test("code review #4: \\b patterns around non-ASCII words (never matched in BlockTube) still convert to the whole word and count as converted", () => {
  const p = L.parseImport(bt(["/\\bкот\\b/iu", "/\\bfußball\\b/i"]), ON);
  assert.deepEqual(p.words, ['"кот"', '"fußball"']);
  assert.equal(p.converted, 2);
});

test("N1-16 every converted word hides what the pattern meant on fixed titles", () => {
  const cases = [
    ["/\\bai\\b/i", ["AI tools", "new ai"], ["air", "Thai", "said"]],
    ["/\\b(gta|grand theft auto)\\b/i", ["GTA 6", "Grand Theft Auto V"], ["GTAV", "grand theft autos"]],
    ["/\\bcat/i", ["Catalog", "cat"], ["tomcat"]],
    ["/reaction/i", ["overreaction", "Reactions"], ["react"]],
    ["/cat/i", ["tomcats", "Catalog"], ["dog"]],
    ["/gta\\b/i", ["megagta", "gta 6"], ["gtav"]],
  ];
  for (const [line, yes, no] of cases) {
    const words = L.patternWords(line);
    const f = L.compileWords(words, ON);
    const re = new RegExp(line.slice(1, line.lastIndexOf("/")), "i");
    for (const t of yes) assert.ok(f(t) && re.test(t), `${line} hides ${t}`);
    for (const t of no) assert.ok(!f(t) && !re.test(t), `${line} keeps ${t}`);
  }
});

test("N1-16 plain BlockTube title lines import as whole words with marks on, plain with marks off", () => {
  const text = bt(["// comment", "reaction", "10 hours", "  spaced  ", ""]);
  assert.deepEqual(L.parseImport(text, ON).words, ['"reaction"', '"10 hours"', '"spaced"']);
  assert.deepEqual(L.parseImport(text, OFF).words, ["reaction", "10 hours", "spaced"]);
  assert.equal(L.parseImport(text, ON).titlesWhole, 3, "counted for the report line");
  assert.equal(L.parseImport(text, OFF).titlesWhole, 0, "marks off: no line");
  const long = "x".repeat(199);
  assert.deepEqual(L.parseImport(bt([long]), ON).words, [long], "a line too long to quote stays plain");
  assert.equal(L.parseImport(bt([long, "/\\bai\\b/i"]), ON).titlesWhole, 0, "neither a plain long line nor a converted pattern is counted");
  const f = L.compileWords(L.parseImport(text, ON).words, ON);
  assert.equal(f("Reaction video"), '"reaction"');
  assert.equal(f("Reactions compilation"), null, "BlockTube's whole-word meaning");
});

test("N1-16 sample BlockTube backup: patterns 1, converted 1; with marks off nothing converts", () => {
  const text = fs.readFileSync(path.join(__dirname, "samples", "blocktube_backup.json"), "utf8");
  const on = L.parseImport(text, ON);
  assert.deepEqual(on.words, ['"reaction"', '"ai"', '"10 hours"']);
  assert.equal(on.skipped.patterns, 1, "/ai\\s*story/i in channel names stays skipped");
  assert.equal(on.converted, 1);
  assert.equal(on.titlesWhole, 2, "reaction and 10 hours");
  assert.equal(on.namesExact, 1, "Mr Fake Facts");
  const off = L.parseImport(text, OFF);
  assert.deepEqual(off.words, ["reaction", "10 hours"]);
  assert.equal(off.skipped.patterns, 2);
  assert.equal(off.converted, 0);
});

test("N1-16 channel-name and channel-id patterns are never converted", () => {
  const p = L.parseImport(JSON.stringify({ filterData: { channelId: ["/^UC/"], channelName: ["/\\bgaming\\b/i"], title: [] } }), ON);
  assert.equal(p.skipped.patterns, 2);
  assert.equal(p.converted, 0);
  assert.deepEqual(p.words, []);
  assert.deepEqual(p.channels, []);
});

test("N1-17 a BlockTube channelName plain line stays an exact name and is counted for the report", () => {
  for (const opts of [ON, OFF]) {
    const p = L.parseImport(bt([], ["// names", "central", "/x/", "@handle"]), opts);
    assert.deepEqual(p.channels, [{ name: "central" }, { handle: "@handle" }]);
    assert.equal(p.namesExact, 1, "only name lines, not handles");
    const m = L.compile(L.mergeImport(L.emptyList(), p, 1).list, opts);
    assert.equal(L.cardVerdict(m, { links: [], nameText: "Comedy Central", title: "x" }), null);
    assert.equal(L.cardVerdict(m, { links: [], nameText: "Central", title: "x" })?.entry.name, "central");
  }
  assert.equal(L.parseImport("Some Name\n@x").namesExact, 0, "plain-lines import is not BlockTube");
});

test("N1-16 nothing from an imported pattern ever reaches RegExp: lib.js has no RegExp built from import text", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "lib.js"), "utf8");
  const body = /function patternWords\(line\) \{([\s\S]*?)\n  \}\n/.exec(src)?.[1];
  assert.ok(body, "patternWords is in lib.js");
  assert.doesNotMatch(body, /RegExp\(/);
});
