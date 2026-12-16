const T0 = performance.now();
const L = globalThis.ShooLib;
const { createImporter, el } = globalThis.ShooImport;
const t = L.translator(chrome.i18n);
const LANG = chrome.i18n.getUILanguage();
const $ = (id) => document.getElementById(id);
const dateFmt = new Intl.DateTimeFormat(LANG, { dateStyle: "medium" });

let list = L.emptyList();
const removedChannels = new Map();
const removedWords = new Map();
const removedAllow = new Map();
const ALLOW = L.FEATURES.allow;
const RATE_MIN_ITEMS = 5;
let rateDismissed = false;
let healthBroken = false;
let holdingRemove = false;
let focusAfter = null;
let rendering = false;

const send = (message) => chrome.runtime.sendMessage(message).catch(() => null);
const labelOf = L.labelOf;
const channelUrl = (e) => (e.handle ? `https://www.youtube.com/${e.handle}` : `https://www.youtube.com/channel/${e.id}`);

function matches(q, ...values) {
  return !q || values.some((v) => v && L.norm(v).includes(q));
}

function removedRow(name, onUndo, id) {
  return el("li", { class: "row removed", id }, el("span", { class: "muted" }, t("listRemoved", name)), el("button", { type: "button", class: "link", onclick: onUndo }, t("undo")));
}

const ROWS = {
  channels: { label: "unhideChannel", op: "unhide", removed: removedChannels, id: "removed-", restore: "restore" },
  allow: { label: "unallowChannel", op: "unallow", removed: removedAllow, id: "removeda-", restore: "restoreAllow" },
};

function channelRow(e, kind = ROWS.channels) {
  const key = L.entryKey(e);
  const main = el("div", { class: "main" });
  const link = () => el("a", { href: channelUrl(e), target: "_blank", rel: "noopener" }, e.handle || e.id);
  const bare = kind === ROWS.allow && !e.name && (e.handle || e.id);
  main.append(e.name ? el("span", { class: "name" }, e.name) : bare ? el("span", { class: "name" }, link()) : el("span", { class: "name muted" }, t("listIdOnlyRow")));
  const meta = el("div", { class: "meta muted" });
  if ((e.handle || e.id) && !bare) meta.append(link());
  if (L.FEATURES.nameLinkHelper && kind === ROWS.channels && !e.handle && !e.id && e.name) {
    meta.append(el("a", { class: "find-yt", href: `https://www.youtube.com/results?search_query=${encodeURIComponent(e.name)}&sp=EgIQAg%3D%3D`, target: "_blank", rel: "noopener" }, t("listFindOnYouTube")));
  }
  if (e.added) meta.append(el("span", {}, dateFmt.format(new Date(e.added))));
  main.append(meta);
  const unhide = el("button", { type: "button", class: "secondary", onclick: async () => {
    const r = await send({ type: kind.op, key });
    if (r?.removed) {
      kind.removed.set(key, { entry: r.removed, index: r.index });
      focusAfter = `${kind.id}${key}`;
      render();
    }
  } }, kind === ROWS.allow ? t("unallowChannel") : t("unhideChannel"));
  return el("li", { class: "row", "data-key": key }, main, unhide);
}

async function removeWord(word, index, focusUndo = () => true) {
  const until = list.wordUntil?.[L.norm(word)] ?? null;
  await send({ type: "removeWord", word });
  removedWords.set(L.norm(word), { word, index, until });
  if (focusUndo()) focusAfter = `removedw-${L.norm(word)}`;
  render();
}

