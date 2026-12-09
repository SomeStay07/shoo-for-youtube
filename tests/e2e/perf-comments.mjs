import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, sleep, consent, ROOT, OUT } from "./harness.mjs";
import { flaggedBuild } from "./flag-build.mjs";

const MIN = Number(process.env.MIN || 12);
const VIDEO = process.env.VIDEO || "dQw4w9WgXcQ";
const URL = `https://www.youtube.com/watch?v=${VIDEO}`;
const MAX_SHARE = 0.03;
const MAX_DELTA_PP = 0.3;
const LIST = JSON.parse(readFileSync(join(ROOT, "tests/e2e/data/list-500.json"), "utf8"));
const BUILDS = {
  off: flaggedBuild("perf-comments-off", { comments: false, commentButton: false }, { SHOO_TEST_HOOKS: "1" }),
  on: flaggedBuild("perf-comments-on", { comments: true, commentButton: true }, { SHOO_TEST_HOOKS: "1" }),
};

const topLevel = (page) => page.evaluate(() => document.querySelectorAll("ytd-watch-flexy:not([hidden]) ytd-comments#comments #contents > ytd-comment-thread-renderer").length).catch(() => 0);

async function cycle(page) {
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await consent(page);
  await sleep(3000);
  if (await page.evaluate(() => /confirm you.re not a bot|Sign in to confirm/i.test(document.body?.innerText || ""))) return { bot: true, threads: 0 };
  let last = 0;
  let still = 0;
  for (let i = 0; i < 160; i++) {
    await page.mouse.move(640, 500);
    await page.mouse.wheel(0, 2400);
    await sleep(900);
    const n = await topLevel(page);
    if (n >= 200) break;
    still = n === last ? still + 1 : 0;
    last = n;
    if (still > 15) break;
  }
  const expanded = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("ytd-watch-flexy:not([hidden]) ytd-comments#comments #more-replies button")].slice(0, 5);
    for (const b of buttons) b.click();
    return buttons.length;
  });
  await sleep(4000);
  const boxes = await page.evaluate(() =>
    [...document.querySelectorAll("ytd-watch-flexy:not([hidden]) ytd-comments#comments ytd-comment-thread-renderer")].slice(0, 40).map((t, i) => {
      t.setAttribute("data-perf", String(i));
      return i;
    }),
  );
  for (const i of boxes) {
    const loc = page.locator(`[data-perf="${i}"] > #comment-container #header-author`).first();
    await loc.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
    await loc.hover({ timeout: 2000 }).catch(() => {});
    await sleep(120);
  }
  await page.mouse.wheel(0, -4000);
  await sleep(1500);
  return { bot: false, threads: await topLevel(page), expanded };
}

async function arm(name) {
  const ext = name !== "none";
  const ctx = await launch({ name: `perf-comments-${name}`, extension: ext, ext: ext ? BUILDS[name] : undefined });
  if (ext) {
    await closeWelcome(ctx);
    await setList(ctx, LIST);
  }
  const page = ctx.context.pages()[0] || (await ctx.context.newPage());
  const cdp = await ctx.context.newCDPSession(page);
  await cdp.send("Performance.enable", { timeDomain: "timeTicks" });
  const get = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const own = { ms: 0, calls: 0 };
  let script = 0;
  const harvestOwn = async () => {
    if (!ext) return;
    const s = await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent("shoo:stats"));
      return document.documentElement.getAttribute("data-shoo-stats");
    }).catch(() => null);
    if (s) {
      const c = JSON.parse(s);
      own.ms += c.ms;
      own.calls += c.calls;
    }
  };
  const cycles = [];
  const t0 = Date.now();
  while (Date.now() - t0 < MIN * 60000) {
    const m0 = await get().catch(() => null);
    const r = await cycle(page).catch((e) => ({ err: String(e.message).slice(0, 80), threads: 0 }));
    await harvestOwn();
    const m1 = await get().catch(() => null);
    if (m0 && m1 && m1.ScriptDuration >= m0.ScriptDuration) script += m1.ScriptDuration - m0.ScriptDuration;
    cycles.push(r);
    console.log(name, JSON.stringify(r));
    if (r.bot) break;
  }
  await ctx.context.close();
  return { name, cycles, scriptS: +script.toFixed(2), own: { ms: +own.ms.toFixed(1), calls: own.calls } };
}

const { check } = reporter("perf-comments");
const [none, off, on] = await Promise.all([arm("none"), arm("off"), arm("on")]);
writeFileSync(join(OUT, "perf-comments-data.json"), JSON.stringify({ minutes: MIN, video: VIDEO, none, off, on }, null, 1));
const bot = [none, off, on].some((a) => a.cycles.some((c) => c.bot));
const big = (a) => a.cycles.filter((c) => c.threads >= 200).length;
const valid = !bot && [none, off, on].every((a) => a.cycles.length >= 3 && big(a) >= Math.ceil(a.cycles.length * 0.7));
const shareOff = off.own.ms / 1000 / none.scriptS;
const shareOn = on.own.ms / 1000 / none.scriptS;
const deltaPP = (shareOn - shareOff) * 100;
const detail = { valid, bot, minutes: MIN, cycles: [none.cycles.length, off.cycles.length, on.cycles.length], cyclesWith200: [big(none), big(off), big(on)], baselineScriptS: none.scriptS, offOwnMs: off.own.ms, onOwnMs: on.own.ms, shareOffPct: +(shareOff * 100).toFixed(2), shareOnPct: +(shareOn * 100).toFixed(2), deltaPP: +deltaPP.toFixed(2) };
if (bot) check(`NOT TESTABLE live: ${VIDEO} shows YouTube's bot check (not bypassed)`, null, detail);
check(`C1.7 / C1-19 comments page (200+ threads, 5 expanded, 40 hovers, 500 channels + 50 words): comments on adds ≤ ${MAX_DELTA_PP} pp over comments off`, valid ? deltaPP <= MAX_DELTA_PP : null, detail);
check(`C1.7 comments page: Shoo's own script time with comments on ≤ ${MAX_SHARE * 100}% of the no-extension baseline`, valid ? shareOn <= MAX_SHARE : null, detail);
