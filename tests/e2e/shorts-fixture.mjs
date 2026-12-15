import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, getList, sleep, until, finish, openRealPopup, messagesFor, ROOT, OUT } from "./harness.mjs";
import { serve, searchPage, searchCard } from "./fixtures.mjs";
import { shortsDoc, reelId } from "./shorts-engine.mjs";

const { check } = reporter("shorts-fixture");
const BUILD = join(OUT, process.env.SHORTS_BUILD || "shorts-fixture-build");
execFileSync(process.execPath, [join(ROOT, "scripts/build.mjs")], { env: { ...process.env, DIST: BUILD, SHOO_TEST_HOOKS: "1" }, stdio: "ignore" });
const EXT = join(BUILD, "chrome");
const patch = (file, from, to) => {
  const p = join(EXT, file);
  const text = readFileSync(p, "utf8");
  if (!text.includes(from)) throw new Error(`patch target missing in ${file}: ${from}`);
  writeFileSync(p, text.replace(from, to));
};
if (process.env.SHORTS_FORCE_ON === "1") patch("lib.js", "shortsSkip: false", "shortsSkip: true");
if (process.env.SHORTS_NAIVE === "1") {
  patch("shorts.js", "barFresh: cur.barOk && Boolean(bar) && stamps.get(bar) === cur.epoch", "barFresh: Boolean(bar)");
  patch("shorts.js", "panelAt: cur.panelAt,", "panelAt: null,");
}
if (process.env.SHORTS_OLD) for (const file of ["shorts.js", "lib.js"]) writeFileSync(join(EXT, file), execFileSync("git", ["show", `${process.env.SHORTS_OLD}:${file}`], { cwd: ROOT, encoding: "utf8" }));
for (const red of (process.env.SHORTS_RED || "").split(",").filter(Boolean)) {
  if (red === "skip") patch("content.js", '    if (page === "shorts" && L.FEATURES.shortsSkip) return;\n', "");
  else if (red === "announce") patch("shorts.js", "    announce();\n  }\n\n  function open(", "  }\n\n  function open(");
  else throw new Error(`unknown SHORTS_RED ${red}`);
}
const FEATURES = /FEATURES = Object\.freeze\((\{[^)]*\})\)/.exec(readFileSync(join(EXT, "lib.js"), "utf8"))[1];
check(`(note) build ${process.env.SHORTS_NAIVE === "1" ? "NAIVE (bar read at the URL change, no freshness, no panel)" : process.env.SHORTS_OLD ? `RED: shorts.js + lib.js from ${process.env.SHORTS_OLD}` : "as shipped + test hooks"}; engine: late renders of the previous reel land after the next navigate-start${process.env.SHORTS_RED ? `, RED without: ${process.env.SHORTS_RED}` : ""}; flags ${FEATURES}`, true);
if (!/shortsSkip: true/.test(FEATURES)) {
  check("shortsSkip is off in this build: shorts.js returns before creating anything (flags-off covers the rest)", true);
  process.exit(0);
}

const SHOTS = join(OUT, "v0.2.0");
const L_HEALTH_WAIT = 7500;
mkdirSync(SHOTS, { recursive: true });
const ctx = await launch({ name: "shorts-fixture", ext: EXT, width: 1280, height: 800, colorScheme: "light" });
await closeWelcome(ctx);
const msg = messagesFor("en");
const LIST = { v: 1, channels: [{ handle: "@farm", name: "Farm" }, { handle: "@spam", name: "Spam" }, { name: "Only A Name" }, { id: "UCaaaaaaaaaaaaaaaaaaaaaa" }].map((c) => ({ ...c, added: 1, source: "card" })), words: ["farm", "okay"] };
await setList(ctx, LIST);
const page = ctx.context.pages()[0] || (await ctx.context.newPage());
const tabId = async () => {
  await page.bringToFront();
  return ctx.worker.evaluate(() => chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => t?.id));
};
const health = async (tab) => {
  const { health: h = {} } = await ctx.worker.evaluate(() => chrome.storage.session.get("health"));
  return { entry: h[tab] || null, badge: await ctx.worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tab) };
};
const shoo = () =>
  page.evaluate(() => {
    document.dispatchEvent(new CustomEvent("shoo:stats"));
    return JSON.parse(document.documentElement.getAttribute("data-shoo-shorts") || "null");
  });
const eng = () => page.evaluate(() => ({ i: __eng.i, id: __eng.reels[__eng.i]?.id, clicks: __eng.clicks, media: __eng.media, scrolls: __eng.scrolls + scrollY, log: __eng.log, path: location.pathname, notices: window.__notices || [] }));
const shooClicks = (e) => e.clicks.filter((c) => !c.trusted && c.dir === "down").map((c) => c.id);
const watchNotices = () =>
  page.evaluate(() => {
    const seen = (window.__notices = []);
    new MutationObserver(() => {
      const t = document.querySelector(".shoo-toast");
      if (!t) return;
      const sig = `${t.dataset.kind}|${t.textContent}|${t.classList.contains("shoo-on")}`;
      if (seen.at(-1)?.sig !== sig) seen.push({ sig, kind: t.dataset.kind, text: t.textContent, on: t.classList.contains("shoo-on"), live: t.getAttribute("aria-live"), role: t.getAttribute("role"), at: performance.now() });
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "data-kind"] });
  });
const user = (dir = 1) => page.evaluate((d) => __eng.go(__eng.i + d, "user"), dir);
const storageSnap = () => ctx.worker.evaluate(() => chrome.storage.local.get(null).then((o) => JSON.stringify(o)));

