import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, EXT } from "./harness.mjs";
import { bestTiming } from "./measure.mjs";

const TRIES = 3;

const { check } = reporter("list-page");
const ctx = await launch({ name: "list-page", colorScheme: "light" });
await closeWelcome(ctx);

const big = (n, w) => ({
  v: 1,
  channels: Array.from({ length: n }, (_, i) => ({ ...(i % 2 ? { handle: `@SomeLongChannelHandle${i}` } : {}), ...(i % 3 === 0 ? { id: "UC" + String(i).padStart(22, "x") } : {}), ...(i % 7 === 6 && (i % 2 || i % 3 === 0) ? {} : { name: `Some Channel Name ${i} – Official` }), added: 1763200000000 + i, source: i % 3 ? "card" : "import" })),
  words: Array.from({ length: w }, (_, i) => `keyword number ${i}`),
});

const tries = await ctx.worker.evaluate(async ({ lists, n }) => {
  const out = {};
  for (const [label, list] of Object.entries(lists)) {
    out[label] = [];
    for (let k = 0; k < n; k++) {
      await chrome.storage.local.remove("list");
      let t0 = performance.now();
      await chrome.storage.local.set({ list });
      const setMs = performance.now() - t0;
      t0 = performance.now();
      const { list: back } = await chrome.storage.local.get("list");
      const getMs = performance.now() - t0;
      out[label].push({ setMs: +setMs.toFixed(1), getMs: +getMs.toFixed(1), bytesInUse: await chrome.storage.local.getBytesInUse("list"), same: JSON.stringify(back).length === JSON.stringify(list).length });
    }
  }
  return out;
}, { lists: { big: big(5000, 500), small: big(500, 50) }, n: TRIES });
const timing = { big: bestTiming(tries.big), small: bestTiming(tries.small) };
check(`5,000 channels + 500 words save and load under 50 ms each (best of ${TRIES}), under 1 MB`, timing.big.setMs < 50 && timing.big.getMs < 50 && timing.big.bytesInUse < 1048576 && timing.big.same, timing.big);
check("500 channels + 50 words are at most 100 KB in storage", timing.small.bytesInUse <= 102400, timing.small);

await setList(ctx, big(5000, 500));
const page = await ctx.context.newPage();
await page.goto(`chrome-extension://${ctx.extId}/list.html`);
await page.waitForFunction(() => document.body.dataset.ready === "1");
const load = await page.evaluate(() => ({ getMs: Number(document.body.dataset.getMs), loadMs: Number(document.body.dataset.loadMs), rows: document.querySelectorAll("#channels .row").length, words: document.querySelectorAll("#words .row").length, first: document.querySelector("#channels .row .name")?.textContent }));
check("list page with 5,000 + 500: storage read under 50 ms, every row rendered, newest first", load.getMs < 50 && load.rows === 5000 && load.words === 500 && load.first === "Some Channel Name 4999 – Official", load);
check("list page full render time (reported, no threshold in the spec)", true, `${load.loadMs} ms`);
const i18nAt = () => page.evaluate(() => ({ h1: document.querySelector("h1")?.textContent ?? null, button: document.querySelector("#channels .row button")?.textContent ?? null, get: chrome.i18n.getMessage("unhideChannel"), ui: chrome.i18n.getUILanguage(), sinceLoad: Math.round(performance.now()) }));
const i18n0 = await i18nAt();
check("list page strings are there right after load (heading, a row's button, getMessage)", i18n0.h1 === ctx.msg("listTitle") && i18n0.button === ctx.msg("unhideChannel") && i18n0.get === ctx.msg("unhideChannel"), i18n0);

await setList(ctx, { v: 1, channels: [{ handle: "@AAA", name: "Alpha Channel", added: 3, source: "card" }, { id: "UCabcdefghijklmnopqrstuv", added: 2, source: "import" }, { name: "Gamma Name", added: 1, source: "sidebar" }], words: ["alpha", "beta"] });
await until(() => page.evaluate(() => document.querySelectorAll("#channels .row").length), (n) => n === 3, 3000);
const rows = await page.evaluate(() => [...document.querySelectorAll("#channels .row")].map((r) => ({ name: r.querySelector(".name")?.textContent, link: r.querySelector("a:not(.find-yt)")?.getAttribute("href") || null, findYt: r.querySelector("a.find-yt")?.getAttribute("href") || null, button: r.querySelector("button")?.textContent })));
const i18n1 = await i18nAt();
if (rows.some((r) => !r.button)) check("diagnostic: strings went empty after a storage-driven redraw", false, { before: i18n0, now: i18n1 });
check("rows: name, @handle or id linking to the channel, Unhide; ID-only row says the name comes later; name-only row has Find on YouTube", rows[0].name === "Alpha Channel" && rows[0].link === "https://www.youtube.com/@AAA" && rows[0].findYt === null && rows[1].name === ctx.msg("listIdOnlyRow") && rows[1].link === "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv" && rows[1].findYt === null && rows[2].link === null && rows[2].findYt === "https://www.youtube.com/results?search_query=Gamma%20Name&sp=EgIQAg%3D%3D" && rows[0].button === ctx.msg("unhideChannel"), rows);

