import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { open } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import {
  runSetupTokenLogin,
  SETUP_TOKEN_LOGIN_ENV,
  SETUP_TOKEN_PROMPT_TIMEOUT_MS,
} from "@paperclipai/adapter-claude-local/server";
import { runDeviceLogin } from "@paperclipai/adapter-codex-local/server";
import { ensureCommandResolvable, resolveCommandForLogs } from "@paperclipai/adapter-utils/server-utils";
import { resolveCodexCommand, startAntigravityBrowserLogin } from "../vendor/paperclip-runner/index.js";
import { logger } from "../middleware/logger.js";

export type LocalBrowserLoginState = {
  authorizationUrl?: string;
  code?: string;
  outcome?: "success" | "failure";
  error?: string;
  submitCode?: (code: string) => void;
  abort: () => void;
};

// Node has no built-in PTY API. Python's standard-library pty module supplies
// the terminal required by both CLIs. The Docker image already includes
// python3. This bridge forwards only bytes; provider output is never logged.
const PYTHON_PTY_BRIDGE = String.raw`
import errno, os, pty, select, signal, sys
pid, master = pty.fork()
if pid == 0:
    os.execvpe(sys.argv[1], sys.argv[1:], os.environ)
def stop(_signal, _frame):
    try: os.killpg(pid, signal.SIGKILL)
    except ProcessLookupError: pass
    sys.exit(1)
signal.signal(signal.SIGTERM, stop)
while True:
    readable, _, _ = select.select([master, 0], [], [])
    if 0 in readable:
        data = os.read(0, 4096)
        if data: os.write(master, data)
        else: stop(None, None)
    if master in readable:
        try: data = os.read(master, 4096)
        except OSError as error:
            if error.errno == errno.EIO: break
            raise
        if not data: break
        os.write(1, data)
_, status = os.waitpid(pid, 0)
sys.exit(os.waitstatus_to_exitcode(status))
`;

/** Reads `claude --version`, for the error when the CLI printed no banner. Never throws. */
function readClaudeVersion(env: NodeJS.ProcessEnv): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("claude", ["--version"], { env, timeout: 5_000 }, (error, stdout) => {
      resolve(error ? null : /(\d+\.\d+\.\d+)/.exec(String(stdout))?.[1] ?? null);
    });
  });
}

/** The error a Claude sign-in shows when the CLI never printed a sign-in link Paperclip accepts. */
export function claudeNoSignInLinkError(version: string | null, timedOut: boolean, promptTimeoutMs: number) {
  const cli = version ? `Claude Code ${version}` : "Claude Code";
  const seconds = Math.max(1, Math.round(promptTimeoutMs / 1000));
  return timedOut
    ? `${cli} didn't show a sign-in link within ${seconds} second${seconds === 1 ? "" : "s"}. ` +
        "This Paperclip build may not read this Claude Code version's sign-in screen; the server log has details. Start sign-in again to retry."
    : `${cli} stopped before showing a sign-in link; the server log has details. Start sign-in again to retry.`;
}

