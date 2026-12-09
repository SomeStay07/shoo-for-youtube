const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const checks = () => import(path.join(root, "scripts/release-checks.mjs"));
const PAGE = "https://somestay07.github.io/errand-for-youtube/shoo/bye/";

test("bye page: links to the feedback form and the store are fine, same-site files are fine", async () => {
  const { thirdParty } = await checks();
  const html = `<!doctype html><link rel="stylesheet" href="../../style.css"><link rel="icon" href="/errand-for-youtube/favicon.ico">
<a href="https://docs.google.com/forms/d/e/1FAIpQLScyBVju13aygKeL1ZQQ8LSB8UHkBHkBR1n0mu_yN1a-jZzmig/viewform?usp=pp_url&entry.820481797=uninstall">Tell us</a>
<a href="https://chromewebstore.google.com/detail/pcihlbcfalicbiclgcfndjhigpeffbcl">Reinstall</a><img src="shoo.png"><style>.x{background:url(./bg.png)}</style>`;
  assert.deepEqual(thirdParty(html, PAGE), []);
});

test("bye page red examples: third-party scripts, fonts, images, @import, protocol-relative, a form or store host used for anything but a link", async () => {
  const { thirdParty } = await checks();
  const red = [
    '<script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>',
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto">',
    '<img src="//cdn.example.com/pixel.gif">',
    '<style>@import url("https://fonts.googleapis.com/css2?family=Inter");</style>',
    "<style>@import 'https://cdn.example.com/x.css';</style>",
    '<div style="background:url(https://cdn.example.com/bg.png)"></div>',
    '<a href="https://example.com/track">x</a>',
    '<iframe src="https://docs.google.com/forms/d/e/x/viewform?embedded=true"></iframe>',
    '<img srcset="https://cdn.example.com/a.png 2x">',
  ];
  for (const html of red) assert.notDeepEqual(thirdParty(html, PAGE), [], html);
});

test("bye page red examples, r2: unquoted values, inline script URLs, meta refresh, a quoted > that would cut the tag", async () => {
  const { thirdParty } = await checks();
  const red = [
    "<img src=https://cdn.example.com/pixel.gif>",
    "<script src=//cdn.example.com/x.js></script>",
    '<script>fetch("https://collect.example.com/hit")</script>',
    "<script>new Image().src = '//pixel.example.com/p'</script>",
    '<meta http-equiv="refresh" content="0; url=https://example.com/">',
    "<meta http-equiv=Refresh content=5>",
    '<a title="a > b" href="https://example.com/track">x</a>',
    '<img alt="1 > 0" src="https://cdn.example.com/a.png">',
  ];
  for (const html of red) assert.notDeepEqual(thirdParty(html, PAGE), [], html);
  assert.deepEqual(thirdParty('<a title="a > b" href="../../">home</a><img src=shoo.png alt=Shoo><script>document.documentElement.lang = "en";</script>', PAGE), [], "same-site, unquoted local, a script with no URL");
});

const sheets = (files) => async (url) => {
  if (!(url in files)) throw new Error(`404 ${url}`);
  return files[url];
};
const SITE = "https://somestay07.github.io/errand-for-youtube/";
const BYE_HTML = '<!doctype html><link rel="stylesheet" href="../../style.css"><a href="https://docs.google.com/forms/d/e/x/viewform">Tell us</a>';

test("same-site stylesheets are followed: local @import and url() pass", async () => {
  const { auditStyles } = await checks();
  const files = { [`${SITE}style.css`]: '@import "base.css"; body { background: url(img/bg.png) }', [`${SITE}base.css`]: "h1 { font: 600 20px system-ui } .x { background: url('/errand-for-youtube/a.png') }" };
  assert.deepEqual(await auditStyles(BYE_HTML, PAGE, sheets(files)), []);
});

test("same-site stylesheet red examples: a Google Fonts @import, a third-party url() one @import deep, an inline <style> @import of a local sheet that pulls a font, a sheet that can't be read", async () => {
  const { auditStyles } = await checks();
  const cases = [
    [BYE_HTML, { [`${SITE}style.css`]: '@import url("https://fonts.googleapis.com/css2?family=Inter"); body { margin: 0 }' }],
    [BYE_HTML, { [`${SITE}style.css`]: "@import 'base.css';", [`${SITE}base.css`]: "@font-face { src: url(https://cdn.example.com/f.woff2) }" }],
    ['<style>@import "../../fonts.css";</style>', { [`${SITE}fonts.css`]: "@import url(//fonts.googleapis.com/css2?family=Roboto);" }],
    [BYE_HTML, {}],
  ];
  for (const [html, files] of cases) assert.notDeepEqual(await auditStyles(html, PAGE, sheets(files)), [], JSON.stringify(files));
  const loop = { [`${SITE}style.css`]: '@import "style.css";' };
  assert.deepEqual(await auditStyles(BYE_HTML, PAGE, sheets(loop)), [], "an @import loop ends");
});

test("check:release is an npm script and stays out of npm test", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.scripts["check:release"], "node scripts/check-release.mjs");
  assert.doesNotMatch(pkg.scripts.test, /check-release/);
  const runner = fs.readFileSync(path.join(root, "scripts/check-release.mjs"), "utf8");
  assert.match(runner, /L\.BYE_URL|BYE_URL/);
  assert.match(runner, /auditStyles\(/, "the runner follows the page's stylesheets");
});