await page.fill("#filter", "gamma");
const filtered = await page.evaluate(() => ({ ch: document.querySelectorAll("#channels .row").length, w: document.querySelectorAll("#words .row").length }));
await page.fill("#filter", "@aa");
const byHandle = await page.evaluate(() => document.querySelectorAll("#channels .row").length);
await page.fill("#filter", "UCabc");
const byId = await page.evaluate(() => document.querySelectorAll("#channels .row").length);
await page.fill("#filter", "");
check("filter-as-you-type over names, handles, ids, words", filtered.ch === 1 && filtered.w === 0 && byHandle === 1 && byId === 1, { filtered, byHandle, byId });

await page.click('#channels .row[data-key="h:aaa"] button');
const removed = await until(() => page.evaluate(() => document.querySelector("#channels .removed")?.textContent || null), Boolean, 3000);
const l1 = await getList(ctx);
check("Unhide leaves 'Removed: <name> · Undo' in its place", removed.value === ctx.msg("listRemoved", "Alpha Channel") + ctx.msg("undo") && l1.channels.length === 2 && (await page.evaluate(() => document.querySelector("#channels .row").classList.contains("removed"))), { removed: removed.value, left: l1.channels.length });
await page.click("#channels .removed button");
const l2 = await until(() => getList(ctx), (l) => l.channels.length === 3, 3000);
check("Undo puts the channel back at its old place", l2.ok && l2.value.channels[0].handle === "@AAA", l2.value.channels.map((c) => c.handle || c.id || c.name));

await page.fill('#words .row[data-word="beta"] input', "betas");
await page.press('#words .row[data-word="beta"] input', "Tab");
const l3 = await until(() => getList(ctx), (l) => l.words.includes("betas"), 3000);
check("words edit in place", l3.ok, l3.value.words);
await page.click('#words .row[data-word="alpha"] button');
const wr = await until(() => page.evaluate(() => document.querySelector("#words .removed")?.textContent || null), Boolean, 3000);
check("removing a word leaves 'Removed: <word> · Undo'", wr.value === ctx.msg("listRemoved", "alpha") + ctx.msg("undo"), wr.value);
await page.click("#words .removed button");
const l4 = await until(() => getList(ctx), (l) => l.words[0] === "alpha", 3000);
check("Undo puts the word back", l4.ok, l4.value.words);

const W = (w) => `#words .row[data-word="${w}"] input`;
const listed = await getList(ctx);
await page.click(W("betas"));
await page.press(W("betas"), "End");
await page.keyboard.type("on");
await page.evaluate((s) => (document.querySelector(s).dataset.qaSame = "1"), W("betas"));
await ctx.worker.evaluate((l) => chrome.storage.local.set({ list: l }), JSON.parse(JSON.stringify(listed)));
await sleep(400);
const same = await page.evaluate((s) => document.querySelector(s)?.dataset.qaSame === "1", W("betas"));
await ctx.worker.evaluate((l) => chrome.storage.local.set({ list: l }), { ...listed, channels: listed.channels.map((c) => (c.handle === "@AAA" ? { ...c, name: "Alpha Channel Renamed" } : c)) });
await until(() => page.evaluate(() => [...document.querySelectorAll("#channels .row .name")].map((n) => n.textContent)), (n) => n.includes("Alpha Channel Renamed"), 3000);
const typing = await page.evaluate(() => {
  const a = document.activeElement;
  return { value: a?.value, row: a?.closest?.("li")?.dataset.word ?? null, caret: [a?.selectionStart, a?.selectionEnd] };
});
check("a YouTube tab saves a learned name while a word is being edited: the field keeps focus, the typed text and the caret; a save that changes nothing redraws nothing", same && typing.value === "betason" && typing.row === "betas" && typing.caret[0] === 7 && typing.caret[1] === 7, { same, typing });
await page.keyboard.type("s");
await page.keyboard.press("Enter");
const l4b = await until(() => getList(ctx), (l) => l.words.includes("betasons"), 3000);
check("…and that edit, finished after the redraw, is saved on Enter", l4b.ok && !l4b.value.words.includes("betas"), l4b.value.words);
if (!l4b.ok) await setList(ctx, { ...listed, words: ["alpha", "betasons"] });
await page.waitForSelector(W("betasons"));

