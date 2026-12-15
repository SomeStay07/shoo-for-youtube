import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, OUT } from "./harness.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { gridLockup, gridPage, shelfLockup, shelfPage, watchGridLockup, watchGridPage, realLockup, realPage, subsLockup, subsPage, sideLockup, sidePage, serve } from "./fixtures.mjs";

const { check } = reporter("grid-lockup");
const ctx = await launch({ name: "grid-lockup", width: 1728, height: 1000 });
await closeWelcome(ctx);
const grid = [
  gridLockup({ vid: "g000000000a", title: "Long row", handle: "@ironbet", name: "ЖЕЛЕЗНАЯ СТАВКА", rest: ["48 тыс.", "Трансляция закончилась 10 ч назад", "Трансляция закончилась 10 ч назад"] }),
  gridLockup({ vid: "g000000000b", title: "Short row", handle: "@vdud", name: "вДудь", rest: ["8,4 тыс.", "11 мин. назад"] }),
  gridLockup({ vid: "g000000000c", title: "No badge", handle: "@plain", name: "Plain Channel", badge: false, rest: ["1K", "Streamed 7 hours ago, a very long piece of metadata text"] }),
  gridLockup({ vid: "g000000000d", title: "Name fills the row", handle: "@longname", name: "A very long channel name that keeps going on and on until the row runs out", rest: ["2K", "1 day ago"] }),
  gridLockup({ vid: "g000000000e", title: "Name alone on its row", handle: "@alone", name: "Alone Channel", rest: [] }),
];
const shelf = [
  shelfLockup({ vid: "s000000000a", title: "Narrow card, ⋮ above-right of the name", handle: "@diaryofaceo", name: "The Diary Of A CEO", width: 163 }),
  shelfLockup({ vid: "s000000000b", title: "Narrow card, name fills the column", handle: "@goodmythicalmorning", name: "Good Mythical Morning", width: 163 }),
  shelfLockup({ vid: "s000000000c", title: "Narrow card, short name", handle: "@vox", name: "Vox", width: 163 }),
  shelfLockup({ vid: "s000000000d", title: "Wide card, the row hugs the name and badge", handle: "@diaryofaceo2", name: "The Diary Of A CEO", width: 275 }),
  shelfLockup({ vid: "s000000000e", title: "Middle card", handle: "@drinsanity", name: "Dr Insanity", width: 219 }),
  shelfLockup({ vid: "s000000000f", title: "Middle card, no badge", handle: "@meidastouch", name: "MeidasTouch Podcast Network", badge: false, width: 219 }),
  shelfLockup({ vid: "s000000000g", title: "⋮ not drawn yet, its slot close to the badge", handle: "@diaryofaceo3", name: "The Diary Of A CEO", width: 205, menu: false }),
];
const watch = [
  watchGridLockup({ vid: "w000000000a", title: "Scatman (ski-ba-bop-ba-dop-bop) Official Video [HD] - Scatman John", handle: "@scatmanjohn", name: "Scatman John Official YouTube Channel" }),
  watchGridLockup({ vid: "w000000000b", title: "Take On Me", handle: "@aha", name: "a-ha" }),
  watchGridLockup({ vid: "w000000000c", title: "Some video", handle: "@vampsy", name: "Vampsy", badge: false }),
];
const shelfRows = ["a", "b", "c", "d"].flatMap((r, i) => [
  shelfLockup({ vid: `f${i}0000000a`, title: "Narrow card, ⋮ above-right of the name", handle: `@diaryofaceo${r}`, name: "The Diary Of A CEO", width: 163 }),
  shelfLockup({ vid: `f${i}0000000b`, title: "Narrow card, name fills the column", handle: `@goodmythical${r}`, name: "Good Mythical Morning", width: 163 }),
]);
const watchRows = [0, 1].flatMap((i) => [
  watchGridLockup({ vid: `x${i}0000000a`, title: "Scatman (ski-ba-bop-ba-dop-bop) Official Video [HD] - Scatman John", handle: `@scatman${i}`, name: "Scatman John Official YouTube Channel" }),
  watchGridLockup({ vid: `x${i}0000000b`, title: "Take On Me", handle: `@aha${i}`, name: "a-ha" }),
  watchGridLockup({ vid: `x${i}0000000c`, title: "Some video", handle: `@vampsy${i}`, name: "Vampsy", badge: false }),
  watchGridLockup({ vid: `x${i}0000000d`, title: "Never Gonna Give You Up", handle: `@rick${i}`, name: "Rick Astley" }),
  watchGridLockup({ vid: `x${i}0000000e`, title: "Africa", handle: `@toto${i}`, name: "TOTO" }),
]);
const SURFACES = [
  { key: "subscriptions grid", url: "https://www.youtube.com/feed/subscriptions", html: gridPage(grid, "subscriptions"), cards: ["g000000000a", "g000000000b", "g000000000c", "g000000000d", "g000000000e"], after: ["g000000000e"], none: ["g000000000a", "g000000000b", "g000000000c", "g000000000d"], click: ["g000000000e", "@alone"] },
  { key: "home grid", url: "https://www.youtube.com/", html: gridPage(grid, "home"), cards: ["g000000000a", "g000000000d", "g000000000e"], after: ["g000000000e"], none: ["g000000000a", "g000000000d"], click: ["g000000000e", "@alone"] },
  { key: "shelf of rich lockups (/podcasts)", url: "https://www.youtube.com/podcasts", html: shelfPage(shelf), cards: ["s000000000a", "s000000000b", "s000000000c", "s000000000d", "s000000000e", "s000000000f", "s000000000g"], after: ["s000000000c", "s000000000d"], none: ["s000000000a", "s000000000b", "s000000000f", "s000000000g"], click: ["s000000000c", "@vox"] },
  { key: "watch-page grid (kevlar_watch_grid)", url: "https://www.youtube.com/watch?v=fixturegrid", html: watchGridPage(watch), cards: ["w000000000a", "w000000000b", "w000000000c"], after: ["w000000000b", "w000000000c"], none: ["w000000000a"], click: ["w000000000b", "@aha"] },
  { key: "R1-03 /podcasts shelf in two rows, 40 px between them", url: "https://www.youtube.com/podcasts?shoo-rows=2", html: shelfPage(shelfRows, { rowGap: 40, width: 760 }), cards: ["f00000000a", "f00000000b", "f10000000a", "f10000000b", "f20000000a", "f30000000b"], after: [], foot: ["f00000000a", "f00000000b", "f10000000a", "f10000000b"], none: ["f20000000a", "f30000000b"], click: ["f00000000b", "@goodmythicala"] },
  { key: "R1-03 /podcasts carousel that clips everything below its one row (live), next shelf 40 px below", url: "https://www.youtube.com/podcasts?shoo-clip=1", html: shelfPage(shelfRows.slice(0, 2), { clip: true }), cards: ["f00000000a", "f00000000b"], after: [], none: ["f00000000a", "f00000000b"], click: null },
  { key: "R1-03 watch-page grid in two rows, 32 px between them (live 1280 px)", url: "https://www.youtube.com/watch?v=fixturegrid2", html: watchGridPage(watchRows, { rowGap: 32, width: 1500 }), cards: ["x00000000a", "x00000000b", "x10000000a"], after: ["x00000000b"], foot: ["x00000000a"], none: ["x10000000a"], click: ["x00000000a", "@scatman0"] },
];
for (const s of SURFACES) await serve(ctx.context, s.url, s.html);
const page = ctx.context.pages()[0] || (await ctx.context.newPage());
const card = (vid) => `[data-qa="${vid}"]`;
const shots = join(OUT, "v0.2.0");
mkdirSync(shots, { recursive: true });
const shoot = async (vid, name) => {
  const clip = await page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: r.width + 16, height: r.height + 48 };
  }, card(vid));
  await page.screenshot({ path: join(shots, `r1-${name}-light.png`), clip });
  await page.evaluate(() => {
    document.documentElement.setAttribute("dark", "");
    document.body.style.background = "#0f0f0f";
    document.body.style.color = "#f1f1f1";
  });
  await page.screenshot({ path: join(shots, `r1-${name}-dark.png`), clip });
  await page.evaluate(() => {
    document.documentElement.removeAttribute("dark");
    document.body.style.background = "";
    document.body.style.color = "";
  });
};