async function open(url, doc, { after } = {}) {
  await serve(ctx.context, url, shortsDoc(doc));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await watchNotices();
  if (after) await page.evaluate(after);
}

async function drive(last, { dwell = 2000, max = 90000 } = {}) {
  const t0 = Date.now();
  let at = null;
  let since = Date.now();
  let asked = false;
  while (Date.now() - t0 < max) {
    const e = await eng();
    if (e.i !== at) {
      at = e.i;
      since = Date.now();
      asked = false;
    }
    if (!asked && e.i >= 0 && Date.now() - since >= dwell) {
      if (e.i >= last) return e;
      await user(1);
      asked = true;
    }
    await sleep(100);
  }
  return eng();
}

const onScreen = (e) => {
  const out = [];
  const clicks = e.clicks.filter((c) => !c.trusted && c.dir === "down");
  for (const c of clicks) {
    const arrived = [...e.log].reverse().find((l) => l.id === c.id && l.at <= c.at);
    if (arrived) out.push(Math.round(c.at - arrived.at));
  }
  return out;
};
const timings = [];
const media = { pause: 0, volumechange: 0, ratechange: 0, seeking: 0 };
let scrolls = 0;
const tally = (e) => {
  for (const k of Object.keys(media)) media[k] += e.media[k];
  scrolls += e.scrolls;
};
const R = (tag, list) => list.map(([h, extra = {}], i) => ({ id: reelId(tag, i + 1), ...(h ? { handle: h } : {}), ...extra }));
const before = await storageSnap();

{
  const reels = R("N", [["@farm"]]);
  const nest = {};
  for (const snap of ["normal", "ad", "afterAd", "carousel"]) {
    await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, snapshot: snap });
    nest[snap] = await page.evaluate(() => ({ bar: document.querySelectorAll("ytd-shorts #reel-overlay-container yt-reel-channel-bar-view-model a[href]").length, ads: document.querySelectorAll("ytd-shorts #reel-overlay-container :is(ytd-ad-slot-renderer, reels-ad-metadata-view-model, ad-badge-view-model)").length, panel: document.querySelectorAll("ytd-shorts ytd-video-description-header-renderer #channel-info a[href]").length, next: document.querySelectorAll("ytd-shorts #navigation-button-down button").length }));
  }
  check("fixture nesting as measured live (the HTML parser hoists #experiment-overlay and #ads-overlay out of the reel when it re-reads the saved outerHTML; the engine puts them back): bar and ad tags inside #reel-overlay-container", nest.normal.bar === 1 && nest.afterAd.bar === 1 && nest.carousel.bar === 1 && nest.ad.bar === 0 && nest.ad.ads >= 3 && nest.normal.ads === 0 && nest.normal.panel === 1 && Object.values(nest).every((n) => n.next === 1), nest);
}

{
  const reels = R("A", [["@farm"], ["@farm"], ["@ok"], ["@ok"], ["@spam"], ["@ok"], ["@farm"], ["@ok"]]);
  await open("https://www.youtube.com/shorts/", { reels, opt: { barMs: 1000 } }, { after: () => __eng.arrive("bare") });
  const e = await drive(reels.length - 1);
  tally(e);
  const clicks = shooClicks(e);
  const ids = (...n) => n.map((k) => reels[k - 1].id);
  check("S1-15: YouTube picked the first reel (bare /shorts, full load): a listed one is skipped", clicks.includes(reels[0].id), clicks);
  check("stale-bar test: the reel after a skip still shows the listed channel's bar for 1 s (cow); Shoo doesn't skip that innocent reel or the next same-channel one (S1-10)", !clicks.includes(reels[2].id) && !clicks.includes(reels[3].id), clicks);
  check("S1-01/S1-09/S1-10: Next pressed exactly on the listed reels, once each: farm, farm (same channel in a row, judged by its own new bar), spam, farm", JSON.stringify(clicks) === JSON.stringify(ids(1, 2, 5, 7)), { clicks, want: ids(1, 2, 5, 7) });
  const n = e.notices.filter((x) => x.on);
  check("S1-01: the first notice of the visit names Shoo and the channel and says how to watch it", n[0]?.text === msg("shortSkippedFirst", "@farm") && n[0]?.role === "status" && n[0]?.live === "polite", n[0]);
  check("S1-02: later skips in the visit get the short notice", n.slice(1).map((x) => x.text).join("|") === [msg("shortSkippedShort", "@farm"), msg("shortSkippedShort", "@spam"), msg("shortSkippedShort", "@farm")].join("|"), n.map((x) => x.text));
  const s = await shoo();
  const known = s.log.filter((l) => l.act);
  const truth = Object.fromEntries(reels.map((r) => [r.id, r.handle]));
  check("rule P decided each reel's own channel (0 wrong of all decided)", known.length >= reels.length - 1 && known.every((l) => !l.ch || l.ch === truth[l.id]), known);
  timings.push(...known.map((l) => ({ scenario: "A cow", via: l.via, ms: l.ms })));
  check("(note) A: on-screen time of skipped reels, URL change → Next click (ms)", true, onScreen(e));
  const cs = await page.evaluate(() => {
    document.dispatchEvent(new CustomEvent("shoo:stats"));
    return JSON.parse(document.documentElement.getAttribute("data-shoo-stats") || "null");
  });
  check("(note) S1-26: content.js own time over the 8-reel walk (its churn on /shorts/ is lane C1's file)", true, cs && { ms: +cs.ms.toFixed(1), calls: cs.calls, shortsJsMs: +s.ms.toFixed(1), shortsJsCalls: s.calls });
}