const removedLine = () => page.evaluate(() => document.querySelector("#words .removed")?.textContent || null);
const undoRemoved = async (want) => {
  if (await removedLine()) await page.click("#words .removed button");
  const back = await until(() => getList(ctx), (l) => JSON.stringify(l.words) === JSON.stringify(want), 3000);
  if (!back.ok) await setList(ctx, { ...(await getList(ctx)), words: want });
  return back;
};
await page.fill(W("betasons"), "Alpha");
await page.press(W("betasons"), "Enter");
const merged = await until(removedLine, Boolean, 3000);
const l4m = await getList(ctx);
check("editing a word into another listed word merges them: the edited one goes with 'Removed: <word> · Undo'", merged.value === ctx.msg("listRemoved", "betasons") + ctx.msg("undo") && JSON.stringify(l4m.words) === '["alpha"]', { shown: merged.value, words: l4m.words });
const lm = await undoRemoved(["alpha", "betasons"]);
check("…and Undo brings the edited word back", lm.ok, lm.value.words);
await page.waitForSelector(W("betasons"));
await page.fill(W("betasons"), "");
await page.press(W("betasons"), "Enter");
const cleared = await until(removedLine, Boolean, 3000);
const l4c = await getList(ctx);
const undoFocused = await page.evaluate(() => document.activeElement?.closest("#words .removed") !== null && document.activeElement?.tagName === "BUTTON");
check("emptying a word and pressing Enter removes it like Remove does: 'Removed: <word> · Undo', focus on Undo", cleared.value === ctx.msg("listRemoved", "betasons") + ctx.msg("undo") && !l4c.words.includes("betasons") && undoFocused, { shown: cleared.value, words: l4c.words, undoFocused });
const l4d = await undoRemoved(["alpha", "betasons"]);
check("…and Undo puts it back in its place", l4d.ok, l4d.value.words);

await page.waitForSelector(W("betasons"));
await page.fill(W("betasons"), "");
await page.click(W("alpha"));
await until(removedLine, Boolean, 3000);
await sleep(300);
const stayed = await page.evaluate(() => document.activeElement?.closest("li")?.dataset.word ?? document.activeElement?.tagName);
check("emptying a word, then clicking into another word: that word is removed with Undo, and focus stays where it was clicked", stayed === "alpha", { stayed });
await undoRemoved(["alpha", "betasons"]);

await page.waitForSelector(W("betasons"));
await page.fill(W("betasons"), "betas typo");
await page.press(W("betasons"), "Escape");
await sleep(300);
const esc = { field: await page.evaluate((s) => document.querySelector(s)?.value ?? null, W("betasons")), focus: await page.evaluate(() => document.activeElement?.tagName), words: (await getList(ctx)).words };
check("Esc while editing a word puts the old word back and leaves the field", esc.field === "betasons" && esc.focus !== "INPUT" && JSON.stringify(esc.words) === '["alpha","betasons"]', esc);

await page.fill(W("betasons"), "betaz");
await page.click('#words .row[data-word="betasons"] button', { delay: 150 });
const renamedGone = await until(removedLine, Boolean, 3000);
const l4r = await until(() => getList(ctx), (l) => JSON.stringify(l.words) === '["alpha"]', 3000);
check("edit a word, then press its Remove with a normal 150 ms click: the click lands and that word goes (the unsaved edit with it), nothing is left behind", renamedGone.value === ctx.msg("listRemoved", "betasons") + ctx.msg("undo") && l4r.ok, { shown: renamedGone.value, words: l4r.value.words });
await undoRemoved(["alpha", "betasons"]);
await page.waitForSelector(W("betasons"));

// B1 (0.3.0): edit one word, then click Remove on another word with a normal 150 ms click.
await page.fill(W("betasons"), "betac");
await page.click('#words .row[data-word="alpha"] button', { delay: 150 });
const crossGone = await until(() => getList(ctx), (l) => !l.words.includes("alpha"), 3000);
check("B1: edit one word, then press Remove on another word (150 ms click): the click lands and removes the other word", crossGone.ok, crossGone.value?.words);
await undoRemoved(["alpha", "betasons"]);
await page.waitForSelector(W("betasons"));

await page.fill(W("betasons"), "");
await page.evaluate((q) => {
  window.__hasFocus = Document.prototype.hasFocus;
  Document.prototype.hasFocus = () => false;
  document.querySelector(q).blur();
}, W("betasons"));
await sleep(600);
const away = { words: (await getList(ctx)).words, field: await page.evaluate((q) => document.querySelector(q)?.value ?? null, W("betasons")) };
await page.evaluate((q) => {
  Document.prototype.hasFocus = window.__hasFocus;
  const f = document.querySelector(q);
  if (f) f.value = "betasons";
}, W("betasons"));
check("a word field emptied and then left by a tab or window switch (blur while the page has no focus) saves nothing: the word stays listed, the field keeps what was typed", JSON.stringify(away.words) === '["alpha","betasons"]' && away.field === "", away);
await undoRemoved(["alpha", "betasons"]);
await page.waitForSelector(W("betasons"));
await setList(ctx, { ...(await getList(ctx)), words: ["alpha", "betasons"] });
await page.waitForSelector(W("betasons"));

