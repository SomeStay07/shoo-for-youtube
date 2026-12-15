import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, OUT } from "./harness.mjs";
import { gridLockup, gridPage, realLockup, realPage, searchPage, searchShelf, shelfGridVideo, subsLockup, subsPage, serve } from "./fixtures.mjs";

const { check } = reporter("grid-press");
const ctx = await launch({ name: "grid-press", width: 1728, height: 1000 });
await closeWelcome(ctx);
const URL = "https://www.youtube.com/feed/subscriptions";
const cards = [
  gridLockup({ vid: "p000000000a", title: "Pressed while YouTube redraws the card", handle: "@pressa", name: "Press A", rest: [] }),
  gridLockup({ vid: "p000000000b", title: "Corner ⊘ over the thumbnail", handle: "@pressb", name: "Press B", rest: ["1K", "1 hour ago"] }),
  gridLockup({ vid: "p000000000c", title: "Pointer rests on ⊘ while YouTube redraws", handle: "@pressc", name: "Press C", rest: [] }),
];
await serve(ctx.context, URL, gridPage(cards, "subscriptions"));
const REAL_URL = "https://www.youtube.com/feed/subscriptions?shoo-real=1";
await serve(ctx.context, REAL_URL, realPage([
  realLockup({ vid: "r000000000a", title: "How a quiet morning routine changed the way I work, two lines long", handle: "@shortname", name: "Brightside", views: ["8.4K views", "11 minutes ago"] }),
  realLockup({ vid: "r000000000b", title: "One-line title", handle: "@longname", name: "A very long channel name that keeps going on", views: ["2K views", "1 day ago"] }),
], { subtype: "subscriptions", width: 1728 }));
const page = ctx.context.pages()[0] || (await ctx.context.newPage());
const card = (vid) => `[data-qa="${vid}"]`;

async function open(url = URL) {
  await setList(ctx, null);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    window.__opened = [];
    document.addEventListener("click", (e) => {
      const a = e.target instanceof Element && e.target.closest('a[href^="/watch"]');
      if (!a) return;
      window.__opened.push(a.getAttribute("href"));
      e.preventDefault();
    }, true);
  });
  await sleep(800);
}

const btnState = (vid) => page.evaluate((s) => {
  const c = document.querySelector(s);
  const b = c.querySelector(".shoo-btn");
  if (!b || !b.checkVisibility({ opacityProperty: true })) return { placed: false };
  const r = b.getBoundingClientRect();
  const k = [...c.querySelectorAll("button, [role=button]")].filter((x) => x !== b && x.getBoundingClientRect().width).map((x) => x.getBoundingClientRect());
  const gap = (x) => Math.hypot(Math.max(x.left - r.right, r.left - x.right, 0), Math.max(x.top - r.bottom, r.top - x.bottom, 0));
  return { placed: true, kind: b.classList.contains("shoo-pin") ? "after-name" : b.classList.contains("shoo-float") ? "corner" : "inline", x: r.left + r.width / 2, y: r.top + r.height / 2, minGap: k.length ? Math.round(Math.min(...k.map(gap))) : null };
}, card(vid));

const addKebabAt = (vid, left) => page.evaluate(([s, left]) => {
  const meta = document.querySelector(`${s} yt-lockup-metadata-view-model`);
  const x = left - meta.getBoundingClientRect().left;
  meta.insertAdjacentHTML("beforeend", `<div class="menu redraw" style="position:absolute;left:${x}px;top:24px"><button class="kebab" style="position:static" aria-label="More actions">⋮</button></div>`);
}, [card(vid), left]);

const opened = () => page.evaluate(() => window.__opened.slice());
const listed = (handle) => until(() => getList(ctx), (l) => l?.channels?.some((c) => c.handle === handle), 2000);

