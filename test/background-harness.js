const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const EXT = "chrome-extension://shoo-test/";

function loadBackground({ lib = require("../lib.js"), list, uninstall = async () => {} } = {}) {
  const store = list === undefined ? {} : { list: structuredClone(list) };
  const writes = [];
  const warns = [];
  const quiet = { ...console, warn: (...args) => warns.push(args.map(String).join(" ")) };
  const hooks = { message: null, installed: null };
  const calls = { tabs: [], uninstallUrls: [] };
  const event = (name) => ({ addListener: (fn) => (hooks[name] = fn) });
  const chrome = {
    runtime: {
      id: "shoo-test",
      getURL: (p = "") => EXT + p,
      onMessage: event("message"),
      onInstalled: event("installed"),
      onStartup: event("startup"),
      setUninstallURL: (url) => {
        calls.uninstallUrls.push(url);
        return uninstall(url);
      },
    },
    storage: {
      local: {
        get: async (key) => (key in store ? { [key]: structuredClone(store[key]) } : {}),
        set: async (o) => {
          writes.push(structuredClone(o));
          Object.assign(store, structuredClone(o));
        },
        remove: async (key) => {
          writes.push({ removed: key });
          delete store[key];
        },
      },
      session: { get: async () => ({}), set: async () => {} },
    },
    tabs: { create: (o) => calls.tabs.push(o), get: async () => null, onRemoved: event("removed"), onUpdated: event("updated") },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {}, setTitle: async () => {} },
    i18n: { getMessage: (key) => key },
  };
  const ctx = vm.createContext({ chrome, ShooLib: lib, console: quiet, structuredClone, URL, setTimeout, clearTimeout });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "background.js"), "utf8"), ctx, { filename: "background.js" });
  const send = (message, sender = { id: "shoo-test", url: `${EXT}list.html` }) =>
    new Promise((resolve) => {
      if (hooks.message(message, sender, resolve) !== true) resolve(undefined);
    });
  return { store, writes, warns, hooks, calls, send };
}

module.exports = { loadBackground, EXT };
