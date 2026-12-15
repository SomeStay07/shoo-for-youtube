import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, sleep, until, consent, ROOT, OUT } from "./harness.mjs";
import { cycle } from "./workload.mjs";
import { hookedBuild, botOrConsent } from "./shorts-build.mjs";

const { check } = reporter("perf-shorts");
const MIN = Number(process.env.MIN || 12);
const MAX_SHARE = 0.03;
const build = hookedBuild("perf-shorts-build");
check(`(note) flags ${build.flags}`, true);
const LIST = JSON.parse(readFileSync(join(ROOT, "tests/e2e/data/list-500.json"), "utf8"));
const NEXT = "ytd-shorts #navigation-button-down button";
const GUIDE = "ytd-mini-guide-entry-renderer a[href^='/shorts'], ytd-guide-entry-renderer a[href^='/shorts']";

function counter(attr) {
  const own = { calls: 0, ms: 0 };
  let prev = null;
  return {
    own,
    take(c) {
      if (!c) return;
      const reset = !prev || c.calls < prev.calls;
      own.calls += reset ? c.calls : c.calls - prev.calls;
      own.ms += reset ? c.ms : c.ms - prev.ms;
      prev = c;
    },
    cut() {
      prev = null;
    },
    attr,
  };
}

async function arm(name) {
  const ext = name === "ext";
  const ctx = await launch({ name: `perf-shorts-${name}`, extension: ext, ext: build.ext });
  if (ext) {
    await closeWelcome(ctx);
    await setList(ctx, LIST);
  }
  const page = ctx.context.pages()[0] || (await ctx.context.newPage());
  const cdp = await ctx.context.newCDPSession(page);
  await cdp.send("Performance.enable", { timeDomain: "timeTicks" });
  const get = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const acc = { script: 0 };
  let prev = null;
  const content = counter("data-shoo-stats");
  const shorts = counter("data-shoo-shorts");
  const read = async () => {
    if (!ext) return;
    const r = await page
      .evaluate(() => {
        document.dispatchEvent(new CustomEvent("shoo:stats"));
        const j = (a) => JSON.parse(document.documentElement.getAttribute(a) || "null");
        return { c: j("data-shoo-stats"), s: j("data-shoo-shorts") };
      })
      .catch(() => null);
    content.take(r?.c);
    shorts.take(r?.s);
  };
  const metrics = async () => {
    const m = await get().catch(() => null);
    if (!m) return;
    const d = prev === null ? m.ScriptDuration : m.ScriptDuration - prev;
    acc.script += d >= 0 ? d : m.ScriptDuration;
    prev = m.ScriptDuration;
  };
  const beforeFull = async () => {
    await read();
    await metrics();
    content.cut();
    shorts.cut();
    prev = null;
  };
  const t0 = Date.now();
  let reels = 0;
  let entries = 0;
  let blocked = null;
  while (Date.now() - t0 < MIN * 60000 && !blocked) {
    await beforeFull();
    await page.goto("https://www.youtube.com/", { waitUntil: "domcontentloaded" }).catch(() => {});
    await consent(page);
    await sleep(3000);
    const b = await botOrConsent(page);
    if (b.bot) {
      blocked = b.url;
      break;
    }
    await page.locator(GUIDE).first().click({ timeout: 15000 }).catch(() => {});
    const r = await until(() => page.evaluate(() => location.pathname).catch(() => ""), (p) => /^\/shorts\/[\w-]{11}/.test(p), 20000);
    if (!r.ok) continue;
    entries++;
    for (let i = 0; i < 20 && Date.now() - t0 < MIN * 60000; i++) {
      await sleep(3000);
      await page.locator(NEXT).click({ timeout: 5000 }).catch(() => {});
      reels++;
      if (i % 3 === 0) {
        await read();
        await metrics();
      }
    }
    await read();
    await metrics();
  }
  await beforeFull();
  const shortsScript = acc.script;
  let off = null;
  if (ext && !blocked) {
    const s0 = shorts.own.ms;
    for (let i = 0; i < 2; i++) await cycle(page, i, { beforeFullNav: beforeFull });
    await beforeFull();
    off = +(shorts.own.ms - s0).toFixed(2);
  }
  await ctx.context.close();
  return { name, reels, entries, blocked, scriptS: +shortsScript.toFixed(2), content: { ...content.own, ms: +content.own.ms.toFixed(1) }, shorts: { ...shorts.own, ms: +shorts.own.ms.toFixed(1) }, offShortsMs: off };
}

const [none, ext] = await Promise.all([arm("none"), arm("ext")]);
writeFileSync(join(OUT, "perf-shorts-data.json"), JSON.stringify({ minutes: MIN, none, ext }, null, 1));
const valid = !none.blocked && !ext.blocked && none.reels >= 100 && ext.reels >= 100;
const ownMs = ext.content.ms + ext.shorts.ms;
const share = ownMs / 1000 / none.scriptS;
if (!valid) check("S1-33: Shoo's own script time on /shorts/ <= 3% of the no-extension baseline", null, `NOT TESTABLE live: ${JSON.stringify({ blocked: [none.blocked, ext.blocked], reels: [none.reels, ext.reels] })}`);
else check(`S1-33: Shoo's own script time on /shorts/ <= ${MAX_SHARE * 100}% of the no-extension baseline (${MIN} min, 500 channels + 50 words)`, share <= MAX_SHARE, { sharePct: +(share * 100).toFixed(2), contentMs: ext.content.ms, shortsMs: ext.shorts.ms, shortsCalls: ext.shorts.calls, baselineScriptS: none.scriptS, extArmScriptS: ext.scriptS, reels: [none.reels, ext.reels] });
if (ext.blocked) check("S1.6: off /shorts/ shorts.js does next to nothing (2 search/watch cycles)", null, `NOT TESTABLE live: bot page at ${ext.blocked}`);
else check("S1.6: off /shorts/ shorts.js does next to nothing (2 search/watch cycles)", ext.offShortsMs !== null && ext.offShortsMs < 50, { shortsMsOffShorts: ext.offShortsMs, contentMsWholeRun: ext.content.ms });