await open();
await page.hover(`${card("p000000000a")} h3`);
const a0 = await until(() => btnState("p000000000a"), (v) => v.placed && v.kind === "after-name", 3000);
await page.mouse.move(a0.value.x, a0.value.y, { steps: 4 });
await sleep(200);
await page.mouse.down();
await addKebabAt("p000000000a", a0.value.x + 14);
await sleep(300);
const a1 = await btnState("p000000000a");
await page.mouse.up();
const aList = await listed("@pressa");
check("press on ⊘, YouTube redraws the card before release (a ⋮ lands next to ⊘): ⊘ stays under the pointer and the click hides that channel", a0.ok && a1.placed && Math.abs(a1.x - a0.value.x) < 1 && Math.abs(a1.y - a0.value.y) < 1 && aList.ok && (await opened()).length === 0, { before: a0.value, during: a1, listed: aList.value?.channels?.map((c) => c.handle), opened: await opened() });

await open(REAL_URL);
const thumb = await page.evaluate((s) => {
  const r = document.querySelector(`${s} .thumb`).getBoundingClientRect();
  return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
}, card("r000000000b"));
await page.mouse.move(thumb.x, thumb.y, { steps: 4 });
await sleep(700);
const bState = await until(() => page.evaluate((s) => {
  const b = document.querySelector(`${s} .shoo-btn`);
  if (!b || !b.checkVisibility({ opacityProperty: true })) return null;
  const r = b.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, corner: b.classList.contains("shoo-float"), overThumb: r.top < document.querySelector(`${s} .thumb`).getBoundingClientRect().bottom };
}, card("r000000000b")), Boolean, 2000);
if (bState.value) await page.mouse.move(bState.value.x, bState.value.y, { steps: 4 });
await sleep(700);
const bUnder = bState.value && await page.evaluate(([x, y]) => {
  const at = document.elementFromPoint(x, y);
  return at?.closest(".shoo-btn") ? "⊘" : at?.closest("#video-preview") ? "YouTube's hover preview" : at?.tagName;
}, [bState.value.x, bState.value.y]);
if (bState.value) await page.mouse.click(bState.value.x, bState.value.y);
const bList = await listed("@longname");
const bOpened = await opened();
check("YouTube's hover preview over the thumbnail (700 ms on the card, then 700 ms on ⊘): ⊘ sits below the thumbnail, the click hides the channel and never opens the video", Boolean(bState.value) && !bState.value.overThumb && bUnder === "⊘" && bList.ok && bOpened.length === 0, { spot: bState.value, under: bUnder, listed: bList.value?.channels?.map((c) => c.handle), opened: bOpened });

await open();
await page.hover(`${card("p000000000c")} h3`);
const c0 = await until(() => btnState("p000000000c"), (v) => v.placed && v.kind === "after-name", 3000);
await page.mouse.move(c0.value.x, c0.value.y, { steps: 4 });
await sleep(200);
await addKebabAt("p000000000c", c0.value.x + 14);
await sleep(300);
const c1 = await btnState("p000000000c");
await page.hover(`${card("p000000000c")} h3`);
const c2 = await until(() => btnState("p000000000c"), (v) => !v.placed || (v.minGap !== null && v.minGap >= 24), 2000, 50);
check("⊘ doesn't move while the pointer is on it; once the pointer leaves it, ⊘ gets off the late ⋮: ≥ 24 px away, or no ⊘ when nothing fits (here: none, never the thumbnail corner)", c0.ok && c1.placed && Math.abs(c1.x - c0.value.x) < 1 && c2.ok && !c2.value.placed, { before: c0.value, hovered: c1, left: c2.value });
const none = await getList(ctx);
check("no channel was hidden by just resting on ⊘", !(none?.channels?.length), none?.channels?.map((c) => c.handle));

