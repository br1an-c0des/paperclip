import { execFileSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

/*
 * The ui-new smoke suite (e2e/, see ui-new/README.md). Playwright starts the app itself
 * (e2e/serve.mjs), on a free port picked for each run, so runs in two checkouts don't collide;
 * E2E_PORT picks the port instead.
 *
 * - Mocked (default): every `/api` request is answered by e2e/fixtures, so no Paperclip server is
 *   needed, and the app's `/api` proxy points at a closed port so nothing can leak to one.
 * - Live (`E2E_LIVE=1`): only e2e/live.spec.ts runs, reading from the server on :3100 (or
 *   PAPERCLIP_API_URL) through the proxy; every write is still answered by the fake API.
 *
 * The app is a production build served by `vite preview` (about 15 s to build, then each page loads
 * in well under a second). `E2E_DEV=1` runs against the Vite dev server instead: no build, but
 * every page load compiles modules on demand, which makes the suite several times slower.
 * `E2E_REUSE_SERVER=1` uses whatever already listens on E2E_PORT, or :5184 without it (mind its
 * proxy target).
 *
 * `@playwright/test` comes from the workspace root's devDependencies; the browser is the Chromium
 * headless shell in ~/.cache/ms-playwright.
 */

const REUSE = process.env.E2E_REUSE_SERVER === "1";
// This file is read again in each worker. The first read, in the runner, settles the port and the
// runner's process id in the environment, which the workers inherit, so they all agree.
process.env.E2E_PORT ??= REUSE ? "5184" : freePort();
process.env.E2E_RUNNER_PID ??= String(process.pid);
const PORT = Number(process.env.E2E_PORT);
const LIVE = process.env.E2E_LIVE === "1";
const DEV = process.env.E2E_DEV === "1";
const apiTarget = LIVE ? (process.env.PAPERCLIP_API_URL ?? "http://localhost:3100") : "http://127.0.0.1:9";

/** PAPERCLIP_TEST_MAX_WORKERS as a positive integer, or Infinity when unset. */
function maxTestWorkers(): number {
  const value = Number(process.env.PAPERCLIP_TEST_MAX_WORKERS);
  return Number.isInteger(value) && value > 0 ? value : Infinity;
}

/** A port nothing listens on now. Synchronous, since the config is; a child process asks the OS. */
function freePort(): string {
  const script = "const s=require('node:net').createServer();s.listen(0,'127.0.0.1',()=>{process.stdout.write(String(s.address().port));s.close()})";
  return execFileSync(process.execPath, ["-e", script], { encoding: "utf8" }).trim();
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: LIVE ? "live.spec.ts" : "**/*.spec.ts",
  testIgnore: LIVE ? [] : ["**/live.spec.ts"],
  // The dev server compiles each module on first request; warm it once before the workers start.
  globalSetup: DEV && !LIVE ? "./e2e/global-setup.ts" : undefined,
  fullyParallel: true,
  // PAPERCLIP_TEST_MAX_WORKERS caps the workers, as it does for scripts/test.mjs (2 in agent runs on
  // server1). `test:e2e` runs under the machine lock (scripts/with-test-lock.mjs).
  workers: Math.min(process.env.CI ? 2 : 4, maxTestWorkers()),
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: DEV ? 60_000 : 30_000,
  expect: { timeout: DEV ? 15_000 : 7_500 },
  reporter: process.env.CI ? "list" : [["list"], ["html", { open: "never", outputFolder: "e2e/.report" }]],
  outputDir: "e2e/.results",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // A service worker would answer requests before page.route sees them.
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-US",
    timezoneId: "UTC",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } },
    {
      name: "phone",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: `node e2e/serve.mjs${DEV ? " --dev" : ""}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: REUSE,
    timeout: 120_000,
    env: { PAPERCLIP_API_URL: apiTarget, E2E_PORT: String(PORT), E2E_RUNNER_PID: process.env.E2E_RUNNER_PID },
    stdout: "ignore",
    stderr: "pipe",
  },
});