const layout = (vid) => page.evaluate((s) => {
  const c = document.querySelector(s);
  const nodes = [...c.querySelectorAll("h3, [role=group] > *")].filter((n) => !n.closest(".shoo-btn"));
  return { xy: nodes.map((n) => { const r = n.getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.top * 10) / 10, Math.round(r.width * 10) / 10]; }), height: Math.round(c.getBoundingClientRect().height) };
}, card(vid));

const geometry = (vid) => page.evaluate((s) => {
  const c = document.querySelector(s);
  const btn = c.querySelector(".shoo-btn");
  if (!btn || !btn.checkVisibility({ opacityProperty: true })) return { placed: false };
  const row = c.querySelector("yt-content-metadata-view-model [role=group]");
  const r = row.getBoundingClientRect();
  const b = btn.getBoundingClientRect();
  const clip = (x) => ({ left: Math.max(x.left, r.left), right: Math.min(x.right, r.right), top: x.top, bottom: x.bottom });
  const name = clip(row.firstElementChild.getBoundingClientRect());
  const badgeNode = row.querySelector('[aria-label="Verified"]');
  const badge = badgeNode && badgeNode.getBoundingClientRect();
  const covers = (x) => Boolean(x) && x.right > x.left && b.left < x.right && b.right > x.left && b.top < x.bottom && b.bottom > x.top;
  const gap = (x) => Math.hypot(Math.max(x.left - b.right, b.left - x.right, 0), Math.max(x.top - b.bottom, b.top - x.bottom, 0));
  const gaps = [...c.querySelectorAll("button, [role=button]")].filter((x) => x !== btn && x.getBoundingClientRect().width).map((x) => Math.round(gap(x.getBoundingClientRect())));
  const k = c.getBoundingClientRect();
  const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return {
    placed: true,
    kind: btn.classList.contains("shoo-foot") ? "under-text" : btn.classList.contains("shoo-pin") ? "after-name" : btn.classList.contains("shoo-float") ? "corner" : "inline",
    belowText: Math.round(b.top - Math.max(...[...c.querySelectorAll("h3, [role=group]")].map((x) => x.getBoundingClientRect().bottom))),
    nextRowGap: (() => {
      const tops = [...document.querySelectorAll(c.tagName)].filter((x) => x !== c).map((x) => x.getBoundingClientRect()).filter((x) => x.top >= k.bottom - 1 && x.left < k.right && x.right > k.left).map((x) => x.top);
      return tops.length ? Math.round(Math.min(...tops) - b.bottom) : null;
    })(),
    coversName: covers(name),
    coversBadge: covers(badge),
    coversRow: [...row.children].filter((x) => x !== row.firstElementChild && x !== badgeNode).map((x) => clip(x.getBoundingClientRect())).some((x) => x.right - x.left > 0 && b.left < x.right + 4 && b.right > x.left - 4 && b.top < x.bottom && b.bottom > x.top),
    minGap: gaps.length ? Math.min(...gaps) : null,
    onTop: Boolean(at && btn.contains(at)),
    inCard: b.left >= k.left - 0.5 && b.right <= k.right + 0.5 && b.top >= k.top - 4 && b.bottom <= k.bottom + 4,
    afterEnd: Math.round(b.left - (badge || name).right),
    btn: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)],
  };
}, card(vid));

