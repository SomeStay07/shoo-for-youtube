import { createRequire } from "node:module";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, EXT, OUT } from "./harness.mjs";
import { searchCard, searchPage, realLockup, realPage, serve } from "./fixtures.mjs";

const { check } = reporter("allow");
const FEATURES = createRequire(import.meta.url)(join(process.env.EXT || EXT, "lib.js")).FEATURES;
check(`(note) flag allow in this build: ${FEATURES.allow}`, true);
const SHOTS = join(OUT, "v0.2.0");
mkdirSync(SHOTS, { recursive: true });

const ctx = await launch({ name: "allow", colorScheme: "light" });
await closeWelcome(ctx);
const SEARCH = "https://www.youtube.com/results?search_query=shoo-allow-fixture";
const short = (vid, title) => `<grid-shelf-view-model data-qa-shelf="1"><div><ytm-shorts-lockup-view-model-v2><ytm-shorts-lockup-view-model data-qa="${vid}"><a href="/shorts/${vid}">thumb</a><h3 title="${title}"><a href="/shorts/${vid}"><span>${title}</span></a></h3></ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model-v2></div></grid-shelf-view-model>`;
const FAV = { handle: "@shoofav", name: "Fav Channel" };
const OTHER = { handle: "@shooother", name: "Other Channel" };
const PLAIN = { handle: "@shooplain", name: "Plain Channel" };
await serve(ctx.context, SEARCH, searchPage([
  searchCard({ vid: "a1aaaaaaaaa", title: "GTA 6 trailer breakdown", ...FAV }),
  searchCard({ vid: "a2aaaaaaaaa", title: "Why GTA still matters", ...FAV }),
  searchCard({ vid: "a3aaaaaaaaa", title: "GTA online money guide", ...OTHER }),
  searchCard({ vid: "a4aaaaaaaaa", title: "Cooking show", handle: "@shooblocked", name: "Blocked Channel" }),
  searchCard({ vid: "a5aaaaaaaaa", title: "GTA by both", handle: "@shooboth", name: "Both Channel" }),
  searchCard({ vid: "a6aaaaaaaaa", title: "Nothing to see", ...PLAIN }),
  short("shgtaaaaaaa", "GTA short clip"),
]));
const NOW = Date.now();
const entry = (o, source = "card") => ({ ...o, added: NOW, source });
const START = { v: 1, channels: [entry({ handle: "@shooblocked", name: "Blocked Channel" }), entry({ handle: "@shooboth", name: "Both Channel" })], words: ["gta"], allow: [entry(PLAIN, "list")] };
await setList(ctx, START);

const page = ctx.context.pages()[0] || (await ctx.context.newPage());
const tell = (type) => ctx.worker.evaluate(async (t) => {
  const [tab] = await chrome.tabs.query({ url: "https://www.youtube.com/*" });
  return chrome.tabs.sendMessage(tab.id, { type: t });
}, type);
const state = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-qa]")].map((c) => {
  const box = c.closest("ytd-rich-item-renderer") || c.closest("ytm-shorts-lockup-view-model-v2") || c;
  const r = box.querySelector(":scope > .shoo-reason:not(.shoo-done)");
  return [c.dataset.qa.slice(0, 2), {
    hide: box.getAttribute("data-shoo-hide") || "-",
    reason: r?.querySelector(".shoo-row span")?.textContent ?? null,
    buttons: r ? [...r.querySelectorAll("button")].map((b) => b.textContent) : [],
    allowButton: r?.querySelector("button.shoo-allow")?.textContent ?? null,
    done: box.querySelector(":scope > .shoo-done")?.textContent ?? null,
    opacity: Number(getComputedStyle(box.querySelector(":scope > :not(.shoo-reason)")).opacity),
  }];
})));
const shot = async (name) => {
  for (const dark of [false, true]) {
    await page.evaluate((d) => {
      document.documentElement.toggleAttribute("dark", d);
      document.body.style.background = d ? "#0f0f0f" : "#fff";
      document.body.style.color = d ? "#f1f1f1" : "#0f0f0f";
    }, dark);
    await sleep(150);
    await page.screenshot({ path: join(SHOTS, `a1-${name}-${dark ? "dark" : "light"}.png`), fullPage: true });
  }
  await page.evaluate(() => {
    document.documentElement.removeAttribute("dark");
    document.body.removeAttribute("style");
  });
};

