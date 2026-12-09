import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, getList, goSearch, until, sleep, finish, openRealPopup, EXT, ROOT, OUT } from "./harness.mjs";

const { check } = reporter("marks");
const LIB = createRequire(import.meta.url)(join(process.env.EXT || EXT, "lib.js"));
const VERSION = JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8")).version;
const SHOTS = join(OUT, `v${VERSION}`);
mkdirSync(SHOTS, { recursive: true });
const WORDS = ['"news"', "*ball", "gta*", "f*ck", '"gta 6', "minecraft", "**", "*'s"];
const LIST = { v: 1, channels: [], words: WORDS };

async function openList(ctx, page) {
  await page.goto(`chrome-extension://${ctx.extId}/list.html`);
  await page.waitForFunction(() => document.body.dataset.ready === "1");
}

if (!LIB.FEATURES.marks) {
  const ctx = await launch({ name: "marks-off", colorScheme: "light" });
  await closeWelcome(ctx);
  await setList(ctx, LIST);
  const page = await ctx.context.newPage();
  await openList(ctx, page);
  const ui = await page.evaluate(() => ({ fineTune: document.querySelectorAll("#fineTune").length, reads: document.querySelectorAll(".reads").length, rows: document.querySelectorAll("#words .row").length }));
  check("marks off: no 'Fine-tune' and no reading lines on the list page (T7)", ui.fineTune === 0 && ui.reads === 0 && ui.rows === WORDS.length, ui);
  await finish(ctx, check);
  process.exit();
}

