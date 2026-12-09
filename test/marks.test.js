const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib.js");
const OLD = require("./vendor/lib-0.1.1.js");
const fs = require("node:fs");
const path = require("node:path");

const on = (words) => L.compileWords(words, { marks: true });
const off = (words) => L.compileWords(words, { marks: false });
const hits = (f, titles) => titles.filter((t) => f(t) !== null);
const misses = (f, titles) => titles.filter((t) => f(t) === null);

test("N1-01 quotes: the whole word or phrase only, in every quote style", () => {
  const yes = ["«GTA» обзор", "“GTA” review", "GTA—обзор", "🔥GTA🔥", '"GTA 6"', "gta", "Best of GTA"];
  const no = ["GTAV", "GTA6", "megagta", "gtas"];
  for (const line of ['"gta"', "“gta”", "„gta“", "„gta”", "«gta»", "»gta«", "”gta”", '  "GTA"  ']) {
    const f = on([line]);
    assert.deepEqual(misses(f, yes), [], `${line} hides`);
    assert.deepEqual(hits(f, no), [], `${line} misses`);
    assert.equal(f("GTA review"), line, "the reason is the stored line as typed");
  }
  assert.deepEqual(hits(on(['"news"']), ["Evening news", "Newsletter tips", "News24"]), ["Evening news"]);
  assert.deepEqual(hits(on(['"нейросеть"']), ["Нейросеть рисует", "Нейросети 2026", "нейросетью"]), ["Нейросеть рисует"]);
  assert.deepEqual(hits(on(['"Bär"']), ["Der Bär tanzt", "Bärchen", "BÄR"]), ["Der Bär tanzt", "BÄR"]);
  assert.deepEqual(hits(on(['"ação"']), ["Filme de ação", "Ações em alta", "AÇÃO!"]), ["Filme de ação", "AÇÃO!"]);
  assert.deepEqual(hits(on(['"Spiel"']), ["Spiel des Jahres", "Spielzeug", "Das Spiel"]), ["Spiel des Jahres", "Das Spiel"]);
  assert.deepEqual(hits(on(['"here\'s why"']), ["Here’s why it fails", "Here's whyever", "here's   why"]), ["Here’s why it fails", "here's   why"]);
  assert.deepEqual(hits(on(['"c++"']), ["C++ tutorial", "c+++", "abc++"]), ["C++ tutorial", "c+++"], "inside quotes everything is literal; no edge after a symbol");
  assert.deepEqual(hits(on(['"*ball"']), ["*ball game", "football"]), ["*ball game"], "a star inside quotes is literal");
});

test("N1-02 apostrophes fold on both sides, with marks on and off", () => {
  for (const f of [on(["here's"]), off(["here's"])]) {
    for (const t of ["Here’s why it fails", "Here‘s why", "Hereʼs why", "Here′s why", "Here's why"]) assert.equal(f(t), "here's", t);
  }
  for (const f of [on(["here's why"]), off(["here's why"])]) assert.equal(f("Here’s why it fails"), "here's why");
  assert.equal(on(["don’t"])("Don't stop"), "don’t", "a curly stored word finds a straight title, reason as stored");
  assert.equal(on(["it's"])("it’s"), "it's");
  assert.equal(L.norm("Here’s Johnny"), L.norm("Here's Johnny"));
});

test("N1-02 / N1-05 channel names: a stored 'Here's Johnny' matches the card name 'Here’s Johnny'", () => {
  const m = L.compile({ v: 1, channels: [{ name: "Here's Johnny", added: 1, source: "card" }], words: [] });
  assert.equal(L.cardVerdict(m, { links: [], nameText: "Here’s Johnny", title: "x" })?.entry.name, "Here's Johnny");
});

test("N1-03 star at an edge: leading also inside words, trailing also longer words", () => {
  assert.equal(on(["*ball"])("Football highlights"), "*ball");
  assert.equal(on(["*бокс"])("Кикбоксинг для начинающих"), "*бокс");
  assert.equal(on(["*ball"])("Ballon d'Or"), "*ball", "4+ letters keep the open right edge");
  assert.equal(on(["cat*"])("Catalog of things"), "cat*");
  assert.equal(on(["gta*"])("GTA6 leaks"), "gta*");
  assert.equal(on(["gta*"])("megagta"), null, "trailing star keeps the left edge");
  assert.equal(on(["cat"])("Cat videos"), "cat");
  assert.equal(on(["cat"])("Catalog"), null);
  assert.equal(on(["*cat"])("Tomcat review"), "*cat", "leading star on a short word: inside, right edge kept");
  assert.equal(on(["*cat"])("Catalog"), null);
  assert.deepEqual(hits(on(["*cat*"]), ["Tomcats", "Catalog", "dog"]), ["Tomcats", "Catalog"]);
  assert.equal(on(["**ball"])("football"), "**ball", "a run of stars at an edge is one edge star");
  assert.equal(on(["*ü*"])("Grüße"), "*ü*", "umlaut term inside a word");
  assert.equal(on(["*ção"])("Promoção relâmpago"), "*ção");
});