const kebabs = () => page.evaluate(() => window.__kebab || 0);
for (const [dx, dy, side] of [[-2, 0, "to the left of"], [0, -2, "above"], [0, 2, "below"], [2, 0, "to the right (toward the late ⋮) of"]]) {
  await open();
  await page.evaluate(() => document.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest(".kebab")) window.__kebab = (window.__kebab || 0) + 1;
  }, true));
  await page.hover(`${card("p000000000c")} h3`);
  const h0 = await until(() => btnState("p000000000c"), (v) => v.placed && v.kind === "after-name", 3000);
  await page.mouse.move(h0.value.x, h0.value.y, { steps: 4 });
  await sleep(200);
  await addKebabAt("p000000000c", h0.value.x + 14);
  await sleep(300);
  const held = await btnState("p000000000c");
  const edge = await page.evaluate((s) => {
    const r = document.querySelector(`${s} .shoo-btn`).getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  }, card("p000000000c"));
  const x = dx < 0 ? edge.left + dx : dx > 0 ? edge.right + dx : (edge.left + edge.right) / 2;
  const y = dy < 0 ? edge.top + dy : dy > 0 ? edge.bottom + dy : (edge.top + edge.bottom) / 2;
  await page.mouse.click(x, y);
  await sleep(400);
  const after = await getList(ctx);
  const nav = await opened();
  check(`a click 2 px ${side} of a held ⊘ neither opens the video nor hides a channel`, h0.ok && held.placed && Math.abs(held.x - h0.value.x) < 1 && nav.length === 0 && !(after?.channels?.length), { held, click: [Math.round(x), Math.round(y)], opened: nav, listed: after?.channels?.map((c) => c.handle), kebabClicks: await kebabs() });
}

await open();
await page.hover(`${card("p000000000a")} h3`);
const s0 = await until(() => btnState("p000000000a"), (v) => v.placed && v.kind === "after-name", 3000);
await page.mouse.move(s0.value.x, s0.value.y, { steps: 4 });
await sleep(200);
await page.evaluate((s) => {
  const c = document.querySelector(s);
  c.querySelector("a.avatar").setAttribute("href", "/@swapped");
  c.querySelector("yt-content-metadata-view-model [role=group] > span").textContent = "Swapped Channel";
  c.querySelector("h3").setAttribute("title", "Another video");
}, card("p000000000a"));
await sleep(400);
const s1 = await btnState("p000000000a");
await page.mouse.click(s0.value.x, s0.value.y);
await sleep(600);
const swapped = await getList(ctx);
check("YouTube reuses a held card for another channel while the pointer rests on ⊘: ⊘ goes away and the click hides neither channel", !s1.placed && !(swapped?.channels?.length) && (await opened()).length === 0, { before: s0.value, after: s1, listed: swapped?.channels?.map((c) => c.handle), opened: await opened() });

for (const [label, script] of [
  ["a right-button press on ⊘ (the context menu takes the release)", (b) => b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 2, buttons: 2, pointerType: "mouse" }))],
  ["a press on ⊘, then the window loses focus before the release (Cmd+Tab)", (b) => {
    b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, buttons: 1, pointerType: "mouse" }));
    window.dispatchEvent(new Event("blur"));
  }],
]) {
  await open();
  await page.hover(`${card("p000000000c")} h3`);
  const p0 = await until(() => btnState("p000000000c"), (v) => v.placed && v.kind === "after-name", 3000);
  await page.evaluate(`(${script})(document.querySelector('[data-qa="p000000000c"] .shoo-btn'))`);
  await sleep(100);
  await addKebabAt("p000000000c", p0.value.x + 14);
  const p1 = await until(() => btnState("p000000000c"), (v) => !v.placed || (v.minGap !== null && v.minGap >= 24), 2000, 50);
  check(`${label}: ⊘ isn't left held, it still gets off a late ⋮ (here: no room left, so no ⊘)`, p0.ok && p1.ok, { before: p0.value, after: p1.value });
}

