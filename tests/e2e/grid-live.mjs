import { launch, reporter, closeWelcome, setList, getList, until, sleep, finish, consent, forceWatchGrid, CARD_JS } from "./harness.mjs";

const { check } = reporter("grid-live");
const RUNS = [
  { key: "/podcasts", url: "https://www.youtube.com/podcasts", width: 1000 },
  { key: "/podcasts", url: "https://www.youtube.com/podcasts", width: 1280, click: true },
  { key: "/podcasts", url: "https://www.youtube.com/podcasts", width: 1728 },
  { key: "watch-page grid (kevlar_watch_grid)", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", width: 1280, grid: true, click: true },
  { key: "watch sidebar", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", width: 1000, side: true },
  { key: "watch sidebar", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", width: 1280, side: true, click: true },
  { key: "watch sidebar", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", width: 1728, side: true },
];
const MAX = 12;

const SCOPES = {
  grid: "ytd-watch-grid:not([hidden]) yt-lockup-view-model",
  side: "ytd-watch-flexy:not([hidden]) :is(#secondary, #related) yt-lockup-view-model",
  rich: "ytd-page-manager > :not([hidden]) ytd-rich-item-renderer yt-lockup-view-model",
};
const mark = (page, run) => page.evaluate((scope) => {
  const cards = [...document.querySelectorAll(scope)].filter((c) => !c.parentElement.closest("yt-lockup-view-model") && c.checkVisibility() && c.querySelector("yt-content-metadata-view-model [role=group] > span") && !c.closest("ytd-playlist-panel-renderer"));
  cards.forEach((c, i) => (c.closest("ytd-rich-item-renderer") || c).setAttribute("data-qa-live", String(i)));
  return cards.length;
}, SCOPES[run.grid ? "grid" : run.side ? "side" : "rich"]);

const layout = (page, sel) => page.evaluate((s) => {
  const c = document.querySelector(s);
  const nodes = [...c.querySelectorAll("h3, yt-content-metadata-view-model [role=group] > *")].filter((n) => !n.closest(".shoo-btn"));
  return { xy: nodes.map((n) => { const r = n.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }), height: Math.round(c.getBoundingClientRect().height) };
}, sel);

const geometry = (page, sel) => page.evaluate((s) => {
  const c = document.querySelector(s);
  const btn = c.querySelector(".shoo-btn");
  if (!btn || !btn.checkVisibility({ opacityProperty: true })) return { placed: false, name: (c.querySelector("yt-content-metadata-view-model [role=group]")?.textContent || "").trim().slice(0, 40), corner: Boolean(btn?.classList.contains("shoo-float")) };
  const row = c.querySelector("yt-content-metadata-view-model [role=group]");
  const r = row.getBoundingClientRect();
  const b = btn.getBoundingClientRect();
  const kids = [...row.children].filter((k) => k !== btn && k.getAttribute("aria-hidden") !== "true");
  const nameNode = kids.find((k) => k.textContent.trim());
  const n = nameNode.getBoundingClientRect();
  const name = { left: Math.max(n.left, r.left), right: Math.min(n.right, r.right), top: n.top, bottom: n.bottom };
  const badgeNode = kids.find((k) => k.hasAttribute("aria-label") && !k.textContent.trim() && k.previousElementSibling === nameNode);
  const badge = badgeNode?.getBoundingClientRect();
  const covers = (x) => Boolean(x) && x.right > x.left && b.left < x.right && b.right > x.left && b.top < x.bottom && b.bottom > x.top;
  const gap = (x) => Math.hypot(Math.max(x.left - b.right, b.left - x.right, 0), Math.max(x.top - b.bottom, b.top - x.bottom, 0));
  const others = [...c.querySelectorAll("button, [role=button]")].filter((x) => x !== btn && !x.closest(".shoo-btn") && x.getBoundingClientRect().width).map((x) => ({ label: x.getAttribute("aria-label"), gap: Math.round(gap(x.getBoundingClientRect())) }));
  const k = c.getBoundingClientRect();
  const at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return {
    placed: true,
    name: nameNode.textContent.trim().slice(0, 40),
    kind: btn.classList.contains("shoo-pin") ? (b.top >= Math.max(...[...c.querySelectorAll("yt-content-metadata-view-model [role=group]")].map((g) => g.getBoundingClientRect().bottom)) - 1 ? "under-text" : "after-name") : btn.classList.contains("shoo-float") ? "corner" : "inline",
    coversName: covers(name),
    coversBadge: covers(badge),
    coversRow: kids.filter((x) => x !== nameNode && x !== badgeNode).map((x) => x.getBoundingClientRect()).map((x) => ({ left: Math.max(x.left, r.left), right: Math.min(x.right, r.right), top: x.top, bottom: x.bottom })).some((x) => x.right - x.left > 0 && b.left < x.right + 4 && b.right > x.left - 4 && b.top < x.bottom && b.bottom > x.top),
    coversText: [...c.querySelectorAll("h3, yt-content-metadata-view-model [role=group] > *")].filter((x) => !x.closest(".shoo-btn") && x.textContent.trim()).some((x) => covers(x.getBoundingClientRect())),
    minGap: others.length ? Math.min(...others.map((o) => o.gap)) : null,
    buttons: others.length,
    onTop: Boolean(at && btn.contains(at)),
    at: { btn: [Math.round(b.left), Math.round(b.right)], name: [Math.round(name.left), Math.round(name.right)], badge: badge ? [Math.round(badge.left), Math.round(badge.right)] : null },
    inCard: b.left >= k.left - 0.5 && b.right <= k.right + 0.5 && b.top >= k.top - 4 && b.bottom <= k.bottom + 4,
    foot: btn.classList.contains("shoo-foot"),
    clearBelow: (() => {
      if (b.bottom <= k.bottom + 4) return true;
      const OTHER = "ytd-rich-item-renderer, yt-lockup-view-model, ytd-rich-section-renderer, ytd-rich-shelf-renderer #title-container, h2, button, a, [role=text], yt-formatted-string";
      for (let y = b.top; y <= b.bottom + 8; y += 1) for (let x = b.left + 1; x <= b.right - 1; x += 4) {
        if (y <= k.bottom) continue;
        for (const at of document.elementsFromPoint(x, y)) {
          if (btn.contains(at) || c.contains(at)) continue;
          const o = at.closest(OTHER);
          if (o && !o.contains(c)) return `${o.tagName.toLowerCase()} at ${Math.round(y - b.bottom)} px`;
        }
      }
      return true;
    })(),
  };
}, sel);

for (const run of process.env.FLOAT_ONLY ? [] : RUNS.filter((r) => !process.env.SIDE_ONLY || r.side)) {
  const label = `${run.key} at ${run.width} px`;
  const ctx = await launch({ name: `grid-live-${run.width}${run.grid ? "-grid" : run.side ? "-side" : ""}`, width: run.width, height: 1000 });
  await closeWelcome(ctx);
  await setList(ctx, null);
  const page = ctx.context.pages().find((p) => !p.url().startsWith("chrome-extension://")) || (await ctx.context.newPage());
  if (run.grid) await forceWatchGrid(page);
  await page.goto(run.url, { waitUntil: "domcontentloaded" });
  await consent(page);
  const found = await until(() => mark(page, run), (n) => n >= 3, 20000, 500);
  if (!found.ok) {
    check(`${label}: rich lockup cards on the page`, null, `NOT TESTABLE live: ${found.value} cards`);
    await finish(ctx, check);
    continue;
  }
  await sleep(1500);
  const n = Math.min(await mark(page, run), MAX);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const sel = `[data-qa-live="${i}"]`;
    await page.mouse.move(1, 1);
    await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: "center" }), sel);
    await sleep(300);
    const before = await layout(page, sel);
    await page.locator(`${sel} h3`).first().hover({ timeout: 3000 }).catch(() => {});
    await sleep(700);
    const g = await until(() => geometry(page, sel), (v) => v.placed, 2000);
    const during = await layout(page, sel);
    const shift = Math.max(0, ...before.xy.flatMap((p, j) => p.map((x, q) => Math.abs(x - (during.xy[j]?.[q] ?? Infinity)))));
    rows.push({ i, ...g.value, shift, height: before.height === during.height });
  }
  const corner = await page.evaluate(() => document.querySelectorAll("ytd-rich-item-renderer .shoo-btn.shoo-float, ytd-watch-grid .shoo-btn.shoo-float").length);
  const bad = rows.filter((r) => r.kind === "corner" || r.corner || (r.placed && (!r.onTop || (!r.inCard && !(r.foot && r.clearBelow === true)) || r.clearBelow !== true || r.coversName || r.coversBadge || r.coversRow || (run.side && r.coversText) || (r.minGap !== null && r.minGap < 24))));
  const kinds = rows.reduce((a, r) => ({ ...a, [r.placed ? r.kind : "none"]: (a[r.placed ? r.kind : "none"] || 0) + 1 }), {});
  check(`${label}: ${rows.length} cards — never a ⊘ in the thumbnail corner (no ⊘ where nothing fits); every ⊘ shown is on top, covers neither the channel name, its badge nor the views and date after them, ≥ 24 px from every YouTube button (${JSON.stringify(kinds)})`, rows.length >= 3 && bad.length === 0 && corner === 0, bad.length ? bad : rows.map((r) => `${r.name}: ${r.placed ? r.kind : "none"}, gap ${r.minGap}`));
  if (!run.side && !run.grid) {
    const none = rows.filter((r) => !r.placed).length;
    const most = run.width === 1728 ? 0 : run.width === 1000 ? Math.floor(rows.length / 10) : null;
    check(`${label}: R1-0${run.width === 1728 ? 5 : 4} cards without ⊘ ${most === null ? "(counted, no bound at this width)" : most ? `at most 1 in 10 (${most})` : "none"} (${none} of ${rows.length})`, most === null ? rows.length >= 3 : rows.length >= 3 && none <= most, rows.map((r) => `${r.name}: ${r.placed ? r.kind : "none"}`));
  }
  if (run.side) {
    const placed = rows.filter((r) => r.placed).length;
    check(`${label}: ⊘ shows on at least 80% of sidebar cards, never over their text (${placed} of ${rows.length})`, rows.length >= 3 && placed >= rows.length * 0.8, rows.map((r) => `${r.name}: ${r.placed ? `gap ${r.minGap}` : "none"}`));
  }
  const moved = rows.filter((r) => r.shift !== 0 || !r.height);
  check(`${label}: showing ⊘ moves no text and keeps the card height`, moved.length === 0, moved);

  if (!run.click) {
    await finish(ctx, check);
    continue;
  }
  const target = rows.find((r) => r.placed);
  if (!target) {
    check(`${label}: a click at the centre of ⊘ lists that channel`, null, "NOT TESTABLE live: no card with room for ⊘ today");
    await finish(ctx, check);
    continue;
  }
  const sel = `[data-qa-live="${target.i}"]`;
  await page.mouse.move(1, 1);
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: "center" }), sel);
  await sleep(300);
  await page.locator(`${sel} h3`).first().hover();
  await sleep(700);
  const box = await page.locator(`${sel} .shoo-btn`).boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const listed = await until(() => getList(ctx), (l) => (l?.channels?.length || 0) > 0, 3000);
  const menus = await page.evaluate(() => [...document.querySelectorAll("tp-yt-iron-dropdown, ytd-menu-popup-renderer, yt-sheet-view-model, yt-list-view-model")].filter((m) => m.checkVisibility() && m.getBoundingClientRect().height > 10 && !m.closest("[data-qa-live]")).length);
  const got = listed.value?.channels || [];
  check(`${label}: a click at the centre of ⊘ on "${target.name}" lists that channel and opens no ⋮ menu`, Boolean(box) && got.length === 1 && (got[0].name || "").startsWith(target.name.replace(/…$/, "").slice(0, 12)) && menus === 0, { box, got, menus });
  await setList(ctx, null);
  await finish(ctx, check);
}

