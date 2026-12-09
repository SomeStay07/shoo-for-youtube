import { createRequire } from "node:module";
import { auditStyles, thirdParty } from "./release-checks.mjs";

const L = createRequire(import.meta.url)("../lib.js");
let failed = 0;
const line = (ok, text) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${text}`);
};

const head = await fetch(L.BYE_URL, { method: "HEAD", redirect: "manual" }).catch((e) => ({ status: 0, error: e.message }));
line(head.status === 200, `bye page HEAD ${L.BYE_URL} → ${head.status}${head.error ? ` (${head.error})` : ""}`);
if (head.status === 200) {
  const html = await (await fetch(L.BYE_URL, { redirect: "manual" })).text();
  const bad = thirdParty(html, L.BYE_URL);
  line(bad.length === 0, `bye page loads nothing third-party (only links to the form and the store)${bad.length ? `: ${bad.join(" · ")}` : ""}`);
  const text = async (url) => {
    let res = await fetch(url, { redirect: "manual" });
    if (res.status >= 500) {
      await new Promise((r) => setTimeout(r, 1500));
      res = await fetch(url, { redirect: "manual" });
    }
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    return res.text();
  };
  const styles = await auditStyles(html, L.BYE_URL, text);
  line(styles.length === 0, `bye page's own stylesheets load nothing third-party${styles.length ? `: ${styles.join(" · ")}` : ""}`);
} else line(false, "bye page third-party check skipped: the page isn't live");
console.log(`check:release: ${failed ? `${failed} FAIL` : "all PASS"}`);
process.exitCode = failed ? 1 : 0;