{
  const reels = R("B", [["@farm"], ["@farm"], ["@ok"], ["@spam"], ["@ok"]]).map((r) => ({ ...r, opt: { panel: false } }));
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 1000 } }, { after: () => __eng.dropPanel() });
  const e = await drive(reels.length - 1);
  tally(e);
  const clicks = shooClicks(e);
  check("S1-14: the Short opened by URL plays even though it is listed", !clicks.includes(reels[0].id), clicks);
  check("stale-bar test, bar only (no panel): after a skip, the next innocent reel still shows the listed channel's old bar for 1 s; no second skip", !clicks.includes(reels[2].id), clicks);
  check("bar path: skips exactly the listed reels judged by a new bar node (farm after farm, spam)", JSON.stringify(clicks) === JSON.stringify([reels[1].id, reels[3].id]), { clicks });
  const s = await shoo();
  timings.push(...s.log.filter((l) => l.act).map((l) => ({ scenario: "B bar only", via: l.via, ms: l.ms })));
  check("(note) B: on-screen time of skipped reels (bar path, cow 1 s)", true, onScreen(e));
}

{
  const reels = [
    { id: reelId("C", 1), handle: "@farm" },
    { id: reelId("C", 2), ad: true, swap: "ad" },
    { id: reelId("C", 3), handle: "@farm", swap: "afterAd", linger: 300 },
    { id: reelId("C", 4), handle: "@ok" },
  ];
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 30 } });
  let e = await drive(3);
  for (const d of [-1, -1, -1, 1, 1, 1]) {
    await user(d);
    await sleep(2200);
  }
  e = await eng();
  tally(e);
  const clicks = shooClicks(e);
  check("S1-12: the real ad snapshot (no channel bar, ad tags): never a click", !clicks.includes(reels[1].id), clicks);
  check("S1-13: the reel after an ad with ad tags lingering 300 ms: skipped once, only after its own channel was proven", JSON.stringify(clicks) === JSON.stringify([reels[2].id]), clicks);
  check("S1-11/G2: going back up and down again over seen reels (listed, ad, opened): no click", e.log.filter((l) => l.how === "user").length >= 7 && clicks.length === 1, { moves: e.log.map((l) => `${l.how}:${l.id}`) });
}

{
  const reels = R("D", [["@farm"], ["@farm"], ["@farm"], ["@farm"], ["@farm"], ["@ok"], ["@farm"], ["@ok"]]);
  await open("https://www.youtube.com/shorts/", { reels, opt: { barMs: 30 } }, { after: () => __eng.arrive("bare") });
  const e = await drive(reels.length - 1);
  tally(e);
  const clicks = shooClicks(e);
  const want = [1, 2, 3, 7].map((k) => reels[k - 1].id);
  check("S1-18/S1-19: three skips in a row, the 4th and 5th listed reels play, an unlisted reel resumes skipping", JSON.stringify(clicks) === JSON.stringify(want), { clicks, want });
  const stop = e.notices.find((x) => x.on && x.kind === "stopped");
  check("S1-18: the stop notice says Shoo stopped and when skipping resumes", stop?.text === msg("shortsStopped"), stop);
  timings.push(...(await shoo()).log.filter((l) => l.act).map((l) => ({ scenario: "D plain", via: l.via, ms: l.ms })));
  check("(note) D: on-screen time of skipped reels (plain variant, bar 30 ms)", true, onScreen(e));
}

{
  const tab = await tabId();
  const reels = [...Array.from({ length: 10 }, (_, i) => ({ id: reelId("E", i + 1), ...(i === 2 ? { ad: true, swap: "ad" } : { missing: true }) })), { id: reelId("E", 11), handle: "@ok", swap: "normal" }, { id: reelId("E", 12), handle: "@ok" }];
  await open("https://www.youtube.com/shorts/", { reels, opt: { barMs: 30 } }, { after: () => __eng.arrive("bare") });
  const states = [];
  let shown = -1;
  let popupBang = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const e = await eng();
    if (e.i !== shown && e.i >= 0) {
      shown = e.i;
      await sleep(2000);
      states.push({ i: e.i, ...(await health(tab)) });
      if (e.i === 6 && states.at(-1).badge === "!") {
        popupBang = await (async () => {
          const p = await openRealPopup(ctx, page);
          const r = await p.eval(() => ({ text: document.querySelector("#health p")?.textContent, hidden: document.getElementById("health").hidden, href: document.getElementById("reportHere")?.href || "" }));
          await p.close();
          return r;
        })().catch((err) => ({ err: String(err) }));
      }
      if (e.i >= reels.length - 1) break;
      await user(1);
    }
    await sleep(100);
  }
  const e = await eng();
  tally(e);
  check("S1-03: channel data missing on 10 reels in a row: 0 clicks", shooClicks(e).length === 0, shooClicks(e));
  const at = (i) => states.find((s) => s.i === i);
  check("H1-02: four misses and an ad among the first five reels: no '!'", [0, 1, 2, 3, 4].every((i) => at(i)?.badge !== "!"), states.slice(0, 5).map((s) => s.badge));
  check("H1-01: the 5th non-ad reel in a row with no channel raises '!' for the shorts surface, and it stays up on the following misses", [5, 6, 7, 8, 9].every((i) => at(i)?.badge === "!" && JSON.stringify(at(i)?.entry?.missing) === '["shorts"]'), states.map((s) => `${s.i}:${s.badge}:${JSON.stringify(s.entry?.missing ?? null)}`));
  check("H1-08: the popup names the Shorts feed and the report link carries page and surface 'shorts'", popupBang && !popupBang.hidden && popupBang.text === msg("popupBroken", msg("surfaceShorts")) && /entry\.820481797=shorts/.test(popupBang.href) && /entry\.593235433=shorts/.test(popupBang.href), popupBang);
  check("H1-03: the next good read clears '!' (and it stays clear)", [10, 11].every((i) => at(i) && at(i).badge !== "!" && (!at(i).entry || at(i).entry.missing.length === 0)), states.slice(-2));
}

