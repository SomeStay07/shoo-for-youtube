const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const BUILD_FILES = JSON.parse(/^export const FILES = (\[[^\]]*\]);$/m.exec(fs.readFileSync(path.join(root, "scripts/build.mjs"), "utf8"))[1]);
const jsUnder = (rel) => {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) return [];
  if (!fs.statSync(full).isDirectory()) return rel.endsWith(".js") ? [rel] : [];
  return fs.readdirSync(full).flatMap((n) => jsUnder(path.join(rel, n)));
};
const shipped = BUILD_FILES.flatMap(jsUnder);
const onYouTube = new Set(manifest.content_scripts.flatMap((c) => c.js || []));

const NETWORK_AND_PAGE_DATA = [/\bfetch\s*\(/, /XMLHttpRequest/, /ytInitialData/, /__data\b/, /\bworld\s*:\s*["']MAIN/, /["']MAIN["']/, /\bsendBeacon\b/, /\bWebSocket\b/, /\bEventSource\b/, /\beval\s*\(/, /new Function\b/, /chrome\.scripting/, /\.polymer\b|\.__dataHost|\binst\.data\b/, /innerHTML|outerHTML\s*=|insertAdjacentHTML|document\.write/];
const PLAYER = [/\.(?:pause|play)\s*(?:\?\.)?\s*\(/, /\.muted\s*=(?!=)/, /\.volume\s*=(?!=)/, /\.currentTime\s*=(?!=)/, /\.playbackRate\s*=(?!=)/, /\bplayVideo\b/, /\bpauseVideo\b/, /\bseekTo\b/, /\bgetPlayerState\b/, /\b(?:mute|unMute)\s*\(/, /movie_player\s*\./, /dispatchEvent\s*\(\s*new\s+KeyboardEvent/, /new\s+(?:Keyboard|Mouse|Pointer|Wheel|Touch)Event\b/];
const SHORTS_SCROLL = [/\.scrollBy\s*\(/, /\.scrollTo\s*\(/, /\.scroll\s*\(/, /scrollIntoView/, /\.scrollTop\s*[-+*/]?=(?!=)/, /\bnew\s+(?:Custom|UI|Focus|Input)?Event\s*\(/];
const CLICKS = { "list.js": ["a.click()"], "importui.js": ["input.click()"], "shorts.js": ["next.click()"] };
const CLICK = /[\w$\])]*\.click\s*(?:\?\.)?\s*\([^)]*\)/g;

function banViolations(file, text, clicks = CLICKS) {
  const out = [];
  for (const re of [...NETWORK_AND_PAGE_DATA, ...PLAYER, ...(file === "shorts.js" ? SHORTS_SCROLL : [])]) if (re.test(text)) out.push(`${file} contains ${re}`);
  const calls = [...text.matchAll(CLICK)].map(([c]) => c);
  const allowed = clicks[file] || [];
  if (calls.length > allowed.length || calls.some((c) => !allowed.includes(c))) out.push(`${file} .click( calls ${JSON.stringify(calls)}, allowed ${JSON.stringify(allowed)}`);
  return out;
}

test("permissions are exactly storage and the YouTube host", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["storage"]);
  assert.deepEqual(manifest.host_permissions, ["https://www.youtube.com/*"]);
  for (const key of ["optional_permissions", "optional_host_permissions", "externally_connectable", "web_accessible_resources", "content_security_policy"]) assert.equal(manifest[key], undefined, key);
});

test("one content script on YouTube at document_start, embeds excluded, isolated world", () => {
  assert.equal(manifest.content_scripts.length, 1);
  const cs = manifest.content_scripts[0];
  assert.deepEqual(cs.js, ["lib.js", "content.js", "shorts.js"]);
  assert.deepEqual(cs.css, ["block.css", "shorts.css"]);
  assert.deepEqual(cs.matches, ["https://www.youtube.com/*"]);
  assert.deepEqual(cs.exclude_matches, ["https://www.youtube.com/embed/*"]);
  assert.equal(cs.run_at, "document_start");
  assert.equal(cs.world, undefined);
  assert.equal(manifest.minimum_chrome_version, "120");
});

test("the shipped JS list comes from scripts/build.mjs FILES and covers every script the manifest loads", () => {
  assert.deepEqual(shipped.sort(), ["background.js", "content.js", "importui.js", "lib.js", "list.js", "popup.js", "shorts.js", "welcome.js"]);
  assert.ok(BUILD_FILES.includes("shorts.css"), "shorts.css ships");
  for (const js of [...onYouTube, manifest.background.service_worker]) assert.ok(shipped.includes(js), `${js} is loaded by the manifest but not in build FILES`);
  for (const file of ["list.js", "importui.js"]) assert.ok(!onYouTube.has(file), `${file} runs only on Shoo's own pages`);
});

test("shipped JS makes no network requests, never reads YouTube's page data, never drives the player, and clicks only allowlisted elements", (t) => {
  t.diagnostic(`network/page data: ${NETWORK_AND_PAGE_DATA.join(" ")}`);
  t.diagnostic(`player (every file): ${PLAYER.join(" ")}`);
  t.diagnostic(`scroll and synthetic events (shorts.js): ${SHORTS_SCROLL.join(" ")}`);
  t.diagnostic(`.click( allowlist: ${JSON.stringify(CLICKS)}`);
  for (const file of shipped) assert.deepEqual(banViolations(file, fs.readFileSync(path.join(root, file), "utf8")), []);
});

test("the ban checker catches each red example and passes look-alikes", () => {
  const red = [
    ["content.js", "const video = document.querySelector('video'); video.pause();"],
    ["content.js", "v.muted = true;"],
    ["content.js", "player.seekTo(0)"],
    ["content.js", "document.getElementById('movie_player').playVideo()"],
    ["content.js", "el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))"],
    ["content.js", "card.click();"],
    ["shorts.js", "card.click();"],
    ["shorts.js", "window.scrollBy(0, innerHeight)"],
    ["shorts.js", "reel.scrollIntoView()"],
    ["list.js", "a.click(); b.click();"],
    ["content.js", "video.pause?.();"],
    ["content.js", "video.play ?.()"],
    ["content.js", "el.dispatchEvent(new WheelEvent('wheel', { deltaY: 900 }))"],
    ["content.js", "el.dispatchEvent(new TouchEvent('touchstart'))"],
    ["content.js", "card.click?.();"],
    ["shorts.js", "feed.scrollTop += innerHeight;"],
    ["shorts.js", "feed.scrollTop -= 10;"],
    ["shorts.js", "window.scroll(0, innerHeight)"],
    ["shorts.js", "feed.scroll({ top: 900 })"],
    ["shorts.js", 'next.dispatchEvent(new Event("click", { bubbles: true }))'],
    ["shorts.js", 'reel.dispatchEvent(new CustomEvent("yt-navigate"))'],
    ["shorts.js", 'const ev = new Event("click", { bubbles: true }); next.dispatchEvent(ev)'],
    ["shorts.js", 'const ev = new CustomEvent("yt-navigate-start"); document.dispatchEvent(ev)'],
    ["shorts.js", 'const ev = new UIEvent("click"); next.dispatchEvent(ev)'],
    ["shorts.js", 'next.dispatchEvent(new FocusEvent("focus"))'],
    ["shorts.js", 'feed.dispatchEvent(new InputEvent("input"))'],
  ];
  for (const [file, text] of red) assert.notDeepEqual(banViolations(file, text), [], `${file}: ${text}`);
  const withNext = CLICKS;
  assert.deepEqual(banViolations("shorts.js", "next.click();", withNext), [], "the one allowlisted call");
  assert.notDeepEqual(banViolations("shorts.js", "next.click(); next.click();", withNext), [], "a second .click( in shorts.js");
  assert.notDeepEqual(banViolations("shorts.js", "other.click();", withNext), [], "a different .click( in shorts.js");
  for (const ok of ["if (v.muted === true) x();", "const NO = '#movie_player, ytd-player';", "node.focus({ preventScroll: true })"]) assert.deepEqual(banViolations("content.js", ok), [], ok);
  assert.deepEqual(banViolations("content.js", "window.scrollTo(0, 0)"), [], "scroll is banned in shorts.js only");
});

const REVIEWS = "https://chromewebstore.google.com/detail/pcihlbcfalicbiclgcfndjhigpeffbcl/reviews";
const pages = fs.readdirSync(root).filter((f) => f.endsWith(".html"));

test("HTML pages load nothing from outside: every src/href/srcset/data/poster/action is local, except the one reviews link in list.html", () => {
  for (const file of pages) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const [, attr, ref] of text.matchAll(/\b(src|href|srcset|data|poster|action)="([^"]+)"/g)) {
      if (file === "list.html" && attr === "href" && ref === REVIEWS) continue;
      assert.ok(!/(^|[\s,])(https?:)?\/\//.test(ref), `${file} ${attr}="${ref}"`);
    }
  }
});

test("the only outside links in HTML are the Chrome Web Store reviews links in list.html (footer + dismissible rating card): exact URL, new tab, no opener", () => {
  const outside = [];
  for (const file of pages) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const [tag] of text.matchAll(/<a\b[^>]*>/g)) if (/href="(https?:)?\/\//.test(tag)) outside.push({ file, tag });
  }
  assert.equal(outside.length, 2, JSON.stringify(outside));
  for (const { file, tag } of outside) {
    assert.equal(file, "list.html");
    assert.equal(/href="([^"]+)"/.exec(tag)[1], REVIEWS);
    assert.match(tag, /target="_blank"/);
    assert.match(tag, /rel="noopener"/);
  }
  assert.match(outside[0].tag, /id="rateAction"/);
  assert.match(outside[0].tag, /data-i18n="rateAction"/);
  assert.match(outside[1].tag, /data-i18n="rateShoo"/);
  const list = fs.readFileSync(path.join(root, "list.html"), "utf8");
  const footer = /<footer\b[^>]*>([\s\S]*?)<\/footer>/.exec(list);
  assert.ok(footer && footer[1].includes(REVIEWS), "the footer link sits in <footer>");
  const links = [...footer[1].matchAll(/<a\b[^>]*>/g)].map(([a]) => a);
  assert.equal(links.length, 2, "footer: Report a problem · Rate Shoo");
  assert.match(links[0], /id="report"/);
  assert.match(links[0], /data-i18n="report"/);
  assert.match(links[0], /target="_blank"/);
  assert.match(links[0], /rel="noopener"/);
  assert.doesNotMatch(links[0], /href=/, "the report link gets its address from L.reportUrl, like the popup");
  assert.match(links[1], /data-i18n="rateShoo"/);
  assert.match(fs.readFileSync(path.join(root, "list.js"), "utf8"), /L\.reportUrl\(/);
  for (const file of shipped) assert.ok(!fs.readFileSync(path.join(root, file), "utf8").includes("rateShoo"), `${file} must not show or trigger the rate link`);
  for (const file of shipped.filter((f) => f !== "list.js" && f !== "background.js")) {
    const src = fs.readFileSync(path.join(root, file), "utf8");
    assert.ok(!src.includes("ratePrompt") && !src.includes("rateCard") && !src.includes("dismissRate"), `${file} must never show or trigger the rating card`);
  }
});

test("version 0.2.0 in manifest.json, package.json and package-lock.json", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
  assert.equal(manifest.version, "0.2.0");
  assert.equal(pkg.version, manifest.version);
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages[""].version, manifest.version);
});

test("store name (en) is the one chosen for 0.1.1", () => {
  const en = JSON.parse(fs.readFileSync(path.join(root, "_locales/en/messages.json"), "utf8"));
  assert.equal(en.extName.message, "Shoo for YouTube: Block Channels & Filter by Title Keywords");
  assert.equal(en.extNameShort.message, "Shoo for YouTube: Block Channels");
});
