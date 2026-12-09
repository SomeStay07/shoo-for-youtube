import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, sleep, until, finish, consent, OUT } from "./harness.mjs";
import { hookedBuild, ORACLE, botOrConsent } from "./shorts-build.mjs";

const { check } = reporter("shorts-live");
const build = hookedBuild("shorts-live-build");
check(`(note) build with test hooks; flags ${build.flags}`, true);
if (!build.on) {
  check("shortsSkip is off in this build: nothing to run live", true);
  process.exit(0);
}
const SLOW = Number(process.env.SLOW || 8);
const FAST = Number(process.env.FAST || 12);
const SKIPS = Number(process.env.SKIPS || 14);
const NEXT = "ytd-shorts #navigation-button-down button";
const GUIDE = "ytd-mini-guide-entry-renderer a[href^='/shorts'], ytd-guide-entry-renderer a[href^='/shorts']";
const norm = (h) => {
  let s = String(h || "").replace(/^@/, "");
  try {
    s = decodeURIComponent(s);
  } catch {}
  return s.toLowerCase();
};
mkdirSync(join(OUT, "v0.2.0"), { recursive: true });
const ctx = await launch({ name: "shorts-live", ext: build.ext, width: 1280, height: 900 });
await closeWelcome(ctx);
const BASE = { v: 1, channels: [{ handle: "@shoo-live-none", name: "None", added: 1, source: "card" }], words: [] };
await setList(ctx, BASE);
const page = ctx.context.pages()[0] || (await ctx.context.newPage());
await page.addInitScript(ORACLE);
const path = () => page.evaluate(() => location.pathname).catch(() => "");
const shoo = () =>
  page.evaluate(() => {
    document.dispatchEvent(new CustomEvent("shoo:stats"));
    return JSON.parse(document.documentElement.getAttribute("data-shoo-shorts") || "null");
  });
const oracle = () => page.evaluate(() => window.__oracle.map((o) => ({ id: (o.vid || (o.url || "").split("/")[2] || "").slice(0, 11), handle: o.handle })));
const decisions = [];
const harvest = async () => {
  const s = await shoo().catch(() => null);
  for (const l of s?.log || []) if (l.act && !decisions.some((d) => d.id === l.id)) decisions.push(l);
  return s;
};
const out = { started: new Date().toISOString(), phases: {} };
const done = async () => {
  writeFileSync(join(OUT, "shorts-live-data.json"), JSON.stringify(out, null, 1));
  await finish(ctx, check);
};

async function enter(label) {
  await page.goto("https://www.youtube.com/", { waitUntil: "domcontentloaded" });
  let b = null;
  for (let i = 0; i < 3; i++) {
    await consent(page);
    await sleep(2500);
    b = await botOrConsent(page);
    if (b.bot || !b.consent) break;
  }
  if (b.bot || b.consent) {
    await page.screenshot({ path: join(OUT, `shorts-live-${label.replace(/\W+/g, "-")}-blocked.png`) }).catch(() => {});
    check(`${label}: reach the Shorts feed signed out`, null, `NOT TESTABLE live: ${b.bot ? "bot page" : "cookie dialog stayed"} at ${b.url}`);
    return false;
  }
  await page.locator(GUIDE).first().click({ timeout: 15000 }).catch(() => {});
  const r = await until(path, (p) => /^\/shorts\/[\w-]{11}/.test(p), 20000);
  if (!r.ok) {
    check(`${label}: reach the Shorts feed signed out`, null, `NOT TESTABLE live: the guide entry didn't open a Short (${r.value})`);
    return false;
  }
  await sleep(2500);
  return true;
}

async function next(waitBefore) {
  const p0 = await path();
  await sleep(waitBefore);
  if ((await path()) !== p0) return { moved: true, by: "shoo" };
  await page.locator(NEXT).click({ timeout: 5000 }).catch(() => {});
  const m = await until(path, (p) => p !== p0, 4000, 20);
  return { moved: m.ok, by: "harness" };
}

if (!(await enter("phase 1"))) {
  await done();
  process.exit(0);
}
for (let i = 0; i < SLOW; i++) await next(2600);
await harvest();
for (let i = 0; i < FAST; i++) {
  await next(60);
  await harvest();
}
await sleep(2000);
await harvest();
const geo = [];
for (const kind of ["first", "short", "stopped"]) {
  await page.evaluate((k) => document.dispatchEvent(new CustomEvent("shoo:stats", { detail: `notice:${k}` })), kind);
  await sleep(400);
  const g = await page.evaluate(() => {
    const r = (s) => {
      const b = document.querySelector(s)?.getBoundingClientRect();
      return b && b.width ? { left: b.left, right: b.right, top: b.top, bottom: b.bottom } : null;
    };
    return { toast: r(".shoo-toast"), reel: r("ytd-shorts #reel-overlay-container"), actions: r("ytd-shorts #reel-overlay-container reel-action-bar-view-model"), up: r("ytd-shorts #navigation-button-up"), down: r("ytd-shorts #navigation-button-down"), guide: r("ytd-mini-guide-renderer"), inReel: document.querySelector(".shoo-toast")?.classList.contains("shoo-in-reel") };
  });
  const hit = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  geo.push({ kind, ok: Boolean(g.toast && g.reel) && !g.inReel && !hit(g.toast, g.reel) && !hit(g.toast, g.actions) && !hit(g.toast, g.up) && !hit(g.toast, g.down) && !hit(g.toast, g.guide), g });
  await page.screenshot({ path: join(OUT, "v0.2.0", `s1-live-${kind}-1280x900-dark.png`) });
}
check("S1-30 live: on real /shorts/ at 1280 px each notice sits beside the reel, clear of the reel, its actions, Up/Down and the guide (screenshots in .e2e-out/v0.2.0/s1-live-*)", geo.every((x) => x.ok), geo);
const truth = new Map((await oracle()).filter((o) => o.id).map((o) => [o.id, o.handle]));
const judged = decisions.filter((d) => d.ch && truth.has(d.id));
const wrong = judged.filter((d) => truth.get(d.id) && norm(truth.get(d.id)) !== norm(d.ch));
const onAds = judged.filter((d) => truth.has(d.id) && !truth.get(d.id));
out.phases.compare = { decisions: [...decisions], truth: [...truth] };
check(`S1-31 oracle: rule P names the channel YouTube's own event data gives, on every reel it decided (slow ${SLOW} + fast ${FAST} Next presses by the harness; the event data is read by the test only)`, judged.length >= 6 && wrong.length === 0, { decidedWithOracle: judged.length, oracle: truth.size, wrong, none: decisions.filter((d) => !d.ch).length, byVia: Object.fromEntries(["panel", "bar", "none", "ad"].map((v) => [v, decisions.filter((d) => d.via === v).length])) });
check("ads: Shoo never named a channel on a reel YouTube's data gives no channel for", onAds.length === 0, onAds);
const fastMs = judged.filter((d) => d.via === "panel").map((d) => d.ms).sort((a, b) => a - b);
check("(note) live decision delay after the URL change, panel path (ms, median / max)", true, fastMs.length ? { n: fastMs.length, median: fastMs[Math.floor(fastMs.length / 2)], max: fastMs.at(-1) } : "none");

