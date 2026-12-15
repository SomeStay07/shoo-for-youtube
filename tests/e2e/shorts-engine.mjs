import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./harness.mjs";

const DATA = join(ROOT, "tests/e2e/data/shorts");
const read = (name) => readFileSync(join(DATA, `shorts-${name}-2026-12-09.html`), "utf8");
export const SNAPSHOTS = { normal: read("layoutB-normal"), ad: read("layoutB-ad"), afterAd: read("layoutB-after-ad"), carousel: read("layoutA-carousel-normal") };
const inner = (html) => html.replace(/^\s*<ytd-shorts\b[^>]*>/, "").replace(/<\/ytd-shorts>\s*$/, "");
const attrs = (html) => /^\s*<ytd-shorts\b([^>]*)>/.exec(html)[1];

export const reelId = (tag, n) => `${tag}${n}`.padEnd(11, "x").slice(0, 11);

const LAYOUT = `
html { font-size: 10px; }
html, body { margin: 0; height: 100%; background: #fff; overflow: hidden; }
html[dark] body { background: #0f0f0f; }
ytd-app { display: block; }
ytd-mini-guide-renderer { position: fixed; left: 0; top: 56px; bottom: 0; width: 72px; background: #f2f2f2; display: block; }
html[dark] ytd-mini-guide-renderer { background: #212121; }
#spa-start { position: fixed; top: 80px; left: 100px; display: flex; gap: 20px; font: 16px Arial; }
#spa-start a { display: inline-block; padding: 10px; background: #ddd; color: #000; }
ytd-shorts[hidden] { display: none !important; }
ytd-shorts { display: block; position: fixed; inset: 56px 0 0 72px; }
ytd-shorts * { font-size: 0; }
ytd-shorts #shorts-panel-container, ytd-shorts #anchored-panel, ytd-shorts #header, ytd-shorts .reel-video-in-sequence-thumbnail { display: none !important; }
html.panel-over ytd-shorts #shorts-panel-container, html.panel-over ytd-shorts #anchored-panel, html.panel-side ytd-shorts #shorts-panel-container, html.panel-side ytd-shorts #anchored-panel { display: block !important; }
html.panel-over ytd-shorts ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"] { position: fixed; display: block; left: 29.6%; width: 48%; top: 144px; bottom: 71px; background: #ccc; overflow: hidden; }
html.panel-side ytd-shorts ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"] { position: fixed; display: block; right: 80px; width: 380px; top: 64px; bottom: 24px; background: #ccc; overflow: hidden; }
ytd-shorts #reel-overlay-container { position: fixed; top: 64px; height: calc(100vh - 88px); width: calc((100vh - 88px) * 9 / 16 + 64px); left: calc(50% + 36px); transform: translateX(-50%); display: block; overflow: hidden; background: #3a3a3a; border-radius: 12px; }
ytd-shorts #reel-overlay-container reel-action-bar-view-model { position: absolute; right: 0; bottom: 0; width: 48px; height: 320px; display: block; background: #777; }
ytd-shorts #reel-overlay-container video { display: none; }
ytd-shorts #navigation-button-up, ytd-shorts #navigation-button-down { position: fixed; right: 24px; width: 56px; height: 56px; display: block; }
ytd-shorts #navigation-button-up { top: calc(50% - 64px); }
ytd-shorts #navigation-button-down { top: calc(50% + 8px); }
ytd-shorts #navigation-button-up button, ytd-shorts #navigation-button-down button { width: 56px; height: 56px; border-radius: 50%; display: block; }
`;