for (const s of SURFACES) {
  await setList(ctx, null);
  await page.goto(s.url, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => document.querySelectorAll(".kebab").forEach((k) => k.addEventListener("click", () => (window.__kebabClicks = (window.__kebabClicks || 0) + 1))));
  await sleep(800);
  for (const vid of s.cards) {
    await page.mouse.move(1, 1);
    await sleep(150);
    const before = await layout(vid);
    await page.hover(`${card(vid)} h3`);
    const wantNone = s.none?.includes(vid);
    const wantFoot = s.foot?.includes(vid);
    const g = wantNone ? { value: (await sleep(700), await geometry(vid)) } : await until(() => geometry(vid), (v) => v.placed, 3000);
    await sleep(150);
    const during = await layout(vid);
    const v = g.value;
    const title = await page.evaluate((sel) => document.querySelector(`${sel} h3`).getAttribute("title"), card(vid));
    const wantAfter = s.after.includes(vid);
    const ok = wantNone ? !v.placed : v.placed && v.kind !== "corner" && v.onTop && (wantFoot || v.inCard) && !v.coversName && !v.coversBadge && !v.coversRow && (v.minGap === null || v.minGap >= 24) && (wantAfter ? v.kind === "after-name" && v.afterEnd >= 0 && v.afterEnd <= 8 : true) && (wantFoot ? v.kind === "under-text" && v.belowText >= 0 && v.belowText <= 4 && v.nextRowGap !== null && v.nextRowGap >= 8 : true);
    check(`${s.key}, "${title}": ${wantNone ? "no room after the name and nothing below the card to hang into: no ⊘ on this card, never the thumbnail corner" : wantFoot ? "no room after the name: ⊘ at the text start, ≤ 4 px under the last row, ≥ 8 px clear of the next row, covers no text, ≥ 24 px from every YouTube button" : `⊘ ${wantAfter ? "right after the name and badge" : "visible, not in the thumbnail corner"}, covers neither the name, the badge nor the views and date after them (4 px clear), ≥ 24 px from every YouTube button`} (${v.placed ? v.kind : "none"})`, ok, v);
    if (wantFoot && ok && s.url.includes("fixturegrid2")) await shoot(vid, "foot");
    const shift = Math.max(0, ...before.xy.flatMap((p, i) => p.map((x, j) => Math.abs(x - (during.xy[i]?.[j] ?? Infinity)))));
    check(`${s.key}, "${title}": showing ⊘ on hover moves no text (0 px) and keeps the card height`, shift === 0 && before.xy.length === during.xy.length && before.height === during.height, { shift, before: before.height, during: during.height });
  }
  if (!s.click) continue;
  const [vid, handle] = s.click;
  await page.mouse.move(1, 1);
  await sleep(150);
  await page.hover(`${card(vid)} h3`);
  await sleep(300);
  const box = await page.locator(`${card(vid)} .shoo-btn`).boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const listed = await until(() => getList(ctx), (l) => l?.channels?.some((c) => c.handle === handle), 3000);
  const kebabClicks = await page.evaluate(() => window.__kebabClicks || 0);
  check(`${s.key}: a click at the centre of ⊘ hides that channel (${handle}) and doesn't open ⋮`, Boolean(box) && listed.ok && kebabClicks === 0, { box, listed: listed.value?.channels?.map((c) => c.handle), kebabClicks });
}