{
  const reels = R("Y", [["@farm"], ["@ok", { opt: { panelMs: 300 } }], ["@ok"]]);
  await open("https://www.youtube.com/?shoo=flick", { reels, start: "home", opt: { barMs: 1000, late: true } });
  await page.click('#spa-start a[data-how="guide"]');
  await until(() => eng().then((e) => e.i), (i) => i === 0, 3000, 20);
  await sleep(250);
  await user(1);
  await sleep(3500);
  const e = await eng();
  tally(e);
  check("review #2: a fast flick off the arrival reel (@farm, listed, not yet judged); its late panel (700 ms) and bar (1000 ms) land after the next reel's navigate-start: the next reel (@ok) is not skipped", shooClicks(e).length === 0 && e.i === 1, { clicks: shooClicks(e), at: e.id, log: (await shoo()).log.slice(-4) });
}

{
  const reels = R("P", [["@ok"], ["@farm"], ["@ok"], ["@ok"]]);
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 30 } });
  await sleep(1500);
  await page.evaluate(() => {
    __eng.reels[1].after = () => setTimeout(() => __eng.go(2, "user"), 40);
  });
  await user(1);
  await sleep(2500);
  const e = await eng();
  tally(e);
  check("review #3: the user moves on 40 ms after Shoo judged a listed reel (before the 50 ms press): no Next on top, one jump only", shooClicks(e).length === 0 && e.id === reels[2].id, { clicks: shooClicks(e), at: e.id });
}

{
  const reels = R("Q", [["@ok"], ["@farm", { opt: { panel: false } }], ["@ok"]]);
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 1000 } });
  await sleep(1500);
  await user(1);
  await sleep(400);
  await user(1);
  await sleep(1800);
  await user(-1);
  await sleep(2500);
  const e = await eng();
  tally(e);
  check("review #4: a listed reel left before it was judged, then reached again by going back up: never skipped", shooClicks(e).length === 0 && e.id === reels[1].id, { clicks: shooClicks(e), at: e.id, moves: e.log.map((l) => `${l.how}:${l.id.slice(0, 2)}`) });
}

{
  const reels = R("K0", [[null], ["@farm"], ["@spam"], ["@ok"]]).map((r, i) => (i === 0 ? { id: r.id, missing: true } : r));
  await open("https://www.youtube.com/@farm/shorts?shoo=k0", { reels, start: "channel", opt: { barMs: 30 } });
  await page.click('#spa-start a[data-how="link"]');
  const e = await drive(reels.length - 1);
  tally(e);
  check("review #6: opened from @farm's channel page and the first reel's channel never read: @farm is still spared, @spam is skipped", JSON.stringify(shooClicks(e)) === JSON.stringify([reels[2].id]), { clicks: shooClicks(e) });
}

{
  const tab = await tabId();
  const reels = R("S", [["@ok"], ["@ok"], ["@ok"], ["@ok"], ["@ok"], ["@ok"], ["@ok"]]).map((r, i) => (i ? { ...r, opt: { urlMs: 3500 } } : r));
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 1000 } });
  await sleep(1500);
  for (let i = 1; i < reels.length; i++) {
    await user(1);
    await sleep(3500 + 2000);
  }
  const h = await health(tab);
  const s = await shoo();
  const judged = s.log.filter((l) => l.act);
  check("review #9: navigations slower than 3 s (same channel, panel unchanged): reels are still judged by their new bar and no false '!'", h.badge !== "!" && judged.filter((l) => l.via === "bar").length >= 5, { badge: h.badge, judged: judged.map((l) => `${l.via}:${l.why}`) });
}

{
  const reels = R("G4", [["@farm"], ["@farm"], ["@farm"], ["@farm"], ["@farm"], ["@ok"]]);
  await open("https://www.youtube.com/shorts/", { reels, opt: { barMs: 30 } }, { after: () => __eng.arrive("bare") });
  await drive(3);
  await page.click("ytd-mini-guide-renderer a#guide-shorts");
  const e = await drive(5);
  tally(e);
  const n = e.notices.filter((x) => x.on);
  check("F5: after the stop, opening Shorts again from the guide starts a new visit: the next listed reel is skipped with the full notice", JSON.stringify(shooClicks(e)) === JSON.stringify([1, 2, 3, 5].map((k) => reels[k - 1].id)) && n.at(-1)?.kind === "first", { clicks: shooClicks(e), notices: n.map((x) => x.kind) });
}

{
  const reels = R("R", [["@ok"]]);
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels });
  await sleep(1200);
  const live = await page.evaluate(() => [...document.querySelectorAll(".shoo-toast")].map((t) => ({ role: t.getAttribute("role"), live: t.getAttribute("aria-live"), text: t.textContent, on: t.classList.contains("shoo-on") })));
  check("F6: the empty live region exists from the start of the visit, before any notice", live.length === 1 && live[0].live === "polite" && live[0].role === "status" && live[0].text === "" && !live[0].on, live);
}

