export const BASE_OBSERVERS = { MutationObserver: 4, ResizeObserver: 1, IntersectionObserver: 1 };

const none = { MutationObserver: 0, ResizeObserver: 0, IntersectionObserver: 0 };
export const FOOTPRINT = {
  allow: { ui: ["button.shoo-allow", ".shoo-acts", ".shoo-done", "[data-shoo-done]"], observers: { ...none } },
  marks: { ui: ["#fineTune", "#words .reads"], observers: { ...none } },
  comments: { ui: [], observers: { ...none } },
  commentButton: { ui: [], observers: { ...none } },
  shortsSkip: { ui: [], observers: { ...none } },
};

export function expectedObservers(features) {
  const out = { ...BASE_OBSERVERS };
  for (const [flag, on] of Object.entries(features)) if (on) for (const [kind, n] of Object.entries(FOOTPRINT[flag].observers)) out[kind] += n;
  return out;
}