await page.goto(SEARCH, { waitUntil: "domcontentloaded" });
const first = await until(state, (s) => s.a1?.hide === "word" && s.a4?.hide === "channel" && s.sh?.hide === "word", 5000);
check("setup: word gta hides a1 a2 a3 and the Short, channels hide a4 a5, a6 (in the section, no word) shows", first.ok && first.value.a6.hide === "-", first.value);

if (!FEATURES.allow) {
  await tell("reveal");
  await sleep(500);
  const s = await state();
  check("A1-20 [F]: flag off: 'Show hidden' offers no 'Don't hide <channel> by words'", Object.values(s).every((c) => c.allowButton === null) && !(await page.$(".shoo-allow, .shoo-acts, [data-shoo-done]")), s);
  await tell("hide");
  const lp = await ctx.context.newPage();
  await lp.goto(`chrome-extension://${ctx.extId}/list.html`);
  await lp.waitForFunction(() => document.body.dataset.ready === "1");
  check("A1-20 [F]: flag off: the list page has no 'Words don't hide these channels' section", !(await lp.$("#allowSection, #addAllow, #allow")));
  await lp.evaluate(() => chrome.runtime.sendMessage({ type: "unhide", key: "h:shooblocked" }));
  const after = await until(() => getList(ctx), (l) => l.channels.length === 1, 3000);
  check("A1-20 [F]: flag off: a list change keeps the stored allow key as it was", after.ok && JSON.stringify(after.value.allow) === JSON.stringify(START.allow), after.value);
  await finish(ctx, check);
  process.exit();
}

await tell("reveal");
const shown = await until(state, (s) => s.a1.allowButton && s.a3.allowButton && s.a5.reason, 3000);
const s1 = shown.value;
check("A1-03: a word-hidden card with a channel shows 'Don't hide <channel> by words' next to 'Remove word from list'", shown.ok && s1.a1.allowButton === ctx.msg("allowByWords", FAV.name) && s1.a1.buttons.join("|") === `${ctx.msg("unhideWord")}|${ctx.msg("allowByWords", FAV.name)}` && s1.a3.allowButton === ctx.msg("allowByWords", OTHER.name), { a1: s1.a1, a3: s1.a3 });
check("A1-06: a card hidden by its channel gets no A1 button", s1.a4.hide === "channel" && s1.a4.allowButton === null && s1.a4.buttons.join("|") === ctx.msg("unhideChannel"), s1.a4);
check("A1-07: a Shorts-row card hidden by a word (no channel on the card) gets no A1 button", s1.sh.hide === "word" && s1.sh.allowButton === null && s1.sh.buttons.join("|") === ctx.msg("unhideWord"), s1.sh);
const fit = await page.evaluate(() => {
  const r = document.querySelector('[data-qa="a1aaaaaaaaa"] > .shoo-reason');
  const box = r.parentElement.getBoundingClientRect();
  return [...r.querySelectorAll("button")].map((b) => {
    const range = document.createRange();
    range.selectNodeContents(b);
    const x = range.getBoundingClientRect();
    return { w: Math.round(x.width), inside: x.left >= box.left - 1 && x.right <= box.right + 1, cut: b.scrollWidth > b.clientWidth + 1 };
  });
});
check("A1-03: both actions are whole, inside the card, never cut", fit.length === 2 && fit.every((b) => b.inside && !b.cut && b.w > 0), fit);
await shot("reveal-before");