const emptyAdd = await page.evaluate(() => document.getElementById("addWordButton").disabled);
await page.fill("#addWord", "  ");
const blankAdd = await page.evaluate(() => document.getElementById("addWordButton").disabled);
await page.fill("#addWord", "x");
const typedAdd = await page.evaluate(() => document.getElementById("addWordButton").disabled);
check("the word 'Add' is disabled while the field is empty or blank and enabled once something is typed", emptyAdd && blankAdd && !typedAdd, { emptyAdd, blankAdd, typedAdd });
await page.fill("#addWord", "Gamma ray");
await page.press("#addWord", "Enter");
const l5 = await until(() => getList(ctx), (l) => l.words.includes("Gamma ray"), 3000);
check("add a word", l5.ok, l5.value.words);
const addButton = await page.evaluate(() => {
  const b = document.querySelector("#addWordForm button");
  return b ? { text: b.textContent, visible: b.checkVisibility(), type: b.type } : null;
});
await page.fill("#addWord", "Delta wave");
if (addButton) await page.click("#addWordForm button");
const l5b = await until(() => getList(ctx), (l) => l.words.includes("Delta wave"), 3000);
check("a visible 'Add' button next to the word field adds the word", addButton?.text === ctx.msg("importAdd") && addButton.visible && l5b.ok && (await page.inputValue("#addWord")) === "", { addButton, words: l5b.value?.words });
const afterAdd = await page.evaluate(() => ({ focus: document.activeElement?.id || document.activeElement?.tagName, disabled: document.getElementById("addWordButton").disabled }));
check("after adding with the button, focus is back in the word field and 'Add' is disabled again", afterAdd.focus === "addWord" && afterAdd.disabled, afterAdd);

const listNow = await getList(ctx);
const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export")]);
const file = readFileSync(await download.path(), "utf8");
const exported = JSON.parse(file);
check("Export writes one JSON file in the Shoo format", exported.format === "shoo-list" && exported.version === 1 && exported.channels.length === 3 && /^shoo-list-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()), { name: download.suggestedFilename(), format: exported.format });
await setList(ctx, null);
await page.setInputFiles("#importFile input[type=file]", { name: "back.json", mimeType: "application/json", buffer: Buffer.from(file) });
const round = await until(() => getList(ctx), (l) => l?.channels?.length === 3, 3000);
const norm = (l) => JSON.stringify({ channels: l.channels.map((c) => Object.fromEntries(Object.entries(c).sort())), words: l.words });
check("re-importing the export gives the same list", round.ok && norm(round.value) === norm(listNow), { same: round.ok && norm(round.value) === norm(listNow) });

await page.click("#many summary");
const manyEmpty = await page.evaluate(() => document.querySelector("#manyBox .paste > button").disabled);
await page.fill("#manyBox textarea", "x");
const manyTyped = await page.evaluate(() => document.querySelector("#manyBox .paste > button").disabled);
check("'Paste a list' Add is disabled while the box is empty", manyEmpty && !manyTyped, { manyEmpty, manyTyped });
await page.fill("#manyBox textarea", "https://www.youtube.com/@DeltaChan\nEpsilon Name");
await page.click("#manyBox button");
const l6 = await until(() => getList(ctx), (l) => l.channels.length === 5, 3000);
check("'Add many (paste)' uses the same parser", l6.ok && l6.value.channels.some((c) => c.handle === "@DeltaChan") && l6.value.channels.some((c) => c.name === "Epsilon Name"), l6.value.channels.slice(-2));