{
  const tab = await tabId();
  const reels = Array.from({ length: 7 }, (_, i) => ({ id: reelId("W", i + 1), missing: true }));
  await open("https://www.youtube.com/shorts/", { reels, opt: { barMs: 30 } });
  const cdp = await ctx.context.newCDPSession(page);
  const contexts = [];
  cdp.on("Runtime.executionContextCreated", (ev) => contexts.push(ev.context));
  await cdp.send("Runtime.enable");
  await sleep(200);
  const iso = contexts.filter((c) => c.auxData?.type === "isolated" && String(c.name).startsWith("Shoo for YouTube")).pop();
  const inShoo = (expression) => cdp.send("Runtime.evaluate", { contextId: iso.id, expression, returnByValue: true }).then((r) => r.result?.value);
  await inShoo('Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); true');
  await page.evaluate(() => __eng.arrive("bare"));
  await sleep(2300);
  for (let i = 1; i < 6; i++) {
    await user(1);
    await sleep(2000);
  }
  const raised = await health(tab);
  await inShoo("delete document.hidden; true");
  await sleep(L_HEALTH_WAIT);
  const after = await health(tab);
  await cdp.send("Runtime.disable").catch(() => {});
  check("H1: a shorts '!' survives content.js's health tick on /shorts/ (content.js's first tick runs after the '!', no reel change in between)", Boolean(iso) && raised.badge === "!" && after.badge === "!" && JSON.stringify(after.entry?.missing) === '["shorts"]', { raised, after });
}

{
  const tab = await tabId();
  const reels = R("X", [["@ok"], ["@ok"]]);
  const stripped = Array.from({ length: 8 }, (_, i) => searchCard({ vid: `x${String(i).padStart(10, "0")}`, title: `Video ${i}`, handle: `@chan${i}`, name: `Chan ${i}`, linkless: true, noName: true }));
  const pre = `<ytd-search><ytd-two-column-search-results-renderer><div id="primary"><ytd-section-list-renderer><div id="contents"><ytd-item-section-renderer><div id="contents">${stripped.join("")}</div></ytd-item-section-renderer></div></ytd-section-list-renderer></div></ytd-two-column-search-results-renderer></ytd-search>`;
  await open("https://www.youtube.com/results?search_query=shoo-stale-bang", { reels, start: "results", pre, opt: { barMs: 30 } });
  const up = await until(() => health(tab), (h) => h.badge === "!" && h.entry?.page === "search", 30000, 500);
  await page.click('#spa-start a[data-how="link"]');
  await sleep(2500);
  const onShorts = await health(tab);
  await sleep(L_HEALTH_WAIT);
  const later = await health(tab);
  check("H1: a search '!' left from the page before is cleared when Shorts opens in the same tab (shorts.js reports its own state at the start of a visit; content.js no longer reports on /shorts/)", up.ok && onShorts.badge !== "!" && later.badge !== "!" && later.entry?.page === "shorts" && later.entry?.missing?.length === 0, { up: up.value, onShorts, later });
}

{
  const reels = [
    { id: reelId("F", 1), handle: "@ok" },
    { id: reelId("F", 2), handle: "@farm" },
    { id: reelId("F", 3), handle: "@ok" },
    { id: reelId("F", 4), handle: "@farm", opt: { panel: false } },
    { id: reelId("F", 5), handle: "@farm", opt: { panel: false } },
  ];
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 1000 } });
  await sleep(1500);
  await page.evaluate(() => {
    __eng.reels[1].after = () => setTimeout(() => __eng.jump(2), 30);
  });
  await user(1);
  await sleep(2500);
  let e = await eng();
  check("S1-04: a reel judged listed, the URL moves on 30 ms later (before the 50 ms fire): no click", !shooClicks(e).includes(reels[1].id), { clicks: shooClicks(e), path: e.path });
  await sleep(1500);
  await user(1);
  await sleep(600);
  await setList(ctx, { ...LIST, channels: LIST.channels.filter((c) => c.handle !== "@farm") });
  await sleep(2000);
  e = await eng();
  check("S1-05: a listed reel whose channel is removed from the list before the click fires: no click", !shooClicks(e).includes(reels[3].id), shooClicks(e));
  await setList(ctx, LIST);
  await sleep(300);
  await page.evaluate(() => {
    __eng.opt.deadNext = true;
  });
  await user(1);
  await sleep(5000);
  e = await eng();
  tally(e);
  const f5 = e.clicks.filter((c) => !c.trusted && c.id === reels[4].id).length;
  check("S1-08: Next doesn't advance: one click, no retry, no scroll within 5 s", f5 === 1 && e.path === `/shorts/${reels[4].id}`, { f5, path: e.path, scrolls: e.scrolls, log: (await shoo()).log.slice(-6) });
}

for (const [start, url, how, reels, want, label] of [
  ["results", "https://www.youtube.com/results?search_query=shoo-shorts-link", "link", R("G", [["@farm"], ["@farm"], ["@ok"]]), [2], "S1-14: opened from a link (SPA): that Short plays, the next listed reel is skipped"],
  ["home", "https://www.youtube.com/?shoo=guide", "guide", R("H", [["@farm"], ["@ok"]]), [1], "S1-15: arrived by the Shorts guide entry (SPA): YouTube's pick is skipped when listed"],
  ["channel", "https://www.youtube.com/@farm/shorts", "link", R("K", [["@farm"], ["@farm"], ["@spam"], ["@farm"], ["@ok"]]), [3], "S1-16: opened from @farm's own channel page: @farm is spared for the visit, @spam is not"],
]) {
  await open(url, { reels, start, opt: { barMs: 30 } });
  await page.click(`#spa-start a[data-how="${how}"]`);
  const e = await drive(reels.length - 1);
  tally(e);
  const clicks = shooClicks(e);
  const ids = want.map((k) => reels[k - 1].id);
  check(label, JSON.stringify(clicks) === JSON.stringify(ids), { clicks, want: ids });
}

