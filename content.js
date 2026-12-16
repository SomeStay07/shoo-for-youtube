(() => {
  const L = globalThis.ShooLib;
  if (!L || window.top !== window) return;
  const translate = L.translator(chrome.i18n);
  const t = (key, ...subs) => {
    try {
      return translate(key, ...subs);
    } catch {
      return "";
    }
  };
  const root = document.documentElement;
  const docPath = location.pathname;
  const NOT_SAVED = t("cardNotSaved");
  const alive = () => {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  };

  const CARD =
    "ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer, ytd-rich-grid-media, yt-lockup-view-model, ytm-shorts-lockup-view-model, ytd-reel-item-renderer, ytd-channel-renderer, ytd-playlist-renderer, ytd-radio-renderer, ytd-universal-watch-card-renderer, ytd-post-renderer, yt-official-card-view-model";
  const SHORT = "ytm-shorts-lockup-view-model, ytd-reel-item-renderer";
  const AD = "ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-video-renderer, ytd-search-pyv-renderer, ytd-promoted-sparkles-web-renderer, ytd-display-ad-renderer";
  const OWN = ".shoo-btn, .shoo-line, .shoo-reason, .shoo-menu, .shoo-page, .shoo-all";
  const CHANNEL_LINK = 'a[href^="/@"], a[href^="/channel/UC"], a[href^="https://www.youtube.com/@"], a[href^="https://www.youtube.com/channel/UC"]';
  const NOT_IDENTITY = "#description, #description-text, .metadata-snippet-container, #expandable-metadata, ytd-post-renderer #content-text, #home-content-text";
  const CHANNEL_PAGE = 'ytd-browse[page-subtype="channels"]';
  const LEFT_ALONE = 'ytd-playlist-panel-renderer, ytd-browse[page-subtype="playlist"]';
  const SIDEBAR = "#secondary, #related, ytd-watch-next-secondary-results-renderer";
  const HIDE = "data-shoo-hide";
  const SLOT = "data-shoo-slot";
  const SHELF_GONE = "data-shoo-shelf";
  const DONE = "data-shoo-done";
  const SEP = L.COLLAB_PART;

  let list = L.emptyList();
  let listJSON = null;
  let committed = L.emptyList();
  let matcher = L.compile(list);
  let ready = false;
  let page = L.pageOf(location.pathname);
  let exempt = null;
  let revealed = false;
  let pageState = null;
  let linkState = null;
  let cameFromResults = /\/results\?/.test(document.referrer);
  let pending = null;
  let lastSent = null;
  let healthDirty = true;
  let healthTicks = 0;
  let lastPage = null;
  const verdicts = new WeakMap();
  const applied = new WeakSet();
  const listedHref = new Map();
  const nearest = new WeakMap();
  const outers = new WeakMap();
  let allDirty = true;
  const slots = new Map();
  const removed = new Map();
  const learned = new Set();
  const stats = { calls: 0, ms: 0, maxMs: 0, applied: 0 };

  const text = (el) => (el?.textContent || "").replace(/\s+/g, " ").trim();
  const NOISE = `ytd-thumbnail, yt-thumbnail-view-model, #mouseover-overlay, ytd-moving-thumbnail-renderer, #expandable-metadata, ytd-expandable-metadata-renderer, #badges, ytd-badge-supported-renderer, #description-text, .metadata-snippet-container, #menu, ytd-menu-renderer, yt-interaction, #dismissed, tp-yt-paper-tooltip, ${OWN}`;
  const NO_CARDS = "#movie_player, ytd-player, tp-yt-iron-dropdown, ytd-comments, yt-chip-cloud-renderer, ytd-watch-metadata";
  const ZONE = "#video-title, h3, h1, #channel-info, ytd-channel-name, #attributed-channel-name, yt-content-metadata-view-model, #author-text, #channel-title, #byline-container";
  const NEAREST = `${NOISE}, ${ZONE}, ${CARD}, ${NO_CARDS}`;
  let depth = 0;
  function timed(fn, counted = false) {
    return function (...args) {
      if (depth) return fn.apply(this, args);
      depth++;
      const t0 = performance.now();
      try {
        return fn.apply(this, args);
      } finally {
        depth--;
        const dt = performance.now() - t0;
        stats.ms += dt;
        if (counted) {
          stats.calls++;
          if (dt > stats.maxMs) stats.maxMs = dt;
        }
      }
    };
  }
  const halt = timed((e) => e.stopPropagation());

  function sendOnce(message) {
    try {
      return chrome.runtime.sendMessage(message).catch(() => null);
    } catch {
      return Promise.resolve(null);
    }
  }

  async function send(message) {
    if (message.type === "health") return sendOnce(message);
    for (let attempt = 0; attempt < 3 && alive(); attempt++) {
      const res = await sendOnce(message);
      if (res !== null && res !== undefined) return res;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
    return null;
  }

  const opBase = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  let opSeq = 0;
  let chain = Promise.resolve();
  let inFlight = 0;
  let behind = false;
  const WRITE_WAIT_MS = 10000;
  function write(message, box = null, onFail = writeFailed) {
    const msg = { ...message, op: `${opBase}-${++opSeq}` };
    inFlight++;
    let timedOut = false;
    const run = chain.then(() => {
      let timer = 0;
      const sent = send(msg);
      sent.then((res) => {
        if (timedOut && res !== null && res !== undefined) landedLate(box);
      }, () => {});
      const giveUp = new Promise((r) => {
        timer = setTimeout(() => {
          timedOut = true;
          r(null);
        }, WRITE_WAIT_MS);
      });
      return Promise.race([sent, giveUp]).finally(() => clearTimeout(timer));
    });
    chain = run.catch(() => null);
    return run.then(
      (res) => {
        inFlight--;
        if (res === null || res === undefined) {
          onFail(box);
          if (timedOut && !inFlight) catchUp();
        } else {
          if (box) clearFailed(box);
          if (!inFlight && behind) catchUp();
        }
        return res;
      },
      () => {
        inFlight--;
        onFail(box);
        return null;
      },
    );
  }

  function landedLate(box) {
    if (box?.id === "shoo-page") {
      if (pageFailed === location.href) pageFailed = null;
      if (box.dataset.sig === "reload") delete box.dataset.sig;
    } else clearFailed(box);
    catchUp();
    syncPage();
  }

  function catchUp() {
    behind = false;
    chrome.storage.local.get("list").then(timed(({ list: stored }) => setList(stored)), () => {});
  }

  function el(tag, attrs = {}, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") node.className = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), timed(v));
      else node.setAttribute(k, v);
    }
    node.append(...kids);
    return node;
  }

  function stopAll(node) {
    for (const type of ["mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchend", "dblclick", "keydown", "keyup", "keypress"]) {
      node.addEventListener(type, halt);
    }
    return node;
  }

  function button(label, onClick, extra = {}) {
    return stopAll(
      el("button", { type: "button", ...extra, onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick(e);
      } }, label),
    );
  }

  const hrefInfo = new Map();
  function linksOf(scope) {
    const out = [];
    const seen = new Set();
    let skip = null;
    for (const a of scope.querySelectorAll(CHANNEL_LINK)) {
      const href = a.getAttribute("href");
      let info = hrefInfo.get(href);
      if (info === undefined) {
        const c = L.parseChannelHref(href);
        info = c ? { c, k: c.handle ? `h${L.normHandle(c.handle)}` : `i${c.id}` } : null;
        if (hrefInfo.size > 5000) hrefInfo.clear();
        hrefInfo.set(href, info);
      }
      if (!info || seen.has(info.k)) continue;
      skip ??= [...scope.querySelectorAll(NOT_IDENTITY)];
      if (skip.length && skip.some((n) => n.contains(a))) continue;
      seen.add(info.k);
      out.push({ ...info.c });
    }
    return out;
  }

  function nameParts(row) {
    if (!row) return [];
    const kids = [...row.children].filter((k) => k.getAttribute("aria-hidden") !== "true" && text(k));
    if (!kids[0] || kids[0].hasAttribute("aria-label")) return [];
    const parts = [kids[0]];
    for (const k of kids.slice(1)) {
      if (!SEP.test(text(k))) break;
      parts.push(k);
    }
    return parts;
  }

  function nameOf(card) {
    const heading = card.matches("yt-official-card-view-model") && card.querySelector("h1");
    if (heading && text(heading)) return { nameText: text(heading), collab: false };
    const collab = Boolean(card.querySelector("yt-avatar-stack-view-model, ytd-avatar-stack, yt-avatar-stack"));
    const attributed = card.querySelector("#attributed-channel-name");
    if (attributed && !attributed.hidden && text(attributed)) return { nameText: text(attributed), collab: collab || L.collabNames(text(attributed)).parts.length > 1 };
    for (const node of card.querySelectorAll("ytd-channel-name #text")) if (text(node)) return { nameText: text(node), collab };
    const parts = nameParts(card.querySelector("yt-content-metadata-view-model [role=group]"));
    if (parts.length) return { nameText: parts.map(text).join(" "), collab: collab || parts.length > 1 };
    const author = card.querySelector("#author-text");
    if (author && text(author)) return { nameText: text(author), collab };
    return { nameText: "", collab };
  }

  function titleOf(card) {
    if (card.matches("ytd-channel-renderer, ytd-universal-watch-card-renderer, ytd-post-renderer, yt-official-card-view-model")) return "";
    const node = card.querySelector("#video-title") || card.querySelector("h3");
    if (!node) return "";
    return node.getAttribute("title") || text(node);
  }

  function readCard(card) {
    const short = card.matches(SHORT);
    if (short) return { links: [], nameText: "", collab: false, title: titleOf(card), short };
    return { links: linksOf(card), ...nameOf(card), title: titleOf(card), short };
  }

  function outerOf(card) {
    let box = outers.get(card);
    if (!box || !box.contains(card)) {
      box = card.closest("ytd-rich-item-renderer") || card.closest("ytm-shorts-lockup-view-model-v2") || card;
      outers.set(card, box);
    }
    return box;
  }
  const innerOf = (box) => (box.matches(CARD) ? box : box.querySelector(CARD));
  const skipped = new WeakMap();
  function skipCard(card) {
    let v = skipped.get(card);
    if (v === undefined) {
      v = Boolean(card.closest(AD) || card.parentElement?.closest(CARD));
      skipped.set(card, v);
    }
    return v;
  }

  function headerHandle(header) {
    return [...(header?.querySelectorAll("yt-content-metadata-view-model [role=text]") || [])].map(text).find((s) => /^@\S+$/.test(s)) || "";
  }

  const pageHeader = () => (page === "channel" ? document.querySelector(`${CHANNEL_PAGE}:not([hidden]) yt-page-header-view-model`) : null);

  let nav = null;
  let shownPath = location.pathname;
  let shownKey = L.pageKey(location.pathname, location.search);
  let lastHref = location.href;
  let retryTimer = 0;
  let retryAt = 0;
  function notYet(handle) {
    const now = performance.now();
    const ms = L.pageWait(nav, { now, pathname: location.pathname, headerHandle: handle });
    if (ms > 0 && (!retryTimer || now + ms < retryAt)) {
      clearTimeout(retryTimer);
      retryAt = now + ms;
      retryTimer = setTimeout(() => {
        retryTimer = 0;
        syncNow();
      }, ms + 20);
    }
    return ms > 0;
  }

  function pageChannel(header = pageHeader()) {
    const own = headerHandle(header);
    const c = L.channelOfPage(location.pathname, { docPath, metaId: document.querySelector('meta[itemprop="identifier"][content^="UC"]')?.content, headerHandle: own });
    return c?.fromHeader && notYet(own) ? null : c;
  }

  function computeExempt() {
    if (page !== "channel") return null;
    const c = pageChannel();
    const r = c && L.matchSlot(matcher, c);
    return r ? L.entryKey(r.entry) : null;
  }

  function apply(card) {
    if (skipCard(card)) return;
    stats.applied++;
    const box = outerOf(card);
    const info = readCard(card);
    const v = ready && !box.closest(LEFT_ALONE) ? L.cardVerdict(matcher, info, { exempt: exempt && box.closest(CHANNEL_PAGE) ? exempt : null }) : null;
    if (!applied.has(card)) {
      applied.add(card);
      allDirty = true;
    }
    watchCard(card, !v);
    if (v) {
      const tag = v.kind;
      if (box.getAttribute(HIDE) !== tag) {
        box.setAttribute(HIDE, tag);
        allDirty = true;
      }
      verdicts.set(box, v);
      if (v.learn) learn(v);
      if (revealed) syncReason(box, v);
    } else if (box.hasAttribute(HIDE)) {
      unhideBox(box);
    }
    if (removed.size) syncRemoved(box);
    if (slots.size || box.hasAttribute(SLOT)) syncSlot(box);
    if (current && current.card === card) {
      if (holding() && channelSig(info) !== current.sig) dropButton();
      else labelButton(info);
    }
  }

  function unhideBox(box) {
    allDirty = true;
    box.removeAttribute(HIDE);
    box.removeAttribute(SLOT);
    verdicts.delete(box);
    slots.delete(box);
    if (revealed || box.lastElementChild?.matches(OWN)) for (const node of box.querySelectorAll(`${SLOT_LINE}, :scope > .shoo-reason`)) node.remove();
  }

  const learnQueue = new Map();
  let learnTimer = 0;
  function learn(v) {
    const key = `${v.field || "channels"}|${L.entryKey(v.entry)}`;
    const sig = key + JSON.stringify(v.learn);
    if (learned.has(sig)) return;
    learned.add(sig);
    learnQueue.set(key, { ...learnQueue.get(key), ...v.learn });
    learnTimer ||= setTimeout(flushLearn, 1000);
  }

  function flushLearn() {
    learnTimer = 0;
    const patches = [...learnQueue].map(([at, patch]) => {
      const cut = at.indexOf("|");
      return { key: at.slice(cut + 1), patch, ...(at.slice(0, cut) === "allow" ? { list: "allow" } : {}) };
    });
    learnQueue.clear();
    if (patches.length && alive()) write({ type: "learnMany", patches }, null, () => {});
  }

  function sweepAll() {
    for (const card of document.querySelectorAll(CARD)) apply(card);
    for (const box of document.querySelectorAll(`[${HIDE}]:not([${HIDE}="comment"])`)) if (!innerOf(box)) unhideBox(box);
    if (!attachComments()) sweepComments();
    syncPage();
    syncAllHidden(true);
  }

  function sweepActive() {
    for (const pageEl of document.querySelectorAll("ytd-page-manager > :not([hidden])")) for (const card of pageEl.querySelectorAll(CARD)) apply(card);
    syncPage();
    syncAllHidden(true);
  }

  function setList(stored) {
    committed = L.readList(stored);
    if (inFlight) {
      behind = true;
      return;
    }
    behind = false;
    const json = JSON.stringify(committed);
    if (ready && json === listJSON) return;
    healthDirty = true;
    listedHref.clear();
    list = committed;
    listJSON = json;
    matcher = L.compile(list);
    exempt = computeExempt();
    if (ready) sweepAll();
  }

  function localChange(next) {
    listedHref.clear();
    list = next;
    listJSON = JSON.stringify(list);
    matcher = L.compile(list);
    exempt = computeExempt();
    sweepAll();
  }

  let pageFailed = null;
  function showReload(box) {
    if (!box?.isConnected) return;
    if (box.id === "shoo-page") {
      pageFailed = location.href;
      box.dataset.sig = "reload";
      box.replaceChildren(el("span", { class: "shoo-text" }, NOT_SAVED));
      syncPage();
      return;
    }
    box.querySelector(":scope > .shoo-failed")?.remove();
    box.append(stopAll(el("div", { class: "shoo-line shoo-failed", role: "status" }, el("span", { class: "shoo-text" }, NOT_SAVED))));
    syncSlot(box);
  }

  function writeFailed(box) {
    if (box) slots.delete(box);
    pageState = null;
    linkState = null;
    if (!inFlight) behind = false;
    if (JSON.stringify(committed) !== listJSON) localChange(committed);
    showReload(box);
  }

  function clearFailed(box) {
    if (box?.id === "shoo-page") return;
    box?.querySelector(":scope > .shoo-failed")?.remove();
  }

  const labelOf = L.labelOf;

  let shared = null;
  let current = null;
  let menuCleanup = null;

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

  let pressing = false;
  let placeLate = false;
  const holding = () => Boolean(shared) && (pressing || shared.matches(":hover"));
  const released = timed(function released() {
    pressing = false;
    setTimeout(settle, 0);
  });
  const settle = timed(function settle() {
    if (!placeLate || holding()) return;
    placeLate = false;
    if (current?.card.isConnected) placeButton(current.card);
  });

  function sharedButton() {
    if (!shared) {
      shared = button("", () => {
        if (current?.box.isConnected) onCardButton(current.box, current.card);
      }, { class: "shoo-btn" });
      shared.append(glyph());
      shared.addEventListener("pointerdown", timed((e) => {
        if (e.button === 0) pressing = true;
      }));
      shared.addEventListener("pointerleave", released);
      shared.addEventListener("focusout", released);
      document.addEventListener("pointerup", released, true);
      document.addEventListener("pointercancel", released, true);
      window.addEventListener("blur", released);
    }
    return shared;
  }

  function anchorOf(card, box) {
    if (card.matches("yt-lockup-view-model")) {
      const row = card.querySelector("yt-content-metadata-view-model [role=group]");
      const grid = box !== card || Boolean(card.closest("ytd-watch-grid"));
      const side = !grid && Boolean(card.closest(SIDEBAR));
      const name = (grid || side) && nameParts(row).at(-1);
      if (name) {
        let after = name;
        while (after.nextElementSibling?.matches("span[aria-label]:not([role])") && !text(after.nextElementSibling)) after = after.nextElementSibling;
        const block = box.querySelector("h3")?.parentElement;
        const foot = block?.contains(row) ? block : row.closest("yt-content-metadata-view-model");
        return { node: box, append: true, kind: "shoo-lockup", pin: { row, name, after, avatar: null, foot, side } };
      }
      if (row) return { node: row, append: true, kind: "shoo-lockup" };
    }
    const attributed = card.querySelector("#channel-info #attributed-channel-name");
    if (attributed && !attributed.hidden && attributed.firstElementChild) return { node: attributed };
    const infoName = card.querySelector("#channel-info ytd-channel-name");
    if (infoName && !infoName.hidden) return { node: infoName };
    for (const name of card.querySelectorAll("ytd-channel-name")) if (!name.hidden && !name.parentElement?.closest("[hidden]")) return { node: name };
    const named = card.querySelector("#author-text") || (card.matches("yt-official-card-view-model") && card.querySelector("h1"));
    if (named) return { node: named };
    return { node: box, append: true, kind: "shoo-none" };
  }

  function avatarOf(box, row, rtl, r) {
    const head = box.querySelector("h3")?.getBoundingClientRect().top ?? null;
    for (const node of box.querySelectorAll(`${CHANNEL_LINK}, yt-avatar-shape`)) {
      if (row.contains(node) || node.closest(`button, [role=button], ${OWN}`)) continue;
      if (L.avatarBeside(node.getBoundingClientRect(), r, { rtl, head })) return node;
    }
    for (const node of box.querySelectorAll("yt-avatar-stack-view-model")) {
      if (row.contains(node) || node.closest(OWN)) continue;
      if (L.avatarBeside(node.getBoundingClientRect(), r, { rtl, head, stack: true })) return node;
    }
    return null;
  }

  function nextIn(after, r, rtl) {
    for (let n = after.nextElementSibling; n; n = n.nextElementSibling) {
      const m = n.getBoundingClientRect();
      if (!m.width) continue;
      return (rtl ? m.right > r.left : m.left < r.right) ? m : null;
    }
    return null;
  }

  const titleLink = (card) => card.querySelector("h3 a[href], a#video-title-link, a#video-title");
  const keyed = () => Boolean(shared) && document.activeElement === shared && shared.matches(":focus-visible");
  function keepFocus(btn, card) {
    const to = btn.classList.contains("shoo-none") ? titleLink(card) : btn;
    if (to && document.activeElement !== to) to.focus({ preventScroll: true });
  }

  const channelSig = (info) => JSON.stringify(L.cardChannels(info));

  function labelButton(info) {
    if (!shared || !alive()) return;
    const channels = L.cardChannels(info);
    if (!channels.length) return;
    const label = channels.length > 1 ? t("cardHideCollab") : t("cardHide", labelOf(channels[0]));
    if (shared.getAttribute("aria-label") === label) return;
    shared.setAttribute("aria-label", label);
    shared.title = channels.length > 1 ? label : t("cardHideTip", labelOf(channels[0]));
  }

  function dropButton() {
    sizes.disconnect();
    pressing = false;
    placeLate = false;
    closeMenus();
    current?.box.removeAttribute("data-shoo-card");
    current = null;
    shared?.remove();
  }

  function placeButton(card) {
    if (!alive()) {
      dropButton();
      return false;
    }
    if (!ready || skipCard(card) || card.matches(SHORT) || card.closest(CHANNEL_PAGE) || card.closest(LEFT_ALONE)) return false;
    const box = outerOf(card);
    if (box.hasAttribute(HIDE)) return false;
    const info = readCard(card);
    if (!L.cardChannels(info).length) return false;
    if (current?.box === box && shared?.parentElement && holding()) {
      if (channelSig(info) !== current.sig) {
        dropButton();
        return false;
      }
      current.card = card;
      placeLate = true;
      labelButton(info);
      return true;
    }
    const btn = sharedButton();
    const same = current?.box === box;
    if (!same) {
      closeMenus();
      current?.box.removeAttribute("data-shoo-card");
      box.setAttribute("data-shoo-card", "");
    }
    const anchor = anchorOf(card, box);
    current = { card, box, pin: anchor.pin || null, sig: channelSig(info) };
    const focused = document.activeElement === btn;
    const keep = same && focused && keyed();
    if (anchor.append) {
      if (anchor.node.lastElementChild !== btn) anchor.node.append(btn);
    } else if (anchor.node.nextElementSibling !== btn) anchor.node.after(btn);
    sizes.disconnect();
    if (anchor.pin) {
      pin(btn, box, anchor.pin, keep);
      for (const node of new Set([box, anchor.pin.row, anchor.pin.name, anchor.pin.after, anchor.pin.avatar, anchor.pin.foot].filter(Boolean))) sizes.observe(node);
    } else setKind(btn, anchor.kind);
    if (focused) keepFocus(btn, card);
    labelButton(info);
    return true;
  }

  function setKind(btn, kind, spot = null) {
    btn.classList.toggle("shoo-lockup", kind === "shoo-lockup");
    btn.classList.toggle("shoo-none", kind === "shoo-none");
    btn.classList.toggle("shoo-pin", Boolean(spot));
    btn.classList.toggle("shoo-foot", Boolean(spot?.foot));
    for (const side of ["left", "right", "top"]) {
      if (spot && side in spot) btn.style.setProperty(side, `${spot[side]}px`);
      else btn.style.removeProperty(side);
    }
  }

  const touchOnly = matchMedia("(hover: none)");
  const GAP_STOP = `${SIDEBAR}, ytd-page-manager`;
  function gapBelow(box) {
    const k = box.getBoundingClientRect();
    let min = Infinity;
    for (let n = box; n && !n.matches(GAP_STOP); n = n.parentElement) {
      for (let next = n.nextElementSibling; next; next = next.nextElementSibling) {
        const r = next.getBoundingClientRect();
        if (r.height && r.top >= k.bottom - 1 && r.left < k.right && r.right > k.left) min = Math.min(min, r.top - k.bottom);
      }
      if (Number.isFinite(min)) return min;
    }
    return 0;
  }
  function clipBelow(box) {
    const bottom = box.getBoundingClientRect().bottom;
    let min = Infinity;
    for (let n = box.parentElement; n && !n.matches(GAP_STOP); n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.overflowY !== "visible" || cs.overflowX !== "visible" || /paint|strict|content/.test(cs.contain)) min = Math.min(min, n.getBoundingClientRect().bottom - bottom);
    }
    return min;
  }
  function pin(btn, box, p, keep = false) {
    const { row, after } = p;
    const rtl = getComputedStyle(row).direction === "rtl";
    const r = row.getBoundingClientRect();
    const avatar = (p.avatar = avatarOf(box, row, rtl, r));
    const a = avatar?.getBoundingClientRect() ?? null;
    const buttons = [];
    for (const b of box.querySelectorAll("button, [role=button]")) {
      if (b === btn || b.closest(OWN) || avatar?.contains(b)) continue;
      const m = b.getBoundingClientRect();
      if (!m.width || !m.height || (a && b.contains(avatar) && L.wraps(m, a))) continue;
      buttons.push(m);
    }
    for (const slot of box.querySelectorAll("yt-lockup-metadata-view-model > :empty")) {
      const m = slot.getBoundingClientRect();
      if (!m.width && !m.height && getComputedStyle(slot).position === "absolute") buttons.push(L.menuSlot(m, rtl));
    }
    const spot = L.pinSpot({ rtl, box: box.getBoundingClientRect(), row: r, end: after.getBoundingClientRect(), avatar: a, foot: p.foot?.getBoundingClientRect() ?? null, next: nextIn(after, r, rtl), buttons, below: touchOnly.matches ? 0 : avatar ? parseFloat(getComputedStyle(box).marginBottom) : p.foot ? Math.min(gapBelow(box), clipBelow(box)) : 0, footLast: !p.side });
    if (spot.kind === "pin") setKind(btn, "shoo-lockup", spot);
    else if (keep) placeLate = true;
    else setKind(btn, "shoo-none");
  }

  const sizes = new ResizeObserver(timed(() => repin()));
  function repin() {
    if (!current?.pin || shared?.parentElement !== current.box || !current.pin.row.isConnected) return;
    if (holding()) {
      placeLate = true;
      return;
    }
    const focused = document.activeElement === shared;
    pin(shared, current.box, current.pin, focused && keyed());
    if (focused) keepFocus(shared, current.card);
  }

  let pointerTimer = 0;
  let pointerCard = null;
  function cardUnder(target) {
    if (!(target instanceof Element) || (current && current.box.contains(target) && current.card.isConnected)) return null;
    if (target.closest(OWN)) return null;
    return target.closest(CARD);
  }
  function onPointer(e) {
    const card = cardUnder(e.target);
    if (!card || card === pointerCard) return;
    pointerCard = card;
    clearTimeout(pointerTimer);
    pointerTimer = setTimeout(placePointerCard, 120);
  }
  const placePointerCard = timed(function placePointerCard() {
    const card = pointerCard;
    pointerCard = null;
    if (shared && document.activeElement === shared && shared.matches(":focus-visible")) return;
    if (card?.isConnected && card.matches(":hover")) placeButton(card);
  });
  function onFocus(e) {
    const card = cardUnder(e.target);
    if (card) placeButton(card);
  }
  document.addEventListener("pointerover", timed(onPointer), { capture: true, passive: true });
  document.addEventListener("focusin", timed(onFocus), true);

  function focusButton(box) {
    const card = innerOf(box);
    if (card && placeButton(card)) keepFocus(shared, card);
  }

  let openMenu = null;
  function closeMenus() {
    if (!openMenu) return;
    menuCleanup?.();
    menuCleanup = null;
    openMenu.remove();
    openMenu = null;
    shared?.setAttribute("aria-expanded", "false");
  }

  function onCardButton(box, card) {
    if (!alive()) {
      dropButton();
      return showReload(box);
    }
    const channels = L.cardChannels(readCard(card));
    if (channels.length === 1) return block(channels[0], box);
    if (!channels.length) return;
    const btn = shared;
    const open = box.querySelector(":scope > .shoo-menu");
    closeMenus();
    if (open) return btn.focus();
    const menu = stopAll(el("div", { class: "shoo-menu", role: "group", "aria-label": t("cardHideCollab") }, el("p", {}, t("cardHideCollab"))));
    for (const c of channels) menu.append(button(labelOf(c), () => {
      closeMenus();
      block(c, box);
    }));
    menu.addEventListener(
      "keydown",
      timed((e) => {
        if (e.key !== "Escape") return;
        closeMenus();
        btn.focus();
      }),
      true,
    );
    const b = btn.getBoundingClientRect();
    const o = box.getBoundingClientRect();
    menu.style.top = `${Math.round(b.bottom - o.top + 4)}px`;
    menu.style.left = `${Math.round(Math.max(0, Math.min(b.left - o.left, o.width - 200)))}px`;
    box.append(menu);
    openMenu = menu;
    btn.setAttribute("aria-expanded", "true");
    menu.querySelector("button")?.focus();
    const outside = timed((e) => {
      if (!menu.contains(e.target) && !btn.contains(e.target)) closeMenus();
    });
    const timer = setTimeout(() => document.addEventListener("click", outside, true), 0);
    menuCleanup = () => {
      clearTimeout(timer);
      document.removeEventListener("click", outside, true);
    };
  }

  function block(slot, box, how = {}) {
    if (!alive()) return showReload(box);
    clearFailed(box);
    const source = how.source || (box.closest(SIDEBAR) ? "sidebar" : "card");
    const sentAt = Date.now();
    const local = L.addChannel(list, slot, source, sentAt);
    if (!local.key) return;
    const state = { key: local.key, prev: local.prev, index: local.index, allowTaken: local.allowTaken ?? [], name: labelOf(slot), focus: true, text: how.text || null };
    slots.set(box, state);
    localChange(local.list);
    write({ type: "block", slot, source }, box).then((res) => {
      const settled = L.settleBlock(local, res, sentAt);
      if (settled) Object.assign(state, settled);
    });
  }

  function undoBlock(state, box) {
    if (!alive()) return showReload(box);
    clearFailed(box);
    localChange(L.undoBlock(list, state));
    write({ type: "undoBlock", key: state.key, prev: state.prev, index: state.index, allowTaken: state.allowTaken ?? [] }, box);
  }

  const SLOT_LINE = ":scope > .shoo-line:not(.shoo-removed, .shoo-failed)";
  function syncSlot(box) {
    const state = slots.get(box);
    const line = box.querySelector(SLOT_LINE);
    if (!state && !revealed && box.hasAttribute(HIDE) && box.querySelector(":scope > .shoo-failed")) {
      if (!box.hasAttribute(SLOT)) box.setAttribute(SLOT, "");
      line?.remove();
      return;
    }
    if (!state || revealed || !box.hasAttribute(HIDE)) {
      if (state && !box.hasAttribute(HIDE)) slots.delete(box);
      if (box.hasAttribute(SLOT)) box.removeAttribute(SLOT);
      line?.remove();
      return;
    }
    if (!box.hasAttribute(SLOT)) box.setAttribute(SLOT, "");
    if (line) return;
    const undo = button(t("undo"), () => {
      slots.delete(box);
      if (!alive()) return showReload(box);
      undoBlock(state, box);
      if (commentBoxes.has(box)) focusCommentButton(box);
      else focusButton(box);
    });
    const said = state.text ? `${state.text(state.name)}${state.allowTaken?.length ? ` ${t("allowRemovedNote")}` : ""}` : state.allowTaken?.length ? t("cardHiddenWasAllowed", state.name) : t("cardHidden", state.name);
    box.append(stopAll(el("div", { class: "shoo-line", role: "status" }, el("span", { class: "shoo-text" }, said), undo)));
    if (state.focus) {
      state.focus = false;
      undo.focus({ preventScroll: true });
    }
  }

  function clearSlots() {
    for (const box of [...slots.keys()]) {
      slots.delete(box);
      if (box.isConnected) syncSlot(box);
    }
  }

  const REVEAL = {
    channel: {
      text: (v) => t("reasonChannel", labelOf(v.entry)),
      id: (v) => L.entryKey(v.entry),
      action: "unhideChannel",
      remove(v) {
        const key = L.entryKey(v.entry);
        const r = L.removeChannel(list, key);
        if (!r.removed) return null;
        return { name: labelOf(r.removed), next: r.list, message: { type: "unhide", key }, undo: { next: () => L.restoreChannel(list, r.removed, r.index), message: { type: "restore", entry: r.removed, index: r.index } } };
      },
      link: L.FEATURES.nameLinkHelper ? {
        patch: (v) => (v.by === "name" ? L.linkPatch(v.entry, v.slot) : null),
        label: (v, p) => (p ? t("linkSaveHandle", p.handle) : ""),
      } : null,
    },
    word: {
      text: (v) => t("reasonWord", v.word),
      id: () => "",
      action: "unhideWord",
      remove(v) {
        const index = list.words.findIndex((w) => L.norm(w) === L.norm(v.word));
        if (index < 0) return null;
        const word = list.words[index];
        const until = list.wordUntil?.[L.norm(word)] ?? null;
        return { name: word, next: L.removeWord(list, word), message: { type: "removeWord", word }, undo: { next: () => L.restoreWord(list, word, index, until), message: { type: "restoreWord", word, index, ...(until ? { until } : {}) } } };
      },
      spare: L.FEATURES.allow ? {
        label: (v) => (v.channel ? t("allowByWords", labelOf(v.channel)) : ""),
        run(v) {
          const r = L.allowChannel(list, v.channel, "reveal", Date.now());
          if (!r.key) return null;
          const back = { key: r.key, prev: r.prev, index: r.index, blockTaken: r.blockTaken };
          const settle = (res) => res?.key && Object.assign(back, { key: res.key, prev: res.prev ?? null, index: res.index, blockTaken: Array.isArray(res.blockTaken) ? res.blockTaken : [] });
          return { text: t("allowDone", labelOf(v.channel)), next: r.list, message: { type: "allow", slot: v.channel, source: "reveal" }, settle, undo: { next: () => L.unallow(list, back).list, message: () => ({ type: "unallow", ...back }) } };
        },
      } : null,
    },
    comment: {
      text: (v) => t("reasonChannel", labelOf(v.entry)),
      id: (v) => L.entryKey(v.entry),
      action: "unhideChannel",
      remove: (v) => REVEAL.channel.remove(v),
    },
  };

  function unhideEntry(box, v) {
    if (!alive()) return showReload(box);
    clearFailed(box);
    const kind = REVEAL[v.kind];
    if (!kind) return;
    const done = kind.remove(v);
    if (!done) return;
    removed.set(box, { name: done.name, focus: true, undo: () => {
      localChange(done.undo.next());
      write(done.undo.message, box);
    } });
    localChange(done.next);
    write(done.message, box);
  }

  function spareEntry(box, v) {
    if (!alive()) return showReload(box);
    clearFailed(box);
    const done = REVEAL[v.kind].spare.run(v);
    if (!done) return;
    const prior = removed.get(box);
    removed.set(box, { name: done.text, text: done.text, done: true, focus: true, undo: () => {
      if (prior) removed.set(box, prior);
      refocus.add(box);
      localChange(done.undo.next());
      write(done.undo.message(), box);
    } });
    localChange(done.next);
    write(done.message, box).then(done.settle);
  }

  function removedLine(box, state, extraClass = "") {
    const undo = button(t("undo"), () => {
      if (!alive()) return showReload(box);
      removed.delete(box);
      state.undo();
    });
    const words = el("span", { class: "shoo-text" }, state.text ?? t("listRemoved", state.name));
    const line = stopAll(state.done ? el("div", { class: "shoo-reason shoo-done", role: "status" }, el("div", { class: "shoo-row" }, words, undo)) : el("div", { class: `shoo-line shoo-removed ${extraClass}`.trim(), role: "status" }, words, undo));
    line.dataset.name = state.name;
    if (state.focus) {
      state.focus = false;
      queueMicrotask(() => undo.focus({ preventScroll: true }));
    }
    return line;
  }

  function syncRemoved(box) {
    const state = revealed ? removed.get(box) : null;
    const line = box.querySelector(":scope > :is(.shoo-removed, .shoo-done)");
    if (!state || box.hasAttribute(HIDE)) {
      line?.remove();
      if (box.hasAttribute(DONE)) box.removeAttribute(DONE);
      return;
    }
    if (line?.dataset.name === state.name) return;
    line?.remove();
    box.toggleAttribute(DONE, Boolean(state.done));
    box.append(removedLine(box, state));
  }

  function linkRevealEntry(box, v, patch) {
    if (!alive()) return showReload(box);
    clearFailed(box);
    const key = L.entryKey(v.entry);
    const next = L.patchChannel(list, key, patch);
    localChange(next);
    write({ type: "learnMany", patches: [{ key, patch }] }, box);
  }

  const refocus = new WeakSet();
  function syncReason(box, v) {
    const kind = REVEAL[v.kind];
    if (!kind) return;
    const current = box.querySelector(":scope > .shoo-reason");
    const state = removed.get(box);
    const spare = kind.spare?.label(v) || "";
    const linkPatch = kind.link?.patch(v) || null;
    const linkLabel = linkPatch ? kind.link.label(v, linkPatch) : "";
    const label = `${kind.text(v)}|${kind.id(v)}|${spare}|${linkLabel}|${v.channel ? L.entryKey(v.channel) : ""}|${state?.name ?? ""}`;
    if (current?.dataset.label === label) return;
    current?.remove();
    const action = button(t(kind.action), () => unhideEntry(box, v));
    const acts = spare
      ? el("div", { class: "shoo-acts" }, action, button(spare, () => spareEntry(box, v), { class: "shoo-allow" }))
      : linkLabel
        ? el("div", { class: "shoo-link-acts" }, action, button(linkLabel, () => linkRevealEntry(box, v, linkPatch), { class: "shoo-link" }))
        : null;
    const line = stopAll(el("div", { class: "shoo-reason" }, el("div", { class: "shoo-row" }, el("span", {}, kind.text(v)), ...(acts ? [] : [action]))));
    if (acts) line.append(acts);
    if (state) line.append(removedLine(box, state));
    line.dataset.label = label;
    box.append(line);
    if (refocus.delete(box)) queueMicrotask(() => (line.querySelector(".shoo-allow") || action).focus({ preventScroll: true }));
  }

  function setReveal(on) {
    if (on === revealed) return;
    revealed = on;
    if (on) {
      clearSlots();
      root.setAttribute("data-shoo-reveal", "");
      for (const box of document.querySelectorAll(`[${HIDE}]`)) {
        const v = verdicts.get(box);
        if (v) syncReason(box, v);
      }
    } else {
      root.removeAttribute("data-shoo-reveal");
      removed.clear();
      for (const node of document.querySelectorAll(".shoo-reason, .shoo-removed")) node.remove();
      for (const box of document.querySelectorAll(`[${DONE}]`)) box.removeAttribute(DONE);
    }
    syncAllHidden(true);
  }

  const inActivePage = (node) => !node.closest("ytd-search[hidden], ytd-browse[hidden], ytd-watch-flexy[hidden], ytd-watch-grid[hidden]");

  function hiddenOnPage() {
    return [...document.querySelectorAll(`[${HIDE}]`)].filter((box) => inActivePage(box) && Boolean((box.closest(`[${SHELF_GONE}]`) || box).parentElement?.checkVisibility()));
  }

  const SHELF = "ytd-shelf-renderer, grid-shelf-view-model";
  function syncShelves() {
    if (page !== "search") return;
    for (const shelf of document.querySelectorAll(`ytd-search:not([hidden]) ${SHELF}`)) {
      let boxes = 0;
      let gone = 0;
      for (const card of shelf.querySelectorAll(CARD)) {
        if (skipCard(card)) continue;
        const box = outerOf(card);
        boxes++;
        if (box.hasAttribute(HIDE) && !box.hasAttribute(SLOT)) gone++;
      }
      const all = ready && boxes > 0 && gone === boxes;
      if (all !== shelf.hasAttribute(SHELF_GONE)) shelf.toggleAttribute(SHELF_GONE, all);
    }
  }

  function syncAllHidden(force = false) {
    if (!allDirty && !force) return;
    allDirty = false;
    syncShelves();
    const current = document.getElementById("shoo-all");
    let total = 0;
    let hidden = 0;
    let anchor = null;
    if (ready && page === "search" && !revealed && alive()) {
      anchor = document.querySelector("ytd-search:not([hidden]) ytd-section-list-renderer");
      if (anchor) {
        for (const card of anchor.querySelectorAll(CARD)) {
          if (card.matches(SHORT) || skipCard(card)) continue;
          total++;
          if (outerOf(card).hasAttribute(HIDE)) hidden++;
        }
      }
    }
    if (!total || hidden !== total) {
      current?.remove();
      return;
    }
    if (current && current.dataset.count === String(hidden) && current.nextElementSibling === anchor) return;
    current?.remove();
    const line = el("div", { id: "shoo-all", class: "shoo-all", role: "status" }, el("span", {}, t("allHidden", hidden)), button(t("showThem"), () => setReveal(true)));
    line.dataset.count = String(hidden);
    anchor.before(line);
  }

  const COMMENTS_ON = Boolean(L.FEATURES.comments);
  const COMMENT_BUTTON_ON = COMMENTS_ON && Boolean(L.FEATURES.commentButton);
  const THREAD = "ytd-comment-thread-renderer";
  const COMMENTS = ":is(ytd-watch-flexy, ytd-watch-grid):not([hidden]) ytd-comments#comments";
  const AUTHOR = "#header-author a#author-text";
  const commentBoxes = new WeakSet();
  let commentsEl = null;

  function authorOf(a) {
    const href = a?.getAttribute("href");
    if (!href) return null;
    let info = hrefInfo.get(href);
    if (info === undefined) {
      const c = L.parseChannelHref(href);
      info = c ? { c, k: c.handle ? `h${L.normHandle(c.handle)}` : `i${c.id}` } : null;
      if (hrefInfo.size > 5000) hrefInfo.clear();
      hrefInfo.set(href, info);
    }
    return info ? info.c : null;
  }

  function commentParts(thread) {
    const container = thread.querySelector(":scope > #comment-container");
    if (!container) return null;
    const reply = Boolean(thread.parentElement?.closest(THREAD));
    return { container, box: reply ? container : thread };
  }

  function applyComment(thread) {
    const parts = commentParts(thread);
    if (!parts) return;
    const { box, container } = parts;
    commentBoxes.add(box);
    const commentText = matcher.commentWords ? text(container.querySelector("#content-text")) : "";
    const v = ready && page === "watch" ? L.commentVerdict(matcher, authorOf(container.querySelector(AUTHOR)), commentText) : null;
    if (v) {
      if (box.getAttribute(HIDE) !== "comment") box.setAttribute(HIDE, "comment");
      verdicts.set(box, v);
      if (revealed) syncReason(box, v);
    } else if (box.hasAttribute(HIDE)) unhideBox(box);
    if (removed.size) {
      syncRemoved(box);
      const line = box !== container && box.querySelector(":scope > .shoo-removed");
      if (line && line.previousElementSibling !== container) container.after(line);
    }
    if (slots.size || box.hasAttribute(SLOT)) syncSlot(box);
  }

  function sweepComments() {
    if (!commentsEl?.isConnected) return;
    for (const thread of commentsEl.getElementsByTagName(THREAD)) applyComment(thread);
  }

  const commentWatch = COMMENTS_ON
    ? new MutationObserver(timed((records) => {
        if (!ready) return;
        const todo = new Set();
        for (const r of records) {
          if (r.type === "attributes") {
            const thread = r.target.closest(THREAD);
            if (thread) todo.add(thread);
            continue;
          }
          for (const n of r.addedNodes) {
            if (n.nodeType !== 1 || ownNode(n)) continue;
            if (n.localName === THREAD) todo.add(n);
            else if (n.id === "author-text" || (matcher.commentWords && (n.id === "content-text" || n.closest?.("#content-text")))) {
              const thread = n.closest(THREAD);
              if (thread) todo.add(thread);
            }
            if (n.firstElementChild) for (const thread of n.getElementsByTagName(THREAD)) todo.add(thread);
          }
        }
        for (const thread of todo) if (thread.isConnected) applyComment(thread);
      }))
    : null;

  function attachComments() {
    if (!commentWatch) return false;
    const found = ready && page === "watch" ? document.querySelector(COMMENTS) : null;
    if (found === commentsEl && (!found || found.isConnected)) return false;
    commentWatch.disconnect();
    dropCommentButton();
    commentsEl = found;
    if (!found) return false;
    commentWatch.observe(found, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
    sweepComments();
    return true;
  }

  let cmtBtn = null;
  let cmt = null;
  function commentButton() {
    if (!cmtBtn) {
      cmtBtn = button("", () => onCommentButton(), { class: "shoo-btn shoo-cmt" });
      cmtBtn.append(glyph());
    }
    return cmtBtn;
  }

  function dropCommentButton() {
    cmt = null;
    cmtBtn?.remove();
  }

  function placeCommentButton(vm) {
    if (!COMMENT_BUTTON_ON || !ready || page !== "watch" || !alive() || !commentsEl?.contains(vm)) return false;
    const thread = vm.parentElement?.parentElement;
    const parts = thread?.localName === THREAD ? commentParts(thread) : null;
    if (!parts || parts.container !== vm.parentElement || parts.box.hasAttribute(HIDE)) return false;
    const header = vm.querySelector("#header-author");
    const a = header?.querySelector("a#author-text");
    const author = authorOf(a);
    if (!author) return false;
    const btn = commentButton();
    if (header.lastElementChild !== btn) header.append(btn);
    const r = (n) => n?.getBoundingClientRect() ?? null;
    if (!L.commentFits({ btn: r(btn), row: r(a), box: r(vm), menu: r(vm.querySelector("#action-menu")), text: r(vm.querySelector("#content-text")) })) {
      dropCommentButton();
      return false;
    }
    cmt = { vm, box: parts.box };
    const label = t("commentHideTip", labelOf(author));
    if (btn.getAttribute("aria-label") !== label) {
      btn.setAttribute("aria-label", label);
      btn.title = label;
    }
    return true;
  }

  function onCommentButton() {
    const vm = cmtBtn?.closest("ytd-comment-view-model");
    const thread = vm?.parentElement?.parentElement;
    const parts = thread?.localName === THREAD ? commentParts(thread) : null;
    if (!parts || parts.container !== vm.parentElement) return dropCommentButton();
    if (!alive()) {
      dropCommentButton();
      return showReload(parts.box);
    }
    const author = authorOf(vm.querySelector(AUTHOR));
    if (!author) return dropCommentButton();
    block(author, parts.box, { source: "comment", text: (name) => t("commentHidden", name) });
  }

  function focusCommentButton(box) {
    const vm = box.localName === THREAD ? box.querySelector(":scope > #comment-container > ytd-comment-view-model") : box.querySelector(":scope > ytd-comment-view-model");
    if (vm && placeCommentButton(vm)) cmtBtn.focus({ preventScroll: true });
  }

  function commentUnder(target) {
    if (!(target instanceof Element) || !commentsEl || target.closest(OWN)) return null;
    const vm = target.closest("ytd-comment-view-model");
    return vm && vm !== cmt?.vm && commentsEl.contains(vm) ? vm : null;
  }

  if (COMMENT_BUTTON_ON) {
    document.addEventListener("pointerover", timed((e) => {
      const vm = commentUnder(e.target);
      if (vm) placeCommentButton(vm);
    }), { capture: true, passive: true });
    document.addEventListener("focusin", timed((e) => {
      const vm = commentUnder(e.target);
      if (vm) placeCommentButton(vm);
    }), true);
  }

  function ownerInfo() {
    const header = pageHeader();
    if (notYet(headerHandle(header))) return null;
    if (page === "watch") {
      const owner = document.querySelector(":is(ytd-watch-flexy, ytd-watch-grid):not([hidden]) ytd-watch-metadata #owner");
      const renderer = owner?.querySelector("ytd-video-owner-renderer");
      if (!renderer) return null;
      const links = linksOf(renderer);
      const { nameText, collab } = nameOf(renderer);
      const name = collab ? L.collabNames(nameText).parts[0] : nameText;
      if (!name) return null;
      const row = owner.closest("#top-row") || owner.parentElement;
      return { host: owner, place: (node) => owner.append(node), line: (node) => node.previousElementSibling === row || row.after(node), slot: { ...(links[0] || {}), ...(name ? { name } : {}) }, source: "watch" };
    }
    if (page === "channel") {
      const actions = header?.querySelector("yt-flexible-actions-view-model");
      const c = pageChannel(header);
      if (!actions || !c) return null;
      const { slot, verified } = L.headerSlot(c, { name: text(header.querySelector("h1")), handle: headerHandle(header) });
      return { host: actions.parentElement, place: (node) => actions.after(node), slot, verified, source: "channel", head: L.normHandle(headerHandle(header)) };
    }
    return null;
  }

  function placePage(box, info, wide) {
    const asLine = wide && Boolean(info.line);
    const cls = asLine ? "shoo-line shoo-page-line" : "shoo-page";
    if (box.className !== cls) box.className = cls;
    if (asLine) info.line(box);
    else if (box.parentElement !== info.host) info.place(box);
  }

  function syncPage() {
    moved();
    let box = document.getElementById("shoo-page");
    const failed = pageFailed === location.href && box?.dataset.sig === "reload";
    const info = ready && (alive() || failed) ? ownerInfo() : null;
    if (!info) {
      box?.remove();
      return;
    }
    if (failed) return placePage(box, info, true);
    if (!box) box = stopAll(el("div", { id: "shoo-page", class: "shoo-page", role: "status" }));
    const just = pageState && pageState.href === location.href ? pageState : null;
    const linked = !just && linkState?.href === location.href ? linkState : null;
    const listed = just || linked ? null : L.matchSlot(matcher, info.slot);
    const byName = listed?.by === "name";
    const linkable = byName && info.source === "channel" && L.linkPatch(listed.entry, info.slot);
    const sig = just ? `just:${just.key}:${cameFromResults}:${Boolean(just.allowTaken?.length)}` : linked ? `linked:${linked.key}` : listed ? `listed:${L.entryKey(listed.entry)}:${byName}:${JSON.stringify(linkable)}` : `button:${JSON.stringify(info.slot)}`;
    placePage(box, info, Boolean(just || linked || listed));
    box.dataset.head = info.head || "";
    if (listed && info.source === "channel" && info.verified) {
      const patch = L.learnFrom(listed.entry, info.slot, listed.by, { rehandle: true });
      if (patch) learn({ entry: listed.entry, learn: patch });
    }
    const kept = !listed && matcher.allow && info.source === "channel" && info.verified ? L.matchSlot(matcher.allow, info.slot) : null;
    if (kept) {
      const patch = L.learnFrom(kept.entry, info.slot, kept.by);
      if (patch) learn({ entry: kept.entry, learn: patch, field: "allow" });
    }
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    if (linked) {
      box.replaceChildren(el("span", { class: "shoo-text" }, t("pageHidden")), button(t("undo"), () => {
        if (!alive()) return showReload(box);
        linkState = null;
        undoBlock(linked, box);
        document.querySelector("#shoo-page button")?.focus();
      }));
      return;
    }
    if (just) {
      const kids = [el("span", { class: "shoo-text" }, just.allowTaken?.length ? t("cardHiddenWasAllowed", just.name) : t("cardHidden", just.name))];
      if (cameFromResults) kids.push(button(t("pageBack"), () => history.back()));
      kids.push(button(t("undo"), () => {
        if (!alive()) return showReload(box);
        pageState = null;
        undoBlock(just, box);
        document.querySelector("#shoo-page button")?.focus();
      }));
      box.replaceChildren(...kids);
      return;
    }
    if (listed) {
      const key = L.entryKey(listed.entry);
      const kids = [el("span", { class: "shoo-text" }, byName ? t("pageHiddenByName", listed.entry.name) : t("pageHidden"))];
      if (linkable) kids.push(button(t("pageLinkChannel"), () => linkChannel(box, key)));
      box.replaceChildren(...kids, button(t("unhideChannel"), () => {
        if (!alive()) return showReload(box);
        if (moved() || !box.isConnected) return;
        const now = ownerInfo();
        const still = now && L.matchSlot(matcher, now.slot);
        if (!still || L.entryKey(still.entry) !== key) return redraw(box);
        localChange(L.removeChannel(list, key).list);
        write({ type: "unhide", key }, box);
        document.querySelector("#shoo-page button")?.focus();
      }));
      return;
    }
    box.replaceChildren(button(t("pageHide"), () => {
      if (!alive()) return showReload(box);
      if (moved() || !box.isConnected) return;
      const now = ownerInfo();
      if (!now || now.source !== info.source || L.entryKey(now.slot) !== L.entryKey(info.slot)) return redraw(box);
      const slot = now.slot;
      const sentAt = Date.now();
      const local = L.addChannel(list, slot, now.source, sentAt);
      if (!local.key) return;
      pageState = { href: location.href, key: local.key, prev: local.prev, index: local.index, allowTaken: local.allowTaken ?? [], name: labelOf(slot) };
      const state = pageState;
      localChange(local.list);
      document.querySelector("#shoo-page button")?.focus();
      write({ type: "block", slot, source: now.source }, box).then((res) => {
        const settled = L.settleBlock(local, res, sentAt);
        if (settled) Object.assign(state, settled);
      });
    }, { class: "shoo-main", title: t("cardHideTip", labelOf(info.slot)) }));
    box.querySelector("button.shoo-main")?.prepend(glyph());
  }

  function linkChannel(box, key) {
    if (!alive()) return showReload(box);
    if (moved() || !box.isConnected) return;
    const now = ownerInfo();
    const still = now?.source === "channel" ? L.matchSlot(matcher, now.slot) : null;
    const patch = still?.by === "name" && L.entryKey(still.entry) === key ? L.linkPatch(still.entry, now.slot) : null;
    if (!patch) return redraw(box);
    const index = list.channels.findIndex((e) => L.entryKey(e) === key);
    const next = L.patchChannel(list, key, patch);
    if (index < 0 || !next.channels[index]) return redraw(box);
    linkState = { href: location.href, key: L.entryKey(next.channels[index]), prev: list.channels[index], index };
    localChange(next);
    document.querySelector("#shoo-page button")?.focus();
    write({ type: "learnMany", patches: [{ key, patch }] }, box);
  }

  function staleHead() {
    const box = page === "channel" && document.getElementById("shoo-page");
    if (!box || box.dataset.head === undefined || L.normHandle(headerHandle(pageHeader())) === box.dataset.head) return;
    box.remove();
    syncPage();
  }

  function redraw(box) {
    const focused = box.contains(document.activeElement);
    delete box.dataset.sig;
    syncPage();
    if (focused) document.querySelector("#shoo-page button")?.focus();
  }

  function syncNow() {
    if (ready && page === "channel") {
      const now = computeExempt();
      if (now !== exempt) {
        exempt = now;
        sweepActive();
      }
    }
    syncPage();
    syncAllHidden();
  }

  let syncTimer = 0;
  function scheduleSync() {
    if (syncTimer) return;
    syncTimer = setTimeout(() => {
      syncTimer = 0;
      syncNow();
    }, 250);
  }

  const dirty = new Set();
  const targets = new Map();
  const late = new Set();
  const onScreen = new Set();
  const seenCards = new IntersectionObserver(
    timed((entries) => {
      for (const e of entries) {
        if (!e.target.isConnected) forget(e.target);
        else if (e.isIntersecting) onScreen.add(e.target);
        else onScreen.delete(e.target);
      }
    }),
  );
  const observed = new WeakSet();
  function watchCard(card, on) {
    if (on === observed.has(card)) return;
    if (on) {
      observed.add(card);
      seenCards.observe(card);
    } else {
      observed.delete(card);
      seenCards.unobserve(card);
      onScreen.delete(card);
    }
  }
  function forget(card) {
    watchCard(card, false);
    applied.delete(card);
  }
  const nearInfo = new WeakMap();
  function infoOf(near) {
    let info = nearInfo.get(near);
    if (!info) {
      if (near.matches(CARD)) info = { kind: 1, card: near };
      else if (near.matches(ZONE)) {
        const card = near.parentElement?.closest(CARD) || null;
        info = card ? { kind: 3, card } : { kind: 0, card: null };
      } else if (near.matches(NO_CARDS)) info = { kind: 2, card: null };
      else {
        const card = near.parentElement?.closest(CARD) || null;
        info = card ? { kind: 4, card } : { kind: 2, card: null };
      }
      nearInfo.set(near, info);
    }
    return info;
  }
  const NONE = {};
  const ownNode = (n) => n.nodeType === 1 && n.matches(OWN);
  function ownOnly(r) {
    if (r.type !== "childList") return false;
    let any = false;
    for (const n of r.addedNodes) {
      if (!ownNode(n)) return false;
      any = true;
    }
    for (const n of r.removedNodes) {
      if (n !== shared) return false;
      any = true;
    }
    return any;
  }
  const observer = new MutationObserver(timed((records) => {
    if (!ready) return;
    moved();
    let again = false;
    for (const r of records) {
      if (ownOnly(r)) continue;
      const node = r.target;
      if (current?.pin && r.type === "childList" && current.box.contains(node)) again = true;
      let info = targets.get(node);
      if (info === undefined) {
        let near = nearest.get(node);
        if (near === undefined || (near === NONE ? !node.isConnected : !near.contains(node))) {
          near = (node.nodeType === 1 && node.closest(NEAREST)) || NONE;
          nearest.set(node, near);
        }
        info = near === NONE ? null : infoOf(near);
        targets.set(node, info);
      }
      const kind = info ? info.kind : 0;
      if (kind === 0) {
        if (r.type === "childList") {
          for (const n of r.addedNodes) {
            if (n.nodeType !== 1) continue;
            if (n.matches(CARD)) dirty.add(n);
            else if (n.firstElementChild) for (const c of n.querySelectorAll(CARD)) dirty.add(c);
          }
        }
        continue;
      }
      if (kind === 2) continue;
      const card = info.card;
      if (kind === 3 || r.type === "attributes" || node === card) {
        dirty.add(card);
        continue;
      }
      if (kind === 1) {
        let structural = false;
        for (const n of r.addedNodes) if (n.nodeType === 1) {
          structural = true;
          break;
        }
        if (structural) {
          dirty.add(card);
          continue;
        }
      }
      late.add(card);
    }
    targets.clear();
    if (dirty.size) healthDirty = true;
    for (const card of dirty) if (card.isConnected) apply(card);
    dirty.clear();
    if (page === "watch" || page === "channel" || page === "search") scheduleSync();
    if (page === "channel") staleHead();
    if (again) repin();
  }, true));

  const SCOPE = { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] };
  const WATCH_EXPECT = ["#secondary", "#related", "ytd-watch-metadata #owner", "ytd-watch-next-secondary-results-renderer"];
  const WATCH_PARTS = WATCH_EXPECT.join(", ");
  const watched = new WeakSet();
  let manager = null;

  function watchNode(node) {
    if (!node || watched.has(node)) return;
    watched.add(node);
    observer.observe(node, SCOPE);
    healthDirty = true;
    if (!ready) return;
    for (const card of node.querySelectorAll(CARD)) apply(card);
    scheduleSync();
  }

  const pageParts = new WeakMap();
  function attachPage(pageEl) {
    const tag = pageEl.localName;
    if (tag === "ytd-search" || tag === "ytd-browse") return watchNode(pageEl);
    if (tag !== "ytd-watch-flexy" && tag !== "ytd-watch-grid") return;
    const known = pageParts.get(pageEl);
    const live = (part) => part.isConnected && pageEl.contains(part);
    if (known && WATCH_EXPECT.every((sel) => known.some((part) => part.matches(sel) && live(part)))) return;
    const parts = [...pageEl.querySelectorAll(WATCH_PARTS)];
    pageParts.set(pageEl, parts);
    for (const part of parts) {
      watchNode(part);
      const holder = part.parentElement;
      if (holder && !held.has(holder)) {
        held.add(holder);
        holders.observe(holder, { childList: true });
      }
    }
  }

  const held = new WeakSet();
  const holders = new MutationObserver(
    timed((records) => {
      const pages = new Set();
      for (const r of records) {
        if (![...r.addedNodes].some((n) => n.nodeType === 1)) continue;
        const pageEl = r.target.closest("ytd-watch-flexy, ytd-watch-grid");
        if (pageEl) pages.add(pageEl);
      }
      for (const pageEl of pages) attachPage(pageEl);
    }),
  );

  const managerObserver = new MutationObserver(
    timed((records) => {
      for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) attachPage(n);
    }),
  );

  const attachAll = timed(function attachAll() {
    if (!manager?.isConnected) {
      manager = document.querySelector("ytd-page-manager");
      if (!manager) return false;
      managerObserver.observe(manager, { childList: true });
    }
    for (const pageEl of manager.children) attachPage(pageEl);
    attachComments();
    return true;
  });

  const bootstrap = new MutationObserver(
    timed(() => {
      if (attachAll()) bootstrap.disconnect();
    }),
  );
  if (!attachAll()) bootstrap.observe(document, { childList: true, subtree: true });
  for (const delay of [500, 2000, 6000]) setTimeout(attachAll, delay);
  syncPage = timed(syncPage);
  syncAllHidden = timed(syncAllHidden);

  function beginMove() {
    nav = { start: performance.now(), finish: null, root: L.channelRoot(shownPath), handles: [...document.querySelectorAll(`${CHANNEL_PAGE} yt-page-header-view-model`)].map((h) => L.normHandle(headerHandle(h))).filter(Boolean) };
    closeMenus();
    clearSlots();
    setReveal(false);
    pageState = null;
    linkState = null;
    document.getElementById("shoo-page")?.remove();
  }

  function moved() {
    if (location.href === lastHref) return false;
    lastHref = location.href;
    const key = L.pageKey(location.pathname, location.search);
    if (key === shownKey) return false;
    shownKey = key;
    if (!nav || nav.finish != null) {
      beginMove();
      nav.finish = nav.start;
    } else document.getElementById("shoo-page")?.remove();
    return true;
  }

  document.addEventListener("yt-navigate-start", timed(beginMove));
  window.addEventListener("popstate", timed(() => {
    moved();
  }));

  document.addEventListener("yt-navigate-finish", timed(() => {
    moved();
    if (nav) nav.finish = performance.now();
    shownPath = location.pathname;
    const before = page;
    page = L.pageOf(location.pathname);
    if (before !== page || page !== "watch") cameFromResults = before === "search" && (page === "watch" || page === "channel");
    const wasExempt = exempt;
    exempt = computeExempt();
    pending = null;
    healthDirty = true;
    attachAll();
    setTimeout(attachAll, 1000);
    if (!ready) return;
    if (exempt !== wasExempt || (before === "playlist") !== (page === "playlist")) sweepActive();
    else {
      syncPage();
      syncAllHidden(true);
    }
  }));

  chrome.storage.local.get("list").then(timed(({ list: stored }) => {
    ready = true;
    setList(stored);
  }));

  chrome.storage.onChanged.addListener(timed((changes, area) => {
    if (area === "local" && changes.list) setList(changes.list.newValue);
  }));

  chrome.runtime.onMessage.addListener(
    timed((message, sender, respond) => {
      if (sender.id !== chrome.runtime.id) return;
      if (message.type === "count") respond({ count: hiddenOnPage().length, revealed });
      if (message.type === "reveal" || message.type === "hide") {
        setReveal(message.type === "reveal");
        respond({ ok: true });
      }
    }),
  );

  document.addEventListener("shoo:stats", () => root.setAttribute("data-shoo-stats", JSON.stringify({ ...stats, size: matcher.size })));

  const AREAS = {
    search: "ytd-search:not([hidden]) ytd-section-list-renderer",
    subs: 'ytd-browse[page-subtype="subscriptions"]:not([hidden])',
    home: 'ytd-browse[page-subtype="home"]:not([hidden])',
    sidebar: ":is(ytd-watch-flexy, ytd-watch-grid):not([hidden]) :is(#secondary, #related)",
  };
  const SURFACE_OF = { search: "search", subs: "subs", home: "home", watch: "sidebar" };
  const HEADERS = "h2, #title-container, yt-section-header-view-model, ytd-shelf-renderer #title";
  const visible = (node) => node.getClientRects().length > 0 && node.checkVisibility({ opacityProperty: true, visibilityProperty: true });

  const IDENTITY = `${CHANNEL_LINK}, ytd-channel-name #text, #attributed-channel-name, yt-content-metadata-view-model [role=group] > [role=text], #author-text`;

  function identified(card) {
    if (card.matches(SHORT) || skipCard(card)) return null;
    const video = card.querySelector('a[href^="/watch?v="]:not([href*="list="]), a[href^="/watch?v="][href*="list=PL"]');
    if (!video && !card.matches("ytd-channel-renderer")) return null;
    for (const node of card.querySelectorAll(IDENTITY)) if (node.tagName === "A" ? !node.closest(NOT_IDENTITY) : text(node)) return 1;
    return 0;
  }

  function identityCounts(area) {
    for (const card of onScreen) if (card.isConnected && area.contains(card) && identified(card)) return { cards: 1, identified: 1 };
    let cards = 0;
    for (const card of area.querySelectorAll(CARD)) {
      const one = identified(card);
      if (one === null) continue;
      cards++;
      if (one) return { cards, identified: 1 };
    }
    return { cards, identified: 0 };
  }

  function leaks(area, surface) {
    for (const a of area.querySelectorAll(CHANNEL_LINK)) {
      const href = a.getAttribute("href");
      let hit = listedHref.get(href);
      if (hit === undefined) {
        const c = L.parseChannelHref(href);
        hit = Boolean(c && L.matchSlot(matcher, c));
        listedHref.set(href, hit);
      }
      if (!hit) continue;
      if (a.closest(`${AD}, ${OWN}, ${LEFT_ALONE}, ytd-comments, ${HEADERS}`)) continue;
      if (visible(a)) return true;
    }
    if (surface !== "sidebar" || !matcher.names.size) return false;
    for (const node of area.querySelectorAll("yt-content-metadata-view-model [role=group]:first-child > [role=text]:first-child")) {
      if (node.hasAttribute("aria-label") || !L.matchSlot(matcher, { name: text(node) })) continue;
      if (node.closest(`${AD}, ${OWN}, ${LEFT_ALONE}`)) continue;
      if (visible(node)) return true;
    }
    return false;
  }

  function safetyNet() {
    const cards = new Set(late);
    late.clear();
    for (const card of onScreen) {
      if (card.isConnected) cards.add(card);
      else forget(card);
    }
    for (const card of cards) if (card.isConnected) apply(card);
    if (cards.size) healthDirty = true;
  }

  function healthTick() {
    if (!ready || document.hidden) return;
    safetyNet();
    attachAll();
    const surface = SURFACE_OF[page];
    healthTicks++;
    const fresh = (healthDirty && healthTicks % 2 === 0) || lastPage !== page || revealed || healthTicks % 3 === 0;
    if (fresh) healthDirty = false;
    lastPage = page;
    const area = fresh && surface && document.querySelector(AREAS[surface]);
    const missing = [];
    if (area) {
      const counts = identityCounts(area);
      if (L.identityMissing({ [surface]: counts }).length) missing.push(surface);
      else if (!revealed && matcher.size && leaks(area, surface)) missing.push(surface);
    }
    if (fresh && COMMENTS_ON && commentsEl?.isConnected) {
      let headers = 0;
      let identified = 0;
      for (const h of commentsEl.querySelectorAll("#header-author")) {
        if (!visible(h)) continue;
        headers++;
        if (authorOf(h.querySelector("a#author-text"))) {
          identified = 1;
          break;
        }
      }
      if (headers >= 5 && !identified) missing.push("comments");
    }
    const r = L.healthStep(pending, fresh, missing);
    pending = r.state;
    if (!r.report) return;
    if (page === "shorts" && L.FEATURES.shortsSkip) return;
    const sig = `${page}:${r.report.join(",")}`;
    if (sig === lastSent) return;
    lastSent = sig;
    send({ type: "health", page, missing: r.report });
  }
  setInterval(timed(healthTick), L.HEALTH_DELAY_MS);
  document.addEventListener("visibilitychange", timed(() => {
    if (ready && !document.hidden) safetyNet();
  }));
})();