function wordRow(word) {
  const input = el("input", { type: "text", value: word, "aria-label": t("listWordLabel"), spellcheck: "false" });
  let current = word;
  let done = false;
  let held = false;
  let gone = false;
  const indexNow = () => list.words.findIndex((w) => L.norm(w) === L.norm(current) || L.norm(w) === L.norm(word));
  const commit = async (stays) => {
    if (done || rendering || !input.isConnected) return;
    const to = input.value.trim();
    if (to === word) return;
    const taken = L.norm(to) !== L.norm(word) && list.words.some((w) => L.norm(w) === L.norm(to));
    if (!L.norm(to) || taken) {
      done = true;
      removeWord(word, indexNow(), () => stays || document.activeElement === document.body || document.activeElement === input);
      return;
    }
    done = true;
    current = to;
    const res = await send({ type: "editWord", from: word, to });
    if (res?.changed) return;
    done = false;
    current = word;
    if (input.isConnected) input.value = word;
  };
  input.addEventListener("blur", (e) => {
    if (held || holdingRemove || !document.hasFocus()) return;
    commit(!e.relatedTarget);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") commit(true);
    if (e.key === "Escape") {
      input.value = current;
      input.blur();
    }
  });
  const remove = el("button", { type: "button", class: "secondary", onclick: () => {
    gone = true;
    removeWord(current, indexNow());
  } }, t("unhideWord"));
  remove.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    held = true;
    const up = () => {
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      setTimeout(() => {
        held = false;
        if (!gone && document.activeElement !== input) commit(false);
      }, 0);
    };
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
  });
  let expiry = null;
  if (L.FEATURES.wordExpiry) {
    const until = list.wordUntil?.[L.norm(word)] || 0;
    const opts = [
      ...(until > 0 ? [el("option", { value: "current" }, t("wordUntilDate", dateFmt.format(new Date(until))))] : []),
      el("option", { value: "" }, t("wordUntilKeep")),
      el("option", { value: "7d" }, t("wordUntil7d")),
      el("option", { value: "30d" }, t("wordUntil30d")),
    ];
    expiry = el("select", { class: "word-until", "aria-label": t("wordUntilLabel") }, ...opts);
    expiry.value = until > 0 ? "current" : "";
    expiry.addEventListener("change", () => {
      const v = expiry.value;
      if (v === "current") return;
      const DAY = 86_400_000;
      const nextUntil = v === "7d" ? Date.now() + 7 * DAY : v === "30d" ? Date.now() + 30 * DAY : null;
      send({ type: "setWordUntil", word: current, until: nextUntil });
    });
  }
  return el("li", { class: "row word", "data-word": word }, input, ...(expiry ? [expiry] : []), remove, ...wordReading(word, input));
}

const FOCUSABLE = "a, button, input, select";
const rowId = (row) => row.dataset.key ?? row.dataset.word ?? row.id;
function focusState() {
  const a = document.activeElement;
  const row = a instanceof HTMLElement ? a.closest("#channels > li, #words > li, #allow > li") : null;
  if (!row) return null;
  const typed = a.tagName === "INPUT";
  return { box: row.parentElement.id, id: rowId(row), at: [...row.parentElement.children].indexOf(row), item: [...row.querySelectorAll(FOCUSABLE)].indexOf(a), typed, value: a.value, start: typed ? a.selectionStart : 0, end: typed ? a.selectionEnd : 0, dir: typed ? a.selectionDirection : "none" };
}

function refocus(s) {
  const rows = [...$(s.box).children];
  const same = rows.find((r) => rowId(r) === s.id);
  const row = same || rows[Math.min(s.at, rows.length - 1)];
  if (!row) return;
  const items = [...row.querySelectorAll(FOCUSABLE)];
  const to = items[s.item] || items[0];
  if (!to) return;
  to.focus({ preventScroll: true });
  if (!same || !s.typed || to.tagName !== "INPUT") return;
  to.value = s.value;
  to.setSelectionRange(s.start, s.end, s.dir);
}

function render() {
  const kept = focusState();
  rendering = true;
  try {
    draw();
  } finally {
    rendering = false;
  }
  if (focusAfter) {
    document.getElementById(focusAfter)?.querySelector("button")?.focus();
    focusAfter = null;
  } else if (kept) refocus(kept);
}