{
  const ctx = await launch({ name: "marks-list", colorScheme: "light" });
  await closeWelcome(ctx);
  await setList(ctx, LIST);
  const page = await ctx.context.newPage();
  await page.setViewportSize({ width: 640, height: 900 });
  await openList(ctx, page);

  const closed = await page.evaluate(() => {
    const d = document.getElementById("fineTune");
    return d ? { open: d.open, summary: d.querySelector("summary")?.textContent, afterHint: d.previousElementSibling?.id === "wordHint", field: document.getElementById("checkTitle")?.checkVisibility() } : null;
  });
  await page.click("#fineTune summary");
  const opened = await page.evaluate(() => ({ open: document.getElementById("fineTune").open, examples: [...document.querySelectorAll("#fineTune .examples li")].map((li) => li.textContent), field: document.getElementById("checkTitle").checkVisibility(), label: document.querySelector('label[for="checkTitle"]')?.textContent, placeholder: document.getElementById("checkTitle").placeholder }));
  await page.click("#fineTune summary");
  const reclosed = await page.evaluate(() => document.getElementById("fineTune").open);
  const wantExamples = ["wordsExampleWhole", "wordsExampleInside", "wordsExampleLonger", "wordsExampleApostrophe"].map((k) => ctx.msg(k));
  check("N1-21 'Fine-tune' sits under the word hint, closed; it opens with 4 examples and 'Check a title', and closes again", closed && !closed.open && closed.afterHint && closed.summary === ctx.msg("wordsFineTune") && !closed.field && opened.open && JSON.stringify(opened.examples) === JSON.stringify(wantExamples) && opened.field && opened.label === ctx.msg("checkTitle") && opened.placeholder === ctx.msg("checkTitlePlaceholder") && !reclosed, { closed, opened, reclosed });

  await page.click("#fineTune summary");
  const answer = () => page.evaluate(() => {
    const a = document.getElementById("checkAnswer");
    return { text: a.textContent, visible: a.checkVisibility(), live: a.getAttribute("aria-live") };
  });
  const typed = [];
  await page.click("#checkTitle");
  for (const ch of "Football") {
    await page.keyboard.type(ch);
    typed.push((await answer()).text);
  }
  const hit = await answer();
  await page.fill("#checkTitle", "Newsletter tips");
  const miss = await answer();
  await page.fill("#checkTitle", "   ");
  const blank = await answer();
  await page.fill("#checkTitle", "");
  const empty = await answer();
  check("N1-14 'Check a title': a hit says 'Hidden by:' with the stored line, a miss says not hidden, an empty field shows nothing, it updates as you type", hit.text === ctx.msg("checkHidden", "*ball") && hit.visible && hit.live === "polite" && miss.text === ctx.msg("checkNotHidden") && blank.text === "" && !empty.visible && typed[0] === ctx.msg("checkNotHidden") && typed.at(-1) === ctx.msg("checkHidden", "*ball"), { typed, hit, miss, blank, empty });

  const note = await page.evaluate(() => {
    const n = document.getElementById("checkTitleNote");
    return n ? { text: n.textContent, visible: n.checkVisibility(), inCheck: Boolean(n.closest("#fineTune .check")) } : null;
  });
  check(`A1-18: under 'Check a title' the note says the section doesn't apply (${LIB.FEATURES.allow ? "allow on" : "allow off: no note"})`, LIB.FEATURES.allow ? note?.visible && note.inCheck && note.text === ctx.msg("checkTitleNote") : note === null, note);
  if (LIB.FEATURES.allow) {
    await setList(ctx, { ...LIST, allow: [{ handle: "@footballchannel", name: "Football Channel", added: 1, source: "list" }] });
    await page.fill("#checkTitle", "Football Channel: football tonight");
    const ignored = await until(answer, (a) => a.text === ctx.msg("checkHidden", "*ball"), 3000);
    check("A1-18: 'Check a title' ignores the section: a channel in it doesn't change the answer", ignored.ok, ignored.value);
    await setList(ctx, LIST);
  }
  await page.fill("#checkTitle", "Roblox speedrun");
  const before = await answer();
  await setList(ctx, { ...LIST, words: [...WORDS, "roblox"] });
  const after = await until(answer, (a) => a.text === ctx.msg("checkHidden", "roblox"), 3000);
  check("N1-14 the answer follows a list change without retyping", before.text === ctx.msg("checkNotHidden") && after.ok, { before: before.text, after: after.value.text });

  const reads = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#words .row")].map((r) => {
    const box = r.querySelector(".reads");
    const input = r.querySelector("input");
    return [r.dataset.word, box ? { lines: [...box.querySelectorAll("p")].map((p) => p.textContent), described: input.getAttribute("aria-describedby") === box.id, below: box.getBoundingClientRect().top >= input.getBoundingClientRect().bottom - 1 } : null];
  })));
  const want = {
    '"news"': [ctx.msg("wordReads", ctx.msg("readWhole", "news"))],
    "*ball": [ctx.msg("wordReads", ctx.msg("readInside", "ball"))],
    "gta*": [ctx.msg("wordReads", ctx.msg("readLonger", "gta"))],
    "f*ck": [ctx.msg("warnMiddleStar")],
    '"gta 6': [ctx.msg("warnUnclosed")],
    "**": [ctx.msg("warnEmpty")],
    "*'s": [ctx.msg("wordReads", ctx.msg("readEnd", "'s")), ctx.msg("warnTooShort")],
    minecraft: null,
    roblox: null,
  };
  const bad = Object.entries(want).filter(([w, lines]) => JSON.stringify(reads[w]?.lines ?? null) !== JSON.stringify(lines) || (lines && !(reads[w].described && reads[w].below)));
  check("N1-04/05/06/11, code review #7: under each marked word a reading line or warning, below the field and tied to it; plain words have none", bad.length === 0, { bad, reads });

  const styles = await page.evaluate(() => [...document.querySelectorAll("#words .reads p")].map((p) => ({ warn: p.classList.contains("warn"), disc: getComputedStyle(p, "::before").content, color: getComputedStyle(p).color })));
  const warnings = styles.filter((s) => s.warn);
  const readings = styles.filter((s) => !s.warn);
  check("UX r1 #2: warnings carry the '!' disc and full text colour; reading lines stay muted without it", warnings.length === 4 && readings.length >= 3 && warnings.every((s) => s.disc === '"!"') && readings.every((s) => s.disc === "none" && s.color !== warnings[0].color), { warnings, readings: readings.slice(0, 2) });

  await page.fill("#checkTitle", "Football tonight");
  const jumpButton = await page.evaluate(() => {
    const b = document.querySelector("#checkAnswer button");
    return { title: b?.title, description: b?.getAttribute("aria-description"), text: b?.textContent };
  });
  await page.setViewportSize({ width: 640, height: 400 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click("#checkAnswer button");
  await sleep(400);
  const jumped = await page.evaluate(() => {
    const a = document.activeElement;
    const row = a?.closest("#words .row");
    const r = row?.getBoundingClientRect();
    return { filter: document.getElementById("filter").value, rows: document.querySelectorAll("#words .row").length, channels: document.querySelectorAll("#channels .row").length, focusedRow: row?.dataset.word ?? null, focusedIsRemove: a?.tagName === "BUTTON" && a === row?.querySelector(":scope > button"), inView: Boolean(r && r.top >= 0 && r.bottom <= innerHeight) };
  });
  check("UX r2 #4: the 'Hidden by:' button scrolls to the word's row and focuses its Remove button, leaving the list unfiltered", jumped.filter === "" && jumped.rows === WORDS.length + 1 && jumped.focusedRow === "*ball" && jumped.focusedIsRemove && jumped.inView && jumpButton.text === "*ball" && jumpButton.title === ctx.msg("checkHiddenJump") && jumpButton.description === ctx.msg("checkHiddenJump"), { jumped, jumpButton });
  await page.setViewportSize({ width: 640, height: 900 });

  const box = () => page.evaluate(() => {
    const b = document.getElementById("addReads");
    return { lines: [...b.querySelectorAll("p")].map((p) => (p.classList.contains("warn") ? "! " : "") + p.textContent), visible: b.checkVisibility(), described: document.getElementById("addWord").getAttribute("aria-describedby").split(" ").includes("addReads") };
  });
  const typeSlowly = async (text) => {
    await page.fill("#addWord", "");
    await page.focus("#addWord");
    const steps = [];
    for (const ch of text) {
      await page.keyboard.type(ch);
      steps.push((await box()).lines);
    }
    return steps;
  };
  const tq = await typeSlowly('"gta"');
  const ts = await typeSlowly("*gta");
  const flashed = [...tq, ...ts].flat().filter((l) => l.startsWith("! "));
  check("UX r2 #2: typing \"gta\" and *gta char by char never flashes a warning on the way; each ends with its reading", flashed.length === 0 && JSON.stringify(tq.at(-1)) === JSON.stringify([ctx.msg("wordReads", ctx.msg("readWhole", "gta"))]) && JSON.stringify(ts.at(-1)) === JSON.stringify([ctx.msg("wordReads", ctx.msg("readEnd", "gta"))]), { tq, ts });

  await page.fill("#addWord", "f*ck");
  const early = await box();
  await sleep(900);
  const late = await box();
  await page.fill("#addWord", '"gta 6');
  await page.evaluate(() => document.getElementById("addWord").blur());
  const blurred = await box();
  check("UX r2 #2: a warning in the add field waits for a pause in typing (~500 ms) or for leaving the field", early.lines.length === 0 && JSON.stringify(late.lines) === JSON.stringify(["! " + ctx.msg("warnMiddleStar")]) && JSON.stringify(blurred.lines) === JSON.stringify(["! " + ctx.msg("warnUnclosed")]), { early, late, blurred });

  await page.focus("#addWord");
  await page.fill("#addWord", "gta");
  const pg = await box();
  await page.fill("#addWord", "minecraft");
  const pm = await box();
  await page.fill("#addWord", "");
  const none = await box();
  check("UX r2 #3: a plain word gets its reading in the add field too (whole word under 4 letters, longer words from 4), and the box is gone when the field is empty", pg.visible && pg.described && JSON.stringify(pg.lines) === JSON.stringify([ctx.msg("wordReads", ctx.msg("readWhole", "gta"))]) && JSON.stringify(pm.lines) === JSON.stringify([ctx.msg("wordReads", ctx.msg("readLonger", "minecraft"))]) && !none.visible, { pg, pm, none });

  await page.fill('#words .row[data-word="minecraft"] input', '"minecraft"');
  await page.press('#words .row[data-word="minecraft"] input', "Enter");
  const edited = await until(() => page.evaluate(() => document.querySelector('#words .row[data-word="\\"minecraft\\""] .reads')?.textContent || null), Boolean, 3000);
  check("N1-11 editing a word in place to a marked one shows its reading line", edited.value === ctx.msg("wordReads", ctx.msg("readWhole", "minecraft")), edited.value);
  await finish(ctx, check);
}

function fake({ M, loc }) {
  if (!location.protocol.startsWith("chrome-extension")) return;
  const get = (key, subs = []) => {
    const e = M[key];
    if (!e) return "";
    const list = Array.isArray(subs) ? subs : [subs];
    let s = e.message;
    for (const [name, { content }] of Object.entries(e.placeholders || {})) s = s.split(`$${name.toUpperCase()}$`).join(list[Number(content.slice(1)) - 1] ?? "");
    return s;
  };
  Object.defineProperty(chrome.i18n, "getMessage", { value: (k, s) => (k === "@@bidi_dir" ? "ltr" : get(k, s)) });
  Object.defineProperty(chrome.i18n, "getUILanguage", { value: () => loc.replace("_", "-") });
}

const LOCALES = (process.env.LOCALES || "en,ru,de,es,es_419,pt_BR").split(",");
const lengths = {};
for (const loc of LOCALES) {
  const file = join(ROOT, `_locales/${loc}/messages.json`);
  if (!existsSync(file)) {
    check(`${loc}: list page with marks`, false, `_locales/${loc} missing`);
    continue;
  }
  const M = JSON.parse(readFileSync(file, "utf8"));
  lengths[loc] = Object.fromEntries(["warnUnclosed", "warnMiddleStar", "warnTooLong", "warnEmpty", "warnTooShort"].map((k) => [k, M[k].message.length]));
  for (const scheme of ["light", "dark"]) {
    const ctx = await launch({ name: `marks-${loc}-${scheme}`, colorScheme: scheme, width: 680, height: 900 });
    await closeWelcome(ctx);
    await ctx.context.addInitScript(fake, { M, loc });
    await setList(ctx, { v: 1, channels: [], words: [...WORDS, `"${"x".repeat(201)}"`, "*Fußball*", "«Тест»"] });
    const page = await ctx.context.newPage();
    for (const width of [420, 640, 680]) {
      await page.setViewportSize({ width, height: 900 });
      if (!page.url().includes("list.html")) {
        await openList(ctx, page);
        await page.click("#fineTune summary");
        await page.fill("#checkTitle", "Football ".repeat(12).trim());
      }
      await sleep(150);
      const fit = await page.evaluate((w) => {
        const bad = [];
        const nodes = [document.getElementById("fineTune"), ...document.querySelectorAll("#words .reads")];
        for (const root of nodes) for (const n of [root, ...root.querySelectorAll("*")]) {
          const r = n.getBoundingClientRect();
          if (r.width && (r.right > w + 0.5 || r.left < -0.5 || n.scrollWidth > n.clientWidth + 1) && getComputedStyle(n).overflowX === "visible") bad.push(`${n.tagName.toLowerCase()} ${Math.round(r.left)}..${Math.round(r.right)} "${n.textContent.trim().slice(0, 30)}"`);
        }
        const lines = (p) => Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight));
        const warnLines = Math.max(...[...document.querySelectorAll("#words .reads p")].map(lines));
        const exampleLines = [...document.querySelectorAll("#fineTune .examples li")].map(lines);
        return { docWidth: document.documentElement.scrollWidth, bad: bad.slice(0, 5), reads: document.querySelectorAll("#words .reads").length, answer: document.getElementById("checkAnswer").textContent, warnLines, exampleLines, lang: document.documentElement.lang };
      }, width);
      await page.screenshot({ path: join(SHOTS, `marks-list-${loc}-${scheme}-${width}.png`), fullPage: true });
      const roomy = width >= 640 ? fit.exampleLines.every((n) => n === 1) : true;
      check(`N1-21 ${loc} ${scheme} ${width} px: 'Fine-tune', examples, the check answer, reading lines and warnings fit${width >= 640 ? "; each example on one line" : ""}`, fit.docWidth <= width && fit.bad.length === 0 && fit.reads === 10 && fit.answer === M.checkHidden.message.replace("$LINE$", "*ball") && fit.warnLines <= 3 && roomy && fit.lang.startsWith(loc.slice(0, 2)), fit);
    }
    await finish(ctx, check);
  }
}
check(`(note) N1-21 warning lengths in characters (spec asks <= 45): ${JSON.stringify(lengths)}`, true);

