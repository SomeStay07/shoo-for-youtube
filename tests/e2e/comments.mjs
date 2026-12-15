import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, openRealPopup, ROOT } from "./harness.mjs";
import { serve, watchGridLockup } from "./fixtures.mjs";
import { observerCounts } from "./observer-counts.mjs";
import { expectedObservers } from "./flag-footprint.mjs";
import { flaggedBuild } from "./flag-build.mjs";

const BUILD_FLAGS = createRequire(import.meta.url)(join(ROOT, "lib.js")).FEATURES;
const WANT_ON_MO = expectedObservers({ ...BUILD_FLAGS, comments: true, commentButton: true }).MutationObserver;
const WANT_OFF_MO = expectedObservers({ ...BUILD_FLAGS, comments: false, commentButton: false }).MutationObserver;

const { check } = reporter("comments");
const SHOTS = join(ROOT, ".e2e-out/v0.2.0");
mkdirSync(SHOTS, { recursive: true });

const DATA = join(ROOT, "tests/e2e/data");
const REPLIES = readFileSync(join(DATA, "comments-3threads-replies-2026-12-09.html"), "utf8");
const COLLAPSED = readFileSync(join(DATA, "comments-3threads-collapsed-2026-12-09.html"), "utf8");

const STYLE = `<style>
html{font-size:10px}
body{margin:0;font-family:Roboto,Arial,sans-serif;background:#fff;color:#0f0f0f}
html[dark] body{background:#0f0f0f;color:#f1f1f1}
#columns{display:flex;gap:24px;padding:24px}
#primary{flex:1;min-width:0;max-width:1280px}
#secondary{width:402px;flex:none}
#player{height:120px;background:#333;color:#fff}
#owner{display:flex;align-items:center;gap:12px;margin:12px 0}
ytd-comments{display:block;margin-top:24px;font-size:1.4rem;line-height:2rem}
ytd-comment-thread-renderer{display:block;margin-bottom:16px}
#comment-container{display:block}
ytd-comment-view-model{display:block;position:relative}
#body{display:flex}
#author-thumbnail{flex:none;margin-right:16px}
#author-thumbnail-button{display:block;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:#bbb}
#main{flex:1;min-width:0;padding-right:40px}
#header{display:block}
#header-author{display:flex;flex-direction:row;align-items:center;min-height:20px;margin-bottom:2px}
#header-author h3{margin:0 4px 0 0;font-size:1.3rem;line-height:1.8rem;font-weight:500}
#header-author a{color:inherit;text-decoration:none}
#published-time-text{font-size:1.2rem;line-height:1.8rem;color:#606060}
#content-text{display:block}
ytd-comment-engagement-bar{display:block;height:32px}
#action-menu{position:absolute;top:0;right:0;width:40px;height:40px}
#action-menu button{width:40px;height:40px;border:0;border-radius:50%;background:transparent}
#replies{display:block;margin-left:56px}
yt-sub-thread{display:block}
[hidden]{display:none!important}
tp-yt-paper-tooltip{display:none}
ytd-comment-engagement-bar{overflow:hidden}
#simplebox{min-height:24px;border-bottom:1px solid #888;color:#0f0f0f;outline:none}
html[dark] #simplebox{color:#f1f1f1}
</style>`;

function owner(handle, name) {
  return `<ytd-watch-metadata><div id="top-row"><div id="owner"><ytd-video-owner-renderer><a href="/${handle}">av</a><ytd-channel-name><div id="text-container"><yt-formatted-string id="text"><a href="/${handle}">${name}</a></yt-formatted-string></div></ytd-channel-name></ytd-video-owner-renderer><div id="subscribe-button"><button>Subscribe</button></div></div></div></ytd-watch-metadata>`;
}

function watchWith({ threads, ownerHandle = "@shoo-owner", ownerName = "Video Owner", side = [], dark = false }) {
  return `<!doctype html><html lang="en"${dark ? " dark" : ""}><head><meta charset="utf-8">${STYLE}</head><body><ytd-app><ytd-page-manager><ytd-watch-flexy><div id="columns"><div id="primary"><div id="player">player</div>${owner(ownerHandle, ownerName)}<div id="below"><ytd-comments id="comments"><ytd-item-section-renderer id="sections"><div id="header"><div id="simplebox" contenteditable="true" role="textbox" aria-label="Add a comment"></div></div><div id="contents">${threads}</div></ytd-item-section-renderer></ytd-comments></div></div><div id="secondary"><div id="related">${side.join("\n")}</div></div></div></ytd-watch-flexy></ytd-page-manager></ytd-app></body></html>`;
}

const scan = (page) =>
  page.evaluate(() => {
    const T = "ytd-comment-thread-renderer";
    return [...document.querySelectorAll(`ytd-comments ${T}`)].map((t, i) => {
      t.dataset.qa ||= `t${i}`;
      let depth = 0;
      for (let p = t.parentElement?.closest(T); p; p = p.parentElement?.closest(T)) depth++;
      const c = t.querySelector(":scope > #comment-container");
      return {
        qa: t.dataset.qa,
        depth,
        parent: t.parentElement?.closest(T)?.dataset.qa || null,
        handle: c?.querySelector("#header-author a#author-text")?.getAttribute("href")?.slice(1) || null,
        mentions: [...(c?.querySelectorAll("#content-text a[href^='/channel/UC']") || [])].map((a) => a.getAttribute("href").split("/")[2]),
        shown: c ? c.checkVisibility() : null,
        hideThread: t.getAttribute("data-shoo-hide"),
        hideBox: c?.getAttribute("data-shoo-hide") ?? null,
        text: c?.querySelector("#content-text")?.textContent.trim().slice(0, 40) || "",
      };
    });
  });

const entry = (handle, extra = {}) => ({ handle, added: 1, source: "card", ...extra });
const listOf = (channels, words = []) => ({ v: 1, channels, words });
const same = (a, b) => { const k = (x) => JSON.stringify(x, (key, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => (p < q ? -1 : 1))) : v)); return k(a) === k(b); };
const visibleSet = (rows) => rows.filter((r) => r.shown).map((r) => r.qa);