const resultText = () => page.evaluate(() => document.getElementById("result").textContent.trim());
const settle = async (prev) => (await until(resultText, (t) => t && t !== prev, 5000)).value;
const before7 = JSON.stringify(await getList(ctx));
let shown = await resultText();
const pasteMany = async (text) => {
  await page.evaluate(() => (document.getElementById("many").open = true));
  await page.evaluate((v) => {
    const a = document.querySelector("#manyBox textarea");
    a.value = v;
    a.dispatchEvent(new Event("input", { bubbles: true }));
  }, text);
  await page.click("#manyBox button");
};
await pasteMany(Array.from({ length: 20_001 }, (_, i) => `Channel Number ${i}`).join("\n"));
shown = (await until(resultText, (t) => t && t !== shown, 30000)).value;
check("20,001 pasted lines: nothing added, the line says the list is too long", shown === ctx.msg("importTooBig") && JSON.stringify(await getList(ctx)) === before7, { shown });
await page.evaluate(() => (document.getElementById("result").textContent = ""));
await page.setInputFiles("#importFile input[type=file]", { name: "huge.txt", mimeType: "text/plain", buffer: Buffer.alloc(20_000_001, "a") });
shown = await settle("");
check("a file over the size cap: nothing added, the line says the list is too long", shown === ctx.msg("importTooBig") && JSON.stringify(await getList(ctx)) === before7, { shown });
const bt = JSON.stringify(JSON.parse(readFileSync(new URL("../../test/samples/blocktube_backup.json", import.meta.url), "utf8")), null, 2);
const broken = [
  ["malformed JSON paste", () => pasteMany('{"filterData": {"channelId": [')],
  ["truncated BlockTube backup file", () => page.setInputFiles("#importFile input[type=file]", { name: "blocktube.json", mimeType: "application/json", buffer: Buffer.from(bt.slice(0, Math.floor(bt.length * 0.6))) })],
  ["binary file", () => page.setInputFiles("#importFile input[type=file]", { name: "pic.json", mimeType: "application/json", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0xff, 0xfe, 0x01]) })],
];
for (const [label, act] of broken) {
  await page.evaluate(() => (document.getElementById("result").textContent = ""));
  await act();
  shown = await settle("");
  check(`${label}: nothing added, 'nothing found' line`, shown === ctx.msg("importNothing") && JSON.stringify(await getList(ctx)) === before7, { shown, list: JSON.stringify(await getList(ctx)) === before7 ? "unchanged" : (await getList(ctx)).channels.slice(-3) });
  if (await page.$("#result .import-undo")) await page.click("#result .import-undo");
  await until(async () => JSON.stringify(await getList(ctx)), (j) => j === before7, 3000);
}

