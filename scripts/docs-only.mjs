#!/usr/bin/env node
// What counts as a docs-only change: the one definition the pre-push hook (scripts/pre-push.mjs),
// test:quick's selection (scripts/test.mjs, selectChangedTests) and the merge gate (CLAUDE.md,
// Tests, "Before merging into main") share (BRA-225).
//
// A change is docs-only when every file it touches is Markdown in a prose location and no added
// line trips a Markdown scanner (below). Such a change can't break a core test or what an agent
// gets at runtime, so it needs no typecheck, no test:quick and no Test run on GitHub before it
// merges. The push to main still gets its own Test run.
//
// Prose locations: repo-root *.md, deploy/*.md, and *.md anywhere under fork/, doc/, docs/,
// ui-new/docs/ and .claude/skills/. Everything else isn't docs-only: code, and Markdown that ships
// or is read by something, such as skills/, packages/ (the skills catalog, READMEs a test reads),
// server/ (onboarding assets), cli/, maps/ and releases/.
//
// Not docs-only even there (`readByCoreTests`): Markdown a core test names. The guard test
// (scripts/__tests__/docs-only.test.mjs) lists the core tier and fails when a core test names a
// tracked .md file this module calls docs-only; add the file here with the test that names it.
//
// Markdown scanners (`markdownScanners`): core tests that read every Markdown file in the repo, so
// no path rule can keep them out. Each has a pattern for the added lines it can fail on; a
// docs-only-by-path change that adds such a line isn't docs-only. test:quick selects these tests
// for any Markdown change.
//
// CLI: node scripts/docs-only.mjs [--base <ref> | --since <commit>] [<ref>]
//   Compares <ref> (default HEAD) with its merge base with --base (default main), committed changes
//   only. --since compares it with <commit> directly instead (git diff <commit> <ref>, no merge
//   base): test.yml's docs-only gate uses it for a push to main, with the branch's previous tip in
//   a shallow fetch that has no history to find a merge base in. Exits 0 and lists the files when
//   the change is docs-only; exits 1 and lists the files that aren't, with the reason, when it
//   isn't (an empty change isn't docs-only); exits 2 on a usage or git error.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Directories whose Markdown, at any depth, is prose. */
export const proseDirectories = ["fork/", "doc/", "docs/", "ui-new/docs/", ".claude/skills/"];

/** Markdown in a prose location that a core test names, with the test. Never docs-only. */
export const readByCoreTests = new Map([
  ["doc/CLI.md", "server/src/__tests__/cli-invocation-safety.test.ts reads its offline-use section"],
  ["doc/DATABASE.md", "packages/db/src/migration-compatibility.test.ts names it in an expected message"],
]);

/** Core tests that read every Markdown file in the repo, and the added lines each can fail on. */
export const markdownScanners = [
  {
    file: "server/src/__tests__/cli-invocation-safety.test.ts",
    pattern: /paperclipai/i,
    reason: "checks every `pnpm paperclipai` command in the repo's Markdown against an allowlist",
  },
];

export function isMarkdown(file) {
  return /\.md$/i.test(file);
}

/** Whether a repo-relative path is Markdown in a prose location (the paths half of the rule). */
export function isDocsOnlyPath(file) {
  if (!isMarkdown(file) || readByCoreTests.has(file)) return false;
  if (!file.includes("/")) return true;
  if (/^deploy\/[^/]+$/.test(file)) return true;
  return proseDirectories.some((dir) => file.startsWith(dir));
}

/** Whether every one of a non-empty list of paths is docs-only by path. */
export function isDocsOnly(files) {
  return files.length > 0 && files.every(isDocsOnlyPath);
}

/** Why a file isn't docs-only by path, or null when it is. */
export function whyNotDocsOnlyPath(file) {
  if (isDocsOnlyPath(file)) return null;
  const readBy = readByCoreTests.get(file);
  if (readBy) return `a core test reads it: ${readBy}`;
  return isMarkdown(file) ? "Markdown outside the prose locations" : "not Markdown";
}

/**
 * The files that keep a change from being docs-only, as `{ file, reason }`: each file that isn't
 * docs-only by path, then each docs-only file with an added line a Markdown scanner can fail on.
 * `addedLines(file)` returns the lines the change adds to a file (only asked for docs-only files,
 * and only when every file is docs-only by path). Empty means docs-only, when `files` isn't empty.
 */
export function docsOnlyProblems(files, addedLines = () => []) {
  const problems = [];
  for (const file of files) {
    const reason = whyNotDocsOnlyPath(file);
    if (reason) problems.push({ file, reason });
  }
  if (problems.length > 0) return problems;
  for (const file of files) {
    for (const scanner of markdownScanners) {
      const line = addedLines(file).find((text) => scanner.pattern.test(text));
      if (line !== undefined) {
        problems.push({ file, reason: `adds a line ${scanner.file} can fail on (it ${scanner.reason}): ${line.trim().slice(0, 100)}` });
        break;
      }
    }
  }
  return problems;
}

