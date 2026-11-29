import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  runChildProcess,
  type TerminalResultTurnState,
  UNMANAGED_BACKGROUND_TASK_STOP_REASON,
} from "./server-utils.js";

// A child that prints a scripted stdout transcript. Each step waits `afterMs`
// after the previous one, then prints a JSON line, exits, or stays alive.
type Step =
  | { afterMs: number; line: Record<string, unknown> }
  | { afterMs: number; exit: number }
  | { afterMs: number; hang: true };

function transcriptScript(steps: Step[]) {
  return [
    `const steps = ${JSON.stringify(steps)};`,
    "let i = 0;",
    "function next() {",
    "  if (i >= steps.length) return;",
    "  const step = steps[i++];",
    "  setTimeout(() => {",
    "    if ('line' in step) { process.stdout.write(JSON.stringify(step.line) + '\\n'); next(); }",
    "    else if ('exit' in step) process.exit(step.exit);",
    "    else setInterval(() => {}, 1000);",
    "  }, step.afterMs);",
    "}",
    "next();",
  ].join("\n");
}

// A minimal line tracker in the shape adapters provide: a `result` ends a
// turn, any other non-task event starts one, and `tasks` lines carry the live
// background set.
function createTracker() {
  let awaiting = false;
  let live = 0;
  return (line: string): TerminalResultTurnState => {
    let event: Record<string, unknown> | null = null;
    try {
      event = JSON.parse(line) as Record<string, unknown>;
    } catch {
      event = null;
    }
    if (event?.type === "result") awaiting = true;
    else if (event?.type === "turn") awaiting = false;
    else if (event?.type === "tasks") live = Number(event.live ?? 0);
    return { terminalResultSeen: awaiting, liveBackgroundTasks: live };
  };
}

const RESULT = { type: "result", result: "done" };

async function run(steps: Step[], opts: { graceMs?: number; maxWaitMs?: number; timeoutSec?: number } = {}) {
  const started = Date.now();
  const result = await runChildProcess(randomUUID(), process.execPath, ["-e", transcriptScript(steps)], {
    cwd: process.cwd(),
    env: {},
    timeoutSec: opts.timeoutSec ?? 0,
    graceSec: 1,
    onLog: async () => {},
    terminalResultCleanup: {
      graceMs: opts.graceMs ?? 50,
      hasTerminalResult: ({ stdout }) => stdout.includes('"type":"result"'),
      observeStdoutLine: createTracker(),
      ...(opts.maxWaitMs !== undefined ? { backgroundTaskMaxWaitMs: opts.maxWaitMs } : {}),
    },
  });
  return { result, elapsedMs: Date.now() - started };
}

