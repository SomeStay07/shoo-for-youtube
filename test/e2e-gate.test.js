const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const runner = path.join(root, "scripts/run-e2e.mjs");

function freshBuild() {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "shoo-gate-"));
  execFileSync(process.execPath, [path.join(root, "scripts/build.mjs")], { env: { ...process.env, DIST: dist }, stdio: "ignore" });
  return dist;
}

function runGate(env) {
  const r = spawnSync(process.execPath, [runner, "fast"], { cwd: root, env: { ...process.env, E2E_ONLY: "no-such-script", ...env }, encoding: "utf8", timeout: 60000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

test("the e2e lock is the machine-wide one Errand's gate uses", async () => {
  const { GATE_LOCK } = await import(path.join(root, "tests/e2e/gate-lock.mjs"));
  assert.equal(GATE_LOCK, path.join(os.homedir(), "Library/Caches/ms-playwright/.e2e-gate.lock"));
});

test("run-e2e refuses to start while another gate holds the lock", () => {
  const dist = freshBuild();
  const lock = path.join(dist, "gate.lock");
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, cmd: "another gate" }));
  const r = runGate({ EXT: path.join(dist, "chrome"), E2E_GATE_LOCK: lock, E2E_GATE_WAIT_MS: "0" });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL the e2e gate lock .* is held by pid \d+ \(another gate/m);
  assert.doesNotMatch(r.out, /^e2e: /m, "no script ran");
  assert.equal(JSON.parse(fs.readFileSync(lock, "utf8")).pid, process.pid, "the other gate's lock is left alone");
  fs.rmSync(dist, { recursive: true, force: true });
});

test("run-e2e takes a free lock, says so, and releases it when done", () => {
  const dist = freshBuild();
  const lock = path.join(dist, "gate.lock");
  const r = runGate({ EXT: path.join(dist, "chrome"), E2E_GATE_LOCK: lock });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(`^e2e gate: holding ${lock.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\(pid \\d+\\)$`, "m"));
  assert.ok(!fs.existsSync(lock), "released on exit");
  fs.rmSync(dist, { recursive: true, force: true });
});
