// test.yml's image gate ("Decide whether to build the image"): which changes build the Docker
// image. The step's script is read out of test.yml and run as the workflow runs it, against a
// throwaway repository standing in for GitHub, so this tests the step itself rather than a copy.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const workflow = path.join(repoRoot, ".github", "workflows", "test.yml");

// The `run: |` block of the step with this name, dedented.
function stepScript(name) {
  const lines = readFileSync(workflow, "utf8").split("\n");
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  assert.notEqual(start, -1, `no step named "${name}" in test.yml`);
  const runAt = lines.findIndex((line, i) => i > start && /^\s+run: \|$/.test(line));
  assert.notEqual(runAt, -1, `step "${name}" has no run block`);
  const runIndent = lines[runAt].search(/\S/);
  const body = [];
  for (const line of lines.slice(runAt + 1)) {
    if (line.trim() !== "" && line.search(/\S/) <= runIndent) break;
    body.push(line);
  }
  const indent = Math.min(...body.filter((line) => line.trim()).map((line) => line.search(/\S/)));
  return body.map((line) => line.slice(indent)).join("\n");
}

const script = stepScript("Decide whether to build the image");

// git with nothing from the caller's environment or config: the pre-push hook runs with GIT_DIR set.
function gitEnv() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  return {
    ...env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "test@example.com",
  };
}

function git(cwd, ...args) {
  const result = spawnSync("git", args, { cwd, env: gitEnv(), encoding: "utf8" });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

// The stand-in for GitHub: main has one commit holding every file the cases touch.
function makeOrigin() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "image-gate-"));
  const origin = path.join(dir, "origin");
  mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  git(origin, "config", "uploadpack.allowFilter", "true");
  git(origin, "config", "uploadpack.allowAnySHA1InWant", "true");
  const files = [
    "README.md",
    "Dockerfile",
    "package.json",
    "pnpm-lock.yaml",
    "server/src/app.ts",
    "deploy/Dockerfile",
    "deploy/docker-compose.yml",
    "deploy/deploy.sh",
    "deploy/README.md",
    "deploy/tests/deploy-sh.test.sh",
  ];
  for (const file of files) write(origin, file, "v1\n");
  git(origin, "add", "-A");
  git(origin, "commit", "-q", "-m", "main");
  return { dir, origin, main: git(origin, "rev-parse", "HEAD") };
}

function write(repo, file, content) {
  mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  writeFileSync(path.join(repo, file), content);
}

// A commit on a side branch, made from `parent`, that changes `files`.
function commitOn(origin, parent, files, label) {
  git(origin, "checkout", "-q", "-B", `case-${label}`, parent);
  for (const file of files) write(origin, file, `${label}\n`);
  git(origin, "add", "-A");
  git(origin, "commit", "-q", "-m", label);
  const sha = git(origin, "rev-parse", "HEAD");
  git(origin, "checkout", "-q", "main");
  return sha;
}

// Runs the step as GitHub would and returns its `image` output and run-summary text.
function runGate({ dir, origin }, { event, before = "", sha }) {
  const work = mkdtempSync(path.join(dir, "runner-"));
  const output = path.join(work, "output");
  const summary = path.join(work, "summary");
  writeFileSync(output, "");
  writeFileSync(summary, "");
  const result = spawnSync("bash", ["-c", script], {
    cwd: work,
    encoding: "utf8",
    env: {
      ...gitEnv(),
      EVENT: event,
      BEFORE: before,
      SHA: sha,
      REPO_URL: `file://${origin}`,
      GITHUB_OUTPUT: output,
      GITHUB_STEP_SUMMARY: summary,
    },
  });
  assert.equal(result.status, 0, `the gate failed: ${result.stdout}\n${result.stderr}`);
  const image = readFileSync(output, "utf8").match(/^image=(\w+)$/m)?.[1];
  return { image, summary: readFileSync(summary, "utf8") };
}

