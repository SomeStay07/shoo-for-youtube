import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export const PW_CACHE = join(homedir(), "Library/Caches/ms-playwright");
export const GATE_LOCK = join(PW_CACHE, ".e2e-gate.lock");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

const procStart = (pid) => {
  try {
    return execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, LC_ALL: "C" } }).toString().trim() || null;
  } catch {
    return null;
  }
};

let ownStart;
const myStart = () => (ownStart ??= procStart(process.pid));

const readText = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

const parseLock = (text) => {
  if (text === null) return null;
  try {
    const info = JSON.parse(text);
    return { ...info, pid: Number(info.pid) || 0 };
  } catch {
    return { pid: Number(text.trim().split(/\s+/)[0]) || 0 };
  }
};

export const readGateLock = (path = GATE_LOCK) => parseLock(readText(path));

const ageMs = (path) => {
  try {
    return Date.now() - statSync(path).mtimeMs;
  } catch {
    return Infinity;
  }
};

function reapStale(path, staleText) {
  const reap = `${path}.reap`;
  try {
    writeFileSync(reap, String(process.pid), { flag: "wx" });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const pid = Number(readText(reap)) || 0;
    if (pid ? !alive(pid) : ageMs(reap) > 10000) rmSync(reap, { force: true });
    return false;
  }
  try {
    if (readText(path) === staleText) rmSync(path, { force: true });
  } finally {
    rmSync(reap, { force: true });
  }
  return true;
}

const holderLives = (h) => {
  if (!h.pid || !alive(h.pid)) return false;
  const start = h.start && procStart(h.pid);
  return !start || start === h.start;
};

const describeHolder = (h) => `pid ${h.pid}${h.cmd ? ` (${h.cmd}${h.cwd ? ` in ${h.cwd}` : ""})` : ""}${h.since ? `, since ${h.since}` : ""}`;

function tryGateLock(path) {
  mkdirSync(dirname(path), { recursive: true });
  for (let i = 0; i < 3; i++) {
    try {
      writeFileSync(path, JSON.stringify({ pid: process.pid, start: myStart(), since: new Date().toISOString(), cwd: process.cwd(), cmd: process.argv.slice(1).join(" ") }), { flag: "wx" });
      return { ok: true };
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    const text = readText(path);
    const h = parseLock(text);
    if (h?.pid === process.pid) return { ok: true };
    if (h?.pid && holderLives(h)) return { ok: false, holder: h };
    if (!h?.pid && ageMs(path) < 2000) return { ok: false, holder: { pid: 0, cmd: "being written" } };
    if (text !== null && !reapStale(path, text)) return { ok: false, holder: { ...h, cmd: `${h?.cmd || "unknown"}; stale, being cleared by another gate` } };
  }
  return { ok: false, holder: readGateLock(path) || { pid: 0 } };
}

export async function acquireGateLock({ path = GATE_LOCK, waitMs = Number(process.env.E2E_GATE_WAIT_MS || 4 * 3600000), pollMs = 5000, log = console.log } = {}) {
  const t0 = Date.now();
  let told = -Infinity;
  for (;;) {
    const r = tryGateLock(path);
    if (r.ok) {
      const release = () => {
        if (readGateLock(path)?.pid === process.pid) rmSync(path, { force: true });
      };
      process.once("exit", release);
      return release;
    }
    const waited = Date.now() - t0;
    if (waited >= waitMs) throw new Error(`the e2e gate lock ${path} is held by ${describeHolder(r.holder)}; gave up after ${Math.round(waited / 1000)} s. One e2e gate runs at a time: wait for it or stop it`);
    if (Date.now() - told >= 300000) {
      log(`e2e gate: waiting for the gate lock ${path}, held by ${describeHolder(r.holder)}`);
      told = Date.now();
    }
    await sleep(Math.max(0, Math.min(pollMs, waitMs - waited)));
  }
}

export async function withGateLock(fn, opts = {}) {
  const release = await acquireGateLock(opts);
  try {
    return await fn();
  } finally {
    release();
  }
}

export const gateRunnerFailures = (out) =>
  out
    .split("\n")
    .filter((l) => /^FAIL (the e2e gate lock |\S+ is older than the sources)/.test(l))
    .map((l) => l.slice(5));

const E2E_ARGS = /(tests\/e2e\/[\w.-]+|scripts\/run-e2e)\.mjs/;

export function e2eBusy(ps) {
  let text = ps;
  if (text === undefined) {
    try {
      text = execFileSync("ps", ["-axo", "comm=,args="]).toString();
    } catch {
      return false;
    }
  }
  return text.split("\n").some((line) => {
    const [comm = "", ...rest] = line.trim().split(/\s+/);
    return /(^|\/)node$/.test(comm) && E2E_ARGS.test(rest.join(" "));
  });
}