await setList(ctx, null);
await page.goto(SURFACES[2].url, { waitUntil: "domcontentloaded" });
await sleep(600);
await page.evaluate(() => document.querySelector('[data-qa="s000000000d"] .menu').remove());
await page.hover(`${card("s000000000d")} h3`);
const first = await until(() => geometry("s000000000d"), (v) => v.placed, 3000);
await page.evaluate((left) => {
  const meta = document.querySelector('[data-qa="s000000000d"] yt-lockup-metadata-view-model');
  meta.insertAdjacentHTML("beforeend", `<div class="menu" style="left:${left}px;top:0"><button class="kebab" aria-label="More actions">⋮</button></div>`);
}, first.value.placed ? first.value.btn[2] - (await page.evaluate(() => document.querySelector('[data-qa="s000000000d"] yt-lockup-metadata-view-model').getBoundingClientRect().left)) + 4 : 0);
const late = await until(() => geometry("s000000000d"), (v) => !v.placed || v.minGap >= 24, 2000, 50);
check("⋮ drawn by YouTube after ⊘ was placed (lazy menu on first hover): ⊘ keeps ≥ 24 px from it or goes away, never on the name, badge or thumbnail", first.value.placed && late.ok && (!late.value.placed || (late.value.kind !== "corner" && !late.value.coversName && !late.value.coversBadge)), { first: first.value, late: late.value });

await setList(ctx, null);
await page.goto(SURFACES[0].url, { waitUntil: "domcontentloaded" });
await page.evaluate(() => {
  window.__opened = [];
  document.addEventListener("click", (e) => {
    const a = e.target instanceof Element && e.target.closest('a[href^="/watch"]');
    if (a) {
      window.__opened.push(a.getAttribute("href"));
      e.preventDefault();
    }
  }, true);
});
await sleep(600);
await page.hover(`${card("g000000000d")} h3`);
await sleep(700);
const corner = await page.evaluate((s) => {
  const c = document.querySelector(s).getBoundingClientRect();
  return { x: c.left + 18, y: c.top + 18, shown: [...document.querySelectorAll(`${s} .shoo-btn`)].filter((b) => b.checkVisibility()).length };
}, card("g000000000d"));
await page.mouse.click(corner.x, corner.y);
await sleep(400);
const afterCorner = await getList(ctx);
check("card with no room after the name: no ⊘ anywhere on it, and a click at the old thumbnail-corner spot hides nothing", corner.shown === 0 && !(afterCorner?.channels?.length), { shown: corner.shown, listed: afterCorner?.channels?.map((c) => c.handle), opened: await page.evaluate(() => window.__opened) });