test("N1-04 a star in the middle is literal and the reading line warns", () => {
  const f = on(["f*ck"]);
  assert.deepEqual(hits(f, ["F*ck this", "Fuck this", "frack", "f*ckers"]), ["F*ck this"], "3 letters: a whole word, as in 0.1.1");
  assert.equal(L.readWord("f*ck").warn, "middleStar");
  const g = on(["*f*ck"]);
  assert.equal(g("what the f*ck"), "*f*ck");
  assert.equal(g("what the fuck"), null);
  assert.deepEqual(L.readWord("*f*ck"), { term: "f*ck", kind: "e", warn: "middleStar" });
});

test("N1-05 an unclosed quote is literal and the reading line warns", () => {
  const f = on(['"gta 6']);
  assert.equal(f('"GTA 6" trailer'), '"gta 6');
  assert.equal(f("GTA 6 trailer"), null);
  assert.deepEqual(L.readWord('"gta 6'), { warn: "unclosed" });
  assert.deepEqual(L.readWord("«gta"), { warn: "unclosed" });
  assert.deepEqual(L.readWord('"'), { warn: "empty" }, "a lone quote has nothing to look for");
  assert.deepEqual(L.readWord("»gta"), { warn: "unclosed" });
  assert.deepEqual(L.readWord("”gta"), { warn: "unclosed" });
  assert.equal(on(["«gta"])("«GTA» обзор"), "«gta");
  assert.equal(on(["«gta"])("GTA обзор"), null);
});

test("N1-06 a line that parses to nothing hides nothing, never everything, and warns", () => {
  const titles = ["-", "*", '"', "«»", "a - b", "Spider-Man", "*ball", '" "', "anything at all", "", "🔥"];
  for (const line of ["*", "**", '""', '" "', '"*"', "«»", "»«", "”*”", "***", "“”", "„“", '"', "* *"]) {
    assert.deepEqual(hits(on([line]), titles), [], JSON.stringify(line));
    assert.equal(L.readWord(line).warn, "empty", JSON.stringify(line));
    assert.equal(on([line, "gta"])("GTA 6"), "gta", `${JSON.stringify(line)} doesn't block the other words`);
  }
  assert.equal(L.checkTitle(["*"], "anything", { marks: true }), null);
});

test("code review #3: a plain line without marks keeps 0.1.1's literal match, even with no letters", () => {
  for (const [w, yes, no] of [["!!!", ["Wow!!! look"], ["Wow! look"]], ["?!", ["What?!"], ["What?"]], ["-", ["a - b", "Spider-Man"], ["ab"]], ["...", ["Wait..."], ["Wait."]]]) {
    assert.deepEqual(misses(on([w]), yes), [], `${w} hides`);
    assert.deepEqual(hits(on([w]), no), [], `${w} keeps`);
    assert.equal(L.readWord(w), null, `${w}: no warning`);
  }
  assert.equal(on(['"-"'])("a - b"), '"-"', "quoted punctuation is a literal too");
  assert.equal(on(["*-*"])("Spider-Man"), "*-*");
});

test("code review #7: an edge * on 2 letters or fewer warns that it hides almost everything, and still applies", () => {
  for (const w of ["*a*", "*'s", "*e", "ab*", "a*", "*ab*"]) assert.equal(L.readWord(w).warn, "tooShort", w);
  for (const w of ["*abc", "abc*", '"a"', "a", "*f*ck", "*c++", "*猫", "*18+"]) assert.notEqual(L.readWord(w)?.warn, "tooShort", w);
  assert.equal(L.readWord("*-*").warn, "tooShort", "a dash alone is as broad");
  assert.equal(on(["*'s"])("Here’s why"), "*'s", "the mark still applies");
  assert.equal(on(["a*"])("Apple pie"), "a*");
});