const EXT_ON = flaggedBuild("comments-on-build", { comments: true, commentButton: true });
const EXT_OFF = flaggedBuild("comments-off-build", { comments: false, commentButton: false });

const ctx = await launch({ name: "comments", ext: EXT_ON, colorScheme: "light" });
await closeWelcome(ctx);
const page = ctx.context.pages()[0] || (await ctx.context.newPage());
const URL1 = "https://www.youtube.com/watch?v=shooCmtFix1";
const URL2 = "https://www.youtube.com/watch?v=shooCmtFix2";
const URL3 = "https://www.youtube.com/watch?v=shooCmtFix3";
const SHORTS = "https://www.youtube.com/shorts/shooCmtShrt";
const CHANNEL = "https://www.youtube.com/@slopfarm";

await setList(ctx, listOf([]));
await serve(ctx.context, URL1, watchWith({ threads: REPLIES }));
await page.goto(URL1, { waitUntil: "domcontentloaded" });
await sleep(1500);
const base = await scan(page);
const tops = base.filter((r) => r.depth === 0);
const L1 = base.find((r) => r.depth === 1 && base.some((x) => x.parent === r.qa && x.handle !== r.handle));
const L2 = base.find((r) => r.depth === 2 && base.filter((x) => x.handle === r.handle).length === 1);
const mention = base.find((r) => r.depth > 0 && r.mentions.length);
check("(note) fixture shape: 3 top-level threads, threaded replies 2+ levels deep, @mention links by UC in reply text", tops.length === 3 && Boolean(L1 && L2 && mention), { threads: base.length, depths: [...new Set(base.map((r) => r.depth))], L1: L1?.handle, L2: L2?.handle, mention: mention && { by: mention.handle, mentions: mention.mentions } });
check("C1-06 nothing listed: every comment untouched (no Shoo attribute, all shown)", base.every((r) => r.shown && !r.hideThread && !r.hideBox), base.filter((r) => !r.shown || r.hideThread || r.hideBox).map((r) => r.qa));

const t0 = tops.find((r) => base.some((x) => x.parent === r.qa));
await setList(ctx, listOf([entry(t0.handle)]));
let rows = (await until(() => scan(page), (s) => !s.find((r) => r.qa === t0.qa).shown, 3000)).value;
const t0kids = rows.filter((r) => r.qa !== t0.qa && base.find((b) => b.qa === r.qa) && (function under(q) { const x = rows.find((y) => y.qa === q); return x?.parent ? x.parent === t0.qa || under(x.parent) : false; })(r.qa));
check("C1-01 a listed author's top-level comment hides with its whole thread, replies included (no reload: list changed in storage)", rows.find((r) => r.qa === t0.qa).hideThread === "comment" && t0kids.length > 0 && t0kids.every((r) => !r.shown) && rows.filter((r) => r.depth === 0 && r.qa !== t0.qa).every((r) => r.shown), { thread: t0.qa, replies: t0kids.length });

await setList(ctx, listOf([entry(L1.handle)]));
rows = (await until(() => scan(page), (s) => !s.find((r) => r.qa === L1.qa).shown, 3000)).value;
const r1 = rows.find((r) => r.qa === L1.qa);
const parentOf1 = rows.find((r) => r.qa === L1.parent);
const sibs = rows.filter((r) => r.parent === L1.parent && r.qa !== L1.qa && r.handle !== L1.handle);
const under1 = rows.filter((r) => r.parent === L1.qa && r.handle !== L1.handle);
check("C1-02 a level-1 reply by a listed author: only its #comment-container hides; the comment above and sibling replies stay", r1.hideBox === "comment" && !r1.hideThread && !r1.shown && parentOf1.shown && sibs.every((r) => r.shown), { reply: L1.qa, parent: parentOf1.qa, siblings: sibs.length });
check("C1-04 replies by others under the listed author's reply stay visible", under1.length > 0 && under1.every((r) => r.shown), { under: under1.map((r) => [r.qa, r.shown]) });

await setList(ctx, listOf([entry(L2.handle)]));
rows = (await until(() => scan(page), (s) => !s.find((r) => r.qa === L2.qa).shown, 3000)).value;
check("C1-03 a level-2 reply by a listed author hides, and nothing else does", !rows.find((r) => r.qa === L2.qa).shown && rows.filter((r) => r.qa !== L2.qa).every((r) => r.shown), { reply: L2.qa });

const mentioned = mention.mentions[0];
await setList(ctx, listOf([{ id: mentioned, name: "Mentioned", added: 1, source: "import" }]));
await sleep(1200);
rows = await scan(page);
check("C1-05 a reply whose text @mentions a listed channel (a /channel/UC… link in the text) stays visible", rows.every((r) => r.shown), { listed: mentioned, by: mention.handle, hidden: rows.filter((r) => !r.shown).map((r) => r.qa) });

const someText = base.find((r) => r.depth === 0)?.text.split(/\s+/).find((w) => w.length >= 4) || "zzzz";
await setList(ctx, listOf([{ name: "Comment Name", added: 1, source: "import" }], [someText]));
await sleep(1200);
rows = await scan(page);
check("C1-07 a listed word inside a comment's text hides nothing (words never touch comments)", rows.every((r) => r.shown), { word: someText });

const dup = base.find((r) => base.filter((x) => x.handle === r.handle).length > 1);
await setList(ctx, listOf([entry(dup.handle)]));
rows = (await until(() => scan(page), (s) => s.filter((r) => r.handle === dup.handle).every((r) => !r.shown), 3000)).value;
check("a listed author with two replies: both hide", rows.filter((r) => r.handle === dup.handle).length === 2 && rows.filter((r) => r.handle === dup.handle).every((r) => !r.shown), { handle: dup.handle });

