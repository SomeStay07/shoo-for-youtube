import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, OUT, EXT, ROOT } from "./harness.mjs";

const { check } = reporter("import-ui");
const ctx = await launch({ name: "import-ui", colorScheme: "light" });
await closeWelcome(ctx);
const SEED = { v: 1, channels: [{ handle: "@keepme", name: "Keep Me", added: 5, source: "card" }], words: ["keepword"] };
await setList(ctx, SEED);
const base = JSON.stringify(await getList(ctx));
const lp = await ctx.context.newPage();
await lp.goto(`chrome-extension://${ctx.extId}/list.html`);
await lp.waitForFunction(() => document.body.dataset.ready === "1");
const result = () => lp.evaluate(() => [...document.querySelectorAll("#result p")].map((n) => n.textContent));
const clearResult = () => lp.evaluate(() => (document.getElementById("result").textContent = ""));
const box = () => lp.evaluate(() => document.querySelector("#manyBox textarea").value);
await lp.evaluate(() => (document.getElementById("many").open = true));

async function pasteAdd(text) {
  await clearResult();
  await lp.evaluate((v) => {
    const a = document.querySelector("#manyBox textarea");
    a.value = v;
    a.dispatchEvent(new Event("input", { bubbles: true }));
  }, text);
  await lp.click("#manyBox button");
  return (await until(result, (r) => r.length > 0, 30000)).value;
}
async function pasteEvent(text) {
  await clearResult();
  await lp.evaluate(() => (document.querySelector("#manyBox textarea").value = ""));
  await lp.focus("#manyBox textarea");
  await lp.evaluate((v) => {
    const a = document.querySelector("#manyBox textarea");
    a.value = v;
    a.dispatchEvent(new Event("paste", { bubbles: true }));
  }, text);
  return (await until(result, (r) => r.length > 0, 30000)).value;
}
async function file(path) {
  await clearResult();
  await lp.setInputFiles("#importFile input[type=file]", path);
  return (await until(result, (r) => r.length > 0, 60000)).value;
}

const big = Array.from({ length: 20001 }, (_, i) => `Channel Number ${i}`).join("\n");
const r1 = await pasteAdd(big);
const kept1 = await box();
check("paste box keeps the text after 'too long' (Add button)", r1[0] === ctx.msg("importTooBig") && kept1 === big && JSON.stringify(await getList(ctx)) === base, { result: r1, keptChars: kept1.length });
const junk = '{"filterData": {"channelId": [';
const r2 = await pasteAdd(junk);
const kept2 = await box();
check("paste box keeps the text after 'nothing found' (Add button)", r2[0] === ctx.msg("importNothing") && kept2 === junk, { result: r2, kept: kept2 });
const r3 = await pasteEvent(junk);
const kept3 = await box();
check("paste box keeps the text after 'nothing found' (paste)", r3[0] === ctx.msg("importNothing") && kept3 === junk, { result: r3, kept: kept3 });
const empty = await pasteAdd('{"filterData":{"channelId":[],"title":[]},"options":{"shorts":true}}');
check("a BlockTube file with nothing to add says so and still names the setting it can't carry over", JSON.stringify(empty) === JSON.stringify([ctx.msg("importNothingToAdd"), ctx.msg("importSkippedSettings", ctx.msg("importSetShorts"))]) && JSON.stringify(await getList(ctx)) === base, empty);
const r4 = await pasteAdd("@okchannel\nAnother Name");
const kept4 = await box();
check("a paste that imports something still clears the box", /: 2\b/.test(r4[0] || "") && kept4 === "", { result: r4, kept: kept4 });
await lp.click("#result .import-undo");
await until(() => getList(ctx), (l) => JSON.stringify(l) === base, 3000);

const many = Array.from({ length: 20000 }, (_, i) => `Bulk Channel ${i}`).join("\n");
const r5 = await pasteAdd(many);
const want = ctx.msg("importResult", new Intl.NumberFormat("en-US").format(20000), "0");
check("numbers in the import result are formatted for the UI language (20,000)", r5[0] === want, { got: r5[0], want });
if (await lp.$("#result .import-undo")) await lp.click("#result .import-undo");
await until(() => getList(ctx), (l) => JSON.stringify(l) === base, 5000);