const barStats = { newBarNodes: 0, own: 0, nextReelEarly: 0, late: [] };
async function barCheck(truthMap) {
  const order = (await oracle()).map((o) => o.id).filter(Boolean);
  const bars = await page.evaluate(() => window.__bars).catch(() => []);
  for (const b of bars) {
    const id = (b.path.split("/")[2] || "").slice(0, 11);
    const at = order.indexOf(id);
    const c = norm((b.href.match(/^\/@([^/]+)/) || [])[1]);
    if (at < 0 || !c) continue;
    barStats.newBarNodes++;
    if (c === norm(truthMap.get(id))) barStats.own++;
    else if (at + 1 < order.length && c === norm(truthMap.get(order[at + 1]))) barStats.nextReelEarly++;
    else if (at > 0 && c === norm(truthMap.get(order[at - 1]))) barStats.late.push({ ...b, reel: id, reelChannel: truthMap.get(id), prev: order[at - 1] });
  }
}
await barCheck(truth);
const seenChannels = [...new Set([...truth.values()].filter(Boolean).map((h) => `@${norm(h)}`))];
const LIST = { ...BASE, channels: [...BASE.channels, ...seenChannels.map((handle) => ({ handle, added: 2, source: "card" }))] };
await setList(ctx, LIST);
check("(note) live skip phase: list = every channel seen in phase 1", true, `${seenChannels.length} channels`);
await page.evaluate(() => {
  window.__media = { pause: 0, ratechange: 0, seeking: 0 };
});
if (!(await enter("phase 2"))) {
  await done();
  process.exit(0);
}
decisions.length = 0;
const visits = [];
for (let i = 0; i < SKIPS; i++) {
  visits.push(await next(2600));
  await harvest();
}
await sleep(1500);
const s = await harvest();
const truth2 = new Map((await oracle()).filter((o) => o.id).map((o) => [o.id, o.handle]));
const listed = (id) => truth2.get(id) && seenChannels.includes(`@${norm(truth2.get(id))}`);
const clicked = (s?.log || []).filter((l) => l.clicked).map((l) => l.id);
const badClicks = clicked.filter((id) => !listed(id));
const due = decisions.filter((d) => listed(d.id) && d.why === "listed");
const media = await page.evaluate(() => window.__media).catch(() => null);
await barCheck(truth2);
out.phases.bars = barStats;
check("late-bar risk: no new channel-bar link carried the previous reel's channel after the URL moved on (rule P would trust such a node), over harness slow/fast cadence and Shoo's own skips", barStats.late.length === 0 && barStats.newBarNodes > 0, barStats);
out.phases.skip = { decisions: [...decisions], clicked, truth: [...truth2], media };
const judged2 = decisions.filter((d) => d.ch && truth2.get(d.id));
const wrong2 = judged2.filter((d) => norm(truth2.get(d.id)) !== norm(d.ch));
check("S1-31 oracle, Shoo's own skips: every channel Shoo named in phase 2 matches YouTube's event data", judged2.length >= 4 && wrong2.length === 0, { decidedWithOracle: judged2.length, wrong: wrong2 });
check("S1-31: Shoo never pressed Next on a reel whose channel isn't on the list (oracle)", badClicks.length === 0, { clicked, badClicks });
const listedSeen = decisions.filter((d) => listed(d.id));
if (!listedSeen.some((d) => d.why === "listed")) check(`S1-31: a listed channel's reel is skipped live`, null, `NOT TESTABLE live: none of ${decisions.length} reels in phase 2 came from the ${seenChannels.length} listed channels unpicked (${listedSeen.map((d) => d.why).join(",") || "0 listed"})`);
else check("S1-31: every listed reel Shoo judged 'skip' was skipped with one Next press", due.every((d) => clicked.filter((id) => id === d.id).length === 1), { due: due.map((d) => d.id), clicked });
check("S1-22 live: no pause, ratechange or seeking on /shorts/ while Shoo ran (YouTube's own volume toggles not counted)", media && media.pause === 0 && media.ratechange === 0 && media.seeking === 0, media);
await done();