await setList(ctx, listOf([entry("@lateauthor")]));
await sleep(600);
const late = rows.find((r) => r.depth === 0 && r.qa !== t0.qa);
const lateHide = await page.evaluate((qa) => {
  const t = document.querySelector(`[data-qa="${qa}"]`);
  const a = t.querySelector(":scope > #comment-container #header-author a#author-text");
  a.removeAttribute("href");
  return new Promise((done) => {
    setTimeout(() => {
      const t1 = performance.now();
      a.setAttribute("href", "/@lateauthor");
      const tick = () => (t.hasAttribute("data-shoo-hide") ? done(Math.round(performance.now() - t1)) : performance.now() - t1 > 3000 ? done(null) : requestAnimationFrame(tick));
      tick();
    }, 300);
  });
}, late.qa);
check("C1.2 a late href on the author link (null → listed @handle) is picked up", lateHide !== null && lateHide <= 1000, { ms: lateHide });
const swapped = await page.evaluate((qa) => {
  const t = document.querySelector(`[data-qa="${qa}"]`);
  t.querySelector(":scope > #comment-container #header-author a#author-text").setAttribute("href", "/@someoneunlisted");
  return new Promise((done) => setTimeout(() => done(t.hasAttribute("data-shoo-hide")), 600));
}, late.qa);
check("C1.2 the author link changing to an unlisted author brings the comment back (re-used element)", swapped === false, { stillHidden: swapped });

await setList(ctx, listOf([entry("@fresh-troll"), entry("@fresh-replier")]));
await sleep(500);
const inserted = await page.evaluate(({ html }) => {
  const host = document.querySelector("ytd-comments #sections > #contents");
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const thread = tpl.content.querySelector("ytd-comment-thread-renderer");
  thread.dataset.qa = "fresh";
  thread.querySelector(":scope > #comment-container #header-author a#author-text").setAttribute("href", "/@fresh-troll");
  thread.querySelector(":scope > #comment-container #content-text").textContent = "🔥😂 fresh one ✓";
  const t1 = performance.now();
  host.prepend(thread);
  return new Promise((done) => {
    const tick = () => (thread.hasAttribute("data-shoo-hide") ? done(Math.round(performance.now() - t1)) : performance.now() - t1 > 3000 ? done(null) : requestAnimationFrame(tick));
    tick();
  });
}, { html: COLLAPSED.split("</ytd-comment-thread-renderer>")[0] + "</ytd-comment-thread-renderer>" });
check("C1-01 (render) a new top-level comment by a listed author (emoji in its text) hides within 1 s of insertion", inserted !== null && inserted <= 1000, { ms: inserted });

const repliesLater = await page.evaluate(() => {
  const target = document.querySelector('ytd-comments #sections > #contents > ytd-comment-thread-renderer:not([data-shoo-hide])');
  const replies = target.querySelector(":scope > #replies") || target.appendChild(document.createElement("div"));
  const src = document.querySelector("yt-sub-thread ytd-comment-thread-renderer");
  const sub = document.createElement("yt-sub-thread");
  const a = src.cloneNode(true);
  const b = src.cloneNode(true);
  for (const n of [a, b]) n.querySelector(":scope > #replies")?.remove();
  a.dataset.qa = "later-a";
  b.dataset.qa = "later-b";
  a.querySelector(":scope > #comment-container #header-author a#author-text").setAttribute("href", "/@fresh-replier");
  b.querySelector(":scope > #comment-container #header-author a#author-text").setAttribute("href", "/@someoneunlisted2");
  sub.append(a, b);
  const t1 = performance.now();
  replies.append(sub);
  return new Promise((done) => {
    const tick = () => {
      const ca = a.querySelector(":scope > #comment-container");
      if (ca.hasAttribute("data-shoo-hide")) return done({ ms: Math.round(performance.now() - t1), aShown: ca.checkVisibility(), bShown: b.querySelector(":scope > #comment-container").checkVisibility(), parentShown: target.checkVisibility() });
      if (performance.now() - t1 > 3000) return done(null);
      requestAnimationFrame(tick);
    };
    tick();
  });
});
check("C1-11 replies opened later ('N replies'): a listed author's reply in them hides; the others and the comment above stay", repliesLater && repliesLater.ms <= 1000 && !repliesLater.aShown && repliesLater.bShown && repliesLater.parentShown, repliesLater);

await setList(ctx, listOf([entry(t0.handle)]));
await until(() => scan(page), (s) => !s.find((r) => r.qa === t0.qa).shown, 3000);
const before = await getList(ctx);
const popup = await openRealPopup(ctx, page);
const pv = await popup.eval(() => document.getElementById("showHidden")?.textContent || null);
const hiddenNow = await page.evaluate(() => [...document.querySelectorAll("[data-shoo-hide]")].filter((b) => b.parentElement?.checkVisibility()).length);
check("C1-15 the popup's 'Show hidden on this page' count includes hidden comments", pv === ctx.msg("popupShowHidden", hiddenNow) && hiddenNow >= 1, { button: pv, hiddenNow });
await popup.eval(() => document.getElementById("showHidden").click());
const revealed = await until(
  () =>
    page.evaluate((qa) => {
      const t = document.querySelector(`[data-qa="${qa}"]`);
      const reason = t.querySelector(":scope > .shoo-reason");
      const first = t.querySelector(":scope > :not(.shoo-reason)");
      return { reveal: document.documentElement.hasAttribute("data-shoo-reveal"), shown: t.checkVisibility(), text: reason?.querySelector("span")?.textContent ?? null, button: reason?.querySelector("button")?.textContent ?? null, opacity: first ? Number(getComputedStyle(first).opacity) : null, above: reason ? reason.getBoundingClientRect().bottom <= first.getBoundingClientRect().top + 1 : null };
    }, t0.qa),
  (v) => v.reveal && v.shown && v.text !== null,
  3000,
);
await page.mouse.move(1, 1);
await sleep(300);
const dimmed = await page.evaluate((qa) => Number(getComputedStyle(document.querySelector(`[data-qa="${qa}"] > :not(.shoo-reason)`)).opacity), t0.qa);
check("C1-15 'Show hidden': the comment comes back at 40 % with 'Hidden: channel @x · Stop hiding this channel' above it", revealed.ok && Math.abs(dimmed - 0.4) < 0.05 && revealed.value.text === ctx.msg("reasonChannel", t0.handle) && revealed.value.button === ctx.msg("unhideChannel") && revealed.value.above, { ...revealed.value, dimmed });
await page.screenshot({ path: join(SHOTS, "comments-reveal-light.png"), clip: await page.evaluate((qa) => { const r = document.querySelector(`[data-qa="${qa}"]`).getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top - 16), width: 1280, height: Math.min(360, r.height + 32) }; }, t0.qa) });
await page.locator(`[data-qa="${t0.qa}"] > .shoo-reason button`).click();
const stopped = await until(() => getList(ctx), (l) => l?.channels?.length === 0, 3000);
const removedLine = await until(() => page.evaluate((qa) => { const l = document.querySelector(`[data-qa="${qa}"] > .shoo-removed`); return l && l.previousElementSibling?.id === "comment-container" ? l.textContent : null; }, t0.qa), Boolean, 2000);
check("C1-15 'Stop hiding this channel' on a comment removes the channel; 'Removed from the list · Undo' shows right under that comment (above its replies)", stopped.ok && removedLine.ok, { list: stopped.value?.channels, line: removedLine.value });
await page.locator(`[data-qa="${t0.qa}"] .shoo-removed button`).click();
const undoneReveal = await until(() => getList(ctx), (l) => same(l?.channels, before.channels), 3000);
check("C1-15 Undo puts the channel back", undoneReveal.ok, undoneReveal.value?.channels);
await ctx.worker.evaluate(async () => {
  const [tab] = await chrome.tabs.query({ url: "https://www.youtube.com/*" });
  await chrome.tabs.sendMessage(tab.id, { type: "hide" });
});
await until(() => page.evaluate(() => !document.documentElement.hasAttribute("data-shoo-reveal")), Boolean, 2000);