const FEATURES = createRequire(import.meta.url)(join(process.env.EXT || EXT, "lib.js")).FEATURES;
if (FEATURES.allow) {
  await setList(ctx, { v: 1, channels: [], words: ["gta"] });
  await until(() => page.evaluate(() => document.querySelectorAll("#channels .row").length), (n) => n === 0, 3000);
  const sec = await page.evaluate(() => {
    const s = document.getElementById("allowSection");
    const f = document.getElementById("addAllow");
    return s && { visible: s.checkVisibility(), head: s.querySelector("h2")?.textContent, hint: document.getElementById("allowHint")?.textContent, field: f?.checkVisibility(), placeholder: f?.placeholder, label: f?.getAttribute("aria-label"), describedby: f?.getAttribute("aria-describedby"), button: document.getElementById("addAllowButton")?.textContent, disabled: document.getElementById("addAllowButton")?.disabled, rows: document.querySelectorAll("#allow > li").length, echo: document.getElementById("allowEcho")?.checkVisibility(), text: s.innerText.length, order: [...s.children].map((c) => c.id || c.tagName) };
  });
  check("A1.5: 'Words don't hide these channels' is visible while empty: heading, hint, then the add field and Add; no 'empty' sentence", sec?.visible && sec.head === ctx.msg("listAllowed") && sec.hint === ctx.msg("listAllowedHint") && sec.field && sec.placeholder === ctx.msg("listAllowedAdd") && sec.label === ctx.msg("listAllowedAdd") && sec.describedby === "allowHint" && sec.button === ctx.msg("importAdd") && sec.disabled && sec.rows === 0 && JSON.stringify(sec.order) === '["allowHead","allowHint","addAllowForm","allowEcho","allow"]' && !sec.echo, sec);
  const adds = [["@ShooFav", (e) => e.handle === "@ShooFav" && !e.name, "addedAsHandle"], ["https://www.youtube.com/@shoolinked/videos", (e) => e.handle === "@shoolinked", "addedAsHandle"], ["https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv", (e) => e.id === "UCabcdefghijklmnopqrstuv", "addedAsLink"], ["Some Name Only", (e) => e.name === "Some Name Only" && !e.handle && !e.id, "addedAsName"]];
  for (const [typed, ok, echoKey] of adds) {
    await page.fill("#addAllow", typed);
    await page.press("#addAllow", "Enter");
    const got = await until(() => getList(ctx), (l) => (l.allow || []).some(ok), 3000);
    const after = await page.evaluate(() => ({ focus: document.activeElement?.id, value: document.getElementById("addAllow").value, rows: document.querySelectorAll("#allow > li.row:not(.removed)").length }));
    const echo = (await until(() => page.evaluate(() => document.querySelector("#allowEcho .echo")?.textContent ?? null), (x) => x === ctx.msg(echoKey), 2000)).value;
    check(`A1-02: typing '${typed}' and pressing Add (Enter) creates a row; focus stays in the field, which is cleared; the echo line says how it was read (${echoKey})`, got.ok && after.focus === "addAllow" && after.value === "" && after.rows === (got.value.allow || []).length && echo === ctx.msg(echoKey), { allow: got.value.allow?.map((e) => e.handle || e.id || e.name), after, echo });
  }
  await page.fill("#addAllow", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.press("#addAllow", "Enter");
  const vid = await until(() => page.evaluate(() => ({ echo: document.querySelector("#allowEcho .echo")?.textContent, value: document.getElementById("addAllow").value })), (v) => v.echo === ctx.msg("allowVideoLink"), 2000);
  check("UX W1: a video link in the field says so (allowVideoLink) and keeps the text; nothing is added", vid.ok && vid.value.value.includes("watch?v=") && (await getList(ctx)).allow.length === 4, vid.value);
  await page.fill("#addAllow", "");
  const withBlocked = await getList(ctx);
  await setList(ctx, { ...withBlocked, channels: [{ handle: "@dustclips", name: "Dust", added: Date.now(), source: "card" }] });
  await until(() => page.evaluate(() => document.querySelectorAll("#channels .row").length), (n) => n === 1, 3000);
  await page.fill("#addAllow", "Dust");
  await page.press("#addAllow", "Enter");
  const moved = await until(async () => ({ list: await getList(ctx), line: await page.evaluate(() => document.querySelector("#allowEcho .moved")?.innerText.replace(/\s+/g, " ").trim() ?? null) }), (v) => v.line && !v.list.channels.length, 3000);
  check("UX C1 + r2 S2: typing a hidden channel's name into the section moves it with its @handle, and says so: 'Dust was hidden. Shoo shows its videos now. · Undo'", moved.ok && moved.value.line === `${ctx.msg("allowMovedFromHidden", "Dust")} ${ctx.msg("undo")}` && moved.value.list.allow.some((c) => c.name === "Dust" && c.handle === "@dustclips") && (await page.evaluate(() => document.querySelector("#allowEcho .echo")?.textContent)) === ctx.msg("addedAsHandle"), moved.value);
  await page.click("#allowEcho .moved button");
  const unmoved = await until(() => getList(ctx), (l) => l.channels.some((c) => c.handle === "@dustclips") && !l.allow.some((c) => c.name === "Dust"), 3000);
  const after = await page.evaluate(() => ({ focus: document.activeElement?.id, status: [...document.querySelectorAll("#allowEcho p")].map((p) => p.textContent) }));
  check("UX C1 + r2 S4: its Undo takes the channel out of the section and hides it again (block restored, @handle kept), focus back in the field, and a status line says it's hidden", unmoved.ok && after.focus === "addAllow" && JSON.stringify(after.status) === JSON.stringify([ctx.msg("cardHidden", "Dust")]), { channels: unmoved.value.channels, allow: unmoved.value.allow?.map((c) => c.name || c.handle), after });
  await setList(ctx, withBlocked);
  await until(() => page.evaluate(() => document.querySelectorAll("#channels .row").length), (n) => n === 0, 3000);
  await page.fill("#addAllow", "Typing here");
  const listed = await getList(ctx);
  await setList(ctx, { ...listed, allow: listed.allow.map((e) => (e.handle === "@ShooFav" ? { ...e, name: "Fav Renamed" } : e)) });
  await until(() => page.evaluate(() => [...document.querySelectorAll("#allow .row .name")].map((n) => n.textContent)), (n) => n.includes("Fav Renamed"), 3000);
  const typedKept = await page.evaluate(() => ({ value: document.getElementById("addAllow").value, focus: document.activeElement?.id }));
  const bareRows = await page.evaluate(() => [...document.querySelectorAll("#allow .row:not(.removed)")].map((r) => ({ name: r.querySelector(".name")?.textContent, link: r.querySelector(".name a")?.getAttribute("href") ?? null, metaLinks: r.querySelectorAll(".meta a").length })));
  check("A1.5: a section row without a name shows its @handle or ID as a link, never the blocked list's 'No name yet… hide one of its videos' advice", bareRows.every((r) => r.name !== ctx.msg("listIdOnlyRow")) && bareRows.some((r) => r.name === "@shoolinked" && r.link === "https://www.youtube.com/@shoolinked" && r.metaLinks === 0) && bareRows.some((r) => r.name === "UCabcdefghijklmnopqrstuv"), bareRows);
  check("A1.5: typed input in the add field survives a storage change (a YouTube tab learning a name)", typedKept.value === "Typing here" && typedKept.focus === "addAllow", typedKept);
  await page.fill("#addAllow", "");
  const before = (await getList(ctx)).allow;
  await page.click('#allow .row[data-key="n:some name only"] button');
  const gone = await until(() => page.evaluate(() => document.querySelector("#allow .removed")?.textContent || null), Boolean, 3000);
  const l1 = await getList(ctx);
  const rowBtn = await page.evaluate(() => document.querySelector("#allow .row:not(.removed) button")?.textContent);
  check("A1-12: 'Let words hide it again' turns the row into 'Removed from the list: X · Undo', focus on Undo", rowBtn === ctx.msg("unallowChannel") && gone.value === ctx.msg("listRemoved", "Some Name Only") + ctx.msg("undo") && l1.allow.length === before.length - 1 && (await page.evaluate(() => document.activeElement?.closest("#allow .removed") !== null)), { gone: gone.value, rowBtn, left: l1.allow.length });
  await page.click("#allow .removed button");
  const l2 = await until(() => getList(ctx), (l) => JSON.stringify(l.allow) === JSON.stringify(before), 3000);
  check("A1-12: Undo restores the row in its place", l2.ok, l2.value.allow?.map((e) => e.handle || e.id || e.name));
  const pre4 = await getList(ctx);
  await page.click('#allow .row[data-key="h:shoolinked"] button');
  await until(() => page.evaluate(() => document.querySelector("#allow .removed")?.textContent || null), Boolean, 3000);
  const gone4 = await getList(ctx);
  await setList(ctx, { ...gone4, channels: [...gone4.channels, { handle: "@shoolinked", added: Date.now(), source: "card" }] });
  const dropped = await until(() => page.evaluate(() => document.querySelectorAll("#allow .removed").length), (n) => n === 0, 3000);
  check("code r2 #4: a section row removed with 'Let words hide it again', then hidden from another tab: the 'Removed · Undo' row goes (no dead Undo)", dropped.ok, dropped.value);
  await setList(ctx, pre4);
  await until(() => page.evaluate(() => document.querySelectorAll('#allow .row[data-key="h:shoolinked"]').length), (n) => n === 1, 3000);
  await page.fill("#filter", "shoolinked");
  const filteredAllow = await page.evaluate(() => document.querySelectorAll("#allow .row").length);
  await page.fill("#filter", "");
  check("the filter also narrows the section's rows", filteredAllow === 1, { filteredAllow });
  const pre5 = await getList(ctx);
  await page.click('#allow .row[data-key="h:shoolinked"] button');
  await until(() => page.evaluate(() => document.querySelector("#allow .removed")?.textContent || null), Boolean, 3000);
  await page.evaluate(() => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.__realSend = real;
    chrome.runtime.sendMessage = (m) => (m?.type === "restoreAllow" ? Promise.resolve(null) : real(m));
  });
  await page.evaluate(() => (document.getElementById("result").textContent = ""));
  await page.click("#allow .removed button");
  const refused = await until(() => page.evaluate(() => ({ result: document.getElementById("result").textContent, row: Boolean(document.querySelector("#allow .removed button")) })), (v) => v.result, 3000);
  check("hardening: when the background refuses an Undo on the list page, it says 'Not saved…' and the Undo row stays", refused.ok && refused.value.result === ctx.msg("cardNotSaved") && refused.value.row, refused.value);
  await page.evaluate(() => (chrome.runtime.sendMessage = window.__realSend));
  await page.click("#allow .removed button");
  const back5 = await until(() => getList(ctx), (l) => JSON.stringify(l.allow) === JSON.stringify(pre5.allow), 3000);
  check("…and the next Undo goes through", back5.ok, back5.value.allow?.map((c) => c.handle || c.id || c.name));
  const hp = await ctx.context.newPage();
  await hp.goto(`chrome-extension://${ctx.extId}/list.html#allowSection`);
  await hp.waitForFunction(() => document.body.dataset.ready === "1");
  const hashed = await hp.evaluate(() => ({ focus: document.activeElement?.id, top: Math.round(document.getElementById("allowHead").getBoundingClientRect().top), vh: innerHeight }));
  check("UX r2 S3: list.html#allowSection opens with the section in view and its heading focused", hashed.focus === "allowHead" && hashed.top >= 0 && hashed.top < hashed.vh, hashed);
  await hp.close();
} else {
  check("A1-20 [F]: flag off: no 'Words don't hide these channels' section on the list page", !(await page.$("#allowSection, #addAllow")));
}

