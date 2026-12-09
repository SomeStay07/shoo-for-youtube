const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const onYouTube = [...new Set(manifest.content_scripts.flatMap((c) => c.js || []))];

const CLOSE = { "(": ")", "[": "]", "{": "}" };
function firstArgEnd(text, from) {
  const stack = [];
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      for (i++; i < text.length && text[i] !== ch; i++) if (text[i] === "\\") i++;
      continue;
    }
    if (CLOSE[ch]) stack.push(CLOSE[ch]);
    else if (stack.length && ch === stack.at(-1)) stack.pop();
    else if (!stack.length && (ch === "," || ch === ")")) return i;
  }
  return -1;
}

const lineOf = (text, i) => text.slice(0, i).split("\n").length;

function untimedCallbacks(text) {
  const timedNames = new Set([...text.matchAll(/\b(?:const|let|var)?\s*([\w$]+)\s*=\s*timed\(/g)].map((m) => m[1]));
  const out = [];
  const judge = (at, arg, what) => {
    const a = arg.trim();
    if (a.startsWith("timed(")) return;
    const id = /^([\w$]+)\s*(?:[,)]|$)/.exec(a);
    if (id && timedNames.has(id[1])) return;
    out.push(`line ${lineOf(text, at)}: ${what} ${a.split("\n")[0].slice(0, 60)}`);
  };
  for (const m of text.matchAll(/new\s+(\w*Observer)\s*\(/g)) {
    const start = m.index + m[0].length;
    judge(m.index, text.slice(start, start + 200), m[1]);
  }
  for (const m of text.matchAll(/\.addEventListener\s*\(/g)) {
    const comma = firstArgEnd(text, m.index + m[0].length);
    if (comma < 0 || text[comma] !== ",") continue;
    judge(m.index, text.slice(comma + 1, comma + 200), "addEventListener");
  }
  for (const m of text.matchAll(/\.addListener\s*\(/g)) {
    const start = m.index + m[0].length;
    judge(m.index, text.slice(start, start + 200), "addListener");
  }
  for (const m of text.matchAll(/\.on[a-z]+\s*=(?!=)\s*/g)) judge(m.index, text.slice(m.index + m[0].length, m.index + m[0].length + 200), "on-handler");
  return out;
}

const shippedText = async (file) => {
  const { stripTestHooks } = await import(path.join(root, "scripts/ship.mjs"));
  return stripTestHooks(fs.readFileSync(path.join(root, file), "utf8"));
};

test("every observer and event-listener callback in the scripts that run on YouTube goes through timed(), so perf counts it", async (t) => {
  t.diagnostic(`content scripts: ${onYouTube.join(", ")}`);
  for (const file of onYouTube) {
    const text = await shippedText(file);
    assert.deepEqual(untimedCallbacks(text), [], file);
  }
});

test("timed() also counts calls and the slowest call for the main card observer", async () => {
  const text = await shippedText("content.js");
  assert.match(text, /const observer = new MutationObserver\(\s*timed\(/);
  assert.match(text, /function timed\(fn, counted = false\)/);
});

test("the observers-timed checker catches each red example and passes the timed forms", () => {
  const red = [
    "const o = new MutationObserver((records) => work(records));",
    "const io = new IntersectionObserver(onSeen);",
    "new ResizeObserver(function () { repin(); });",
    'document.addEventListener("scroll", () => x(), true);',
    'node.addEventListener(k.slice(2), v);',
    "chrome.storage.onChanged.addListener((c) => setList(c));",
    "function onMsg() {}\nchrome.runtime.onMessage.addListener(onMsg);",
    "video.onended = () => next();",
  ];
  for (const text of red) assert.notDeepEqual(untimedCallbacks(text), [], text);
  const green = [
    "const o = new MutationObserver(timed((records) => work(records)));",
    "const onSeen = timed((e) => see(e));\nconst io = new IntersectionObserver(onSeen);",
    'document.addEventListener("pointerover", timed(onPointer), { capture: true });',
    "syncPage = timed(syncPage);\nwindow.addEventListener('resize', syncPage);",
    "chrome.storage.onChanged.addListener(timed((c, area) => setList(c)));",
    'el("button", { onclick: () => go() })',
  ];
  for (const text of green) assert.deepEqual(untimedCallbacks(text), [], text);
});