test("N1-07 symbols are literal: [hindi], c++, a&w, ac/dc, 18+, spider-man", () => {
  const cases = [
    ["[hindi]", ["Song [Hindi] 2026"], ["Hindi song", "hindi]"]],
    ["c++", ["C++ tutorial", "Learn c++"], ["C tutorial", "c+ notes"]],
    ["a&w", ["A&W root beer"], ["A W", "aw shucks"]],
    ["ac/dc", ["AC/DC live"], ["AC DC", "acdc"]],
    ["18+", ["Movie 18+", "18+ only"], ["Movie 18", "180 days"]],
    ["spider-man", ["Spider-Man 2", "spider-manga"], ["Spider Man", "Spiderman"]],
  ];
  for (const [w, yes, no] of cases) {
    for (const f of [on([w]), off([w])]) {
      assert.deepEqual(misses(f, yes), [], `${w} hides`);
      assert.deepEqual(hits(f, no), [], `${w} misses`);
    }
    assert.equal(L.readWord(w), null, `${w} has no reading line`);
  }
});

test("N1-08 a non-breaking space in the word or the title is a normal space", () => {
  assert.equal(on(["10 hours"])("10 hours of rain"), "10 hours");
  assert.equal(on(["10 hours"])("10 hours of rain"), "10 hours");
  assert.equal(on(['"here we go"'])("Here we go again"), '"here we go"');
});

test("N1-09 CJK: a single kanji is a substring, and quotes change nothing", () => {
  for (const w of ["猫", '"猫"', "«猫»"]) for (const t of ["猫の動画", "AI猫まとめ", "猫cat", "Котик猫"]) assert.equal(on([w])(t), w, `${w} on ${t}`);
  assert.equal(on(['"ゲーム"'])("ゲーム実況まとめ"), '"ゲーム"');
  assert.equal(on(['"แมว"'])("วิดีโอแมวตลก"), '"แมว"');
  assert.deepEqual(L.readWord('"猫"'), { term: "猫", kind: "sub", warn: null }, "quotes change nothing in CJK: it reads as anywhere inside words");
  assert.deepEqual(L.readWord("*猫"), { term: "猫", kind: "sub", warn: null });
});

test("N1-10 no letter folding: кот misses котик, мой misses мои", () => {
  for (const f of [on(["кот"]), on(['"кот"'])]) assert.equal(f("котик спит"), null);
  assert.equal(on(["мой"])("мои друзья"), null);
  assert.equal(on(["кот"])("Мой кот"), "кот");
  assert.equal(on(["Straße"])("STRASSE"), null, "no ß folding");
});

test("N1-15 a line over 200 characters is a plain word, with a quiet note when it has marks", () => {
  const long = `"${"a".repeat(205)}"`;
  const f = on([long]);
  assert.equal(f("a".repeat(205)), null, "quotes are literal");
  assert.equal(f(`x ${long} y`), long);
  assert.deepEqual(L.readWord(long), { warn: "tooLong" });
  assert.equal(L.readWord("b".repeat(250)), null, "no marks, nothing to say");
  const star = `*${"c".repeat(200)}`;
  assert.equal(on([star])(`x${"c".repeat(200)}`), null);
  assert.deepEqual(L.readWord(star), { warn: "tooLong" });
  const edge = `*${"d".repeat(199)}`;
  assert.equal([...L.norm(edge)].length, 200);
  assert.equal(on([edge])(`x${"d".repeat(199)}`), edge, "exactly 200 characters still reads the marks");
});

test("readWord: the reading line says how Shoo reads a marked word; plain words have none", () => {
  assert.deepEqual(L.readWord('"news"'), { term: "news", kind: "se", warn: null });
  assert.deepEqual(L.readWord("«Hello  World»"), { term: "Hello World", kind: "se", warn: null }, "shown as typed, spaces collapsed");
  assert.deepEqual(L.readWord('"c++"'), { term: "c++", kind: "s", warn: null }, "a symbol at the edge reads by its compiled kind");
  assert.deepEqual(L.readWord("*Ball"), { term: "Ball", kind: "sub", warn: null });
  assert.deepEqual(L.readWord("*ball"), { term: "ball", kind: "sub", warn: null });
  assert.deepEqual(L.readWord("cat*"), { term: "cat", kind: "s", warn: null });
  assert.deepEqual(L.readWord("*cat*"), { term: "cat", kind: "sub", warn: null });
  for (const w of ["news", "c++", "spider-man", "here's", "猫", "gta\"", "a*b*"]) assert.equal(L.readWord(w)?.term ?? null, w === "a*b*" ? "a*b" : null, w);
  assert.equal(L.readWord("gta\""), null, "a closing quote alone is just a character");
});