await page.click('[data-qa="a1aaaaaaaaa"] .shoo-reason button.shoo-allow');
const pressed = await until(async () => ({ s: await state(), list: await getList(ctx), focus: await page.evaluate(() => ({ text: document.activeElement?.textContent, inDone: Boolean(document.activeElement?.closest(".shoo-done")) })) }), (v) => v.s.a1.hide === "-" && v.s.a2.hide === "-" && v.s.a1.done && v.list.allow?.some((c) => c.handle === FAV.handle), 3000);
const p = pressed.value;
check("A1-04: pressing it puts the channel in the section and brings back every card of that channel on the page at full opacity", pressed.ok && p.s.a1.opacity === 1 && p.s.a2.opacity === 1 && p.list.allow.some((c) => c.handle === FAV.handle && c.name === FAV.name), { a1: p.s.a1, a2: p.s.a2, allow: p.list?.allow });
check("A1-04: the confirmation 'Shoo no longer hides <channel> by words · Undo' takes the reason's place, focus on Undo", p.s.a1.done === ctx.msg("allowDone", FAV.name) + ctx.msg("undo") && p.focus.inDone && p.focus.text === ctx.msg("undo") && p.s.a2.done === null, { done: p.s.a1.done, focus: p.focus });
const above = await page.evaluate(() => {
  const box = document.querySelector('[data-qa="a1aaaaaaaaa"]');
  const done = box.querySelector(":scope > .shoo-done").getBoundingClientRect();
  const title = box.querySelector("#video-title").getBoundingClientRect();
  return { doneBottom: Math.round(done.bottom), titleTop: Math.round(title.top) };
});
check("A1-04: the confirmation sits above the card, where the reason was", above.doneBottom <= above.titleTop, above);
check("A1-04: other channels' word-hidden cards stay dimmed", p.s.a3.hide === "word" && Math.abs(p.s.a3.opacity - 0.4) < 0.05 && p.s.sh.hide === "word", { a3: p.s.a3, short: p.s.sh });
await page.mouse.move(1, 1);
await shot("reveal-after");

await page.click('[data-qa="a1aaaaaaaaa"] > .shoo-done button');
const undone = await until(async () => ({ s: await state(), list: await getList(ctx) }), (v) => v.s.a1.hide === "word" && v.s.a2.hide === "word" && !v.list.allow?.some((c) => c.handle === FAV.handle), 3000);
check("A1-05: Undo removes the entry and those cards are hidden (dimmed) again", undone.ok && !undone.value.list.allow?.some((c) => c.handle === FAV.handle) && undone.value.s.a1.done === null && undone.value.s.a1.allowButton === ctx.msg("allowByWords", FAV.name), { list: undone.value.list.allow, a1: undone.value.s.a1 });

await page.click('[data-qa="a5aaaaaaaaa"] .shoo-reason button');
const both = await until(state, (s) => s.a5.hide === "word", 3000);
const removedLine = await page.evaluate(() => document.querySelector('[data-qa="a5aaaaaaaaa"] .shoo-removed .shoo-text')?.textContent ?? null);
check("A1-11: a card hidden by channel X that a word also hits: after 'Stop hiding this channel' it stays hidden, the reason names the word, and 'Don't hide X by words' is offered", both.ok && both.value.a5.reason === ctx.msg("reasonWord", "gta") && both.value.a5.allowButton === ctx.msg("allowByWords", "Both Channel") && removedLine === ctx.msg("listRemoved", "Both Channel"), { a5: both.value.a5, removedLine });
await page.click('[data-qa="a5aaaaaaaaa"] .shoo-reason button.shoo-allow');
const both2 = await until(async () => ({ s: await state(), list: await getList(ctx) }), (v) => v.s.a5.hide === "-" && v.list.allow?.some((c) => c.handle === "@shooboth"), 3000);
check("A1-11: …and pressing it shows the card; the channel is in the section, not blocked", both2.ok && !both2.value.list.channels.some((c) => c.handle === "@shooboth") && both2.value.s.a5.done === ctx.msg("allowDone", "Both Channel") + ctx.msg("undo"), { a5: both2.value.s.a5 });
await page.click('[data-qa="a5aaaaaaaaa"] > .shoo-done button');
const both3 = await until(async () => ({ s: await state(), list: await getList(ctx) }), (v) => v.s.a5.hide === "word" && !v.list.allow?.some((c) => c.handle === "@shooboth"), 3000);
const prior = await page.evaluate(() => document.querySelector('[data-qa="a5aaaaaaaaa"] .shoo-removed .shoo-text')?.textContent ?? null);
check("A1-11: Undo of that press hides it by the word again and keeps the earlier 'Removed from the list · Undo' for the channel", both3.ok && prior === ctx.msg("listRemoved", "Both Channel"), { a5: both3.value.s.a5, prior });