const SWEEP = [
  { key: "search for an artist (artist card)", url: "https://www.youtube.com/results?search_query=taylor+swift" },
  { key: "search for a band", url: "https://www.youtube.com/results?search_query=imagine+dragons" },
  { key: "a /hashtag/ page", url: "https://www.youtube.com/hashtag/music", all: true },
  { key: "the watch sidebar", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", sidebar: true },
];
const SWEEP_MAX = 40;
for (const run of process.env.SIDE_ONLY ? [] : SWEEP) {
  const label = `float sweep, ${run.key}`;
  const ctx = await launch({ name: "grid-live-sweep", width: 1280, height: 1000 });
  await closeWelcome(ctx);
  await setList(ctx, null);
  const page = ctx.context.pages().find((p) => !p.url().startsWith("chrome-extension://")) || (await ctx.context.newPage());
  await page.goto(run.url, { waitUntil: "domcontentloaded" });
  await consent(page);
  const markAll = () => page.evaluate(([cardJs, sidebar, all]) => {
    const CARD = new Function(`${cardJs} return CARD;`)();
    const SHORT = "ytm-shorts-lockup-view-model, ytd-reel-item-renderer";
    const scope = document.querySelector(sidebar ? "ytd-watch-flexy #secondary" : "ytd-page-manager > :not([hidden])");
    if (!scope) return { n: 0, tags: {} };
    const cards = [...scope.querySelectorAll(CARD)].filter((c) => !c.parentElement.closest(CARD) && !c.matches(SHORT) && !c.closest(all ? "ytd-playlist-panel-renderer" : "ytd-rich-item-renderer, ytd-watch-grid, ytd-playlist-panel-renderer") && c.checkVisibility() && c.getBoundingClientRect().height > 20);
    const tags = {};
    cards.forEach((c, i) => {
      c.setAttribute("data-qa-sweep", String(i));
      tags[c.tagName.toLowerCase()] = (tags[c.tagName.toLowerCase()] || 0) + 1;
    });
    return { n: cards.length, tags };
  }, [CARD_JS, Boolean(run.sidebar), Boolean(run.all)]);
  const found = await until(markAll, (v) => v.n >= 3, 20000, 500);
  if (!found.ok) {
    check(`${label}: cards on the page`, null, `NOT TESTABLE live: ${found.value.n} cards`);
    await finish(ctx, check);
    continue;
  }
  await sleep(1500);
  const { n, tags } = await markAll();
  const seen = { float: [], none: 0, other: 0, nothing: 0 };
  for (let i = 0; i < Math.min(n, SWEEP_MAX); i++) {
    const sel = `[data-qa-sweep="${i}"]`;
    await page.mouse.move(1, 1);
    const pts = await page.evaluate((s) => {
      const c = document.querySelector(s);
      if (!c) return [];
      c.scrollIntoView({ block: "center" });
      const r = c.getBoundingClientRect();
      const t = c.querySelector("#video-title, h3, #title, #channel-title, #text")?.getBoundingClientRect();
      return [t && t.width ? [t.left + Math.min(20, t.width / 2), t.top + t.height / 2] : null, [r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)]].filter(Boolean);
    }, sel);
    let got = null;
    for (const [x, y] of pts) {
      await page.mouse.move(x, y, { steps: 3 });
      await sleep(400);
      got = await page.evaluate((s) => {
        const b = document.querySelector(".shoo-btn");
        if (!b || !b.closest(s)) return null;
        return { float: b.classList.contains("shoo-float"), none: b.classList.contains("shoo-none"), tag: document.querySelector(s).tagName.toLowerCase(), name: (document.querySelector(s).textContent || "").trim().replace(/\s+/g, " ").slice(0, 50) };
      }, sel);
      if (got) break;
    }
    if (!got) seen.nothing++;
    else if (got.float) seen.float.push(`${got.tag}: ${got.name}`);
    else if (got.none) seen.none++;
    else seen.other++;
  }
  const floats = await page.evaluate(() => document.querySelectorAll(".shoo-btn.shoo-float").length);
  check(`${label}: ${Math.min(n, SWEEP_MAX)} cards ${run.all ? "" : "outside grids "}hovered ${JSON.stringify(tags)} — never a ⊘ in the thumbnail corner (shoo-float)`, seen.float.length === 0 && floats === 0 && seen.other + seen.none > 0, { floats: seen.float, none: seen.none, placed: seen.other, noButton: seen.nothing, leftFloat: floats });
  await finish(ctx, check);
}