test("UX r1: the reading line names the kind the word compiles to, and each kind matches what its reading says", () => {
  const rows = [
    ["*ball", "sub", ["Football", "Ballon", "Footballer", "ball"], []],
    ["*ball*", "sub", ["Footballer", "ball"], ["bal"]],
    ["*cat*", "sub", ["Tomcats", "Catalog", "cat"], ["ca t"]],
    ["*猫", "sub", ["かわいい猫の動画"], []],
    ["*cat", "e", ["Tomcat", "cat"], ["Tomcats", "Catalog"]],
    ["*кот", "e", ["Скот", "кот"], ["Котик", "Скотина"]],
    ["cat*", "s", ["Catalog", "cat"], ["Tomcat"]],
    ["gta*", "s", ["GTA6", "gta"], ["Megagta"]],
    ["ball*", "s", ["Balls", "ball"], ["Football"]],
    ["Größe*", "s", ["Größenwahn"], ["Übergröße"]],
  ];
  for (const [w, kind, yes, no] of rows) {
    assert.equal(L.readWord(w)?.kind, kind, `${w} reads as ${kind}`);
    assert.deepEqual(misses(on([w]), yes), [], `${w} (${kind}) hides`);
    assert.deepEqual(hits(on([w]), no), [], `${w} (${kind}) keeps`);
  }
  assert.equal(L.readWord('"news"').kind, "se", "quotes read as the whole word");
});

test("UX r2 #3: with { plain: true } a word without marks also gets its reading (for the add-field preview only)", () => {
  assert.deepEqual(L.readWord("gta", { plain: true }), { term: "gta", kind: "se", warn: null });
  assert.deepEqual(L.readWord("Minecraft", { plain: true }), { term: "Minecraft", kind: "s", warn: null });
  assert.deepEqual(L.readWord("c++", { plain: true }), { term: "c++", kind: "s", warn: null });
  assert.deepEqual(L.readWord("猫", { plain: true }), { term: "猫", kind: "sub", warn: null });
  assert.equal(L.readWord("gta"), null, "rows keep no reading line for plain words");
  assert.deepEqual(L.readWord('"gta 6', { plain: true }), { warn: "unclosed" }, "an unclosed quote still only warns");
  assert.deepEqual(L.readWord("*", { plain: true }), { warn: "empty" });
  assert.equal(L.readWord("   ", { plain: true }), null);
  assert.deepEqual(L.readWord("*gta", { plain: true }), L.readWord("*gta"), "marked words read the same either way");
});

test("N1-13 the reason is the stored line, and Remove deletes that line (tech #4)", () => {
  const list = { v: 1, channels: [], words: ["*gta", "minecraft"] };
  const m = L.compile(list, { marks: true });
  const v = L.cardVerdict(m, { links: [], nameText: "Some channel", title: "Best of GTA 6" });
  assert.deepEqual(v, { kind: "word", word: "*gta" });
  const after = L.removeWord(list, v.word);
  assert.deepEqual(after.words, ["minecraft"]);
  for (const [words, title] of [[["ball", "*ball"], "football"], [["*ball", "ball"], "football"], [['"gta"', "gta*"], "gta6"], [["gta*", '"gta"'], "GTA 6"], [['"Ab"', "ab"], "AB"]]) {
    const hit = on(words)(title);
    assert.ok(words.includes(hit), `${JSON.stringify(words)} on ${title} gave ${hit}`);
    assert.ok(on([hit])(title), `${hit} alone hides ${title}`);
  }
});

test("N1-14 checkTitle answers with the stored line or null; an empty title is null", () => {
  const words = ['"news"', "*ball", "Minecraft"];
  assert.equal(L.checkTitle(words, "Football tonight", { marks: true }), "*ball");
  assert.equal(L.checkTitle(words, "Newsletter", { marks: true }), null);
  assert.equal(L.checkTitle(words, "", { marks: true }), null);
  assert.equal(L.checkTitle(words, "   ", { marks: true }), null);
  assert.equal(L.checkTitle([], "anything", { marks: true }), null);
});

