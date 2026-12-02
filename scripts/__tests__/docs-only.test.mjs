import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  docsOnlyProblems,
  isDocsOnly,
  isDocsOnlyPath,
  isMarkdown,
  main,
  markdownPathsNamedBy,
  markdownScanners,
  parseAddedLines,
  parseCliArgs,
  readByCoreTests,
} from "../docs-only.mjs";
import { isCoreFile, loadTiers } from "../test.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

test("isMarkdown matches .md files only", () => {
  assert.ok(isMarkdown("README.md"));
  assert.ok(isMarkdown("fork/NOTES.MD"));
  assert.ok(!isMarkdown("docs/page.mdx"));
  assert.ok(!isMarkdown("scripts/md.mjs"));
});

test("isDocsOnlyPath: Markdown in the prose locations only", () => {
  for (const file of ["README.md", "CLAUDE.md", "FORK.md", "fork/green-push.md", "fork/test-suite-audit/results-ci.md",
    "doc/test-infrastructure.md", "doc/plans/x.md", "docs/agents-runtime.md", "ui-new/docs/build-plan.md",
    "deploy/README.md", ".claude/skills/upstream-watch/SKILL.md"]) {
    assert.ok(isDocsOnlyPath(file), file);
  }
  for (const file of ["skills/paperclip/SKILL.md", "packages/shared/src/telemetry/README.md",
    "packages/skills-catalog/catalog/bundled/x/SKILL.md", "server/src/onboarding-assets/ceo/AGENTS.md", "cli/README.md",
    "maps/README.md", "releases/v1.md", "ui-new/README.md", "deploy/nested/notes.md", "tests/runner-e2e/README.md",
    "docs/page.mdx", "fork/notes.txt", "scripts/test.mjs", "fork/upstream-watch.json"]) {
    assert.ok(!isDocsOnlyPath(file), file);
  }
  // Markdown a core test reads, though it sits in a prose directory.
  for (const file of readByCoreTests.keys()) assert.ok(!isDocsOnlyPath(file), file);
  assert.ok(!isDocsOnlyPath("doc/CLI.md"));
});

test("isDocsOnly needs at least one file, all of them docs-only", () => {
  assert.ok(isDocsOnly(["README.md", "fork/a.md"]));
  assert.ok(!isDocsOnly(["README.md", "scripts/test.mjs"]));
  assert.ok(!isDocsOnly([]));
});

test("docsOnlyProblems names each file that isn't docs-only, with why", () => {
  assert.deepEqual(docsOnlyProblems(["fork/a.md"]), []);
  assert.deepEqual(docsOnlyProblems(["fork/a.md", "scripts/x.mjs", "skills/p/SKILL.md", "doc/CLI.md"]).map(({ file, reason }) => [file, reason.split(":")[0]]), [
    ["scripts/x.mjs", "not Markdown"],
    ["skills/p/SKILL.md", "Markdown outside the prose locations"],
    ["doc/CLI.md", "a core test reads it"],
  ]);
});

test("docsOnlyProblems: an added line a Markdown scanner checks keeps docs out", () => {
  const added = { "fork/a.md": ["plain prose"], "doc/b.md": ["Run `pnpm paperclipai issue get BRA-1`.", "more"] };
  const problems = docsOnlyProblems(["fork/a.md", "doc/b.md"], (file) => added[file] ?? []);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].file, "doc/b.md");
  assert.match(problems[0].reason, /cli-invocation-safety\.test\.ts can fail on .*pnpm paperclipai issue get BRA-1/);
  // Added lines aren't read when a path already rules the change out.
  assert.deepEqual(docsOnlyProblems(["scripts/x.mjs", "fork/a.md"], () => assert.fail("read added lines")).map((p) => p.file), ["scripts/x.mjs"]);
});

test("parseAddedLines reads a -U0 diff's added lines by file, headers and deletions left out", () => {
  const diff = [
    "diff --git a/fork/a.md b/fork/a.md",
    "index 1..2 100644",
    "--- a/fork/a.md",
    "+++ b/fork/a.md",
    "@@ -1 +1,2 @@",
    "-old",
    "+new line",
    "+++ looks like a header but is content",
    "diff --git a/doc/gone.md b/doc/gone.md",
    "deleted file mode 100644",
    "--- a/doc/gone.md",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-bye",
  ].join("\n");
  assert.deepEqual([...parseAddedLines(diff)], [["fork/a.md", ["new line", "++ looks like a header but is content"]]]);
});

