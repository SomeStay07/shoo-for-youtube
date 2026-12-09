import { createRequire } from "node:module";
import { join } from "node:path";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, messagesFor, EXT, OUT, ROOT } from "./harness.mjs";
import { realLockup, realPage, lockup, watchPage, serve } from "./fixtures.mjs";

const { check } = reporter("allow-looks");
const FEATURES = createRequire(import.meta.url)(join(process.env.EXT || EXT, "lib.js")).FEATURES;
const SHOTS = join(OUT, "v0.2.0");
mkdirSync(SHOTS, { recursive: true });
if (!FEATURES.allow) {
  check("flag allow is off in this build: nothing to render", true);
  process.exit();
}

const NOW = Date.now();
const entry = (o, source = "card") => ({ ...o, added: NOW, source });
const FAV = { handle: "@shoofavlooks", name: "Kurzgesagt – In a Nutshell" };
const OTHER = { handle: "@shooothlooks", name: "Other Channel" };
const KEPT = { handle: "@shookeptlooks", name: "Kept Channel With A Long Name" };
const grid = (dark) => realPage([
  realLockup({ vid: "g1aaaaaaaaa", title: "GTA 6 trailer breakdown, every detail", ...FAV, views: ["1.2M views", "2 days ago"] }),
  realLockup({ vid: "g2aaaaaaaaa", title: "GTA online money guide", ...OTHER, views: ["8K views", "1 day ago"] }),
  realLockup({ vid: "g3aaaaaaaaa", title: "A video from a kept channel", ...KEPT, views: ["3K views", "5 hours ago"] }),
  realLockup({ vid: "g4aaaaaaaaa", title: "Cooking show", handle: "@shooblkdlooks", name: "Blocked Channel", views: ["2K views", "3 days ago"] }),
], { subtype: "subscriptions", width: 1280, dark });
const side = (dark) => watchPage([
  lockup({ vid: "s1aaaaaaaaa", title: "GTA 6 trailer breakdown, every detail", spans: [FAV.name] }),
  lockup({ vid: "s2aaaaaaaaa", title: "GTA online money guide", spans: [OTHER.name] }),
]).replace('<html lang="en">', `<html lang="en"${dark ? " dark" : ""}>`).replace("</head>", `<style>#secondary{width:402px}body{background:${dark ? "#0f0f0f" : "#fff"};color:${dark ? "#f1f1f1" : "#0f0f0f"}}</style></head>`);
const LIST = { v: 1, channels: [entry({ handle: "@shooblkdlooks", name: "Blocked Channel" })], words: ["gta"], allow: [entry(KEPT, "list")] };

const fitIn = ({ s, sel }) => {
  const box = document.querySelector(s);
  const b = box.getBoundingClientRect();
  return [...box.querySelectorAll(sel)].map((n) => {
    const r = n.getBoundingClientRect();
    const labels = [...n.querySelectorAll("button, span")].map((x) => {
      const range = document.createRange();
      range.selectNodeContents(x);
      const q = range.getBoundingClientRect();
      return q.width ? q.left >= b.left - 1 && q.right <= b.right + 1 : true;
    });
    return { w: Math.round(r.width), inside: r.left >= b.left - 1 && r.right <= b.right + 1, labelsInside: labels.every(Boolean), text: n.innerText.replace(/\s+/g, " ").slice(0, 140) };
  });
};
const ok = (rows) => rows.length > 0 && rows.every((r) => r.inside && r.labelsInside);
const localeBuild = (loc) => {
  if (loc === "en") return process.env.EXT || EXT;
  const dir = join(OUT, `allow-looks-ext-${loc}`);
  rmSync(dir, { recursive: true, force: true });
  cpSync(process.env.EXT || EXT, dir, { recursive: true });
  cpSync(join(ROOT, `_locales/${loc}/messages.json`), join(dir, "_locales/en/messages.json"));
  return dir;
};