{
  const reels = R("L", [["@ok"], ["@xnew"], ["@xnew"], ["@ok"]]);
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 30 } });
  await sleep(1500);
  await user(1);
  await sleep(1200);
  await setList(ctx, { ...LIST, channels: [...LIST.channels, { handle: "@xnew", added: 2, source: "page" }] });
  await sleep(2500);
  let e = await eng();
  const stayed = e.id === reels[1].id && !shooClicks(e).includes(reels[1].id);
  await user(1);
  e = await drive(3);
  tally(e);
  check("S1-17: adding the channel of the reel on screen doesn't skip it or navigate; the next reel of that channel is skipped", stayed && JSON.stringify(shooClicks(e)) === JSON.stringify([reels[2].id]), { stayed, clicks: shooClicks(e) });
  await setList(ctx, LIST);
  const yt = await page.evaluate(() => ["#navigation-button-up button", "#navigation-button-down button", "reel-action-bar-view-model", "like-button-view-model", "yt-reel-channel-bar-view-model"].map((s) => [s, Boolean(document.querySelector(`ytd-shorts ${s}`)?.checkVisibility())]));
  const marked = await page.evaluate(() => document.querySelectorAll("ytd-shorts [data-shoo-hide], ytd-shorts [data-shoo-slot], ytd-shorts .shoo-btn").length);
  check("S1-23: YouTube's Up/Down, action bar, Like and channel bar are present and visible; Shoo marks nothing inside ytd-shorts", yt.every(([, v]) => v) && marked === 0, { yt, marked });
  const tab = await tabId();
  const pop = await openRealPopup(ctx, page);
  const nothing = await pop.eval(() => Boolean(document.getElementById("nothing")));
  await pop.close();
  check("S1-29: on /shorts/ the popup doesn't say 'Nothing hidden on this page'", !nothing && tab !== undefined, { nothing });
  await page.evaluate(() => __eng.leave("/watch?v=shooLeave01"));
  await sleep(1500);
  const s = await shoo();
  const toast = await page.evaluate(() => document.querySelectorAll(".shoo-toast").length);
  check("S1-26: after /shorts/ → /watch, shorts.js observes nothing and its notice is gone", s.observing === null && toast === 0 && s.visit === null, { observing: s.observing, toast, visit: s.visit });
}

{
  await serve(ctx.context, "https://www.youtube.com/results?search_query=shoo-nothing", searchPage([searchCard({ vid: "n1aaaaaaaaa", title: "Calm", handle: "@calm", name: "Calm" })]));
  await page.goto("https://www.youtube.com/results?search_query=shoo-nothing", { waitUntil: "domcontentloaded" });
  await sleep(1500);
  const pop = await openRealPopup(ctx, page);
  const nothing = await pop.eval(() => Boolean(document.getElementById("nothing")));
  await pop.close();
  check("S1-29 control: on a search page with nothing hidden the popup still says so", nothing, { nothing });
}

const geo = [];
for (const [w, h, dark] of [[1280, 800, false], [1280, 800, true], [1000, 700, false], [700, 800, false], [700, 800, true]]) {
  await page.setViewportSize({ width: w, height: h });
  const reels = R("N", [["@farm"]]);
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, dark });
  await sleep(800);
  for (const kind of ["first", "short", "stopped"]) {
    await page.evaluate((k) => document.dispatchEvent(new CustomEvent("shoo:stats", { detail: `notice:${k}` })), kind);
    await sleep(400);
    const g = await page.evaluate(() => {
      const r = (s) => {
        const b = document.querySelector(s)?.getBoundingClientRect();
        return b ? { left: b.left, right: b.right, top: b.top, bottom: b.bottom } : null;
      };
      const t = document.querySelector(".shoo-toast");
      return { toast: r(".shoo-toast"), reel: r("ytd-shorts #reel-overlay-container"), up: r("#navigation-button-up"), down: r("#navigation-button-down"), guide: r("ytd-mini-guide-renderer"), inReel: t.classList.contains("shoo-in-reel"), text: t.textContent, lines: Math.round(t.getBoundingClientRect().height / 20) };
    });
    const hit = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    if (kind === "first") geo.push({ w, h, dark, kind: "first-text", inReel: g.inReel, ok: g.text === msg("shortSkippedFirst", "@shoodemo") });
    const ok = g.inReel ? g.toast.left >= g.reel.left && g.toast.right <= g.reel.right && g.toast.top >= g.reel.top + 52 && !hit(g.toast, g.up) && !hit(g.toast, g.down) : !hit(g.toast, g.reel) && !hit(g.toast, g.up) && !hit(g.toast, g.down) && !hit(g.toast, g.guide);
    geo.push({ w, h, dark, kind, ok, inReel: g.inReel, toast: g.toast });
    const file = join(SHOTS, `s1-${kind}-${w}x${h}-${dark ? "dark" : "light"}.png`);
    await page.screenshot({ path: file });
  }
}
check("S1-30: notices sit on the free side at 1280 and 1000 px wide and never cover the reel, its actions, Up/Down or the guide; at 700 px a pill over the picture under the top controls", geo.every((g) => g.ok) && geo.filter((g) => g.w >= 1000).every((g) => !g.inReel) && geo.filter((g) => g.w === 700).every((g) => g.inReel), geo.filter((g) => !g.ok || (g.w >= 1000) === g.inReel));
{
  const lgeo = [];
  for (const loc of ["ru", "de"]) {
    const M = messagesFor(loc);
    for (const [w, h] of [[1000, 700], [700, 800]]) {
      for (const dark of [false, true]) {
        await page.setViewportSize({ width: w, height: h });
        const reels = R("T", [["@farm"]]);
        await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, dark });
        await sleep(600);
        for (const kind of ["first", "short", "stopped"]) {
          await page.evaluate((k) => document.dispatchEvent(new CustomEvent("shoo:stats", { detail: `notice:${k}` })), kind);
          await sleep(300);
          const text = kind === "stopped" ? M("shortsStopped") : M(kind === "first" ? "shortSkippedFirst" : "shortSkippedShort", "\uE000");
          const g = await page.evaluate((txt) => {
            const span = document.querySelector(".shoo-toast span");
            const [before, after = ""] = txt.split("\uE000");
            const b = document.createElement("b");
            b.textContent = "@shoodemo";
            if (txt.includes("\uE000")) span.replaceChildren(before, b, after);
            else span.replaceChildren(before);
            const r = (s) => {
              const x = document.querySelector(s)?.getBoundingClientRect();
              return x && x.width ? { left: x.left, right: x.right, top: x.top, bottom: x.bottom } : null;
            };
            const t = document.querySelector(".shoo-toast");
            return { toast: r(".shoo-toast"), reel: r("ytd-shorts #reel-overlay-container"), up: r("#navigation-button-up"), down: r("#navigation-button-down"), guide: r("ytd-mini-guide-renderer"), inReel: t.classList.contains("shoo-in-reel"), clipped: span.scrollWidth > span.clientWidth + 1 && !t.classList.contains("shoo-in-reel"), vw: innerWidth, vh: innerHeight };
          }, text);
          const hit = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          const inside = g.toast.left >= 0 && g.toast.right <= g.vw && g.toast.top >= 0 && g.toast.bottom <= g.vh;
          const ok = inside && !g.clipped && (g.inReel ? g.toast.left >= g.reel.left && g.toast.right <= g.reel.right && g.toast.bottom <= g.reel.bottom : !hit(g.toast, g.reel) && !hit(g.toast, g.up) && !hit(g.toast, g.down) && !hit(g.toast, g.guide));
          lgeo.push({ loc, w, h, dark, kind, ok, inReel: g.inReel, toast: g.toast });
          await page.screenshot({ path: join(SHOTS, `s1-${kind}-${w}x${h}-${loc}-${dark ? "dark" : "light"}.png`) });
        }
      }
    }
  }
  check("S2: ru and de notices (real strings in the toast Shoo placed; Chrome on macOS ignores --lang) fit on screen at 1000 and 700 px, light and dark, without covering the reel's controls", lgeo.every((x) => x.ok), lgeo.filter((x) => !x.ok).concat(lgeo.slice(0, 1)));
}

