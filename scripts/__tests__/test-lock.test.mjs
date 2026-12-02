// The machine lock (scripts/test-lock.mjs): the decision, the handoff from a parent that holds it,
// an ancestor `flock`, and the lock itself through scripts/with-test-lock.mjs and scripts/test.mjs.
// Every test uses its own lock file, never /tmp/paperclip-test-bench.lock: these tests may run under
// it, and a run waiting for it would wait for its own test run.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  ancestorIn,
  defaultLockFile,
  lockDecision,
  lockHeldVar,
  lockHolderPids,
  parseProcLocks,
  procLocksDevice,
} from "../test-lock.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const withLock = path.join(repoRoot, "scripts", "with-test-lock.mjs");
const decide = (env, options = {}) => lockDecision(env, { root: "/repo", flockAvailable: true, ...options });

test("lockDecision: the machine lock by default, PAPERCLIP_TEST_LOCK names another or turns it off", () => {
  assert.equal(defaultLockFile, "/tmp/paperclip-test-bench.lock");
  assert.equal(lockHeldVar, "PAPERCLIP_TEST_LOCK_HELD");
  assert.deepEqual(decide({}), { file: defaultLockFile, held: null, notes: [], warnings: [] });
  assert.equal(decide({ PAPERCLIP_TEST_LOCK: "/tmp/other.lock" }).file, "/tmp/other.lock");
  assert.equal(decide({ PAPERCLIP_TEST_LOCK: "rel.lock" }).file, "/repo/rel.lock");
  const off = decide({ PAPERCLIP_TEST_LOCK: " OFF " });
  assert.equal(off.file, null);
  assert.equal(off.held, null);
  assert.match(off.notes.join("\n"), /PAPERCLIP_TEST_LOCK=off: running the tests without the machine lock/);
  // The variable is the caller's: the pre-push hook passes its own.
  assert.equal(decide({ PAPERCLIP_TEST_LOCK: "off" }, { settingVar: "OTHER" }).file, defaultLockFile);
});

test("lockDecision: a run started by one holding the lock runs under it, without taking it again", () => {
  const handedOver = decide({ [lockHeldVar]: defaultLockFile });
  assert.equal(handedOver.file, null);
  assert.equal(handedOver.held, defaultLockFile);
  assert.match(handedOver.notes.join("\n"), /The run that started this one holds the machine lock/);
  // A relative handoff path means the same file.
  assert.equal(decide({ PAPERCLIP_TEST_LOCK: "/repo/a.lock", [lockHeldVar]: "a.lock" }).held, "/repo/a.lock");
  // A different lock file isn't this one: take this one.
  const other = decide({ [lockHeldVar]: "/tmp/some-other.lock" });
  assert.equal(other.file, defaultLockFile);
  assert.equal(other.held, null);
  // The handoff doesn't need flock: nothing is taken.
  assert.deepEqual(decide({ [lockHeldVar]: defaultLockFile }, { flockAvailable: false }).warnings, []);
});