const other = await ctx.context.newPage();
await setList(ctx, listOf([entry(t0.handle)]));
await until(() => scan(page), (s) => !s.find((r) => r.qa === t0.qa).shown, 3000);
await other.goto(`chrome-extension://${ctx.extId}/list.html`);
await sleep(800);
await ctx.worker.evaluate(() => chrome.storage.local.set({ list: { v: 1, channels: [], words: [] } }));
await other.close();
const back = await until(() => scan(page), (s) => s.every((r) => r.shown), 3000);
check("C1-16 the channel removed in another tab: its comments come back without a reload", back.ok, { hidden: back.value.filter((r) => !r.shown).map((r) => r.qa) });

await setList(ctx, listOf([entry(t0.handle)]));
await page.click("#simplebox");
await page.keyboard.type("hello from a test 🙂", { delay: 15 });
await sleep(400);
const typed = await page.evaluate(() => ({ text: document.getElementById("simplebox").textContent, focused: document.activeElement?.id, color: getComputedStyle(document.getElementById("simplebox")).color, attrs: [...document.getElementById("simplebox").attributes].map((a) => a.name).filter((n) => n.startsWith("data-shoo")) }));
check("C1-17 typing in the comment box keeps its text, colour and focus", typed.text === "hello from a test 🙂" && typed.focused === "simplebox" && typed.color === "rgb(15, 15, 15)" && typed.attrs.length === 0, typed);

const cdp = await ctx.context.newCDPSession(page);
const oc = await observerCounts(cdp);
check(`C1 adds one MutationObserver (comments on): Shoo's observer count = expected (${WANT_ON_MO})`, oc.shooMO === WANT_ON_MO, { ...oc, want: WANT_ON_MO });

await serve(ctx.context, URL2, watchWith({ threads: REPLIES, ownerHandle: `@${t0.handle.slice(1)}`, ownerName: "Listed Owner" }));
await setList(ctx, listOf([entry(t0.handle, { name: "Listed Owner" })]));
await page.goto(URL2, { waitUntil: "domcontentloaded" });
const own = await until(() => scan(page), (s) => s.length > 0 && !s[0].shown, 5000);
const ownCtl = await page.evaluate(() => document.querySelector("#shoo-page .shoo-text")?.textContent || null);
check("C1-14 a listed channel's own video opened directly: its own comments are hidden too", own.ok && ownCtl === ctx.msg("pageHidden"), { control: ownCtl });

const pinned = COLLAPSED.replace('<div id="pinned-comment-badge" class="style-scope ytd-comment-view-model"></div>', '<div id="pinned-comment-badge" class="style-scope ytd-comment-view-model"><span>Pinned by Video Owner</span></div>').replace('<span id="author-comment-badge" class="style-scope ytd-comment-view-model"></span>', '<span id="author-comment-badge" class="style-scope ytd-comment-view-model"><ytd-author-comment-badge-renderer creator=""><a id="name" href="/@cmt1">@cmt1</a></ytd-author-comment-badge-renderer></span>');
await serve(ctx.context, URL3, watchWith({ threads: pinned }));
await setList(ctx, listOf([]));
await page.goto(URL3, { waitUntil: "domcontentloaded" });
await sleep(1200);
const geoBefore = await page.evaluate(() => [...document.querySelectorAll("ytd-comments #sections > #contents > ytd-comment-thread-renderer")].map((t) => Math.round(t.getBoundingClientRect().top)));
await setList(ctx, listOf([entry("@cmt1")]));
await sleep(1200);
const geoAfter = await page.evaluate(() => [...document.querySelectorAll("ytd-comments #sections > #contents > ytd-comment-thread-renderer")].map((t) => ({ top: Math.round(t.getBoundingClientRect().top), shown: t.checkVisibility() })));
check("C1-22 a pinned comment with the creator badge by a listed channel hides; the next comment takes its place exactly", !geoAfter[0].shown && geoAfter[1].shown && geoAfter[1].top === geoBefore[0] && geoAfter[2].top - geoAfter[1].top === geoBefore[2] - geoBefore[1], { before: geoBefore, after: geoAfter });