const REAL = [
  realLockup({ vid: "r000000000a", title: "How a quiet morning routine changed the way I work, two lines long", handle: "@shortname", name: "Brightside", views: ["8.4K views", "11 minutes ago"] }),
  realLockup({ vid: "r000000000b", title: "One-line title", handle: "@longname", name: "A very long channel name that keeps going on", views: ["2K views", "1 day ago"] }),
  realLockup({ vid: "r000000000c", title: "Разбор матча: что пошло не так во втором тайме и почему", handle: "@ironbet", name: "ЖЕЛЕЗНАЯ СТАВКА", views: ["48 тыс. зрителей", "Трансляция закончилась 10 ч назад"] }),
  realLockup({ vid: "r000000000d", title: "Plain channel, no badge, a long title that wraps to the second line", handle: "@plain", name: "Plain Channel Network", badge: false, views: ["1.2M views", "3 years ago"] }),
  realLockup({ vid: "r000000000e", title: "No avatar column on this card", handle: "@noavatar", name: "A channel whose name runs all the way to the menu button", views: ["5K views", "2 days ago"], avatar: false }),
];
const realGeometry = (vid) => page.evaluate((s) => {
  const c = document.querySelector(s);
  const btn = c.querySelector(".shoo-btn");
  if (!btn || !btn.checkVisibility({ opacityProperty: true })) return { placed: false };
  const b = btn.getBoundingClientRect();
  const k = c.getBoundingClientRect();
  const thumb = c.querySelector(".thumb").getBoundingClientRect();
  const av = c.querySelector(".avatar")?.getBoundingClientRect();
  const kebab = c.querySelector(".kebab").getBoundingClientRect();
  const gap = (x) => Math.hypot(Math.max(x.left - b.right, b.left - x.right, 0), Math.max(x.top - b.bottom, b.top - x.bottom, 0));
  const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return {
    placed: true,
    kind: btn.classList.contains("shoo-float") ? "corner" : av && Math.abs((b.left + b.right) / 2 - (av.left + av.right) / 2) <= 1 && b.top >= av.bottom + 5 ? "under-avatar" : btn.classList.contains("shoo-pin") ? "after-name" : "other",
    overThumb: b.top < thumb.bottom,
    belowCard: Math.round(b.bottom - k.bottom),
    kebabGap: Math.round(gap(kebab)),
    onTop: Boolean(at && btn.contains(at)),
  };
}, card(vid));
for (const width of [1000, 1280, 1728]) {
  const url = `https://www.youtube.com/?shoo-real=${width}`;
  await serve(ctx.context, url, realPage(REAL, { subtype: "home", width }));
  await page.setViewportSize({ width, height: 1000 });
  await setList(ctx, null);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await sleep(600);
  for (const r of REAL) {
    const vid = /data-qa="(\w+)"/.exec(r)[1];
    await page.mouse.move(1, 1);
    await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), card(vid));
    await sleep(150);
    await page.hover(`${card(vid)} h3`);
    const avatar = vid !== "r000000000e";
    const g = avatar ? await until(() => realGeometry(vid), (v) => v.placed, 3000) : { value: (await sleep(700), await realGeometry(vid)) };
    const v = g.value;
    const ok = avatar ? v.placed && v.kind === "under-avatar" && !v.overThumb && v.belowCard <= 8 && v.kebabGap >= 24 && v.onTop : !v.placed || (v.kind === "after-name" && !v.overThumb && v.kebabGap >= 24 && v.onTop);
    check(`2-row grid at ${width} px, ${avatar ? `card ${vid}: ⊘ centred under the channel avatar, below the thumbnail, ≤ 8 px below the card, ≥ 24 px from ⋮` : "card without an avatar: ⊘ after the name or none, never over the thumbnail"} (${v.placed ? v.kind : "none"})`, ok, v);
  }
}
const SUBS_URL = "https://www.youtube.com/feed/subscriptions?shoo-live=1728";
await serve(ctx.context, SUBS_URL, subsPage([
  subsLockup({ vid: "l000000000a", title: "В гостях в итальянской квартире", handle: "@nastyachak", name: "Настя Чак" }),
  subsLockup({ vid: "l000000000b", title: "Совместное видео", handle: "@trichtv", name: "Трич Тв и Трич", collab: true }),
]));
await page.setViewportSize({ width: 1728, height: 1000 });
await setList(ctx, null);
await page.goto(SUBS_URL, { waitUntil: "domcontentloaded" });
await page.evaluate(() => {
  window.__avatarClicks = 0;
  document.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest(".ytSpecAvatarShapeButton")) window.__avatarClicks++;
  }, true);
});
await sleep(600);
const subsGeometry = (vid) => page.evaluate((s) => {
  const c = document.querySelector(s);
  const btn = c.querySelector(".shoo-btn");
  if (!btn || !btn.checkVisibility({ opacityProperty: true })) return { placed: false };
  const b = btn.getBoundingClientRect();
  const k = c.getBoundingClientRect();
  const av = c.querySelector("yt-avatar-shape").getBoundingClientRect();
  const row = c.querySelector("[role=group]");
  const texts = [...row.children].filter((x) => x.getBoundingClientRect().width).map((x) => x.getBoundingClientRect());
  const kebab = c.querySelector(".kebab").getBoundingClientRect();
  const gap = (x) => Math.hypot(Math.max(x.left - b.right, b.left - x.right, 0), Math.max(x.top - b.bottom, b.top - x.bottom, 0));
  const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return {
    placed: true,
    kind: Math.abs((b.left + b.right) / 2 - (av.left + av.right) / 2) <= 1 && b.top >= av.bottom + 5 ? "under-avatar" : btn.classList.contains("shoo-pin") ? "after-name" : "other",
    coversRow: texts.some((x) => b.left < x.right + 4 && b.right > x.left - 4 && b.top < x.bottom && b.bottom > x.top),
    belowCard: Math.round(b.bottom - k.bottom),
    kebabGap: Math.round(gap(kebab)),
    avatarGap: Math.round(gap(av)),
    onTop: Boolean(at && btn.contains(at)),
    btn: [Math.round(b.left - k.left), Math.round(b.top - k.top)],
  };
}, card(vid));
await page.mouse.move(1, 1);
await page.hover(`${card("l000000000a")} h3`);
const la = await until(() => subsGeometry("l000000000a"), (v) => v.placed, 3000);
check("live Subs card at 1728 px (avatar is yt-avatar-shape with its own role=button inside, name · ▷ views · date on one row): ⊘ centred 6 px under the avatar, covers no row text, ≤ 8 px below the card, ≥ 24 px from ⋮", la.ok && la.value.kind === "under-avatar" && !la.value.coversRow && la.value.belowCard <= 8 && la.value.kebabGap >= 24 && la.value.onTop, la.value);
if (la.ok) await page.mouse.click(...(await page.locator(`${card("l000000000a")} .shoo-btn`).boundingBox().then((x) => [x.x + x.width / 2, x.y + x.height / 2])));
const lListed = await until(() => getList(ctx), (l) => l?.channels?.some((c) => c.handle === "@nastyachak"), 3000);
check("…a click at the centre of that ⊘ hides the channel and doesn't open the avatar's channel link", lListed.ok && (await page.evaluate(() => window.__avatarClicks)) === 0, { listed: lListed.value?.channels?.map((c) => c.handle), avatarClicks: await page.evaluate(() => window.__avatarClicks) });
await setList(ctx, null);
await sleep(300);
await page.mouse.move(1, 1);
await page.hover(`${card("l000000000b")} h3`);
const lb = await until(() => subsGeometry("l000000000b"), (v) => v.placed, 3000);
check("R1-01 …a collab card (the avatar stack is one role=button): ⊘ centred 6 px under the stack, covers no row text, ≤ 8 px below the card, ≥ 24 px from ⋮", lb.ok && lb.value.kind === "under-avatar" && lb.value.avatarGap === 6 && !lb.value.coversRow && lb.value.belowCard <= 8 && lb.value.kebabGap >= 24 && lb.value.onTop, lb.value);