const zip = join(OUT, "import-ui-big.zip");
const buf = Buffer.alloc(21_000_000);
for (let i = 0; i < buf.length; i++) buf[i] = (i * 131 + 7) % 256;
writeFileSync(zip, buf);
const r6 = await file(zip);
check("a file over the size cap that isn't text (zip/video) says 'nothing found', not 'too long'", r6[0] === ctx.msg("importNothing") && JSON.stringify(await getList(ctx)) === base, r6);
const bin10 = join(OUT, "import-ui-10mb.bin");
writeFileSync(bin10, buf.subarray(0, 10_000_000));
const r8 = await file(bin10);
check("a binary file under the 20 MB cap but over 5 M characters (10 MB video/zip) says 'nothing found', not 'too long'", r8[0] === ctx.msg("importNothing") && JSON.stringify(await getList(ctx)) === base, r8);
const mixed = join(OUT, "import-ui-text-then-binary.bin");
writeFileSync(mixed, Buffer.concat([Buffer.alloc(9000, 0x61), buf.subarray(0, 10_000_000)]));
const r9 = await file(mixed);
check("a 10 MB file that starts as text and turns binary later says 'nothing found', not 'too long'", r9[0] === ctx.msg("importNothing") && JSON.stringify(await getList(ctx)) === base, r9);
const txt = join(OUT, "import-ui-big.txt");
writeFileSync(txt, Buffer.alloc(21_000_000, 0x61));
const r7 = await file(txt);
check("a text file over the size cap still says 'too long'", r7[0] === ctx.msg("importTooBig") && JSON.stringify(await getList(ctx)) === base, r7);
const FEATURES = createRequire(import.meta.url)(join(process.env.EXT || EXT, "lib.js")).FEATURES;
const cbSample = join(ROOT, "test/samples/ChannelBlocker-2026-11-15.save");
await setList(ctx, SEED);
const cb = await file(cbSample);
const cbList = await getList(ctx);
if (FEATURES.allow) {
  check("A1-06: the Channel Blocker sample reports one exception added to 'Words don't hide these channels', no conflict line, skipped 1", cb.includes(ctx.msg("importAllowedChannelBlocker", "1")) && !cb.some((l) => l.startsWith(ctx.msg("importConflictsHidden", "").replace(/:\s*$/, "")) || l.startsWith(ctx.msg("importConflictsAllowed", "").replace(/:\s*$/, ""))) && cb.includes(ctx.msg("importSkippedOther", "1")) && cbList.allow?.length === 1 && cbList.allow[0].name === "Good Channel", { cb, allow: cbList.allow });
  await lp.click("#result .import-undo");
  await until(() => getList(ctx), (l) => JSON.stringify(l) === base, 3000);
  await setList(ctx, { ...SEED, channels: [...SEED.channels, { name: "Good Channel", added: 6, source: "card" }] });
  const cb2 = await file(cbSample);
  const l2 = await getList(ctx);
  check("A1-06 / UX W3: when the exception is already a hidden channel: the conflict line names it, nothing moved", cb2.includes(ctx.msg("importConflictsHidden", "Good Channel")) && !l2.allow && l2.channels.some((c) => c.name === "Good Channel"), { cb2, allow: l2.allow });
  await lp.click("#result .import-undo");
  await until(() => getList(ctx), (l) => !(l.channels || []).some((c) => c.name === "Slop Farm TV"), 3000);
  await setList(ctx, SEED);
  const inFile = join(OUT, "import-ui-cb-both.save");
  writeFileSync(inFile, JSON.stringify({ version: "1.0", blockedChannels: ["Both A", "Both B", "Both C", "Both D", "Only Hidden"], excludedChannels: ["Both A", "Both B", "Both C", "Both D"], blockedVideoTitles: {}, blockedChannelsRegExp: {}, blockedComments: {} }));
  const both = await file(inFile);
  const lb = await getList(ctx);
  check("UX W3: a channel in both lists of one Channel Blocker file goes to 'Words don't hide' (its exception wins); the line names 3 and counts the rest", both.includes(ctx.msg("importConflictsAllowed", ctx.msg("importConflictsMore", "Both A, Both B, Both C", "1"))) && lb.allow?.length === 4 && lb.channels.some((c) => c.name === "Only Hidden") && !lb.channels.some((c) => c.name?.startsWith("Both")), { both, allow: lb.allow?.map((c) => c.name) });
  const link = await lp.$("#result a.to-allow");
  if (link) await link.click();
  const focused = await until(() => lp.evaluate(() => ({ id: document.activeElement?.id, top: Math.round(document.getElementById("allowHead").getBoundingClientRect().top), vh: innerHeight })), (v) => v.id === "allowHead", 2000);
  check("UX W5: the 'added to Words don't hide' line links to the section: a click brings its heading into view and focuses it", Boolean(link) && focused.ok && focused.value.top >= 0 && focused.value.top < focused.value.vh - 100, focused.value);
  await undoAll();
  await setList(ctx, SEED);
  const shooFile = join(OUT, "import-ui-shoo-allow.json");
  writeFileSync(shooFile, JSON.stringify({ format: "shoo-list", version: 1, channels: [], words: [], allow: [{ handle: "@shooallowimport" }] }));
  const sh = await file(shooFile);
  check("A1-06: Shoo's own export: 'Added to \"Words don't hide these channels\": 1', and Undo import is offered", sh.includes(ctx.msg("importAllowed", "1")) && Boolean(await lp.$("#result .import-undo")), sh);
  await lp.click("#result .import-undo");
  const un = await until(() => getList(ctx), (l) => JSON.stringify(l) === base, 3000);
  check("A1-17 [F]: Undo import takes the section entry away again", un.ok, un.value);
} else {
  check("flag off: the Channel Blocker exception stays counted in 'Other entries skipped' (2), no section line", cb.includes(ctx.msg("importSkippedOther", "2")) && !cbList.allow, cb);
}
async function undoAll() {
  if (await lp.$("#result .import-undo")) await lp.click("#result .import-undo");
  await until(() => getList(ctx), (l) => JSON.stringify(l) === base, 3000);
}
const noLinkKey = FEATURES.shortsSkip && FEATURES.comments ? "importNoLinkShortsComments" : FEATURES.shortsSkip ? "importNoLinkShorts" : FEATURES.comments ? "importNoLinkComments" : "importNoLink";
await setList(ctx, SEED);
const btLines = await file(join(ROOT, "test/samples/blocktube_backup.json"));
check(`BlockTube sample: one line per channel: '${noLinkKey}' counts the 1 name-only channel, 'importIdOnly' the 1 bare UC ID; the two UC ids with a name are on neither`, btLines.includes(ctx.msg(noLinkKey, "1")) && btLines.includes(ctx.msg("importIdOnly", "1")), btLines);
await undoAll();
if (FEATURES.allow) {
  const cbOnly = join(OUT, "import-ui-cb-exceptions-only.save");
  writeFileSync(cbOnly, JSON.stringify({ version: "1.0", blockedChannels: [], excludedChannels: ["Dust", "somecreator"], blockedVideoTitles: {}, blockedChannelsRegExp: {}, blockedComments: {} }));
  const ex = await file(cbOnly);
  check("Channel Blocker file with only exceptions: they go to the section, and neither the by-name nor the by-ID line shows", ex.includes(ctx.msg("importAllowedChannelBlocker", "2")) && !ex.some((l) => l === ctx.msg(noLinkKey, "2") || l === ctx.msg("importIdOnly", "2")) && ex.length === 2, ex);
  await undoAll();
}
const why = FEATURES.shortsSkip && FEATURES.comments ? "addedAsNameShortsComments" : FEATURES.shortsSkip ? "addedAsNameShorts" : FEATURES.comments ? "addedAsNameComments" : null;
for (const [text, want] of [["Solo Name Channel", why ? `${ctx.msg("addedAsName")} ${ctx.msg(why)}` : ctx.msg("addedAsName")], ["https://www.youtube.com/@solohandle", ctx.msg("addedAsHandle")], ["https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv", ctx.msg("addedAsLink")]]) {
  const got = await pasteAdd(text);
  check(`L1-07 'Paste a list' with one channel (${text}): the echo line says how it was read, no count line`, got[0] === ctx.msg("importResult", "1", "0") && got[1] === want && !got.some((l) => l.startsWith(ctx.msg(noLinkKey, "").split(":")[0])), got);
  await undoAll();
}
const two = await pasteAdd("Solo Name One\nSolo Name Two");
check(`'Paste a list' with several names: the count line '${noLinkKey}' instead of an echo per entry`, two.includes(ctx.msg(noLinkKey, "2")) && !two.includes(ctx.msg("addedAsName")), two);
await undoAll();
await setList(ctx, null);
await finish(ctx, check);