let hidden = L.compile(L.emptyList());
function channelRows(entries, kind, q) {
  const items = entries.map((e, i) => ({ e, i }));
  for (const [key, r] of kind.removed) if (!entries.some((e) => L.entryKey(e) === key)) items.push({ e: r.entry, i: r.index, removed: key });
  items.sort((a, b) => (b.e.added || 0) - (a.e.added || 0) || b.i - a.i);
  const rows = [];
  for (const it of items) {
    if (!matches(q, it.e.name, it.e.handle, it.e.id)) continue;
    if (it.removed) {
      const key = it.removed;
      if (kind === ROWS.allow && L.matchSlot(hidden, it.e)) {
        kind.removed.delete(key);
        continue;
      }
      rows.push(removedRow(labelOf(it.e), async () => {
        const r = kind.removed.get(key);
        if (!r) return;
        kind.removed.delete(key);
        const res = await send({ type: kind.restore, entry: r.entry, index: r.index });
        if (res === null || res === undefined) {
          kind.removed.set(key, r);
          $("result").replaceChildren(el("p", {}, t("cardNotSaved")));
        }
        render();
      }, `${kind.id}${key}`));
    } else rows.push(channelRow(it.e, kind));
  }
  return rows;
}

function draw() {
  const q = L.norm($("filter").value);
  hidden = L.compile({ ...list, allow: [] });
  $("channels").replaceChildren(...channelRows(list.channels, ROWS.channels, q));
  if (ALLOW) $("allow").replaceChildren(...channelRows(list.allow || [], ROWS.allow, q));

  const words = list.words.map((w) => ({ w }));
  for (const [n, r] of [...removedWords].sort((a, b) => a[1].index - b[1].index)) {
    if (list.words.some((w) => L.norm(w) === n)) continue;
    words.splice(Math.min(Math.max(r.index, 0), words.length), 0, { w: r.word, removed: n });
  }
  $("words").replaceChildren(
    ...words
      .filter(({ w }) => matches(q, w))
      .map(({ w, removed }) =>
        removed
          ? removedRow(w, async () => {
              const r = removedWords.get(removed);
              removedWords.delete(removed);
              await send({ type: "restoreWord", word: r.word, index: r.index, ...(r.until ? { until: r.until } : {}) });
            }, `removedw-${removed}`)
          : wordRow(w),
      ),
  );
  $("empty").hidden = Boolean(list.channels.length || list.words.length || list.allow?.length || removedChannels.size || removedWords.size || removedAllow.size);
  const cw = $("commentWordsOpt");
  if (cw) cw.checked = Boolean(list.commentWords);
  syncRateCard();
}

function hasBreakage(health) {
  return Object.values(health || {}).some((h) => Array.isArray(h?.missing) && h.missing.length > 0);
}

function syncRateCard() {
  const card = $("rateCard");
  if (!card) return;
  const enough = list.channels.length + list.words.length >= RATE_MIN_ITEMS;
  card.hidden = rateDismissed || !enough || healthBroken;
}

function dismissRate() {
  rateDismissed = true;
  syncRateCard();
  send({ type: "dismissRate" });
}