const ENGINE = `(() => {
  const E = (window.__eng = { reels: [], i: -1, clicks: [], media: { pause: 0, volumechange: 0, ratechange: 0, seeking: 0 }, scrolls: 0, log: [], opt: { urlMs: 282, panelMs: 20, barMs: 1000, adPanelMs: 40, adBarMs: 65, lingerMs: 0, deadNext: false, late: true }, timers: [] });
  const $ = (s) => document.querySelector(s);
  const T = (name) => document.getElementById("snap-" + name);
  const fire = (type) => document.dispatchEvent(new CustomEvent(type, { bubbles: true }));
  const later = (ms, fn) => E.timers.push(setTimeout(fn, Math.max(0, ms)));
  const AD = ["ytd-ad-slot-renderer", "ytd-in-feed-ad-layout-renderer", "reels-ad-metadata-view-model", "yt-ad-metadata-shape", "ad-avatar-view-model", "ad-badge-view-model", "ad-button-view-model"];
  E.repair = () => {
    for (const overlay of document.querySelectorAll("ytd-shorts #reel-overlay-container")) {
      const rr = overlay.querySelector("ytd-reel-video-renderer, ytd-reel-video-renderer-cow");
      const slot = overlay.parentElement;
      if (!rr || !slot) continue;
      for (let n = slot.nextElementSibling, next; n; n = next) {
        next = n.nextElementSibling;
        if (!/^\d+$/.test(n.id)) rr.append(n);
      }
    }
  };
  let barHome = null;
  let barTpl = null;
  function bindBar() {
    const bar = $("ytd-shorts #reel-overlay-container yt-reel-channel-bar-view-model");
    if (bar) {
      barHome = bar.parentNode;
      barTpl = bar.cloneNode(true);
    }
  }
  E.swap = (name) => {
    const s = $("ytd-shorts");
    s.replaceChildren(T(name).content.cloneNode(true));
    E.repair();
    bindBar();
  };
  E.setPanel = (h) => {
    const a = $("ytd-video-description-header-renderer #channel-info a");
    if (!a) return;
    if (h) a.setAttribute("href", "/" + h);
    else a.removeAttribute("href");
  };
  E.dropPanel = () => $("ytd-video-description-header-renderer #channel-info a")?.remove();
  E.setBar = (h) => {
    let bar = $("ytd-shorts #reel-overlay-container yt-reel-channel-bar-view-model");
    if (!h) return bar?.remove();
    if (!bar && barHome && barTpl) {
      bar = barTpl.cloneNode(true);
      barHome.append(bar);
    }
    if (!bar) return;
    const a = document.createElement("a");
    a.setAttribute("href", "/" + h + "/shorts");
    a.textContent = h;
    const old = bar.querySelector("a");
    if (old) old.replaceWith(a);
    else bar.append(a);
  };
  E.setAds = (on) => {
    const o = $("ytd-shorts #reel-overlay-container");
    if (!o) return;
    if (on) {
      for (const tag of AD) if (!o.querySelector(tag)) o.append(document.createElement(tag));
    } else {
      for (const n of o.querySelectorAll(AD.join(","))) n.remove();
    }
  };
  function show(r, o) {
    if (r.swap) {
      const last = $("ytd-video-description-header-renderer #channel-info a")?.getAttribute("href") || null;
      E.swap(r.swap);
      E.setBar(null);
      E.setPanel(last && last.slice(1));
    }
    if (r.ad) {
      E.setAds(true);
      later(o.adPanelMs, () => E.setPanel(null));
      later(o.adBarMs, () => E.setBar(null));
      return;
    }
    if (r.missing) {
      E.setAds(false);
      later(o.panelMs, () => E.setPanel(null));
      later(o.adBarMs, () => E.setBar(null));
      return;
    }
    if (r.linger) E.setAds(true);
    later(r.linger ?? o.lingerMs, () => E.setAds(false));
    if (o.panel !== false) later(o.panelMs, () => E.setPanel(r.handle));
    if (o.bar !== false) later(o.barMs, () => E.setBar(r.handle));
  }
  E.go = (i, how = "user") => {
    const r = E.reels[i];
    if (!r) return false;
    const o = { ...E.opt, ...(r.opt || {}) };
    if (!o.late) for (const id of E.timers) clearTimeout(id);
    if (!o.late) E.timers = [];
    fire("yt-navigate-start");
    later(o.urlMs - 8, () => fire("yt-navigate-finish"));
    later(o.urlMs, () => {
      history.pushState({}, "", "/shorts/" + r.id);
      E.i = i;
      E.log.push({ id: r.id, at: performance.now(), how });
      show(r, o);
      if (typeof r.after === "function") r.after();
    });
    return true;
  };
  E.jump = (i) => {
    const r = E.reels[i];
    for (const id of E.timers) clearTimeout(id);
    E.timers = [];
    history.pushState({}, "", "/shorts/" + r.id);
    E.i = i;
    E.log.push({ id: r.id, at: performance.now(), how: "jump" });
    show(r, { ...E.opt, ...(r.opt || {}) });
  };
  E.arrive = (how) => {
    const r = E.reels[0];
    const o = { ...E.opt, ...(r.opt || {}) };
    E.setPanel(null);
    E.setBar(null);
    if (how === "bare") {
      later(500, () => {
        history.replaceState({}, "", "/shorts/" + r.id);
        E.i = 0;
        E.log.push({ id: r.id, at: performance.now(), how });
        later(o.firstPanelMs ?? 700, () => E.setPanel(r.handle));
        later(o.barMs, () => E.setBar(r.handle));
      });
      return;
    }
    fire("yt-navigate-start");
    later(o.urlMs - 8, () => fire("yt-navigate-finish"));
    later(o.urlMs, () => {
      document.getElementById("spa-start")?.remove();
      $("ytd-shorts").hidden = false;
      history.pushState({}, "", "/shorts/" + r.id);
      E.i = 0;
      E.log.push({ id: r.id, at: performance.now(), how });
      later(o.firstPanelMs ?? 700, () => E.setPanel(r.handle));
      later(o.barMs, () => E.setBar(r.handle));
    });
  };
  E.leave = (path) => {
    fire("yt-navigate-start");
    later(E.opt.urlMs - 8, () => fire("yt-navigate-finish"));
    later(E.opt.urlMs, () => {
      history.pushState({}, "", path);
      $("ytd-shorts").hidden = true;
    });
  };
  document.addEventListener("click", (e) => {
    const down = e.target.closest?.("#navigation-button-down button");
    const up = e.target.closest?.("#navigation-button-up button");
    const link = e.target.closest?.("#spa-start a");
    if (link) {
      e.preventDefault();
      E.arrive(link.dataset.how);
      return;
    }
    if (e.target.closest?.("ytd-mini-guide-renderer a")) {
      e.preventDefault();
      if (location.pathname.startsWith("/shorts")) E.go(E.i + 1, "guide");
      return;
    }
    if (!down && !up) return;
    E.clicks.push({ at: performance.now(), id: E.reels[E.i]?.id, i: E.i, trusted: e.isTrusted, dir: down ? "down" : "up" });
    if (E.opt.deadNext && down) return;
    setTimeout(() => E.go(E.i + (down ? 1 : -1), down ? "next" : "up"), 135);
  }, true);
  for (const type of Object.keys(E.media)) document.addEventListener(type, (e) => { if (e.target instanceof HTMLMediaElement) E.media[type]++; }, true);
  addEventListener("scroll", () => E.scrolls++, true);
  E.init = (reels, opt) => {
    E.reels = reels;
    Object.assign(E.opt, opt || {});
    E.repair();
    bindBar();
    const r = reels[0];
    if (location.pathname === "/shorts/" + r.id) {
      E.i = 0;
      E.setPanel(r.handle);
      E.setBar(r.handle);
      E.log.push({ id: r.id, at: performance.now(), how: "load" });
    }
  };
})();`;

export function shortsDoc({ reels, opt = {}, start = "shorts", dark = false, snapshot = "normal", pre = "" }) {
  const base = SNAPSHOTS[snapshot];
  const spa = start !== "shorts";
  const links = spa ? `<div id="spa-start"><a data-how="link" href="/shorts/${reels[0].id}">Short</a><a data-how="guide" href="/shorts/">Shorts</a></div>` : "";
  const templates = Object.entries(SNAPSHOTS).map(([k, v]) => `<template id="snap-${k}">${inner(v)}</template>`).join("");
  return `<!doctype html><html lang="en"${dark ? " dark" : ""}><head><meta charset="utf-8"><style>${LAYOUT}</style></head><body><ytd-app><ytd-mini-guide-renderer><a id="guide-shorts" href="/shorts/" style="display:block;height:56px;font-size:12px">Shorts</a></ytd-mini-guide-renderer><ytd-page-manager>${pre}${links}<ytd-shorts${attrs(base)}${spa ? " hidden" : ""}>${inner(base)}</ytd-shorts></ytd-page-manager></ytd-app>${templates}<script>${ENGINE}\n__eng.init(${JSON.stringify(reels)}, ${JSON.stringify(opt)});</script></body></html>`;
}