const focusState = (vid) => page.evaluate((s) => {
  const a = document.activeElement;
  const c = document.querySelector(s);
  const b = c.querySelector(".shoo-btn");
  return { on: a?.matches(".shoo-btn") ? "⊘" : a?.matches("h3 a") && c.contains(a) ? "title" : a?.tagName || null, visible: Boolean(b?.checkVisibility()), ring: Boolean(a?.matches(":focus-visible")) };
}, card(vid));
async function tabToButton(vid) {
  await page.mouse.move(1, 1);
  await page.focus(`${card(vid)} h3 a`);
  for (let i = 0; i < 4 && (await focusState(vid)).on !== "⊘"; i++) await page.keyboard.press("Tab");
  return until(() => btnState(vid), (v) => v.placed && v.kind === "after-name", 2000);
}

await open();
const k0 = await tabToButton("p000000000c");
const kFocus = await focusState("p000000000c");
await addKebabAt("p000000000c", k0.value.x + 14);
await sleep(400);
const k1 = await focusState("p000000000c");
check("keyboard focus on ⊘ while YouTube draws a late ⋮ next to it: ⊘ keeps focus and stays visible (no re-pin to none under the focus ring)", k0.ok && kFocus.on === "⊘" && k1.on === "⊘" && k1.visible, { before: kFocus, after: k1 });
await page.keyboard.press("Shift+Tab");
await sleep(300);
const k2 = await btnState("p000000000c");
check("…once focus leaves ⊘, it gets off the late ⋮ (here: no room, so no ⊘)", !k2.placed || (k2.minGap !== null && k2.minGap >= 24), k2);

await open();
const u0 = await tabToButton("p000000000c");
const metaLeft = await page.evaluate((s) => document.querySelector(`${s} yt-lockup-metadata-view-model`).getBoundingClientRect().left, card("p000000000c"));
await page.keyboard.press("Enter");
const uHidden = await listed("@pressc");
const uUndo = await until(() => page.evaluate(() => document.activeElement?.closest(".shoo-line") ? "undo" : null), Boolean, 2000);
await page.evaluate(([s, x]) => {
  document.querySelector(`${s} yt-lockup-metadata-view-model`).insertAdjacentHTML("beforeend", `<div class="menu redraw" style="position:absolute;left:${x}px;top:24px"><button class="kebab" style="position:static" aria-label="More actions">⋮</button></div>`);
}, [card("p000000000c"), u0.value ? u0.value.x + 14 - metaLeft : 0]);
await sleep(300);
await page.keyboard.press("Enter");
const uBack = await until(() => getList(ctx), (l) => !l?.channels?.length, 2000);
await sleep(300);
const u1 = await focusState("p000000000c");
check("Undo by keyboard on a card where ⊘ no longer fits (a late ⋮ took its spot): focus lands on the card's title link, never on a hidden ⊘ or the page", u0.ok && uHidden.ok && uUndo.ok && uBack.ok && u1.on === "title", { undoFocused: uUndo.value, after: u1 });

const SHELF_URL = "https://www.youtube.com/results?search_query=shoo+shelf+fixture";
await serve(ctx.context, SHELF_URL, searchPage([searchShelf([
  shelfGridVideo({ vid: "s000000000a", title: "Collab lyrics video in a search shelf", handle: "@creativchaos", name: "Creative Chaos", byline: true }),
  shelfGridVideo({ vid: "s000000000b", title: "Plain video in a search shelf", handle: "@plainshelf", name: "Plain Shelf" }),
])]));
await setList(ctx, null);
await page.goto(SHELF_URL, { waitUntil: "domcontentloaded" });
await sleep(800);
const shelfBtn = async (vid) => {
  await page.mouse.move(1, 1);
  await sleep(200);
  await page.hover(`${card(vid)} #video-title`);
  await sleep(600);
  return page.evaluate((s) => {
    const c = document.querySelector(s);
    const b = c.querySelector(".shoo-btn");
    if (!b) return { here: false };
    const r = b.getBoundingClientRect();
    const t = c.querySelector("#thumbnail").getBoundingClientRect();
    return { here: true, visible: b.checkVisibility({ opacityProperty: true }), corner: b.classList.contains("shoo-float"), none: b.classList.contains("shoo-none"), overThumb: r.bottom > t.top && r.top < t.bottom && r.right > t.left && r.left < t.right };
  }, card(vid));
};
const sa = await shelfBtn("s000000000a");
const sb = await shelfBtn("s000000000b");
check("search shelf card whose name is only in #byline-container #attributed-channel-name (live: \"Taylor Swift lyrics\" shelf, collab): no ⊘ in the thumbnail corner, no ⊘ at all", sa.here && !sa.corner && !sa.visible, sa);
check("…a shelf card with a visible channel name still gets its ⊘, off the thumbnail", sb.here && sb.visible && !sb.corner && !sb.overThumb, sb);

