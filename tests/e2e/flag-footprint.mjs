export const BASE_OBSERVERS = { MutationObserver: 4, ResizeObserver: 1, IntersectionObserver: 1 };

const none = { MutationObserver: 0, ResizeObserver: 0, IntersectionObserver: 0 };
export const FOOTPRINT = {
  allow: { ui: ["button.shoo-allow", ".shoo-acts", ".shoo-done", "[data-shoo-done]"], observers: { ...none } },
  marks: { ui: ["#fineTune", "#words .reads"], observers: { ...none } },
  comments: { ui: ['[data-shoo-hide="comment"]'], observers: { ...none, MutationObserver: 1 } },
  commentButton: { ui: [".shoo-cmt"], observers: { ...none } },
  shortsSkip: { ui: [".shoo-toast"], observers: { ...none, MutationObserver: 1 } },
  shortsButton: { ui: [".shoo-short-btn", "#shortsSkippedList"], observers: { ...none } },
  commentWords: { ui: ["#commentWordsRow"], observers: { ...none } },
  wordExpiry: { ui: [".word-until", ".expired-note"], observers: { ...none } },
  nameLinkHelper: { ui: ["a.find-yt", "button.shoo-link", ".shoo-link-acts"], observers: { ...none } },
};

export function expectedObservers(features) {
  const out = { ...BASE_OBSERVERS };
  for (const [flag, on] of Object.entries(features)) if (on) for (const [kind, n] of Object.entries(FOOTPRINT[flag].observers)) out[kind] += n;
  return out;
}
