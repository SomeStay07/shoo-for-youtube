import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, OUT } from "./harness.mjs";

export function hookedBuild(name) {
  const dist = join(OUT, name);
  execFileSync(process.execPath, [join(ROOT, "scripts/build.mjs")], { env: { ...process.env, DIST: dist, SHOO_TEST_HOOKS: "1" }, stdio: "ignore" });
  const ext = join(dist, "chrome");
  if (process.env.SHORTS_FORCE_ON === "1") {
    const lib = join(ext, "lib.js");
    writeFileSync(lib, readFileSync(lib, "utf8").replace("shortsSkip: false", "shortsSkip: true"));
  }
  const flags = /FEATURES = Object\.freeze\((\{[^)]*\})\)/.exec(readFileSync(join(ext, "lib.js"), "utf8"))[1];
  return { ext, flags, on: /shortsSkip: true/.test(flags) };
}

export const ORACLE = () => {
  window.__oracle = [];
  window.__media = { pause: 0, ratechange: 0, seeking: 0 };
  for (const type of Object.keys(window.__media)) document.addEventListener(type, (e) => { if (e.target instanceof HTMLMediaElement && location.pathname.startsWith("/shorts")) window.__media[type]++; }, true);
  window.__bars = [];
  const seenBars = new WeakSet();
  new MutationObserver(() => {
    const a = document.querySelector("ytd-shorts #reel-overlay-container yt-reel-channel-bar-view-model a[href]");
    if (a && !seenBars.has(a)) {
      seenBars.add(a);
      window.__bars.push({ at: performance.now(), href: a.getAttribute("href"), path: location.pathname });
    }
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
  document.addEventListener("yt-navigate-finish", (e) => {
    const d = e.detail;
    const entry = { at: performance.now(), vid: d?.endpoint?.reelWatchEndpoint?.videoId || null, handle: null, url: null };
    const seen = new Set();
    const walk = (o, depth) => {
      if (!o || typeof o !== "object" || depth > 16 || seen.has(o) || entry.handle) return;
      seen.add(o);
      const b = o.videoDescriptionHeaderRenderer?.channelNavigationEndpoint?.browseEndpoint;
      if (b?.canonicalBaseUrl) {
        entry.handle = b.canonicalBaseUrl.replace(/^\//, "");
        return;
      }
      for (const k in o) walk(o[k], depth + 1);
    };
    try {
      walk(d?.response, 0);
    } catch {}
    window.__oracle.push(entry);
    setTimeout(() => (entry.url = location.pathname), 80);
  });
};

export async function botOrConsent(page) {
  return page.evaluate(() => {
    const txt = document.body?.innerText || "";
    const bot = /\/sorry\//.test(location.href) || /unusual traffic|not a robot|confirm you.re not a bot/i.test(txt);
    const vis = (n) => n.getClientRects().length > 0 && n.getBoundingClientRect().height > 0 && getComputedStyle(n).visibility !== "hidden";
    const consent = /consent\.youtube\.com/.test(location.href) || [...document.querySelectorAll("ytd-consent-bump-v2-lightbox, ytd-consent-bump-v2-lightbox tp-yt-paper-dialog")].some(vis);
    return { bot, consent, url: location.href };
  });
}
