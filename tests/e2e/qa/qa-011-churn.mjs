// QA 0.1.1: SPA churn, 20 cycles: search (masthead) → hover ⊘ on cards → hide one channel with ⊘ →
// watch (click a result) → hover ⊘ in the sidebar → owner channel (click) → Back → Back → Forward → Back.
// Per step: one ⊘ at most, ⊘ visible with real size and never over the thumbnail, listed channels not
// painted on search, badge never "!". Heavy probes (queryObjects, listeners) only at start and end.
// Run: EXT=<build> OUT=<shoo>/.e2e-out/qa-011 node tests/e2e/qa/qa-011-churn.mjs
import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, goSearch } from "../harness.mjs";
import { botWall, masthead, ownUi, observerCounts, listenerCounts, save, OUT } from "./qa-lib.mjs";
import { join } from "node:path";
import { cleanCycles } from "../measure.mjs";

const CYCLES = Number(process.env.CYCLES || 20);
// ARM=none: same navigation and hovers without the extension (A/B for heap / DOM / listeners); ext-only checks are skipped
const NONE = process.env.ARM === "none";
const TAG = NONE ? "-none" : process.env.ARM === "ext" ? "-ext" : "";
const { check } = reporter(`qa-011-churn${TAG}`);
const ctx = await launch({ name: `qa-011-churn${TAG}`, extension: !NONE });
const swErrors = [];
if (!NONE) ctx.worker.on("console", (m) => ["error", "warning"].includes(m.type()) && swErrors.push(m.text().slice(0, 200)));
if (!NONE) {
  await closeWelcome(ctx);
  await setList(ctx, { v: 1, channels: [], words: [] });
}
const page = ctx.context.pages().find((p) => !p.url().startsWith("chrome-extension://")) || (await ctx.context.newPage());
const cdp = await ctx.context.newCDPSession(page);
await cdp.send("Performance.enable");
await cdp.send("HeapProfiler.enable");
const metrics = async () => {
  const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  return { heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1), nodes: m.Nodes, listeners: m.JSEventListeners, docs: m.Documents };
};
const tabId = async () => ctx.worker.evaluate(() => chrome.tabs.query({ url: "https://www.youtube.com/*" }).then((t) => t[0]?.id));
const badge = async () => NONE ? "" : ctx.worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), await tabId());
const QUERIES = ["minecraft", "cooking pasta", "bitcoin news", "lofi music", "iphone review", "history documentary", "football highlights", "chess openings", "guitar lesson", "space documentary"];

// mark up to n visible, unhidden cards in the current page's list; returns their ids
const markCards = (scope, n) =>
  page.evaluate(([scope, n]) => {
    document.querySelectorAll("[data-qa-card]").forEach((x) => x.removeAttribute("data-qa-card"));
    const sel = scope === "search" ? "ytd-search:not([hidden]) ytd-video-renderer" : "ytd-watch-flexy:not([hidden]) #secondary yt-lockup-view-model, ytd-watch-flexy:not([hidden]) #secondary ytd-compact-video-renderer";
    const out = [];
    for (const c of document.querySelectorAll(sel)) {
      if (out.length >= n) break;
      const box = c.closest("ytd-rich-item-renderer") || c;
      if (box.hasAttribute("data-shoo-hide") || box.hasAttribute("data-shoo-slot")) continue;
      if (!c.querySelector('a[href^="/@"], a[href^="/channel/"]') && scope === "search") continue;
      if (c.querySelector("a[href*='list='], a[href^='/shorts']")) continue;
      const r = c.getBoundingClientRect();
      if (r.height < 40 || r.width < 100 || !c.checkVisibility()) continue;
      c.setAttribute("data-qa-card", String(out.length));
      out.push(out.length);
    }
    return out;
  }, [scope, n]);