const TIGHT_URL = "https://www.youtube.com/feed/subscriptions?shoo-live=tight";
await serve(ctx.context, TIGHT_URL, subsPage([
  subsLockup({ vid: "t000000000a", title: "В гостях", handle: "@nastyachak", name: "Настя Чак", views: "27 тыс.", when: "1 дн. назад", gap: 32 }),
  subsLockup({ vid: "t000000000d", title: "Короткое название", handle: "@tightd", name: "Канал Д", gap: 32 }),
  subsLockup({ vid: "t000000000e", title: "Ещё одно", handle: "@tighte", name: "Канал Е", gap: 32 }),
  subsLockup({ vid: "t000000000b", title: "Совместное видео", handle: "@trichtv", name: "Трич Тв и Трич", collab: true, gap: 32 }),
  subsLockup({ vid: "t000000000c", title: "Премьера", handle: "@premiere", name: "Премьерный канал", views: "Премьера", when: "8 дек. 2026 г., 18:00", gap: 32, notify: true }),
  subsLockup({ vid: "t000000000f", title: "Внизу", handle: "@tightf", name: "Канал Ф", gap: 32 }),
]));
await setList(ctx, null);
await page.goto(TIGHT_URL, { waitUntil: "domcontentloaded" });
await page.evaluate(() => {
  window.__avatarClicks = 0;
  window.__opened = [];
  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element)) return;
    if (e.target.closest(".ytSpecAvatarShapeButton")) window.__avatarClicks++;
    const a = e.target.closest('a[href^="/watch"]');
    if (a) {
      window.__opened.push(a.getAttribute("href"));
      e.preventDefault();
    }
  }, true);
});
await sleep(600);
const tightLayout = await page.evaluate(() => {
  const k = document.querySelector('[data-qa="t000000000a"]').getBoundingClientRect();
  const meta = document.querySelector('[data-qa="t000000000a"] .text').getBoundingClientRect();
  const below = document.querySelector('[data-qa="t000000000b"]').getBoundingClientRect();
  return { boxBottom: Math.round(k.bottom), metaBottom: Math.round(meta.bottom), gap: Math.round(below.top - k.bottom), oneLine: document.querySelector('[data-qa="t000000000a"] h3').getBoundingClientRect().height <= 22 };
});
const tightGeometry = async (vid) => ({ ...(await subsGeometry(vid)), ...(await page.evaluate((s) => {
  const b = document.querySelector(`${s} .shoo-btn`)?.getBoundingClientRect();
  const c = document.querySelector(s);
  const col = [...document.querySelectorAll("ytd-rich-item-renderer")].find((x) => x !== c && Math.abs(x.getBoundingClientRect().left - c.getBoundingClientRect().left) < 1 && x.getBoundingClientRect().top > c.getBoundingClientRect().bottom);
  return { nextRowGap: b && col ? Math.round(col.getBoundingClientRect().top - b.bottom) : null };
}, card(vid))) });
await page.mouse.move(1, 1);
await page.hover(`${card("t000000000a")} h3`);
const ta = await until(() => tightGeometry("t000000000a"), (v) => v.placed, 3000);
check(`live Subs row where every title is one line (card bottom = metadata bottom, 32 px margin below): ⊘ centred under the avatar, hangs into the gap below the card, ≥ 8 px clear of the next row, covers no row text, ≥ 24 px from ⋮ (${ta.value.placed ? ta.value.kind : "none"})`, tightLayout.oneLine && tightLayout.boxBottom === tightLayout.metaBottom && tightLayout.gap === 32 && ta.ok && ta.value.kind === "under-avatar" && ta.value.belowCard > 8 && ta.value.nextRowGap >= 8 && !ta.value.coversRow && ta.value.kebabGap >= 24 && ta.value.onTop, { layout: tightLayout, ...ta.value });
if (ta.ok) {
  await page.mouse.move(1, 1);
  await sleep(300);
  const av = await page.evaluate((s) => {
    const r = document.querySelector(`${s} yt-avatar-shape`).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, card("t000000000a"));
  await page.mouse.move(av.x, av.y);
  const fadeIn = await page.evaluate((s) => {
    const b = document.querySelector(`${s} .shoo-btn`);
    const cs = getComputedStyle(b);
    return { opacity: cs.opacity, transition: cs.transitionProperty, pinned: b.classList.contains("shoo-pin") };
  }, card("t000000000a"));
  check("…a pinned ⊘ shows at full opacity the moment its card is hovered, no fade from invisible (opacity not transitioned)", fadeIn.pinned && fadeIn.opacity === "1" && !/\b(opacity|all)\b/.test(fadeIn.transition), fadeIn);
} else check("…a pinned ⊘ shows at full opacity the moment its card is hovered, no fade from invisible (opacity not transitioned)", false, "no ⊘ placed");
let held = { placed: false };
if (ta.ok) {
  const spill = await page.evaluate((s) => {
    const b = document.querySelector(`${s} .shoo-btn`).getBoundingClientRect();
    const k = document.querySelector(s).getBoundingClientRect();
    return { x: b.left + b.width / 2, y: (Math.max(b.top, k.bottom) + b.bottom) / 2, below: Math.round(b.bottom - k.bottom) };
  }, card("t000000000a"));
  await page.mouse.move(spill.x, spill.y, { steps: 4 });
  await sleep(700);
  held = { ...spill, ...(await page.evaluate(([s, x, y]) => {
    const c = document.querySelector(s);
    const b = c.querySelector(".shoo-btn");
    const at = document.elementFromPoint(x, y);
    return { visible: Boolean(b?.checkVisibility({ opacityProperty: true })), hit: Boolean(at && b?.contains(at)), boxHover: c.matches(":hover"), belowBox: y > c.getBoundingClientRect().bottom };
  }, [card("t000000000a"), spill.x, spill.y])) };
  if (held.visible && held.hit) await page.mouse.click(spill.x, spill.y);
}
const taList = await until(() => getList(ctx), (l) => l?.channels?.some((c) => c.handle === "@nastyachak"), 3000);
check("…the pointer resting 700 ms on the part of ⊘ below the card keeps it shown (the card stays :hover), and a click there hides the channel, opens neither the video nor the avatar's channel", Boolean(held.visible && held.hit && held.boxHover && held.belowBox) && taList.ok && (await page.evaluate(() => window.__avatarClicks)) === 0 && (await page.evaluate(() => window.__opened.length)) === 0, { held, listed: taList.value?.channels?.map((c) => c.handle), avatarClicks: await page.evaluate(() => window.__avatarClicks), opened: await page.evaluate(() => window.__opened) });
await setList(ctx, null);
await sleep(300);
for (const [vid, label, id] of [["t000000000b", "collab card (avatar stack)", "R1-01"], ["t000000000c", "premiere card with a «Прислать уведомление» button", "R1-02"]]) {
  await page.mouse.move(1, 1);
  await page.hover(`${card(vid)} h3`);
  const g = await until(() => tightGeometry(vid), (v) => v.placed, 3000);
  const v = { ...g.value, notifyGap: await page.evaluate((s) => {
    const b = document.querySelector(`${s} .shoo-btn`)?.getBoundingClientRect();
    const n = document.querySelector(`${s} .notify`)?.getBoundingClientRect();
    return b && n ? Math.round(Math.hypot(Math.max(n.left - b.right, b.left - n.right, 0), Math.max(n.top - b.bottom, b.top - n.bottom, 0))) : null;
  }, card(vid)) };
  const notify = vid === "t000000000c";
  check(`${id} …same one-line row, ${label}: ⊘ centred 6 px under the avatar, covers no row text, ≥ 8 px clear of the next row, ≥ 24 px from ⋮${notify ? ", ≥ 12 px from «Прислать уведомление»" : ""} (${v.placed ? v.kind : "none"})`, g.ok && v.kind === "under-avatar" && v.avatarGap === 6 && !v.coversRow && (v.nextRowGap === null || v.nextRowGap >= 8) && v.kebabGap >= 24 && v.onTop && (!notify || (v.notifyGap !== null && v.notifyGap >= 12)), v);
  if (g.ok) await shoot(vid, notify ? "premiere" : "collab");
}


const SIDE_URL = "https://www.youtube.com/watch?v=fixtureside";
await serve(ctx.context, SIDE_URL, sidePage([
  sideLockup({ vid: "d000000000a", title: "A long title that wraps over three lines in the narrow column next to the player, really long", handle: "@threeline", name: "Three Line Channel Name", lines: 3 }),
  sideLockup({ vid: "d000000000b", title: "Short title", handle: "@oneline", name: "One Line" }),
]));
await page.setViewportSize({ width: 1280, height: 1000 });
await setList(ctx, null);
await page.goto(SIDE_URL, { waitUntil: "domcontentloaded" });
await sleep(600);
const sideGeometry = (vid) => page.evaluate((s) => {
  const c = document.querySelector(s);
  const btn = c.querySelector(".shoo-btn");
  const kebab = c.querySelector(".kebab").getBoundingClientRect();
  const k = c.getBoundingClientRect();
  const text = c.querySelector(".text").getBoundingClientRect();
  if (!btn || !btn.checkVisibility({ opacityProperty: true })) return { placed: false, room: Math.round(k.bottom - text.bottom) };
  const b = btn.getBoundingClientRect();
  const gap = (x) => Math.hypot(Math.max(x.left - b.right, b.left - x.right, 0), Math.max(x.top - b.bottom, b.top - x.bottom, 0));
  const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return { placed: true, foot: btn.classList.contains("shoo-foot"), kebabGap: Math.round(gap(kebab)), belowText: Math.round(b.top - text.bottom), inCard: b.bottom <= k.bottom + 0.5, onTop: Boolean(at && btn.contains(at)), room: Math.round(k.bottom - text.bottom) };
}, card(vid));
await page.mouse.move(1, 1);
await page.hover(`${card("d000000000a")} h3`);
await sleep(700);
const sa = await sideGeometry("d000000000a");
check(`R1-06 sidebar card whose text leaves ${sa.room} px under it and whose name ends next to ⋮ (less than 24 px of room): no ⊘, never the thumbnail corner`, !sa.placed, sa);
await page.mouse.move(1, 1);
await page.hover(`${card("d000000000b")} h3`);
const sb = await until(() => sideGeometry("d000000000b"), (v) => v.placed, 3000);
check("…a sidebar card with room under its text: ⊘ there (the sidebar keeps its own order, under the text first), ≥ 24 px from ⋮, inside the card", sb.ok && sb.value.foot && sb.value.belowText >= 0 && sb.value.belowText <= 4 && sb.value.kebabGap >= 24 && sb.value.inCard && sb.value.onTop, sb.value);

const cdp = await ctx.context.newCDPSession(page);
await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
await setList(ctx, null);
await page.goto(TIGHT_URL, { waitUntil: "domcontentloaded" });
await sleep(600);
const touchOnly = await page.evaluate(() => matchMedia("(hover: none)").matches);
await page.focus(`${card("t000000000a")} h3 a`);
await sleep(700);
const tt = await subsGeometry("t000000000a");
check("touch screen (hover: none, ⊘ always shown on the last card): ⊘ never hangs more than 8 px below the card toward the next row (here: none on the one-line card)", touchOnly ? !tt.placed || tt.belowCard <= 8 : null, touchOnly ? tt : "NOT TESTABLE: touch emulation didn't switch (hover: none)");
await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
await finish(ctx, check);