test("deploy/'s docs, tests and deploy.sh don't build the image; its Dockerfile and Compose file do", (t) => {
  const repo = makeOrigin();
  t.after(() => rmSync(repo.dir, { recursive: true, force: true }));
  const cases = [
    [["deploy/README.md"], "false"],
    [["deploy/tests/deploy-sh.test.sh"], "false"],
    [["deploy/tests/stubs/docker"], "false"],
    [["deploy/deploy.sh"], "false"],
    [["deploy/README.md", "server/src/app.ts"], "false"],
    [["deploy/Dockerfile"], "true"],
    [["deploy/docker-compose.yml"], "true"],
    [["deploy/README.md", "deploy/Dockerfile"], "true"],
    // Unchanged: the root Dockerfile, the manifests and the lockfile still build it.
    [["Dockerfile"], "true"],
    [["package.json"], "true"],
    [["pnpm-lock.yaml"], "true"],
  ];
  for (const [index, [files, expected]] of cases.entries()) {
    const sha = commitOn(repo.origin, repo.main, files, `push-${index}`);
    const { image, summary } = runGate(repo, { event: "push", before: repo.main, sha });
    assert.equal(image, expected, `a push changing ${files.join(", ")}: ${summary}`);
    if (expected === "true") assert.match(summary, /### Docker image: build/);
    else assert.match(summary, /none of them an image input/);
  }
});

// The sources of every COPY in a Dockerfile that reads the build context by name: not `COPY . .`
// and not `COPY --from=<stage>`. A directory stands for a file inside it, a glob for one match.
function namedCopies(dockerfile) {
  const sources = [];
  for (const line of readFileSync(path.join(repoRoot, dockerfile), "utf8").split("\n")) {
    const words = line.trim().split(/\s+/);
    if (words[0] !== "COPY" || words.some((word) => word.startsWith("--from="))) continue;
    const args = words.slice(1).filter((word) => !word.startsWith("--"));
    for (const source of args.slice(0, -1)) {
      if (source === ".") continue;
      const file = source.replace(/\/\.\//g, "/").replace(/\*/g, "example").replace(/\/$/, "");
      let isDir = false;
      try {
        isDir = statSync(path.join(repoRoot, file)).isDirectory();
      } catch {}
      sources.push(isDir ? `${file}/example` : file);
    }
  }
  return sources;
}

test("every path a Dockerfile copies by name builds the image", (t) => {
  const paths = [...new Set([...namedCopies("Dockerfile"), ...namedCopies("deploy/Dockerfile")])];
  // A sanity check that the parse found the Dockerfiles' COPYs at all.
  assert.ok(paths.includes("docker/tailscale.LICENSE") && paths.includes("scripts/link-plugin-dev-sdk.mjs"), paths.join(" "));
  const repo = makeOrigin();
  t.after(() => rmSync(repo.dir, { recursive: true, force: true }));
  // One push changing all of them: every changed file should count as an image input.
  const sha = commitOn(repo.origin, repo.main, paths, "named");
  const { image, summary } = runGate(repo, { event: "push", before: repo.main, sha });
  assert.equal(image, "true");
  const counted = Number(summary.match(/Image inputs among them \((\d+)\)/)?.[1]);
  if (counted === paths.length) return;
  // Some aren't counted: find which, one push each.
  const missing = paths.filter((file, index) => {
    const one = commitOn(repo.origin, repo.main, [file], `named-${index}`);
    return runGate(repo, { event: "push", before: repo.main, sha: one }).image !== "true";
  });
  assert.deepEqual(missing, [], "copied by name but not on the gate's list in test.yml");
});

test("a manual run on a branch compares with main the same way", (t) => {
  const repo = makeOrigin();
  t.after(() => rmSync(repo.dir, { recursive: true, force: true }));
  const docs = commitOn(repo.origin, repo.main, ["deploy/README.md", "deploy/tests/deploy-sh.test.sh"], "docs");
  assert.equal(runGate(repo, { event: "workflow_dispatch", sha: docs }).image, "false");
  const dockerfile = commitOn(repo.origin, docs, ["deploy/Dockerfile"], "dockerfile");
  const { image, summary } = runGate(repo, { event: "workflow_dispatch", sha: dockerfile });
  assert.equal(image, "true");
  assert.match(summary, /`deploy\/Dockerfile`/);
});
