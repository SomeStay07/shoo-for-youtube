if (!globalThis.ShooLib && typeof importScripts === "function") importScripts("lib.js");

const L = globalThis.ShooLib;
const t = L.translator(chrome.i18n);
let queue = Promise.resolve();

function enqueue(job) {
  const run = queue.then(job);
  queue = run.catch(() => {});
  return run;
}

async function mutate(m, fn) {
  const { list: raw } = await chrome.storage.local.get("list");
  const before = L.readList(raw);
  const result = fn(before) || {};
  const next = result.list;
  if (next && L.shrinks(m.type, before, next, result.moved)) throw new Error(`${m.type} would shrink the list: refused`);
  if (next && JSON.stringify(next) !== JSON.stringify(raw)) await chrome.storage.local.set({ list: next });
  return { ...result, raw };
}

const OPS = {
  block: (m) =>
    mutate(m, (l) => {
      const r = L.addChannel(l, m.slot || {}, String(m.source || "card"), Date.now(), L.FEATURES);
      return { ...r, moved: { from: "allow", count: r.allowTaken?.length || 0 } };
    }).then((r) => ({ key: r.key, prev: r.prev, index: r.index, allowTaken: r.allowTaken ?? [] })),
  undoBlock: (m) => mutate(m, (l) => ({ list: L.undoBlock(l, m) })).then(() => true),
  allow: (m) =>
    mutate(m, (l) => {
      const r = L.allowChannel(l, m.slot || {}, String(m.source || "list"), Date.now());
      return { ...r, moved: { from: "channels", count: r.blockTaken?.length || 0 } };
    }).then((r) => {
      const entry = r.key ? r.list.allow?.[r.index] : null;
      const still = entry ? L.matchSlot(L.compile(r.list), entry) : null;
      return { key: r.key, prev: r.prev, index: r.index, blockTaken: r.blockTaken ?? [], as: entry ? L.readAs(entry) : null, stillHidden: still ? L.labelOf(entry) : null };
    }),
  unallow: (m) => mutate(m, (l) => L.unallow(l, m)).then((r) => ({ removed: r.removed, index: r.index })),
  restoreAllow: (m) => mutate(m, (l) => ({ list: L.restoreAllow(l, m.entry, m.index) })).then(() => true),
  unhide: (m) => mutate(m, (l) => L.removeChannel(l, m.key)).then((r) => ({ removed: r.removed, index: r.index })),
  restore: (m) =>
    mutate(m, (l) => {
      const r = L.restoreChannelTaken(l, m.entry, m.index);
      return { list: r.list, moved: { from: "allow", count: r.taken.length } };
    }).then(() => true),
  learnMany: (m) =>
    mutate(m, (l) => {
      let list = l;
      for (const p of Array.isArray(m.patches) ? m.patches.slice(0, 500) : []) if (p && typeof p.key === "string") list = L.patchChannel(list, p.key, p.patch, p.list === "allow" ? "allow" : "channels");
      return { list };
    }).then(() => true),
  addWord: (m) => mutate(m, (l) => ({ list: L.addWord(l, m.word) })).then(() => true),
  removeWord: (m) => mutate(m, (l) => ({ list: L.removeWord(l, m.word) })).then(() => true),
  restoreWord: (m) => mutate(m, (l) => ({ list: L.restoreWord(l, m.word, m.index, m.until) })).then(() => true),
};