function exportFile() {
  const blob = new Blob([JSON.stringify(L.exportList(list), null, 1)], { type: "application/json" });
  const a = el("a", { href: URL.createObjectURL(blob), download: `shoo-list-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function init() {
  L.localizeDocument(document, t, LANG);
  const report = L.reportUrl({ version: chrome.runtime.getManifest().version, browser: L.browserLabel(navigator, LANG), page: "list" });
  if (report) {
    $("report").href = report;
    $("report").hidden = false;
  }
  const importer = createImporter(t, $("result"));
  $("importFile").replaceChildren(importer.fileButton(t("listImport")));
  const { box } = importer.pasteBox();
  $("manyBox").replaceChildren(box);
  importer.dropOn(document.body);
  $("export").addEventListener("click", exportFile);
  $("filter").addEventListener("input", render);
  const wordInput = $("addWord");
  const preview = addPreview();
  const syncAdd = () => {
    $("addWordButton").disabled = !wordInput.value.trim();
    preview();
  };
  wordInput.addEventListener("input", syncAdd);
  syncAdd();
  $("addWordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!wordInput.value.trim()) return;
    const word = wordInput.value;
    wordInput.focus();
    await send({ type: "addWord", word });
    wordInput.value = "";
    syncAdd();
  });
  if (ALLOW) {
    const allowInput = $("addAllow");
    const syncAllow = () => ($("addAllowButton").disabled = !allowInput.value.trim());
    allowInput.addEventListener("input", syncAllow);
    syncAllow();
    $("addAllowForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const slot = L.channelFromText(allowInput.value);
      if (!slot) return;
      const echo = (...kids) => $("allowEcho").replaceChildren(...kids);
      if (slot.skip) return echo(el("p", { class: "muted echo" }, t("allowVideoLink")));
      allowInput.focus();
      const r = await send({ type: "allow", slot, source: "list" });
      if (!r) return echo(el("p", { class: "muted echo" }, t("cardNotSaved")));
      if (!r.key) return;
      allowInput.value = "";
      syncAllow();
      const as = r.as || L.readAs(slot);
      const said = el("p", { class: "muted echo" }, as === "handle" ? t("addedAsHandle") : as === "link" ? t("addedAsLink") : t("addedAsName"));
      if (r.stillHidden) return echo(said, el("p", { class: "moved" }, t("allowStillHidden", r.stillHidden)));
      if (!r.blockTaken?.length) return echo(said);
      const name = labelOf(r.blockTaken[0].entry);
      const undo = el("button", { type: "button", class: "link", onclick: async () => {
        echo(el("p", { class: "muted echo" }, t("cardHidden", name)));
        allowInput.focus();
        await send({ type: "unallow", key: r.key, prev: r.prev, index: r.index, blockTaken: r.blockTaken });
      } }, t("undo"));
      echo(said, el("p", { class: "moved" }, el("span", {}, t("allowMovedFromHidden", name)), " ", undo));
    });
  } else $("allowSection").remove();
  fineTune();
  if (L.FEATURES.commentWords) {
    $("commentWordsOpt")?.addEventListener("change", (e) => {
      send({ type: "setCommentWords", on: Boolean(e.target.checked) });
    });
  } else $("commentWordsRow")?.remove();
  $("words").addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !e.target?.closest?.("li.word > button")) return;
    holdingRemove = true;
    const up = () => {
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      setTimeout(() => {
        holdingRemove = false;
      }, 0);
    };
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
  }, true);
  $("rateDismiss")?.addEventListener("click", dismissRate);
  $("rateAction")?.addEventListener("click", dismissRate);
  const g0 = performance.now();
  const [{ list: stored, rateDismissed: dismissed }, { health }] = await Promise.all([
    chrome.storage.local.get(["list", "rateDismissed"]),
    chrome.storage.session.get("health").catch(() => ({})),
  ]);
  const getMs = performance.now() - g0;
  list = L.readList(stored);
  rateDismissed = Boolean(dismissed);
  healthBroken = hasBreakage(health);
  if (L.FEATURES.wordExpiry && list.wordUntil && Object.values(list.wordUntil).some((ts) => ts <= Date.now())) {
    const pruned = await send({ type: "pruneExpiredWords" });
    if (pruned?.expired?.length) {
      list = L.pruneExpiredWords(list, Date.now()).list;
      const names = pruned.expired.map((x) => x.word).join(", ");
      const undo = el("button", { type: "button", class: "link", onclick: async () => {
        for (const item of [...pruned.expired].sort((a, b) => a.index - b.index)) {
          await send({ type: "restoreWord", word: item.word, index: item.index });
        }
        $("result").replaceChildren();
      } }, t("undo"));
      $("result").replaceChildren(el("p", { class: "expired-note", role: "status" }, el("span", {}, t("wordExpiredNotice", names)), " ", undo));
    }
  }
  render();
  document.body.dataset.getMs = getMs.toFixed(1);
  document.body.dataset.loadMs = (performance.now() - T0).toFixed(1);
  if (ALLOW && location.hash === "#allowSection") {
    await new Promise((r) => requestAnimationFrame(r));
    $("allowSection").scrollIntoView({ block: "start" });
    $("allowHead").focus({ preventScroll: true });
  }
  document.body.dataset.ready = "1";
}

const READ_WARN = { unclosed: () => t("warnUnclosed"), middleStar: () => t("warnMiddleStar"), tooLong: () => t("warnTooLong"), empty: () => t("warnEmpty"), tooShort: () => t("warnTooShort") };
const READ_KIND = { se: (w) => t("readWhole", w), s: (w) => t("readLonger", w), e: (w) => t("readEnd", w), sub: (w) => t("readInside", w) };
function readingLines(word, { plain = false, warn = true } = {}) {
  if (!L.FEATURES.marks) return [];
  const r = L.readWord(word, { plain });
  if (!r) return [];
  const lines = [];
  if (READ_KIND[r.kind]) lines.push(el("p", {}, t("wordReads", READ_KIND[r.kind](r.term))));
  if (warn && READ_WARN[r.warn]) lines.push(el("p", { class: "warn" }, READ_WARN[r.warn]()));
  return lines;
}

const WARN_AFTER_MS = 500;
let readingIds = 0;
function wordReading(word, input) {
  const lines = readingLines(word);
  if (!lines.length) return [];
  const id = `reads-${++readingIds}`;
  input.setAttribute("aria-describedby", id);
  return [el("div", { class: "reads", id }, ...lines)];
}

function addPreview() {
  if (!L.FEATURES.marks) return () => {};
  const box = el("div", { class: "reads", id: "addReads" });
  $("addWordForm").after(box);
  const input = $("addWord");
  input.setAttribute("aria-describedby", `${input.getAttribute("aria-describedby") || ""} addReads`.trim());
  let timer = 0;
  const show = (warn) => box.replaceChildren(...readingLines(input.value, { plain: true, warn }));
  input.addEventListener("blur", () => {
    clearTimeout(timer);
    show(true);
  });
  return () => {
    clearTimeout(timer);
    show(false);
    timer = setTimeout(() => show(true), WARN_AFTER_MS);
  };
}

function showWord(line) {
  const find = () => [...document.querySelectorAll("#words .row")].find((r) => r.dataset.word === line);
  let row = find();
  if (!row && $("filter").value) {
    $("filter").value = "";
    $("filter").dispatchEvent(new Event("input"));
    row = find();
  }
  if (!row) return;
  row.scrollIntoView({ block: "center" });
  row.querySelector(":scope > button")?.focus({ preventScroll: true });
}

function fineTune() {
  if (!L.FEATURES.marks) return;
  const field = el("input", { type: "text", id: "checkTitle", placeholder: t("checkTitlePlaceholder"), autocomplete: "off", spellcheck: "false" });
  const answer = el("p", { id: "checkAnswer", role: "status", "aria-live": "polite" });
  let words = null;
  let untils = null;
  let match = null;
  const update = () => {
    if (!L.norm(field.value)) {
      answer.textContent = "";
      return;
    }
    if (words !== list.words || untils !== list.wordUntil) {
      words = list.words;
      untils = list.wordUntil;
      match = L.compile(list).words;
    }
    const hit = match(field.value);
    if (hit === null) {
      answer.replaceChildren(t("checkNotHidden"));
      return;
    }
    const [before, after = ""] = t("checkHidden", "\u0001").split("\u0001");
    answer.replaceChildren(before, el("button", { type: "button", class: "link mark", title: t("checkHiddenJump"), "aria-description": t("checkHiddenJump"), onclick: () => showWord(hit) }, hit), after);
  };
  field.addEventListener("input", update);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.list) queueMicrotask(update);
  });
  const examples = el("ul", { class: "examples" }, ...[t("wordsExampleWhole"), t("wordsExampleInside"), t("wordsExampleLonger"), t("wordsExampleApostrophe")].map((line) => el("li", {}, line)));
  const check = el("div", { class: "check" }, el("label", { for: "checkTitle" }, t("checkTitle")), field, answer, ...(L.FEATURES.allow ? [el("p", { class: "muted", id: "checkTitleNote" }, t("checkTitleNote"))] : []));
  $("wordHint").after(el("details", { id: "fineTune" }, el("summary", {}, t("wordsFineTune")), examples, check));
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes.health) {
    healthBroken = hasBreakage(changes.health.newValue);
    syncRateCard();
    return;
  }
  if (area !== "local") return;
  if (changes.rateDismissed) {
    rateDismissed = Boolean(changes.rateDismissed.newValue);
    syncRateCard();
  }
  if (!changes.list) return;
  const next = L.readList(changes.list.newValue);
  if (JSON.stringify(next) === JSON.stringify(list)) return;
  list = next;
  render();
});

init();