await setList(ctx, null);
const empty = await until(() => page.evaluate(() => !document.getElementById("empty").hidden && document.getElementById("empty").textContent), Boolean, 3000);
check("empty list shows the empty line", empty.value === ctx.msg("listEmpty"), empty.value);
const help = await page.evaluate(() => [...document.querySelectorAll("p")].some((p) => p.dataset.i18n === "listMisses" && p.textContent.length > 10));
check("help line on the known misses", help);
const foot = await page.evaluate(() => {
  const f = document.querySelector("main > footer:last-child");
  const [report, rate] = f ? [...f.querySelectorAll("a")] : [];
  const one = (a) => a && { text: a.textContent, href: a.getAttribute("href"), target: a.target, rel: a.rel, visible: a.checkVisibility() && a.getBoundingClientRect().width > 0 };
  return f && { text: f.innerText.replace(/\s+/g, " ").trim(), report: one(report), rate: one(rate), outside: document.querySelectorAll('a[href^="http"]').length, version: chrome.runtime.getManifest().version };
});
const rep = foot?.report?.href ? new URL(foot.report.href) : null;
check("footer reads 'Report a problem · Rate Shoo in the Chrome Web Store'", foot?.text === `${ctx.msg("report")} · ${ctx.msg("rateShoo")}`, foot?.text);
check("footer: Rate Shoo is a plain link to the store reviews, new tab, no opener", foot?.rate?.text === ctx.msg("rateShoo") && foot.rate.href === "https://chromewebstore.google.com/detail/pcihlbcfalicbiclgcfndjhigpeffbcl/reviews" && foot.rate.target === "_blank" && foot.rate.rel === "noopener" && foot.rate.visible, foot?.rate);
check("footer: Report a problem opens the same prefilled form as the popup (this version, page 'list'), new tab", foot?.report?.visible && foot.report.text === ctx.msg("report") && rep?.origin === "https://docs.google.com" && rep.searchParams.get("entry.1038899811") === foot.version && rep.searchParams.get("entry.820481797") === "list" && foot.report.target === "_blank" && foot.report.rel === "noopener" && foot.outside === 3, foot?.report);

