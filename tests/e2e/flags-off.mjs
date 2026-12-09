import { createRequire } from "node:module";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, sleep, finish, EXT } from "./harness.mjs";
import { searchCard, searchPage, watchPage, lockup, serve } from "./fixtures.mjs";
import { observerCounts } from "./observer-counts.mjs";
import { FOOTPRINT, expectedObservers } from "./flag-footprint.mjs";

const { check } = reporter("flags-off");
const FEATURES = createRequire(import.meta.url)(join(process.env.EXT || EXT, "lib.js")).FEATURES;
const off = Object.keys(FEATURES).filter((f) => !FEATURES[f]);
check(`(note) flags in this build: ${JSON.stringify(FEATURES)}`, true);

const ctx = await launch({ name: "flags-off" });
await closeWelcome(ctx);
const LISTED = { handle: "@shooflagged", name: "Flagged Channel" };
await setList(ctx, { v: 1, channels: [{ ...LISTED, added: 1, source: "card" }], words: ["spoilerword"] });

const comment = (id, handle, name, text) => `<ytd-comment-thread-renderer data-qa="${id}"><ytd-comment-view-model id="comment"><div id="body"><div id="author-thumbnail"><a href="/${handle}">avatar</a></div><div id="main"><div id="header"><div id="header-author"><h3><a id="author-text" href="/${handle}"><span>${handle}</span></a></h3></div></div><div id="expander"><yt-attributed-string id="content-text"><span>${text}</span></yt-attributed-string></div></div></div></ytd-comment-view-model></ytd-comment-thread-renderer>`;
const comments = `<ytd-comments id="comments"><ytd-item-section-renderer id="sections"><div id="contents">${comment("cm1", LISTED.handle, LISTED.name, "first")}${comment("cm2", "@someoneelse", "Someone", "a spoilerword here")}</div></ytd-item-section-renderer></ytd-comments>`;
const PAGES = {
  search: ["https://www.youtube.com/results?search_query=shoo-flags-off", searchPage([searchCard({ vid: "f1aaaaaaaaa", title: "Listed", ...LISTED }), searchCard({ vid: "f2aaaaaaaaa", title: "Other", handle: "@other", name: "Other" })])],
  watch: ["https://www.youtube.com/watch?v=shooFlagsOff", watchPage([lockup({ vid: "w1aaaaaaaaa", title: "Side", spans: ["Flagged Channel"] })]).replace('<div id="player">player</div>', `<div id="player">player</div>${comments}`)],
  shorts: ["https://www.youtube.com/shorts/shooFlagsOf", `<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><ytd-app><ytd-page-manager><ytd-shorts><div id="shorts-container"><ytd-reel-video-renderer is-active><div id="channel-info"><a href="/${LISTED.handle}">${LISTED.handle}</a></div><video></video></ytd-reel-video-renderer></div><div id="navigation-button-down"><button aria-label="Next video" onclick="window.__nextClicks = (window.__nextClicks || 0) + 1">next</button></div></ytd-shorts></ytd-page-manager></ytd-app></body></html>`],
};
for (const [url, html] of Object.values(PAGES)) await serve(ctx.context, url, html);

const page = ctx.context.pages()[0] || (await ctx.context.newPage());
const cdp = await ctx.context.newCDPSession(page);
const want = expectedObservers(FEATURES);
for (const [name, [url]] of Object.entries(PAGES)) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await sleep(3000);
  const got = await observerCounts(cdp);
  const counts = { MutationObserver: got.shooMO, ResizeObserver: got.shooRO, IntersectionObserver: got.shooIO };
  check(`${name}: Shoo's observers are only those of the flags that are on (${JSON.stringify(want)})`, JSON.stringify(counts) === JSON.stringify(want), counts);
  for (const flag of off) {
    const sel = FOOTPRINT[flag].ui;
    const found = sel.length ? await page.evaluate((s) => s.map((q) => [q, document.querySelectorAll(q).length]).filter(([, n]) => n), sel) : [];
    check(`${name}: no ${flag} UI while the flag is off (${sel.length} selectors)`, found.length === 0, found);
  }
  if (name === "search") check("search: the listed channel's card is still hidden (base behaviour)", await page.evaluate(() => document.querySelector('[data-qa="f1aaaaaaaaa"]')?.hasAttribute("data-shoo-hide")), "");
  if (name === "watch" && !FEATURES.comments && !FEATURES.commentButton) check("watch: comments untouched with comments and commentButton off", await page.evaluate(() => document.querySelectorAll('ytd-comments [data-shoo-hide], ytd-comments [class*="shoo-"], ytd-comments [data-shoo-card]').length === 0), "");
  if (name === "shorts" && !FEATURES.shortsSkip) {
    await sleep(2000);
    const clicks = await page.evaluate(() => window.__nextClicks || 0);
    check("shorts: Next never pressed with shortsSkip off (a listed channel's reel is on screen for 5 s)", clicks === 0, { clicks });
  }
}
await finish(ctx, check);
