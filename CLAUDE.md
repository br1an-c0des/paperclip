# CLAUDE.md

This is a personal hard fork of [paperclipai/paperclip](https://github.com/paperclipai/paperclip)
(`br1an-c0des/paperclip`), frozen at upstream `79c8cf8b6` (tag `upstream-freeze`) on 2026-11-17.
It's our codebase now: we change the server, database and packages freely, and take upstream's
changes only by choice ([FORK.md](FORK.md), [fork/hard-fork-plan.md](fork/hard-fork-plan.md)). It's
set up for one person running Claude agents.

## Intentions

- **A new board UI in SolidJS** (`ui-new/`): the core work areas (tasks, projects, agents, goals,
  routines, requests, artifacts, cases) regrouped into fewer, clearer pages, the rest ported mostly
  as-is, one refined interface instead of experimental toggles, and no capability lost by accident
  (every one is catalogued). Stage 1 of the [build plan](ui-new/docs/build-plan.md) is complete.
- **Make Claude runs first-class.** Agents run on the `claude_local` adapter, whose default engine is
  the CLI (`claude --print`, since step 4b), with ACP (`claude-agent-acp`) as the opt-in engine
  ([fork/claude-local-run.md](fork/claude-local-run.md)). The plan: sealed runs, where a run gets exactly what Paperclip gives it (instructions, skills, MCP
  servers, credential, settings) and Paperclip shows what that is, with the repo's `CLAUDE.md` behind
  a switch per project; Paperclip reached through MCP instead of curl; one prompt builder we own; and
  chat as its own concept rather than a hidden task (hard-fork plan steps 4–7).
- **Then the build plan's features, in core,** without the plugin limits the fork used to work under.
- **Leave unused code alone until it gets in the way.** The other adapters, the Paperclip Runner,
  Claude Managed and cloud execution stay in the tree, dormant. Remove a subsystem only when it
  blocks a change we want (hard-fork plan step 3).

## Ground rules

- **Branches:** work on `main`; larger work on a feature branch merged into `main` with `--no-ff`.
  `master` mirrors upstream locally for the upstream watch; it is never pushed, never merged into `main` and never
  committed to. Don't rebase `main`. `origin/new-ui` is a frozen pointer at the branch point; don't
  push to it.
- **Upstream code is ours to change.** No `FORK:` markers and no patch records needed. Keep each
  change focused and tested, and prefer fixing the cause over working around it in `ui-new`.
- **Dormant areas:** don't extend or fix code this setup doesn't use (other adapters, the Runner,
  cloud and sandbox execution). If a change to shared code breaks a test there, skip that test with
  a note saying why, or remove the subsystem if that's simpler. Ask before removing anything large.
- **Migrations** continue upstream's numbered sequence in `packages/db/src/migrations` (the first
  of ours is `0491`). Migrations don't run backwards, so a deploy that adds one backs up server1's
  database and rehearses the migration on a copy first; `deploy.sh` does both
  ([deploy/README.md](deploy/README.md#automatic-backups)).
- **Upstream changes come in by choice**, through the `upstream-watch` skill (`/upstream-watch`):
  review, pick, cherry-pick on a branch, approve. Never merge `master` into `main`.
- **Bugs, features, ideas and chores are Paperclip tasks** in the paperclip fork project on server1
  ([Tracking work](#tracking-work)). [fork/upstream-fixes.md](fork/upstream-fixes.md) is frozen as
  the history of bugs 1–121; don't add to it. Fix bugs in our tree.
- **`ui-new` talks to the API** (`/api`, proxied to the server on :3100) and imports types from
  `@paperclipai/shared` with `import type`. When the API lacks something, change the server rather
  than designing around the gap. The old React UI (`ui/`) was removed on 2026-11-17: it's in git at
  `upstream-freeze` (`git show upstream-freeze:ui/<path>`), and the ui-new inventory docs
  ([ui-new/docs/inventory/](ui-new/docs/inventory/README.md)) catalogue it.
- **Deploys** build the image from source: `deploy/deploy.sh` builds the root `Dockerfile`
  (`paperclip-core:<commit>`) and swaps `ui-new` in, so every change on `main` reaches server1 at
  its next deploy. The core image doesn't build `ui-new`; `deploy/Dockerfile` builds it and puts it
  in `ui-new/dist`, where the server serves it from. It deploys only a commit whose CI run passed
  (`--skip-ci` overrides, `--wait-ci` waits); every push to `main` gets a Test run on GitHub
  (below). It checks `/api/health` afterwards, and
  `deploy.sh --rollback` puts the previous image back when no migration ran
  ([deploy/README.md](deploy/README.md#updating)).
- `pnpm` isn't installed globally on this machine; use `corepack pnpm`.
- For the repo's conventions (repo map, dev setup, API rules), see `AGENTS.md`. Its pull-request
  template and Paperclip-issue workflow rules are upstream's and don't apply here.

## Tracking work

Since 2026-12-01 ([BRA-153](/BRA/issues/BRA-153)), every open item lives in one place: the
**paperclip fork** project in server1's Paperclip (company prefix `BRA`). That covers bugs, features,
ideas, chores, upstream ports and follow-ups. The plan docs (the build plan, the hard-fork plan,
design notes) keep the reasoning and designs and link to their tasks; they don't track status.

- **Found a bug or a follow-up?** Create a task in the project, backlog unless it's urgent, with a
  title saying what's wrong and a description saying where and the likely fix. Don't add to
  `fork/upstream-fixes.md`.
- **A new idea or feature:** one task, even if it's large. It's the kickoff task for any design work
  that follows; split it into subtasks once it's designed.
- **Labels:** one kind, one source if it has one, then areas.

  | Group | Labels |
  | --- | --- |
  | Kind | `bug`, `feature`, `idea` (undecided: investigate first), `question`, `ui-polish`, `docs`, `tests`, `epic` (a task with children) |
  | Source | `build-plan`, `hard-fork`, `upstream` (the upstream watch and its ports) |
  | Area | `tasks`, `agents`, `chat`, `runs`, `mcp`, `nav`, `settings`, `activity`, `infra` (deploy, CI, the image), `security` |
  | Parked | `dormant`: in code this setup doesn't use (the Runner, other adapters, plugins) |

## Tests

The suite runs in tiers through `scripts/test.mjs`. Only the **core** tier gates; the rest report
([doc/test-infrastructure.md](doc/test-infrastructure.md#test-tiers),
[fork/test-core-proposal.md](fork/test-core-proposal.md), adopted 2026-11-23).

- **Where it's written up:**
  - **This section is the rulebook.**
  - **For people:** the guide is the
    [`testing-and-ci` document on BRA-210](/BRA/issues/BRA-210#document-testing-and-ci) in server1's
    Paperclip. It covers what runs when, who does what, the merge process, and what to do when
    something is red.
  - **For agents:** the `testing-and-ci` company skill gives the same workflow as steps.
  - **Keeping them in step:** a change to these rules updates the guide and the skill too (Margaret
    owns both).
- **Tiers:**
  - **Core** (`corepack pnpm test`, ~365 files, about 3½ min locally): every test file that isn't
    opt-in or listed in `scripts/test-extended.txt`.
  - **Extended** (`corepack pnpm test:extended`, ~1,100 files): upstream's slower and flakier
    integration tests. Weekly on GitHub (`main`, Mondays 05:17 UTC,
    `.github/workflows/extended-nightly.yml`), and on demand on a branch:
    `gh workflow run extended-nightly.yml -R br1an-c0des/paperclip --ref <branch>`. It gates nothing.
  - **Opt-in** (`corepack pnpm test:optin`): dormant halves, the Runner, other adapters, the CLI,
    plugins, chat channels. On demand only (on GitHub: `gh workflow run optin.yml …`).
- **Before pushing:** `corepack pnpm test:quick` runs the core tests your change touches since its
  merge base with `main` (`--changed <ref>` for another base). The pre-push hook runs it after a
  typecheck of the packages the push changed, never the whole workspace (about 6.5 GB and the
  Runner's `cargo check`), which every Test run on GitHub typechecks. A change to a root
  `package.json`, the lockfile or a root `tsconfig*.json` gets a note saying so. A docs-only push
  (below) runs nothing. The hook is on
  only in a clone that ran `corepack pnpm hooks:install`; agents' worktrees on server1 don't have
  it, so agents run `test:quick` themselves before handing work in. `ui-new` has its own
  `typecheck` and `test` (Common commands).
- **Docs-only changes** ([BRA-225](/BRA/issues/BRA-225)): `scripts/docs-only.mjs` holds the one
  definition, which the pre-push hook, `test:quick` and the merge gate share. A change is docs-only
  when every file it touches is Markdown in a prose location and no added line trips a Markdown
  scanner.
  - **Prose locations:** repo-root `*.md`, `deploy/*.md`, and `*.md` under `fork/`, `doc/`, `docs/`,
    `ui-new/docs/` and `.claude/skills/`. The exceptions are Markdown a core test reads
    (`doc/CLI.md`, `doc/DATABASE.md`: `readByCoreTests`).
  - **Not docs-only:** Markdown that ships or that tests read (`skills/`, `packages/`, `server/`,
    `cli/`, `maps/`, `releases/`, …), and any other file. `test:quick` treats that Markdown like
    code: it runs the `alwaysQuick` checks and the tests that name the file.
  - **Markdown scanners** (`markdownScanners`) are core tests that read every Markdown file. Today
    that's `cli-invocation-safety.test.ts`. A docs file whose diff adds a line one can fail on (for
    that test, one mentioning `paperclipai`) isn't docs-only.
  - **The guard test** (`scripts/__tests__/docs-only.test.mjs`, in `test:runner`) fails when a core
    test names a docs-only Markdown file.
  - **To check a branch:** `node scripts/docs-only.mjs --base main <branch>` exits 0 and lists the
    files when the branch is docs-only. It exits 1 and lists the files that aren't, with why.
- **Particular files:** `corepack pnpm test:file <file or directory>… [-- <vitest args>]`, not bare
  `vitest run`: it runs them through `scripts/test.mjs`, under the lock and the worker cap, whatever
  their tier. Paths are relative to where you run it.
- **The machine lock and the worker cap** (BRA-215): every `scripts/test.mjs` run (every tier and
  `test:file`, not `--dry-run`), ui-new's `test` and `test:e2e`, and the pre-push hook take
  `/tmp/paperclip-test-bench.lock` themselves. A run waits its turn and says so; give it a long
  timeout or run it in the background rather than starting another. No outer `flock` is needed (an
  old `flock … corepack pnpm test` still works: the run sees its parent holds the lock).
  `PAPERCLIP_TEST_MAX_WORKERS` caps one run's workers, `--workers` included; server1's container
  sets 2 for agent runs. `PAPERCLIP_TEST_LOCK=off` skips the lock, for a run that must not wait.
- **CI on GitHub** (`test.yml`, back since 2026-12-02) runs the local checks' steps, plus the Docker
  image build when a commit changes what the image is built from. It runs on every push to `main`,
  and on a branch only when started by hand:
  `gh workflow run test.yml -R br1an-c0des/paperclip --ref <branch>`.
  - **A docs-only push to `main`** (`scripts/docs-only.mjs`) on top of a commit whose Test run
    passed skips the typecheck, ui-new and core jobs, so its run is green in about a minute
    ([BRA-226](/BRA/issues/BRA-226)). On a red, running or missing run underneath, it runs in full.
  - **Start a branch's run once,** on its final commit, not on every push. Running on every push
    (about 6,400 job-minutes in 5 days) got GitHub to pause the repo's workflows from 2026-11-24
    until 2026-12-02 ([BRA-210](/BRA/issues/BRA-210)).
  - **If no run appears** within 5 minutes (of a push to `main`, or of starting one on a branch),
    look for a pause banner on the repo's Actions tab (`deploy.sh --wait-ci` says the same after 5
    minutes). Until runs come back, the local checks are the gate (below).
- **Before merging into `main`** ([BRA-216](/BRA/issues/BRA-216)):
  1. review the diff;
  2. `corepack pnpm test:quick` on the branch (the pre-push hook runs it when the branch is pushed);
  3. a green Test run on GitHub on the branch's **final** commit, started once. Push the branch, then:

     ```bash
     gh workflow run test.yml -R br1an-c0des/paperclip --ref <branch>
     gh run list -R br1an-c0des/paperclip -w test.yml -b <branch> -L 1 --json databaseId,headSha,status
     gh run watch <databaseId> -R br1an-c0des/paperclip --exit-status   # about 11 min; run it in the background
     ```

     The run's `headSha` must be the branch's head (`git rev-parse <branch>`). A commit added after
     the run needs a new one, so start it only when the branch is done.

  **A docs-only branch** (`node scripts/docs-only.mjs --base main <branch>` exits 0) needs step 1
  only: no `test:quick` and no Test run on GitHub. The push to `main` still gets its own Test run,
  so a deploy still waits for a green one. Say in the merge's task that the docs-only exception was
  the gate.

  No full local checks per branch. Fix a failure on the branch, not on `main`
  (`gh run view <id> -R br1an-c0des/paperclip --log-failed`). For a branch that changes the run
  lifecycle, heartbeat, workspaces or recovery, also run the extended tier once on GitHub
  (`gh workflow run extended-nightly.yml -R br1an-c0des/paperclip --ref <branch>`). Read the
  result; don't chase it.
- **When GitHub can't run** (no run within 5 minutes, a pause, an outage), the local checks are the
  merge gate again, on the branch's final commit, under the machine lock (a docs-only branch still
  needs only the review). Say in the merge's task which gate the branch passed.
- **The local checks** (`test.yml`'s jobs, in order; about 10 min, under the machine lock): the
  fallback gate, and how to reproduce a red run locally.
  1. `corepack pnpm typecheck` (the whole workspace) and `corepack pnpm test:runner` (the CI
     scripts' own tests);
  2. `corepack pnpm --filter @paperclipai/ui-new test`, then `build`, then `test:e2e`;
  3. `corepack pnpm test` (core, all shards in one run).

  The Docker image build (`test.yml`'s `image` job) runs on GitHub only when a commit changes what
  the image is built from; locally it's on demand: `deploy.sh` builds the image anyway, so a broken
  Dockerfile shows at the next deploy.
- **A red extended run:** about ten minutes.
  - **A product bug:** fix it, and delete the file's line from `scripts/test-extended.txt` so core
    runs it.
  - **A test problem** (timing, load, a leak, drift): move the file to opt-in with a one-line reason,
    or delete it. Don't investigate it unless it covers code you're changing.
  - **No bug task** for test-only problems in extended or opt-in.
  - `deploy.sh` warns when `main`'s latest weekly run is red, but deploys anyway.
- **Core stays deterministic:** a core flake gets fixed the same day or moves to extended, and a file
  that flakes twice is out. A core file over 15 s needs a reason.
- **Opt-in tests** get fixed only when that area is being woken up.
- **New test files land in core.** The extended list only shrinks. A server test file that leaves
  module state behind for the next file in its worker goes in `ISOLATED_BY_NAME` in
  `server/vitest.config.ts` ([results-leaks.md](fork/test-suite-audit/results-leaks.md)).
- **Full local runs** (core, extended, opt-in, or a long file set) go through `scripts/test.mjs`
  (`corepack pnpm test`, `test:extended`, `test:optin`, `test:file`), which takes the machine lock
  so two don't share the machine.

## UI text

- **Help text goes behind an "i" icon, not in the page body.** When you write a short description
  or hint for a UI element (what a section, card or field is for, or general guidance), put it in a
  hover tooltip under a small "i" info icon: `ui-new/src/ui/InfoTip.tsx`, or the `info` prop on
  `SettingsCard` and `SettingsRow`. Keep visible only what describes the current state: empty
  states, why a control is missing or disabled, save status and errors. The tip also opens on tap,
  for phones. See [decision 52](ui-new/docs/decisions.md#52-help-text-goes-behind-an-info-icon).

## Documentation

| Doc | What it covers |
| --- | --- |
| [FORK.md](FORK.md) | Where this came from: the freeze, remotes and branches, the upstream watch, the deployment, why `ui-new` is a standalone app, open items. |
| [fork/hard-fork-plan.md](fork/hard-fork-plan.md) | **Adopted 2026-11-17.** The plan and its progress: leave unused code, make runs Claude-native, Paperclip over MCP, one prompt builder, first-class chat, the build plan in core. |
| [fork/repo-map.md](fork/repo-map.md) | The whole repo, labelled ours / shared core / dormant: where features live, where dormant code is wired in, which tests cover what. |
| [fork/claude-local-run.md](fork/claude-local-run.md) | One `claude_local` run from wake to finish (CLI and ACP engines), with file references and the change points for hard-fork steps 4 and 5. |
| [FORK-PATCHES.md](FORK-PATCHES.md) | Retired: since the deployment builds from source there are no patches; history in git. |
| [fork/upstream-fixes.md](fork/upstream-fixes.md) | **Frozen 2026-12-01.** The fork's bug list until then (bugs 1–121): what's wrong, where, the likely fix. Open entries link their Paperclip tasks. |
| [Testing and CI/CD: how it works](/BRA/issues/BRA-210#document-testing-and-ci) | The plain-language guide to testing, the merge gate, failures and deploys, for everyone in the company (a document on BRA-210 in server1's Paperclip). The rules are in [Tests](#tests). |
| [fork/test-suite-audit.md](fork/test-suite-audit.md) | Step 3a: what the full test suite cost (~6 h serial), where the time went, and the fixes to try. Results in [fork/step-3a-plan.md](fork/step-3a-plan.md). |
| [.claude/skills/upstream-watch/SKILL.md](.claude/skills/upstream-watch/SKILL.md) | The weekly upstream review: list what's new, triage, cherry-pick what you choose. Ledger in [fork/upstream-watch.md](fork/upstream-watch.md); older sync reports in `fork/sync-reports/`. |
| [.claude/skills/pm/SKILL.md](.claude/skills/pm/SKILL.md) | Project-manager mode (`/pm`): plan and review, delegate building to 3–5 agents, propose each one first. |
| [ui-new/README.md](ui-new/README.md) | Running and building the SolidJS app; layout; lockfile-conflict fix. |
| [deploy/README.md](deploy/README.md) | Production deployment on server1: Docker image on top of upstream's, Compose with bind mounts, Tailscale or Caddy. |
| [ui-new/docs/build-plan.md](ui-new/docs/build-plan.md) | The build plan: stage 1 (the new UI, complete) and its milestones, upstream changes still to integrate, and the feature ideas now built in core. |
| [ui-new/docs/inventory/README.md](ui-new/docs/inventory/README.md) | How the existing UI is documented, and the redesign tiers. |
| [ui-new/docs/inventory/capabilities.md](ui-new/docs/inventory/capabilities.md) | The redesign checklist: every capability, its new home, and its status. |
| [ui-new/docs/inventory/areas/](ui-new/docs/inventory/areas/) | What each existing page does, its key actions and the API requests behind them. |
| [ui-new/docs/inventory/generated/](ui-new/docs/inventory/generated/) | Generated routes, per-page requests, API methods and experimental flags. |
| [ui-new/docs/proposals/](ui-new/docs/proposals/) | Design proposals for the redesign, such as unifying questions, decisions and approvals into requests. |
| [ui-new/docs/decisions.md](ui-new/docs/decisions.md) | Discoveries and decisions: API gaps and constraints the redesign ran into, their options, and what was decided. Many API gaps can now be server changes. |
| [ui-new/docs/guides/](ui-new/docs/guides/README.md) | Notes toward a user-facing guide to Paperclip: what each feature is for, when it helps, example flows. Raw material for a written guide and an in-app one (build plan 3.15). |
| [ui-new/docs/design/](ui-new/docs/design/README.md) | The approved redesign to build from: board index, phone layouts (`mobile.md`), Capsule Stack design system, `tokens.css`, a style guide page, and the board sources. |

## Common commands

```bash
PAPERCLIP_AGENT_JWT_SECRET=$(openssl rand -hex 32) corepack pnpm dev  # server (API) on :3100, plus ui-new's last build if there is one; without the secret (or BETTER_AUTH_SECRET) agent runs get no API key
corepack pnpm --filter @paperclipai/ui-new dev       # new UI on :5174
corepack pnpm --filter @paperclipai/ui-new exec vite --port 5181 --strictPort  # a second new UI, e.g. for an agent (5181–5184)
corepack pnpm --filter @paperclipai/ui-new typecheck
corepack pnpm --filter @paperclipai/ui-new test
corepack pnpm --filter @paperclipai/ui-new test:e2e   # Playwright smoke suite, mocked API (E2E_LIVE=1: read-only against :3100)
corepack pnpm --filter @paperclipai/plugin-sdk build # after install, a cherry-pick, or in a fresh worktree; else the server dies with "does not provide an export named …"
ssh server1 'cd ~/deployments/paperclip/repo && git pull --ff-only && deploy/deploy.sh --wait-ci'   # deploy main to server1 (the real instance): waits for main's Test run on GitHub, stops unless it's green
```

To review upstream, run `/upstream-watch`: it lists upstream's new commits since the last review,
triages them, and cherry-picks only what you choose, on a branch, after approval.

## Gotchas

- Git worktrees here, including agents' `isolation: "worktree"`, may start from `master` rather than
  `main`. Before working: `git merge-base --is-ancestor main HEAD || git reset --hard main`.
- `master` mirrors upstream locally only: `git sync-master` fast-forwards it without a checkout.
  Never push it to `origin`, where its upstream workflows would run in the fork (`origin`'s
  `master` was deleted on 2026-11-19). Re-run `fork/setup-clone.sh` in a clone whose alias still
  pushes, and `git fetch --prune origin` there to drop the old `origin/master`.
- server1 runs the real instance with real data: never test against it, and never run M7 test data there.
  server1 is also a dev machine, so check `hostname` first: on server1, `localhost:3100` is the real
  instance ([Dev work on server1](#dev-work-on-server1)).
- `pnpm verify` and similar scripts compare against `origin/master` (gone) or `master` (upstream): pass `--base main`
  where they take one ([fork/repo-map.md](fork/repo-map.md#5-tests)).
- Finished agent worktrees can be locked: `git worktree unlock <path>` before `git worktree remove`.
- Stop a dev server by its port (`ss -ltnp | grep ':5181 '`), not `pkill -f <pattern>`, which also matches and kills the
  shell running it.
- Playwright's Chromium (in `~/.cache/ms-playwright`) needs system libraries. On the desktop, if `ldd`
  on its binary reports some missing, ask the user to run `corepack pnpm exec playwright install-deps chromium` (it asks for sudo)
  rather than extracting them into a temporary folder, which is gone after a restart. The server1
  image installs them (root `Dockerfile`), so agent runs have them.
- ui-new's e2e picks a free port per run (`E2E_PORT` to choose one), so runs in two checkouts don't
  collide.

## Dev work on server1

There are two dev machines: the desktop (WSL) and server1. server1 also runs the real instance, so its
deployment and dev work live in separate folders ([deploy/README.md](deploy/README.md#this-forks-deployment-server1)):

- `~/deployments/paperclip/` holds the deployment: `repo/` (the deploy checkout), `data/` and
  `backups/`. Never build, test, edit or run dev servers there.
- `~/coding/paperclip` is the dev checkout. Do dev work there and in its worktrees.
- The real instance owns ports 3100 and 3200, and its containers are `paperclip-server-1` and
  `paperclip-db-1`. Leave them alone. Commands in this file that say `:3100` (`pnpm dev`, ui-new's API
  proxy, `E2E_LIVE=1`) mean the desktop's dev instance. On server1, they would reach the real instance.
- A dev instance on server1, when one is needed, gets its own port and data folder: the API on :3101
  and data in `~/coding/paperclip-dev-data`. Used for step 4a's run check (2026-11-18):
  `PAPERCLIP_HOME=~/coding/paperclip-dev-data PORT=3101 PAPERCLIP_API_URL=http://localhost:3101 PAPERCLIP_AGENT_JWT_SECRET=<saved secret> corepack pnpm dev`.
  - **Always set `PAPERCLIP_API_URL`:** it's the address agent runs use to reach Paperclip, and it
    keeps them off :3100.
  - **In a linked worktree,** the dev runner also needs a `.paperclip/.env` (gitignored). A file
    holding the same three variables does.
  - **The first start compiles the Runner's Rust crate,** which takes several minutes.
  - **Memory:** the server peaks near 4 GB, so cap it (`systemd-run … -p MemoryMax=4G`).
  - **Agent runs use your own Claude login** in `~/.claude`; no second login is needed. Don't copy
    production's login: two copies of one refresh token break each other.
  - **Stop it** with `systemctl --user stop <its run-….scope>`.
  - Its TES company (`17ad7e05-6ab8-4bdf-a8ec-76a1c806d513`) and agent "M7 test runner" (`98b9fcf0-3ba7-45eb-8bc1-53b49c20f0bf`)
    are server1's own, not the desktop's TES.
  - For ui-new's dev server and `E2E_LIVE=1`, use `PAPERCLIP_API_URL=http://localhost:3101`.
- Node: nvm defaults to Node 26, which doesn't ship corepack. The repo wants Node 24 (`.nvmrc`), so
  run `nvm use 24` first.
- The machine has 20 CPUs and 14 GB of memory, shared with the real instance. Cap heavy jobs with
  `systemd-run --user --scope -p MemoryMax=… -p CPUQuota=…`.

## Testing against the local instance

"The local instance" means a dev instance: the desktop's on :3100, or server1's on :3101. It never
means the real instance on server1.

- The test company is TES (`c3948f92-4af2-414f-81c4-88f1c59bf2ab`). Never change the agent Bob
  (`8997b521-5718-4fce-988f-e79a301dc876`).
- Browser checks stub every write (POST/PATCH/PUT/DELETE) with Playwright's `page.route`. Never wake an agent,
  start a real run, or run a real OAuth flow.
- Name throwaway data with an "M7 test" prefix and keep it. Throwaway agents stay paused.