await tell("hide");
await sleep(300);
const a6 = '[data-qa="a6aaaaaaaaa"]';
await page.hover(a6);
await sleep(300);
await page.click(`${a6} .shoo-btn`);
const blocked = await until(async () => ({ list: await getList(ctx), slot: await page.evaluate((q) => document.querySelector(`${q} > .shoo-line .shoo-text`)?.textContent ?? null, a6) }), (v) => v.slot && v.list.channels.some((c) => c.handle === PLAIN.handle), 3000);
check("A1-10 [F]: ⊘ on a channel in the section blocks it, takes it off the section, and the slot says so", blocked.ok && !blocked.value.list.allow?.some((c) => c.handle === PLAIN.handle) && blocked.value.slot === ctx.msg("cardHiddenWasAllowed", PLAIN.name), { slot: blocked.value.slot, allow: blocked.value.list.allow });
await shot("slot-was-allowed");
await page.click(`${a6} > .shoo-line button`);
const back = await until(() => getList(ctx), (l) => l.allow?.some((c) => c.handle === PLAIN.handle) && !l.channels.some((c) => c.handle === PLAIN.handle), 3000);
const backIndex = back.value.allow?.findIndex((c) => c.handle === PLAIN.handle);
check("A1-10 [F]: Undo in the card slot puts it back in the section at its place", back.ok && backIndex === 0 && (await state()).a6.hide === "-", { allow: back.value.allow, backIndex });

await setList(ctx, { ...START, allow: [entry(FAV, "list")] });
const spared = await until(state, (s) => s.a1.hide === "-" && s.a2.hide === "-" && s.a3.hide === "word", 3000);
check("A1-01 [F]: with the word gta and the channel in the section, its search cards stay visible; others still hide", spared.ok && (await page.evaluate(() => document.querySelector('[data-qa="a1aaaaaaaaa"]').checkVisibility())), spared.value);

await setList(ctx, START);
await until(state, (s) => s.a3.hide === "word", 3000);
const lp = await ctx.context.newPage();
await lp.goto(`chrome-extension://${ctx.extId}/list.html`);
await lp.waitForFunction(() => document.body.dataset.ready === "1");
const sectionShot = async (name) => {
  for (const scheme of ["light", "dark"]) {
    await lp.emulateMedia({ colorScheme: scheme });
    await sleep(150);
    await lp.locator("#allowSection").screenshot({ path: join(SHOTS, `a1-list-${name}-${scheme}.png`) });
  }
  await lp.emulateMedia({ colorScheme: "light" });
};
await setList(ctx, { ...START, allow: undefined });
await until(() => lp.evaluate(() => document.querySelectorAll("#allow > li").length), (n) => n === 0, 3000);
await sectionShot("empty");
await setList(ctx, START);
await until(() => lp.evaluate(() => document.querySelectorAll("#allow > li").length), (n) => n === 1, 3000);
await lp.fill("#addAllow", "https://www.youtube.com/@shooother");
await lp.press("#addAllow", "Enter");
await page.bringToFront();
const live = await until(state, (s) => s.a3.hide === "-", 3000);
check("A1-13: adding a channel on the list page shows its cards in an open YouTube tab without a reload", live.ok && (await page.evaluate(() => document.querySelector('[data-qa="a3aaaaaaaaa"]').checkVisibility())), live.value.a3);
await lp.bringToFront();
await sectionShot("rows");
await lp.click('#allow .row[data-key="h:shooother"] button');
await page.bringToFront();
const live2 = await until(state, (s) => s.a3.hide === "word", 3000);
check("A1-13: removing that row hides them again in the open tab without a reload", live2.ok, live2.value.a3);

