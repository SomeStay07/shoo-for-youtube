const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const probe = () => import(path.join(root, "tests/e2e/ext-page-probe.mjs"));
const sample = (over = {}) => ({ url: "chrome-extension://abc/list.html", key: "extName", value: "Shoo for YouTube: Block Channels & Filter by Title Keywords", h1: "Hidden channels and words", lang: "en", runtimeId: "abc", readyState: "complete", pageMs: 120, sinceLoadMs: 900, sinceLaunchMs: 2100, ...over });

test("i18nVerdict: a page whose strings came through passes", async () => {
  const { i18nVerdict } = await probe();
  assert.equal(i18nVerdict(sample()), null);
});

test("i18nVerdict red path: an empty or missing chrome.i18n string fails with everything needed to chase it", async () => {
  const { i18nVerdict } = await probe();
  for (const value of ["", undefined, null]) {
    const msg = i18nVerdict(sample({ value, h1: "" }));
    assert.ok(msg, `value ${JSON.stringify(value)}`);
    for (const part of ["chrome-extension://abc/list.html", "extName", '"h1":""', '"lang":"en"', '"runtimeId":"abc"', '"sinceLoadMs":900', '"sinceLaunchMs":2100', '"pageMs":120', '"readyState":"complete"']) assert.ok(msg.includes(part), `${part} in ${msg}`);
  }
  assert.ok(i18nVerdict(sample({ error: "chrome.i18n is undefined", value: undefined })).includes("chrome.i18n is undefined"));
});

test("readExtPage reads the key, the h1, <html lang>, the runtime id and page age inside the page", async () => {
  const { readExtPage } = await probe();
  const page = (getMessage, h1) => ({
    chrome: { i18n: { getMessage }, runtime: { id: "abc" } },
    location: { href: "chrome-extension://abc/welcome.html" },
    performance: { now: () => 42.4 },
    document: { readyState: "interactive", documentElement: { lang: "ru" }, querySelector: (s) => (s === "h1" && h1 !== null ? { textContent: ` ${h1} ` } : null) },
  });
  const run = (g) => vm.runInNewContext(`(${readExtPage})("extName")`, g);
  assert.deepEqual({ ...run(page((k) => (k === "extName" ? "Shoo" : "?"), "Welcome")) }, { url: "chrome-extension://abc/welcome.html", key: "extName", value: "Shoo", h1: "Welcome", lang: "ru", runtimeId: "abc", readyState: "interactive", pageMs: 42 });
  assert.equal(run(page(() => "", null)).value, "");
  assert.equal(run(page(() => "", null)).h1, null);
  const broken = run({ ...page(() => ""), chrome: undefined });
  assert.match(broken.error, /i18n/);
});

test("the harness probes every extension page it sees and finish() fails on a blank one", () => {
  const h = fs.readFileSync(path.join(root, "tests/e2e/harness.mjs"), "utf8");
  assert.match(h, /import \{ attachI18nProbe, i18nVerdict, readExtPage, PROBE_KEY \} from "\.\/ext-page-probe\.mjs";/);
  assert.match(h, /attachI18nProbe\(context, probes\)/);
  assert.match(h, /check\("extension pages showed their chrome\.i18n strings/);
  assert.match(h, /export async function openExtensionPage\(/);
});