describe.skipIf(process.platform === "win32")("runChildProcess terminal cleanup with background tasks", () => {
  it("waits for live background tasks after a result and lets the process exit on its own", async () => {
    const { result } = await run([
      { afterMs: 0, line: { type: "tasks", live: 1 } },
      { afterMs: 0, line: RESULT },
      // Well past the 50 ms grace: the old cleanup would have stopped the run here.
      { afterMs: 400, line: { type: "tasks", live: 0 } },
      { afterMs: 0, line: { type: "turn" } },
      { afterMs: 100, line: { type: "result", result: "follow-up" } },
      { afterMs: 10, exit: 0 },
    ]);

    expect(result.exitCode).toBe(0);
    expect(result.signal).toBeNull();
    expect(result.terminalResultCleanup).toBeNull();
    expect(result.stdout).toContain("follow-up");
  });

  it("stops leftover work once the background tasks have ended", async () => {
    const { result, elapsedMs } = await run([
      { afterMs: 0, line: { type: "tasks", live: 1 } },
      { afterMs: 0, line: RESULT },
      { afterMs: 300, line: { type: "tasks", live: 0 } },
      { afterMs: 0, hang: true },
    ]);

    expect(elapsedMs).toBeGreaterThanOrEqual(300);
    expect(result.signal).toBe("SIGTERM");
    expect(result.terminalResultCleanup).toMatchObject({
      stopped: true,
      stopReason: UNMANAGED_BACKGROUND_TASK_STOP_REASON,
      terminalResultSeen: true,
      liveBackgroundTasks: 0,
      backgroundTaskWaitExpired: false,
    });
  });

  it("does not stop a turn that starts after a result", async () => {
    const { result } = await run(
      [
        // A resumed session can report an orphaned task first, as its own result.
        { afterMs: 0, line: RESULT },
        { afterMs: 10, line: { type: "turn" } },
        { afterMs: 400, line: { type: "result", result: "real turn" } },
        { afterMs: 10, exit: 0 },
      ],
      { graceMs: 100 },
    );

    expect(result.exitCode).toBe(0);
    expect(result.terminalResultCleanup).toBeNull();
    expect(result.stdout).toContain("real turn");
  });

  it("waits again when a background task starts after a result", async () => {
    const { result } = await run(
      [
        { afterMs: 0, line: RESULT },
        { afterMs: 10, line: { type: "tasks", live: 1 } },
        { afterMs: 300, line: { type: "tasks", live: 0 } },
        { afterMs: 0, line: { type: "result", result: "after task" } },
        { afterMs: 10, exit: 0 },
      ],
      { graceMs: 100 },
    );

    expect(result.exitCode).toBe(0);
    expect(result.terminalResultCleanup).toBeNull();
  });

  it("stops the run when background tasks outlast the wait cap", async () => {
    const { result, elapsedMs } = await run(
      [
        { afterMs: 0, line: { type: "tasks", live: 1 } },
        { afterMs: 0, line: RESULT },
        { afterMs: 0, hang: true },
      ],
      { maxWaitMs: 300 },
    );

    expect(elapsedMs).toBeGreaterThanOrEqual(300);
    expect(result.timedOut).toBe(false);
    expect(result.signal).toBe("SIGTERM");
    expect(result.terminalResultCleanup).toMatchObject({
      stopped: true,
      terminalResultSeen: true,
      liveBackgroundTasks: 1,
      backgroundTaskWaitExpired: true,
    });
  });

  it("keeps the old prompt cleanup when the wait cap is zero", async () => {
    const { result, elapsedMs } = await run(
      [
        { afterMs: 0, line: { type: "tasks", live: 1 } },
        { afterMs: 0, line: RESULT },
        { afterMs: 0, hang: true },
      ],
      { maxWaitMs: 0 },
    );

    expect(elapsedMs).toBeLessThan(1_500);
    expect(result.terminalResultCleanup).toMatchObject({ liveBackgroundTasks: 1, backgroundTaskWaitExpired: true });
  });

  it("still applies the run timeout while waiting on background tasks", async () => {
    const { result } = await run(
      [
        { afterMs: 0, line: { type: "tasks", live: 1 } },
        { afterMs: 0, line: RESULT },
        { afterMs: 0, hang: true },
      ],
      { maxWaitMs: 60_000, timeoutSec: 1 },
    );

    expect(result.timedOut).toBe(true);
    expect(result.terminalResultCleanup).toBeNull();
  });

  it("tracks lines split across output chunks", async () => {
    // One line written in two pieces must still be seen as one event.
    const script = [
      "process.stdout.write('{\"type\":\"tasks\",\"live\":1}\\n{\"type\":\"res');",
      "setTimeout(() => process.stdout.write('ult\"}\\n'), 50);",
      "setTimeout(() => process.stdout.write('{\"type\":\"tasks\",\"live\":0}\\n'), 400);",
      "setInterval(() => {}, 1000);",
    ].join("\n");
    const started = Date.now();
    const result = await runChildProcess(randomUUID(), process.execPath, ["-e", script], {
      cwd: process.cwd(),
      env: {},
      timeoutSec: 0,
      graceSec: 1,
      onLog: async () => {},
      terminalResultCleanup: {
        graceMs: 50,
        hasTerminalResult: () => false,
        observeStdoutLine: createTracker(),
      },
    });

    expect(Date.now() - started).toBeGreaterThanOrEqual(400);
    expect(result.terminalResultCleanup).toMatchObject({ terminalResultSeen: true, liveBackgroundTasks: 0 });
  });
});
