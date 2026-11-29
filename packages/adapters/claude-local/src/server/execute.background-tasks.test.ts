import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const { runAdapterExecutionTargetProcess } = vi.hoisted(() => ({
  runAdapterExecutionTargetProcess: vi.fn(),
}));

vi.mock("./acp.js", () => ({
  createClaudeAcpExecutor: () => vi.fn(),
  resolveClaudeExecutionEngineForRun: async () => ({ engine: "cli", explicit: true }),
}));

vi.mock("@paperclipai/adapter-utils/execution-target", async () => {
  const actual = await vi.importActual<typeof import("@paperclipai/adapter-utils/execution-target")>(
    "@paperclipai/adapter-utils/execution-target",
  );
  return {
    ...actual,
    ensureAdapterExecutionTargetCommandResolvable: vi.fn(async () => undefined),
    ensureAdapterExecutionTargetRuntimeCommandInstalled: vi.fn(async () => undefined),
    resolveAdapterExecutionTargetCommandForLogs: vi.fn(async () => "claude"),
    runAdapterExecutionTargetProcess,
  };
});

import { execute } from "./execute.js";

const SESSION = "4f7f4e2a-0000-4000-8000-000000000001";
const TASK = { task_id: "bn9s5uswk", run_id: "0mx21hali-ae5cb1bb", task_type: "local_bash", description: "Run workspace typecheck, runner tests and core tests" };

// The stream-json Claude Code 2.1.332 printed in production when an agent started its checks
// with `run_in_background: true` and ended its turn to wait for them (trimmed to the fields
// that matter). Each step waits `afterMs`, then prints a line, exits, or stays alive.
type Step = { afterMs: number; line?: Record<string, unknown>; exit?: number; hang?: true };

const init = { type: "system", subtype: "init", session_id: SESSION, model: "claude-opus-5-5", claude_code_version: "2.1.332" };
const startsBackgroundChecks: Step[] = [
  { afterMs: 0, line: init },
  {
    afterMs: 0,
    line: {
      type: "assistant",
      session_id: SESSION,
      message: { id: "msg_1", content: [{ type: "tool_use", id: "toolu_013p", name: "Bash", input: { command: "corepack pnpm test", run_in_background: true } }] },
    },
  },
  { afterMs: 0, line: { type: "system", subtype: "background_tasks_changed", session_id: SESSION, tasks: [TASK] } },
  { afterMs: 0, line: { type: "system", subtype: "task_started", session_id: SESSION, ...TASK, tool_use_id: "toolu_013p", is_backgrounded: true } },
  {
    afterMs: 0,
    line: {
      type: "assistant",
      session_id: SESSION,
      message: { id: "msg_2", content: [{ type: "text", text: "Waiting for the background checks." }] },
    },
  },
  {
    afterMs: 0,
    line: { type: "result", subtype: "success", is_error: false, session_id: SESSION, result: "Waiting for the background checks.", num_turns: 23, stop_reason: "end_turn", origin: null },
  },
];

function checksFinish(afterMs: number): Step[] {
  return [
    {
      afterMs,
      line: { type: "system", subtype: "task_notification", session_id: SESSION, task_id: TASK.task_id, tool_use_id: "toolu_013p", status: "completed", summary: TASK.description },
    },
    { afterMs: 0, line: { type: "system", subtype: "background_tasks_changed", session_id: SESSION, tasks: [] } },
    { afterMs: 0, line: init },
    {
      afterMs: 50,
      line: { type: "assistant", session_id: SESSION, message: { id: "msg_3", content: [{ type: "text", text: "Checks passed." }] } },
    },
    {
      afterMs: 0,
      line: {
        type: "result", subtype: "success", is_error: false, session_id: SESSION, result: "Checks passed.", num_turns: 2, stop_reason: "end_turn",
        origin: { kind: "task-notification", producer: "session-task", runId: TASK.run_id },
      },
    },
  ];
}

let scriptDir: string;

