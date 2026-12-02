// The machine lock (/tmp/paperclip-test-bench.lock): one heavy test run at a time on a machine.
// scripts/test.mjs takes it for every tier, scripts/pre-push.mjs for its checks, and
// scripts/with-test-lock.mjs for anything else (ui-new's Playwright suite). BRA-215.
//
// How: a small holder process, `flock -o <lock> cat` (via `sh`, to say when it has to wait),
// holds the lock while the caller runs its work; `cat` waits on the holder's stdin, so closing it
// releases the lock. Running the work under `flock <lock> <child>` instead would hand the lock's descriptor to
// every process the work starts, so anything left running (a stray Vitest worker, an embedded
// Postgres) would keep the lock held after the run ended. The holder is the only process with the
// descriptor, and it exits when its parent does, however that happens (its stdin closes): a crash
// or a kill releases the lock too. It runs in its own process group, so Ctrl-C reaches the run
// and not the holder: the lock stays held until the run has stopped its workers.
//
// No deadlock with an outer holder:
//   - A run that holds the lock tells its children by setting PAPERCLIP_TEST_LOCK_HELD to the lock
//     file (the pre-push hook running test:quick, test.mjs running Vitest). A run that finds its
//     own lock file there doesn't take it again.
//   - `flock /tmp/paperclip-test-bench.lock corepack pnpm test` (the old documented form) holds the
//     lock in an ancestor process. A run checks /proc/locks for the lock's holder and walks its own
//     ancestry; when an ancestor holds it, it runs under that.
//
// The decisions are the pure functions exported first; the processes and /proc reads are below.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

export const defaultLockFile = "/tmp/paperclip-test-bench.lock";
/** Set by a run that holds the lock, for its children: the lock file's absolute path. */
export const lockHeldVar = "PAPERCLIP_TEST_LOCK_HELD";

export function formatDuration(ms) {
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
}

/**
 * Which lock to take: `{ file, held, notes, warnings }`. `file` is the lock to take, or null for
 * none. `held` is the lock file already held for this run by a parent (the handoff variable or an
 * ancestor process), or null; the caller passes it on to its children either way.
 *
 *   settingVar: the variable naming the lock file, or `off` for none (PAPERCLIP_TEST_LOCK for
 *     test runs, PAPERCLIP_PREPUSH_LOCK for the hook);
 *   root: what a relative lock path is relative to;
 *   flockAvailable: whether `flock` is on PATH;
 *   heldByAncestor(file): `{ pid, command }` of an ancestor process that holds the lock, or null;
 *   subject: what runs, for the messages ("the tests", "the checks").
 */
export function lockDecision(env, {
  settingVar = "PAPERCLIP_TEST_LOCK", root = process.cwd(), flockAvailable, heldByAncestor = () => null, subject = "the tests",
}) {
  const none = { file: null, held: null, notes: [], warnings: [] };
  const setting = String(env[settingVar] ?? "").trim();
  if (setting.toLowerCase() === "off") {
    return { ...none, notes: [`${settingVar}=off: running ${subject} without the machine lock.`] };
  }
  const file = path.resolve(root, setting || defaultLockFile);
  const handedOver = String(env[lockHeldVar] ?? "").trim();
  if (handedOver && path.resolve(root, handedOver) === file) {
    return { ...none, held: file, notes: [`The run that started this one holds the machine lock (${file}): running ${subject} under it.`] };
  }
  if (!flockAvailable) {
    return { ...none, warnings: [`flock isn't installed, so ${subject} run without the machine lock (${file}), `
      + "alongside any other test run on this machine."] };
  }
  const ancestor = heldByAncestor(file);
  if (ancestor) {
    return { ...none, held: file, notes: [`Process ${ancestor.pid} (${ancestor.command || "unknown command"}), which started this run, `
      + `holds the machine lock (${file}): running ${subject} under it. test.mjs takes the lock itself, so the outer flock isn't needed.`] };
  }
  return { ...none, file };
}

/**
 * The flock(2) locks in /proc/locks' text: `{ pid, device, inode, waiting }`, `device` as
 * `major:minor` in hex as /proc/locks prints it. Waiters (`->` lines) have `waiting: true`.
 */
export function parseProcLocks(text) {
  const locks = [];
  for (const line of text.split("\n")) {
    const match = /^\d+:\s+(->\s+)?FLOCK\s+\S+\s+\S+\s+(\d+)\s+([0-9a-f]+:[0-9a-f]+):(\d+)\s/i.exec(line);
    if (match) locks.push({ pid: Number(match[2]), device: match[3].toLowerCase(), inode: Number(match[4]), waiting: Boolean(match[1]) });
  }
  return locks;
}

/** A Linux dev_t (as a BigInt, from statSync(…, { bigint: true })) the way /proc/locks prints it. */
export function procLocksDevice(dev) {
  const major = ((dev >> 8n) & 0xfffn) | ((dev >> 32n) & ~0xfffn);
  const minor = (dev & 0xffn) | ((dev >> 12n) & ~0xffn);
  const hex = (value) => value.toString(16).padStart(2, "0");
  return `${hex(major)}:${hex(minor)}`;
}

/** The pids holding (not waiting for) the lock on `{ device, inode }`. */
export function lockHolderPids(locks, { device, inode }) {
  return [...new Set(locks.filter((lock) => !lock.waiting && lock.device === device && lock.inode === inode && lock.pid > 0)
    .map((lock) => lock.pid))];
}