// Soft rating card: hidden below 5 items, shown at >=5 when healthy, hidden when broken, permanently hidden on dismiss.
check("rating card stays hidden on an empty list", await page.evaluate(() => document.getElementById("rateCard").hidden));
const five = { v: 1, channels: [1, 2, 3].map((i) => ({ handle: `@rc${i}`, name: `RC ${i}`, added: i, source: "card" })), words: ["one", "two"], allow: [] };
await setList(ctx, five);
const shownRate = await until(() => page.evaluate(() => !document.getElementById("rateCard").hidden && document.getElementById("rateCard").checkVisibility()), Boolean, 3000);
check("rating card appears calmly at >=5 items when healthy", shownRate.ok);
await ctx.worker.evaluate(() => chrome.storage.session.set({ health: { 999: { page: "search", missing: ["search"], ts: Date.now() } } }));
const hiddenBroken = await until(() => page.evaluate(() => document.getElementById("rateCard").hidden), Boolean, 3000);
check("rating card hides immediately while breakage warning is active", hiddenBroken.ok);
await ctx.worker.evaluate(() => chrome.storage.session.set({ health: {} }));
const shownAgain = await until(() => page.evaluate(() => !document.getElementById("rateCard").hidden), Boolean, 3000);
check("rating card returns once health clears", shownAgain.ok);
await page.click("#rateDismiss");
const hiddenAfterDismiss = await until(() => page.evaluate(() => document.getElementById("rateCard").hidden), Boolean, 3000);
check("clicking Dismiss hides the rating card", hiddenAfterDismiss.ok);
await page.reload();
await page.waitForSelector('body[data-ready="1"]', { timeout: 5000 });
check("dismissed rating card stays hidden after reload", await page.evaluate(() => document.getElementById("rateCard").hidden));

// E1: temporary spoiler words — set 7d expiry, auto-prune expired on open with Undo.
await setList(ctx, { v: 1, channels: [], words: ["spoiler7", "expiredword"], wordUntil: { expiredword: 1000 } });
const ep = await ctx.context.newPage();
await ep.goto(`chrome-extension://${ctx.extId}/list.html`);
await ep.waitForSelector('body[data-ready="1"]', { timeout: 5000 });
const expNote = await ep.evaluate(() => document.querySelector("#result .expired-note")?.textContent || "");
const afterPrune = await getList(ctx);
check("E1: expired word pruned on list open with calm Undo notice", expNote.includes("expiredword") && !afterPrune.words.includes("expiredword") && afterPrune.words.includes("spoiler7"), { expNote, words: afterPrune.words });
await ep.click("#result .expired-note button");
const afterUndoExp = await until(() => getList(ctx), (l) => l.words.includes("expiredword"), 3000);
check("E1: Undo restores the expired word without expiry", afterUndoExp.ok && !afterUndoExp.value.wordUntil?.expiredword, afterUndoExp.value);
await ep.selectOption('#words .row[data-word="spoiler7"] select.word-until', "7d");
const with7d = await until(() => getList(ctx), (l) => Number(l.wordUntil?.spoiler7) > Date.now(), 3000);
check("E1: selecting 7 days saves wordUntil timestamp", with7d.ok, with7d.value?.wordUntil);
await ep.close();

await finish(ctx, check);