test("markdownPathsNamedBy resolves repo-relative, test-relative and repo-root literals", () => {
  const tracked = new Set(["doc/CLI.md", "skills/paperclip/SKILL.md", "server/src/onboarding-assets/ceo/AGENTS.md",
    "packages/shared/src/telemetry/README.md", "README.md", "CLAUDE.md"]);
  const named = (file, source) => markdownPathsNamedBy(file, source, tracked);
  assert.deepEqual(named("server/src/__tests__/x.test.ts", 'read("doc/CLI.md")'), ["doc/CLI.md"]);
  assert.deepEqual(named("server/src/__tests__/x.test.ts", 'new URL("../../../skills/paperclip/SKILL.md", import.meta.url)'),
    ["skills/paperclip/SKILL.md"]);
  assert.deepEqual(named("server/src/__tests__/x.test.ts", 'path.resolve(here, "../onboarding-assets/ceo/AGENTS.md")'),
    ["server/src/onboarding-assets/ceo/AGENTS.md"]);
  assert.deepEqual(named("packages/shared/src/telemetry/r.test.ts", 'new URL("./README.md", import.meta.url)'),
    ["packages/shared/src/telemetry/README.md"]);
  assert.deepEqual(named("server/src/__tests__/x.test.ts", 'readFileSync(path.join(repoRoot, "CLAUDE.md"))'), ["CLAUDE.md"]);
  // A bare name off the repo root, an absolute path, a URL, a template and an untracked file don't count.
  assert.deepEqual(named("server/src/__tests__/x.test.ts", [
    'writeFileSync(path.join(dir, "README.md"), "x")', '"/tmp/run/AGENTS.md"', '"https://example.com/CLAUDE.md"',
    "`${root}/doc/CLI.md`", '"doc/E.md"',
  ].join("\n")), []);
});

test("parseCliArgs: --base and one ref, main and HEAD by default", () => {
  assert.deepEqual(parseCliArgs([]), { base: "main", ref: "HEAD" });
  assert.deepEqual(parseCliArgs(["--base", "origin/main", "feat"]), { base: "origin/main", ref: "feat" });
  assert.deepEqual(parseCliArgs(["--base=x"]), { base: "x", ref: "HEAD" });
  assert.throws(() => parseCliArgs(["a", "b"]), /at most one ref/);
  assert.throws(() => parseCliArgs(["--nope"]), /unknown option/);
  assert.throws(() => parseCliArgs(["--base"]), /needs a ref/);
});

test("parseCliArgs: --since <commit>, not with --base", () => {
  assert.deepEqual(parseCliArgs(["--since", "abc", "def"]), { base: "main", ref: "def", since: "abc" });
  assert.deepEqual(parseCliArgs(["--since=abc"]), { base: "main", ref: "HEAD", since: "abc" });
  assert.throws(() => parseCliArgs(["--since"]), /needs a commit/);
  assert.throws(() => parseCliArgs(["--base", "main", "--since", "abc"]), /not both/);
});

function makeRepo() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "docs-only-"));
  const run = (args) => {
    const result = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  run(["init", "--quiet", "-b", "main"]);
  run(["config", "user.email", "test@example.invalid"]);
  run(["config", "user.name", "Test"]);
  const commit = (file, text) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
    run(["add", "."]);
    run(["commit", "--quiet", "-m", `change ${file}`]);
  };
  commit("app.ts", "export const a = 1;\n");
  return { dir, run, commit, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

function cli(dir, argv) {
  const out = [];
  const err = [];
  const code = main(argv, { cwd: dir, out: (line) => out.push(line), err: (line) => err.push(line) });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("CLI: a docs-only branch exits 0 and lists its files", () => {
  const repo = makeRepo();
  try {
    repo.run(["switch", "--quiet", "-c", "docs"]);
    repo.commit("fork/notes.md", "notes\n");
    repo.commit("README.md", "readme\n");
    // A commit on main after the branch point doesn't count: the change is since the merge base.
    repo.run(["switch", "--quiet", "main"]);
    repo.commit("app.ts", "export const a = 2;\n");
    const result = cli(repo.dir, ["--base", "main", "docs"]);
    assert.equal(result.code, 0, result.out + result.err);
    assert.match(result.out, /^docs-only: 2 files changed in docs since main/);
    assert.match(result.out, /\n {2}README\.md\n {2}fork\/notes\.md$/);
  } finally {
    repo.cleanup();
  }
});

test("CLI: a branch that isn't docs-only exits 1 and lists the files that aren't, with why", () => {
  const repo = makeRepo();
  try {
    repo.run(["switch", "--quiet", "-c", "mixed"]);
    repo.commit("fork/notes.md", "notes\n");
    repo.commit("skills/p/SKILL.md", "skill\n");
    repo.commit("app.ts", "export const a = 3;\n");
    const result = cli(repo.dir, ["mixed"]);
    assert.equal(result.code, 1);
    assert.match(result.out, /^not docs-only: 2 of 3 files changed in mixed since main .* aren't docs:/);
    assert.match(result.out, / {2}app\.ts: not Markdown/);
    assert.match(result.out, / {2}skills\/p\/SKILL\.md: Markdown outside the prose locations/);
    assert.doesNotMatch(result.out, /fork\/notes\.md/);
  } finally {
    repo.cleanup();
  }
});

test("CLI: a docs change adding a `pnpm paperclipai` line, an empty change and a bad ref aren't docs-only", () => {
  const repo = makeRepo();
  try {
    repo.run(["switch", "--quiet", "-c", "cmd"]);
    assert.equal(cli(repo.dir, []).code, 1, "an empty change");
    repo.commit("doc/how.md", "Run `pnpm paperclipai issue get BRA-1`.\n");
    const result = cli(repo.dir, []);
    assert.equal(result.code, 1);
    assert.match(result.out, /doc\/how\.md: adds a line server\/src\/__tests__\/cli-invocation-safety\.test\.ts can fail on/);
    assert.equal(cli(repo.dir, ["no-such-ref"]).code, 2);
  } finally {
    repo.cleanup();
  }
});

test("CLI: --since compares with that commit directly, with no merge base", () => {
  const repo = makeRepo();
  try {
    const first = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repo.dir, encoding: "utf8" }).stdout.trim();
    repo.commit("app.ts", "export const a = 2;\n");
    const code = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repo.dir, encoding: "utf8" }).stdout.trim();
    repo.commit("fork/notes.md", "notes\n");
    // On main itself: the merge base with main is HEAD, so --base finds nothing; --since sees the commits.
    assert.equal(cli(repo.dir, []).code, 1);
    const docs = cli(repo.dir, ["--since", code]);
    assert.equal(docs.code, 0, docs.out + docs.err);
    assert.match(docs.out, new RegExp(`^docs-only: 1 file changed in HEAD since ${code.slice(0, 10)}, `));
    const both = cli(repo.dir, ["--since", first]);
    assert.equal(both.code, 1);
    assert.match(both.out, / {2}app\.ts: not Markdown/);
    assert.equal(cli(repo.dir, ["--since", "no-such-commit"]).code, 2);
  } finally {
    repo.cleanup();
  }
});

