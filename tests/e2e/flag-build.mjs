import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, OUT } from "./harness.mjs";

export function flaggedBuild(name, flags, env = {}) {
  const dir = join(OUT, name);
  execFileSync(process.execPath, [join(ROOT, "scripts/build.mjs")], { env: { ...process.env, ...env, DIST: dir }, stdio: "ignore" });
  const file = join(dir, "chrome/lib.js");
  const src = readFileSync(file, "utf8");
  const out = src.replace(/const FEATURES = Object\.freeze\(\{([^}]*)\}\)/, (all, body) => `const FEATURES = Object.freeze({${body.replace(/(\w+): (true|false)/g, (m, k, v) => `${k}: ${k in flags ? flags[k] : v}`)}})`);
  const now = /const FEATURES = Object\.freeze\(\{([^}]*)\}\)/.exec(out)?.[1] || "";
  if (!Object.entries(flags).every(([k, v]) => now.includes(`${k}: ${v}`))) throw new Error(`could not set FEATURES ${JSON.stringify(flags)} in the test build`);
  writeFileSync(file, out);
  return join(dir, "chrome");
}