for (const locale of ["en", "ru", "de"]) {
  const ctx = await launch({ name: `allow-looks-${locale}`, ext: localeBuild(locale), colorScheme: "light" });
  ctx.msg = messagesFor(locale);
  await closeWelcome(ctx);
  const page = ctx.context.pages()[0] || (await ctx.context.newPage());
  const tell = (type) => ctx.worker.evaluate(async (t) => {
    const [tab] = await chrome.tabs.query({ url: "https://www.youtube.com/*" });
    return chrome.tabs.sendMessage(tab.id, { type: t });
  }, type);
  for (const dark of [false, true]) {
    const scheme = dark ? "dark" : "light";
    const SUBS = `https://www.youtube.com/feed/subscriptions?shoo-allow-looks=${scheme}`;
    const WATCH = `https://www.youtube.com/watch?v=shooAllow${scheme}`;
    await serve(ctx.context, SUBS, grid(dark));
    await serve(ctx.context, WATCH, side(dark));
    for (const [where, url, first, word] of [["Subscriptions grid", SUBS, "g1aaaaaaaaa", ["g1aaaaaaaaa", "g2aaaaaaaaa"]], ["sidebar", WATCH, "s1aaaaaaaaa", ["s1aaaaaaaaa", "s2aaaaaaaaa"]]]) {
      const tag = `${locale} ${scheme} ${where}`;
      await setList(ctx, LIST);
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await until(() => page.evaluate((v) => v.every((id) => document.querySelector(`[data-qa="${id}"]`)?.closest("ytd-rich-item-renderer, yt-lockup-view-model")?.hasAttribute("data-shoo-hide")), word), Boolean, 5000);
      await tell("reveal");
      await until(() => page.evaluate((id) => Boolean(document.querySelector(`[data-qa="${id}"] .shoo-allow`)), first), Boolean, 3000);
      await page.mouse.move(1, 1);
      const boxOf = (id) => `[data-qa="${id}"]`;
      const reasons = (await Promise.all(word.map((id) => page.evaluate(fitIn, { s: boxOf(id), sel: ":scope > .shoo-reason" })))).flat();
      check(`W4 ${tag}: the reason and both actions ('${ctx.msg("unhideWord")}', '${ctx.msg("allowByWords", FAV.name).slice(0, 30)}…') fit the card, nothing cut, in this locale`, ok(reasons) && reasons[0].text.startsWith(ctx.msg("reasonWord", "gta")), reasons);
      await page.screenshot({ path: join(SHOTS, `a1-looks-${where.split(" ")[0].toLowerCase()}-reveal-${locale}-${scheme}.png`), fullPage: true });
      await page.click(`${boxOf(first)} .shoo-allow`);
      await until(() => page.evaluate((s) => Boolean(document.querySelector(`${s} > .shoo-done`)), boxOf(first)), Boolean, 3000);
      const done = await page.evaluate(fitIn, { s: boxOf(first), sel: ":scope > .shoo-done" });
      check(`W4 / code #4 ${tag}: the confirmation '${ctx.msg("allowDone", "…").slice(0, 30)}…' + Undo sits on the card, inside it`, ok(done), done);
      await page.screenshot({ path: join(SHOTS, `a1-looks-${where.split(" ")[0].toLowerCase()}-done-${locale}-${scheme}.png`), fullPage: true });
      await page.click(`${boxOf(first)} > .shoo-done button`);
      const back = await until(() => page.evaluate((s) => ({ hidden: document.querySelector(s).hasAttribute("data-shoo-hide"), focus: document.activeElement?.classList.contains("shoo-allow") && Boolean(document.activeElement.closest(s)) }), boxOf(first)), (v) => v.hidden && v.focus, 3000);
      check(`UX S ${tag}: after Undo the card is hidden again and focus is back on its 'Don't hide … by words' button`, back.ok, back.value);
      await tell("hide");
      if (where === "sidebar") continue;
      const kept = boxOf("g3aaaaaaaaa");
      await page.hover(`${kept} h3`);
      await sleep(400);
      const pin = await page.$(`${kept} .shoo-btn`);
      if (!pin) {
        check(`W4 ${tag}: ⊘ on a card of a kept channel`, false, "no ⊘ on the card");
        continue;
      }
      await pin.click();
      const slot = await until(() => page.evaluate((s) => document.querySelector(`${s} > .shoo-line .shoo-text`)?.textContent ?? null, kept), Boolean, 3000);
      const slotFit = await page.evaluate(fitIn, { s: kept, sel: ":scope > .shoo-line" });
      check(`W4 ${tag}: ⊘ on a kept channel: the slot '${ctx.msg("cardHiddenWasAllowed", "…").slice(0, 40)}…' + Undo fits the card`, slot.value === ctx.msg("cardHiddenWasAllowed", KEPT.name) && ok(slotFit), { slot: slot.value, slotFit });
      await page.screenshot({ path: join(SHOTS, `a1-looks-grid-slot-${locale}-${scheme}.png`), fullPage: true });
      await page.click(`${kept} > .shoo-line button`);
      const restored = await until(() => getList(ctx), (l) => (l.allow || []).some((c) => c.handle === KEPT.handle) && !l.channels.some((c) => c.handle === KEPT.handle), 3000);
      check(`${tag}: Undo in the slot puts the channel back in the section`, restored.ok, restored.value?.allow);
    }
  }
  await finish(ctx, check);
}
