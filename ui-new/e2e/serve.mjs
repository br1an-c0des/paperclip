/*
 * The e2e suite's web server (playwright.config.ts's webServer): builds the app and serves it with
 * `vite preview`, or with `--dev` runs the Vite dev server, on E2E_PORT.
 *
 * It runs Vite in this one process, through Vite's API, and exits once the Playwright run that
 * started it is gone (E2E_RUNNER_PID). Playwright stops its web server when a run ends, but a run
 * that is killed outright (an agent run's timeout, say) can't, and a preview server started the
 * old way, through `pnpm exec`, could outlive it and keep the port for hours.
 */
import { build, createServer, preview } from "vite";

const port = Number(process.env.E2E_PORT);
if (!Number.isInteger(port) || port <= 0) {
  console.error(`e2e/serve.mjs: E2E_PORT must be a port number, got "${process.env.E2E_PORT ?? ""}".`);
  process.exit(2);
}
const dev = process.argv.includes("--dev");
const outDir = "e2e/.dist";
const server = { port, strictPort: true };

watchRunner(Number(process.env.E2E_RUNNER_PID));

let running;
if (dev) {
  running = await createServer({ server });
  await running.listen();
} else {
  await build({ logLevel: "error", build: { outDir, emptyOutDir: true } });
  running = await preview({ logLevel: "error", build: { outDir }, preview: server });
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => stop(0));

async function stop(code) {
  await running?.close().catch(() => {});
  process.exit(code);
}

/** Exits when the process with this id is gone. No id (a manual run) means no watch. */
function watchRunner(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  const timer = setInterval(() => {
    try {
      process.kill(pid, 0);
    } catch (error) {
      if (error?.code === "ESRCH") {
        clearInterval(timer);
        void stop(0);
      }
    }
  }, 1000);
  timer.unref();
}