const SUBS_R1 = "https://www.youtube.com/feed/subscriptions?shoo-r1=1";
await serve(ctx.context, SUBS_R1, subsPage([
  subsLockup({ vid: "q000000000c", title: "Премьера", handle: "@premiere", name: "Премьерный канал", views: "Премьера", when: "8 дек. 2026 г., 18:00", gap: 32, notify: true }),
  subsLockup({ vid: "q000000000b", title: "Совместное видео", handle: "@trichtv", name: "Трич Тв и Трич", collab: true, gap: 32 }),
  subsLockup({ vid: "q000000000a", title: "В гостях", handle: "@nastyachak", name: "Настя Чак", gap: 32 }),
  subsLockup({ vid: "q000000000d", title: "Ещё одно видео", handle: "@trichtv", name: "Трич Тв", gap: 32 }),
]));
async function openSubs() {
  await setList(ctx, null);
  await page.goto(SUBS_R1, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    window.__opened = [];
    window.__hits = { avatar: 0, stack: 0, notify: 0 };
    document.addEventListener("click", (e) => {
      if (!(e.target instanceof Element)) return;
      if (e.target.closest(".ytSpecAvatarShapeButton")) window.__hits.avatar++;
      if (e.target.closest("yt-avatar-stack-view-model")) window.__hits.stack++;
      if (e.target.closest(".notify")) window.__hits.notify++;
      const a = e.target.closest('a[href^="/watch"]');
      if (a) {
        window.__opened.push(a.getAttribute("href"));
        e.preventDefault();
      }
    }, true);
  });
  await sleep(600);
}
const hits = () => page.evaluate(() => ({ ...window.__hits, opened: window.__opened.slice() }));
const hidden = (vid) => page.evaluate((s) => document.querySelector(s).hasAttribute("data-shoo-hide"), card(vid));
async function pressShown(vid) {
  await page.mouse.move(1, 1);
  await page.hover(`${card(vid)} h3`);
  const g = await until(() => page.evaluate((s) => {
    const b = document.querySelector(`${s} .shoo-btn`);
    if (!b || !b.checkVisibility({ opacityProperty: true })) return null;
    const r = b.getBoundingClientRect();
    const av = document.querySelector(`${s} yt-avatar-shape`).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, underAvatar: Math.abs((r.left + r.right) / 2 - (av.left + av.right) / 2) <= 1 && Math.round(r.top - av.bottom) === 6 };
  }, card(vid)), Boolean, 3000);
  if (g.value) {
    await page.mouse.move(g.value.x, g.value.y, { steps: 4 });
    await sleep(300);
    await page.mouse.click(g.value.x, g.value.y);
  }
  return g.value;
}
async function undo(vid) {
  await page.locator(`${card(vid)} .shoo-line button`).scrollIntoViewIfNeeded().catch(() => {});
  const b = await page.locator(`${card(vid)} .shoo-line button`).boundingBox();
  if (b) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  return Boolean(b);
}