test("N1-20 marks off: quotes and stars are literal as in 0.1.1; the apostrophe fold still works", () => {
  assert.equal(off(['"gta"'])("GTA 6"), null);
  assert.equal(off(['"gta"'])('"GTA" review'), '"gta"');
  assert.equal(off(["*ball"])("football"), null);
  assert.equal(off(["*ball"])("*ball game"), "*ball");
  assert.equal(off(["-"])("a - b"), "-", "0.1.1 meaning: a bare dash matches a dash");
  assert.equal(off(["here's"])("Here’s why"), "here's");
  assert.equal(L.compileWords(['"gta"'])("GTA 6") === null, !L.FEATURES.marks, "the default follows FEATURES.marks");
});

const COMPAT = [
  ['"gta"', ["GTA 6", "«GTA» обзор", '"GTA" review', "GTAV"]],
  ["“gta”", ["GTA 6", "“GTA” review"]],
  ["«кино»", ["Кино 2026", "«Кино» обзор", "Кинотеатр"]],
  ["„Spiel“", ["Spiel des Jahres", "„Spiel“ heute", "Spielzeug"]],
  ["*gta", ["Best of GTA 6", "*GTA mods", "megagta"]],
  ["gta*", ["GTA6 leaks", "gta* fans", "GTA 6"]],
  ["*ball*", ["Footballer", "*ball* text"]],
  ['"here\'s why"', ["Here’s why it fails", '"Here\'s why" explained']],
  ['"gta', ['"GTA 6"', "GTA 6"]],
  ["f*ck", ["F*ck this", "Fuck this"]],
  ["*", ["*", "a * b", "anything"]],
  ['""', ['""', "anything"]],
  ["***", ["***", "a *** b", "anything"]],
  ["!!!", ["Wow!!!", "Wow!"]],
  ["?!", ["What?!", "What?"]],
  ["-", ["a - b", "ab"]],
  ["...", ["Wait...", "Wait"]],
];
const CHANGED = [
  '"gta" | GTA 6',
  '"gta" | «GTA» обзор',
  "“gta” | GTA 6",
  "«кино» | Кино 2026",
  "„Spiel“ | Spiel des Jahres",
  "*gta | Best of GTA 6",
  "*gta | megagta",
  "gta* | GTA6 leaks",
  "gta* | GTA 6",
  "*ball* | Footballer",
  '"here\'s why" | Here’s why it fails',
  "* | *",
  "* | a * b",
  '"" | ""',
  "*** | ***",
  "*** | a *** b",
];