for (const [locale, number] of [["ru", "20\u00a0000"], ["de", "20.000"]]) {
  const lc = await launch({ name: `import-ui-${locale}`, locale, colorScheme: "light" });
  await closeWelcome(lc);
  const p = await lc.context.newPage();
  await p.goto(`chrome-extension://${lc.extId}/list.html`);
  await p.waitForFunction(() => document.body.dataset.ready === "1");
  const env = await p.evaluate(() => ({ ui: chrome.i18n.getUILanguage(), intl: Intl.NumberFormat().resolvedOptions().locale, lang: document.documentElement.lang }));
  await p.evaluate((v) => {
    document.getElementById("many").open = true;
    const a = document.querySelector("#manyBox textarea");
    a.value = v;
    a.dispatchEvent(new Event("input", { bubbles: true }));
  }, many);
  await p.click("#manyBox button");
  const got = (await until(() => p.evaluate(() => [...document.querySelectorAll("#result p")].map((n) => n.textContent)), (r) => r.length > 0, 60000)).value[0];
  const want = lc.msg("importResult", number, "0");
  check(`browser UI language ${locale} (--lang=${locale}): the import count is formatted '${number}'`, got === want && env.ui.startsWith(locale) && env.intl.startsWith(locale), { got, want, env, messages: lc.lang });
  await finish(lc, check);
}