await serve(ctx.context, SHORTS, `<!doctype html><html lang="en"><head><meta charset="utf-8">${STYLE}</head><body><ytd-app><ytd-page-manager><ytd-shorts><ytd-engagement-panel-section-list-renderer target-id="engagement-panel-comments-section"><ytd-comments id="comments"><ytd-item-section-renderer id="sections"><div id="contents">${COLLAPSED}</div></ytd-item-section-renderer></ytd-comments></ytd-engagement-panel-section-list-renderer></ytd-shorts></ytd-page-manager></ytd-app></body></html>`);
await page.goto(SHORTS, { waitUntil: "domcontentloaded" });
await sleep(2500);
const shortsTouched = await page.evaluate(() => document.querySelectorAll('ytd-shorts [data-shoo-hide], ytd-shorts [class*="shoo-"]').length);
check("C1-21 /shorts/ with the comments panel open: Shoo doesn't touch those comments", shortsTouched === 0, { touched: shortsTouched });

const CH_NAME = "Slop Farm TV";
const channelHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta itemprop="identifier" content="UCslopfarmslopfarmslopfa"></head><body><ytd-app><ytd-page-manager><ytd-browse page-subtype="channels"><yt-page-header-view-model><div><h1><span role="text">${CH_NAME}</span></h1>
  <yt-content-metadata-view-model><div role="group"><span role="text">@slopfarm</span><span aria-hidden="true"> • </span><span role="text">1K subscribers</span></div></yt-content-metadata-view-model>
  <div class="actions"><yt-flexible-actions-view-model><div><button>Subscribe</button></div></yt-flexible-actions-view-model></div></div></yt-page-header-view-model><div id="contents"></div></ytd-browse></ytd-page-manager></ytd-app></body></html>`;
await serve(ctx.context, CHANNEL, channelHtml);
const named = { name: CH_NAME, added: 1, source: "import" };
const control = () => page.evaluate(() => [...(document.getElementById("shoo-page")?.querySelectorAll(".shoo-text, button") || [])].map((n) => n.textContent));
await setList(ctx, listOf([entry("@someone-first"), named, entry("@someone-last")]));
await page.goto(CHANNEL, { waitUntil: "domcontentloaded" });
const l1 = await until(control, (c) => c.length === 3, 6000);
check("L1-01 a name-only entry on its channel page: 'Shoo hides channels named Slop Farm TV' · 'This is the channel' · 'Stop hiding this channel'", JSON.stringify(l1.value) === JSON.stringify([ctx.msg("pageHiddenByName", CH_NAME), ctx.msg("pageLinkChannel"), ctx.msg("unhideChannel")]), l1.value);
await page.locator("#shoo-page button", { hasText: ctx.msg("pageLinkChannel") }).click();
const linked = await until(() => getList(ctx), (l) => Boolean(l?.channels?.[1]?.handle), 3000);
const afterLink = await until(control, (c) => c[0] === ctx.msg("pageHidden"), 2000);
check("L1-01 pressing it stores the page's @handle and UC on that entry (same place in the list), and the control turns into 'Shoo hides this channel…' · Undo", linked.ok && linked.value.channels[1].handle === "@slopfarm" && linked.value.channels[1].id === "UCslopfarmslopfarmslopfa" && linked.value.channels[1].name === CH_NAME && linked.value.channels.length === 3 && JSON.stringify(afterLink.value) === JSON.stringify([ctx.msg("pageHidden"), ctx.msg("undo")]), { entry: linked.value?.channels?.[1], control: afterLink.value });
await page.locator("#shoo-page button", { hasText: ctx.msg("undo") }).click();
const unlinked = await until(() => getList(ctx), (l) => same(l?.channels?.[1], named), 3000);
const ctlBack = await until(control, (c) => c[0] === ctx.msg("pageHiddenByName", CH_NAME), 2000);
check("L1-02 Undo in the control restores the name-only entry in place", unlinked.ok && unlinked.value.channels.length === 3 && ctlBack.ok, { list: unlinked.value?.channels, control: ctlBack.value });
await setList(ctx, listOf([{ handle: "@another-slop", name: CH_NAME, added: 1, source: "card" }]));
await page.goto(CHANNEL, { waitUntil: "domcontentloaded" });
const l5 = await until(control, (c) => c.length >= 1, 6000);
check("L1-05 an entry that already has an @handle (a namesake): no 'This is the channel'; the page offers the plain Hide button", JSON.stringify(l5.value) === JSON.stringify([ctx.msg("pageHide")]), l5.value);

await setList(ctx, listOf([named]));
await page.goto(CHANNEL, { waitUntil: "domcontentloaded" });
await until(control, (c) => c.length === 3, 6000);
await page.locator("#shoo-page button", { hasText: ctx.msg("pageLinkChannel") }).click();
await until(() => getList(ctx), (l) => Boolean(l?.channels?.[0]?.handle), 3000);
const withSlop = REPLIES.replaceAll('href="/@cmt14"', 'href="/@slopfarm"');
await serve(ctx.context, URL1, watchWith({ threads: withSlop }));
await page.goto(URL1, { waitUntil: "domcontentloaded" });
const l9 = await until(() => scan(page), (s) => s.some((r) => r.handle === "@slopfarm") && s.filter((r) => r.handle === "@slopfarm").every((r) => !r.shown), 5000);
check("L1-09 after 'This is the channel', that channel's comments hide", l9.ok, { found: l9.value.filter((r) => r.handle === "@slopfarm").length });

const writes = [];
await ctx.worker.evaluate(() => {
  globalThis.__writes = 0;
  chrome.storage.onChanged.addListener(() => globalThis.__writes++);
});
const quiet = listOf([{ id: "UCfixture0004xxxxxxxxxxx", added: 1, source: "import" }, { name: "Cmt Two", added: 1, source: "import" }, entry("@cmt2"), { handle: "@cmt3", id: "UCfixture0005xxxxxxxxxxx", added: 1, source: "card" }]);
await setList(ctx, quiet);
await sleep(300);
await ctx.worker.evaluate(() => (globalThis.__writes = 0));
await serve(ctx.context, URL1, watchWith({ threads: REPLIES }));
await page.goto(URL1, { waitUntil: "domcontentloaded" });
await sleep(1500);
await page.mouse.move(400, 500);
for (let y = 300; y < 1400; y += 120) {
  await page.mouse.move(300, y);
  await sleep(60);
}
await sleep(2500);
const writesN = await ctx.worker.evaluate(() => globalThis.__writes);
const quietAfter = await getList(ctx);
check("L1-08 a comments page never writes a learned link (storage writes 0, list unchanged; hidden comments present)", writesN === 0 && same(quietAfter, quiet), { writes: writesN, list: quietAfter.channels });
writes.length = 0;

await setList(ctx, listOf([]));
await page.goto(URL1, { waitUntil: "domcontentloaded" });
await sleep(1200);
rows = await scan(page);
const A = rows.find((r) => r.depth === 0 && rows.some((x) => x.parent === r.qa));
const B = rows.find((r) => r.parent === A.qa && r.handle !== A.handle);
const hoverOn = async (qa) => {
  const loc = page.locator(`[data-qa="${qa}"] > #comment-container #header-author h3`).first();
  await loc.scrollIntoViewIfNeeded();
  await loc.hover();
  await sleep(250);
};
const btnState = (qa) =>
  page.evaluate((q) => {
    const c = document.querySelector(`[data-qa="${q}"] > #comment-container`);
    const b = c?.querySelector(".shoo-cmt");
    if (!b) return { present: false, total: document.querySelectorAll(".shoo-cmt").length };
    const r = b.getBoundingClientRect();
    const rect = (n) => n?.getBoundingClientRect();
    const gap = (a, m) => (a && m ? Math.hypot(Math.max(a.left - m.right, m.left - a.right, 0), Math.max(a.top - m.bottom, m.top - a.bottom, 0)) : null);
    const text = rect(c.querySelector("#content-text"));
    const handle = rect(c.querySelector("a#author-text"));
    return {
      present: true,
      total: document.querySelectorAll(".shoo-cmt").length,
      afterDate: b.previousElementSibling?.id === "published-time-text" || Boolean(b.previousElementSibling?.querySelector?.("#published-time-text")),
      inHeader: b.parentElement?.id === "header-author",
      opacity: Number(getComputedStyle(b).opacity),
      label: b.getAttribute("aria-label"),
      overText: Boolean(text && r.left < text.right && r.right > text.left && r.top < text.bottom && r.bottom > text.top),
      sameRow: Math.abs((r.top + r.bottom) / 2 - (handle.top + handle.bottom) / 2) <= 4,
      gapMenu: gap(r, rect(c.querySelector("#action-menu"))),
      size: [Math.round(r.width), Math.round(r.height)],
    };
  }, qa);
