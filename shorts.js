(() => {
  const L = globalThis.ShooLib;
  if (!L || !L.FEATURES.shortsSkip || window.top !== window) return;
  const translate = L.translator(chrome.i18n);
  const t = (key, ...subs) => {
    try {
      return translate(key, ...subs);
    } catch {
      return "";
    }
  };
  const alive = () => {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  };
  const S = L.SHORTS;
  const root = document.documentElement;
  const docPath = location.pathname;
  const NEXT = "ytd-shorts #navigation-button-down button";
  const OVERLAY = "ytd-shorts #reel-overlay-container";
  const BAR = `${OVERLAY} yt-reel-channel-bar-view-model a[href]`;
  const PANEL = "ytd-shorts ytd-video-description-header-renderer #channel-info a[href]";
  const ADS = ["ytd-ad-slot-renderer", "ytd-in-feed-ad-layout-renderer", "reels-ad-metadata-view-model", "yt-ad-metadata-shape", "ad-avatar-view-model", "ad-badge-view-model", "ad-button-view-model"].map((tag) => `${OVERLAY} ${tag}`).join(", ");
  const ACTIONS = `${OVERLAY} reel-action-bar-view-model`;
  const NAV = "ytd-shorts #navigation-button-up, ytd-shorts #navigation-button-down";
  const GUIDE = "ytd-mini-guide-renderer, tp-yt-app-drawer #guide-content";
  const HOLD_MS = { first: 6000, short: 4000, stopped: 8000 };
  const MARK = "\uE000";
  const SETTLE_MS = [30, 100, 300];

  const stats = { calls: 0, ms: 0, maxMs: 0 };
  let depth = 0;
  function timed(fn) {
    return function (...args) {
      if (depth) return fn.apply(this, args);
      depth++;
      const t0 = performance.now();
      try {
        return fn.apply(this, args);
      } finally {
        depth--;
        const dt = performance.now() - t0;
        stats.calls++;
        stats.ms += dt;
        if (dt > stats.maxMs) stats.maxMs = dt;
      }
    };
  }

  let stored = null;
  let compiled = null;
  const matcher = () => compiled || (compiled = L.shortsMatcher(stored));
  let visit = null;
  let cur = null;
  let carry = 0;
  let carryMismatch = 0;
  let epoch = 0;
  let navAt = -Infinity;
  let navPanel = null;
  let navPending = false;
  let restart = false;
  let click = null;
  let firstVisit = true;
  let observing = null;
  let lastPath = location.pathname;
  let urlTimer = 0;
  let urlUntil = 0;
  let healthy = true;
  let barEver = false;
  const stamps = new WeakMap();
  const log = [];

  const keyOf = (c) => (c?.handle ? `h:${L.normHandle(c.handle)}` : c?.id ? `i:${c.id}` : null);
  const hrefKey = (href) => keyOf(href ? L.parseChannelHref(href) : null);
  const panelHref = () => document.querySelector(PANEL)?.getAttribute("href") || null;
  const labelOf = (c) => c?.handle || c?.id || "";
  const onShorts = () => location.pathname.startsWith("/shorts");
  const skipped = new Map();
  let shortBtn = null;
  let undoState = null;

  function recordSkip(channel, res = null) {
    const key = keyOf(channel);
    const label = labelOf(channel);
    if (!key || !label) return;
    const prev = skipped.get(key);
    skipped.set(key, { key, label, count: (prev?.count || 0) + 1, res: res || prev?.res || null });
    while (skipped.size > 20) skipped.delete(skipped.keys().next().value);
  }

  function pressNext() {
    const next = document.querySelector(NEXT);
    if (next) next.click();
    return Boolean(next);
  }

  function removeShortBtn() {
    shortBtn?.remove();
  }

  function syncShortBtn(bar) {
    if (!L.FEATURES.shortsButton) return;
    if (!onShorts() || !bar || !bar.isConnected || document.querySelector(ADS)) return removeShortBtn();
    const channel = L.parseChannelHref(bar.getAttribute("href"));
    if (!channel) return removeShortBtn();
    const label = labelOf(channel);
    const name = bar.textContent?.trim() || label;
    if (!shortBtn) {
      shortBtn = document.createElement("button");
      shortBtn.type = "button";
      shortBtn.className = "shoo-short-btn";
      shortBtn.append(glyph());
      shortBtn.addEventListener("click", timed(onShortBlock));
    }
    const tip = t("cardHideTip", name);
    shortBtn.setAttribute("aria-label", t("cardHide", name));
    shortBtn.title = tip;
    shortBtn.dataset.href = bar.getAttribute("href") || "";
    shortBtn.dataset.name = name;
    if (shortBtn.previousElementSibling !== bar) bar.after(shortBtn);
  }

  async function onShortBlock(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!alive() || !shortBtn) return;
    const channel = L.parseChannelHref(shortBtn.dataset.href);
    if (!channel) return;
    const name = shortBtn.dataset.name || labelOf(channel);
    const slot = { ...channel, name };
    const res = await chrome.runtime.sendMessage({ type: "block", slot, source: "shorts" }).catch(() => null);
    if (!res?.key) return;
    recordSkip(channel, res);
    undoState = { key: res.key, prev: res.prev, index: res.index, allowTaken: res.allowTaken || [], label: labelOf(channel) };
    if (cur) cur.fired = true;
    pressNext();
    notify("blocked", name);
  }

  function note(entry) {
    log.push(entry);
    if (log.length > 40) log.shift();
  }

  function stampBar() {
    const bar = document.querySelector(BAR);
    if (bar && !stamps.has(bar)) stamps.set(bar, { epoch, at: performance.now() });
    if (bar) barEver = true;
    return bar;
  }

  const onMutations = timed(() => {
    if (observing === root && document.querySelector("ytd-shorts")) attach();
    sweep();
  });
  const observer = new MutationObserver(onMutations);

  function attach() {
    if (!alive()) return stop();
    if (!onShorts()) {
      if (observing) {
        observer.disconnect();
        observing = null;
      }
      return;
    }
    const target = document.querySelector("ytd-shorts") || root;
    if (observing === target) return;
    observer.disconnect();
    observer.observe(target, target === root ? { childList: true, subtree: true } : { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
    observing = target;
  }

  function stop() {
    observer.disconnect();
    observing = null;
    removeShortBtn();
    toast?.remove();
    toast = null;
    visit = null;
    cur = null;
    skipped.clear();
  }

  function leave() {
    if (visit) {
      carry = visit.misses;
      carryMismatch = visit.mismatches;
    }
    visit = null;
    cur = null;
    skipped.clear();
    undoState = null;
    removeShortBtn();
    clearTimeout(hideTimer);
    toast?.remove();
    toast = null;
  }

  function sweep() {
    if (!alive()) return stop();
    const path = location.pathname;
    if (path !== lastPath) {
      lastPath = path;
      if (!onShorts()) navPending = false;
      attach();
    }
    if (!onShorts()) {
      if (visit) leave();
      return;
    }
    const id = L.shortsId(path);
    if (!id) return startWatch();
    const now = performance.now();
    if (!cur || cur.id !== id) open(id, now);
    read(now);
  }
  const tick = timed(sweep);

  function startVisit(id, now) {
    const a = L.shortsArrival({ now, click, docPath: firstVisit ? docPath : "" });
    firstVisit = false;
    visit = L.shortsVisit({ picked: a.picked === "first" ? id : a.picked, fromChannel: a.fromChannel, spared: a.spared, misses: carry, mismatches: carryMismatch });
    region();
    announce();
  }

  function open(id, now) {
    const fromNav = navPending;
    navPending = false;
    if (!fromNav) {
      stampBar();
      epoch++;
    }
    if (restart) {
      restart = false;
      leave();
    }
    const prev = cur;
    if (!visit) startVisit(id, now);
    const strict = Boolean(prev) && prev.decided?.state !== "known";
    const picked = id === visit.picked || Boolean(click && L.shortsId(click.path) === id && now - click.at <= S.PICK_MS);
    cur = { id, t0: now, epoch, strict, barAfter: strict ? Math.max(now, prev.t0 + S.LATE_MS) : -Infinity, barOk: fromNav || !barEver, panelBase: fromNav ? navPanel : panelHref(), panelAt: null, picked, matcher: matcher(), decided: null, decidedAt: 0, checking: false, skip: null, fired: false, left: false };
    setTimeout(tick, S.FAST_MS + 5);
    setTimeout(tick, S.DECIDE_MS + 5);
  }

  function read(now) {
    const bar = stampBar();
    syncShortBtn(bar);
    if (!cur) return;
    if (cur.decided) return crossCheck(bar);
    if (cur.left) return;
    const panel = panelHref();
    const pk = hrefKey(panel);
    if (cur.panelAt === null && pk && pk !== hrefKey(cur.panelBase)) cur.panelAt = now;
    const seen = bar ? stamps.get(bar) : null;
    const r = L.reelChannel({ now, since: cur.t0, panelBase: cur.panelBase, panel, panelAt: cur.panelAt, panelOk: !cur.strict && !visit.barOnly, bar: bar?.getAttribute("href") || null, barFresh: cur.barOk && seen?.epoch === cur.epoch, barAt: seen?.at ?? null, barAfter: cur.barAfter, ad: Boolean(document.querySelector(ADS)) });
    if (r.state !== "wait") decide(r, now);
  }

  function decide(r, now) {
    const p = cur;
    p.decided = r;
    p.decidedAt = now;
    const channel = r.state === "known" ? r.channel : null;
    const s = L.shortsStep(visit, { id: p.id, channel, ad: r.state === "none" && r.ad, uncounted: (p.strict || !p.barOk) && Boolean(document.querySelector(BAR) || panelHref()), picked: p.picked }, p.matcher);
    visit = s.visit;
    note({ id: p.id, ch: labelOf(channel) || null, via: r.via || (r.ad ? "ad" : "none"), ms: Math.round(now - p.t0), act: s.act, why: s.why });
    if (s.health) report(s.health);
    p.checking = r.via === "panel";
    if (s.act === "skip") {
      p.skip = { notice: s.notice, label: labelOf(channel) };
      setTimeout(timed(() => fire(p)), S.FIRE_MS);
    } else if (s.notice === "stopped") notify("stopped", "");
  }

  function crossCheck(bar) {
    if (!cur.checking || !bar || stamps.get(bar)?.epoch !== cur.epoch) return;
    cur.checking = false;
    const agree = hrefKey(bar.getAttribute("href")) === keyOf(cur.decided.channel);
    const s = L.shortsCheck(visit, agree);
    visit = s.visit;
    if (!agree) note({ id: cur.id, mismatch: bar.getAttribute("href") });
    if (s.health) report(s.health);
  }

  function fire(p) {
    if (!p.skip || p.fired) return;
    const channel = p.decided.channel;
    const verdict = L.shortsFire(p, { urlId: L.shortsId(location.pathname), listed: Boolean(L.reelListed(matcher(), channel) && L.reelListed(p.matcher, channel)), alive: alive(), hidden: document.hidden, clicked: p.fired, navigating: navAt > p.decidedAt });
    if (verdict === "hidden") return;
    if (verdict !== "click") {
      note({ id: p.id, drop: verdict });
      p.skip = null;
      return;
    }
    const clicked = pressNext();
    p.fired = true;
    note({ id: p.id, clicked, ms: Math.round(performance.now() - p.t0) });
    if (clicked) {
      recordSkip(channel);
      notify(p.skip.notice, p.skip.label);
    }
  }

  function announce() {
    try {
      chrome.runtime.sendMessage({ type: "health", page: "shorts", missing: healthy ? [] : ["shorts"] }).catch(() => {});
    } catch {}
  }

  function report(state) {
    const bad = state === "bad";
    if (!bad && healthy) return;
    healthy = !bad;
    announce();
  }

  function glyph() {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    const circle = document.createElementNS(NS, "circle");
    for (const [k, v] of Object.entries({ cx: "8", cy: "8", r: "6.25", fill: "none", stroke: "currentColor", "stroke-width": "1.5" })) circle.setAttribute(k, v);
    const path = document.createElementNS(NS, "path");
    for (const [k, v] of Object.entries({ d: "M3.6 3.6l8.8 8.8", stroke: "currentColor", "stroke-width": "1.5" })) path.setAttribute(k, v);
    svg.append(circle, path);
    return svg;
  }

  let toast = null;
  let hideTimer = 0;
  let hideAt = 0;
  const hide = timed(() => toast?.classList.remove("shoo-on"));
  const holdOn = timed(() => clearTimeout(hideTimer));
  const holdOff = timed(() => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, Math.max(1500, hideAt - performance.now()));
  });

  const rectOf = (sel) => {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    return r && r.width && r.height ? r : null;
  };

  const PANEL_OPEN = 'ytd-shorts ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]';
  const hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  function place(node, kind) {
    const reel = rectOf(OVERLAY);
    const vw = root.clientWidth || innerWidth;
    const reset = () => {
      node.classList.remove("shoo-in-reel", "shoo-long");
      for (const p of ["left", "right", "top", "--shoo-room"]) node.style.removeProperty(p);
    };
    reset();
    if (!reel) {
      node.style.left = "24px";
      return "side";
    }
    const panels = [...document.querySelectorAll(PANEL_OPEN)].map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.height);
    const acts = rectOf(ACTIONS);
    const right = Math.max(reel.right, acts?.right ?? 0);
    const navs = [...document.querySelectorAll(NAV)].map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.left >= right);
    const guides = [...document.querySelectorAll(GUIDE)].map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.right <= reel.left);
    const guideRight = Math.max(0, ...guides.map((r) => r.right), ...panels.filter((r) => r.right <= reel.left).map((r) => r.right));
    const leftEnd = Math.min(reel.left, ...panels.filter((r) => r.left < reel.left && r.right > guideRight).map((r) => r.left));
    const rightStart = Math.max(right, ...panels.filter((r) => r.left < right && r.right > right && r.left > reel.left).map((r) => r.right));
    const navLeft = Math.min(vw, ...navs.map((r) => r.left), ...panels.filter((r) => r.left >= rightStart).map((r) => r.left));
    const rooms = [
      ["left", leftEnd - guideRight - 48],
      ["right", navLeft - rightStart - 48],
    ].sort((a, b) => b[1] - a[1]);
    const side = ([which, room]) => () => {
      if (which === "left") node.style.left = `${Math.round(guideRight + 24)}px`;
      else node.style.right = `${Math.round(vw - navLeft + 24)}px`;
      node.style.setProperty("--shoo-room", `${Math.floor(room)}px`);
      return "side";
    };
    const pill = (top) => () => {
      node.classList.add("shoo-in-reel");
      if (kind === "stopped" || kind === "first") node.classList.add("shoo-long");
      node.style.left = `${Math.round(reel.left + reel.width / 2)}px`;
      node.style.top = `${Math.round(top)}px`;
      node.style.setProperty("--shoo-room", `${Math.floor(Math.max(0, reel.width - 24))}px`);
      return "reel";
    };
    const tries = [...rooms.filter(([, room]) => room >= 200).map(side), pill(reel.top + 64), ...panels.map((r) => pill(r.bottom + 8)), ...rooms.filter(([, room]) => room >= 160).map(side)];
    for (const attempt of tries) {
      reset();
      const spot = attempt();
      if (!panels.length) return spot;
      const box = node.getBoundingClientRect();
      if (box.bottom <= reel.bottom - 48 || spot === "side") if (!panels.some((r) => hits(box, r))) return spot;
    }
    reset();
    return null;
  }

  function region() {
    if (toast?.isConnected) return false;
    toast = document.createElement("div");
    toast.className = "shoo-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.addEventListener("pointerenter", holdOn);
    toast.addEventListener("pointerleave", holdOff);
    (document.body || root).append(toast);
    return true;
  }

  function notify(kind, label) {
    if (!visit || document.hidden) return;
    if (region()) return requestAnimationFrame(timed(() => notify(kind, label)));
    const message = kind === "stopped" ? t("shortsStopped") : kind === "blocked" ? t("cardHidden", MARK) : kind === "first" ? t("shortSkippedFirst", MARK) : t("shortSkippedShort", MARK);
    const [before = "", after = ""] = message.split(MARK);
    const text = document.createElement("span");
    if (kind === "stopped") text.textContent = before;
    else text.append(before, Object.assign(document.createElement("b"), { textContent: label }), after);
    const kids = [glyph(), text];
    if (kind === "blocked" && undoState) {
      const saved = undoState;
      const undo = document.createElement("button");
      undo.type = "button";
      undo.className = "shoo-toast-undo";
      undo.textContent = t("undo");
      undo.addEventListener("click", timed(async () => {
        await chrome.runtime.sendMessage({ type: "undoBlock", key: saved.key, prev: saved.prev, index: saved.index, allowTaken: saved.allowTaken }).catch(() => null);
        skipped.delete(saved.key);
        undoState = null;
        hide();
      }));
      kids.push(undo);
    }
    toast.replaceChildren(...kids);
    toast.dataset.kind = kind;
    const hold = HOLD_MS[kind] || HOLD_MS.first;
    if (!place(toast, kind)) {
      toast.classList.remove("shoo-on");
      toast.replaceChildren();
      return;
    }
    toast.classList.add("shoo-on");
    clearTimeout(hideTimer);
    hideAt = performance.now() + hold;
    hideTimer = setTimeout(hide, hold);
  }

  const watchUrl = timed(() => {
    clearTimeout(urlTimer);
    if (location.pathname !== lastPath) sweep();
    if (performance.now() < urlUntil) urlTimer = setTimeout(watchUrl, 20);
  });
  function startWatch() {
    const was = urlUntil > performance.now();
    urlUntil = performance.now() + 3000;
    if (!was) watchUrl();
  }

  document.addEventListener("yt-navigate-start", timed(() => {
    if (!alive()) return stop();
    stampBar();
    navPanel = panelHref();
    epoch++;
    navAt = performance.now();
    navPending = true;
    if (cur && !cur.decided) {
      cur.left = true;
      if (visit) visit = L.shortsLeave(visit, cur.id);
    }
    if (onShorts()) startWatch();
  }));
  const settle = () => {
    if (onShorts()) return startWatch();
    for (const ms of SETTLE_MS) setTimeout(tick, ms);
  };
  document.addEventListener("yt-navigate-finish", timed(() => {
    attach();
    settle();
  }));
  window.addEventListener("popstate", timed(() => {
    sweep();
    settle();
  }));
  document.addEventListener("click", timed((e) => {
    if (!e.isTrusted) return;
    const a = e.target?.closest?.("a[href]");
    if (!a) return;
    let u;
    try {
      u = new URL(a.getAttribute("href"), location.href);
    } catch {
      return;
    }
    if (u.origin !== location.origin) return;
    click = { path: u.pathname, from: location.pathname, at: performance.now() };
    if (onShorts() && /^\/shorts\/?$/.test(u.pathname)) restart = true;
  }), true);
  document.addEventListener("visibilitychange", timed(() => {
    if (document.hidden) return;
    if (cur?.skip && !cur.fired) fire(cur);
    sweep();
  }));
  const setList = (list) => {
    stored = list;
    compiled = null;
  };
  chrome.storage.local.get("list").then(timed(({ list }) => setList(list)), () => {});
  chrome.storage.onChanged.addListener(timed((changes, area) => {
    if (area === "local" && changes.list) setList(changes.list.newValue);
  }));
  chrome.runtime.onMessage.addListener(timed((msg, sender, respond) => {
    if (!msg || sender.id !== chrome.runtime.id) return;
    if (msg.type === "shortsSkipped") {
      respond({ items: [...skipped.values()].reverse().map(({ key, label, count }) => ({ key, label, count })) });
      return;
    }
    if (msg.type === "shortsDropSkipped" && msg.key) {
      skipped.delete(msg.key);
      respond({ ok: true });
    }
  }));
  document.addEventListener("shoo:stats", timed((e) => { if (typeof e.detail === "string" && e.detail.startsWith("notice:")) { visit = visit || L.shortsVisit(); notify(e.detail.slice(7), "@shoodemo"); } root.setAttribute("data-shoo-shorts", JSON.stringify({ ...stats, observing: observing ? observing.localName : null, epoch, visit, log })); }));

  attach();
  if (onShorts() && !L.shortsId(location.pathname)) startWatch();
})();