const btnInfo = (i) =>
  page.evaluate((i) => {
    const c = document.querySelector(`[data-qa-card="${i}"]`);
    const all = document.querySelectorAll(".shoo-btn");
    if (!c) return { gone: true, count: all.length };
    const box = c.closest("ytd-rich-item-renderer") || c;
    const b = box.querySelector(".shoo-btn");
    if (!b) return { placed: false, count: all.length };
    const r = b.getBoundingClientRect();
    const cs = getComputedStyle(b);
    const th = c.querySelector("ytd-thumbnail, yt-thumbnail-view-model, a.yt-lockup-view-model__content-image, a#thumbnail");
    const t = th?.getBoundingClientRect();
    const overThumb = Boolean(t && t.width && r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top);
    return {
      placed: true,
      count: all.length,
      visible: b.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && cs.visibility === "visible" && r.width >= 14 && r.height >= 14,
      w: Math.round(r.width),
      kind: b.classList.contains("shoo-pin") ? "pin" : b.classList.contains("shoo-none") ? "none" : b.classList.contains("shoo-lockup") ? "lockup" : "inline",
      overThumb,
      // text the ⊘ sits on: visible leaf text nodes in the card (other than the ⊘) whose box intersects it
      overText: (() => {
        const hits = [];
        const w = document.createTreeWalker(c.closest("ytd-rich-item-renderer") || c, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          if (!n.textContent.trim() || n.parentElement.closest(".shoo-btn, .shoo-menu, [hidden]") || !n.parentElement.checkVisibility()) continue;
          const rg = document.createRange();
          rg.selectNodeContents(n);
          for (const q of rg.getClientRects()) if (q.width && r.left < q.right - 1 && r.right > q.left + 1 && r.top < q.bottom - 1 && r.bottom > q.top + 1) hits.push(n.textContent.trim().slice(0, 20));
        }
        return [...new Set(hits)];
      })(),
      label: b.getAttribute("aria-label"),
    };
  }, i);

async function hoverCard(i) {
  const pt = await page.evaluate((i) => {
    const c = document.querySelector(`[data-qa-card="${i}"]`);
    c.scrollIntoView({ block: "center" });
    const t = c.querySelector("#video-title, h3") || c;
    const r = t.getBoundingClientRect();
    return { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2 };
  }, i);
  await sleep(150);
  await page.mouse.move(pt.x, pt.y, { steps: 3 });
  return until(() => btnInfo(i), (v) => v.gone || (v.placed && v.visible), 2500, 100);
}

const listedVisibleOnSearch = (handles) =>
  page.evaluate((hs) => {
    if (location.pathname !== "/results") return null;
    const L = hs.map((h) => h.toLowerCase());
    const bad = [];
    for (const c of document.querySelectorAll("ytd-search:not([hidden]) :is(ytd-video-renderer, yt-lockup-view-model)")) {
      const h = c.querySelector('a[href^="/@"]')?.getAttribute("href")?.split("/")[1]?.toLowerCase();
      const box = c.closest("ytd-rich-item-renderer") || c;
      if (h && L.includes(h) && c.checkVisibility() && c.getBoundingClientRect().height > 20) bad.push(box.hasAttribute("data-shoo-slot") ? `slot:${h}` : h);
    }
    return bad;
  }, handles);

const log = [];
const hovers = { search: [], watch: [], channel: [] };
const leaks = [];
const realLeaks = [];
const dupes = [];
const badges = [];
const ntWatch = [];
let botHit = false;
const note = async (label) => {
  const ui = await ownUi(page);
  const b = await badge();
  if (ui.btn > 1 || ui.menu > 0 || ui.page > 1) dupes.push({ label, ui });
  if (b) badges.push({ label, b, url: page.url() });
  if (NONE) return;
  const list = (await getList(ctx))?.channels?.map((c) => c.handle).filter(Boolean) || [];
  const leak = await listedVisibleOnSearch(list);
  if (leak?.length) leaks.push({ label, leak });
  if (leak?.some((x) => !x.startsWith("slot:"))) realLeaks.push({ label, leak });
};

