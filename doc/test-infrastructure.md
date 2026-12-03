# Test infrastructure

Internals of the local and CI test tooling, plus the benchmarks and live smoke tests. For everyday commands, see [DEVELOPING.md](DEVELOPING.md#test-commands).

## Test tiers

Hard-fork step 3a (2026-11-18) split the suite into tiers. On 2026-11-23 the old thorough tier was
split into core, which gates, and extended, which reports
([fork/test-core-proposal.md](../fork/test-core-proposal.md)). The workflow (when to run which) is in
[CLAUDE.md](../CLAUDE.md#tests); the measurements behind it are in
[fork/step-3a-plan.md](../fork/step-3a-plan.md) and [fork/test-suite-audit/](../fork/test-suite-audit/).

| Tier | Command | What runs |
| --- | --- | --- |
| quick | `pnpm test:quick [--changed <ref>]` | The core-tier tests a change touches since its merge base with `main` (default), plus untracked files: changed test files, test files named after or importing a changed source file (names too generic to mean anything, such as `index`, `test` or `config`, match by import only: `genericNames` in `scripts/test.mjs`), and small directories' tests. A changed Markdown file that isn't docs-only (`scripts/docs-only.mjs`: under `skills/`, `packages/`, `server/` and the like, or read by a core test) selects the tests that name it and its small directory's tests. Any Markdown change also selects the Markdown scanners, the core tests that read every Markdown file (`markdownScanners` in `scripts/docs-only.mjs`: `cli-invocation-safety.test.ts`). Unless the change is docs-only, it also selects the `alwaysQuick` files in `scripts/test-tiers.json`: whole-app checks (OpenAPI route coverage, the issue-detail golden file, the route access scan) that no other rule selects. |
| core | `pnpm test` | Every test file except `optIn` ones and those listed in `scripts/test-extended.txt` (`extendedList` in `scripts/test-tiers.json`). CI runs it on every push to `main` and on demand; it gates merges and deploys. New test files land here. |
| extended | `pnpm test:extended` | The files in `scripts/test-extended.txt`: upstream's slower and flakier integration tests, 1,102 files on 2026-11-23. The list only shrinks; its header says when a file leaves. Weekly in CI; reports only. |
| thorough | `pnpm test:thorough` | core and extended together: every test file except `optIn` ones (the old default). |
| optin | `pnpm test:optin` | Files matching `optIn` globs in `scripts/test-tiers.json`, each with its reason: dormant halves of split files (`*.dormant.test.ts`), the Runner, other adapters, the CLI, plugins, chat channels, cloud and sandbox code. On demand only. |
| all | `pnpm test:all` | thorough (core and extended), then optin. |
| file | `pnpm test:file <path>… [-- <vitest args>]` | The test files named, and those under a directory named (paths relative to where it's run), whatever their tier, each in the phase its tier uses. Use it instead of bare `vitest run`. |

`scripts/test.mjs` runs a tier as a few `vitest run` invocations from the repo root (server files
in parallel, then `serialServer` files one at a time, then every other project), runs every phase
even after a failure, and prints one summary. Before running it lists each phase with
`vitest list --filesOnly` and stops unless every test file lands in exactly one phase, so a new file
can't be silently skipped. Options: `--workers N` (default min(8, cores ÷ 2, (free memory − 3 GB) ÷ 1.5 GB),
where free memory is the smaller of `MemAvailable` and the room under any cgroup memory limit;
`PAPERCLIP_TEST_MAX_WORKERS` caps both the default and `--workers`),
`--shard i/n` (longest-first split by expected seconds, the same on every machine: CI's own timings
in `scripts/test-weights.json`, then `fork/test-suite-audit/classification.csv`, then the median),
`--report-dir <dir>` (keep each phase's Vitest JSON report), `--files <list>`, `--dry-run`, and
`-- <vitest args>`. Refresh the weights from recent green runs with
`node scripts/refresh-shard-weights.mjs [--run <id> …]` and commit the file; CI keeps the reports
14 days.

**The machine lock** ([BRA-215](/BRA/issues/BRA-215)). Every run but `--dry-run` takes
`/tmp/paperclip-test-bench.lock` before it lists any file (listing alone takes about 0.6 GB), and
holds it until its last phase ends; a second run waits, says who holds it, and reminds every
minute. `scripts/test-lock.mjs` holds it in a small `flock` process of its own, so a crash or a kill
releases it and nothing the tests leave running keeps it. A run passes `PAPERCLIP_TEST_LOCK_HELD`
to its children, and finds an ancestor `flock` on the same file in `/proc/locks`, so neither the
pre-push hook's `test:quick` nor `flock … pnpm test` waits on itself. `PAPERCLIP_TEST_LOCK=<path>`
takes another file, `=off` none. `scripts/with-test-lock.mjs <command>` does the same for ui-new's
`test` and `test:e2e`, whose Vitest and Playwright worker counts also follow
`PAPERCLIP_TEST_MAX_WORKERS`. In CI each job has its own machine, so the lock is always free there.

**CI.** `.github/workflows/test.yml` runs on every push to `main`, and on a branch when started by
hand, once on its final commit (`gh workflow run test.yml -R br1an-c0des/paperclip --ref <branch>`).
Pull requests run it only when they come from another repository. It stopped running on every
branch push on 2026-12-02: that volume got GitHub to pause the repo's workflows
([BRA-210](/BRA/issues/BRA-210)). A green run on a branch's final commit is the gate before
merging into `main` ([BRA-216](/BRA/issues/BRA-216)); when GitHub can't run (no run within 5
minutes), the local checks in CLAUDE.md are the gate instead. Its jobs:

- a typecheck job, which also runs the `node --test` script tests (`corepack pnpm test:runner`);
- a ui-new job: its unit tests, `vite build` and the mocked Playwright suite (report uploaded on
  failure);
- the core tier in 3 shards, each with `--report-dir`, and a summary of each shard's failed
  tests on the run's page (`scripts/ci/summarize-reports.mjs`). Vitest's module cache is restored
  from `main`'s last run;
- the Docker images `deploy.sh` builds (root `Dockerfile`, then `deploy/Dockerfile`), only when the
  commit changes what they're built from (a `Dockerfile`, `deploy/docker-compose.yml`, a
  `package.json`, the lockfile, `.nvmrc`, `.npmrc`, `patches/`, the workflow, and every path a
  Dockerfile copies by name, such as the Runner's package): for a push to `main`, since the
  previous tip; for a run started by hand, since the branch left `main`. The rest of `deploy/`
  (`deploy.sh`, its README and tests) doesn't count. A job gates it, so every run still reports;
  `scripts/__tests__/image-gate.test.mjs` tests the gate.

**Docs-only pushes to `main`** ([BRA-226](/BRA/issues/BRA-226)) skip the typecheck, ui-new and
core jobs, so their run is green in about a minute. The `changes` job decides ("Decide whether to
skip the tests") and writes the decision and its reason to the run's page. It skips them only when
all of these hold:

- the run is for a push to `main`. A run started by hand, on a branch or on `main`, always runs in
  full;
- the push's previous tip (`before`) can be fetched, and every change between it and the pushed
  commit is docs-only, judged by `before`'s own `scripts/docs-only.mjs --since <before>`;
- `before`'s newest Test run (the run `deploy.sh` would check for it) completed with `success`. The
  job reads it through the API with `actions: read` and the run's own token.

This keeps a docs push from making a red commit deployable: `deploy.sh` deploys a commit whose own
run passed, and a skipped run passes only on top of code that passed. If `before`'s run is red,
cancelled, still running or missing, or anything goes wrong, the run does everything. Each of the
three jobs carries `if: !cancelled() && … && needs.changes.outputs.docs_only != 'true'`, so they
also run if the `changes` job itself fails. `scripts/__tests__/image-gate.test.mjs` tests this gate
too, against a stand-in repository and a stub `gh`.

`.github/workflows/extended-nightly.yml` ("Extended tier (weekly)") runs the extended tier in 6
shards on `main` every Monday at 05:17 UTC (daily until 2026-12-02), and on any branch by hand
(`gh workflow run extended-nightly.yml -R br1an-c0des/paperclip --ref <branch>`). It only reports.
`deploy.sh` reads `main`'s latest finished run and warns when it's red, without stopping. Its
artifacts are named like `test.yml`'s, so `node scripts/refresh-shard-weights.mjs --run <Test run> --run <extended run>` keeps both tiers' weights.

`.github/workflows/optin.yml` runs the opt-in tier in 10 shards, by hand only (it ran weekly until
2026-11-23). It only reports: dormant code drifts, failures there are expected, and it never gates
a deploy.
`node scripts/ci-flakes.mjs [--since <date>]` lists every re-run and red run with the tests that
failed, since a re-run that passes hides the failure in the run list.

**Pre-push hook.** `corepack pnpm hooks:install` sets `core.hooksPath` to `.githooks`, for every
worktree of the clone. Before a push, `scripts/pre-push.mjs` typechecks the packages the pushed
range changes and the packages that depend on them (`pnpm -r --filter "...[<base>]" typecheck`;
never the whole workspace, about 6.5 GB and the Runner's `cargo check`, which every CI run
typechecks; a change to a root `package.json`, lockfile, `pnpm-workspace.yaml` or `tsconfig*.json`
gets a note saying the local typecheck doesn't cover it), then runs `test:quick` on the pushed
range, unless the push is docs-only (`scripts/docs-only.mjs`), holding the machine lock (`/tmp/paperclip-test-bench.lock`) while they run so parallel pushes take turns. Bypass with `git push --no-verify`
or `PAPERCLIP_SKIP_PREPUSH=1`. See [fork/green-push.md](../fork/green-push.md).

**Docs-only changes** ([BRA-225](/BRA/issues/BRA-225)). `scripts/docs-only.mjs` is the one
definition that the pre-push hook, `test:quick`'s selection and the merge gate (CLAUDE.md, "Before
merging into `main`") share. A change is docs-only when every file it touches is Markdown in a prose
location and no added line trips a Markdown scanner.

- **Prose locations:** repo-root `*.md`, `deploy/*.md`, and `*.md` under `fork/`, `doc/`, `docs/`,
  `ui-new/docs/` and `.claude/skills/`, except the files in `readByCoreTests` (`doc/CLI.md`,
  `doc/DATABASE.md`).
- **The Markdown scanners** are tests that read every Markdown file, so no path rule keeps them out.
  Each has a pattern for the added lines it can fail on. For `cli-invocation-safety.test.ts`, that's
  a line mentioning `paperclipai`.
- **The CLI:** `node scripts/docs-only.mjs --base main [<ref>]` compares the ref's committed changes
  with its merge base with `main` (`--since <commit>` compares with that commit directly, as
  `test.yml`'s docs-only gate does). It exits 0 and lists the files for a docs-only change, exits 1
  and lists the files that aren't with the reason (an empty change isn't docs-only), and exits 2 on
  a usage or git error.
- **The guard test:** `scripts/__tests__/docs-only.test.mjs` (in `test:runner`) lists the core tier
  with `vitest list` and fails when a core test names a tracked Markdown file the rule calls
  docs-only. It reads string literals ending in `.md`: repo-relative paths, paths relative to the
  test, and bare names beside the test or on a line that mentions `repoRoot`. It misses paths built
  from pieces (`path.join(root, "doc", "CLI.md")`), template strings, and files found by walking a
  directory. A test that walks the repo's Markdown belongs in `markdownScanners`.

**Server projects.** `server/vitest.config.ts` splits the server's files into two Vitest projects:

- `@paperclipai/server (shared)` runs with `isolate: false`: a worker loads the server's module
  graph once (~4 s) and runs many files in turn. The setup file
  (`src/__tests__/setup-supertest.ts`, with `helpers/shared-worker-state.ts`) puts environment
  variables, stubbed globals, fake timers and the working directory back before each file, and
  resets the process-wide state of 16 modules (run admission, the controller lease, caches).
- `@paperclipai/server (isolated)` runs each file in a fresh process: every file that calls
  `vi.mock`, `vi.doMock`, `vi.hoisted` and the like, plus `ISOLATED_BY_NAME`, the files that leave
  module state the setup file can't reset (pending idle-tracked work, cached log stores, the
  idle-sleep report). The config throws if a listed file no longer exists.

A new server test that passes alone but fails in a full run, or makes a later file fail, is
usually a leak: `PAPERCLIP_TEST_LEAK_REPORT=<file>` appends what each file left behind, and
`PAPERCLIP_TEST_NO_RESET=1` also turns the reset off to reproduce it
([results-leaks.md](../fork/test-suite-audit/results-leaks.md)).

**Embedded Postgres.** Every test cluster starts with `fsync`, `synchronous_commit` and
`full_page_writes` off (passed as flags, so the template cache key is unchanged), and keeps its data
under `/dev/shm` on Linux when it has at least 1 GB free (`PAPERCLIP_TEST_POSTGRES_DATA_ROOT` moves
it). Together they took 10% off the serial benchmark and most of the disk contention with several
workers ([results-postgres.md](../fork/test-suite-audit/results-postgres.md)). Interrupted runs
stop their clusters, and leftovers from killed runs are swept at the next start.

**Test homes.** Each server test file gets a throwaway `PAPERCLIP_HOME`, and each worker one Codex
home; they are removed when the worker stops. Under `scripts/test.mjs` they also sit in the run's
own `TMPDIR`, which the runner deletes.

## Runner transport suite

The Runner transport suite keeps attachment recovery, warm attachment, live
adoption, and suspension in separate test files. Vitest can schedule these
independent fixtures on its existing file workers; cases within each file stay
serial. The package sequencer starts the ten files measured above 50 seconds in
the November 4, 2026 AWS run first, ordered by approximate duration. This includes
transport deadlines, settlement, provider launch, recovery, and streaming waits,
so fresh CI runners do not have to infer duration from file size. Package CI uses
up to four workers, bounded by available CPUs; local runs retain Vitest defaults.
Vitest's file selection and shard membership are unchanged. Real lease/deadline
waits and assertions are unchanged. Run the complete
family, including the separate deadline and settlement regressions, with:

```sh
pnpm --filter @paperclipai/paperclip-runner exec vitest run runnerd-codex-transport
```

## Embedded Postgres template cache

To run the suite with one owned PostgreSQL server and a separate disposable
database for each fixture, use:

```sh
node cli/node_modules/tsx/dist/cli.mjs packages/db/src/test-postgres-command.ts
node cli/node_modules/tsx/dist/cli.mjs packages/db/src/test-postgres-command.ts -- pnpm exec vitest run --project @paperclipai/db
```

The command starts an embedded server, prepares a migrated database template,
passes it to the child command, and waits for server shutdown before returning.
It preserves the child command's exit status. On cancellation it stops and waits
for the test process group before shutting down PostgreSQL. Database, server,
and CLI fixtures all use the common implementation. Tests of embedded startup itself continue to
start dedicated clusters.

To reuse a disposable server that you already manage, set
`PAPERCLIP_TEST_POSTGRES_ADMIN_URL` to its administrative PostgreSQL URL. The role
must be able to create databases. Each fixture creates a random database and
closes only its clients before dropping it. It never stops the external server.
`DATABASE_URL` does not select this test path. The optional
`PAPERCLIP_TEST_POSTGRES_TEMPLATE` can name an existing migrated database with
the form `paperclip_test_template_<hex>`; `0` disables template reuse.

On a supported platform, PostgreSQL startup failures fail test collection.
Resource exhaustion, unavailable configured servers, and broken native binaries
do not make integration tests skip. A genuinely unsupported platform or CPU can
still skip embedded PostgreSQL coverage. Startup retries apply only to port
collisions. Teardown waits for process exit, requests fast shutdown first, and
uses immediate PostgreSQL shutdown if needed. A failed stop fails the hook and
retains its data directory. Worker termination also requests owned server
shutdown. A forced `SIGKILL` can bypass these handlers; the separate host cleanup
job remains the backstop for stale macOS semaphore sets.
Database and CLI hooks use the same 30-second deadline as server hooks. This
allows the ten-second shutdown protocol and client/database cleanup to finish
before the test runner ends a worker. A shutdown timeout still fails the hook.
Template publication uses `pg_ctl` to request clean fast shutdown on every
supported platform and allows thirty seconds for it. A template is never
published after immediate shutdown or a crash. Cancelling the shared-server
command also waits for its owned cluster-directory cleanup after the test
processes and PostgreSQL exit. Direct worker termination stops PostgreSQL but
retains its disposable files for inspection; the synchronous exit guard cannot
await directory removal.
Stopped cluster directories are removed asynchronously, and cleanup awaits their
removal. Large suites can leave many relation files; deleting them must not block
the worker's event loop. The idle-sleep suite uses the existing 90-second fixture
budget for its final directory cleanup after hundreds of table truncations.

Suites that call `startEmbeddedPostgresTestDatabase` (from `@paperclipai/db`)
without an administrative URL get their own embedded Postgres cluster. The first such suite on a host builds
one fully migrated cluster and publishes its data directory under
`$TMPDIR/paperclip-embedded-postgres-templates-<uid>/<key>`. Every later suite
copies that template and starts Postgres on the copy instead of running
`initdb` and all migrations again, and the `getEmbeddedPostgresTestSupport`
probe reuses it instead of starting a throwaway cluster. The key hashes the
embedded-postgres version, the initdb flags, and every migration file, so a
changed migration builds a new template. Each suite still runs
`applyPendingMigrations` on its copy, which is a no-op when the template is
current. Templates for other keys are removed after seven days without use.

A template is a Postgres data directory, and starting it executes its
configuration, so the cache is private to the current OS user: the root is
created with mode `0700` and is only used when it is a real directory (not a
symlink) owned by the current user with no group or world write bit, and each
template is checked the same way before it is copied. A root that fails those
checks (for example one pre-created by another user in a shared `/tmp`) is left
alone and every suite in that process uses a fresh cluster.

Set `PAPERCLIP_TEST_POSTGRES_TEMPLATE=0` to bypass the cache and give every
suite a fresh `initdb`, for example when debugging cluster startup itself. A
failure on the template path (root checks, build, copy, start, or publish)
falls back to the fresh path automatically, so the cache can make a suite
slower but never fail it or skip it: a migration that cannot apply still fails
the suite on the fresh path.

## Typecheck memory

TypeScript 7 is a native binary, so `NODE_OPTIONS=--max-old-space-size` does not
limit `tsc`. Its peak memory depends on how much source one process checks and on
the number of checkers, because each checker keeps its own copy of the types.

`pnpm --filter @paperclipai/server typecheck` does not check one program.
`server/scripts/typecheck-layers.mjs` reads the import graph and runs one `tsc`
process per layer. Each layer reads the earlier layers as declarations:

| Layer | Files |
| --- | --- |
| `below` | Files the largest import cycle depends on, and unrelated files |
| `cycle` | The largest import cycle |
| `above` | Files that depend on the cycle |
| `tests` | Test files outside `src/__tests__` |
| `test-tree-0` to `test-tree-2` | `src/__tests__`, in shards |

The generated configs and declarations go in
`server/node_modules/.cache/paperclip-typecheck`. You do not maintain a layer list.
`server/tsconfig.json` remains the single program for editors and `pnpm build`.
The server typecheck builds only the Runner's TypeScript output. Use
`pnpm --filter @paperclipai/paperclip-runner build` when a local check needs the
Runner binary.

`node server/scripts/typecheck-layers.mjs --layer <name>` checks one layer
against the configs and declarations that an earlier `--declarations-only` run
left in that directory. It does not write them again. Stale declarations pass
silently, so use it only straight after `--declarations-only` on the same commit.

If a compiler child terminates on a signal, the wrapper reports the signal,
layer, command, and working directory on stderr, then stops with a nonzero exit.
Compiler stdout and stderr remain visible. A signal such as `SIGKILL` alone does
not establish that the process ran out of memory.

`src/__tests__/tsconfig.json` holds the options for the test-tree layers, so an
editor and the typecheck report the same errors. Server tests reach Daytona plugin
source, but the root install does not install that plugin's dependencies. So this
config maps `@daytonaio/sdk` to `server/scripts/typecheck-stubs/daytona-sdk.d.ts`.
The plugin's own project checks that source against the real package.

If the memory available to the task is limited, use this command:

```sh
node scripts/typecheck-low-memory.mjs
```

It peaks at about 3.8 GiB, against about 5.5 GiB for `pnpm -r typecheck` on 16
cores. It also takes about twice as long.

It checks one package at a time and uses one thread for the server layers and the
UI. Do not add `GOMEMLIMIT` to this path. It saves at most 300 MiB here, and it
slows `tsc` by up to 20 times when the live heap goes above the limit.
`pnpm build` still checks the whole server program and needs more than 8 GiB. The
Docker image sets `PAPERCLIP_TSC_EMIT_ONLY=1` for that build, which emits
JavaScript without checks or declarations.

Test projects outside `pnpm -r` import server source through relative paths. Each
project's `tsconfig.layers.json` reads that source as layer declarations. This
command builds the declarations and then checks every project:

```sh
node scripts/typecheck-test-projects.mjs
```

Name a project to check only that project. `pnpm test:e2e:runner:typecheck` and
`pnpm test:lifecycle-baseline:typecheck` do this for their projects. If the memory
available to the task is limited, add `--low-memory`, or set
`PAPERCLIP_TYPECHECK_LOW_MEMORY=1` for the pnpm commands.

The command fails if a project loads server source, because that is what makes
these programs large. It does not limit memory. CI runs it with
`--reuse-declarations` after the server declarations of the same run, so it does
not build the declarations again. Do not use that option when the declarations
can be stale.

Add each new test project that imports server source to `PROJECTS` in
`scripts/typecheck-test-projects.mjs`.

Keep the project references out of each project's `tsconfig.json`. Vitest reads
that file, and it fails when a referenced config does not exist yet. The
`tsconfig.json` files remain single programs for editors, and
`tests/runner-e2e/native-completion-checks.mjs` still checks that project as one
program. That program peaks at about 15 GiB at default settings and about 8 GiB on
one thread.

## Typecheck test files outside the build

Most package tsconfigs exclude tests, and Vitest strips types, so a type error in
one of those tests fails nothing. `scripts/typecheck-test-programs.mjs` reads them
through separate programs, usually a `tsconfig.test.json` beside the package's
`tsconfig.json`:

```sh
node scripts/typecheck-test-programs.mjs --low-memory
node scripts/typecheck-test-programs.mjs packages/paperclip-runner/tsconfig.test.json
```

The first form runs in the required `Typecheck + Release Registry` job, split in
two: `--prepare-only` installs the sandbox providers and builds what the programs
read, and `--skip-prepare` then only checks. It checks
one program at a time and the largest peaks below 2 GiB. It then fails if a tracked
`*.test.ts(x)` or `*.spec.ts(x)` file is in no program. The compiler's file list
decides that, because `include` silently drops `foo.test.tsx` when `foo.test.ts`
exists.

To add a test directory, add it to the `include` of the package's
`tsconfig.test.json`. To add a package, add a program to `PROGRAMS` in the script.

Sandbox providers are outside the root workspace, so the root install has none of
their SDKs. `scripts/typecheck-sandbox-providers` is a small workspace that lists
them and holds one lockfile. Its install replaces any standalone `node_modules` in
those providers. After you change a provider's `package.json`, do not refresh or
commit that lockfile. `typecheck:test-programs` resolves a stale lockfile in place
for the run, and the lockfile refresh workflow commits the new one after merge (see
[Dependency Lockfile Policy](ci-workflows.md#dependency-lockfile-policy)).

Do not add a lockfile inside a provider.
`scripts/build-standalone-public-packages.mjs` uses a frozen install when one
exists, which changes what a release resolves. Daytona already has one; the
release build resolves it in place when it is stale.

Daytona is the one exception: it commits its own lockfile, so the workspace
leaves it out and the script installs it from that lockfile (`LOCKED_PROVIDERS`).
The same rule applies to it: do not refresh or commit that lockfile. The script
resolves a stale one in place for the run, and the lockfile refresh workflow
commits the new one after merge.

Dependabot updates the providers through this workspace (see
`.github/dependabot.yml`), and Daytona through a second entry. Dependabot does
not expand a workspace glob that starts with `../`, so
`scripts/typecheck-sandbox-providers/pnpm-workspace.yaml` lists each provider by
its full path. When you add a provider, add it there and to `SANDBOX_PROVIDERS`
in `scripts/typecheck-test-programs.mjs`. A test checks that the two lists match.

## Sandbox provider tests

`pnpm test:run` does not reach the sandbox providers, because they are outside the
root workspace. `scripts/test-sandbox-providers.mjs` installs them the same way as
the typecheck above, then runs every provider's `pnpm test`, four at a time:

```sh
node scripts/test-sandbox-providers.mjs
```

The required `Sandbox provider tests` job runs it when a pull request changes a
provider, the plugin SDK, or `packages/shared`, which the SDK imports. Those paths
are the `//#ci:sandbox-providers` inputs in `turbo.json`. Global CI inputs, such as
`scripts/**` or a `package.json`, select every job. If the SDK gets a new workspace
dependency, add that package to the inputs. A test in
`.github/scripts/tests/ci-plan.test.mjs` fails until you do.

Some Daytona file-sync tests need GNU `tar` and coreutils. They skip on macOS
unless those tools are on `PATH`, so they run only on Linux. The job turns off
core dumps: a core file in an exported directory changes the transferred file count.

## Reused Runner build in the server build

The server build vendors `packages/paperclip-runner/dist`, so its
`prepare:runner-vendor` step has to make sure that directory is a current
build. It used to run the Runner's full `build` every time. Now the Runner's
`build` brackets itself with `scripts/record-build-inputs.mjs`: `--begin`, its
first step, forgets the previous stamp and records a digest of the build's
inputs (every file under `packages/paperclip-runner` except `dist`,
`dist-browser`, `runner/target`, `provider-assets` (written by the build), `node_modules` and dot-directories; every
file under `packages/paperclip-eval-kernel` except `dist` and `node_modules`;
every file under the root `patches` directory, which the acpx profile check
hashes and the provider entrypoint bundler copies into `dist`; and the root
`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` and
`tsconfig.base.json`). `--finish`, its last step, recomputes the digest and
writes the stamp
`packages/paperclip-runner/node_modules/.cache/paperclip-runner-build-inputs.json`
only if the inputs are still the ones the build began with, together with the
path and size of every file under `dist`. An edit that lands while the build
runs leaves no stamp, so the next consumer rebuilds.
`node server/scripts/prepare-runner-vendor.mjs` reuses the build when the
stamp is for this platform, every recorded output is still there at its
recorded size, and the current digest matches. Anything else (no stamp, a
changed input, a deleted or truncated output, a stamp from another platform)
runs `pnpm --filter @paperclipai/paperclip-runner build` exactly as before, so
a standalone `pnpm --filter @paperclipai/server build` on a fresh checkout
still builds the Runner itself. Inside `pnpm build` the Runner has just been
built by the same command, and the step skips a 12-16s rebuild. The step
prints one `paperclip.runner-vendor.timing.v1` line saying which it did.

Set `PAPERCLIP_RUNNER_VENDOR_REBUILD=1` to rebuild regardless of the stamp. A
stamp is only written after a Runner build that passed every step, and both
the Runner's first build step and the prepare step remove any existing stamp
before a rebuild starts, so a build that stops partway never leaves a stamp
that vouches for it.

Set `PAPERCLIP_RUNNER_VENDOR_REQUIRE_CURRENT=1` when the Runner under
`packages/paperclip-runner/dist` was built elsewhere and this build must not
build it again, for example because it has no Rust toolchain. The step then
reuses a current build as usual. When the build is not current it prints the
reason and fails, without starting a rebuild and without removing the stamp.
Setting both variables fails. The `build` stage of the `Dockerfile` sets it:
that stage copies `dist` and the stamp out of the `runner-artifacts` stage
(see "Runner image" in `doc/DOCKER.md`).

## Task search evaluation

The task search relevance rubric and regression corpus are documented in
[SEARCH.md](SEARCH.md). Run the real PostgreSQL relevance suite with:

```sh
pnpm exec vitest run server/src/__tests__/task-search-quality.test.ts
```

Set `SEARCH_EVAL_SCALE=1` to additionally measure a disposable 10,000-task,
30,000-comment dataset. `SEARCH_EVAL_REPORT=/tmp/search-quality.json` saves
per-query results and latency measurements; scale measurements are opt-in.

## Native skill preparation benchmark

Measure native skill preparation through the production service, real PostgreSQL,
and an in-memory OpenTelemetry exporter:

```sh
pnpm --filter @paperclipai/server exec tsx scripts/benchmark-native-skill-preparation.ts
```

The default fixture has a 208-file repository of about 10.8 MB. The report includes
cold and warm resolution, a fresh service instance, detailed phase timings, and
regular-pool SQL statement counts (excluding the separate cache-lock connection).
Every delivered file is checked outside the timed section. No provider is started.
`--snapshot-file=/absolute/path/snapshot.json --entrypoint=skills/example/SKILL.md`
uses a captured repository file inventory instead. `--network-delay-ms=25` adds
25 ms in each direction through a local TCP relay; this is simulated transport
latency, not a measurement of a hosted database.

`--actor=agent` adds a real agent, run, and responsible user, then records version
pins through the same callback boundary as execution. `--staging-shape=true`
seeds 14 projects, 10 sources, 8 bindings, and 156 other skills. These match one
observed staging inventory's counts; their content is synthetic. Combine these
options to include authorization and unselected library rows in the measurement.

By default, spans stay in memory. `--export-otlp=true` also exports them using
the operator's `OTEL_EXPORTER_OTLP_ENDPOINT`, protocol, and headers. Keep header
values out of command arguments and reports. The report records source hashes,
the export mode, and trace IDs. Exported traces identify this local diagnostic
in their service version; they are not evidence of staging performance.

If creating another embedded cluster is impractical, `--postgres-port=55448
--postgres-user=paperclip` uses an existing **local** server. It creates and migrates
a uniquely named disposable database and drops that database afterward; it does
not reuse an application database.

## Repository workspace admission benchmark

Measure a fresh checkout with and without the repository object cache:

```sh
pnpm --filter @paperclipai/server exec tsx ../scripts/benchmark-repository-object-cache.ts
```

This uses a synthetic 32 MiB repository and the real `file://` Git transport.
It reports cache priming separately, then alternates five fresh checkouts per
mode. Git's pack trace records received bytes. Each checkout has independent
objects and passes `git fsck`. There is no injected latency or hosted network
measurement.

Measure cold sandbox staging with a disposable 10,000-file Git repository:

```sh
pnpm --filter @paperclipai/server exec tsx ../scripts/benchmark-workspace-staging.ts --baseline-ref=origin/master
pnpm --filter @paperclipai/server exec tsx ../scripts/benchmark-workspace-staging.ts --baseline-ref=origin/master --transfer-delay-ms=3000
```

The benchmark alternates the baseline and current implementations. Both pack,
verify, copy and extract real archives, then compare the resulting tree and Git
HEAD. It retains dirty, deleted and untracked-file semantics and excludes ignored
files. The transport is a local copy. The optional delay models a slow transfer;
it does not measure hosted network or agent latency. The report contains every
sample, whole-staging wall time, archive bytes and phase durations. Seed
verification and upload can overlap, so do not sum their durations. The script
temporarily imports baseline source beside the current source and removes it on
exit. Run without other repository edits or heavy I/O for a useful comparison.

Measure the real repository preparation service with a disposable embedded
PostgreSQL database and synthetic history, without invoking an agent:

```sh
pnpm perf:workspace-admission
pnpm perf:workspace-admission -- --realpath-delay-ms 2.3
pnpm perf:workspace-admission -- --distinct-cwds --realpath-delay-ms 2.3
```

Defaults model 8,516 workspaces, 27,971 provenance records and 28 retained
readers on the shared root. The first command measures ordinary local I/O;
the others inject filesystem metadata latency for sensitivity comparisons.
Injected latency does not establish the actual latency of a hosted volume.
`--distinct-cwds` creates separate folders to exercise bounded concurrent I/O.
`--service /absolute/path/to/baseline/server/src/services/execution-workspace-repositories.ts`
compares another checkout, which needs its workspace dependencies installed.
The JSON report times only the service call, counts filesystem lookups and SQL
statements, and verifies retained source identities. Setup and cleanup are
excluded. Source tasks and permissions are synthetic; this is not an end-to-end
agent latency measurement.

## OpenClaw Join Smoke Test

Run the end-to-end OpenClaw join smoke harness:

```sh
pnpm smoke:openclaw-join
```

What it validates:

- invite creation for agent-only join
- agent join request using `adapterType=openclaw_gateway`
- board approval + one-time API key claim semantics
- callback delivery on wakeup to a dockerized OpenClaw-style webhook receiver

Required permissions:

- This script performs board-governed actions (create invite, approve join, wakeup another agent).
- In authenticated mode, run with board auth via `PAPERCLIP_AUTH_HEADER` or `PAPERCLIP_COOKIE`.

Optional auth flags (for authenticated mode):

- `PAPERCLIP_AUTH_HEADER` (for example `Bearer ...`)
- `PAPERCLIP_COOKIE` (session cookie header value)

## PostHog MCP Live Smoke Test

The PostHog smoke targets an already-running authenticated Paperclip instance.
It is deliberately separate from `pnpm test` and `pnpm test:e2e` because it
uses a live vendor OAuth flow and creates a short-lived connection plus one
fresh-run proof issue.

```sh
INTEGRATIONS_POSTHOG_PAPERCLIP_E2E_EMAIL=operator@example.test \
INTEGRATIONS_POSTHOG_PAPERCLIP_DEV_LOGIN_PASSWORD='<environment-delivered>' \
INTEGRATIONS_POSTHOG_POSTHOG_PROJECT_ID=483530 \
pnpm smoke:posthog-live https://paperclip.example.test
```

The command fails before browser launch unless all three integration bindings
are present, and never prints their values. A Paperclip heartbeat derives the
target origin from its injected `PAPERCLIP_API_URL`; the positional URL (or
`--base-url <url>`) selects the running instance for a manual invocation. It
creates no trace, video, or HAR, begins
screenshots only after OAuth returns to Paperclip, enables read actions only,
installs the connection on `CodexCoderPro` only, runs `project-get` with `{}`
from the board Test panel and a fresh agent run, then removes the connection.
Sanitized JSON and PNG evidence defaults to `PAPERCLIP_RUN_SCRATCH_DIR` when the
command runs in a heartbeat; set `POSTHOG_EVIDENCE_DIR` for a different output
directory.

Run the focused harness checks without contacting Paperclip or PostHog:

```sh
node --test scripts/smoke/posthog-live.test.mjs
```

## OpenClaw Docker UI One-Command Script

To boot OpenClaw in Docker and print a host-browser dashboard URL in one command:

```sh
pnpm smoke:openclaw-docker-ui
```

This script lives at `scripts/smoke/openclaw-docker-ui.sh` and automates clone/build/config/start for Compose-based local OpenClaw UI testing.

Pairing behavior for this smoke script:

- default `OPENCLAW_DISABLE_DEVICE_AUTH=1` (no Control UI pairing prompt for local smoke; no extra pairing env vars required)
- set `OPENCLAW_DISABLE_DEVICE_AUTH=0` to require standard device pairing

Model behavior for this smoke script:

- defaults to OpenAI models (`openai/gpt-5.2` + OpenAI fallback) so it does not require Anthropic auth by default

State behavior for this smoke script:

- defaults to isolated config dir `~/.openclaw-paperclip-smoke`
- resets smoke agent state each run by default (`OPENCLAW_RESET_STATE=1`) to avoid stale provider/auth drift

Networking behavior for this smoke script:

- auto-detects and prints a Paperclip host URL reachable from inside OpenClaw Docker
- default container-side host alias is `host.docker.internal` (override with `PAPERCLIP_HOST_FROM_CONTAINER` / `PAPERCLIP_HOST_PORT`)
- if Paperclip rejects container hostnames in authenticated/private mode, allow `host.docker.internal` via `npx paperclipai allowed-hostname host.docker.internal` and restart Paperclip

## Sidebar badge run-query benchmark

The badge query keeps the newest 200 runs of nonterminated same-company agents.
It selects each agent's first observed run before status or Mine filters. An
observation ordinal preserves equal-time input order. Per-agent ranking orders
by full creation time first, then that ordinal for exact ties. SQL returns only failure
IDs, issue bindings, and creation times. Dismissals and fresh issue authorization
still run in the service.

Run the synthetic PostgreSQL comparison with a pinned pre-change revision:

```sh
PAPERCLIP_LOG_LEVEL=error SIDEBAR_REQUIRE_BYTE_REDUCTION=1 pnpm --filter @paperclipai/server exec tsx ../scripts/benchmark-sidebar-badges.ts --baseline-ref=bf3ef12f3a78d0b15a32ad57f7e16520fbf6cd5e
```

The harness starts disposable embedded PostgreSQL by default. To use an existing
isolated test database with current migrations, set
`PAPERCLIP_SIDEBAR_TEST_DATABASE_URL` to a dedicated database whose name ends in
`_test`. The harness removes only its own synthetic company fixtures. Do not use
a development or hosted company database.

The report includes service-generated SQL, complete badge equality, candidate
bindings, alternating warm samples, plans, and UTF-8 response-value bytes before
Drizzle decoding. This byte count excludes protocol framing. The mixed fixture
covers shared agents, superseding successes, timestamp ties, Mine users,
dismissal equality, private and deleted issues, and more than 200 runs. The
all-failed, all-succeeded, and empty controls expose neutral or slower paths.
Timings describe local SQL work and do not establish hosted request latency.

## Dedicated native recovery test database

The native idle continuation fixture reads `PAPERCLIP_RECOVERY_TEST_DATABASE_URL`
and passes it through `nativeRestartFixture({ dedicatedDatabaseUrl })`. The URL
must name a dedicated PostgreSQL database ending in `_test`, without database-name
or connection-option overrides. This explicit option applies pending migrations
and closes registered clients at cleanup; it does not create or drop that
database. Its provisioning owner remains responsible for disposal. The environment
variable alone does not opt other `startRecoveryPostgres()` callers into shared
storage: they retain their existing fresh-database allocation and cleanup.

The native idle-sleep continuation integration uses a controlled local provider
with the real heartbeat queue, authorized comment wake, native session
checkpoint, files, retained secret encryption and fresh resolution, and owned
idle preflight. Credential resolution through the secret owner does not prove
production backend credential injection. It uses an explicit two-connection
main pool, alongside the production auxiliary pools, and verifies the driver's
actual setting. It does not
exercise the remote Runner harness backup transport or a live provider.

The workspace runtime lifecycle test uses the actual local runtime owner and an
ephemeral HTTP child. Normal run release must remove the original PID, listener,
and service registry entry before the same owner starts another useful service
from the retained workspace files. This is physical local resource retirement
and next-use coverage; it does not establish global tenant quiet.

The plugin idle manager lifecycle test uses a real SDK worker process and a
controlled host state handler that persists worker requests to a temporary file.
It checks the actual manifest generation, refusal of work under the owned hold,
and a second useful write after release. This boundary does not exercise the
production plugin database loader or plugin jobs. Unsupported manifests, active
manual resources, and missing completion receipts remain sleep blockers.