const PAGE_OPS = {
  editWord: (m) => mutate(m, (l) => ({ list: L.editWord(l, m.from, m.to) })).then((r) => ({ changed: JSON.stringify(r.list) !== JSON.stringify(L.readList(r.raw)) })),
  import: (m) =>
    mutate(m, (l) => {
      const parsed = L.parseImport(String(m.text ?? ""), L.FEATURES);
      const merged = L.mergeImport(l, parsed, Date.now(), L.FEATURES);
      const one = parsed.format === "lines" && parsed.channels.length === 1 && merged.added.channels === 1 ? L.readAs(parsed.channels[0]) : null;
      return { list: merged.list, report: { format: parsed.format, one, found: parsed.channels.length + parsed.words.length + parsed.allow.length, added: merged.added, idOnly: merged.idOnly, nameOnly: merged.nameOnly, conflicts: merged.conflicts, converted: parsed.converted || 0, namesExact: parsed.namesExact || 0, titlesWhole: parsed.titlesWhole || 0, skipped: parsed.skipped, undo: merged.undo } };
    }).then((r) => ({ ...r.report, hadList: r.raw !== undefined })),
  undoImport: async (m) => {
    const r = await mutate(m, (l) => ({ list: L.undoImport(l, m.undo) }));
    const left = r.list;
    if (m.hadList === false && !L.listSize(left)) await chrome.storage.local.remove("list");
    return true;
  },
  dismissRate: async () => {
    await chrome.storage.local.set({ rateDismissed: true });
    return true;
  },
  setCommentWords: (m) =>
    mutate(m, (l) => {
      const next = L.readList({ ...l, commentWords: Boolean(m.on) });
      return { list: next };
    }).then(() => true),
  setWordUntil: (m) => mutate(m, (l) => ({ list: L.setWordUntil(l, m.word, m.until) })).then(() => true),
  pruneExpiredWords: (m) => mutate(m, (l) => L.pruneExpiredWords(l, Date.now())).then((r) => ({ expired: r.expired || [] })),
};

async function recordHealth(tabId, page, missing) {
  if (!(await chrome.tabs.get(tabId).catch(() => null))) return;
  const { health = {} } = await chrome.storage.session.get("health");
  health[tabId] = { page, missing, ts: Date.now() };
  await chrome.storage.session.set({ health });
  try {
    if (missing.length) {
      await chrome.action.setBadgeText({ tabId, text: "!" });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#d93025" });
      await chrome.action.setTitle({ tabId, title: t("titleBroken") });
    } else {
      await chrome.action.setBadgeText({ tabId, text: "" });
      await chrome.action.setTitle({ tabId, title: t("extName") });
    }
  } catch {}
}

async function dropHealth(tabId) {
  const { health = {} } = await chrome.storage.session.get("health");
  if (!(tabId in health)) return;
  delete health[tabId];
  await chrome.storage.session.set({ health });
}

const OPS_KEEP = 200;
const opsDone = new Map();

async function runOp(op, message) {
  const id = typeof message.op === "string" ? message.op.slice(0, 80) : null;
  if (id && opsDone.has(id)) return opsDone.get(id);
  const res = await op(message);
  if (id && res !== null && res !== undefined) {
    opsDone.set(id, res);
    while (opsDone.size > OPS_KEEP) opsDone.delete(opsDone.keys().next().value);
  }
  return res;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!message || typeof message !== "object" || sender.id !== chrome.runtime.id) return;
  const fromPage = typeof sender.url === "string" && sender.url.startsWith(chrome.runtime.getURL(""));
  const tabId = sender.tab?.id;
  if (message.type === "health" && tabId !== undefined && Array.isArray(message.missing)) {
    const missing = message.missing.filter((s) => L.SURFACES.includes(s));
    enqueue(() => recordHealth(tabId, String(message.page || ""), missing));
    return;
  }
  const op = OPS[message.type] || (fromPage ? PAGE_OPS[message.type] : null);
  if (!op) return;
  enqueue(() => runOp(op, message)).then(respond, (e) => {
    console.warn(`Shoo: ${e?.message ?? e}`);
    respond(null);
  });
  return true;
});

chrome.runtime.onInstalled.addListener((details) => {
  chrome.runtime.setUninstallURL(L.BYE_URL).catch(() => {});
  if (details.reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
});

chrome.runtime.onStartup?.addListener(() => {
  if (!L.FEATURES.wordExpiry) return;
  enqueue(() => mutate({ type: "pruneExpiredWords" }, (l) => ({ list: L.pruneExpiredWords(l, Date.now()).list })).catch(() => {}));
});

chrome.tabs.onRemoved.addListener((tabId) => enqueue(() => dropHealth(tabId)));

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "loading") enqueue(() => dropHealth(tabId));
});