await hoverOn(A.qa);
const hov = await btnState(A.qa);
check("C2-01 hover: ⊘ shows after the date in the comment header, on the @handle's row", hov.present && hov.inHeader && hov.afterDate && hov.opacity === 1 && hov.sameRow && hov.label === ctx.msg("commentHideTip", A.handle), hov);
check("C2-07 ⊘ never overlaps the comment text, and its gap to ⋮ is ≥ 24 px", hov.present && !hov.overText && hov.gapMenu >= 24, { gapMenu: hov.gapMenu, overText: hov.overText });
await page.screenshot({ path: join(SHOTS, "comments-c2-hover-light.png"), clip: await page.evaluate((qa) => { const r = document.querySelector(`[data-qa="${qa}"] > #comment-container`).getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top - 12), width: 1280, height: r.height + 24 }; }, A.qa) });
await page.mouse.move(1, 1);
await sleep(200);
const away = await btnState(A.qa);
check("⊘ fades out when the pointer leaves the comment", away.opacity === 0, away);
await page.locator(`[data-qa="${B.qa}"] > #comment-container a#author-text`).focus();
let reached = null;
for (let i = 0; i < 3 && !reached; i++) {
  await page.keyboard.press("Tab");
  reached = await page.evaluate((q) => (document.activeElement?.classList.contains("shoo-cmt") && document.activeElement.closest(`[data-qa="${q}"]`) ? document.activeElement.getAttribute("aria-label") : null), B.qa);
}
const focusRing = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
check("C2-01 keyboard: Tab from the @handle reaches that comment's ⊘, with a visible focus ring", reached === ctx.msg("commentHideTip", B.handle) && focusRing !== "none", { reached, focusRing });
await page.keyboard.press("Enter");
const pressedB = await until(() => getList(ctx), (l) => l?.channels?.length === 1, 3000);
const slotB = await until(() => page.evaluate((q) => { const c = document.querySelector(`[data-qa="${q}"] > #comment-container`); const line = c?.querySelector(":scope > .shoo-line"); return line ? { text: line.querySelector(".shoo-text")?.textContent, button: line.querySelector("button")?.textContent, focused: document.activeElement === line.querySelector("button"), width: Math.round(line.getBoundingClientRect().width), boxWidth: Math.round(c.getBoundingClientRect().width) } : null; }, B.qa), Boolean, 2000);
rows = await scan(page);
check("C2-03 ⊘ on a reply by B (keyboard) lists B, not A; A's comment stays", pressedB.ok && pressedB.value.channels[0].handle === B.handle && pressedB.value.channels[0].source === "comment" && rows.find((r) => r.qa === A.qa).shown, pressedB.value?.channels);
check("C2-02 the reply's place reads 'Shoo hid comments and videos from @B · Undo' (as wide as its text, Undo focused)", slotB.ok && slotB.value.text === ctx.msg("commentHidden", B.handle) && slotB.value.button === ctx.msg("undo") && slotB.value.focused && slotB.value.width < slotB.value.boxWidth, slotB.value);
await page.keyboard.press("Enter");
const undoB = await until(() => getList(ctx), (l) => l?.channels?.length === 0, 3000);
check("C2-08 a misclick: Undo in the slot fully restores (empty list, the comment back)", undoB.ok && (await scan(page)).every((r) => r.shown), undoB.value);