/** The lines a unified diff (`git diff -U0`) adds, by repo-relative file. */
export function parseAddedLines(diff) {
  const byFile = new Map();
  let current = null;
  let inHeader = false;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      current = null;
      inHeader = true;
    } else if (inHeader && line.startsWith("+++ ")) {
      const target = line.slice(4).trim();
      current = target === "/dev/null" ? null : target.replace(/^b\//, "");
      if (current && !byFile.has(current)) byFile.set(current, []);
    } else if (line.startsWith("@@")) {
      inHeader = false;
    } else if (!inHeader && current && line.startsWith("+")) {
      byFile.get(current).push(line.slice(1));
    }
  }
  return byFile;
}

/**
 * The repo-relative Markdown paths a test file's source names, for the guard test and test:quick's
 * selection. A heuristic over string literals ending in .md:
 *   - `./x.md` and `../x.md` resolve against the test file's directory;
 *   - `a/b.md` counts both as repo-relative and as relative to the test file's directory;
 *   - a bare `x.md` counts as next to the test file, and as at the repo root when its line mentions
 *     the repo root (`repoRoot`, `REPO_ROOT`).
 * It misses a path built from pieces (`path.join(root, "doc", "CLI.md")`), one held in a template
 * with `${…}`, and files a test finds by walking directories (those are the markdownScanners).
 * `tracked` filters the result to files that exist.
 */
export function markdownPathsNamedBy(testFile, source, tracked) {
  const dir = path.posix.dirname(testFile);
  const found = new Set();
  const add = (candidate) => {
    const normal = path.posix.normalize(candidate);
    if (!normal.startsWith("../") && tracked.has(normal)) found.add(normal);
  };
  for (const line of source.split("\n")) {
    for (const match of line.matchAll(/["'`]([^"'`\s$]+\.md)["'`]/gi)) {
      const literal = match[1];
      if (literal.startsWith("/") || /^[a-z]+:/i.test(literal)) continue;
      if (literal.startsWith("./") || literal.startsWith("../")) {
        add(path.posix.join(dir, literal));
      } else {
        add(path.posix.join(dir, literal));
        if (literal.includes("/") || /repo_?root/i.test(line)) add(literal);
      }
    }
  }
  return [...found].sort();
}

// ---------------------------------------------------------------------------------------------
// The CLI.

function git(args, cwd) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || "").trim()}`);
  return result.stdout;
}

export function parseCliArgs(argv) {
  const options = { base: "main", ref: "HEAD" };
  const positional = [];
  let baseGiven = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--base") {
      options.base = argv[++index];
      if (!options.base) throw new Error("--base needs a ref");
      baseGiven = true;
    } else if (arg.startsWith("--base=")) {
      options.base = arg.slice("--base=".length);
      baseGiven = true;
    } else if (arg === "--since") {
      options.since = argv[++index];
      if (!options.since) throw new Error("--since needs a commit");
    } else if (arg.startsWith("--since=")) {
      options.since = arg.slice("--since=".length);
    } else if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown option ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length > 1) throw new Error("give at most one ref");
  if (baseGiven && options.since !== undefined) throw new Error("give --base or --since, not both");
  if (positional.length === 1) options.ref = positional[0];
  return options;
}

const usage = "usage: node scripts/docs-only.mjs [--base <ref> | --since <commit>] [<ref>]   (defaults: --base main, HEAD)";

export function main(argv, { cwd = process.cwd(), out = console.log, err = console.error } = {}) {
  let options;
  try {
    options = parseCliArgs(argv);
  } catch (error) {
    err(`docs-only: ${error.message}\n${usage}`);
    return 2;
  }
  if (options.help) {
    out(usage);
    return 0;
  }
  let files;
  let from;
  let addedByFile = null;
  try {
    from = options.since !== undefined
      ? git(["rev-parse", "--verify", "--quiet", `${options.since}^{commit}`], cwd).trim()
      : git(["merge-base", options.base, options.ref], cwd).trim();
    files = git(["diff", "--name-only", "--no-renames", from, options.ref], cwd).split("\n").filter(Boolean);
    if (isDocsOnly(files)) {
      addedByFile = parseAddedLines(git(["diff", "-U0", "--no-renames", "--no-color", from, options.ref, "--", ...files], cwd));
    }
  } catch (error) {
    err(`docs-only: ${error.message}`);
    return 2;
  }
  const since = options.since !== undefined
    ? `since ${from.slice(0, 10)}`
    : `since ${options.base} (merge base ${from.slice(0, 10)})`;
  if (files.length === 0) {
    out(`not docs-only: no files changed in ${options.ref} ${since}.`);
    return 1;
  }
  const problems = docsOnlyProblems(files, (file) => addedByFile?.get(file) ?? []);
  if (problems.length === 0) {
    out(`docs-only: ${files.length} file${files.length === 1 ? "" : "s"} changed in ${options.ref} ${since}, all Markdown in prose locations:`);
    for (const file of files) out(`  ${file}`);
    return 0;
  }
  out(`not docs-only: ${problems.length} of ${files.length} file${files.length === 1 ? "" : "s"} changed in ${options.ref} ${since} ${problems.length === 1 ? "isn't" : "aren't"} docs:`);
  for (const { file, reason } of problems) out(`  ${file}: ${reason}`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}
