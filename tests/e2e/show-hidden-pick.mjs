export function collectCards() {
  return [...document.querySelectorAll("ytd-search ytd-video-renderer")].map((c) => ({
    infoHref: c.querySelector("#channel-info a[href^='/@']")?.getAttribute("href") ?? null,
    nameHref: c.querySelector("ytd-channel-name a[href^='/@']")?.getAttribute("href") ?? null,
    name: c.querySelector("ytd-channel-name #text")?.textContent.trim() ?? "",
    title: c.querySelector("#video-title")?.getAttribute("title") || "",
  }));
}

const wordOf = (c) => (c?.title || "").split(/\s+/).find((w) => /^\p{L}{6,}$/u.test(w));

export function decidePick(cards, handle) {
  const href = `/${handle}`;
  let pick = { mineCount: 0 };
  for (const [via, key] of [["#channel-info", "infoHref"], ["ytd-channel-name", "nameHref"]]) {
    const mine = cards.filter((c) => c[key] === href);
    const other = cards.find((c) => c[key] && c[key] !== href);
    pick = { name: mine[0]?.name, mineCount: mine.length, otherWord: wordOf(other), mineWord: mine.map(wordOf).find(Boolean), via };
    if (pick.mineCount >= 2 && pick.otherWord && pick.mineWord) return { ok: true, pick };
  }
  return { ok: false, pick: { ...pick, cards: cards.length }, reason: `live: search shows no two ${handle} cards with a channel link (#channel-info or ytd-channel-name) plus a title word on another channel's card; the Show hidden checks can't run` };
}