test("N1-11 compat table: every 0.1.1 word with a quote or an edge star, old and new verdict; changed rows named", (t) => {
  const changed = [];
  const rows = [];
  for (const [w, titles] of COMPAT) {
    for (const t of titles) {
      const before = OLD.compileWords([w])(t) !== null;
      const after = on([w])(t) !== null;
      rows.push(`${w} | ${t} | 0.1.1 ${before ? "hides" : "shows"} | 0.2 ${after ? "hides" : "shows"}`);
      if (before !== after) changed.push(`${w} | ${t}`);
    }
  }
  t.diagnostic(rows.join("\n"));
  assert.deepEqual(changed, CHANGED);
});

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = s;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const ALPHABETS = ["abcdefghijklmnopqrstuvwxyz", "абвгдеёжзийклмнопрстуфхцчшщыьэюя", "äöüßaeiounrst", "ãõçáéíóúâêôaeio", "0123456789", "猫犬ゲーム実況動画", " ", "+-./&'’ʼ‘′!?#()[]_", '"“”„«»*'];
const APOSTROPHES = /['’‘ʼ′]/;
function genWord(r) {
  const len = 1 + Math.floor(r() * 9);
  let w = "";
  const base = ALPHABETS[Math.floor(r() * 4)];
  for (let i = 0; i < len; i++) {
    const pick = r();
    const set = pick < 0.75 ? base : ALPHABETS[Math.floor(r() * ALPHABETS.length)];
    w += set[Math.floor(r() * set.length)];
  }
  const p = r();
  const marked = p < 0.04 ? `"${w}"` : p < 0.08 ? `*${w}` : p < 0.12 ? `${w}*` : p < 0.14 ? `«${w}»` : w;
  return r() < 0.1 ? marked.toUpperCase() : marked;
}
function genTitle(r, words) {
  const parts = [];
  const n = 1 + Math.floor(r() * 6);
  for (let i = 0; i < n; i++) {
    const p = r();
    if (p < 0.35 && words.length) {
      let w = words[Math.floor(r() * words.length)];
      if (r() < 0.3) w = w.slice(Math.floor(r() * 2), w.length - Math.floor(r() * 2));
      parts.push(r() < 0.3 ? genWord(r) + w : r() < 0.5 ? w + genWord(r) : w);
    } else parts.push(genWord(r));
  }
  return parts.join(r() < 0.8 ? " " : ALPHABETS[7][Math.floor(r() * ALPHABETS[7].length)]);
}

test("N1-12 property: for unmarked words 0.2 gives 0.1.1's verdict on ~10,000 generated titles, apart from apostrophes", () => {
  const r = rng(20261209);
  let compared = 0;
  let marked = 0;
  let apostrophe = 0;
  const diffs = [];
  for (let i = 0; i < 150; i++) {
    const words = Array.from({ length: 3 + Math.floor(r() * 8) }, () => genWord(r));
    const plain = words.filter((w) => !L.parseMarks(w, { marks: true }).marked && !APOSTROPHES.test(w));
    marked += words.filter((w) => L.parseMarks(w, { marks: true }).marked).length;
    if (!plain.length) continue;
    const before = OLD.compileWords(plain);
    const afterOn = on(plain);
    const afterOff = off(plain);
    for (let j = 0; j < 75; j++) {
      const title = genTitle(r, plain);
      if (APOSTROPHES.test(title)) {
        apostrophe++;
        continue;
      }
      compared++;
      const b = before(title);
      for (const [label, a] of [["on", afterOn(title)], ["off", afterOff(title)]]) if ((a === null) !== (b === null)) diffs.push(`${label}: ${JSON.stringify(plain)} on ${JSON.stringify(title)}: 0.1.1 ${b}, 0.2 ${a}`);
    }
  }
  assert.ok(compared >= 8000, `compared ${compared}`);
  assert.ok(marked > 50, `generator makes marked words too (${marked})`);
  assert.deepEqual(diffs.slice(0, 10), []);
});

test("N1-12 property: with marks off every word, marked or not, gives 0.1.1's verdict apart from apostrophes", () => {
  const r = rng(7);
  let compared = 0;
  const diffs = [];
  for (let i = 0; i < 100; i++) {
    const words = Array.from({ length: 3 + Math.floor(r() * 8) }, () => genWord(r)).filter((w) => !APOSTROPHES.test(w));
    if (!words.length) continue;
    const before = OLD.compileWords(words);
    const after = off(words);
    for (let j = 0; j < 60; j++) {
      const title = genTitle(r, words);
      if (APOSTROPHES.test(title)) continue;
      compared++;
      if ((after(title) === null) !== (before(title) === null)) diffs.push(`${JSON.stringify(words)} on ${JSON.stringify(title)}`);
    }
  }
  assert.ok(compared >= 4000, `compared ${compared}`);
  assert.deepEqual(diffs.slice(0, 10), []);
});

test("N1-18 perf: 2,000 words × 1,000 titles compile under 20 ms and match under 150 ms", () => {
  const r = rng(42);
  const words = Array.from({ length: 2000 }, (_, i) => {
    const w = `${genWord(r)}${i}`;
    return i % 4 === 0 ? `"${w}"` : i % 4 === 1 ? `*${w}` : i % 4 === 2 ? `${w}*` : w;
  });
  const titles = Array.from({ length: 1000 }, () => genTitle(r, []).slice(0, 100));
  let compileMs = Infinity;
  let matchMs = Infinity;
  for (let run = 0; run < 5; run++) {
    const t0 = performance.now();
    const f = on(words);
    const t1 = performance.now();
    for (const t of titles) f(t);
    const t2 = performance.now();
    compileMs = Math.min(compileMs, t1 - t0);
    matchMs = Math.min(matchMs, t2 - t1);
  }
  assert.ok(compileMs < 20, `compile ${compileMs.toFixed(1)} ms`);
  assert.ok(matchMs < 150, `match ${matchMs.toFixed(1)} ms`);
});

test("A1-18: with allow on, 'Check a title' carries checkTitleNote, which quotes each locale's listAllowed heading; list.js renders it only with both flags", () => {
  const root = path.join(__dirname, "..");
  for (const loc of fs.readdirSync(path.join(root, "_locales"))) {
    const m = JSON.parse(fs.readFileSync(path.join(root, "_locales", loc, "messages.json"), "utf8"));
    assert.ok(m.checkTitleNote?.message.includes(`"${m.listAllowed.message}"`), `${loc}.checkTitleNote quotes listAllowed`);
  }
  const list = fs.readFileSync(path.join(root, "list.js"), "utf8");
  assert.match(list, /L\.FEATURES\.allow \? \[el\("p", \{ class: "muted", id: "checkTitleNote" \}, t\("checkTitleNote"\)\)\] : \[\]/);
});