async function fakeClaude(steps: Step[]) {
  const script = path.join(scriptDir, "fake-claude.cjs");
  await writeFile(
    script,
    [
      `const steps = ${JSON.stringify(steps)};`,
      "let i = 0;",
      "process.stdin.resume();",
      "function next() {",
      "  if (i >= steps.length) return;",
      "  const step = steps[i++];",
      "  setTimeout(() => {",
      "    if (step.line) { process.stdout.write(JSON.stringify(step.line) + '\\n'); next(); }",
      "    else if (step.exit !== undefined) process.exit(step.exit);",
      "    else setInterval(() => {}, 1000);",
      "  }, step.afterMs);",
      "}",
      "next();",
    ].join("\n"),
  );
  const actual = await vi.importActual<typeof import("@paperclipai/adapter-utils/execution-target")>(
    "@paperclipai/adapter-utils/execution-target",
  );
  runAdapterExecutionTargetProcess.mockImplementation(
    async (runId: string, target: unknown, _command: string, args: string[], options: Record<string, unknown>) => {
      if (args.includes("--version")) {
        return { exitCode: 0, signal: null, timedOut: false, stdout: "2.1.332 (Claude Code)", stderr: "", pid: 1, startedAt: new Date().toISOString() };
      }
      // The real process runner, with the scripted transcript in place of `claude`.
      return actual.runAdapterExecutionTargetProcess(
        runId,
        target as never,
        process.execPath,
        [script],
        { ...options, env: {}, inheritHostEnv: true, localProcessSandbox: null } as never,
      );
    },
  );
}

function buildContext(config: Record<string, unknown> = {}) {
  return {
    runId: "run-1",
    agent: { id: "agent-1", companyId: "company-1", name: "Claude Coder", adapterType: "claude_local", adapterConfig: {} },
    runtime: { sessionId: null, sessionParams: null, sessionDisplayId: null, taskKey: null },
    config: { engine: "cli", env: { CLAUDE_CODE_OAUTH_TOKEN: "test-token" }, terminalResultCleanupGraceMs: 50, ...config },
    context: {},
    authToken: "run-jwt-token",
    runtimeMcp: {
      getServers: () => [{ name: "paperclip", url: "http://127.0.0.1:3100/api/mcp/paperclip", token: "run-jwt-token", connectionId: "paperclip" }],
    },
    onLog: vi.fn(async () => {}),
  };
}

describe.skipIf(process.platform === "win32")("claude_local background tasks after the result", () => {
  let paperclipHome: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    paperclipHome = await mkdtemp(path.join(os.tmpdir(), "paperclip-claude-bg-tasks-"));
    scriptDir = await mkdtemp(path.join(os.tmpdir(), "paperclip-claude-bg-script-"));
    vi.stubEnv("PAPERCLIP_HOME", paperclipHome);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(paperclipHome, { recursive: true, force: true });
    await rm(scriptDir, { recursive: true, force: true });
  });

  it("lets Claude finish its background checks and the turn about them", async () => {
    await fakeClaude([...startsBackgroundChecks, ...checksFinish(500), { afterMs: 20, exit: 0 }]);

    const result = await execute(buildContext() as never);

    expect(result.exitCode).toBe(0);
    expect(result.signal).toBeNull();
    expect(result.errorMessage).toBeNull();
    expect(result.summary).toBe("Checks passed.");
    expect(result.resultJson).not.toHaveProperty("unmanagedBackgroundTask");
  });

  it("stops a background task that outlasts backgroundTaskMaxWaitSec and seals the run per its result", async () => {
    await fakeClaude([...startsBackgroundChecks, { afterMs: 0, hang: true }]);

    const result = await execute(buildContext({ backgroundTaskMaxWaitSec: 0.3, graceSec: 1 }) as never);

    expect(result.exitCode).toBe(0);
    expect(result.signal).toBeNull();
    expect(result.errorMessage).toBeNull();
    expect(result.summary).toBe("Waiting for the background checks.");
    expect(result.resultJson?.unmanagedBackgroundTask).toMatchObject({
      stopped: true,
      stopReason: "unmanaged_background_task_stopped",
      terminalResultSeen: true,
      liveBackgroundTasks: 1,
      backgroundTaskWaitExpired: true,
      processSignal: "SIGTERM",
    });
  });
});