await serve(ctx.context, URL1, watchWith({ threads: REPLIES, side: [watchGridLockup({ vid: "sideAaaaaaa", title: "A video by A", handle: A.handle, name: "Channel A" }), watchGridLockup({ vid: "sideBbbbbbb", title: "Another", handle: "@someone-else", name: "Someone" })] }));
await page.goto(URL1, { waitUntil: "domcontentloaded" });
await sleep(1200);
rows = await scan(page);
const aAll = rows.filter((r) => r.handle === A.handle);
await hoverOn(A.qa);
await page.locator(`[data-qa="${A.qa}"] > #comment-container .shoo-cmt`).click();
const pressedA = await until(() => getList(ctx), (l) => l?.channels?.length === 1, 3000);
const afterA = await until(() => page.evaluate((qa) => ({ side: document.querySelector('[data-qa="sideAaaaaaa"]')?.hasAttribute("data-shoo-hide"), sideOther: document.querySelector('[data-qa="sideBbbbbbb"]')?.hasAttribute("data-shoo-hide"), slot: document.querySelector(`[data-qa="${qa}"] > .shoo-line .shoo-text`)?.textContent ?? null }), A.qa), (v) => v.side && v.slot, 2000);
rows = await scan(page);
await page.screenshot({ path: join(SHOTS, "comments-c2-slot-light.png"), clip: await page.evaluate((qa) => { const r = document.querySelector(`[data-qa="${qa}"]`).getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top - 12), width: 1280, height: r.height + 140 }; }, A.qa) });
check("C2-02 ⊘ on A's top-level comment: A's comments and A's video next to the player hide; the slot reads 'Shoo hid comments and videos from @A · Undo'", pressedA.ok && pressedA.value.channels[0].handle === A.handle && afterA.ok && !afterA.value.sideOther && afterA.value.slot === ctx.msg("commentHidden", A.handle) && rows.filter((r) => r.handle === A.handle).every((r) => !r.shown || r.qa === A.qa), { list: pressedA.value?.channels, ...afterA.value, aComments: aAll.length });
await page.locator(`[data-qa="${A.qa}"] > .shoo-line button`).click();
const undoA = await until(async () => ({ list: await getList(ctx), side: await page.evaluate(() => document.querySelector('[data-qa="sideAaaaaaa"]')?.hasAttribute("data-shoo-hide")), rows: await scan(page) }), (v) => v.list?.channels?.length === 0 && !v.side && v.rows.every((r) => r.shown), 3000);
const refocus = await page.evaluate(() => document.activeElement?.classList.contains("shoo-cmt"));
check("C2-05 Undo removes the entry; A's comments and video come back; focus returns to ⊘", undoA.ok && refocus, { list: undoA.value.list?.channels, side: undoA.value.side, refocus });

const C = rows.find((r) => r.depth === 0 && r.qa !== A.qa);
await page.evaluate(() => {
  const host = document.querySelector("ytd-comments #sections > #contents");
  const kids = [...host.children];
  host.append(...kids.reverse());
});
await sleep(300);
await hoverOn(C.qa);
await page.evaluate((qa) => document.querySelector(`[data-qa="${qa}"] > #comment-container a#author-text`).setAttribute("href", "/@recycled-author"), C.qa);
await page.locator(`[data-qa="${C.qa}"] > #comment-container .shoo-cmt`).click();
const pressedC = await until(() => getList(ctx), (l) => l?.channels?.length === 1, 3000);
check("C2-04 re-sorted, and the element re-used for another author: the stored handle is the one in that comment's own header at press time", pressedC.value?.channels?.[0]?.handle === "@recycled-author", pressedC.value?.channels);
await setList(ctx, listOf([]));
await sleep(400);

await page.evaluate(() => {
  const host = document.querySelector("ytd-comments #sections > #contents");
  for (const t of [...host.children]) host.append(t);
  const clones = [...host.children].slice(0, 2).map((t) => t.cloneNode(true));
  for (const c of clones) {
    for (const n of [c, ...c.querySelectorAll("[data-qa]")]) delete n.dataset.qa;
    for (const n of c.querySelectorAll(".shoo-cmt")) n.remove();
  }
  host.append(...clones);
});
const counts = [];
for (const r of (await scan(page)).slice(0, 8)) {
  await hoverOn(r.qa);
  counts.push(await page.evaluate(() => ({ n: document.querySelectorAll(".shoo-cmt").length, label: document.querySelector(".shoo-cmt")?.getAttribute("aria-label") })));
}
check("C2-06 after re-renders and a re-sort: exactly one ⊘ on the page, labelled with the @handle once", counts.every((c) => c.n === 1 && c.label && c.label.split("@").length === 2), counts);

await page.setViewportSize({ width: 1000, height: 900 });
await page.evaluate(() => {
  const a = document.querySelector("ytd-comments #sections > #contents > ytd-comment-thread-renderer > #comment-container a#author-text");
  a.setAttribute("href", "/@a-very-long-handle-that-fills-the-whole-header-row-of-the-comment-at-one-thousand-pixels");
  a.querySelector("span").textContent = " @a-very-long-handle-that-fills-the-whole-header-row-of-the-comment-at-one-thousand-pixels ";
});
const narrow = [];
for (const r of (await scan(page)).filter((x) => x.depth < 2).slice(0, 6)) {
  await hoverOn(r.qa);
  narrow.push({ qa: r.qa, ...(await btnState(r.qa)) });
}
check("C2-11 at 1000 px: ⊘ fits after the date or is omitted, never overlapping text or within 24 px of ⋮", narrow.every((s) => !s.present || (!s.overText && s.gapMenu >= 24 && s.sameRow)) && narrow.some((s) => s.present), narrow.map((s) => ({ qa: s.qa, present: s.present, gap: s.gapMenu, overText: s.overText })));
await page.setViewportSize({ width: 1280, height: 900 });

