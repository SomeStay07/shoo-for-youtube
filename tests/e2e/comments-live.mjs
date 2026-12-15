import { chromium } from "playwright-core";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, consent, ROOT, OUT, CHROME } from "./harness.mjs";
import { flaggedBuild } from "./flag-build.mjs";

const { check } = reporter("comments-live");
const SHOTS = join(ROOT, ".e2e-out/v0.2.0");
mkdirSync(SHOTS, { recursive: true });
const VIDEO = process.env.VIDEO || "dQw4w9WgXcQ";
const URL = `https://www.youtube.com/watch?v=${VIDEO}`;
const EXT_ON = flaggedBuild("comments-live-build", { comments: true, commentButton: true });

const STAMPS = () => {
  const T = "ytd-comment-thread-renderer";
  window.__shooStamps = new Map();
  const seen = window.__shooStamps;
  new MutationObserver((records) => {
    const now = performance.now();
    for (const r of records) {
      if (r.type === "childList") {
        for (const n of r.addedNodes) {
          if (n.nodeType !== 1) continue;
          const list = n.localName === T ? [n] : n.getElementsByTagName ? [...n.getElementsByTagName(T)] : [];
          for (const t of list) if (!seen.has(t)) seen.set(t, { added: now, hidden: null });
        }
      } else if (r.target.getAttribute("data-shoo-hide")) {
        const t = r.target.localName === T ? r.target : r.target.closest(T);
        const s = seen.get(t);
        if (s && s.hidden === null) s.hidden = now;
      }
    }
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-shoo-hide"] });
};

const threads = (page) =>
  page.evaluate(() => {
    const T = "ytd-comment-thread-renderer";
    const host = document.querySelector("ytd-watch-flexy:not([hidden]) ytd-comments#comments, ytd-watch-grid:not([hidden]) ytd-comments#comments");
    if (!host) return { host: false, rows: [] };
    const rows = [...host.getElementsByTagName(T)].map((t, i) => {
      const reply = Boolean(t.parentElement?.closest(T));
      const c = t.querySelector(":scope > #comment-container");
      const a = c?.querySelector("#header-author a#author-text");
      const s = window.__shooStamps?.get(t);
      const box = reply ? c : t;
      return { i, reply, handle: a?.getAttribute("href")?.slice(1) || null, hidden: box?.getAttribute("data-shoo-hide") === "comment", shown: c?.checkVisibility() ?? false, delay: s && s.hidden !== null ? Math.round(s.hidden - s.added) : null };
    });
    return { host: true, rows, panels: document.querySelectorAll('ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"] ytd-comment-thread-renderer').length, all: document.querySelectorAll("ytd-comments").length };
  });

const bot = (page) => page.evaluate(() => /confirm you.re not a bot|Sign in to confirm/i.test(document.body?.innerText || ""));

async function loadComments(page, want, ms = 90000) {
  const t0 = Date.now();
  let last = 0;
  let still = 0;
  while (Date.now() - t0 < ms) {
    await page.mouse.move(640, 500);
    await page.mouse.wheel(0, 2400);
    await sleep(1200);
    const n = (await threads(page)).rows.filter((r) => !r.reply).length;
    if (n >= want) return n;
    still = n === last ? still + 1 : 0;
    last = n;
    if (still > 12) return n;
  }
  return last;
}

const ctx = await launch({ name: "comments-live", ext: EXT_ON });
await closeWelcome(ctx);
await setList(ctx, { v: 1, channels: [], words: [] });
const page = ctx.context.pages()[0] || (await ctx.context.newPage());
await page.goto(URL, { waitUntil: "domcontentloaded" });
await consent(page);
await sleep(3000);
if (await bot(page)) {
  check(`NOT TESTABLE live: ${VIDEO} shows YouTube's bot check (not bypassed)`, null);
  await finish(ctx, check);
  process.exit();
}
const first = await loadComments(page, 60);
const pass1 = await threads(page);
const top1 = pass1.rows.filter((r) => !r.reply);
if (top1.length < 20) {
  check(`NOT TESTABLE live: only ${top1.length} comments loaded on ${VIDEO} (signed out)`, null, { topLevel: top1.length, ytdComments: pass1.all, inEngagementPanel: pass1.panels });
  await finish(ctx, check);
  process.exit();
}
check("(note) live markup: comments in ytd-comments#comments inside the watch page", pass1.host && top1.length > 0, { topLevel: top1.length, ytdComments: pass1.all, inEngagementPanel: pass1.panels });
const withAuthor = top1.filter((r) => /^@/.test(r.handle || "")).length;
check("live: the author is read from #header-author a#author-text as /@handle on ≥ 95 % of comments", withAuthor / top1.length >= 0.95, { withAuthor, of: top1.length });

const pick = [top1[1], top1[4], top1[25], top1[38], top1[52]].filter(Boolean).map((r) => r.handle).filter((h, i, a) => h && a.indexOf(h) === i);
const list = { v: 1, channels: pick.map((h) => ({ handle: h, added: 1, source: "card" })), words: [] };
await setList(ctx, list);
const nowHidden = await until(() => threads(page), (v) => v.rows.filter((r) => pick.includes(r.handle)).every((r) => r.hidden && !r.shown), 3000);
check("live: listing 5 commenters hides all their loaded comments without a reload", nowHidden.ok, { listed: pick.length, theirs: nowHidden.value.rows.filter((r) => pick.includes(r.handle)).length });
await page.mouse.move(1, 1);

await page.addInitScript(STAMPS);
await page.goto(URL, { waitUntil: "domcontentloaded" });
await consent(page);
await sleep(3000);
const second = await loadComments(page, 60);
const pass2 = await threads(page);
const listedRows = pass2.rows.filter((r) => pick.includes(r.handle));
const late = listedRows.filter((r) => pass2.rows.filter((x) => !x.reply).findIndex((x) => x.i === r.i) >= 20);
const slow = listedRows.filter((r) => r.delay === null || r.delay > 1000);
check("C1.3 / C1-01 live, signed out: each listed commenter's comment hides within 1 s of being added", listedRows.length > 0 ? slow.length === 0 : null, { found: listedRows.length, delays: listedRows.map((r) => r.delay), loaded: second });
check("C1-12 live: comments in batches loaded later by scrolling (2+ batches) hide too", late.length > 0 ? late.every((r) => r.hidden && !r.shown) : null, { inLaterBatches: late.length, delays: late.map((r) => r.delay) });
const leaks = pass2.rows.filter((r) => !r.hidden && pick.includes(r.handle));
check("live: no listed commenter's comment left visible after loading", leaks.length === 0, leaks.slice(0, 3));

const sortTo = (index) =>
  page.evaluate((k) => {
    const host = document.querySelector("ytd-watch-flexy:not([hidden]) ytd-comments#comments, ytd-watch-grid:not([hidden]) ytd-comments#comments");
    const trigger = host?.querySelector("#sort-menu tp-yt-paper-button, #sort-menu yt-dropdown-menu #label, #sort-menu button");
    if (!trigger) return "no sort menu";
    trigger.click();
    const items = [...host.querySelectorAll("#sort-menu tp-yt-paper-listbox a, #sort-menu tp-yt-paper-listbox tp-yt-paper-item")];
    if (items.length < 2) return `menu items: ${items.length}`;
    items[k].click();
    return "ok";
  }, index);
await page.evaluate(() => window.scrollTo(0, 0));
await sleep(500);
await page.mouse.wheel(0, 900);
await sleep(1500);
const sorted = await sortTo(1);
if (sorted !== "ok") check("C1-13 live: sort switched to Newest first", null, sorted);
else {
  await sleep(3500);
  await loadComments(page, 20, 30000);
  const newest = (await threads(page)).rows.filter((r) => !r.reply && r.handle);
  const pick2 = [...new Set(newest.slice(0, 6).map((r) => r.handle))].slice(0, 4);
  await setList(ctx, { ...list, channels: [...list.channels, ...pick2.map((h) => ({ handle: h, added: 2, source: "card" }))] });
  const h2 = await until(() => threads(page), (v) => v.rows.filter((r) => pick2.includes(r.handle)).every((r) => r.hidden), 3000);
  await sortTo(0);
  await sleep(3000);
  await sortTo(1);
  await sleep(4000);
  const again = (await threads(page)).rows.filter((r) => pick2.includes(r.handle) || pick.includes(r.handle));
  check("C1-13 live: after switching sort (Newest first → Top → Newest first) hidden stays hidden", h2.ok && again.length > 0 ? again.every((r) => r.hidden) : null, { listedNewest: pick2.length, present: again.length, visible: again.filter((r) => !r.hidden).length });
}

const geom = async (label) => {
  const target = await page.evaluate(() => {
    const host = document.querySelector("ytd-watch-flexy:not([hidden]) ytd-comments#comments");
    const t = [...host.querySelectorAll("#contents > ytd-comment-thread-renderer:not([data-shoo-hide])")].find((x) => {
      const r = x.getBoundingClientRect();
      return r.top > 120 && r.bottom < innerHeight - 40;
    }) || host.querySelector("#contents > ytd-comment-thread-renderer:not([data-shoo-hide])");
    t.scrollIntoView({ block: "center" });
    t.setAttribute("data-qa-live", "1");
    return true;
  });
  if (!target) return null;
  await sleep(600);
  const h3 = page.locator('[data-qa-live="1"] > #comment-container #header-author h3').first();
  await h3.hover();
  await sleep(400);
  const s = await page.evaluate(() => {
    const c = document.querySelector('[data-qa-live="1"] > #comment-container');
    const b = c.querySelector(".shoo-cmt");
    if (!b) return { present: false };
    const r = b.getBoundingClientRect();
    const rect = (n) => n?.getBoundingClientRect();
    const gap = (a, m) => (a && m && m.width ? Math.hypot(Math.max(a.left - m.right, m.left - a.right, 0), Math.max(a.top - m.bottom, m.top - a.bottom, 0)) : null);
    const text = rect(c.querySelector("#content-text"));
    const handle = rect(c.querySelector("a#author-text"));
    const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    return { present: true, opacity: Number(getComputedStyle(b).opacity), afterDate: Boolean(b.previousElementSibling?.matches?.("#published-time-text, #published-time-text *") || b.previousElementSibling?.querySelector?.("#published-time-text")), prev: b.previousElementSibling?.id || b.previousElementSibling?.localName, overText: Boolean(text && r.left < text.right && r.right > text.left && r.top < text.bottom && r.bottom > text.top), sameRow: Math.abs((r.top + r.bottom) / 2 - (handle.top + handle.bottom) / 2) <= 4, gapMenu: gap(r, rect(c.querySelector("#action-menu"))), onTop: hit === b || b.contains(hit), rowHeight: Math.round(c.querySelector("#header-author").getBoundingClientRect().height) };
  });
  await page.screenshot({ path: join(SHOTS, `comments-live-c2-${label}.png`), clip: await page.evaluate(() => { const r = document.querySelector('[data-qa-live="1"] > #comment-container').getBoundingClientRect(); return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: Math.min(innerWidth - Math.max(0, r.left - 8), r.width + 16), height: r.height + 16 }; }) });
  await page.evaluate(() => document.querySelector('[data-qa-live="1"]')?.removeAttribute("data-qa-live"));
  return s;
};
const g1280 = await geom("1280-dark");
check("C2-01 / C2-07 live 1280 px: ⊘ shows on hover after the date, on the @handle row, not over text, ≥ 24 px from ⋮, and is the element under its own centre", g1280?.present ? g1280.opacity === 1 && g1280.sameRow && !g1280.overText && (g1280.gapMenu === null || g1280.gapMenu >= 24) && g1280.onTop : false, g1280);
await page.setViewportSize({ width: 1000, height: 900 });
await sleep(800);
const g1000 = await geom("1000-dark");
check("C2-11 live 1000 px: ⊘ fits after the date or is omitted, never overlapping", !g1000?.present || (g1000.sameRow && !g1000.overText && (g1000.gapMenu === null || g1000.gapMenu >= 24)), g1000);
await page.setViewportSize({ width: 1280, height: 900 });
await sleep(500);

const before = await getList(ctx);
await page.evaluate(() => {
  const host = document.querySelector("ytd-watch-flexy:not([hidden]) ytd-comments#comments");
  const t = [...host.querySelectorAll("#contents > ytd-comment-thread-renderer:not([data-shoo-hide])")].find((x) => x.getBoundingClientRect().top > 150) || host.querySelector("#contents > ytd-comment-thread-renderer:not([data-shoo-hide])");
  t.scrollIntoView({ block: "center" });
  t.setAttribute("data-qa-press", "1");
});
await sleep(600);
const pressHandle = await page.evaluate(() => document.querySelector('[data-qa-press="1"] > #comment-container a#author-text')?.getAttribute("href")?.slice(1));
await page.locator('[data-qa-press="1"] > #comment-container #header-author h3').first().hover();
await sleep(400);
const urlBefore = page.url();
await page.locator('[data-qa-press="1"] > #comment-container .shoo-cmt').click({ timeout: 5000 }).catch(() => {});
const pressed = await until(() => getList(ctx), (l) => l?.channels?.length === before.channels.length + 1, 3000);
const slot = await page.evaluate(() => document.querySelector('[data-qa-press="1"] > .shoo-line .shoo-text')?.textContent ?? null);
check("C2-02 live: ⊘ on a real comment stores that commenter's @handle, the slot says so, the URL doesn't change", pressed.ok && pressed.value.channels.at(-1).handle === pressHandle && slot === ctx.msg("commentHidden", pressHandle) && page.url() === urlBefore, { stored: pressed.value?.channels?.at(-1), slot, url: page.url() === urlBefore });
await page.locator('[data-qa-press="1"] > .shoo-line button').click({ timeout: 5000 }).catch(() => {});
const undone = await until(() => getList(ctx), (l) => l?.channels?.length === before.channels.length, 3000);
check("C2-05 live: Undo removes it and the comment comes back", undone.ok && (await page.evaluate(() => document.querySelector('[data-qa-press="1"] > #comment-container')?.checkVisibility())), undone.value?.channels?.length);
await finish(ctx, check);

const ERRAND = process.env.ERRAND || new URL("../../../errand-for-youtube/dist/chrome", import.meta.url).pathname;
if (!existsSync(join(ERRAND, "manifest.json"))) {
  check("C1-18 with Errand: Errand build present", null, `no ${ERRAND}`);
  process.exit();
}
const profile = join(OUT, "profile-comments-errand");
rmSync(profile, { recursive: true, force: true });
const both = await chromium.launchPersistentContext(profile, {
  executablePath: CHROME,
  headless: false,
  ignoreDefaultArgs: ["--enable-automation"],
  viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT_ON},${ERRAND}`, `--load-extension=${EXT_ON},${ERRAND}`, "--headless=new", "--lang=en-US", "--disable-blink-features=AutomationControlled", "--mute-audio"],
});
await both.addCookies([{ name: "PREF", value: "hl=en&gl=US", domain: ".youtube.com", path: "/", secure: true, sameSite: "Lax" }]);
const errors = [];
both.on("page", (p) => p.on("pageerror", (e) => String(e.stack || e).includes("chrome-extension://") && errors.push(String(e).slice(0, 200))));
await sleep(3000);
let shoo = null;
let errand = null;
for (const w of both.serviceWorkers()) {
  if (await w.evaluate(() => Boolean(globalThis.ShooLib)).catch(() => false)) shoo = w;
  else errand = w;
}
for (const p of both.pages()) if (p.url().includes("welcome.html") || p.url().includes("chrome-extension://")) await p.close().catch(() => {});
await shoo.evaluate((l) => chrome.storage.local.set({ list: l }), list);
const ep = both.pages()[0] || (await both.newPage());
ep.on("pageerror", (e) => String(e.stack || e).includes("chrome-extension://") && errors.push(String(e).slice(0, 200)));
await ep.goto(URL, { waitUntil: "domcontentloaded" });
await consent(ep);
await sleep(5000);
const closed = await ep.evaluate(() => ({ button: Boolean(document.getElementById("er-comments")), commentsShown: document.querySelector("ytd-comments#comments")?.checkVisibility() ?? null, shooHidden: document.querySelectorAll('[data-shoo-hide="comment"]').length }));
check("C1-18 with Errand, comments behind Errand's button (closed): no errors, comments stay closed", closed.button && closed.commentsShown === false && errors.length === 0, { ...closed, errors });
if (closed.button) {
  await ep.evaluate(() => document.getElementById("er-comments").click());
  await sleep(1500);
  const n = await loadComments(ep, 40, 60000);
  const opened = await threads(ep);
  const theirs = opened.rows.filter((r) => pick.includes(r.handle));
  check("C1-18 with Errand, comments opened through Errand's button: listed commenters hide", theirs.length > 0 ? theirs.every((r) => r.hidden && !r.shown) : null, { loaded: n, listedFound: theirs.length });
}
await errand?.evaluate(() => chrome.storage.local.set({ pausedUntil: Date.now() + 10 * 60 * 1000 }));
await ep.goto(URL, { waitUntil: "domcontentloaded" });
await consent(ep);
await sleep(4000);
const n2 = await loadComments(ep, 40, 60000);
const paused = await threads(ep);
const theirs2 = paused.rows.filter((r) => pick.includes(r.handle));
check("C1-18 with Errand paused (comments shown by default): listed commenters hide, no errors", theirs2.length > 0 ? theirs2.every((r) => r.hidden) && errors.length === 0 : null, { loaded: n2, listedFound: theirs2.length, errors });
await both.close();
