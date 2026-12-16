import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { launch, reporter, closeWelcome, setList, getList, openExtensionPage, until, finish, ROOT, OUT, EXT } from "./harness.mjs";
import { serve, searchPage, searchCard } from "./fixtures.mjs";

const { check } = reporter("upgrade");
const SLOT = join(OUT, "upgrade-ext");
const PROFILE = join(OUT, "profile-upgrade");

const hasTag = execFileSync("git", ["tag", "-l", "v0.2.0"], { cwd: ROOT, encoding: "utf8" }).trim() === "v0.2.0";
if (!hasTag) {
  check("NOT TESTABLE: git tag v0.2.0 not present in this checkout", null);
  process.exit(0);
}

const SEED = {
  v: 1,
  channels: [
    { handle: "@oldfarm", name: "Old Farm", added: 1700000001000, source: "card" },
    { id: "UColdchannelid0000000001", added: 1700000002000, source: "import" },
    { name: "Legacy Named Channel", added: 1700000003000, source: "sidebar" },
  ],
  words: ["spoiler", "here's", '"news"'],
  allow: [{ handle: "@fav", name: "Fav Channel", added: 1700000004000, source: "list" }],
};

const URL = "https://www.youtube.com/results?search_query=shoo-upgrade-test";
const HTML = searchPage([
  searchCard({ vid: "u0000000001", title: "Normal video", handle: "@oldfarm", name: "Old Farm" }),
  searchCard({ vid: "u0000000002", title: "Here\u2019s why it broke", handle: "@curly", name: "Curly Author" }),
  searchCard({ vid: "u0000000003", title: "Weekly newsletter roundup", handle: "@letter", name: "Newsletter" }),
  searchCard({ vid: "u0000000004", title: "Breaking news today", handle: "@breaking", name: "Breaking" }),
  searchCard({ vid: "u0000000005", title: "Big spoiler from Fav", handle: "@fav", name: "Fav Channel" }),
]);

let ctx2 = null;
try {
  rmSync(SLOT, { recursive: true, force: true });
  rmSync(PROFILE, { recursive: true, force: true });
  mkdirSync(SLOT, { recursive: true });
  const tar = execFileSync("git", ["archive", "--format=tar", "v0.2.0", "manifest.json", "background.js", "block.css", "content.js", "importui.js", "lib.js", "list.html", "list.js", "pages.css", "popup.css", "popup.html", "popup.js", "shorts.css", "shorts.js", "welcome.html", "welcome.js", "_locales", "icons"], { cwd: ROOT, maxBuffer: 32 * 1024 * 1024 });
  execFileSync("tar", ["-xf", "-", "-C", SLOT], { input: tar });

  // Phase 1: run v0.2.0 in SLOT and write a realistic 0.2.0 list + rateDismissed flag
  const ctx1 = await launch({ name: "upgrade", ext: SLOT, keep: false });
  await closeWelcome(ctx1);
  const v1 = await ctx1.worker.evaluate(() => chrome.runtime.getManifest().version);
  const extId1 = ctx1.extId;
  await setList(ctx1, SEED);
  await ctx1.worker.evaluate(() => chrome.storage.local.set({ rateDismissed: true }));
  const page1 = ctx1.context.pages()[0] || (await ctx1.context.newPage());
  await serve(ctx1.context, URL, HTML);
  await page1.goto(URL, { waitUntil: "domcontentloaded" });
  const hid1 = await until(() => page1.evaluate(() => document.querySelector('[data-qa="u0000000001"]')?.hasAttribute("data-shoo-hide")), Boolean, 4000);
  check("v0.2.0 boots, stores the 0.2.0 list + rateDismissed, and hides the listed channel", v1 === "0.2.0" && hid1.ok, { version: v1, extId: extId1, hid: hid1.ok });
  await ctx1.context.close().catch(() => {});

  // In-place replace SLOT with built 0.3.0 (same path => same extId => preserves storage + triggers update)
  rmSync(SLOT, { recursive: true, force: true });
  cpSync(EXT, SLOT, { recursive: true });

  // Phase 2: relaunch the same profile on 0.3.0
  ctx2 = await launch({ name: "upgrade", ext: SLOT, keep: true });
  const v2 = await ctx2.worker.evaluate(() => chrome.runtime.getManifest().version);
  const extId2 = ctx2.extId;
  const saved = await getList(ctx2);
  const dismissed = await ctx2.worker.evaluate(() => chrome.storage.local.get("rateDismissed").then((r) => Boolean(r.rateDismissed)));
  check(
    "0.3.0 upgrades in place under the same extension ID without losing channels, words, allow, or rateDismissed (commentWords defaults off)",
    v2 === "0.3.0" && extId2 === extId1 && isDeepStrictEqual(saved?.channels, SEED.channels) && isDeepStrictEqual(saved?.words, SEED.words) && isDeepStrictEqual(saved?.allow, SEED.allow) && !saved?.commentWords && dismissed,
    { v2, sameId: extId2 === extId1, saved, dismissed },
  );

  // Verify 0.3.0 behavior on the upgraded list: channel hidden, curly apostrophe matched, "news" whole-word hides "Breaking news" but keeps "newsletter", allow spares Fav
  const page2 = ctx2.context.pages()[0] || (await ctx2.context.newPage());
  await serve(ctx2.context, URL, HTML);
  await page2.goto(URL, { waitUntil: "domcontentloaded" });
  const vis = await until(
    () =>
      page2.evaluate(() =>
        Object.fromEntries(["u0000000001", "u0000000002", "u0000000003", "u0000000004", "u0000000005"].map((id) => [id, document.querySelector(`[data-qa="${id}"]`)?.getAttribute("data-shoo-hide") || null])),
      ),
    (m) => m.u0000000001 === "channel" && m.u0000000002 === "word" && m.u0000000004 === "word",
    5000,
  );
  check('0.3.0 hides old channel, matches curly apostrophe (here’s), reads "news" as whole word, and respects allow', vis.ok && vis.value.u0000000003 === null && vis.value.u0000000005 === null, vis.value);

  // Verify upgraded list page renders 0.2.0 entries + new 0.3.0 controls (commentWords off, word-until selectors, Find on YouTube link, rateCard stays dismissed)
  const listPage = await openExtensionPage(ctx2, "list.html");
  const ui = await listPage.evaluate(() => ({
    channels: document.querySelectorAll("#channels li").length,
    words: document.querySelectorAll("#words li").length,
    allow: document.querySelectorAll("#allow li").length,
    commentWordsChecked: Boolean(document.getElementById("commentWordsOpt")?.checked),
    wordUntilCount: document.querySelectorAll("#words select.word-until").length,
    findYtCount: document.querySelectorAll("#channels a.find-yt").length,
    rateHidden: Boolean(document.getElementById("rateCard")?.hidden),
    reads: [...document.querySelectorAll("#words .reads")].map((n) => n.textContent.trim()),
  }));
  check(
    "0.3.0 list page shows upgraded entries + new 0.3.0 controls (commentWords off, word-until selects, Find on YouTube on name-only row, rateCard stays dismissed)",
    ui.channels === 3 && ui.words === 3 && ui.allow === 1 && !ui.commentWordsChecked && ui.wordUntilCount === 3 && ui.findYtCount === 1 && ui.rateHidden && ui.reads.length === 1,
    ui,
  );

  await finish(ctx2, check);
} finally {
  if (existsSync(SLOT)) rmSync(SLOT, { recursive: true, force: true });
  if (existsSync(PROFILE)) rmSync(PROFILE, { recursive: true, force: true });
}