const dark = await launch({ name: "comments-dark", ext: EXT_ON, colorScheme: "dark" });
await closeWelcome(dark);
const dpage = dark.context.pages()[0] || (await dark.context.newPage());
await serve(dark.context, URL1, watchWith({ threads: REPLIES, dark: true }));
await setList(dark, listOf([]));
await dpage.goto(URL1, { waitUntil: "domcontentloaded" });
await sleep(1200);
const drows = await scan(dpage);
const DA = drows.find((r) => r.depth === 0);
await dpage.locator(`[data-qa="${DA.qa}"] > #comment-container #header-author h3`).hover();
await sleep(300);
const dclip = await dpage.evaluate((qa) => { const r = document.querySelector(`[data-qa="${qa}"] > #comment-container`).getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top - 12), width: 1280, height: r.height + 24 }; }, DA.qa);
await dpage.screenshot({ path: join(SHOTS, "comments-c2-hover-dark.png"), clip: dclip });
const dcolor = await dpage.evaluate(() => { const b = document.querySelector(".shoo-cmt"); return b ? getComputedStyle(b).color : null; });
await dpage.locator(`[data-qa="${DA.qa}"] > #comment-container .shoo-cmt`).click();
await sleep(700);
await dpage.screenshot({ path: join(SHOTS, "comments-c2-slot-dark.png"), clip: await dpage.evaluate((qa) => { const r = document.querySelector(`[data-qa="${qa}"]`).getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top - 12), width: 1280, height: r.height + 140 }; }, DA.qa) });
await dark.worker.evaluate(async () => {
  const [tab] = await chrome.tabs.query({ url: "https://www.youtube.com/*" });
  await chrome.tabs.sendMessage(tab.id, { type: "reveal" });
});
await sleep(600);
await dpage.screenshot({ path: join(SHOTS, "comments-reveal-dark.png"), clip: await dpage.evaluate((qa) => { const r = document.querySelector(`[data-qa="${qa}"]`).getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top - 16), width: 1280, height: Math.min(360, r.height + 32) }; }, DA.qa) });
check("C2.2 dark theme: ⊘ uses the dark muted colour; light and dark screenshots saved", dcolor === "rgb(170, 170, 170)", { color: dcolor, dir: SHOTS });
await finish(dark, check);

const off = await launch({ name: "comments-off", ext: EXT_OFF });
await closeWelcome(off);
const opage = off.context.pages()[0] || (await off.context.newPage());
await serve(off.context, URL1, watchWith({ threads: REPLIES }));
await setList(off, listOf([entry(t0.handle), entry(L1.handle)]));
await opage.goto(URL1, { waitUntil: "domcontentloaded" });
await sleep(2000);
await opage.locator("ytd-comments ytd-comment-thread-renderer #header-author h3").first().hover();
await sleep(400);
const offRows = await scan(opage);
const ocdp = await off.context.newCDPSession(opage);
const ooc = await observerCounts(ocdp);
check(`C1-20 / C2-10 comments and commentButton off: nothing hides, no ⊘ on hover, no comment observer (${WANT_OFF_MO}, one less than on)`, offRows.every((r) => r.shown && !r.hideThread && !r.hideBox) && (await opage.evaluate(() => document.querySelectorAll(".shoo-cmt").length)) === 0 && ooc.shooMO === WANT_OFF_MO, { hidden: offRows.filter((r) => !r.shown).length, mo: ooc.shooMO, want: WANT_OFF_MO });
await finish(off, check);

// H1-04 / H1-05 / H1-08: comments health check ("!" after 5+ visible comment headers with 0 readable author links)
const tabOf = async (p) => {
  await p.bringToFront();
  return ctx.worker.evaluate(() => chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => t?.id));
};
const healthOf = async (tabId) => {
  const { health = {} } = await ctx.worker.evaluate(() => chrome.storage.session.get("health"));
  return { entry: health[tabId] || null, badge: await ctx.worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId) };
};
const brokenThreads = Array.from({ length: 6 }, (_, i) => `<ytd-comment-thread-renderer><div id="comment-container"><ytd-comment-view-model><div id="body"><div id="main"><div id="header"><div id="header-author"><h3><span>Anon ${i}</span></h3><span id="published-time-text">1 day ago</span></div></div><div id="content-text">comment ${i}</div></div></div></ytd-comment-view-model></div></ytd-comment-thread-renderer>`).join("\n");
const URL_BROKEN = "https://www.youtube.com/watch?v=shooCmtBrk";
const URL_EMPTY = "https://www.youtube.com/watch?v=shooCmtEmp";
const healthySide = [watchGridLockup({ vid: "shooSideOk1", title: "Side video", handle: "@sideok", name: "Side Ok" })];
await serve(ctx.context, URL_BROKEN, watchWith({ threads: brokenThreads, side: healthySide }));
await serve(ctx.context, URL_EMPTY, watchWith({ threads: "", side: healthySide }));
await setList(ctx, listOf([]));
await page.goto(URL_EMPTY, { waitUntil: "domcontentloaded" });
const hTab = await tabOf(page);
await sleep(14000);
const hEmpty = await healthOf(hTab);
check("H1-05: /watch with comments not loaded yet raises no '!'", hEmpty.badge !== "!" && !hEmpty.entry?.missing?.includes("comments"), hEmpty);
await page.goto(URL_BROKEN, { waitUntil: "domcontentloaded" });
const hBroken = await until(() => healthOf(hTab), (h) => h.badge === "!" && h.entry?.missing?.includes("comments"), 20000);
check("H1-04: /watch with 5+ visible comment headers and 0 readable author links raises '!' for surface 'comments'", hBroken.ok && hBroken.value.entry?.missing?.includes("comments"), hBroken.value);
const hp = await openRealPopup(ctx, page);
const hPop = await hp.eval(() => ({ text: document.querySelector("#health p")?.textContent, hidden: document.getElementById("health").hidden, href: document.getElementById("reportHere")?.href || "" }));
await hp.close();
check("H1-08: popup names comments under videos and report link carries surface 'comments'", !hPop.hidden && hPop.text === ctx.msg("popupBroken", ctx.msg("surfaceComments")) && /entry\.593235433=comments/.test(hPop.href), hPop);
await page.goto(URL1, { waitUntil: "domcontentloaded" });
const hClear = await until(() => healthOf(hTab), (h) => h.badge !== "!" && (!h.entry || !h.entry.missing.includes("comments")), 15000);
check("H1-03 / H1-06: returning to healthy comments clears '!'", hClear.ok, hClear.value);

await finish(ctx, check);
