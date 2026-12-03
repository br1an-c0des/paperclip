// test.yml's two gates in its changes job: the image gate ("Decide whether to build the image"),
// which changes build the Docker image, and the docs-only gate ("Decide whether to skip the
// tests", BRA-226), which pushes skip the typecheck, ui-new and core jobs. Each step's script is
// read out of test.yml and run as the workflow runs it, against a throwaway repository standing in
// for GitHub (and a stub gh for its API), so this tests the steps themselves rather than copies.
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
const docsScript = stepScript("Decide whether to skip the tests");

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
    "fork/notes.md",
  ];
  for (const file of files) write(origin, file, "v1\n");
  // The docs-only gate runs the previous tip's own copy.
  write(origin, "scripts/docs-only.mjs", readFileSync(path.join(repoRoot, "scripts", "docs-only.mjs"), "utf8"));
  git(origin, "add", "-A");
  git(origin, "commit", "-q", "-m", "main");
  return { dir, origin, main: git(origin, "rev-parse", "HEAD") };
}

function write(repo, file, content) {
  mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  writeFileSync(path.join(repo, file), content);
}

// A commit on a side branch, made from `parent`, that changes `files` (to `content`, or its label)
// and deletes `remove`.
function commitOn(origin, parent, files, label, { content, remove = [] } = {}) {
  git(origin, "checkout", "-q", "-B", `case-${label}`, parent);
  for (const file of files) write(origin, file, content ?? `${label}\n`);
  for (const file of remove) git(origin, "rm", "-q", file);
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

// ---------------------------------------------------------------------------------------------
// The docs-only gate.

const hasJq = spawnSync("jq", ["--version"]).status === 0;

// A stub gh: it logs its arguments, then answers `gh api <path> --jq <filter>` with FAKE_GH_RESPONSE
// through jq -r (as gh's --jq prints), or fails when FAKE_GH_FAIL is set.
function makeGhStub(dir) {
  const bin = path.join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(path.join(bin, "gh"), [
    "#!/bin/sh",
    'printf \'%s\\n\' "$*" >> "$FAKE_GH_LOG"',
    'if [ -n "$FAKE_GH_FAIL" ]; then echo "gh: HTTP 502" >&2; exit 1; fi',
    '[ "$1" = api ] && [ "$3" = --jq ] || { echo "stub gh: unexpected arguments: $*" >&2; exit 1; }',
    'printf \'%s\' "$FAKE_GH_RESPONSE" | jq -r "$4"',
    "",
  ].join("\n"), { mode: 0o755 });
  return bin;
}

// One workflow run as the API lists it.
function apiRun(status, conclusion = null) {
  return { status, conclusion, html_url: `https://github.com/o/r/actions/runs/${status}-${conclusion}` };
}

// Runs the docs-only step as GitHub would and returns its `docs_only` output, run-summary text and
// the stub gh's calls. `runs` is the API's workflow_runs for `before`; `ghFails` makes gh fail.
function runDocsGate({ dir, origin }, { event = "push", ref = "refs/heads/main", before, sha, runs = [], ghFails = false }) {
  const work = mkdtempSync(path.join(dir, "runner-"));
  const bin = makeGhStub(work);
  const output = path.join(work, "output");
  const summary = path.join(work, "summary");
  const ghLog = path.join(work, "gh.log");
  for (const file of [output, summary, ghLog]) writeFileSync(file, "");
  // Without BASH_ENV, whose startup file could put a real gh back ahead of the stub.
  const { BASH_ENV, ENV, ...base } = gitEnv();
  const result = spawnSync("bash", ["-c", docsScript], {
    cwd: work,
    encoding: "utf8",
    env: {
      ...base,
      PATH: `${bin}:${process.env.PATH}`,
      EVENT: event,
      REF: ref,
      BEFORE: before ?? "",
      SHA: sha,
      REPO: "o/r",
      REPO_URL: `file://${origin}`,
      GH_TOKEN: "token",
      GITHUB_OUTPUT: output,
      GITHUB_STEP_SUMMARY: summary,
      FAKE_GH_LOG: ghLog,
      FAKE_GH_RESPONSE: JSON.stringify({ total_count: runs.length, workflow_runs: runs }),
      ...(ghFails ? { FAKE_GH_FAIL: "1" } : {}),
    },
  });
  assert.equal(result.status, 0, `the gate failed: ${result.stdout}\n${result.stderr}`);
  const docsOnly = readFileSync(output, "utf8").match(/^docs_only=(\w+)$/m)?.[1];
  return { docsOnly, summary: readFileSync(summary, "utf8"), gh: readFileSync(ghLog, "utf8"), stderr: result.stderr };
}

test("docs-only gate: a docs-only push to main on a green commit skips the tests", { skip: !hasJq && "needs jq" }, (t) => {
  const repo = makeOrigin();
  t.after(() => rmSync(repo.dir, { recursive: true, force: true }));
  const sha = commitOn(repo.origin, repo.main, ["README.md", "fork/notes.md", "deploy/README.md"], "docs");
  const { docsOnly, summary, gh, stderr } = runDocsGate(repo, { before: repo.main, sha, runs: [apiRun("completed", "success")] });
  assert.equal(docsOnly, "true", `${summary}\n${stderr}`);
  assert.match(summary, /^### Tests: typecheck, ui-new and core skipped/);
  assert.match(summary, /Test run passed \(https:\/\/github\.com\/o\/r\/actions\/runs\/completed-success\)/);
  assert.match(summary, /^- `README\.md`$/m);
  assert.match(summary, /^- `fork\/notes\.md`$/m);
  // It asked for the previous tip's runs of this workflow, the newest one.
  assert.match(gh, new RegExp(`^api repos/o/r/actions/workflows/test\\.yml/runs\\?head_sha=${repo.main}&per_page=1 --jq `, "m"));
});

test("docs-only gate: a docs-only push on a commit whose run isn't green runs everything", { skip: !hasJq && "needs jq" }, (t) => {
  const repo = makeOrigin();
  t.after(() => rmSync(repo.dir, { recursive: true, force: true }));
  const sha = commitOn(repo.origin, repo.main, ["fork/notes.md"], "docs");
  const cases = [
    [[apiRun("completed", "failure")], /concluded failure/],
    [[apiRun("completed", "cancelled")], /concluded cancelled/],
    [[apiRun("completed", "skipped")], /concluded skipped/],
    [[apiRun("in_progress")], /still in_progress/],
    [[apiRun("queued")], /still queued/],
    [[], /has no Test run/],
    // Only the newest run counts, as deploy.sh picks one.
    [[apiRun("completed", "failure"), apiRun("completed", "success")], /concluded failure/],
  ];
  for (const [runs, reason] of cases) {
    const { docsOnly, summary } = runDocsGate(repo, { before: repo.main, sha, runs });
    assert.equal(docsOnly, "false", `${JSON.stringify(runs)}: ${summary}`);
    assert.match(summary, /^### Tests: run in full/);
    assert.match(summary, reason);
  }
  const failed = runDocsGate(repo, { before: repo.main, sha, ghFails: true });
  assert.equal(failed.docsOnly, "false");
  assert.match(failed.summary, /Couldn't read the previous tip's .* Test runs/);
});

test("docs-only gate: a push that isn't docs-only runs everything, without asking the API", { skip: !hasJq && "needs jq" }, (t) => {
  const repo = makeOrigin();
  t.after(() => rmSync(repo.dir, { recursive: true, force: true }));
  const green = [apiRun("completed", "success")];
  const code = commitOn(repo.origin, repo.main, ["fork/notes.md", "server/src/app.ts"], "code");
  const mixed = runDocsGate(repo, { before: repo.main, sha: code, runs: green });
  assert.equal(mixed.docsOnly, "false");
  assert.match(mixed.summary, /isn't docs-only, so they run\. not docs-only: 1 of 2 files/);
  assert.match(mixed.summary, /^- `server\/src\/app\.ts`: not Markdown$/m);
  assert.equal(mixed.gh, "");
  // Markdown that ships, and a docs file adding a line a Markdown scanner checks.
  const skill = commitOn(repo.origin, repo.main, ["skills/paperclip/SKILL.md"], "skill");
  assert.equal(runDocsGate(repo, { before: repo.main, sha: skill, runs: green }).docsOnly, "false");
  const scanned = commitOn(repo.origin, repo.main, ["fork/notes.md"], "scanned", { content: "Run `pnpm paperclipai issue get BRA-1`.\n" });
  const scannedRun = runDocsGate(repo, { before: repo.main, sha: scanned, runs: green });
  assert.equal(scannedRun.docsOnly, "false");
  assert.match(scannedRun.summary, /cli-invocation-safety\.test\.ts can fail on/);
  // More than ten files: the summary lists ten.
  const many = Array.from({ length: 12 }, (_, index) => `server/src/f${index}.ts`);
  const manyRun = runDocsGate(repo, { before: repo.main, sha: commitOn(repo.origin, repo.main, many, "many"), runs: green });
  assert.equal(manyRun.docsOnly, "false");
  assert.equal(manyRun.summary.match(/^- `/gm).length, 10);
  assert.match(manyRun.summary, /^- and 2 more$/m);
});

test("docs-only gate: only a push to main with a usable previous tip can skip", { skip: !hasJq && "needs jq" }, (t) => {
  const repo = makeOrigin();
  t.after(() => rmSync(repo.dir, { recursive: true, force: true }));
  const green = [apiRun("completed", "success")];
  const sha = commitOn(repo.origin, repo.main, ["fork/notes.md"], "docs");
  const cases = [
    [{ event: "workflow_dispatch", before: repo.main }, /A workflow_dispatch run on refs\/heads\/main runs them/],
    [{ event: "push", ref: "refs/heads/feature", before: repo.main }, /A push run on refs\/heads\/feature runs them/],
    [{ event: "pull_request", ref: "refs/pull/1/merge" }, /A pull_request run/],
    [{ before: "" }, /no previous tip/],
    [{ before: "0000000000000000000000000000000000000000" }, /no previous tip/],
    [{ before: "1234567890123456789012345678901234567890" }, /couldn't be fetched/],
  ];
  for (const [options, reason] of cases) {
    const { docsOnly, summary, gh } = runDocsGate(repo, { sha, runs: green, ...options });
    assert.equal(docsOnly, "false", `${JSON.stringify(options)}: ${summary}`);
    assert.match(summary, reason);
    assert.equal(gh, "");
  }
  // A previous tip without scripts/docs-only.mjs (or with one that fails) has nothing to judge by.
  const bare = commitOn(repo.origin, repo.main, [], "bare", { remove: ["scripts/docs-only.mjs"] });
  const onBare = commitOn(repo.origin, bare, ["fork/notes.md"], "on-bare");
  const noScript = runDocsGate(repo, { before: bare, sha: onBare, runs: green });
  assert.equal(noScript.docsOnly, "false");
  assert.match(noScript.summary, /has no scripts\/docs-only\.mjs/);
  const broken = commitOn(repo.origin, repo.main, ["scripts/docs-only.mjs"], "broken", { content: "process.exit(3);\n" });
  const onBroken = commitOn(repo.origin, broken, ["fork/notes.md"], "on-broken");
  const brokenRun = runDocsGate(repo, { before: broken, sha: onBroken, runs: green });
  assert.equal(brokenRun.docsOnly, "false");
  assert.match(brokenRun.summary, /scripts\/docs-only\.mjs failed \(exit 3\)/);
});

// The jobs the gate skips: each needs the changes job and skips on its docs_only output, and keeps
// running when the changes job fails (no implicit success()).
test("docs-only gate: typecheck, ui-new and core skip on it; the image job doesn't", () => {
  const text = readFileSync(workflow, "utf8");
  const job = (name) => {
    const start = text.indexOf(`\n  ${name}:\n`);
    assert.notEqual(start, -1, `no job ${name}`);
    const end = text.slice(start + 1).search(/\n {2}[A-Za-z][\w-]*:\n/);
    return text.slice(start, end === -1 ? undefined : start + 1 + end);
  };
  for (const name of ["typecheck", "ui-new", "core"]) {
    const body = job(name);
    assert.match(body, /\n {4}needs: changes\n/, name);
    assert.match(body, /needs\.changes\.outputs\.docs_only != 'true'/, name);
    assert.match(body, /!cancelled\(\)/, name);
    assert.match(body, /github\.event\.pull_request\.head\.repo\.full_name != github\.repository/, name);
  }
  assert.doesNotMatch(job("image"), /docs_only/);
  const changes = job("changes");
  assert.match(changes, /docs_only: \$\{\{ steps\.docs\.outputs\.docs_only \}\}/);
  assert.match(changes, /\n {6}actions: read\n/);
});
