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

const IMPORT = /@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/gi;
const CSS_URL = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;

function cssRefs(css) {
  const imports = [...css.matchAll(IMPORT)].map((m) => m[1]);
  const urls = [...css.matchAll(CSS_URL)].map((m) => m[1]).filter((r) => !imports.includes(r));
  return { imports, urls };
}

export async function auditStyles(html, pageUrl, fetchText, maxSheets = 20) {
  const page = new URL(pageUrl);
  const out = [];
  const queue = [];
  const seen = new Set();
  const local = (ref, base) => {
    if (/^(?:#|data:)/i.test(ref.trim())) return null;
    try {
      const u = new URL(ref.trim(), base);
      return u.host === page.host ? u.href : null;
    } catch {
      return null;
    }
  };
  for (const [, attrs] of html.matchAll(/<link\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
    const values = Object.fromEntries([...attrs.matchAll(ATTR)].map(([, k, dq, sq, bare]) => [k.toLowerCase(), dq ?? sq ?? bare]));
    if (/\bstylesheet\b/i.test(values.rel || "") && values.href) {
      const u = local(values.href, page);
      if (u) queue.push(u);
    }
  }
  for (const [, css] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)) for (const ref of cssRefs(css).imports) {
    const u = local(ref, page);
    if (u) queue.push(u);
  }
  while (queue.length && seen.size < maxSheets) {
    const sheet = queue.shift();
    if (seen.has(sheet)) continue;
    seen.add(sheet);
    let css;
    try {
      css = await fetchText(sheet);
    } catch (e) {
      out.push(`${sheet}: can't be read (${e.message})`);
      continue;
    }
    const { imports, urls } = cssRefs(css);
    for (const ref of [...imports, ...urls]) {
      const u = local(ref, sheet);
      if (u === null && !/^(?:#|data:)/i.test(ref.trim())) out.push(`${sheet}: ${imports.includes(ref) ? "@import" : "url()"} ${ref}`);
      else if (u && imports.includes(ref)) queue.push(u);
    }
  }
  return out;
}
