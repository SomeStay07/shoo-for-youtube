export const PROBE_KEY = process.env.SHOO_I18N_PROBE_KEY || "extName";

export function readExtPage(key) {
  const base = { url: location.href, key, h1: document.querySelector("h1")?.textContent.trim() ?? null, lang: document.documentElement.lang, readyState: document.readyState, pageMs: Math.round(performance.now()) };
  try {
    return { ...base, value: chrome.i18n.getMessage(key), runtimeId: chrome.runtime.id };
  } catch (e) {
    return { ...base, value: undefined, runtimeId: null, error: `chrome.i18n unreadable: ${String(e?.message ?? e)}` };
  }
}

export function i18nVerdict(s) {
  if (typeof s?.value === "string" && s.value !== "") return null;
  return `extension page strings empty: chrome.i18n.getMessage("${s?.key}") returned ${JSON.stringify(s?.value ?? null)} on ${s?.url} ${JSON.stringify({ h1: s?.h1 ?? null, lang: s?.lang ?? null, runtimeId: s?.runtimeId ?? null, readyState: s?.readyState ?? null, pageMs: s?.pageMs ?? null, sinceLoadMs: s?.sinceLoadMs ?? null, sinceLaunchMs: s?.sinceLaunchMs ?? null, ...(s?.error ? { error: s.error } : {}) })}`;
}

export async function probeExtPage(page, probes) {
  const raw = await page.evaluate(readExtPage, PROBE_KEY);
  const now = Date.now();
  const s = { ...raw, sinceLoadMs: probes.loadedAt ? now - probes.loadedAt : null, sinceLaunchMs: now - probes.startedAt };
  probes.pages.push(s);
  const verdict = i18nVerdict(s);
  if (verdict) probes.blank.push(verdict);
  return { sample: s, verdict };
}

export function attachI18nProbe(context, probes) {
  const watch = (page) => {
    page.on("load", () => {
      if (!page.url().startsWith("chrome-extension://") || page.url().includes("_generated_background_page")) return;
      probeExtPage(page, probes).catch((e) => probes.skipped.push({ url: page.url(), why: String(e?.message ?? e).split("\n")[0].slice(0, 120) }));
    });
  };
  context.pages().forEach(watch);
  context.on("page", watch);
}
