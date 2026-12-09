const LINK_HOSTS = ["docs.google.com", "chromewebstore.google.com"];
const ATTR = /\b([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const URL_ATTRS = new Set(["src", "href", "srcset", "data", "poster", "action"]);
const TAG = /<([a-z][\w-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;

export function thirdParty(html, pageUrl) {
  const page = new URL(pageUrl);
  const out = [];
  const judge = (what, ref, link = false) => {
    const r = String(ref).trim();
    if (!r || /^(?:#|data:|mailto:)/i.test(r)) return;
    let u;
    try {
      u = new URL(r, page);
    } catch {
      out.push(`${what} ${r} (unreadable)`);
      return;
    }
    if (u.host === page.host || (link && LINK_HOSTS.includes(u.host))) return;
    out.push(`${what} ${r}`);
  };
  for (const [, tag, attrs] of html.matchAll(TAG)) {
    const name = tag.toLowerCase();
    const values = {};
    for (const [, attr, dq, sq, bare] of attrs.matchAll(ATTR)) {
      const key = attr.toLowerCase();
      const value = dq ?? sq ?? bare;
      values[key] = value;
      if (!URL_ATTRS.has(key)) continue;
      const refs = key === "srcset" ? value.split(",").map((part) => part.trim().split(/\s+/)[0]) : [value];
      for (const ref of refs) judge(`<${tag} ${attr}>`, ref, name === "a" && key === "href");
    }
    if (name === "meta" && String(values["http-equiv"] || "").toLowerCase() === "refresh") out.push(`<meta http-equiv=refresh> ${values.content ?? ""}`);
    for (const [, ref] of attrs.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) judge(`<${tag} style> url()`, ref);
  }
  for (const [, body] of html.matchAll(/<script\b(?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/script\s*>/gi)) if (/https?:\/\/|\/\//i.test(body)) out.push(`<script> body names a URL: ${body.trim().slice(0, 80)}`);
  for (const [, ref] of html.matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/gi)) judge("@import", ref);
  for (const [, ref] of html.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) judge("url()", ref);
  return [...new Set(out)];
}