const t0 = Date.now();
await goSearch(page, QUERIES[0]);
const startMetrics = await metrics();
const startObs = await observerCounts(cdp);
const startListen = await listenerCounts(cdp);
console.log("start", JSON.stringify({ startMetrics, startObs, startListen }));

for (let i = 0; i < CYCLES && !botHit; i++) {
  const row = { i, steps: [] };
  const step = async (name, fn) => {
    try {
      const v = await fn();
      row.steps.push(name);
      return v;
    } catch (e) {
      row.steps.push(`${name}:ERR ${String(e.message).split("\n")[0].slice(0, 80)}`);
      return null;
    }
  };
  await step("search", async () => {
    if (i > 0) await masthead(page, QUERIES[i % QUERIES.length]);
    await page.waitForSelector("ytd-search:not([hidden]) ytd-video-renderer", { timeout: 20000 });
    await sleep(2500);
    if (await botWall(page)) {
      botHit = true;
      throw new Error("bot page");
    }
    await note(`c${i} search`);
  });
  await step("hover-search", async () => {
    const ids = await markCards("search", 5);
    for (const id of ids) {
      const r = await hoverCard(id);
      hovers.search.push({ i, ok: r.ok, ...r.value });
    }
    await note(`c${i} hover-search`);
    if (!ids.length) throw new Error("no cards to hover");
  });
  await step("hide", async () => {
    if (NONE) return;
    const before = (await getList(ctx))?.channels?.length || 0;
    const ids = await markCards("search", 1);
    if (!ids.length) throw new Error("no card to hide");
    const h = await hoverCard(ids[0]);
    if (!h.ok || h.value.gone) throw new Error("⊘ not placed for hide");
    const url = page.url();
    await page.locator(`[data-qa-card="0"] .shoo-btn, :is(ytd-rich-item-renderer):has([data-qa-card="0"]) .shoo-btn`).first().click({ timeout: 4000 });
    const menu = await page.locator(".shoo-menu button").first().isVisible().catch(() => false);
    if (menu) await page.locator(".shoo-menu button").first().click();
    const l = await until(() => getList(ctx), (x) => (x?.channels?.length || 0) > before, 3000);
    row.hid = l.value?.channels?.at(-1)?.handle || l.value?.channels?.at(-1)?.name;
    row.hideUrlSame = page.url() === url;
    if (!l.ok) throw new Error("list did not grow");
    await sleep(600);
    await note(`c${i} hide`);
    if (i < 2) await page.locator(".shoo-line").first().screenshot({ path: join(OUT, `qa-011-churn-hide-c${i}.png`) }).catch(() => page.screenshot({ path: join(OUT, `qa-011-churn-hide-c${i}.png`) }));
  });
  await step("to-watch", async () => {
    await page.mouse.move(5, 300);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(400);
    await page.locator("ytd-search:not([hidden]) ytd-video-renderer:not([data-shoo-hide]) a#thumbnail[href^='/watch']:not([href*='list='])").first().click({ timeout: 8000 });
    await page.waitForURL(/\/watch/, { timeout: 15000 });
    const owner = await until(() => page.evaluate(() => Boolean(document.querySelector("ytd-watch-metadata #owner ytd-channel-name a"))), Boolean, 8000);
    if (!owner.ok) {
      // the clicked video refused (bot / playability page): fall back to the known-playable one by SPA nav
      ntWatch.push({ i, url: page.url() });
      await page.evaluate(() => document.querySelector("ytd-app").dispatchEvent(new CustomEvent("yt-navigate", { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: "/watch?v=dQw4w9WgXcQ", webPageType: "WEB_PAGE_TYPE_WATCH", rootVe: 3832 } }, watchEndpoint: { videoId: "dQw4w9WgXcQ" } } } })));
      await until(() => page.evaluate(() => Boolean(document.querySelector("ytd-watch-metadata #owner ytd-channel-name a"))), Boolean, 10000);
    }
    await sleep(2500);
    await note(`c${i} watch`);
  });
  await step("hover-watch", async () => {
    const ids = await until(() => markCards("watch", 4), (x) => x.length > 0, 8000);
    for (const id of ids.value) {
      const r = await hoverCard(id);
      hovers.watch.push({ i, ok: r.ok, ...r.value });
    }
    await note(`c${i} hover-watch`);
    if (!ids.value.length) throw new Error("no sidebar cards");
  });
  await step("to-channel", async () => {
    await page.mouse.move(5, 300);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator("ytd-watch-metadata #owner ytd-channel-name a").first().click({ timeout: 6000 });
    await page.waitForURL(/\/(@|channel\/|c\/|user\/)/, { timeout: 15000 });
    const pc = await until(() => page.evaluate(() => Boolean(document.querySelector("#shoo-page"))), Boolean, 8000);
    row.pageControl = pc.ok;
    await sleep(1500);
    const v = await page.evaluate(() => {
      const c = [...document.querySelectorAll('ytd-browse[page-subtype="channels"]:not([hidden]) :is(yt-lockup-view-model, ytd-rich-grid-media, ytd-grid-video-renderer)')].find((x) => x.checkVisibility() && x.getBoundingClientRect().height > 40);
      if (!c) return null;
      c.scrollIntoView({ block: "center" });
      const r = c.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.bottom - 20 };
    });
    if (v) {
      await page.mouse.move(v.x, v.y, { steps: 3 });
      await sleep(600);
      const btns = await page.evaluate(() => [...document.querySelectorAll('ytd-browse[page-subtype="channels"] .shoo-btn')].filter((b) => b.checkVisibility()).length);
      hovers.channel.push({ i, btnOnChannelGrid: btns });
    }
    await note(`c${i} channel`);
  });
  for (const [name, fn] of [["back1", () => page.goBack({ waitUntil: "commit" })], ["back2", () => page.goBack({ waitUntil: "commit" })], ["forward", () => page.goForward({ waitUntil: "commit" })], ["back3", () => page.goBack({ waitUntil: "commit" })]]) {
    await step(name, async () => {
      await fn();
      await sleep(2500);
      await note(`c${i} ${name} ${new URL(page.url()).pathname}`);
    });
  }
  row.path = new URL(page.url()).pathname;
  await cdp.send("HeapProfiler.collectGarbage").catch(() => {});
  row.metrics = await metrics().catch(() => null);
  row.s = Math.round((Date.now() - t0) / 1000);
  log.push(row);
  console.log(JSON.stringify(row));
}