{
  const pgeo = [];
  for (const [w, h, mode] of [[1000, 700, "panel-over"], [1280, 800, "panel-side"]]) {
    await page.setViewportSize({ width: w, height: h });
    const reels = R("U", [["@farm"]]);
    await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels });
    await page.evaluate((m) => {
      document.documentElement.classList.add(m);
      document.querySelector('ytd-shorts ytd-engagement-panel-section-list-renderer#engagement-panel-comments-section, ytd-shorts ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]').setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
    }, mode);
    await sleep(800);
    for (const kind of ["first", "short", "stopped"]) {
      await page.evaluate((k) => document.dispatchEvent(new CustomEvent("shoo:stats", { detail: `notice:${k}` })), kind);
      await sleep(400);
      const g = await page.evaluate(() => {
        const r = (s) => {
          const b = document.querySelector(s)?.getBoundingClientRect();
          return b && b.width ? { left: b.left, right: b.right, top: b.top, bottom: b.bottom } : null;
        };
        const t = document.querySelector(".shoo-toast");
        return { toast: t?.classList.contains("shoo-on") ? r(".shoo-toast") : null, panel: r('ytd-shorts ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]'), reel: r("ytd-shorts #reel-overlay-container"), up: r("#navigation-button-up"), down: r("#navigation-button-down") };
      });
      const hit = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      pgeo.push({ w, mode, kind, ok: Boolean(g.toast && g.panel) && !hit(g.toast, g.panel) && !hit(g.toast, g.up) && !hit(g.toast, g.down), g });
      await page.screenshot({ path: join(SHOTS, `s1-${kind}-${w}x${h}-${mode}-light.png`) });
    }
  }
  check("F3: with the Shorts comments panel open (over the reel at 1000 px as measured live, beside it at 1280 px), every notice is shown and never covers the panel or Up/Down", pgeo.every((x) => x.ok), pgeo.filter((x) => !x.ok).concat(pgeo.slice(0, 1)));
}

check("(note) S1-7/S1-30 screenshots", true, `${SHOTS}/s1-{first,short,stopped}-{1280x800,1000x700,700x800}-{light,dark}.png`);

