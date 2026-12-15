import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ERRAND = join(ROOT, "..", "errand-for-youtube");
const LOCALES = ["en", "ru", "de", "es", "es_419", "pt_BR"];
const NEVER_UI = /\b(auto-?scroll|skip ads|undetectable|won't count a view|whitelist|allow ?list|doesn't touch the player|no wildcards?|detects? AI|AI[- ]detect|never breaks)\b/i;
const NEVER_DOCS = /\b(auto-?scroll|skip ads|undetectable|won't count a view|whitelist|allow ?list|doesn't touch the player|no wildcards?|never breaks)\b/i;

let failed = 0;
const report = (ok, msg) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};

for (const loc of LOCALES) {
  const m = JSON.parse(readFileSync(join(ROOT, "_locales", loc, "messages.json"), "utf8"));
  const bad = Object.entries(m)
    .filter(([, v]) => NEVER_UI.test(v.message))
    .map(([k]) => k);
  report(bad.length === 0, `_locales/${loc}: no never-say / AI / never-breaks claims${bad.length ? ` (${bad.join(", ")})` : ""}`);
}
for (const file of ["README.md", "PRIVACY.md"]) {
  const hit = NEVER_DOCS.exec(readFileSync(join(ROOT, file), "utf8"));
  report(!hit, `${file}: no never-say claims${hit ? ` (matched "${hit[0]}")` : ""}`);
}

if (existsSync(join(ERRAND, ".claude/text-gate/check-text.mjs"))) {
  const ru = Object.values(JSON.parse(readFileSync(join(ROOT, "_locales/ru/messages.json"), "utf8"))).map((v) => v.message).join("\n");
  try {
    const out = execFileSync(process.execPath, [join(ERRAND, ".claude/text-gate/check-text.mjs")], { input: ru, env: { ...process.env, CHECK_TEXT_NO_LT: "1" }, encoding: "utf8" });
    report(/Критичных \(error\): 0/.test(out), "ru text-gate (check-text.mjs): 0 critical errors");
  } catch (e) {
    report(false, `ru text-gate failed: ${String(e.stdout || e.message).slice(0, 200)}`);
  }
}
if (existsSync(join(ERRAND, "scripts/check-copy.mjs"))) {
  for (const [loc, lang] of [["en", "en"], ["de", "de"], ["es", "es"], ["pt_BR", "pt_BR"]]) {
    const text = Object.values(JSON.parse(readFileSync(join(ROOT, "_locales", loc, "messages.json"), "utf8"))).map((v) => v.message).join("\n");
    try {
      const out = execFileSync(process.execPath, [join(ERRAND, "scripts/check-copy.mjs"), "--file", "/dev/stdin", "--lang", lang], { input: text, encoding: "utf8" });
      report(/clean/.test(out), `${loc} check-copy.mjs: clean`);
    } catch (e) {
      report(false, `${loc} check-copy.mjs failed: ${String(e.stdout || e.message).slice(0, 200)}`);
    }
  }
}

console.log(`check:copy: ${failed ? `${failed} FAIL` : "all PASS"}`);
process.exitCode = failed ? 1 : 0;