// end probes on a search page (the same query as the start)
await goSearch(page, QUERIES[0]).catch(() => {});
await cdp.send("HeapProfiler.enable").catch(() => {});
await cdp.send("HeapProfiler.collectGarbage").catch(() => {});
const endMetrics = await metrics();
const endObs = await observerCounts(cdp);
const endListen = await listenerCounts(cdp);
console.log("end", JSON.stringify({ endMetrics, endObs, endListen }));
const finalList = NONE ? null : await getList(ctx);
const ms = Date.now() - t0;
save(`qa-011-churn${TAG}-data`, { log, hovers, leaks, realLeaks, dupes, badges, ntWatch, swErrors, startMetrics, endMetrics, startObs, endObs, startListen, endListen, finalList, ms, errors: ctx.errors });

const steps = log.flatMap((r) => r.steps);
const errs = steps.filter((s) => s.includes(":ERR"));
const valid = log.length >= 20 && errs.length <= 0.1 * steps.length;
check(`churn ran: ${log.length} cycles, ${steps.length} steps, ${errs.length} step errors (valid needs >= 20 cycles, <= 10% errors)`, botHit ? null : valid, { errs: errs.slice(0, 8), minutes: +(ms / 60000).toFixed(1) });
if (NONE) {
  check("(measure) per-cycle heap MB / nodes / listeners after GC", true, log.map((r) => r.metrics));
  await ctx.context.close();
  process.exit(process.exitCode ?? 0);
}
const sh = hovers.search.filter((h) => !h.gone);
check(`search: ⊘ appears on hover, visible >= 14 px, one in the DOM (${sh.length} hovers)`, sh.length > 0 && sh.every((h) => h.ok && h.visible && h.count === 1), sh.filter((h) => !(h.ok && h.visible && h.count === 1)).slice(0, 5));
check("search: ⊘ never over the thumbnail", sh.every((h) => !h.overThumb), sh.filter((h) => h.overThumb).slice(0, 5));
const wh = hovers.watch.filter((h) => !h.gone);
const kinds = wh.reduce((a, h) => ((a[h.kind] = (a[h.kind] || 0) + 1), a), {});
check(`watch sidebar: ⊘ appears on hover with real size (${wh.length} hovers; kinds ${JSON.stringify(kinds)})`, wh.length > 0 && wh.every((h) => h.ok && (h.kind === "none" || h.visible) && h.count === 1), wh.filter((h) => !(h.ok && (h.kind === "none" || h.visible) && h.count === 1)).slice(0, 5));
check("watch sidebar: ⊘ never over the thumbnail corner", wh.every((h) => !h.overThumb), wh.filter((h) => h.overThumb).slice(0, 5));
const ot = [...sh, ...wh].filter((h) => h.overText?.length);
check(`(measure) ⊘ drawn over card text (search + sidebar hovers): ${ot.length} of ${sh.length + wh.length}`, true, ot.slice(0, 8).map((h) => ({ i: h.i, kind: h.kind, text: h.overText })));
check(`channel page: no ⊘ on the channel's own grid (${hovers.channel.length} hovers)`, hovers.channel.every((h) => h.btnOnChannelGrid === 0), hovers.channel.filter((h) => h.btnOnChannelGrid));
const { clean, dropped } = cleanCycles(log);
check(`(note) cycles left out of the per-cycle checks because a step threw: ${dropped.length}`, true, dropped);
check(`hide via ⊘ added a channel every clean cycle and kept the URL (${clean.filter((r) => r.hid).length}/${clean.length})`, clean.length > 0 && clean.every((r) => r.hid && r.hideUrlSame), clean.filter((r) => !(r.hid && r.hideUrlSame)).map((r) => ({ i: r.i, hid: r.hid, same: r.hideUrlSame })));
check(`channel page control appears every clean cycle (${clean.filter((r) => r.pageControl).length}/${clean.length})`, clean.length > 0 && clean.every((r) => r.pageControl), clean.filter((r) => !r.pageControl).map((r) => r.i));
check(`listed channels never painted on search after hide / back / forward, Undo slot excluded (${finalList?.channels?.length} listed; ${leaks.length - realLeaks.length} slot sightings)`, realLeaks.length === 0, realLeaks.slice(0, 5));
check("no duplicate ⊘ / page control, no stray menu", dupes.length === 0, dupes.slice(0, 5));
check("badge never '!'", badges.length === 0, badges.slice(0, 5));
check("(measure) start → end on a search page: heap MB, DOM nodes, JS listeners, observers in Shoo's world", true, { start: { ...startMetrics, ...startListen, ...startObs }, end: { ...endMetrics, ...endListen, ...endObs } });
check("Shoo's observers bounded after churn (1 ResizeObserver, MutationObservers not grown)", endObs.shooRO !== null && endObs.shooRO <= 1 && endObs.shooMO <= startObs.shooMO + 2, { start: startObs, end: endObs });
check("(note) watch clicks that refused and fell back to the known-playable video", true, ntWatch);
check("no service-worker errors/warnings", swErrors.length === 0, swErrors.slice(0, 5));
await setList(ctx, null);
await finish(ctx, check);
