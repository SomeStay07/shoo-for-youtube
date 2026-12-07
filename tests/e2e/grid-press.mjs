import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish } from "./harness.mjs";
import { gridLockup, gridPage, realLockup, realPage, searchPage, searchShelf, shelfGridVideo, serve } from "./fixtures.mjs";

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

await finish(ctx, check);