test("CLI: runs as a script", () => {
  const repo = makeRepo();
  try {
    repo.run(["switch", "--quiet", "-c", "docs"]);
    repo.commit("CHANGES.md", "x\n");
    const result = spawnSync(process.execPath, [path.join(repoRoot, "scripts", "docs-only.mjs"), "--base", "main", "docs"],
      { cwd: repo.dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^docs-only: 1 file changed/);
  } finally {
    repo.cleanup();
  }
});

// The guard. It lists the core tier (vitest list, as scripts/test.mjs does, then the tiers) and
// fails when a core test names a tracked Markdown file this module calls docs-only: add that file
// to readByCoreTests, with the test. It's markdownPathsNamedBy's heuristic, so it misses a path a
// test builds from pieces or a template, and Markdown a test finds by walking directories. A test
// that reads every Markdown file goes in markdownScanners, with the added lines it can fail on.
test("guard: no core test names a Markdown file the docs-only rule lets through", { timeout: 180_000 }, (t) => {
  const vitest = path.join(repoRoot, "node_modules", "vitest", "vitest.mjs");
  const dir = mkdtempSync(path.join(os.tmpdir(), "docs-only-guard-"));
  try {
    const out = path.join(dir, "inventory.json");
    const listed = spawnSync(process.execPath, [vitest, "list", "--filesOnly", `--json=${out}`, "--exclude", "**/dist/**"],
      { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    assert.equal(listed.status, 0, `vitest list failed (run corepack pnpm install first): ${listed.stderr || listed.stdout}`);
    const tiers = loadTiers();
    const inventory = JSON.parse(readFileSync(out, "utf8"))
      .map((entry) => path.relative(repoRoot, entry.file).split(path.sep).join("/"));
    const core = [...new Set(inventory)].filter((file) => isCoreFile(file, tiers)).sort();
    assert.ok(core.length > 100, `expected the core tier's files, got ${core.length}`);

    const tracked = new Set(spawnSync("git", ["ls-files", "-z", "*.md", "*.MD"], { cwd: repoRoot, encoding: "utf8" })
      .stdout.split("\0").filter(Boolean));
    const leaks = [];
    for (const file of core) {
      const source = readFileSync(path.join(repoRoot, file), "utf8");
      for (const named of markdownPathsNamedBy(file, source, tracked)) {
        if (isDocsOnlyPath(named)) leaks.push(`${file} names ${named}`);
      }
    }
    assert.deepEqual(leaks, [], "Core tests name Markdown that scripts/docs-only.mjs calls docs-only; add each file "
      + "to readByCoreTests there, with the test that reads it:\n" + leaks.join("\n"));

    // Each Markdown scanner and each readByCoreTests entry still points at a core test.
    for (const scanner of markdownScanners) assert.ok(core.includes(scanner.file), `markdownScanners: ${scanner.file} isn't a core test`);
    for (const [file, reason] of readByCoreTests) {
      const test = reason.split(" ")[0];
      assert.ok(core.includes(test), `readByCoreTests ${file}: ${test} isn't a core test`);
    }
    t.diagnostic(`${core.length} core test files checked`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