await page.setViewportSize({ width: 1280, height: 800 });
{
  const reels = R("P", [["@farm"]]);
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels });
  await sleep(600);
  const life = {};
  for (const kind of ["short", "first", "stopped"]) {
    await page.evaluate((k) => document.dispatchEvent(new CustomEvent("shoo:stats", { detail: `notice:${k}` })), kind);
    const t0 = Date.now();
    await until(() => page.evaluate(() => document.querySelector(".shoo-toast")?.classList.contains("shoo-on")), (v) => !v, 12000, 100);
    life[kind] = Date.now() - t0;
    await sleep(300);
  }
  check("S1-30: the notices stay 4 s (short), 6 s (first), 8 s (stopped)", Math.abs(life.short - 4000) < 600 && Math.abs(life.first - 6000) < 600 && Math.abs(life.stopped - 8000) < 600, life);
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("shoo:stats", { detail: "notice:short" })));
  await sleep(300);
  const box = await page.evaluate(() => {
    const r = document.querySelector(".shoo-toast").getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  await sleep(5500);
  const held = await page.evaluate(() => document.querySelector(".shoo-toast").classList.contains("shoo-on"));
  await page.mouse.move(5, 5);
  const gone = await until(() => page.evaluate(() => document.querySelector(".shoo-toast").classList.contains("shoo-on")), (v) => !v, 4000, 100);
  check("S1-30: hovering the side notice keeps it; it leaves after the pointer does", held && gone.ok, { held, goneAfterMs: gone.ms });
}

check("S1-22: Shoo caused no pause, volumechange, ratechange or seeking on the fixture <video>, and no scroll", Object.values(media).every((n) => n === 0) && scrolls === 0, { media, scrolls });
const after = await storageSnap();
check("S1-25: no storage writes by shorts.js (local storage equals the list the test set)", after === before && before.includes("@farm"), { before: before.slice(0, 120), after: after.slice(0, 120) });
const byVia = (v) => timings.filter((x) => x.via === v).map((x) => x.ms).sort((a, b) => a - b);
const stat = (xs) => (xs.length ? { n: xs.length, median: xs[Math.floor(xs.length / 2)], max: xs.at(-1) } : null);
check("(note) decision delay after the URL change, by source (ms)", true, { panel: stat(byVia("panel")), bar: stat(byVia("bar")), none: stat(byVia("none")) });

// S2 (0.3.0): ⊘ button on Shorts reel + Undo + popup "Skipped here".
{
  const reels = R("S2", [["@freshshort"], ["@ok"], [null, { opt: { ad: true } }]]);
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 30 } });
  const hasBtn = await until(() => page.evaluate(() => Boolean(document.querySelector(".shoo-short-btn"))), Boolean, 3000);
  check("S2-01: ⊘ button appears next to the channel link on a normal Short", hasBtn.ok);
  await page.click(".shoo-short-btn");
  const movedAndToast = await until(() => page.evaluate(() => ({
    undo: Boolean(document.querySelector(".shoo-toast.shoo-on .shoo-toast-undo")),
    path: location.pathname,
  })), (v) => v.undo && v.path.includes(reels[1].id), 4000);
  const afterBlock = await getList(ctx);
  const blocked = afterBlock.channels.some((c) => c.handle === "@freshshort");
  check("S2-02: clicking ⊘ on a Short adds the channel, skips to the next reel, and shows Undo toast", movedAndToast.ok && blocked, { ...movedAndToast.value, blocked });
  const pop = await openRealPopup(ctx, page);
  const popRows = await pop.eval(() => [...document.querySelectorAll("#shortsSkippedList .skip-row")].map((r) => r.textContent.trim()));
  check("S2-03: popup on /shorts/ lists the skipped channel in 'Skipped here'", popRows.some((r) => r.includes("@freshshort")), popRows);
  await pop.eval(() => document.querySelector("#shortsSkippedList button")?.click());
  await sleep(300);
  await pop.close();
  const afterUnhide = await getList(ctx);
  check("S2-04: clicking 'Stop hiding' in popup's 'Skipped here' removes the channel from the list", !afterUnhide.channels.some((c) => c.handle === "@freshshort"), afterUnhide.channels.map((c) => c.handle));
  await user(1);
  await sleep(800);
  const adBtn = await page.evaluate(() => Boolean(document.querySelector(".shoo-short-btn")));
  check("S2-05: ⊘ button does not appear on an ad Short", !adBtn, { adBtn });
}

{
  const reels = R("V", [["@ok"], ["@farm", { opt: { panel: false } }], ["@ok"]]);
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 1000 } });
  await sleep(1500);
  const cdp = await ctx.context.newCDPSession(page);
  const contexts = [];
  cdp.on("Runtime.executionContextCreated", (ev) => contexts.push(ev.context));
  await cdp.send("Runtime.enable");
  await sleep(300);
  const iso = contexts.filter((c) => c.auxData?.type === "isolated" && String(c.name).startsWith("Shoo for YouTube")).pop();
  const inShoo = (expression) => cdp.send("Runtime.evaluate", { contextId: iso.id, expression, returnByValue: true }).then((r) => r.result?.value);
  await user(1);
  await sleep(300);
  await inShoo('Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.hidden');
  await sleep(2500);
  const hiddenClicks = (await eng()).clicks.filter((c) => !c.trusted).length;
  await inShoo('delete document.hidden; delete document.visibilityState; document.hidden');
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const back = await until(async () => shooClicks(await eng()), (c) => c.length > 0, 3000);
  await cdp.send("Runtime.disable").catch(() => {});
  check("S1-07: the reel is judged listed at 1 s while the tab is hidden (document.hidden in Shoo's world): no click; one click when the tab shows again", Boolean(iso) && hiddenClicks === 0 && JSON.stringify(back.value) === JSON.stringify([reels[1].id]), { iso: Boolean(iso), hiddenClicks, after: back.value });
}

{
  const reels = R("Z", [["@ok"], ["@farm"]]).map((r) => ({ ...r, opt: { panel: false } }));
  await open(`https://www.youtube.com/shorts/${reels[0].id}`, { reels, opt: { barMs: 1000 } }, { after: () => __eng.dropPanel() });
  await sleep(1200);
  await user(1);
  await sleep(500);
  await ctx.worker.evaluate(() => chrome.runtime.reload()).catch(() => {});
  await sleep(2500);
  const e = await eng();
  check("S1-06: the extension reloads before the click fires: no click and no error", !shooClicks(e).includes(reels[1].id), shooClicks(e));
}
await finish(ctx, check);
