(function (root) {
  const FEEDBACK_FORM = "https://docs.google.com/forms/d/e/1FAIpQLScyBVju13aygKeL1ZQQ8LSB8UHkBHkBR1n0mu_yN1a-jZzmig/viewform?usp=pp_url&entry.1038899811=VERSION&entry.1100498239=BROWSER&entry.820481797=PAGE&entry.593235433=FILTERS";
  const BREAKAGE_URL = "https://somestay07.github.io/errand-for-youtube/breakage/#shoo";
  const BYE_URL = "https://somestay07.github.io/errand-for-youtube/shoo/bye/";
  const BREAKAGE_LISTS_SHOO = true;
  const FEATURES = Object.freeze({ allow: true, marks: true, comments: true, commentButton: true, shortsSkip: true, shortsButton: true, commentWords: true, wordExpiry: true, nameLinkHelper: true });
  const CARD_SURFACES = ["search", "subs", "home", "sidebar"];
  const surfacesFor = (features) => [...CARD_SURFACES, ...(features?.shortsSkip ? ["shorts"] : []), ...(features?.comments ? ["comments"] : [])];
  const SURFACES = Object.freeze(surfacesFor(FEATURES));
  const HEALTH_DELAY_MS = 6000;
  const IDENTITY_MIN_CARDS = 4;
  const EXPORT_FORMAT = "shoo-list";
  const IMPORT_MAX_CHARS = 5_000_000;
  const IMPORT_MAX_ENTRIES = 20_000;
  const UC_ID = "UC[\\w-]{22}";
  const UC = new RegExp(`^${UC_ID}$`);
  const PATH_FORMS = { handle: "@[^/]+", id: `channel/${UC_ID}`, custom: "c/[^/]+", user: "user/[^/]+" };
  const pathRoot = (...forms) => new RegExp(`^/(${forms.map((f) => PATH_FORMS[f]).join("|")})(?=/|$)`);
  const CHANNEL_PAGE_ROOT = pathRoot("handle", "id", "custom", "user");
  const NAMED_ROOT = pathRoot("handle", "id");
  const HREF = new RegExp(`^(?:https?://(?:www\\.|m\\.)?youtube\\.com)?/(?:(@[^/?#\\s]+)|channel/(${UC_ID}))(?=$|[/?#])`);

  const APOSTROPHE = /[’‘ʼ′]/;
  const APOSTROPHES = /[’‘ʼ′]/g;
  function norm(s) {
    const n = String(s ?? "").normalize("NFKC");
    return (APOSTROPHE.test(n) ? n.replace(APOSTROPHES, "'") : n)
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function normHandle(h) {
    let s = String(h ?? "").trim();
    try {
      s = decodeURIComponent(s);
    } catch {}
    return norm(s.replace(/^@/, ""));
  }

  function parseChannelHref(href) {
    const m = HREF.exec(String(href ?? "").trim());
    if (!m) return null;
    if (m[2]) return { id: m[2] };
    let handle = m[1];
    try {
      handle = decodeURIComponent(handle);
    } catch {}
    return { handle };
  }

  const hasLink = (e) => Boolean(e && (e.handle || e.id));

  function entryKey(e) {
    if (e.handle) return `h:${normHandle(e.handle)}`;
    if (e.id) return `i:${e.id}`;
    return `n:${norm(e.name)}`;
  }

  const ENTRY_KEYS = ["handle", "id", "name", "added", "source"];
  const LIST_KEYS = ["v", "channels", "words", "allow", "commentWords", "wordUntil"];
  const EXTRA_MAX = 1024;
  const ADDED_MAX = 8.64e15;
  const IMPORT_EXTRA_MAX = 256 * 1024;
  function extras(o, known, into = {}, room = Infinity) {
    for (const k of Object.keys(o)) {
      if (k === "__proto__" || known.includes(k)) continue;
      if (room !== Infinity) {
        const size = k.length + (JSON.stringify(o[k])?.length ?? 0);
        if (size > room) continue;
        room -= size;
      }
      into[k] = o[k];
    }
    return into;
  }

  function emptyList() {
    return { v: 1, channels: [], words: [] };
  }

  function cleanEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    const e = {};
    if (typeof raw.handle === "string" && normHandle(raw.handle)) e.handle = raw.handle.startsWith("@") ? raw.handle.trim() : `@${raw.handle.trim()}`;
    if (typeof raw.id === "string" && UC.test(raw.id)) e.id = raw.id;
    if (typeof raw.name === "string" && norm(raw.name)) e.name = raw.name.trim();
    if (!e.handle && !e.id && !e.name) return null;
    e.added = Number.isFinite(raw.added) && Math.abs(raw.added) <= ADDED_MAX ? raw.added : 0;
    e.source = typeof raw.source === "string" ? raw.source : "import";
    return extras(raw, ENTRY_KEYS, e, EXTRA_MAX);
  }

  const cleanEntries = (v) => (Array.isArray(v) ? v.map(cleanEntry).filter(Boolean) : []);

  function cleanWordUntil(raw, words) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const valid = new Set((words || []).map(norm).filter(Boolean));
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k === "__proto__") continue;
      const n = norm(k);
      if (n && valid.has(n) && Number.isFinite(v) && v > 0 && v <= ADDED_MAX) out[n] = Math.floor(v);
    }
    return out;
  }

  function shaped(list, allow = list.allow || []) {
    const wordUntil = cleanWordUntil(list.wordUntil, list.words);
    return extras(list, LIST_KEYS, { v: list.v, channels: list.channels, words: list.words, ...(allow.length ? { allow } : {}), ...(list.commentWords ? { commentWords: true } : {}), ...(Object.keys(wordUntil).length ? { wordUntil } : {}) });
  }

  function readList(stored) {
    const s = stored && typeof stored === "object" ? stored : {};
    const words = Array.isArray(s.words) ? s.words.filter((w) => typeof w === "string" && norm(w)) : [];
    return shaped({ ...s, v: Number.isInteger(s.v) && s.v > 0 ? s.v : 1, channels: cleanEntries(s.channels), words, commentWords: Boolean(s.commentWords), wordUntil: s.wordUntil }, cleanEntries(s.allow));
  }

  const NO_SPACE_SCRIPTS = "\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\p{sc=Thai}\\p{sc=Lao}\\p{sc=Khmer}\\p{sc=Myanmar}";
  const WORD_CHAR = `[[\\p{L}\\p{N}\\p{M}]--[${NO_SPACE_SCRIPTS}]]`;
  const NO_SPACE_RE = new RegExp(`[${NO_SPACE_SCRIPTS}]`, "v");
  const SHORT_WORD = 3;

  function escapeWord(w) {
    return w
      .split(" ")
      .map((part) => part.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"))
      .join("\\s+");
  }

  function wordKind(w) {
    if (NO_SPACE_RE.test(w)) return "sub";
    const letters = [...w].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).length;
    const start = /^[\p{L}\p{N}\p{M}]/u.test(w);
    const end = letters <= SHORT_WORD && /[\p{L}\p{N}\p{M}]$/u.test(w);
    return `${start ? "s" : ""}${end ? "e" : ""}` || "sub";
  }

  const QUOTES = { '"': ['"'], "“": ["”"], "„": ["“", "”"], "«": ["»"], "»": ["«"], "”": ["”"] };
  const MARKS_MAX = 200;
  const ONLY_MARKS = /^[\s*"“”„«»]*$/u;
  const SHORT_MARK = 2;
  const HAS_CONTENT = /[\p{L}\p{N}\p{S}]/u;

  const WORD_EDGE_START = /^[\p{L}\p{N}\p{M}]/u;
  const WORD_EDGE_END = /[\p{L}\p{N}\p{M}]$/u;

  function ruleOf(term, marks) {
    if (!marks) return { term, kind: wordKind(term) };
    const closers = QUOTES[term[0]];
    if (!closers && term[0] !== "*" && term.at(-1) !== "*") return { term, kind: wordKind(term), warn: term.includes("*") ? "middleStar" : null };
    if (ONLY_MARKS.test(term)) return { term, marked: true, empty: true, warn: "empty" };
    if (term.length > MARKS_MAX && [...term].length > MARKS_MAX) return { term, kind: wordKind(term), warn: "tooLong" };
    if (closers) {
      if (term.length > 1 && closers.includes(term.at(-1))) {
        const t = term.slice(1, -1).trim();
        const kind = NO_SPACE_RE.test(t) ? "sub" : `${WORD_EDGE_START.test(t) ? "s" : ""}${WORD_EDGE_END.test(t) ? "e" : ""}` || "sub";
        return { term: t, kind, marked: true, whole: true, warn: null };
      }
      return { term, kind: wordKind(term), warn: "unclosed" };
    }
    const lead = /^\*+/.exec(term)?.[0].length ?? 0;
    const tail = /\*+$/.exec(term.slice(lead))?.[0].length ?? 0;
    const t = term.slice(lead, term.length - tail).trim();
    const k = wordKind(t);
    const kind = `${k.startsWith("s") && !lead ? "s" : ""}${k.endsWith("e") && !tail ? "e" : ""}` || "sub";
    const short = !NO_SPACE_RE.test(t) && [...t].filter((ch) => HAS_CONTENT.test(ch)).length <= SHORT_MARK;
    return { term: t, kind, marked: true, inside: Boolean(lead), longer: Boolean(tail), warn: t.includes("*") ? "middleStar" : short ? "tooShort" : null };
  }

  function parseMarks(line, { marks = FEATURES.marks } = {}) {
    const raw = String(line ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
    const term = norm(raw);
    if (!term) return { term, kind: "sub", marked: false, empty: true, warn: null, shown: raw };
    const r = ruleOf(term, marks);
    const lead = r.inside ? /^\*+/.exec(raw)[0].length : 0;
    const tail = r.longer ? /\*+$/.exec(raw)[0].length : 0;
    const shown = r.whole ? raw.slice(1, -1).trim() : raw.slice(lead, raw.length - tail).trim();
    return { marked: false, empty: false, ...r, shown };
  }

  function readWord(line, { plain = false } = {}) {
    const p = parseMarks(line, { marks: true });
    if (p.marked && !p.empty) return { term: p.shown, kind: p.kind, warn: p.warn };
    if (p.warn) return { warn: p.warn };
    return plain && p.term ? { term: p.shown, kind: p.kind, warn: null } : null;
  }

  const KINDS = ["se", "s", "e", "sub"];
  function wordsRegex(groups) {
    const pre = `(?<!${WORD_CHAR})`;
    const post = `(?!${WORD_CHAR})`;
    const edge = { se: [pre, post], s: [pre, ""], e: ["", post], sub: ["", ""] };
    const parts = [];
    const order = [];
    for (const kind of KINDS) {
      if (!groups[kind].length) continue;
      parts.push(`${edge[kind][0]}(${groups[kind].join("|")})${edge[kind][1]}`);
      order.push(kind);
    }
    return { re: new RegExp(parts.join("|"), "v"), order };
  }

  function compileWords(words, opts) {
    const marks = opts?.marks ?? FEATURES.marks;
    const byKind = { se: new Map(), s: new Map(), e: new Map(), sub: new Map() };
    let size = 0;
    for (const w of words || []) {
      if (typeof w !== "string") continue;
      const n = norm(w);
      if (!n) continue;
      const p = ruleOf(n, marks);
      if (p.empty || byKind[p.kind].has(p.term)) continue;
      byKind[p.kind].set(p.term, w);
      size++;
    }
    if (!size) return () => null;
    const groups = {};
    for (const kind of KINDS) groups[kind] = [...byKind[kind].keys()].sort((a, b) => b.length - a.length).map(escapeWord);
    const { re, order } = wordsRegex(groups);
    return (title) => {
      const t = norm(title);
      if (!t) return null;
      const m = re.exec(t);
      if (!m) return null;
      const g = m.findIndex((x, i) => i > 0 && x !== undefined);
      const hit = m[g].replace(/\s+/g, " ");
      return byKind[order[g - 1]].get(hit) ?? hit;
    };
  }

  const checkTitle = (words, title, opts) => compileWords(words, opts)(title);

  function slotIndex(entries) {
    const handles = new Map();
    const ids = new Map();
    const names = new Map();
    for (const e of entries) {
      if (e.handle) handles.set(normHandle(e.handle), e);
      if (e.id) ids.set(e.id, e);
      if (e.name) {
        const n = norm(e.name);
        if (!names.has(n)) names.set(n, []);
        names.get(n).push(e);
      }
    }
    return { handles, ids, names };
  }

  function compile(stored, features = FEATURES, now = Date.now()) {
    const list = readList(stored);
    const activeWords = features.wordExpiry && list.wordUntil ? list.words.filter((w) => !(list.wordUntil[norm(w)] <= now)) : list.words;
    return { list, ...slotIndex(list.channels), allow: features.allow ? slotIndex(list.allow || []) : null, words: compileWords(activeWords, features), commentWords: Boolean(features.commentWords && list.commentWords), size: list.channels.length + activeWords.length };
  }

  function comparable(entry, slot) {
    return Boolean((entry.handle && slot.handle) || (entry.id && slot.id));
  }

  function matchSlot(m, slot) {
    if (!slot) return null;
    if (slot.handle) {
      const e = m.handles.get(normHandle(slot.handle));
      if (e) return { entry: e, by: "handle" };
    }
    if (slot.id) {
      const e = m.ids.get(slot.id);
      if (e) return { entry: e, by: "id" };
    }
    const n = norm(slot.name);
    if (!n) return null;
    for (const e of m.names.get(n) || []) {
      if (!hasLink(e) || !hasLink(slot) || !comparable(e, slot)) return { entry: e, by: "name" };
    }
    return null;
  }

  function learnFrom(entry, slot, by, { rehandle = false } = {}) {
    if (by !== "handle" && by !== "id") return null;
    const patch = {};
    if (slot.name && norm(slot.name) && !/^@\S+$/.test(slot.name.trim()) && norm(slot.name) !== norm(entry.name)) patch.name = slot.name.trim();
    if (slot.handle && !entry.handle) patch.handle = slot.handle;
    else if (rehandle && by === "id" && slot.handle && normHandle(slot.handle) !== normHandle(entry.handle)) Object.assign(patch, { handle: slot.handle, was: entry.handle });
    if (slot.id && !entry.id) patch.id = slot.id;
    return Object.keys(patch).length ? patch : null;
  }

  const AND = "and|und|и|y|e";
  const SEPARATOR = new RegExp(`\\s*,\\s*|\\s+(?:${AND})\\s+`, "u");
  const LEADING_AND = new RegExp(`^(?:${AND})\\s+`, "u");
  const COLLAB_PART = new RegExp(`^(?:,|(?:${AND})\\s)`, "u");
  const MORE = /^(?:\d+\s+(?:more|weitere|más|mas|mais|autres?|altri)|(?:ещё|еще|mais)\s+\d+|more)$/iu;

  function collabNames(text) {
    const whole = String(text ?? "")
      .normalize("NFKC")
      .replace(/\s+/g, " ")
      .trim();
    let more = false;
    const parts = [];
    for (const raw of whole ? whole.split(SEPARATOR) : []) {
      const part = raw.trim().replace(LEADING_AND, "");
      if (!part) continue;
      if (MORE.test(part)) {
        more = true;
        continue;
      }
      parts.push(part);
    }
    return { whole, parts, more };
  }

  const labelOf = (c) => c.name || c.handle || c.id || "";

  function cardChannels(card) {
    const links = card.links || [];
    const { whole, parts } = collabNames(card.nameText);
    const collab = Boolean(card.collab);
    const firstName = collab ? parts[0] : whole;
    const out = [];
    if (links[0]) out.push({ ...links[0], ...(firstName ? { name: firstName } : {}) });
    else if (firstName) out.push({ name: firstName });
    if (collab) for (const name of parts.slice(1)) out.push({ name });
    return out;
  }

  function cardVerdict(m, card, { exempt = null } = {}) {
    const links = card.links || [];
    const { whole, parts } = collabNames(card.nameText);
    const collab = Boolean(card.collab);
    const skip = (r) => r && exempt && entryKey(r.entry) === exempt;
    const firstSlot = links[0] ? { ...links[0], ...(whole ? { name: whole } : {}) } : null;
    const handles = links.filter((l) => l.handle);
    const ids = links.filter((l) => l.id);
    const merged = !collab && handles.length <= 1 && ids.length <= 1 && links.length > 1 ? { ...handles[0], ...ids[0], ...(whole ? { name: whole } : {}) } : null;
    const learnOf = (r, slot) => (collab ? null : merged ? learnFrom(r.entry, merged, r.by) : slot === firstSlot ? learnFrom(r.entry, slot, r.by) : null);
    const found = (r, slot) => ({ kind: "channel", entry: r.entry, by: r.by, slot, learn: learnOf(r, slot) });
    for (const [i, link] of links.entries()) {
      const slot = i === 0 ? firstSlot : link;
      const r = matchSlot(m, { handle: slot.handle, id: slot.id });
      if (r && !skip(r)) return found(r, slot);
    }
    const names = collab ? [...new Set([whole, ...parts])] : [whole];
    for (const [i, name] of names.entries()) {
      if (!name) continue;
      const slot = i === 0 || (collab && name === parts[0]) ? { ...(links[0] || {}), name } : { name };
      const r = matchSlot(m, slot);
      if (r && !skip(r)) return found(r, i === 0 && firstSlot ? firstSlot : slot);
    }
    const word = card.title ? m.words(card.title) : null;
    if (!word) return null;
    if (!m.allow) return { kind: "word", word };
    const channels = cardChannels(card);
    if (channels.some((c) => matchSlot(m.allow, c))) return null;
    return { kind: "word", word, channel: channels[0] && !matchSlot(m, channels[0]) ? channels[0] : null };
  }

  function findIn(entries, key) {
    const exact = entries.findIndex((e) => entryKey(e) === key);
    if (exact >= 0 || typeof key !== "string" || !key.startsWith("i:")) return exact;
    return entries.findIndex((e) => Boolean(e.id) && e.id === key.slice(2));
  }
  const findIndex = (list, key) => findIn(list.channels, key);

  function keyIndex(keys) {
    const byHandle = new Map();
    const byId = new Map();
    const byKey = new Map();
    for (const key of keys) {
      if (typeof key !== "string") continue;
      if (key.startsWith("h:")) byHandle.set(key.slice(2), key);
      else if (key.startsWith("i:")) byId.set(key.slice(2), key);
      else byKey.set(key, key);
    }
    return (e) => (e.handle && byHandle.get(normHandle(e.handle))) || (e.id && byId.get(e.id)) || byKey.get(entryKey(e)) || null;
  }

  const SAME_FIELDS = ["handle", "id", "name", "source"];
  function settleBlock(local, res, sentAt) {
    if (!res?.key) return null;
    const mine = local?.list?.channels?.[local.index];
    const own = Boolean(res.prev && mine && SAME_FIELDS.every((k) => res.prev[k] === mine[k]) && (local.prev || Number(res.prev.added) >= sentAt));
    const from = own ? local : res;
    return { key: res.key, prev: from.prev, index: from.index, allowTaken: Array.isArray(res.allowTaken) ? res.allowTaken : [] };
  }

  function findDuplicate(channels, c) {
    if (c.handle) {
      const h = normHandle(c.handle);
      const i = channels.findIndex((e) => e.handle && normHandle(e.handle) === h);
      if (i >= 0) return i;
    }
    if (c.id) {
      const i = channels.findIndex((e) => e.id === c.id);
      if (i >= 0) return i;
    }
    if (c.name) {
      const n = norm(c.name);
      return channels.findIndex((e) => e.name && norm(e.name) === n && (!hasLink(e) || !hasLink(c)));
    }
    return -1;
  }

  function fillEntry(e, c) {
    const out = { ...e };
    if (c.handle && !out.handle) out.handle = c.handle;
    if (c.id && !out.id) out.id = c.id;
    if (c.name && !out.name) out.name = c.name;
    return orderEntry(out);
  }

  function knownOf(e) {
    const out = {};
    for (const k of ENTRY_KEYS) if (e[k] !== undefined) out[k] = e[k];
    return out;
  }

  function orderEntry(e) {
    return extras(e, ENTRY_KEYS, knownOf(e), EXTRA_MAX);
  }

  function upsert(entries, c, slot) {
    const out = [...entries];
    const i = findDuplicate(out, c);
    if (i >= 0) {
      const prev = out[i];
      out[i] = fillEntry(prev, c);
      if (slot.name && norm(slot.name) && norm(slot.name) !== norm(prev.name)) out[i] = orderEntry({ ...out[i], name: slot.name.trim() });
      return { entries: out, key: entryKey(out[i]), prev, index: i };
    }
    out.push(orderEntry(c));
    return { entries: out, key: entryKey(out[out.length - 1]), prev: null, index: out.length - 1 };
  }

  function takeOut(entries, c) {
    const taken = [];
    const out = [];
    entries.forEach((entry, index) => (findDuplicate([entry], c) === 0 ? taken.push({ entry, index }) : out.push(entry)));
    return { entries: out, taken };
  }

  function putBackAll(entries, taken) {
    let out = entries;
    for (const t of Array.isArray(taken) ? [...taken].sort((a, b) => a?.index - b?.index) : []) if (t?.entry) out = putBack(out, t.entry, t.index);
    return out;
  }

  function addChannel(stored, slot, source, now, features = FEATURES) {
    const list = readList(stored);
    const c = cleanEntry({ ...slot, added: now, source });
    if (!c) return { list, key: null, prev: null };
    const r = upsert(list.channels, c, slot);
    const res = { list: { ...list, channels: r.entries }, key: r.key, prev: r.prev, index: r.index };
    if (!features.allow || !list.allow) return res;
    const out = takeOut(list.allow, c);
    if (!out.taken.length) return res;
    return { ...res, list: shaped(res.list, out.entries), allowTaken: out.taken };
  }

  function allowChannel(stored, slot, source, now) {
    const list = readList(stored);
    const typed = cleanEntry({ ...slot, added: now, source });
    if (!typed) return { list, key: null, prev: null };
    const blocked = takeOut(list.channels, typed);
    const c = blocked.taken.length === 1 ? fillEntry(typed, blocked.taken[0].entry) : typed;
    const r = upsert(list.allow || [], c, slot);
    return { list: shaped({ ...list, channels: blocked.entries }, r.entries), key: r.key, prev: r.prev, index: r.index, blockTaken: blocked.taken };
  }

  function putBack(entries, entry, index) {
    const clean = cleanEntry(entry);
    if (!clean) return entries;
    const out = entries.filter((e) => entryKey(e) !== entryKey(clean));
    out.splice(Number.isInteger(index) && index >= 0 && index <= out.length ? index : out.length, 0, orderEntry(clean));
    return out;
  }

  const readAs = (c) => (c?.handle ? "handle" : c?.id ? "link" : "name");

  const blockedNow = (list, e) => findDuplicate(list.channels, e) >= 0;

  function restoreAllow(stored, entry, index) {
    const list = readList(stored);
    const clean = cleanEntry(entry);
    if (!clean || blockedNow(list, clean)) return list;
    return shaped(list, putBack(list.allow || [], clean, index));
  }

  function restoreBlocks(list, taken) {
    let out = { ...list, channels: putBackAll(list.channels, taken) };
    for (const t of Array.isArray(taken) ? taken : []) {
      const c = cleanEntry(t?.entry);
      if (c && out.allow) out = shaped(out, takeOut(out.allow, c).entries);
    }
    return out;
  }

  function unallow(stored, { key, prev = null, index, blockTaken = [] } = {}) {
    const list = readList(stored);
    const allow = [...(list.allow || [])];
    const i = findIn(allow, key);
    if (i < 0) return { list, removed: null, index: -1 };
    const [removed] = allow.splice(i, 1);
    const kept = prev ? putBack(allow, prev, index) : allow;
    const out = shaped(list, kept);
    return { list: blockTaken?.length ? restoreBlocks(out, blockTaken) : out, removed, index: i };
  }

  function undoBlock(stored, { key, prev = null, index, allowTaken = [] } = {}) {
    const { list } = removeChannel(stored, key);
    const back = prev ? restoreChannel(list, prev, index) : list;
    const free = (Array.isArray(allowTaken) ? allowTaken : []).filter((t) => t?.entry && cleanEntry(t.entry) && !blockedNow(back, cleanEntry(t.entry)));
    return free.length ? shaped(back, putBackAll(back.allow || [], free)) : back;
  }

  function removeChannel(stored, key) {
    const list = readList(stored);
    const index = findIndex(list, key);
    if (index < 0) return { list, removed: null, index: -1 };
    const channels = [...list.channels];
    const [removed] = channels.splice(index, 1);
    return { list: { ...list, channels }, removed, index };
  }

  function restoreChannelTaken(stored, entry, index) {
    const list = readList(stored);
    const clean = cleanEntry(entry);
    if (!clean) return { list, taken: [] };
    const out = { ...list, channels: putBack(list.channels, clean, index) };
    if (!out.allow) return { list: out, taken: [] };
    const t = takeOut(out.allow, clean);
    return { list: shaped(out, t.entries), taken: t.taken };
  }
  const restoreChannel = (stored, entry, index) => restoreChannelTaken(stored, entry, index).list;

  function patchChannel(stored, key, patch, field = "channels") {
    const list = readList(stored);
    const entries = field === "allow" ? list.allow || [] : list.channels;
    const i = findIn(entries, key);
    if (i < 0 || !patch) return list;
    const next = { ...entries[i] };
    if (typeof patch.name === "string" && norm(patch.name)) next.name = patch.name.trim();
    if (typeof patch.handle === "string" && normHandle(patch.handle) && (!next.handle || rehandles(list, next, patch))) next.handle = patch.handle.trim();
    if (typeof patch.id === "string" && UC.test(patch.id) && !next.id) next.id = patch.id;
    const out = [...entries];
    out[i] = orderEntry(next);
    return field === "allow" ? shaped(list, out) : { ...list, channels: out };
  }

  const addWord = (stored, word) => restoreWord(stored, word);

  function removeWord(stored, word) {
    const list = readList(stored);
    return shaped({ ...list, words: list.words.filter((x) => norm(x) !== norm(word)) });
  }

  function restoreWord(stored, word, index, until = null) {
    const list = readList(stored);
    const w = String(word ?? "").trim();
    const n = norm(w);
    if (!n || list.words.some((x) => norm(x) === n)) return list;
    const words = [...list.words];
    words.splice(Number.isInteger(index) && index >= 0 && index <= words.length ? index : words.length, 0, w);
    const wordUntil = { ...(list.wordUntil || {}) };
    if (Number.isFinite(until) && until > 0 && until <= ADDED_MAX) wordUntil[n] = Math.floor(until);
    return shaped({ ...list, words, wordUntil });
  }

  function editWord(stored, from, to) {
    const list = readList(stored);
    const w = String(to ?? "").trim();
    const nFrom = norm(from);
    const nTo = norm(w);
    if (!nTo || (nTo !== nFrom && list.words.some((x) => norm(x) === nTo))) return list;
    const words = list.words.map((x) => (norm(x) === nFrom ? w : x));
    const wordUntil = list.wordUntil ? { ...list.wordUntil } : undefined;
    if (wordUntil && nFrom in wordUntil && nFrom !== nTo) {
      wordUntil[nTo] = wordUntil[nFrom];
      delete wordUntil[nFrom];
    }
    return shaped({ ...list, words, wordUntil });
  }

  function setWordUntil(stored, word, until) {
    const list = readList(stored);
    const n = norm(word);
    if (!n || !list.words.some((x) => norm(x) === n)) return list;
    const wordUntil = { ...(list.wordUntil || {}) };
    if (Number.isFinite(until) && until > 0 && until <= ADDED_MAX) wordUntil[n] = Math.floor(until);
    else delete wordUntil[n];
    return shaped({ ...list, wordUntil });
  }

  function pruneExpiredWords(stored, now = Date.now()) {
    const list = readList(stored);
    if (!list.wordUntil) return { list, expired: [] };
    const expired = [];
    const kept = [];
    for (const [index, w] of list.words.entries()) {
      const until = list.wordUntil[norm(w)];
      if (until && until <= now) expired.push({ word: w, index, until });
      else kept.push(w);
    }
    if (!expired.length) return { list, expired: [] };
    return { list: shaped({ ...list, words: kept }), expired };
  }

  function channelFromText(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return null;
    if (/^(?:https?:\/\/)?(?:www\.|m\.)?youtu\.be\//i.test(s)) return { skip: true };
    const url = /(?:^|\/\/)(?:www\.|m\.)?youtube\.com(\/[^\s?#]*)/i.exec(s);
    if (url) return parseChannelHref(url[1]) || { skip: true };
    if (UC.test(s)) return { id: s };
    if (/^@[^\s/]+$/.test(s)) return parseChannelHref(`/${s}`) || { handle: s };
    return { name: s };
  }

  const isSlashRegex = (s) => /^\/.*\/[a-z]*$/.test(s);
  const looksRegex = (s) => /[\\^$*+?()[\]{}|]/.test(s) || /\.[*+?]/.test(s);

  const PATTERN = /^\/(.*)\/([gimsu]*)$/s;
  const ESCAPED_LITERAL = /^[^\p{L}\p{N}\s_]$/u;
  const REGEX_META = /^[\^$.*+?[\]{}]$/;
  function patternTokens(src) {
    const out = [];
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === "\\") {
        const d = src[++i];
        if (d === "b") out.push({ b: true });
        else if (d !== undefined && ESCAPED_LITERAL.test(d)) out.push({ ch: d });
        else return null;
      } else if (c === "(") {
        if (src[i + 1] === "?") {
          if (src[i + 2] !== ":") return null;
          i += 2;
        }
        out.push({ open: true });
      } else if (c === ")") out.push({ close: true });
      else if (c === "|") out.push({ or: true });
      else if (REGEX_META.test(c)) return null;
      else out.push({ ch: c });
    }
    return out;
  }

  function patternWord(tokens, outerPre, outerPost, caseless) {
    const at = (i) => tokens[i]?.b === true;
    const pre = at(0) || outerPre;
    const post = (tokens.length > 1 && at(tokens.length - 1)) || outerPost;
    const body = tokens.slice(at(0) ? 1 : 0, at(tokens.length - 1) && tokens.length > 1 ? -1 : undefined);
    if (!body.length || body.some((t) => t.ch === undefined)) return null;
    const x = body.map((t) => t.ch).join("");
    const n = norm(x);
    if (!caseless && [...x].some((ch) => ch.toLowerCase() !== ch.toUpperCase())) return null;
    if (!n || n !== x.toLowerCase() || [...n].length > MARKS_MAX - 2 || QUOTES[n[0]] || n[0] === "*" || n.at(-1) === "*" || !HAS_CONTENT.test(n)) return null;
    const want = `${pre ? "s" : ""}${post ? "e" : ""}` || "sub";
    if ((pre && !WORD_EDGE_START.test(n)) || (post && !WORD_EDGE_END.test(n))) return null;
    for (const w of pre && post ? [`"${x}"`] : [x, `${x}*`, `*${x}`, `*${x}*`]) {
      const r = ruleOf(norm(w), true);
      if (!r.empty && (!r.warn || r.warn === "tooShort") && r.term === n && r.kind === want) return w;
    }
    return null;
  }

  function patternWords(line) {
    const m = PATTERN.exec(String(line ?? "").trim());
    const tokens = m && patternTokens(m[1]);
    if (!tokens?.length) return null;
    let inner = tokens;
    let outerPre = false;
    let outerPost = false;
    const opens = tokens.filter((t) => t.open).length;
    if (opens || tokens.some((t) => t.close)) {
      let from = 0;
      let to = tokens.length;
      if (tokens[0].b) {
        outerPre = true;
        from = 1;
      }
      if (to - 1 > from && tokens[to - 1].b) {
        outerPost = true;
        to--;
      }
      if (opens !== 1 || !tokens[from].open || !tokens[to - 1].close || tokens.slice(from + 1, to - 1).some((t) => t.open || t.close)) return null;
      inner = tokens.slice(from + 1, to - 1);
    }
    const alts = [[]];
    for (const t of inner) {
      if (t.or) alts.push([]);
      else alts.at(-1).push(t);
    }
    const words = [];
    for (const alt of alts) {
      const w = patternWord(alt, outerPre, outerPost, m[2].includes("i"));
      if (!w) return null;
      words.push(w);
    }
    return words;
  }

  const JSON_START = /^\s*(?:[{[]\s*(?:["{[\]}]|$)|\[\s*(?:-?\d[\d.eE+-]*|true|false|null)\s*(?:,|\]\s*$))/;
  const BINARY = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFD]/g;
  const SAMPLE = 8000;
  function samples(src) {
    if (src.length <= SAMPLE * 3) return [src];
    const mid = Math.floor(src.length / 2 - SAMPLE / 2);
    return [src.slice(0, SAMPLE), src.slice(mid, mid + SAMPLE), src.slice(-SAMPLE)];
  }
  function looksBinary(src) {
    return samples(String(src)).some((part) => part.includes("\u0000") || (part.match(BINARY)?.length || 0) > part.length * 0.1);
  }

  function parseImport(text, features = FEATURES) {
    const marks = features?.marks ?? FEATURES.marks;
    const out = { format: null, channels: [], words: [], allow: [], wordUntil: {}, skipped: { patterns: 0, other: 0, settings: [] }, converted: 0, namesExact: 0, titlesWhole: 0 };
    const src = String(text ?? "").replace(/^﻿/, "");
    if (src.length > IMPORT_MAX_CHARS) {
      out.format = looksBinary(src) ? "unknown" : "too-big";
      return out;
    }
    let json = null;
    let parsed = false;
    try {
      json = JSON.parse(src);
      parsed = true;
    } catch {}
    const object = Boolean(json && typeof json === "object" && !Array.isArray(json));
    const pushChannel = (c, extra = {}, into = out.channels) => {
      if (!c) return;
      if (c.skip) {
        out.skipped.other++;
        return;
      }
      into.push({ ...c, ...extra });
    };
    if (object && json.format === EXPORT_FORMAT) {
      out.format = "shoo";
      let room = IMPORT_EXTRA_MAX;
      const entries = (v, into) => {
        for (const e of Array.isArray(v) ? v : []) {
          const c = cleanEntry(e);
          if (!c) continue;
          const more = extras(c, ENTRY_KEYS);
          const size = Object.keys(more).length ? JSON.stringify(more).length : 0;
          if (size > room) {
            into.push(knownOf(c));
            continue;
          }
          room -= size;
          into.push(orderEntry(c));
        }
      };
      entries(json.channels, out.channels);
      if (features.allow) entries(json.allow, out.allow);
      for (const w of Array.isArray(json.words) ? json.words : []) if (typeof w === "string" && norm(w)) out.words.push(w);
      if (features.wordExpiry && json.wordUntil && typeof json.wordUntil === "object" && !Array.isArray(json.wordUntil)) out.wordUntil = cleanWordUntil(json.wordUntil, out.words);
    } else if (object && json.filterData) {
      out.format = "blocktube";
      const f = json.filterData;
      const lines = (v) => (Array.isArray(v) ? v : []).map((x) => (typeof x === "string" ? x.trim() : "")).filter(Boolean);
      let lastName = null;
      for (const t of lines(f.channelId)) {
        const m = /^\/\/ Blocked by context menu \((.*)\) \([^)]*\)$/.exec(t);
        if (m) {
          lastName = m[1];
          continue;
        }
        if (t.startsWith("//")) continue;
        if (UC.test(t)) pushChannel({ id: t }, lastName ? { name: lastName } : {});
        else if (isSlashRegex(t)) out.skipped.patterns++;
        else out.skipped.other++;
        lastName = null;
      }
      for (const t of lines(f.channelName)) {
        if (t.startsWith("//")) continue;
        if (isSlashRegex(t)) out.skipped.patterns++;
        else {
          const c = channelFromText(t);
          if (c?.name) out.namesExact++;
          pushChannel(c);
        }
      }
      for (const t of lines(f.title)) {
        if (t.startsWith("//")) continue;
        const converted = marks && isSlashRegex(t) ? patternWords(t) : null;
        if (converted) {
          out.words.push(...converted);
          out.converted++;
        } else if (isSlashRegex(t)) out.skipped.patterns++;
        else if (marks && [...t].length <= MARKS_MAX - 2) {
          out.words.push(`"${t}"`);
          out.titlesWhole++;
        } else out.words.push(t);
      }
      for (const key of ["videoId", "comment"]) out.skipped.other += lines(f[key]).filter((t) => !t.startsWith("//")).length;
      if (typeof f.javascript === "string" && /return\s+(?!false\s*;?\s*\}?\s*$)/m.test(f.javascript.replace(/\/\/.*$/gm, ""))) out.skipped.other++;
      const o = json.options && typeof json.options === "object" ? json.options : {};
      for (const kind of ["shorts", "movies", "mixes", "trending"]) if (o[kind] === true) out.skipped.settings.push(kind);
      if (Array.isArray(f.vidLength) && f.vidLength.some(Number.isFinite)) out.skipped.settings.push("length");
      if (Number.isFinite(o.percent_watched_hide)) out.skipped.settings.push("watched");
    } else if (object && (Array.isArray(json.blockedChannels) || (json["0"] && typeof json["0"] === "object"))) {
      const old = !json.version;
      out.format = old ? "channelblocker-old" : "channelblocker";
      const keys = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.keys(v) : []).filter((x) => typeof x === "string" && x.trim());
      for (const c of keys(old ? json["0"] : json.blockedChannels)) pushChannel(channelFromText(c));
      for (const t of keys(old ? json["1"] : json.blockedVideoTitles)) {
        if (looksRegex(t)) out.skipped.patterns++;
        else out.words.push(t.trim());
      }
      out.skipped.patterns += keys(old ? json["2"] : json.blockedChannelsRegExp).length;
      out.skipped.other += keys(old ? json["3"] : json.blockedComments).length;
      const excluded = keys(old ? json["4"] : json.excludedChannels);
      if (features.allow) for (const c of excluded) pushChannel(channelFromText(c), {}, out.allow);
      else out.skipped.other += excluded.length;
    } else if ((parsed && json && typeof json === "object") || JSON_START.test(src) || looksBinary(src)) {
      out.format = "unknown";
    } else {
      out.format = "lines";
      for (const line of src.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        pushChannel(channelFromText(/^"[^"]+"$/.test(t) ? t.slice(1, -1) : t));
        if (out.channels.length > IMPORT_MAX_ENTRIES) break;
      }
    }
    if (out.channels.length + out.words.length + out.allow.length > IMPORT_MAX_ENTRIES) return { format: "too-big", channels: [], words: [], allow: [], wordUntil: {}, skipped: { patterns: 0, other: 0, settings: [] }, converted: 0, namesExact: 0, titlesWhole: 0 };
    return out;
  }

  function entryIndex(entries) {
    const byHandle = new Map();
    const byId = new Map();
    const byName = new Map();
    const add = (e, i) => {
      if (e.handle && !byHandle.has(normHandle(e.handle))) byHandle.set(normHandle(e.handle), i);
      if (e.id && !byId.has(e.id)) byId.set(e.id, i);
      if (e.name) {
        const n = norm(e.name);
        const at = byName.get(n);
        if (!at) byName.set(n, [i]);
        else if (!at.includes(i)) at.push(i);
      }
    };
    entries.forEach(add);
    const find = (c) => {
      if (c.handle) {
        const i = byHandle.get(normHandle(c.handle));
        if (i !== undefined) return i;
      }
      if (c.id) {
        const i = byId.get(c.id);
        if (i !== undefined) return i;
      }
      let best = -1;
      if (c.name) for (const i of byName.get(norm(c.name)) || []) if ((best < 0 || i < best) && (!hasLink(entries[i]) || !hasLink(c))) best = i;
      return best;
    };
    return { add, find };
  }

  function mergeImport(stored, parsed, now, features = FEATURES) {
    const list = readList(stored);
    const lists = { channels: [...list.channels], allow: [...(list.allow || [])] };
    const index = { channels: entryIndex(lists.channels), allow: entryIndex(lists.allow) };
    const other = { channels: "allow", allow: "channels" };
    const added = { channels: 0, words: 0, allow: 0 };
    const undo = { channels: [], words: [], filled: [], allow: [], allowFilled: [] };
    let idOnly = 0;
    let nameOnly = 0;
    const conflicts = { hidden: { names: [], count: 0 }, allowed: { names: [], count: 0 } };
    const conflict = (into, c) => {
      into.count++;
      if (into.names.length < 3) into.names.push(c.name || c.handle || c.id);
    };
    for (const kind of ["allow", "channels"]) {
      const entries = lists[kind];
      const known = entries.length;
      const filled = new Map();
      const addedAt = [];
      for (const raw of parsed[kind] || []) {
        const c = cleanEntry({ added: now, source: "import", ...raw });
        if (!c) continue;
        const i = index[kind].find(c);
        if (i >= 0) {
          const next = fillEntry(entries[i], c);
          if (JSON.stringify(next) !== JSON.stringify(entries[i])) {
            if (i < known && !filled.has(i)) filled.set(i, entries[i]);
            entries[i] = next;
            index[kind].add(next, i);
          }
          continue;
        }
        if (features.allow && index[other[kind]].find(c) >= 0) {
          conflict(kind === "allow" ? conflicts.hidden : conflicts.allowed, c);
          continue;
        }
        const entry = orderEntry(c);
        entries.push(entry);
        index[kind].add(entry, entries.length - 1);
        addedAt.push(entries.length - 1);
        added[kind]++;
        if (kind === "channels" && !c.handle && !c.id) nameOnly++;
        if (kind === "channels" && c.id && !c.handle && !c.name) idOnly++;
      }
      undo[kind] = addedAt.map((i) => entryKey(entries[i]));
      undo[kind === "channels" ? "filled" : "allowFilled"] = [...filled].map(([i, before]) => ({ key: entryKey(entries[i]), before }));
    }
    const words = [...list.words];
    const wordUntil = { ...(list.wordUntil || {}) };
    const seen = new Set(words.map(norm));
    for (const w of parsed.words || []) {
      const t = String(w).trim();
      const n = norm(t);
      if (!n || seen.has(n)) continue;
      seen.add(n);
      words.push(t);
      if (features.wordExpiry && parsed.wordUntil && Number.isFinite(parsed.wordUntil[n]) && parsed.wordUntil[n] > 0) wordUntil[n] = Math.floor(parsed.wordUntil[n]);
      undo.words.push(t);
      added.words++;
    }
    return { list: shaped({ ...list, channels: lists.channels, words, wordUntil }, lists.allow), added, idOnly, nameOnly, conflicts, undo };
  }

  function undoEntries(entries, added, filled) {
    const drop = keyIndex(Array.isArray(added) ? added : []);
    const restore = new Map((Array.isArray(filled) ? filled : []).map((f) => [f?.key, cleanEntry(f?.before)]).filter(([k, e]) => typeof k === "string" && e));
    const restoreKey = keyIndex([...restore.keys()]);
    const out = [];
    for (const e of entries) {
      if (drop(e)) continue;
      const key = restoreKey(e);
      out.push(key ? orderEntry(restore.get(key)) : e);
    }
    return out;
  }

  function undoImport(stored, undo) {
    const list = readList(stored);
    const dropWords = new Set((Array.isArray(undo?.words) ? undo.words : []).map(norm));
    const channels = undoEntries(list.channels, undo?.channels, undo?.filled);
    return shaped({ ...list, channels, words: list.words.filter((w) => !dropWords.has(norm(w))) }, undoEntries(list.allow || [], undo?.allow, undo?.allowFilled));
  }

  const SHRINK_OPS = ["unhide", "removeWord", "undoImport", "undoBlock", "unallow", "pruneExpiredWords"];
  const count = (v) => (Array.isArray(v) ? v.length : 0);
  const listSize = (list) => count(list?.channels) + count(list?.words) + count(list?.allow);
  function shrinks(op, before, next, moved = null) {
    if (SHRINK_OPS.includes(op)) return false;
    const room = (field) => (moved && moved.from === field && Number.isInteger(moved.count) && moved.count > 0 ? moved.count : 0);
    return ["channels", "words", "allow"].some((field) => count(next?.[field]) < count(before?.[field]) - (field === "words" ? 0 : room(field)));
  }

  function exportList(stored) {
    const list = readList(stored);
    return { ...extras(list, LIST_KEYS), format: EXPORT_FORMAT, version: 1, channels: list.channels, words: list.words, ...(list.allow ? { allow: list.allow } : {}), ...(list.commentWords ? { commentWords: true } : {}), ...(list.wordUntil ? { wordUntil: list.wordUntil } : {}) };
  }

  function healthStep(pending, fresh, missing) {
    if (!fresh) return { report: null, state: pending };
    const r = confirmHealth(pending, missing);
    return { report: r.report, state: r.pending };
  }

  function confirmHealth(pending, missing) {
    if (!missing.length) return { report: [], pending: null };
    const confirmed = (pending || []).filter((name) => missing.includes(name));
    return confirmed.length ? { report: confirmed, pending: null } : { report: null, pending: missing };
  }

  const SHORTS = Object.freeze({ FAST_MS: 400, DECIDE_MS: 1500, FIRE_MS: 50, MAX_IN_ROW: 3, BROKEN_AFTER: 5, MISMATCH_BANG: 2, LATE_MS: 1200, PICK_MS: 5000 });
  const SHORTS_ID = /^\/shorts\/([\w-]+)/;
  const shortsId = (pathname) => SHORTS_ID.exec(String(pathname || ""))?.[1] || null;
  const reelKey = (c) => (c?.handle ? `h:${normHandle(c.handle)}` : c?.id ? `i:${c.id}` : null);

  function reelChannel({ now, since, panelBase = null, panel = null, panelAt = null, panelOk = true, bar = null, barFresh = false, barAt = null, barAfter = -Infinity, ad = false }) {
    const late = now - since >= SHORTS.DECIDE_MS;
    if (ad) return late ? { state: "none", ad: true } : { state: "wait" };
    const p = panelOk && panel ? parseChannelHref(panel) : null;
    if (p && panelAt !== null && panelAt <= since + SHORTS.FAST_MS && reelKey(p) !== reelKey(panelBase ? parseChannelHref(panelBase) : null)) return { state: "known", channel: p, via: "panel" };
    const b = barFresh && bar && (barAt === null || barAt >= barAfter) ? parseChannelHref(bar) : null;
    if (b) return { state: "known", channel: b, via: "bar" };
    return late ? { state: "none", ad: false } : { state: "wait" };
  }

  function shortsMatcher(stored) {
    const list = readList(stored);
    const allowed = new Set((Array.isArray(list.allow) ? list.allow : []).map(cleanEntry).filter(Boolean).flatMap((e) => [reelKey({ handle: e.handle }), reelKey({ id: e.id })]).filter(Boolean));
    const keys = new Map();
    for (const e of list.channels) {
      for (const k of [reelKey({ handle: e.handle }), reelKey({ id: e.id })]) if (k && !allowed.has(k) && !keys.has(k)) keys.set(k, e);
    }
    return { keys, size: keys.size };
  }

  function reelListed(m, channel) {
    if (!m || !channel) return null;
    return (channel.handle && m.keys.get(reelKey({ handle: channel.handle }))) || (channel.id && m.keys.get(reelKey({ id: channel.id }))) || null;
  }

  function shortsVisit({ picked = null, fromChannel = false, spared = null, misses = 0, mismatches = 0 } = {}) {
    return { picked, fromChannel, spared, seen: [], inRow: 0, stopped: false, skipped: 0, misses, mismatches, barOnly: false };
  }

  function shortsLeave(visit, id) {
    return visit.seen.includes(id) ? visit : { ...visit, seen: [...visit.seen, id] };
  }

  function health(prev, next) {
    if (next >= SHORTS.BROKEN_AFTER) return "bad";
    return prev >= SHORTS.BROKEN_AFTER && next === 0 ? "good" : null;
  }

  function shortsStep(visit, reel, m) {
    const v = { ...visit, seen: [...visit.seen] };
    const out = (act, why, extra = {}) => ({ visit: v, act, why, notice: null, health: null, ...extra });
    if (v.seen.includes(reel.id)) return out("play", "seen");
    v.seen.push(reel.id);
    if (reel.ad) return out("play", "ad");
    if (!reel.channel) {
      if (reel.uncounted) return out("play", "unknown");
      v.misses = visit.misses + 1;
      return out("play", "unknown", { health: health(visit.misses, v.misses) });
    }
    v.misses = 0;
    const h = visit.misses >= SHORTS.BROKEN_AFTER && visit.mismatches < SHORTS.MISMATCH_BANG ? "good" : null;
    const key = reelKey(reel.channel);
    if (reel.picked || reel.id === v.picked) {
      if (v.fromChannel && !v.spared) v.spared = key;
      return out("play", "picked", { health: h });
    }
    if (!reelListed(m, reel.channel)) {
      v.inRow = 0;
      v.stopped = false;
      return out("play", "unlisted", { health: h });
    }
    if (v.spared === key) return out("play", "spared", { health: h });
    if (v.stopped) return out("play", "stopped", { health: h });
    if (v.inRow >= SHORTS.MAX_IN_ROW) {
      v.stopped = true;
      return out("play", "stopped", { health: h, notice: "stopped" });
    }
    v.inRow++;
    v.skipped++;
    return out("skip", "listed", { health: h, notice: v.skipped === 1 ? "first" : "short" });
  }

  function shortsCheck(visit, agree) {
    if (agree) return { visit: { ...visit, mismatches: 0 }, health: visit.mismatches >= SHORTS.MISMATCH_BANG && visit.misses < SHORTS.BROKEN_AFTER ? "good" : null };
    const v = { ...visit, mismatches: visit.mismatches + 1, barOnly: true };
    return { visit: v, health: v.mismatches >= SHORTS.MISMATCH_BANG ? "bad" : null };
  }

  function shortsFire(pending, { urlId, listed, alive, hidden, clicked, navigating = false }) {
    if (!alive) return "dead";
    if (navigating || urlId !== pending.id) return "moved";
    if (!listed) return "unlisted";
    if (clicked) return "done";
    if (hidden) return "hidden";
    return "click";
  }

  function shortsArrival({ now, click = null, docPath = "" }) {
    const bare = (p) => /^\/shorts\/?$/.test(String(p || ""));
    if (click && now - click.at <= SHORTS.PICK_MS) {
      const id = shortsId(click.path);
      const fromChannel = pageOf(click.from) === "channel";
      if (id) return { picked: id, fromChannel, spared: fromChannel ? reelKey(channelOfPath(click.from)) : null };
      if (bare(click.path)) return { picked: null, fromChannel: false, spared: null };
    }
    if (docPath) {
      const id = shortsId(docPath);
      if (id) return { picked: id, fromChannel: false, spared: null };
      if (bare(docPath)) return { picked: null, fromChannel: false, spared: null };
    }
    return { picked: "first", fromChannel: false, spared: null };
  }

  function identityMissing(counts) {
    return SURFACES.filter((s) => counts?.[s] && counts[s].cards >= IDENTITY_MIN_CARDS && counts[s].identified === 0);
  }

  function reportUrl({ version, browser, page = "", missing = [] }, form = FEEDBACK_FORM) {
    if (!form) return "";
    const values = { VERSION: version, BROWSER: browser, PAGE: page, FILTERS: missing.join(", ") };
    const url = new URL(form);
    for (const [key, value] of [...url.searchParams]) if (Object.hasOwn(values, value)) url.searchParams.set(key, values[value]);
    return url.toString();
  }

  function pageOf(pathname) {
    const p = String(pathname || "/");
    if (p === "/results") return "search";
    if (p === "/watch") return "watch";
    if (p === "/" || p === "") return "home";
    if (p.startsWith("/feed/subscriptions")) return "subs";
    if (p.startsWith("/hashtag/")) return "hashtag";
    if (p === "/playlist") return "playlist";
    if (CHANNEL_PAGE_ROOT.test(p)) return "channel";
    if (p.startsWith("/shorts/")) return "shorts";
    return "other";
  }

  function channelOfPath(pathname) {
    const m = NAMED_ROOT.exec(String(pathname || ""));
    return m ? parseChannelHref(`/${m[1]}`) : null;
  }

  function channelRoot(pathname) {
    const m = CHANNEL_PAGE_ROOT.exec(String(pathname || ""));
    return m ? m[1].toLowerCase() : null;
  }

  function headerSlot(channel, { name = "", handle = "" } = {}) {
    const { fromHeader, ...rest } = channel;
    const own = String(handle).trim();
    const label = String(name).trim();
    const same = Boolean(rest.handle && own && normHandle(own) === normHandle(rest.handle));
    const stale = Boolean(rest.handle && own && !same);
    return { slot: { ...rest, ...(label && !stale ? { name: label } : {}) }, verified: same && !fromHeader };
  }

  const NAV_MAX_MS = 5000;
  const HEADER_SAME_MS = 1000;
  const HEADER_OTHER_MS = 3000;
  function pageWait(nav, { now = 0, pathname = "", headerHandle = "" } = {}) {
    if (!nav) return 0;
    const started = now - nav.start;
    if (nav.finish == null && started < NAV_MAX_MS) return NAV_MAX_MS - started;
    const since = now - (nav.finish ?? nav.start + NAV_MAX_MS);
    const root = channelRoot(pathname);
    if (!root || root === nav.root) return 0;
    const own = normHandle(headerHandle);
    const fromPath = channelOfPath(pathname)?.handle;
    if (fromPath && own && normHandle(fromPath) !== own && since < HEADER_OTHER_MS) return HEADER_OTHER_MS - since;
    if ((!own || (nav.handles || []).includes(own)) && since < HEADER_SAME_MS) return HEADER_SAME_MS - since;
    return 0;
  }

  function pageKey(pathname, search = "") {
    const p = String(pathname || "/");
    const q = new URLSearchParams(search);
    if (p === "/watch") return `${p}?v=${q.get("v") || ""}`;
    if (p === "/results") return `${p}?search_query=${q.get("search_query") || ""}`;
    return p;
  }

  const PIN_SIZE = 24;
  const PIN_AFTER = 4;
  const PIN_CLEAR = 24;
  function rectGap(a, b) {
    const dx = Math.max(a.left - b.right, b.left - a.right, 0);
    const dy = Math.max(a.top - b.bottom, b.top - a.bottom, 0);
    return Math.hypot(dx, dy);
  }
  const MENU_SIZE = 40;
  function menuSlot(point, rtl = false) {
    const left = rtl ? point.left : point.left - MENU_SIZE;
    return { left, right: left + MENU_SIZE, top: point.top, bottom: point.top + MENU_SIZE };
  }
  const PIN_UNDER = 6;
  const PIN_SPILL = 8;
  const PIN_ROW_CLEAR = 8;
  const AVATAR_MIN = 24;
  const AVATAR_MAX = 48;
  const AVATAR_RISE = 4;
  const STACK_WIDE = 1.6;
  function avatarBeside(m, row, { rtl = false, head = null, stack = false } = {}) {
    const w = m.right - m.left;
    const h = m.bottom - m.top;
    if (stack ? h < AVATAR_MIN || h > AVATAR_MAX || w < AVATAR_MIN || w > h * STACK_WIDE : w < AVATAR_MIN || w > AVATAR_MAX || Math.abs(w - h) > 2) return false;
    if (Number.isFinite(head) && m.top < head - AVATAR_RISE) return false;
    return rtl ? m.left >= row.right : m.right <= row.left;
  }
  const WRAP_SLACK = 2;
  function wraps(outer, inner) {
    return outer.left >= inner.left - WRAP_SLACK && outer.top >= inner.top - WRAP_SLACK && outer.right <= inner.right + WRAP_SLACK && outer.bottom <= inner.bottom + WRAP_SLACK;
  }
  const PIN_REMINDER = 12;
  const EDGE = 0.5;
  function pinSpot({ rtl = false, box, row, end, avatar = null, foot = null, next = null, buttons = [], below = 0, footLast = false }) {
    const clear = (s, reminders = false) => buttons.every((b) => rectGap(s, b) >= (reminders && b.top >= row.bottom - EDGE && (rtl ? b.right <= row.right + EDGE : b.left >= row.left - EDGE) ? PIN_REMINDER : PIN_CLEAR));
    const out = (s) => (rtl ? { kind: "pin", right: Math.round(box.right - s.right), top: Math.round(s.top - box.top) } : { kind: "pin", left: Math.round(s.left - box.left), top: Math.round(s.top - box.top) });
    const gap = Number.isFinite(below) ? below : 0;
    if (avatar) {
      const left = Math.round(avatar.left + (avatar.right - avatar.left - PIN_SIZE) / 2);
      const top = Math.round(avatar.bottom + PIN_UNDER);
      const s = { left, right: left + PIN_SIZE, top, bottom: top + PIN_SIZE };
      const spill = Math.max(PIN_SPILL, gap - PIN_ROW_CLEAR);
      if (s.left >= box.left && s.right <= box.right && s.bottom <= box.bottom + spill && clear(s, true)) return out(s);
    }
    const underText = () => {
      if (!foot) return null;
      const spill = Math.max(0, gap - PIN_ROW_CLEAR);
      const top = Math.round(Math.min(foot.bottom + PIN_AFTER, box.bottom + spill - PIN_SIZE));
      const left = Math.round(rtl ? foot.right - PIN_SIZE : foot.left);
      const s = { left, right: left + PIN_SIZE, top, bottom: top + PIN_SIZE };
      return top >= foot.bottom - 1 && s.left >= box.left && s.right <= box.right && clear(s) ? { ...out(s), foot: true } : null;
    };
    const afterName = () => {
      const top = Math.round((row.top + row.bottom) / 2 - PIN_SIZE / 2);
      const left = rtl ? Math.max(end.left, row.left) - PIN_AFTER - PIN_SIZE : Math.min(end.right, row.right) + PIN_AFTER;
      const s = { left, right: left + PIN_SIZE, top, bottom: top + PIN_SIZE };
      const roomy = !next || (rtl ? s.left - PIN_AFTER >= next.right : s.right + PIN_AFTER <= next.left);
      return s.left >= box.left && s.right <= box.right && roomy && clear(s) ? out(s) : null;
    };
    for (const spot of footLast ? [afterName, underText] : [underText, afterName]) {
      const s = spot();
      if (s) return s;
    }
    return { kind: "none" };
  }

  function channelOfPage(pathname, { docPath = "", metaId = "", headerHandle = "" } = {}) {
    const fromPath = channelOfPath(pathname);
    const root = channelRoot(pathname);
    if (fromPath?.id) {
      const own = String(headerHandle).trim();
      const full = root === channelRoot(docPath) && String(metaId) === fromPath.id && /^@\S+$/.test(own);
      return full ? { ...fromPath, ...parseChannelHref(`/${own}`) } : fromPath;
    }
    const id = root && root === channelRoot(docPath) && UC.test(String(metaId)) ? String(metaId) : null;
    if (!fromPath && !id) {
      const own = String(headerHandle).trim();
      const c = root && /^@\S+$/.test(own) ? parseChannelHref(`/${own}`) : null;
      return c ? { ...c, fromHeader: true } : null;
    }
    return { ...fromPath, ...(id ? { id } : {}) };
  }

  function translator(i18n) {
    return (key, ...subs) => i18n.getMessage(key, subs.map(String));
  }

  function localizeDocument(doc, t, lang) {
    doc.documentElement.lang = lang;
    doc.documentElement.dir = t("@@bidi_dir");
    for (const node of doc.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
    for (const node of doc.querySelectorAll("[data-i18n-placeholder]")) node.placeholder = t(node.dataset.i18nPlaceholder);
    for (const node of doc.querySelectorAll("[data-i18n-label]")) node.setAttribute("aria-label", t(node.dataset.i18nLabel));
  }

  function browserLabel(nav, lang) {
    let brand = "";
    try {
      const list = Array.isArray(nav?.userAgentData?.brands) ? nav.userAgentData.brands : [];
      const named = list.filter((b) => typeof b?.brand === "string" && !/Not.?A.?Brand|Chromium/i.test(b.brand));
      const ua = typeof nav?.userAgent === "string" ? nav.userAgent : "";
      brand = named[0] ? `${named[0].brand} ${named[0].version}` : (ua.match(/(Edg|OPR|YaBrowser|Chrome)\/[\d]+/)?.[0] ?? "");
    } catch {}
    return `${brand} / ${lang}`;
  }

  function rehandles(list, entry, patch) {
    if (typeof patch.was !== "string" || !entry.id || normHandle(patch.was) !== normHandle(entry.handle)) return false;
    const h = normHandle(patch.handle);
    return !list.channels.some((e) => e !== entry && e.handle && normHandle(e.handle) === h);
  }

  function linkPatch(entry, slot) {
    if (!entry || hasLink(entry) || !slot?.handle || !normHandle(slot.handle)) return null;
    return { handle: slot.handle, ...(slot.id && UC.test(slot.id) ? { id: slot.id } : {}) };
  }

  function commentFits({ btn, row, box = null, menu = null, text = null }) {
    if (!btn || !row || !(btn.right > btn.left)) return false;
    const mid = (btn.top + btn.bottom) / 2;
    if (mid < row.top || mid > row.bottom) return false;
    if (box && (btn.left < box.left || btn.right > box.right)) return false;
    if (menu && menu.right > menu.left && rectGap(btn, menu) < PIN_CLEAR) return false;
    if (text && text.right > text.left && btn.left < text.right && btn.right > text.left && btn.top < text.bottom && btn.bottom > text.top) return false;
    return true;
  }

  function commentVerdict(m, author, commentText = "") {
    const slot = author && (author.handle || author.id) ? { ...(author.handle ? { handle: author.handle } : {}), ...(author.id ? { id: author.id } : {}) } : null;
    if (slot) {
      const r = matchSlot(m, slot);
      if (r && !(m.allow && matchSlot(m.allow, slot))) return { kind: "comment", entry: r.entry, by: r.by, slot };
    }
    if (m.commentWords && commentText) {
      if (slot && m.allow && matchSlot(m.allow, slot)) return null;
      const word = m.words(commentText);
      if (word) return { kind: "word", word, channel: slot };
    }
    return null;
  }

  const api = {
    FEEDBACK_FORM,
    BREAKAGE_URL,
    BYE_URL,
    BREAKAGE_LISTS_SHOO,
    FEATURES,
    SURFACES,
    surfacesFor,
    SHORTS,
    shortsId,
    reelChannel,
    shortsMatcher,
    reelListed,
    shortsVisit,
    shortsLeave,
    shortsStep,
    shortsCheck,
    shortsFire,
    shortsArrival,
    HEALTH_DELAY_MS,
    IMPORT_MAX_CHARS,
    SAMPLE,
    COLLAB_PART,
    norm,
    normHandle,
    parseChannelHref,
    entryKey,
    emptyList,
    readList,
    compile,
    compileWords,
    escapeWord,
    parseMarks,
    readWord,
    checkTitle,
    matchSlot,
    learnFrom,
    collabNames,
    labelOf,
    cardChannels,
    cardVerdict,
    addChannel,
    allowChannel,
    readAs,
    unallow,
    restoreAllow,
    undoBlock,
    removeChannel,
    restoreChannel,
    restoreChannelTaken,
    settleBlock,
    patchChannel,
    addWord,
    removeWord,
    restoreWord,
    editWord,
    setWordUntil,
    pruneExpiredWords,
    parseImport,
    patternWords,
    looksBinary,
    mergeImport,
    undoImport,
    exportList,
    listSize,
    shrinks,
    confirmHealth,
    healthStep,
    identityMissing,
    reportUrl,
    pageOf,
    channelOfPath,
    channelFromText,
    channelOfPage,
    headerSlot,
    channelRoot,
    pageWait,
    pageKey,
    pinSpot,
    menuSlot,
    avatarBeside,
    wraps,
    translator,
    localizeDocument,
    browserLabel,
    commentVerdict,
    commentFits,
    linkPatch,
  };

  root.ShooLib = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