test("lockDecision: an ancestor holding the lock (flock <lock> pnpm test) means no second wait", () => {
  const seen = [];
  const decision = decide({}, { heldByAncestor: (file) => {
    seen.push(file);
    return { pid: 42, command: "flock /tmp/paperclip-test-bench.lock corepack pnpm test" };
  } });
  assert.deepEqual(seen, [defaultLockFile]);
  assert.equal(decision.file, null);
  assert.equal(decision.held, defaultLockFile);
  assert.match(decision.notes.join("\n"), /Process 42 \(flock .*\), which started this run, holds the machine lock/);
  assert.match(decision.notes.join("\n"), /outer flock isn't needed/);
  // No ancestor: take it.
  assert.equal(decide({}, { heldByAncestor: () => null }).file, defaultLockFile);
});

test("lockDecision: without flock it warns and runs unlocked", () => {
  const decision = decide({}, { flockAvailable: false, subject: "the suite" });
  assert.equal(decision.file, null);
  assert.match(decision.warnings.join("\n"), /flock isn't installed, so the suite run without the machine lock \(\/tmp\/paperclip-test-bench\.lock\)/);
});

test("parseProcLocks reads flock locks and their waiters; lockHolderPids keeps the holders of one file", () => {
  const text = [
    "1: POSIX  ADVISORY  WRITE 900 00:3b:111 0 EOF",
    "12: FLOCK  ADVISORY  WRITE 688055 00:3b:7343948 0 EOF",
    "12: -> FLOCK  ADVISORY  WRITE 688070 00:3b:7343948 0 EOF",
    "13: FLOCK  ADVISORY  WRITE 501 fd:01:7343948 0 EOF",
    "14: FLOCK  ADVISORY  READ 0 00:3b:7343948 0 EOF",
    "",
  ].join("\n");
  const locks = parseProcLocks(text);
  assert.deepEqual(locks, [
    { pid: 688055, device: "00:3b", inode: 7343948, waiting: false },
    { pid: 688070, device: "00:3b", inode: 7343948, waiting: true },
    { pid: 501, device: "fd:01", inode: 7343948, waiting: false },
    { pid: 0, device: "00:3b", inode: 7343948, waiting: false },
  ]);
  // Not the waiter, not another device's inode, not a pid from outside this pid namespace (0).
  assert.deepEqual(lockHolderPids(locks, { device: "00:3b", inode: 7343948 }), [688055]);
});

test("procLocksDevice prints a dev_t as /proc/locks does", () => {
  assert.equal(procLocksDevice(59n), "00:3b");
  assert.equal(procLocksDevice((253n << 8n) | 1n), "fd:01");
  // A large minor, encoded in the high bits.
  assert.equal(procLocksDevice((8n << 8n) | 0x34n | (0x1200n << 12n)), "08:1234");
  // The device of a real file matches what the kernel reports for a lock on it.
  const dir = mkdtempSync(path.join(os.tmpdir(), "test-lock-"));
  try {
    const file = path.join(dir, "probe.lock");
    // flock stays running while `cat` reads /proc/locks, so its lock shows there.
    const result = spawnSync("flock", [file, "cat", "/proc/locks"], { encoding: "utf8" });
    if (result.error) return; // no flock: nothing to compare
    const { dev, ino } = statSync(file, { bigint: true });
    assert.ok(parseProcLocks(result.stdout).some((lock) => lock.device === procLocksDevice(dev) && lock.inode === Number(ino)),
      result.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ancestorIn walks from a process up through its parents", () => {
  const parents = new Map([[10, 5], [5, 2], [2, 1], [1, null]]);
  const parentOf = (pid) => parents.get(pid) ?? null;
  assert.equal(ancestorIn([5], 10, parentOf), 5);
  assert.equal(ancestorIn([10], 10, parentOf), 10);
  assert.equal(ancestorIn([99], 10, parentOf), null);
  assert.equal(ancestorIn([], 10, parentOf), null);
  // A loop in a broken process table ends.
  assert.equal(ancestorIn([99], 3, (pid) => (pid === 3 ? 4 : 3)), null);
});

// ---------------------------------------------------------------------------------------------
// The lock in real processes.

function tempDir() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "test-lock-"));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/**
 * Holds `lock` from another process, as another test run would; resolves once it's held.
 * `kill()` stops it and its child.
 */
async function holdLock(lock) {
  const holder = spawn("flock", [lock, "sh", "-c", "echo held; exec sleep 60"], { stdio: ["ignore", "pipe", "inherit"], detached: true });
  await new Promise((resolve, reject) => {
    holder.stdout.on("data", (chunk) => { if (String(chunk).includes("held")) resolve(); });
    holder.once("error", reject);
  });
  return {
    pid: holder.pid,
    kill: () => {
      try { process.kill(-holder.pid, "SIGTERM"); } catch { /* gone */ }
    },
  };
}

function isFree(lock) {
  return spawnSync("flock", ["-n", lock, "true"]).status === 0;
}

/** Runs a process without waiting: `done` resolves to `{ status, out }`; `out()` is so far (stdout and stderr). */
function start(command, args, env = {}) {
  const base = { ...process.env };
  delete base[lockHeldVar];
  delete base.PAPERCLIP_TEST_LOCK;
  const child = spawn(command, args, { cwd: repoRoot, env: { ...base, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (chunk) => { out += chunk; });
  child.stderr.on("data", (chunk) => { out += chunk; });
  const done = new Promise((resolve) => child.on("close", (status, signal) => resolve({ status, signal, out })));
  // `close` waits for every process holding its output; `exit` only for this one.
  const exited = new Promise((resolve) => child.on("exit", resolve));
  return { child, done, exited, out: () => out };
}

async function waitFor(condition, what) {
  for (let i = 0; i < 400; i++) {
    if (condition()) return;
    await delay(50);
  }
  assert.fail(`timed out waiting for ${what}`);
}

const flockMissing = spawnSync("flock", ["--version"], { stdio: "ignore" }).error ? "flock isn't installed" : false;

test("with-test-lock: holds the lock while the command runs, hands it over, and releases it", { skip: flockMissing, timeout: 30_000 }, async () => {
  const { dir, cleanup } = tempDir();
  try {
    const lock = path.join(dir, "machine.lock");
    const script = `[ "$${lockHeldVar}" = "${lock}" ] || exit 9; flock -n "${lock}" true && exit 8; exit 3`;
    const run = await start(process.execPath, [withLock, "sh", "-c", script], { PAPERCLIP_TEST_LOCK: lock }).done;
    // 3: the command saw the handoff variable, and the lock was held while it ran.
    assert.equal(run.status, 3, run.out);
    assert.ok(isFree(lock), "the lock is released after the command");
  } finally {
    cleanup();
  }
});

test("with-test-lock: waits while another run holds the lock, and says so", { skip: flockMissing, timeout: 30_000 }, async () => {
  const { dir, cleanup } = tempDir();
  const lock = path.join(dir, "machine.lock");
  const holder = await holdLock(lock);
  try {
    const run = start(process.execPath, [withLock, "--", "sh", "-c", "echo ran"], { PAPERCLIP_TEST_LOCK: lock });
    await waitFor(() => run.out().includes("waiting for the machine lock"), "the run to wait");
    await delay(300);
    assert.doesNotMatch(run.out(), /^ran$/m);
    assert.ok(run.out().includes(`waiting for the machine lock (${lock}), held by another test run`), run.out());
    // It names the holder: the process above its flock, here this test.
    assert.match(run.out(), new RegExp(`held by another test run \\(process ${process.pid}: `));
    holder.kill();
    const result = await run.done;
    assert.equal(result.status, 0, result.out);
    assert.match(result.out, /Got the machine lock after \d+(?:\.\d)? s/);
    assert.match(result.out, /^ran$/m);
  } finally {
    holder.kill();
    cleanup();
  }
});

test("with-test-lock: a run started under the lock (the handoff variable) doesn't wait for it", { skip: flockMissing, timeout: 30_000 }, async () => {
  const { dir, cleanup } = tempDir();
  const lock = path.join(dir, "machine.lock");
  const holder = await holdLock(lock);
  try {
    const result = await start(process.execPath, [withLock, "sh", "-c", "echo ran"], { PAPERCLIP_TEST_LOCK: lock, [lockHeldVar]: lock }).done;
    assert.equal(result.status, 0, result.out);
    assert.match(result.out, /The run that started this one holds the machine lock/);
    assert.doesNotMatch(result.out, /waiting/);
  } finally {
    holder.kill();
    cleanup();
  }
});

test("with-test-lock: under `flock <lock> …` it finds the ancestor holding the lock instead of deadlocking", { skip: flockMissing, timeout: 30_000 }, async () => {
  const { dir, cleanup } = tempDir();
  try {
    const lock = path.join(dir, "machine.lock");
    // flock -o: the command doesn't inherit the descriptor, so only the flock process holds the lock.
    for (const flags of [[], ["-o"]]) {
      const result = await start("flock", [...flags, lock, process.execPath, withLock, "sh", "-c", `echo "ran $${lockHeldVar}"`],
        { PAPERCLIP_TEST_LOCK: lock }).done;
      assert.equal(result.status, 0, result.out);
      assert.match(result.out, /which started this run, holds the machine lock/);
      assert.ok(result.out.includes(`ran ${lock}`), result.out);
    }
  } finally {
    cleanup();
  }
});

test("with-test-lock: a killed run releases the lock, and its exit code is the command's", { skip: flockMissing, timeout: 30_000 }, async () => {
  const { dir, cleanup } = tempDir();
  try {
    const lock = path.join(dir, "machine.lock");
    assert.equal((await start(process.execPath, [withLock, "sh", "-c", "exit 7"], { PAPERCLIP_TEST_LOCK: lock }).done).status, 7);
    const run = start(process.execPath, [withLock, "sh", "-c", "echo started $$; exec sleep 30"], { PAPERCLIP_TEST_LOCK: lock });
    await waitFor(() => /started \d+/.test(run.out()), "the command to start");
    const sleeper = Number(/started (\d+)/.exec(run.out())[1]);
    assert.ok(!isFree(lock));
    run.child.kill("SIGKILL");
    await run.exited;
    try {
      // The command outlives the killed wrapper but doesn't hold the lock: only the holder did.
      await waitFor(() => isFree(lock), "the lock to be released after a SIGKILL");
    } finally {
      try { process.kill(sleeper); } catch { /* gone */ }
    }
  } finally {
    cleanup();
  }
});

test("test.mjs takes the lock before listing anything; Ctrl-C while it waits stops it", { skip: flockMissing, timeout: 30_000 }, async () => {
  const { dir, cleanup } = tempDir();
  const lock = path.join(dir, "machine.lock");
  const holder = await holdLock(lock);
  try {
    const run = start(process.execPath, [path.join(repoRoot, "scripts", "test.mjs"), "--tier", "file", "scripts/x.test.ts"],
      { PAPERCLIP_TEST_LOCK: lock });
    await waitFor(() => run.out().includes("waiting for the machine lock"), "test.mjs to wait");
    run.child.kill("SIGINT");
    const result = await run.done;
    assert.equal(result.status, 130, result.out);
    assert.match(result.out, /stopped waiting for the machine lock/);
    // Nothing ran: not the listing, not the workers' choice.
    assert.doesNotMatch(result.out, /workers:/);
  } finally {
    holder.kill();
    cleanup();
  }
});

test("test.mjs --dry-run doesn't wait for the lock", { skip: flockMissing, timeout: 120_000 }, async () => {
  const { dir, cleanup } = tempDir();
  const lock = path.join(dir, "machine.lock");
  const holder = await holdLock(lock);
  try {
    const result = await start(process.execPath, [path.join(repoRoot, "scripts", "test.mjs"), "--dry-run", "--tier", "file",
      "scripts/__tests__/fixtures"], { PAPERCLIP_TEST_LOCK: lock }).done;
    assert.doesNotMatch(result.out, /machine lock/);
  } finally {
    holder.kill();
    cleanup();
  }
});

test("test.mjs releases the lock and exits when the run fails after taking it", { skip: flockMissing, timeout: 180_000 }, async () => {
  const { dir, cleanup } = tempDir();
  try {
    const lock = path.join(dir, "machine.lock");
    // A path that names no test file: a usage error once the files are listed, under the lock.
    const result = await start(process.execPath, [path.join(repoRoot, "scripts", "test.mjs"), "--tier", "file", "no/such.test.ts"],
      { PAPERCLIP_TEST_LOCK: lock }).done;
    assert.equal(result.status, 2, result.out);
    assert.match(result.out, /none of the paths names a test file/);
    assert.ok(isFree(lock));
  } finally {
    cleanup();
  }
});