/** The first of `pid` and its ancestors (by `parentOf(pid)`, null at the top) that is in `holders`. */
export function ancestorIn(holders, pid, parentOf) {
  const wanted = new Set(holders);
  const seen = new Set();
  for (let current = pid; current && current > 0 && !seen.has(current); current = parentOf(current)) {
    if (wanted.has(current)) return current;
    seen.add(current);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Everything below reads /proc and runs processes.

export function flockAvailable() {
  return !spawnSync("flock", ["--version"], { stdio: "ignore" }).error;
}

function readText(file) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

function parentPid(pid) {
  const stat = readText(`/proc/${pid}/stat`);
  // The command name, in parentheses, may hold spaces and parentheses: the fields after the last ")".
  const fields = stat?.slice(stat.lastIndexOf(")") + 2).split(" ");
  const parent = Number(fields?.[1]);
  return Number.isInteger(parent) && parent > 0 ? parent : null;
}

function commandOf(pid) {
  return (readText(`/proc/${pid}/cmdline`) ?? "").split("\0").filter(Boolean).join(" ").slice(0, 160);
}

/** The pids holding the lock on `file`, from /proc/locks; empty when that can't be read. */
function holderPids(file) {
  try {
    const { dev, ino } = statSync(file, { bigint: true });
    const locks = parseProcLocks(readText("/proc/locks") ?? "");
    return lockHolderPids(locks, { device: procLocksDevice(dev), inode: Number(ino) });
  } catch {
    return [];
  }
}

/** `{ pid, command }` of this process or an ancestor holding the lock on `file`, or null. */
export function lockHeldByAncestor(file) {
  const holders = holderPids(file);
  if (holders.length === 0) return null;
  const pid = ancestorIn(holders, process.pid, parentPid);
  return pid ? { pid, command: commandOf(pid) } : null;
}

/** Who holds the lock, for the waiting message: "process 123: node scripts/test.mjs …", or null. */
function describeHolders(file) {
  const holders = holderPids(file);
  if (holders.length === 0) return null;
  // The holder is usually another run's `flock` (below), started by its `sh` or by the run itself:
  // name the first process above them.
  return holders.map((holder) => {
    let pid = holder;
    for (let depth = 0; depth < 3 && /^(?:flock|sh)\b/.test(commandOf(pid)); depth += 1) pid = parentPid(pid) ?? pid;
    return `process ${pid}: ${commandOf(pid)}`;
  }).join("; ");
}

// Takes the lock without waiting if it can, else says "waiting" and waits; either way `flock`
// stays running while it holds the lock, so the lock shows in /proc/locks under its pid (a lock
// whose taker has exited doesn't show inside a container's pid namespace), and runs `cat` until
// the holder's stdin closes. -o: `cat` doesn't get the descriptor; only `flock` holds the lock.
const holderScript = 'run() { exec flock -o "$@" "$LOCK_FILE" sh -c "echo locked; exec cat >/dev/null"; }\n'
  + "( run -n -E 75 ); code=$?\n"
  + '[ "$code" = 75 ] || exit "$code"\n'
  + "echo waiting\n"
  + "run\n";

/**
 * Takes the lock in a holder process. Resolves to `release()` (an async function) once it's held,
 * or to null when it couldn't be taken (with a warning) or `signal` aborted the wait.
 *
 *   log(line): progress and warnings;
 *   subject: what runs, for the messages;
 *   signal: an AbortSignal that stops waiting (Ctrl-C while queued);
 *   remindEveryMs: how often to say it's still waiting.
 */
export function takeLock(file, { log, subject = "the tests", signal, remindEveryMs = 60_000 }) {
  const holder = spawn("sh", ["-c", holderScript], { stdio: ["pipe", "pipe", "inherit"], detached: true, env: { ...process.env, LOCK_FILE: file } });
  const started = performance.now();
  const exited = new Promise((resolve) => holder.once("close", resolve));
  return new Promise((resolve) => {
    let buffered = "";
    let reminder = null;
    let settled = false;
    const settle = (value) => {
      clearInterval(reminder);
      signal?.removeEventListener("abort", onAbort);
      if (!settled) resolve(value);
      settled = true;
    };
    const onAbort = () => {
      if (settled) return;
      log(`stopped waiting for the machine lock (${file}).`);
      try {
        process.kill(-holder.pid, "SIGTERM");
      } catch {
        // Already gone.
      }
      settle(null);
    };
    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort);
    holder.once("error", (error) => {
      if (!settled) log(`warning: couldn't take the machine lock (${file}): ${error.message}. Running ${subject} without it.`);
      settle(null);
    });
    exited.then((code) => {
      if (!settled) log(`warning: couldn't take the machine lock (${file}; exit ${code}). Running ${subject} without it.`);
      settle(null);
    });
    holder.stdout.on("data", (chunk) => {
      buffered += chunk;
      const lines = buffered.split("\n");
      buffered = lines.pop();
      for (const line of lines) {
        if (line === "waiting") {
          const who = describeHolders(file);
          log(`waiting for the machine lock (${file}), held by another test run${who ? ` (${who})` : ""}…`);
          reminder = setInterval(() => log(`still waiting for the machine lock, ${formatDuration(performance.now() - started)} so far…`),
            remindEveryMs);
          reminder.unref?.();
        } else if (line === "locked") {
          if (reminder) log(`Got the machine lock after ${formatDuration(performance.now() - started)}.`);
          settle(async () => {
            holder.stdin.end();
            await exited;
          });
        }
      }
    });
  });
}
