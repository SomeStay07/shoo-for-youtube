const LINK_HOSTS = ["docs.google.com", "chromewebstore.google.com"];
const ATTRS = /\b(src|href|srcset|data|poster|action)\s*=\s*(["'])(.*?)\2/gi;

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
  for (const [, tag, attrs] of html.matchAll(/<([a-z][\w-]*)\b([^>]*)>/gi)) {
    for (const [, attr, , value] of attrs.matchAll(ATTRS)) {
      const refs = attr.toLowerCase() === "srcset" ? value.split(",").map((part) => part.trim().split(/\s+/)[0]) : [value];
      for (const ref of refs) judge(`<${tag} ${attr}>`, ref, tag.toLowerCase() === "a" && attr.toLowerCase() === "href");
    }
    for (const [, ref] of attrs.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) judge(`<${tag} style> url()`, ref);
  }
  for (const [, ref] of html.matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/gi)) judge("@import", ref);
  for (const [, ref] of html.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) judge("url()", ref);
  return [...new Set(out)];
}