/** Run the same browser-code login used by sandbox connections on the local host. */
export function startLocalBrowserLogin(
  provider: "anthropic" | "openai" | "google",
  home: string,
  options: { promptTimeoutMs?: number } = {},
): LocalBrowserLoginState {
  if (provider === "google") return startAntigravityBrowserLogin(home);
  const controller = new AbortController();
  const state: LocalBrowserLoginState = { abort: () => controller.abort() };
  const args = provider === "anthropic" ? ["setup-token"] : ["login", "--device-auth"];
  let child: ChildProcessWithoutNullStreams | null = null;
  let loginEnv: NodeJS.ProcessEnv | undefined;
  const driver = {
    async start(_command: string, onData: (chunk: string) => void): Promise<{ exitCode: number | null }> {
      let executable = "claude";
      if (provider === "openai") {
        const legacyPlatform = !((process.platform === "linux" || process.platform === "darwin")
          && (process.arch === "x64" || process.arch === "arm64"));
        try {
          if (legacyPlatform) {
            await ensureCommandResolvable("codex", home, process.env);
            executable = path.resolve(home, await resolveCommandForLogs("codex", home, process.env));
          } else {
            executable = resolveCodexCommand();
          }
        } catch {
          state.error = legacyPlatform
            ? "Codex browser sign-in requires the Codex CLI on this platform. Install Codex on this execution host and ensure codex is on Paperclip's PATH, then start sign-in again."
            : "Codex browser sign-in requires an installed Codex CLI. Install Codex on this execution host or restore Paperclip's runtime dependencies, then start sign-in again.";
          throw new Error("Browser login runtime unavailable");
        }
      }
      if (controller.signal.aborted) throw new Error("Local sign-in cancelled before launch");
      const env = { ...process.env,
        ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", CLAUDE_CODE_OAUTH_TOKEN: "",
        OPENAI_API_KEY: "", CODEX_API_KEY: "",
        CLAUDE_CONFIG_DIR: provider === "anthropic" ? home : process.env.CLAUDE_CONFIG_DIR,
        CODEX_HOME: provider === "openai" ? home : process.env.CODEX_HOME,
        BROWSER: "true",
        // Claude Code 2.1.332 prints a compact sign-in link by default; the full
        // one lets the parser check every query value (bug 108).
        ...(provider === "anthropic" ? SETUP_TOKEN_LOGIN_ENV : {}),
      };
      loginEnv = env;
      return new Promise((resolve, reject) => {
        child = spawn("python3", ["-u", "-c", PYTHON_PTY_BRIDGE, executable, ...args], { env, stdio: ["pipe", "pipe", "pipe"] });
        child.stdout.on("data", (bytes: Buffer) => onData(bytes.toString("utf8")));
        // Provider output may contain secrets. Never log or retain stderr.
        child.stderr.resume();
        child.once("error", () => {
          state.error = "Browser sign-in requires Python 3 and a working local terminal. Install Python 3 on this execution host, then start sign-in again.";
          reject(new Error("Browser login terminal unavailable"));
        });
        child.once("close", (exitCode) => resolve({ exitCode }));
      });
    },
    write(input: string) { child?.stdin.write(input); },
    stop() { child?.kill("SIGTERM"); },
    async dispose() { child?.kill("SIGTERM"); },
    async readFile(file: string) { const { readLocalAiCredentialFile } = await import("./local-ai-credential-file.js"); return Buffer.from(await readLocalAiCredentialFile(file)); },
  };
  if (provider === "anthropic") {
    let deliverCode: ((code: string) => void) | undefined;
    const codeReady = new Promise<string>((resolve) => { deliverCode = resolve; });
    state.submitCode = (code) => { deliverCode?.(code); deliverCode = undefined; };
    const promptTimeoutMs = options.promptTimeoutMs ?? SETUP_TOKEN_PROMPT_TIMEOUT_MS;
    void runSetupTokenLogin(driver, {
      timeoutMs: 300_000, signal: controller.signal, promptTimeoutMs,
      // Fixed status lines. When no sign-in link appears, the runner reports the
      // CLI version and a redacted output tail (no URL query, code or token), so
      // the next change to the CLI's sign-in screen shows in the log (bug 108).
      log: (line) => logger.debug({ provider: "anthropic" }, line),
      onNoPrompt: (diagnostic) => logger.warn({ provider: "anthropic", ...diagnostic },
        `Claude sign-in: Claude Code ${diagnostic.cliVersion ?? "(version unknown)"} showed no sign-in link Paperclip could read`),
      onPrompt: (prompt) => { state.authorizationUrl = prompt.url; },
      provideCode: (signal) => new Promise<string>((resolve, reject) => {
        const abort = () => reject(new Error("Local sign-in cancelled"));
        if (signal.aborted) { abort(); return; }
        signal.addEventListener("abort", abort, { once: true });
        codeReady.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
      }),
      onCredential: async (bytes) => {
        const file = await open(path.join(home, ".credentials.json"),
          constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
        try {
          await file.writeFile(JSON.stringify({ claudeAiOauth: { accessToken: bytes.toString("utf8") } }));
        } finally {
          await file.close();
        }
      },
    }).then(async (result) => {
      if (result.outcome !== "success" && !result.promptSurfaced && result.outcome !== "cancelled" && !state.error) {
        const version = result.cliVersion ?? (loginEnv ? await readClaudeVersion(loginEnv) : null);
        state.error = claudeNoSignInLinkError(version, result.promptTimedOut, promptTimeoutMs);
      }
      state.outcome = result.outcome === "success" ? "success" : "failure";
    })
      .catch(() => { state.outcome = "failure"; });
  } else {
    void runDeviceLogin(driver, {
      timeoutMs: 300_000, signal: controller.signal,
      onPrompt: (prompt) => { state.authorizationUrl = prompt.url; state.code = prompt.code; },
    }).then((result) => { state.outcome = result.outcome === "success" ? "success" : "failure"; })
      .catch(() => { state.outcome = "failure"; });
  }
  return state;
}