await openSubs();
const cPress = await pressShown("q000000000b");
const cMenu = await until(() => page.evaluate((s) => [...document.querySelectorAll(`${s} .shoo-menu button`)].map((b) => b.textContent.trim()), card("q000000000b")), (m) => m.length > 0, 2000);
const cHits = await hits();
check("R1-01 collab card on the saved Subscriptions grid: ⊘ under the avatar stack; pressing it opens Shoo's picker with both channels, not YouTube's channel list, the avatar link or the video", Boolean(cPress?.underAvatar) && cMenu.ok && cMenu.value.length === 2 && cHits.stack === 0 && cHits.avatar === 0 && cHits.opened.length === 0, { press: cPress, menu: cMenu.value, hits: cHits });
if (cMenu.ok) {
  mkdirSync(join(OUT, "v0.2.0"), { recursive: true });
  const clip = await page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    const m = document.querySelector(`${s} .shoo-menu`).getBoundingClientRect();
    return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top + r.height / 2), width: r.width + 16, height: Math.max(m.bottom, r.bottom) - (r.top + r.height / 2) + 16 };
  }, card("q000000000b"));
  for (const dark of [false, true]) {
    await page.evaluate((d) => {
      document.documentElement.toggleAttribute("dark", d);
      document.body.style.background = d ? "#0f0f0f" : "";
      document.body.style.color = d ? "#f1f1f1" : "";
    }, dark);
    await page.screenshot({ path: join(OUT, "v0.2.0", `r1-picker-${dark ? "dark" : "light"}.png`), clip });
  }
  await page.evaluate(() => {
    document.documentElement.removeAttribute("dark");
    document.body.style.background = "";
    document.body.style.color = "";
  });
}
const pick = await page.locator(`${card("q000000000b")} .shoo-menu button`).first().boundingBox();
if (pick) await page.mouse.click(pick.x + pick.width / 2, pick.y + pick.height / 2);
const cListed = await until(() => getList(ctx), (l) => l?.channels?.some((c) => c.handle === "@trichtv"), 3000);
const cGone = await until(async () => [await hidden("q000000000b"), await hidden("q000000000d")], (v) => v.every(Boolean), 2000);
check("…picking the first channel lists it and hides its cards (the collab card and its other card)", Boolean(pick) && cListed.ok && cGone.ok && (await hits()).opened.length === 0, { listed: cListed.value?.channels?.map((c) => c.handle), hidden: cGone.value });
const cUndo = await undo("q000000000b");
const cBack = await until(() => getList(ctx), (l) => !l?.channels?.length, 3000);
const cShown = await until(async () => [await hidden("q000000000b"), await hidden("q000000000d")], (v) => v.every((x) => !x), 2000);
check("…Undo brings both cards back", cUndo && cBack.ok && cShown.ok, { listed: cBack.value?.channels?.map((c) => c.handle), hidden: cShown.value });

await openSubs();
const pPress = await pressShown("q000000000c");
const pListed = await until(() => getList(ctx), (l) => l?.channels?.some((c) => c.handle === "@premiere"), 3000);
const pGone = await until(() => hidden("q000000000c"), Boolean, 2000);
const pHits = await hits();
check("R1-02 premiere card with «Прислать уведомление»: ⊘ under the avatar; pressing it hides the channel, the reminder is not toggled and the video doesn't open", Boolean(pPress?.underAvatar) && pListed.ok && pGone.ok && pHits.notify === 0 && pHits.avatar === 0 && pHits.opened.length === 0, { press: pPress, listed: pListed.value?.channels?.map((c) => c.handle), hits: pHits });
const pUndo = await undo("q000000000c");
const pBack = await until(() => getList(ctx), (l) => !l?.channels?.length, 3000);
const pShown = await until(() => hidden("q000000000c"), (v) => !v, 2000);
check("…Undo brings the premiere card back", pUndo && pBack.ok && pShown.ok, { listed: pBack.value?.channels?.map((c) => c.handle) });

await finish(ctx, check);
