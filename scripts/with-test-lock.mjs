#!/usr/bin/env node
// Runs a command under the machine lock (/tmp/paperclip-test-bench.lock), for test runs that don't
// go through scripts/test.mjs: ui-new's Playwright suite (`test:e2e`).
//
//   node scripts/with-test-lock.mjs [--] <command> [args...]
//
// It waits for the lock when another run holds it, and says so; runs the command with
// PAPERCLIP_TEST_LOCK_HELD set, so a test.mjs it starts runs under the same lock; and releases the
// lock when the command exits, however this script ends (scripts/test-lock.mjs). Its exit code is
// the command's. PAPERCLIP_TEST_LOCK=<path> takes another lock file, `off` none.
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { flockAvailable, lockDecision, lockHeldByAncestor, lockHeldVar, takeLock } from "./test-lock.mjs";

const prefix = "[test-lock]";

async function main(argv) {
  const command = argv[0] === "--" ? argv.slice(1) : argv;
  const log = (line) => console.error(`${prefix} ${line}`);
  if (command.length === 0) {
    log("usage: node scripts/with-test-lock.mjs [--] <command> [args...]");
    return 2;
  }
  const controller = new AbortController();
  let child = null;
  // Ctrl-C reaches the command through the terminal's process group; SIGTERM is passed on.
  const onSignal = (signal) => {
    controller.abort();
    if (signal === "SIGTERM") child?.kill(signal);
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  const lock = lockDecision(process.env, { flockAvailable: flockAvailable(), heldByAncestor: lockHeldByAncestor });
  for (const note of lock.notes) log(note);
  for (const warning of lock.warnings) log(`warning: ${warning}`);
  const release = lock.file ? await takeLock(lock.file, { log, signal: controller.signal }) : null;
  if (lock.file && !release && controller.signal.aborted) return 130;
  const held = release ? lock.file : lock.held;
  try {
    return await new Promise((resolve) => {
      child = spawn(command[0], command.slice(1), { stdio: "inherit", env: held ? { ...process.env, [lockHeldVar]: held } : process.env });
      child.once("error", (error) => {
        log(`${command[0]}: ${error.message}`);
        resolve(127);
      });
      child.once("close", (code, signal) => resolve(code ?? (signal ? 128 + (os.constants.signals[signal] ?? 1) : 1)));
    });
  } finally {
    await release?.();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  }, (error) => {
    console.error(`${prefix} error: ${error?.stack ?? error}`);
    process.exitCode = 1;
  });
}