{
  const ctx = await launch({ name: "marks-live" });
  await closeWelcome(ctx);
  await setList(ctx, null);
  const page = ctx.context.pages()[0] || (await ctx.context.newPage());
  let titles = null;
  let query = null;
  for (const q of ["football highlights", "basketball skills", "gta 6 trailer reaction"]) {
    try {
      await goSearch(page, q);
    } catch {
      continue;
    }
    titles = await page.evaluate(() => [...document.querySelectorAll("ytd-search:not([hidden]) ytd-video-renderer")].map((c) => c.querySelector("#video-title")?.getAttribute("title") || ""));
    query = q;
    if (titles.length >= 6) break;
  }
  if (!titles || titles.length < 6) {
    check("live: N1-22 search page with 6+ cards", null, `NOT TESTABLE live: no search results (bot page or refusal): ${titles?.length ?? 0} cards`);
  } else {
    const plain = (s) => s.normalize("NFKC").toLowerCase().replace(/[’‘ʼ′]/g, "'").replace(/\s+/g, " ");
    const whole = (t, w) => new RegExp(`(?<![\\p{L}\\p{N}\\p{M}])${w}(?![\\p{L}\\p{N}\\p{M}])`, "u").test(plain(t));
    const pick = (() => {
      const words = [...new Set(titles.flatMap((t) => plain(t).match(/\p{L}{4,}/gu) || []))];
      for (const w of words) {
        const n = titles.filter((t) => whole(t, w)).length;
        const longer = titles.filter((t) => plain(t).includes(w) && !whole(t, w)).length;
        if (n >= 1 && n < titles.length && longer >= 1) return { w, n, longer };
      }
      for (const w of words) {
        const n = titles.filter((t) => whole(t, w)).length;
        if (n >= 1 && n < titles.length) return { w, n, longer: 0 };
      }
      return null;
    })();
    const inner = (() => {
      const long = [...new Set(titles.flatMap((t) => plain(t).match(/\p{L}{7,}/gu) || []))];
      for (const word of long) {
        const x = word.slice(2);
        const n = titles.filter((t) => plain(t).includes(x)).length;
        if (n >= 1 && n < titles.length) return { x, word, n };
      }
      return null;
    })();
    check("live: N1-22 precondition: a whole word and a word part found in the titles", Boolean(pick && inner), { query, cards: titles.length, pick, inner });
    if (pick && inner) {
      const quoted = `"${pick.w}"`;
      const star = `*${inner.x}`;
      await setList(ctx, { v: 1, channels: [], words: [quoted, star] });
      const expectHidden = (t) => whole(t, pick.w) || plain(t).includes(inner.x);
      const state = await until(
        () => page.evaluate(() => [...document.querySelectorAll("ytd-search:not([hidden]) ytd-video-renderer")].map((c) => ({ title: c.querySelector("#video-title")?.getAttribute("title") || "", hidden: (c.closest("ytd-rich-item-renderer") || c).hasAttribute("data-shoo-hide") }))),
        (cards) => cards.length && cards.every((c) => c.hidden === expectHidden(c.title)),
        5000,
      );
      const wrong = state.value.filter((c) => c.hidden !== expectHidden(c.title));
      const byQuoted = state.value.filter((c) => c.hidden && whole(c.title, pick.w)).length;
      const byStar = state.value.filter((c) => c.hidden && plain(c.title).includes(inner.x) && !whole(c.title, pick.w)).length;
      const keptLonger = state.value.filter((c) => !c.hidden && plain(c.title).includes(pick.w)).length;
      check(`live: N1-22 ${quoted} hides only whole-word titles, ${star} hides titles with it inside a word; the rest stay`, state.ok && byQuoted >= 1 && byStar >= 1 && state.value.some((c) => !c.hidden), { query, quoted, star, byQuoted, byStar, keptLonger, wrong: wrong.slice(0, 4), cards: state.value.length });

      const popup = await openRealPopup(ctx, page);
      await popup.eval(() => document.getElementById("showHidden").click());
      const reveal = await until(() => page.evaluate((s) => {
        const boxes = [...document.querySelectorAll("ytd-search:not([hidden]) [data-shoo-hide]")];
        return { reveal: document.documentElement.hasAttribute("data-shoo-reveal"), reasons: boxes.map((b) => b.querySelector(":scope > .shoo-reason span")?.textContent || null) };
      }), (v) => v.reveal && v.reasons.length && v.reasons.every(Boolean), 4000);
      const starReason = ctx.msg("reasonWord", star);
      check("live: N1-13 revealed cards name the stored line as the reason (quotes and * as typed)", reveal.ok && reveal.value.reasons.every((r) => r === starReason || r === ctx.msg("reasonWord", quoted)) && reveal.value.reasons.includes(starReason), reveal.value);
      const clicked = await page.evaluate((r) => {
        const box = [...document.querySelectorAll("ytd-search:not([hidden]) [data-shoo-hide]")].find((b) => b.querySelector(":scope > .shoo-reason span")?.textContent === r);
        box?.querySelector(":scope > .shoo-reason button")?.click();
        return Boolean(box);
      }, starReason);
      const removed = await until(() => getList(ctx), (l) => l && !l.words.includes(star), 3000);
      check(`live: N1-13 'Stop hiding this word' on a card hidden by ${star} deletes ${star} from the list`, clicked && removed.ok && removed.value.words.includes(quoted), removed.value?.words);
    }
  }
  await finish(ctx, check);
}