const LEARN_ID = "UCshoolearnedfixture0001";
const CHANNEL_URL = `https://www.youtube.com/channel/${LEARN_ID}`;
await serve(ctx.context, CHANNEL_URL, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta itemprop="identifier" content="${LEARN_ID}"></head><body><ytd-app><ytd-page-manager><ytd-browse page-subtype="channels"><yt-page-header-view-model><div><h1><span role="text">Learned Channel</span></h1>
  <yt-content-metadata-view-model><div role="group"><span role="text">@shoolearned</span><span aria-hidden="true"> • </span><span role="text">1K subscribers</span></div></yt-content-metadata-view-model>
  <div class="actions"><yt-flexible-actions-view-model><div><button>Subscribe</button></div></yt-flexible-actions-view-model></div></div></yt-page-header-view-model></ytd-browse></ytd-page-manager></ytd-app></body></html>`);
await lp.bringToFront();
await lp.fill("#addAllow", CHANNEL_URL);
await lp.press("#addAllow", "Enter");
const byLink = await until(async () => ({ list: await getList(ctx), echo: await lp.evaluate(() => document.querySelector("#allowEcho .echo")?.textContent ?? null) }), (v) => v.list.allow?.some((c) => c.id === LEARN_ID), 3000);
check("UX r2 W: a channel added to the section by its /channel/UC… link is stored by ID only, and the echo says 'open the channel's page once'", byLink.ok && byLink.value.echo === ctx.msg("addedAsLink") && !byLink.value.list.allow.find((c) => c.id === LEARN_ID).handle, byLink.value);
await page.bringToFront();
await page.goto(CHANNEL_URL, { waitUntil: "domcontentloaded" });
const learned = await until(() => getList(ctx), (l) => l.allow?.some((c) => c.id === LEARN_ID && c.handle === "@shoolearned" && c.name === "Learned Channel"), 6000);
check("UX r2 W: opening that channel's page once teaches the section entry its @handle and name (the echo's promise holds); nothing is blocked", learned.ok && !learned.value.channels.some((c) => c.id === LEARN_ID), learned.value.allow?.find((c) => c.id === LEARN_ID));
const HOME = "https://www.youtube.com/?shoo-allow-home";
await serve(ctx.context, HOME, realPage([
  realLockup({ vid: "h1aaaaaaaaa", title: "GTA 6 trailer breakdown", ...FAV, views: ["1M views", "2 days ago"] }),
  realLockup({ vid: "h2aaaaaaaaa", title: "GTA online money guide", ...OTHER, views: ["8K views", "1 day ago"] }),
], { subtype: "home", width: 1280 }));
await setList(ctx, START);
await page.bringToFront();
await page.goto(HOME, { waitUntil: "domcontentloaded" });
await until(() => page.evaluate(() => document.querySelector('[data-qa="h1aaaaaaaaa"]')?.hasAttribute("data-shoo-hide")), Boolean, 5000);
await tell("reveal");
await until(() => page.evaluate(() => Boolean(document.querySelector('[data-qa="h1aaaaaaaaa"] .shoo-allow'))), Boolean, 3000);
await page.click('[data-qa="h1aaaaaaaaa"] .shoo-allow');
const home = await until(() => page.evaluate(() => {
  const box = document.querySelector('[data-qa="h1aaaaaaaaa"]');
  const d = box.querySelector(":scope > .shoo-done");
  if (!d) return null;
  const b = box.getBoundingClientRect();
  const r = d.getBoundingClientRect();
  return { position: getComputedStyle(box).position, inside: r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1, text: d.textContent };
}), (v) => v?.inside, 3000);
check("code #4 [F] Home grid: the confirmation sits on its own card (the card is the positioned box), not off-card", home.ok && home.value.position === "relative" && home.value.text === ctx.msg("allowDone", FAV.name) + ctx.msg("undo"), home.value);
await page.screenshot({ path: join(SHOTS, "a1-home-done-light.png") });
await setList(ctx, null);
await finish(ctx, check);
