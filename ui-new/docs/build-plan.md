# ui-new build plan

Nov 17, 2026 · hard fork at upstream `79c8cf8b6` (tag `upstream-freeze`, [sync 2026-11-17](../../fork/sync-reports/2026-11-17.md))

How the redesign gets built, and in what order. It sorts every idea in
[paperclip-redesign-ideas.md](paperclip-redesign-ideas.md) and lays out stage 1 as milestones.

**Since the hard fork (2026-11-17, [hard-fork-plan.md](../../fork/hard-fork-plan.md)):** stage 1 is
complete; stage 2 has ended, and its list is now the fork's [bug list](../../fork/upstream-fixes.md);
stages 3 and 4 are one list of features built in core, without the plugin limits. The sections
below were written before that and keep their numbering (3.1–3.17, F1–F12): where an entry says
"plugin", "upstream" or "stage 4", read it as history, and choose the approach in core when the
feature is picked up. The hard-fork plan's own steps (Claude-native runs, Paperclip over MCP, one
prompt builder, first-class chat) come before most of them.

**Open work is tracked in Paperclip (since 2026-12-01, [BRA-153](/BRA/issues/BRA-153)):** every unfinished
entry below has a task in the paperclip fork project, labelled `build-plan`, and each section names
its task. This plan keeps the reasoning and the designs; the task holds the status. A new idea starts
as a task (labelled `idea` until it's decided), not as a new entry here. Permission roles are
[BRA-188](/BRA/issues/BRA-188); the API gaps in [decisions.md](decisions.md) that could now be server changes are [BRA-189](/BRA/issues/BRA-189).

How it fits with the other redesign docs:

| Doc | Answers |
| --- | --- |
| [inventory/capabilities.md](inventory/capabilities.md) | What the old UI does, and where each capability lands. The checklist each milestone closes rows in. |
| [design/boards.md](design/boards.md), [design/design-system.md](design/design-system.md) | What the new UI looks like. |
| [decisions.md](decisions.md) | Gaps between the design and the API, and what was decided. |
| [proposals/unifying-requests.md](proposals/unifying-requests.md) | The requests model for questions, decisions and approvals. |
| This plan | The order of the work, and which ideas need more than the UI. |

## The stages

| Stage | What it covers | Where the work happens | Conflict with upstream |
| --- | --- | --- | --- |
| **1. New UI only** (complete) | The approved boards, built on the API as it is. Every existing capability ported or dropped on purpose. | `ui-new/` on `main`, plus `deploy/` | None |
| **2. Upstream bug fixes** (ended at the hard fork) | Fixes for bugs and docs upstream got wrong, sent as pull requests. | `fix/*` branches off `master`. Three are still open upstream; the list is now the [bug list](../../fork/upstream-fixes.md). | — |
| **3. Features** (in core since the hard fork) | New data or new agent behaviour. Was: plugins only. Now: in core, a plugin only where one fits better. | `main`, a branch per feature | — |
| **4. Source-change features** (merged into 3) | Was: what a plugin can't hold, deferred. Since the hard fork every feature can change the source. | — | — |

How an idea is sorted, since the hard fork:

- If the API already stores it, it's stage 1 (the UI), even when the old UI never shows it that way.
- If something is wrong, it's a bug: a Paperclip task labelled `bug` (the old list,
  [fork/upstream-fixes.md](../../fork/upstream-fixes.md), is frozen).
- If it adds something (new storage, API fields or filters, agent behaviour), it's a feature: stage
  3, built in core.

Before the hard fork, ideas split across all four stages by what a plugin could hold; the tables
below still show that sorting.

## Your ideas, sorted

Each line from [paperclip-redesign-ideas.md](paperclip-redesign-ideas.md), with its stage and how
it gets built. Numbers like 3.4 and F3 refer to stage 3 further down; "fix 39" is an entry in
[upstream-fixes.md](../../fork/upstream-fixes.md).

### Tasks

| Idea | Stage | How |
| --- | --- | --- |
| A fuller, more interactive Tasks page, like ClickUp | 1 | Boards 1 and 4, with inline edits, multi-select, drag between groups, quick add, keyboard navigation and saved views. All of it is `PATCH /api/issues/:id` and the list endpoints ([M2](#m2-tasks)). |
| "Tags" for categorizing tasks | 1 | Labels already exist: company-wide, colored, filterable (`GET\|POST /api/companies/:companyId/labels`). The boards draw them as outline pills. |
| Custom fields and columns | 3 | No field storage exists. A plugin side table keyed by task ([3.2](#32-custom-fields)). |
| Custom status text | 3 | Statuses are a fixed list (`ISSUE_STATUSES`). Agents, review stages and the inbox all depend on it, so each custom status maps onto one of the seven ([3.1](#31-custom-statuses-and-status-rules)). |
| Statuses that trigger review or approval | 1, then 3 | Review stages already do this: moving a task to `in_review` or `done` starts its configured review, then approval. Stage 1 shows that as a rule on the task ("When it's done, Sam reviews, then Alex approves"). Rules on other statuses are 3.1. |
| AI tags `@user` in comments to say who it's waiting on | 1, then 3 | Stage 1 shows what a task waits on (`reviewAttention`, stage participants, requests addressed to a person). Getting agents to do this consistently is agent guidance, which goes in the fork skill ([3.10](#310-core-skill-add-on)). |
| Multiple lists ("sprints") per project | On hold | Lists need their own table: goals always give a project's tasks its first goal, and carry meanings lists shouldn't have ([decision 14](decisions.md#14-lists-need-their-own-storage-so-theyre-on-hold)). The boards are drawn ([L1 to L4](design/boards.md#lists-on-hold)) for when it resumes ([3.3](#33-lists-and-sprints-on-hold)). |
| Project dashboard showing every sprint | On hold | Waits for lists. Board L4 draws the section. |
| Goals assigned to lists: one list per sprint per goal | On hold | Waits for lists. Goals stay as they are meanwhile. |
| Mention another task in a comment | 1 (exists) | Mentions already become related work on both tasks (`IssueRelatedWorkItem`, with mention counts and sources). The thread renders them as task links. |
| ClickUp-style relationships and dependencies | 1, then 3 | Blockers exist (`blockedByIssueIds`, the only relation type is `blocks`). Other relation types, like "relates to" or "duplicates", are a feature idea: [F5](#317-smaller-feature-ideas). |
| Assigned comments, like ClickUp | 3 | No comment assignment exists ([3.8](#38-assigned-comments-and-review-assignments)). |
| Review stages through assigned comments | 3 | Same feature as above. Stage 1 keeps the existing stage editor (requests proposal item 13). |
| Ticket prefix per project | 3 (feature idea) | Identifiers come from the company's `issuePrefix` and are generated by the server. A per-project prefix needs a server change ([F1](#317-smaller-feature-ideas)). |

### Agents, chats and runs

| Idea | Stage | How |
| --- | --- | --- |
| Clicking an agent opens one endless chat | 1 | Board 12, on `GET\|POST /api/companies/:companyId/chats/:agentRef`. The server only serves chat with `enableAgentChat` on ([decision 2](decisions.md#2-agent-chat-is-off-unless-the-instance-turns-it-on)). |
| The chat shows runs in progress, or is ready for input | 1 | Board 12's states (busy, replying, idle) and its activity timeline ([decision 3](decisions.md#3-agents-can-work-on-several-things-at-once)). |
| Tasks separated from agent chats and runs | 1 | Underneath, each chat is a hidden task, and the server already keeps it out of task lists ([decision 8](decisions.md#8-agent-chats-are-tasks-underneath)). Stage 1 builds on that: the chat is drawn as a conversation, never a task page, and work it hands off shows as linked tasks. A run per message is a fine default. For a fluid conversation outside tasks, connect Claude Code through Paperclip's MCP connection; taking chat out of tasks entirely is kept as a long-term idea ([3.12](#312-chat-outside-tasks-dropped-kept-as-a-long-term-idea)). |
| A task's progress as short notes in the right sidebar | 1 | Board 3, from `GET /api/issues/:issueId/activity`, comments and runs. |
| "Go to" the run, then interrupt, add context or start over | 1 | The run modal (boards 16–18) with steer, queue and interrupt (`/queued-comments/*`, `POST /api/heartbeat-runs/:runId/cancel`). "New session" is the chat's `/new`, or `POST /api/agents/:id/runtime-state/reset-session`. |
| Task runs open as separate windows, to talk to the agent about that run | 1 | Same run modal. A message sent from it is queued or steered into that task's run. |
| Paperclip Runner visibility | 1, then 3 | Stage 1 shows what the API has: runtime state, task sessions (`GET /api/agents/:id/task-sessions`, unused by the old UI), run events, workspace operations, runner goal and provider traces. Data the Runner keeps only on disk is [3.11](#311-runner-visibility-beyond-the-api) ([question 6](#questions-for-you)). |

### Memory

| Idea | Stage | How |
| --- | --- | --- |
| Memory files visible per agent in its settings | 1 | A Memory section reading `MEMORY.md`, `memory/` and `life/` from the agent's files (`GET /api/agents/:id/instructions-bundle`), plus the agent's memory connections ([decision 5](decisions.md#5-agents-can-have-three-memory-systems-that-dont-know-about-each-other), option 4). |
| Every run sees the same per-agent memory | Deploy setting now, then a fix | Now: `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` in `deploy/docker-compose.yml`, a fork-only file, which reaches `claude_local` runs. Paperclip Runner agents don't inherit the server's variables, so they need it in their adapter `env` (decision 5, option 1). Later: the upstream fix ([fix 39](../../fork/upstream-fixes.md#39-turn-off-claude-codes-auto-memory-when-an-agent-has-para-memory-files)). Claude Managed agents keep no memory between sessions unless they have a memory connector, or [3.5](#35-memory-service). |
| One memory per agent, kept by the server | 3 | Hindsight in core: recall before each run, save after, agent tools, a Memory section ([3.5](#35-memory-service)). |

### Projects, goals, docs and artifacts

| Idea | Stage | How |
| --- | --- | --- |
| Goals as part of a project, with no Goals page | 1 | The project header shows its goals (board 8 already links one), edited in project settings. `goals/hierarchy` and `goals/detail` move there. |
| Project description and goals sent with every run | 1 for names, then 3 | The run's prompt carries neither. `heartbeat-context`, which agents read first, returns the project's and goal's names but not their descriptions; `GET /api/issues/:id` has both ([decision 14](decisions.md#14-lists-need-their-own-storage-so-theyre-on-hold)). Adding the descriptions to `heartbeat-context` is a feature idea, [F6](#317-smaller-feature-ideas). |
| Documents attached to a whole project | 1 for task docs, then 3 | [Decision 1](decisions.md#1-projects-cant-hold-documents-or-files). M4 builds "From tasks". Documents owned by the project are a new feature ([3.4](#34-project-knowledge-base)), no longer waiting on upstream (changed Nov 16, 2026); the Docs tab's project section comes with it. No hidden docs task as a stopgap. |
| Project docs listed in the run prompt, with short descriptions | 3 | Plugins can't add to the core prompt. The fork skill can tell agents to call a plugin tool for them ([3.4](#34-project-knowledge-base)). A server change could return them in `heartbeat-context` instead (stage 4, or after a hard fork). |
| Docs that point to files in a repo | 1 for tasks, 3 for projects | Tasks already support this: work products with `metadata.resourceRef.kind: "workspace_file"`, and `/api/issues/:issueId/file-resources/*`. Project-level references are part of 3.4. |
| Agent-made and uploaded docs look the same | 1 | One tile and row component for documents, attachments and work products (boards 5 and 9). Upstream's new Artifacts V1 (`enableArtifactsV1`) takes the same direction and is worth comparing. |
| A built-in markdown editor | 1 for tasks | Task documents already have revisions, locks and annotations. Project-level documents wait on decision 1. |

### Routines, decisions and governance

| Idea | Stage | How |
| --- | --- | --- |
| Routines become tasks marked "recurring", with no Routines page | 1 | The new-task dialog gains Repeat. Saving a recurring task creates a routine and a schedule trigger (`POST /api/companies/:companyId/routines`, `POST /api/routines/:id/triggers`). Each occurrence is an ordinary task, and since the 2026-10-24 sync those link back to their routine. A "Recurring" view of the task list replaces the Routines page ([question 4](#questions-for-you)). |
| No separate Decisions page | 1 | The Inbox (board 14) and the requests model ([proposal](proposals/unifying-requests.md)). |
| Drop the CEO strategy approval | 1, then a fix | Stage 1 shows `approve_ceo_strategy` as an ordinary formal approval. The skill still tells CEOs to ask for one; [fix 36](../../fork/upstream-fixes.md#36-stop-the-skill-promising-an-unenforced-ceo-strategy-gate) rewords or questions that. |
| Governance formalized in a general way | 1 | The requests model: shape, outcome, audience, subject. Merging storage is left to upstream (see the proposal's "Left to upstream"). |

### New ideas

| Idea | Stage | How |
| --- | --- | --- |
| Voting | Tabled | Set aside, and may be dropped ([3.6](#36-voting)). |
| Group announcement channels | 3 | [3.7](#37-announcement-channels). The old UI's Board chat is a concierge for running the company, not this. |
| Meetings: scheduled work sessions with an agent | 3, partly 1 | [3.9](#39-meetings). Each meeting is a scheduled task: the agent writes the agenda to it, you talk in its thread, and notes and the agreed actions follow. A routine's schedule trigger already creates a task for an agent at a set time. |
| Agents message you first: a morning briefing, scheduled reports, reports after milestones | 1, then 3 | Raised in discussion on Oct 24, 2026. A recurring task does the work, and the agent sends the result to your chat with upstream's `send_chat_message` (added Nov 1, 2026), so the fork plugin tool and the upstream ask aren't needed ([3.13](#313-briefings-and-reports)). |
| A "fast mode" for meetings | 3 (feature idea) | Codex agents already have a `fastMode` setting (`codex_local`). `claude_local` has none ([F3](#317-smaller-feature-ideas)). A fast model or low effort per message works today. |
| A core skill add-on for new behaviour | 3 | [3.10](#310-core-skill-add-on). Fork-owned, with no conflict. |
| Import a repo's skills, agent definitions and maybe settings into Paperclip, and give a project's tasks its own skills | Idea, then 3 | Raised Nov 18, 2026, with hard-fork step 4b's sealed runs ([3.18](#318-importing-from-a-repo-and-project-skills)). A repo's own `.claude/skills` load in runs behind a project switch since 4b (2026-11-20). Importing agent definitions and settings, and library skills by project, aren't designed yet. |
| A `COMPANY.md`: company-wide instructions every run in the company receives, like an agent's `AGENTS.md` | Idea, then 3 | Raised Oct 27, 2026 ([3.14](#314-company-instructions-companymd)). Not designed yet. |
| Help people understand what Paperclip is and how to use each feature: a user guide with worked examples, and an interactive guide in the app | Idea, then 1 or 3 | Raised Oct 28, 2026 ([3.15](#315-an-in-app-guide-to-paperclip)). Notes collect in [guides/](guides/README.md). Not designed yet. |
| Investigate and design upstream's Coordinator workspace (one conversation per agent, task proposals from chat, decision cards, a Needs You queue) against `ui-new`'s Inbox, requests and chat | 1 | Raised Oct 29, 2026, from the upstream sync ([3.16](#316-upstreams-coordinator-workspace)). Not investigated yet. |
| Permission roles: the company defines its own permission profiles in a permission-role editor and assigns them to agents, replacing the fixed agent Role list | Idea, then 3 or 4 | Raised Nov 16, 2026, when the Role picker was turned off ([decision 55](decisions.md#55-the-agent-role-picker-is-turned-off-permission-roles-later)). A profile could be a named set of the access grants agents already have; the CEO-only checks are hard-coded on the role and would need an upstream change. Not designed yet. |
| Agent inboxes: a feed of recent changes across the company that an agent reads to catch up before it starts, maybe tied into the memory service | Idea, low priority | Raised Nov 23, 2026, while designing hard-fork step 5 ([3.21](#321-agent-inboxes-a-recent-changes-feed-for-agents)). Not designed yet; to investigate or try out. |

## Stage 1: the new UI

### How it's built

- **Framework.** SolidJS with `@solidjs/router`, as scaffolded.
- **Data.** `@tanstack/solid-query`. The old UI uses `@tanstack/react-query` with central keys
  (`ui/src/lib/queryKeys.ts`) and invalidates them from the live-events socket. The same model ports
  almost one to one, and makes `LiveUpdatesProvider` straightforward to mirror.
- **API modules.** `ui-new/src/api/<area>.ts` mirroring `ui/src/api/`, with types imported from
  `@paperclipai/shared` using `import type`. Port each module when its first screen needs it.
- **URLs.** Keep the old UI's shapes (`/:companyPrefix/issues/:id`, `/:companyPrefix/agents/:id`,
  `/:companyPrefix/projects/:key`). Agents, Slack messages and emails link to these (the skill documents
  them), so they must keep working, as pages or redirects.
- **Styling.** Copy [design/tokens.css](design/tokens.css) in as is. Use plain CSS per component,
  drawing on the tokens and the boards' class structure. Dark is the default, light is supported.
- **Primitives.** Kobalte (`@kobalte/core`) for menus, popovers, dialogs, tooltips, listboxes and
  switches. It provides the ARIA patterns the design system lists. Icons from `lucide-solid`, the Solid
  twin of the old UI's `lucide-react`.
- **Avatars.** ClipLab (`packages/shared/src/cliplab`) has no framework code, and `@paperclipai/shared`
  exports deep paths (`./*`). So `ui-new` can import it at runtime, as an exception to the `import type`
  rule. Record it in [decisions.md](decisions.md) when it's adopted.
- **Tests.** Vitest and `@solidjs/testing-library` for view models (the requests model, list grouping,
  override payloads) and key components. A Playwright smoke run against a dev server from M2 on
  (built late, Nov 16: `test:e2e`, see M7).
  `typecheck` stays part of every sync.
- **Tracking.** As each screen lands, fill in **Status** in [capabilities.md](inventory/capabilities.md)
  (`partial`, `done`, or `dropped` with the reason). Record new API gaps in [decisions.md](decisions.md).

### Design still coming

The boards cover most of stage 1, but not all of it. More are being designed, and will land in
[design/](design/README.md#still-to-design) while development runs:

- **Desktop boards for capabilities that have none yet:**
  - the command palette;
  - goals as a project setting;
  - workspaces, skills, apps and tools, activity;
  - onboarding and sign-in;
  - the settings sections that board 30 only outlines.

  The full list is the empty **New home** cells in [capabilities.md](inventory/capabilities.md).

New project, new agent, recurring tasks, search and cases now have boards, and the phone layouts are
in [design/mobile.md](design/mobile.md).

Development starts now on what's drawn and doesn't wait for these:

- In each milestone, build the screens that have boards first.
- Before starting a milestone, check [design/boards.md](design/boards.md) for boards added since.
- A tier 1 screen with no board yet (goals in project settings, for one) waits for its board. If the
  rest of the milestone is done first, build a plain version from the design system's components,
  and mark it `partial` in capabilities.md so it's revisited.
- Tier 2 screens (settings, skills, apps and tools, activity) port mostly as they are, so the design
  system and the board 30 outline are enough to build them. A board, if one comes, refines them.

### Desktop first, ready for mobile

Development doesn't wait for mobile wireframes, but it shouldn't build anything they would force it
to tear up. Most of the cost of adding mobile later comes from a few structural choices, and those
can be made now without knowing what the mobile screens look like:

- **The shell is a grid with named areas** (nav, main). Side panels dock in their own column beside
  the list they came from (boards 2, 3, 5). On a phone, the nav becomes the floating dock
  ([design/mobile.md](design/mobile.md#navigation)) and the side panel a full-screen page. That's a
  change to the grid at a breakpoint, not to the components inside it.
- **No fixed page widths.** The boards' 1440px is where the layout looks its best, not what it needs.
  Use `minmax(0, 1fr)`, `clamp()` and `min()`, as the design system already says.
- **Components respond to their container** (`@container`), not the viewport. A task row then works
  the same in the full list, in a side panel and on a phone.
- **Breakpoints live in one file**, even while only the desktop ones are used.
- **Nothing works only on hover.** Every hover action also has a way to reach it by tap: a visible
  button, or a menu. Test with `@media (hover: none)`.
- **Dialogs, popovers and panels each go through one wrapper component**, so each can switch to a
  full-screen sheet in one place.
- **Lists rank their columns**, so the least important drop first as the width shrinks.

The phone layouts have arrived ([design/mobile.md](design/mobile.md)): the dock, and phone versions
of the task list, task panel, new task, Inbox, agents, agent chat, runs, the project overview and
docs, and search. Each is folded in during or right after its milestone, while that code is fresh;
the shell's dock comes first, since it replaces the drawer `Shell.tsx` uses now. The rest wait for
the responsive pass in M7.

### Decisions to make early

| # | Decision | Needed by | Recommendation |
| --- | --- | --- | --- |
| A | Agent chat flag ([decision 2](decisions.md#2-agent-chat-is-off-unless-the-instance-turns-it-on)) | M5 | Settled upstream Nov 7, 2026 (#19360): Agent Chat is always on and `enableAgentChat` is a compatibility key. `ui-new` drops its chat gate and switch (U57). Before that: turn it on in every `ui-new` deployment (option 1), falling back to agent settings if it's off (option 2). |
| B | Task panel or modal ([design open question](design/README.md#open-questions)) | M2 | Decided Oct 26, 2026: build both. The docked panel (boards 2, 3, 5) is the default for now; a setting will choose between the panel and the modal (boards 6, 7). Pages without a list (Inbox, chat, dashboards) open the modal, and direct links open the full page. |
| C | Lists as goals | M4 | Superseded Oct 26, 2026: lists are on hold until they have their own storage ([decision 14](decisions.md#14-lists-need-their-own-storage-so-theyre-on-hold)). Goals stay a task property and a project setting. |
| D | Project-level docs ([decision 1](decisions.md#1-projects-cant-hold-documents-or-files)) | M4 | Decided: build "From tasks". Changed Nov 16, 2026: project documents are a new feature (3.4), not an upstream ask, and the Docs tab's project section comes with it. No hidden docs task. |
| E | Each experimental flag ([decision 12](decisions.md#12-what-happens-to-each-experimental-flag)) | M0 | Decided: built in, dropped, or following the instance setting, per flag. Agent chat and `enablePublicMcp` on; the file viewer built in (M2); Conference Room chat dropped. |
| F | Cases | M6 | Decided: no cases page. Cases show inside the task views, when the instance has `enableCases` on: a case chip with phase ticks on task rows and a Case section in the task panel (option A), Group: Case in the task list (option B), and a Start case switch in New task with an optional workflow template (C5). The agent who gets the task sets up the case and makes that task its main task; the request goes in the task description, since the API has no field for it. Designs: boards [C1, C2 and C5](design/boards.md#cases). |
| G | Hosting plugin UI ([FORK.md](../../FORK.md#a-standalone-app-not-a-plugin)) | M7 | Mount points for sidebar, project tabs, agent tabs, settings pages and full pages, with React loaded only for plugin areas. |
| H | Responsive layouts | M0 | Decided: desktop first, built ready for mobile, with mobile layouts folded in as their wireframes arrive ([Desktop first, ready for mobile](#desktop-first-ready-for-mobile)). |

The board set already settles one of the requests proposal's open questions: alerts get their own
Inbox tab (board 14 has Needs you, Updates, Alerts, Snoozed and Cleared).

### Milestones

Tasks come first because everything else embeds their pieces: the thread, request cards, the run
modal and the new-task dialog.

#### M0: Foundations

- Tokens, fonts (Hanken Grotesk, Fragment Mono), grain, theme switching.
- Router with the company prefix, session check (`GET /api/auth/get-session`), sign-in redirect,
  company list and selection.
- API client modules, the query layer, and the live-events socket with reconnects and invalidation.
- Shared components: buttons, pills, status capsules, priority bars, label pills, fields, switch,
  segmented control, menu, popover, tooltip, dialog, avatar (ClipLab and initials disc).
- A `/style-guide` route, ported from [style-guide.html](design/style-guide.html), for checking
  components in both themes.
- The layout pieces that keep mobile cheap later (decision H): the shell grid, the breakpoints file,
  and the dialog, popover and panel wrappers.

Done when the style guide renders in both themes and a signed-in user sees their companies.

#### M1: Shell

- Left nav: company switcher, search and new-task buttons, Org dashboard, Inbox with its badge, projects
  with counts, agents with live state, you and settings.
- Page header card with tabs, and the section rail settings use.
- New-task dialog (board 7b), with [decisions 6 and 7](decisions.md#6-tasks-have-no-due-date).
- Command palette, keyboard shortcuts with their cheatsheet, toasts following the old UI's rules
  (`doc/TOASTS.md`).

Covers `shell/*` except plugins. Done when you can move around the app and create a task.

#### M2: Tasks

- Task list (board 1) and board view (board 4), company-wide and per project.
- The ClickUp-style interactions:
  - inline edits of status, priority, assignee and labels;
  - multi-select with bulk changes;
  - dragging between groups and columns;
  - quick add in a group;
  - subtasks expanded inline;
  - group by status, assignee, priority, label or parent;
  - filters, saved views and keyboard navigation.
  Saved views use local storage until stage 3 adds a plugin.
- Task panel and modal: Details, Activity and Docs and files (boards 2, 3, 5, 6, 7), including
  subtasks, blockers, workspace, privacy, tree control and the header actions.
- Thread and composer: comments, mentions, attachments, work modes, queued messages, steer and
  interrupt, request cards (board 15) for task interactions.
- Run modal: transcript, what the agent was sent, raw output, provider trace (boards 16–18,
  [decision 4](decisions.md#4-a-runs-full-model-input-only-exists-when-provider-tracing-is-on)).
- Task documents with the editor: revisions, locks, annotations.
- The workspace file viewer: browse and preview a task's workspace files, built in rather than
  behind `enableExperimentalFileViewer` ([decision 12](decisions.md#12-what-happens-to-each-experimental-flag)).
- Recovery and interruption state with Retry, and the project access notice from the 2026-10-24 sync.
- Faster task opening from the 2026-10-26 sync: the latest comments, the core task, and recent activity
  and runs first (`GET /api/issues/:id/recent-comments`, `?view=core`, `?view=recent`), then the full
  history.

Covers `tasks/*`, `steering/*`, `task-coordination/*`, `documents-artifacts/documents`,
`documents-artifacts/attachments`, `runs-adapters/runs`. Done when a task can go from created to done
in `ui-new` alone, including answering an agent's question and watching its run.

Progress (2026-10-26): everything above is built. Details and the task header still read the full
task first. The end-to-end test of the done condition is next, using the temporary
Connectors page ([decision 23](decisions.md#23-gaps-found-building-the-temporary-connectors-page)).

#### M3: Inbox and requests

- Inbox (board 14): Needs you, Updates, Alerts, Snoozed, Cleared, with kind filters and keyboard
  triage.
- The requests view model from the attention feed, per the [proposal](proposals/unifying-requests.md):
  - questions and suggested tasks;
  - proposals with a change preview and per-effect results;
  - formal approvals with discussion and revisions;
  - budget resolution instead of approve and reject;
  - tool reviews and secret requests.
  Questions and suggested tasks can be dismissed back to history (since the 2026-10-24 sync).
- Review stages shown as sign-off requests, with where the task returns.
- Live refresh on `decision.*`, `approval.*`, `issue.thread_interaction_*` and `issue.updated`.
- Port or drop queues, triage and the aging shelf (proposal item 14). Port the audience settings
  (item 15) in M6.

Covers `inbox-search/triage`, `decisions/*`, `approvals/*`, `tasks/approvals`, `tasks/interactions`.

Progress (2026-10-27): the Inbox's first slice is built (Needs you, Updates, Alerts, Snoozed,
Cleared, keyboard triage, sign-offs, the needs-you badge). Left: proposals with a change preview,
budget resolution, queues and the aging shelf, and the audience settings (M6).

#### M4: Projects

- Project dashboard (board 8): brief, budget, code, agents at work, waiting on you, stuck work.
- Docs (board 9): "From tasks" on `GET /api/companies/:companyId/artifacts?projectId=&groupBy=task`.
  The project section waits for project documents (decision D).
- Agent workload (boards 31, 32), built from runs, live runs and assignments.
- Settings (boards 10, 11): details, members, repositories, workspaces, task checkouts, environment,
  variables, budget, archive, goals, and Git authorization (`GET|PUT /api/projects/:id/git-authorization`,
  since the 2026-10-26 sync).
- Goals folded into projects: the project's goals in settings and the task's goal in its properties,
  with no Goals page. Lists are on hold ([decision 14](decisions.md#14-lists-need-their-own-storage-so-theyre-on-hold)).
- Recurring tasks replace Routines: Repeat in the new-task dialog, a Recurring view, and every routine
  setting (triggers, variables, delivery policy, run history) in the recurring task's panel. Each
  occurrence is a new task, grouped under its recurring task.
- New project.

Covers `projects/*`, `workspaces/*`, `goals/*`, `routines/*`, `documents-artifacts/library`.

Progress (2026-10-27): built: the dashboard, Docs, settings with goals and Git authorization,
recurring tasks, New project, and Agent workload (boards 31, 32, plus the company view, board 33, at
`/:prefix/workload`; gaps in [decision 28](decisions.md#28-gaps-found-building-agent-workload)).

#### M5: Agents and the organization

- Agent chat (boards 12, 13), with decision A, built on the hidden chat tasks
  ([decision 8](decisions.md#8-agent-chats-are-tasks-underneath)):
  - the chat is its own view, never the task page;
  - tasks handed off from the chat show as linked cards, and their results arrive as replies;
  - the reply streams in from the run's live output (`heartbeat.run.log`), if that turns out fast
    enough;
  - search shows a chat as a chat, not as a task;
  - the agent's briefings and reports show as cards between messages
    ([3.13](#313-briefings-and-reports)); since Nov 1, 2026 agents can post them as messages
    themselves (`send_chat_message`).
- Org dashboard (board 19), Manage agents (board 20) including upstream's new bulk edit of connections
  and models, and company workload (board 33).
- Agent settings (boards 26, 27, and the board 30 outline): profile, instructions, skills, model and
  runtime, tools and channels, secrets, budget, permissions and project access, API keys, history.
- Memory section (decision 5, option 4). It says which memory applies to the agent's harness: files
  for `claude_local` and the Paperclip Runner, and none for Claude Managed unless the agent has a
  memory connector.
- Runner information: runtime state, session history from task sessions, Runner qualification, the
  upgrade offer, and usage and cost from runs and the costs API (`/api/companies/:companyId/costs/*`).
  List what's still missing for [3.11](#311-runner-visibility-beyond-the-api).
- New agent (hire flow).

Covers `agents/*`, `agent-chat/*`.

Progress (2026-10-27): first slices built: the agent page with its settings (boards 26, 27 and the
board 30 outline; harness and runner shown together, Memory, Runner state and sessions), the Org
dashboard (board 19), Manage agents with bulk edit (board 20), and company workload (board 33, with
M4's workload), New agent (N2, N3), and Agent chat (boards 12, 13, 18; `enableAgentChat` on, per
decision A). Left: the remaining settings sections (tools and channels, trust presets), composer
mentions in chat, and the gaps in decision [31](decisions.md#31-gaps-found-building-agent-chat). Gaps in decisions
[29](decisions.md#29-gaps-found-building-the-agent-page) and
[30](decisions.md#30-gaps-found-building-the-org-pages).

Follow-ups from using chat with Bob (2026-10-27):

- **A chat's documents.** Task links to a chat now open the chat, and the chat view shows none of the
  task's documents, so its `plan` document and anything the agent saves there (for example
  `paperclip-context-reference` on TES-13) can't be opened in `ui-new`. Show them in the chat, for
  example in the Activity column or as cards where they were saved.
- **The core skill in the Skills section.** Paperclip Runner agents don't get the `paperclip` skill:
  the Runner carries the same contract through its protocol and the server strips the skill from
  their saved set (`normalizePaperclipOperationalSkillPreference`). Legacy agents always get it,
  even with an empty set (`PAPERCLIP_OPERATIONAL_SKILL_KEY`). Show it as "Built into the Paperclip
  Runner" or "Always on" instead of a switch.
- **Chat scroll jumps to the bottom.** Reading earlier messages, the view returns to the bottom on
  its own after 10–20 seconds or on other events. Likely cause: `ChatView.tsx` scrolls to the bottom
  whenever `state.loading()` turns false, without checking the reader's position, and a refetch
  may also swap the thread for the loading card.

Done 2026-10-27: all three. The scroll cause was an agent-record refetch resetting the chat's
"loaded" flag (and a background error replacing the thread); the chat now jumps only on first open
and when you send, and otherwise follows only while you're at the bottom. Documents show in the
Activity column, as cards in the thread and, for the plan, a header button; they open over the chat
and `#document-<key>` links (including old task links) land on them. Skills show `paperclip` as
"Built into the Paperclip Runner" or "Always on", and for legacy agents `complain` and
`suggestion-box` as "Always on" too (mounted on every legacy run). Search results found in a chat's
document now open that document (fixed in M6 round 2).

#### M6: Settings and everything else

Tier 2, ported mostly as is into the new layout:

- Company settings (boards 21–25), including environments, import and export, and the audience
  settings.
- App settings (boards 28, 29, and the board 30 outline).
- Skills, Apps and tools, Activity and costs.
- Onboarding, and the sign-in and connect pages outside a company. These include the pages where you
  approve an MCP connection (`/mcp-connect/:id`, `/mcp-device`, `/assistant-connections`), which only
  work with `enablePublicMcp` on ([3.12](#312-chat-outside-tasks-dropped-kept-as-a-long-term-idea)).

These are large areas: Apps and tools alone reaches about 60 requests per page. Plan a few iterations.

Progress (2026-10-27): round 1 built: company settings (boards 21–25), App settings (boards 28, 29),
and the Skills and Activity tabs; gaps in decisions [32](decisions.md#32-gaps-found-building-app-settings)–[34](decisions.md#34-gaps-found-building-skills-and-activity).
The experimental flags were decided on Oct 28 (decision 32): the sorting stands, and App settings
gets a Features card. Round 2 (started Oct 28): Apps and tools (replacing the temporary Connectors
page), onboarding and the pages outside a company, plugin hosting (brought forward from M7), and the
Features card. The Features card is merged (22 switches; the rest of the flags are dropped or built in). Apps and tools is merged: Browse, AI connections, Connect, a connection's page and Review ([decision 35](decisions.md#35-gaps-found-building-apps-and-tools)); Assistant connection, Gateways, Advanced and Chat endpoints are left for round 3. Onboarding and the pages outside a company are merged: sign-up, board claim, CLI auth, invites, MCP connect, chat identity, the Cloud handoff and a four-step onboarding ([decision 36](decisions.md#36-gaps-found-building-onboarding-and-the-pages-outside-a-company)). Plugin hosting is merged ([decision 37](decisions.md#37-gaps-found-building-plugin-hosting)); round 2 is complete.

Round 3 (started Oct 28): Apps connections part 2 (assistant connection, gateways, advanced, agent
tools), Apps channels and special setups (chat endpoints, agent channels, task integrations,
aggregators, identities), the remaining plugin spots and shell leftovers, and task and workspace
leftovers (runner goal, feedback votes, a Workspaces tab in the org header, branch reconcile).
Decided: decision queues are dropped; the Inbox is the one triage surface. Task and workspace leftovers are merged ([decision 38](decisions.md#38-gaps-found-building-task-and-workspace-leftovers)). Plugin spots and shell leftovers are merged: the remaining plugin mount points, the plugin config form and status, Create organization, starred agents, announcements and the development banners. Apps connections part 2 is merged: Assistants, Gateways, Advanced and the agent's Tools section. Apps channels and special setups are merged: chat endpoints, AgentMail, Composio and Arcade, Google Workspace, identities, agent channels and task integrations. Round 3 is complete.

#### M7: Ready to replace the old UI

Audit (Oct 28): [audit/m7-parity.md](audit/m7-parity.md) sorts every leftover in the 72 rows not yet
done or dropped into build (101 small, 23 medium), drop (24), API change (12), decide (11 questions)
and already done (29 stale notes), lists what the checklist misses, and proposes five rounds (A: old
links, shell and deploy; B: requests and Inbox; C: task panel, thread, documents and runs; D:
projects, agents, org, goals and recurring; E: Tier 2 depth), then the responsive pass. It also found
that `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` isn't in `deploy/docker-compose.yml` yet (see the memory
row above), and that `ui-new` has no way to turn on `enableAgentChat`.

The audit's eleven questions were answered on Oct 28 ([decision 39](decisions.md#39-decisions-from-the-m7-audit)),
and each slice does the phone layouts for its own screens rather than a separate responsive pass.

Progress:
- **Round 1 (Oct 28), complete:** A (old links, shell, user profile, the installable app and
  service worker, deploy fixes; decision 41), B (requests and Inbox, the aging shelf; decision 40),
  C1 (task panel, thread, documents, task list) and C2 (runs and workspaces) (decision 42). Phone
  layouts built for N1 on detail pages, M1–M4, M6, M7, M10 and M11.
- **Round 2 (Oct 29), complete:** D (agents, projects, goals, recurring, the outside-agent invite,
  phone M12 and M13; decision 45), E (tier 2 depth and the plugin compatibility stylesheet; decision
  46), cases (C1, C2, C5; decision 43) and status cards (decision 44; no real update yet).
- **Left after round 2:** the rows still `partial` in [capabilities.md](inventory/capabilities.md):
  shell leftovers, `tasks/feedback`, four project rows, `workspaces/files-git`, `runs-adapters/runs`,
  `approvals/tool-review`, `documents-artifacts/library`, company settings, skills, apps, status
  cards, onboarding (Copilot and gateway paths) and sign-in flows. Also: status cards' open question
  (decision 44), and small leftovers in decisions 43 and 45 (the Workspaces summary card, the phone
  toolbar width, the project header on phones).
- **Round 3 (Nov 2–3), complete:** run detail and agent chat (votes, briefing sources, read state
  and unread dots, board 18's entry point), Apps leftovers without voice (decision 46), company
  settings and skills (decision 46), status cards with real updates (decision 44, decided), and the
  agent YAML editor with onboarding's gateway path (decisions 36, 47). Projects lifecycle and
  membership closed on review. Speko voice is on hold.
- **Left after round 3:** `documents-artifacts/library` (waits for upstream project documents,
  decision D), the sign-in flows (need an instance that requires sign-in to check live), and
  `shell/coordinator-workspace` (to investigate and design, 3.16). Still open from earlier: the
  Workspaces summary card (mounted Nov 16), the phone toolbar width (`.tv-toolbar--phone` is 394px at 390; fixed
  Nov 8), the project header on phones (built Nov 11, `projects/phone-header`: the M1, M12 and M13
  header, with the name opening the dock's Tasks switcher, status and date in the crumb line, search
  and More, the description on Overview, key numbers and the agents on it, and Overview, List and
  Docs), and the agent page's "From connections" instructions (built Nov 8:
  the Instructions page lists each active connection's instructions).
- **Upstream changes to integrate:** the [table below](#upstream-changes-to-integrate), from the
  Nov 3 audit of every sync report since Oct 15 and the Nov 3 sync.
- **Round 8 (Nov 13), complete:** the Nov 13 sync's lines. A: personal request routing and
  decision owners (U133, U134; [decision 53](decisions.md#53-requests-are-routed-to-a-person)). B:
  the Secrets redesign (U135). C: Move it forward now, Try again on a rejected model, recovery
  wording, drag-ordered starred agents (U138, U139, U144, U145, U149). D: connected app skills,
  save warnings, instruction file rename, time zone and five checks (U137, U140–U143, U146–U148,
  U150). U136 (app views in chat) deferred. Browser checks ran against mocked data (no :3100).
- **Round 9 (Nov 14), complete:** the Nov 14 sync's lines. A: queued runs wait instead of looking
  live, refused Retry, discarding agents' queued messages (U151, U152, U162). B: app tool progress,
  app form questions, server actor names, composers above the keyboard (U154, U155, U161, U166). C:
  background task saving, one random-id helper, plugin first save, Ollama names (U153, U160, U164,
  U165). D: Tailscale networks and SSH on the agent's AI account (U156, U157). E: the pasted-server
  sign-in step, machine sign-in, GitHub bot sponsors (U158, U159, U163). Browser checks used mocked
  data; U166 still needs a real tablet.
- **Done (Nov 14): help text behind info icons.** Step 0 (shared `info` props) and five area
  agents applied the [audit](audit/info-tip-sweep.md): about 600 changes across the app, including
  the rewrites checked against the server. Leftovers: a few hover-only `title=` texts on buttons
  (`ChatBinding.tsx`, `QueuedMessages.tsx`, `TaskModal.tsx`, `TaskNotices.tsx`) and
  `AppExtras.tsx`'s remove-sheet reason; the not-found page's "Not built yet" heading; the New status
  card dialog's example buttons overflow at 390px (older); `RunTrace.tsx`'s admin note kept visible.
  Three settings the server ignores keep their controls with "Not used by the server yet."
  ([upstream-fixes](../../fork/upstream-fixes.md) 30–32). Original item below.
- **Done (Nov 16): stage 1 polish leftovers** (`polish/stage1-leftovers`). The info-tip sweep's
  leftovers: the queue's Steer, Interrupt and Interrupt and send buttons and ChatBinding's Discard
  explain themselves in tap-open tips instead of `title=` (the countdown's Cancel is now "Keep
  queued", which is what it does); the task modal's Dock uses the app's tooltip; a private blocker
  says "Private: you don't have access." in view; the Sheets remove rule is a visible state line;
  the catch-all page is a plain "Page not found" inside the shell (was "Not built yet"); the New
  status card dialog's examples wrap at 390px. The Workspace summary card is mounted on the
  Workspaces tab (decision 45). The Nov 12 copy was already fixed in the Nov 14 sweep and checked
  against the server (`heartbeat/workspaces.ts`). Task checkouts shows its controls, with a note, when
  a storage plugin keeps the policy in force with Isolated workspaces off; that's only when the
  project has a workspace with a folder or repository (`checkoutsInForce`, from `heartbeat.ts` and
  `project-workspace-provider.ts`). Not checked live: the Sheets line and the private blocker row.
- **Done (Nov 16): pages that break when a rename changes their address** (`shell/rename-sweep`).
  Found on the agent page (fixed in `agents/AgentPage.tsx`). The sweep found two more: projects (the
  `urlKey` follows the name) and the company prefix (a managed instance re-derives it on a company
  rename and re-keys every task and case identifier). Both now keep their page and move to the new
  address with the tab, query and fragment, and an older history entry with the old key still
  opens the record for the rest of the session (`lib/renamed-address.ts`). An agent renamed while a
  run is open keeps the run. Goals, recurring tasks, skills, plugins, profiles and the rest use ids,
  so they aren't affected. Gaps: [decision 56](decisions.md#56-old-addresses-break-after-a-rename).
- **Done (Nov 16): a Playwright smoke suite** (`test/e2e-smoke`). `corepack pnpm --filter
  @paperclipai/ui-new test:e2e` runs `ui-new/e2e/` against a production build on :5184 (about 30 s;
  `E2E_DEV=1` uses the dev server, several times slower) with a fake API (`e2e/fixtures/`): every
  request answered from typed fixtures, every write recorded and asserted, and a request with no
  fixture fails the test. 14 journeys at desktop (1366) and phone (390) width: sign in, the shell
  and New task, tasks (list, panel, inline status, comment, answering a question, the run modal),
  Inbox triage, the project dashboard and Docs, agent chat, and a settings save with its unsaved dot.
  `E2E_LIVE=1` runs read-only journeys against TES on :3100 (writes still faked); not yet run
  against real data. Not covered: a task from created to done in one test, live-event updates,
  uploads, drag and drop, plugins. See `ui-new/README.md`. Two app bugs found, below.
- **Done (Nov 16): two sign-in bugs the smoke suite found** (`auth/session-gate-fixes`).
  1. A fresh load bounced through sign-in, and then New task didn't send for up to 30 s. The gate
     took a session read that hadn't started yet for "signed out" (it waited on `isLoading`, now
     `isPending`: `gateLoading` in `lib/session.tsx`), and the write queue only trusted a session read
     after the gate mounted, which never happened after signing in (now: read from the server since
     the page loaded, `sessionChecked`; a session restored from the offline cache still can't send).
  2. Sign-in dropped `?next=`: `routes/SignIn.tsx` now fixes the destination before its awaits and
     navigates once.
  The suite's expected failure and its 31 s workaround are gone; `e2e/auth.spec.ts` covers both
  (32 journeys pass).
- **Done (Nov 16): the last two partial rows.** The sign-in flows are marked done (the user's
  call; the flows the local_trusted test instance can't reach stay unit-tested). The Artifact
  library is done for stage 1: its project section no longer waits on upstream project documents,
  which are now a new feature ([3.4](#34-project-knowledge-base)).
- **Done (Nov 16): two user requests.** Unsaved-change dots on every staged settings form
  ([decision 54](decisions.md#54-unsaved-changes-show-as-lit-dots)), and a build line under You in
  the nav showing the UI and server commits (`shell/misc`).
- **Done (Nov 15): Round 10.** Three agents. A: foldable subtasks under the nav's recent tasks
  (U167). B: retry attribution, a note on every plan Request changes, Interrupt hand-off counted as
  sent, agents' case and status links (U169–U171, U173). C: the legacy → Paperclip Runner switch,
  found on the deployment. Switching now shows the Runner's settings before saving, valued as the
  server will translate them and editable; the switch, those settings and other edits save in one
  `PATCH` (one revision); settings the Runner can't honor are listed as left out. After the save, or
  any harness or runner change, the form resets to the saved settings, so nothing stays pending
  (before, the old harness's fields showed as 9 phantom changes). `agents/runner-switch-model.ts`
  mirrors `server/src/services/agent-runner-selection.ts` (the per-harness translations,
  `claudeRunnerUnsupportedSettings`, the Runner configuration warnings): check it at each upstream
  sync when those change. Browser checks used mocked data.
- **Open (Nov 12): help text behind info icons** ([decision 52](decisions.md#52-help-text-goes-behind-an-info-icon)).
  An app-wide sweep: every card description, row `help`, form `Field` help and similar hint
  paragraph that says what something is for moves into an `info` tip, and is rewritten where it
  misleads. State, empty-state, disabled-reason, save-status and error text stays visible. First
  done: `ui/InfoTip.tsx` and project settings → Code and workspaces. Left: everything else (about
  210 `SettingsCard`s, 170 `SettingsRow`s and 140 note lines, Nov 12 count); split by area, one
  agent per area, and check phones (tap to open). Tip text is plain (no links or controls); a link
  goes in the visible note. Found on Nov 12, for the sweep: `NewProjectDialog.tsx` and
  `ProjectDashboard.tsx` still say that without code "Agents work in a folder Paperclip manages for
  the project" (wrong: with no workspace, runs use the agent's folder or a per-task one); the
  workspace form's commands help still says "task checkouts"; and a project created with a
  workspace storage plugin applies its task-checkout policy even with Isolated workspaces off,
  while the Task checkouts card hides those controls then.

##### Upstream changes to integrate

**Open rows:** U177 and U178 (to build) and U181–U189 (to check) are [BRA-176](/BRA/issues/BRA-176); U136 (app views) is [BRA-191](/BRA/issues/BRA-191).

`ui-new` kept adopting upstream's changes, not just staying compatible. Every sync change that
affected the board got a line here, with an outcome, before `new-ui` (now `main`) moved. Each
capability row's "Upstream sync" note links its line here. The last sync was 2026-11-17 (U177–U181);
since the hard fork, lines come only from changes the upstream watch cherry-picks.

Integration round 1 (Nov 5): four agents, `integrate/tasks` (U1, U2, U6, U15–U18),
`integrate/inbox-shell` (U3, U4, U14, U32, U33), `integrate/agents-runs` (U7, U10, U11 links, U19,
U22, U25, U27, U35, U37) and `integrate/chat-apps` (U5, U8, U9, U20, U21, U23, U24, U26, U28–U31,
U34).

The Nov 5 sync (`adb49a443..d3713d827`, [report](../../fork/sync-reports/2026-11-05.md)) added U40–U56
and folded its read-side change into U13.

Integration round 2 (Nov 5): four agents, `integrate/transcripts` (U41 check, U42, U43),
`integrate/task-state` (U40, U44–U47), `integrate/composer-requests` (U48, U50, U49 check) and
`integrate/settings-checks` (U56; U52–U55 checks). U13 with U51 follows as its own agent.

The Nov 7 sync (`d3713d827..f6cb3e43f`, [report](../../fork/sync-reports/2026-11-07.md)) added U57–U80,
and recorded upstream's Coordinator-first old UI on U36.

Integration round 3 (Nov 8): four agents, `integrate/task-run-state` (U62, U63, U64, U79 check),
`integrate/task-thread` (U58, U67; U60 and U68 checks), `integrate/chat-lists-routines` (U57, U59,
U65; U61, U69 and U80 checks; the phone toolbar width) and `integrate/agents-apps` (U70, U72; U71,
U73–U75 and U77 checks; U11's remaining differences and "From connections"). The collapsed request
cards and Inbox grouping from U36 follow once their artboard is approved.

Integration round 4 (Nov 9): `inbox/request-cards` builds the collapsed request cards and Inbox
grouping from U36 ([board 14b](design/boards.md#board-14b)), and `integrate/run-leftovers` adds the
compaction divider to the run modal (U58) and the pending-resume wording (U63).

The Nov 9 sync (`f6cb3e43f..3ef45fdd9`, [report](../../fork/sync-reports/2026-11-09.md)) added U81–U92.
Most of the range is server-side restart recovery; the board-facing lines are the stalled-dependency
notice, the blockers a waiting Retry names, confirming that an unrecorded owner stopped, auto-steered
queued follow-ups, and the environment-delete warning.

Integration round 5 (Nov 9): `tasks/recovery-notices` (U81–U83, U91 check), `steering/auto-steer`
(U84, U86) and `settings/sync-leftovers` (U85, U88, U89; U87 and U90 checks) settle every Nov 9 line.
Small follow-ups they found: workload counts (`workload/workload-model.ts`) treat a private (locked)
blocker as open, and the project dashboard and task list (`projects/dashboard-model.ts`,
`tasks/list-model.ts`) name a locked blocker with no identifier as `undefined`; on a phone-sized
window, a mouse click on an environment row's More actions once opened the delete dialog directly
(a touch tap behaves), worth checking in `ui/Menu`.

The Nov 10 sync (`3ef45fdd9..bf0220d34`, [report](../../fork/sync-reports/2026-11-10.md)) added
U93–U111. Most of the range is server-side again (restart and storage-outage recovery, about 35
performance commits, chaos and eval tests). The board-facing lines centre on the task's interruption
notice: confirming that an unidentified run stopped, the original-host containment form, a Retry that
always starts or says why, and named setup failures and rejected models. Beside them: approved app
calls waiting for sign-in, Markdown and thumbnails in queued rows, roster filters, the parent task in
the header, per-agent interaction permissions and the live run's status message. Suggested grouping
for the next round: task notices (U93–U98, U102), requests and steering (U99–U101, U107), and agents
and the header (U103–U105).

Integration round 6 (Nov 10): `tasks/notices-3` (U93–U98, U102; U96 check), `requests/queue-live`
(U99, U100, U107; U101 check) and `agents/roster-permissions` (U103–U105) settle every Nov 10 line.
Found along the way, and fixed Nov 10 (`tasks/switch-fix`): opening another task in place failed while
the Activity section was mounted, because the composer's unmount cleanup read its task through a
`<Show>` accessor that had already let go (since Oct 26); a send that finished after a switch could
also post to the new task and wipe its draft. The composer, chat composer and Runner goal now read the
task once. Also fixed: a private parent in Details shows as a lock, the dashboard words
`confirm_run_stopped` and `confirm_owner_stop`, the agent header and Profile read "Finishing setup"
during a setup check, `issue.run_stop_confirmed` has a label, and the thread's run row shows the
failure cause.

The second Nov 10 sync (`bf0220d34..4baff8322`, [report](../../fork/sync-reports/2026-11-10-2.md))
added U112–U125. Most of the range is server-side again (restart recovery, about 20 performance
commits, eight migrations, five of them indexes). The board-facing lines: a project's own environment
(U112; its read was fixed in the sync, since migration 0464 moves it out of the policy), pull
request previews on links, agent plugin tabs by environment, revealing a gateway token an agent
created, and smaller chat and queue fixes. Suggested grouping: projects and agents (U112, U114,
U121), the thread (U113, U119, U120) and queues and apps (U115, U117, U118; U122 check).

The Nov 11 sync (`4baff8322..c8ae02e5c`, [report](../../fork/sync-reports/2026-11-11.md)) added
U126–U132. Most of the range is server-side again (about 30 native runtime and Runner fixes, ACPX
0.22.0, Better Auth 1.7.16 with migration 0465). The board-facing change is U126: upstream removed the
project run environment that U112 had started adopting (migration 0466) and locked a project's storage
at creation, so U112 is closed as superseded. The sync only dropped the `Project.environmentId` reads;
until U126 is built, "Runs on" in project settings saves nothing and moving a core project to plugin
storage gets `409 project_storage_locked`. Beside it: messages a starting run's first turn takes show as
sent, the parent crumb without its ID, the full-disk file-recovery note, and smaller checks. Suggested
grouping: projects (U126), the thread and notices (U127–U130), apps (U131, U132).

Integration round 7 (Nov 11): `integrate/projects-agents` (U126, U114, U121 check; the locked-blocker
counts and names from round 5; the project header on phones), `integrate/thread-tasks` (U113, U119,
U128, U129; U120 and U130 checks) and `integrate/queues-apps` (U115, U127, U131; U117, U118, U122 and
U132 checks; the phone-width menu click). Beside them, `onboarding/runner-choice` fixes the Connect
Claude dialog closing when onboarding's company record refetches on window focus (a keyed `Match` on
the company object), and adds an explicit Runner choice (Paperclip Runner or legacy) to onboarding,
New agent and the agent's Runtime settings, since Claude on the Paperclip Runner fails verification in
the Docker image (upstream fix 28, #20710).

Round 7 is complete (Nov 11): all four branches are merged, and every line through U132 has an
outcome. Gaps: [decision 50](decisions.md#50-gaps-found-in-integration-round-7).

The Nov 13 sync (`c8ae02e5c..2659ff1d2`, [report](../../fork/sync-reports/2026-11-13.md)) added
U133–U150. Most of the range is server-side again (about 170 native runtime, Runner, recovery and
Retry fixes; 12 migrations). The large board-facing change is personal request routing (U133, with
its decision owners in U134): requests now belong to a person, the Unassigned pool or the company,
and the old Inbox opens on the viewer's own. Beside it: the Secrets redesign (U135), MCP Apps views in
the task chat (U136), connected-app skills to review (U137), Move it forward now (U138), and smaller
task, agent and chat lines. Decided Nov 13: U133, U134 and U135 are built (For you as the Inbox's default, and upstream's Secrets layout); U136 is deferred until an app with a view is in use. Suggested grouping: requests
(U133, U134), tasks and the thread (U138, U139, U145, U146, U149), and agents, apps and
settings (U135, U137, U140–U144, U147, U148, U150).

The Nov 14 sync (`2659ff1d2..68d5c9c12`, [report](../../fork/sync-reports/2026-11-14.md)) added
U151–U166. Most of the range is server-side again (87 fixes and 44 perf commits on the runtime, Runner,
recovery and dispatch; 9 migrations). The board-facing changes: a task waiting for an agent's slot no
longer looks live and shows its place in line (U151), a refused Retry says why (U152), new tasks save
in the background (U153), connected apps show live progress (U154) and ask form questions in the chat
(U155), Tailscale networks for SSH environments (U156), SSH environments on the agent's AI account
(U157), and a redesigned sign-in step with machine sign-in for pasted MCP servers (U158, U159).
Nothing changes request routing. Decided Nov 14: U153, U156 and U159 are built (U159 after U158).
Suggested grouping: tasks and the thread (U151–U155, U161, U162, U166), connections and environments
(U156–U159, U163), and small fixes (U160, U164, U165).

The Nov 15 sync (`68d5c9c12..49a2b7b24`, [report](../../fork/sync-reports/2026-11-15.md)) added
U167–U174. Almost all of the range is server-side (warm-session handover, recovery, database
connections, Runner turns; no migrations). The board-facing changes: foldable subtasks under recent
tasks (U167, done), who started a retry run (U169), a revision note for every plan Request changes
(U170), and the Interrupt hand-off wait (U171). U168 was checked in the sync: ui-new isn't affected.

The Nov 16 sync (`49a2b7b24..537b0408b`, [report](../../fork/sync-reports/2026-11-16.md)) added
U175 and U176. Almost all of the range is server-side again (recovery, wake queue, dispatch, saved
sessions, the Runner; 2 migrations), including the fix for a Claude reply that quotes "Please run
/login" failing its run (#21921). The board-facing change: pull request link status on page load
from a database cache (U175, done Nov 16). U176 is left out.

The Nov 17 sync (`537b0408b..79c8cf8b6`, [report](../../fork/sync-reports/2026-11-17.md)) added
U177–U181. Most of the range is server-side (Runner and native-runtime fixes from restart-chaos runs,
Cloud-only analytics, Gmail and Calendar tools on Google's REST API that nothing calls yet; 1
migration). The board-facing changes come from Google's restricted-scope review: deleting the data a
connection read (U177) and a data-use disclosure before Google's consent screen, now also on
Reconnect (U178). U179 was checked in the sync: ui-new's Inbox count was already the signed-in
person's.

Outcomes: **build** (an agent builds it), **decide** (a question for the user first), **check**
(verify, then build or close), **design** (needs boards first), **left out** (with the reason),
**deferred** (decided not now, with what would bring it back), **done**. When a line is built or settled, mark it done or left out here and in its row.

The audit (Nov 3) found the Oct 15–26 syncs mostly built. The gaps start with the Oct 22 sync. Many
were noted on `done` rows as "Upstream sync …" without being built or recorded as a to-do. The
follow-ups that decisions 47 and 48 listed are moved here.

| # | Change | Sync | Upstream | Row | Outcome |
| --- | --- | --- | --- | --- | --- |
| U1 | **Monitoring status.** Tasks and search results carry `displayStatus`, which adds `monitoring` (an agent's task waiting on a saved monitor, with no run, reviewer or recovery). Lists and search filter by `displayStatus=`, and search returns its facet counts. The stored `status` is unchanged and is still what people set. | 11-03 | #18624 | `tasks/views`, `tasks/organize`, `tasks/properties`, `inbox-search/search` | done (Nov 5, `integrate/tasks`): a hollow Ion capsule, a Monitoring column and group, search facets; the picker sets `status`. Compact lists drop `displayStatus` (upstream candidate 24), so lists make one extra `displayStatus=monitoring` read until that's fixed. Every screen that shows a task's status shows it (follow-up, Nov 5); reads outside the task lists use the same workaround (`markMonitoring`) |
| U2 | **Provider and workspace failures** on interrupted tasks (`interruption.providerFailure`, `workspaceFailure`) and in run results. `readProviderFailure` is a runtime export. | 11-03 | #18622, #18770 | `tasks/recovery`, `runs-adapters/runs` | done (Nov 5): the task notice (`integrate/tasks`) and run detail (`integrate/agents-runs`); one shared notice, `ui/ProviderFailureNotice.tsx` (follow-up, Nov 5) |
| U3 | **`GET …/inbox/mine`**: the Updates tab in one read, with each source's errors. Read marks now refresh only the reader's own lists. | 11-03 | #18790 | `inbox-search/triage` | done (Nov 5, `integrate/inbox-shell`): Updates reads it, with each source's error above the rows; Cleared keeps the two list reads (the snapshot has no archived form) |
| U4 | **`boardBootstrap` on the session**: companies and board access with the session, read through `readBoardBootstrap`, to seed those reads on first load. | 11-03 | #18790 | `shell/company` | done (Nov 5, `integrate/inbox-shell`): seeds companies and board access; local_trusted gets no bootstrap |
| U5 | **AI connection account identity** (`…/ai-connections/:id/identity?grantId=`): the signed-in account and organization. | 11-03 | #18653 | Apps and tools | done (Nov 5, `integrate/chat-apps`): an Account panel on connected Claude subscriptions |
| U6 | **`sortField=created`**: server sort by created, kept in the URL, stable paging. `ui-new` always sends `updated` and sorts on the client. | 11-03 | `946735d03` | `tasks/organize`, `routines/run-now + /history` | done (Nov 5, `integrate/tasks`): sort sent to the server and kept in the URL |
| U7 | **Instructions bundle settings** (external folder, entry file; "Not yet" in decision 29), sending `requireExistingEntry`. | 11-03 | #18378 | `agents/instructions` | done (Nov 5, `integrate/agents-runs`): the panel already existed; external changes now send `requireExistingEntry` |
| U8 | **"Started by run"** on routine runs (`RoutineRun.createdByRunId`), linked to the run. | 11-03 | #18772 | `routines/run-now + /history` | done (Nov 5, `integrate/chat-apps`) |
| U9 | **Per-connection reads** on App detail: `…/review-counts` and `…/profile-configuration` instead of the company-wide attention and profiles reads. | 11-03 | `58308a3e6`, `554a770c6` | Apps and tools | done (Nov 5, `integrate/chat-apps`); the Advanced pages keep the company-wide profiles |
| U10 | **`agents:read` permission** (migration 0423): redacted configuration reads for agents. Check how Permissions, trust and the YAML editor handle a 403, and whether the grant should be listed. | 11-03 | #18766 | `agents/permissions`, `agents/configuration-yaml` | done (Nov 5, `integrate/agents-runs`): board users never get the 403 (the gate is for agents); the YAML editor explains one. Listing the grant read-only from `access.grants` is possible; adding or removing it has no API |
| U11 | **The old UI's refined agent page:** Activity, Runs, Costs and Budgets inside the agent; an agent history dialog; direct reports and allowed connectors panels; the identity card dropped. Its new URLs `/agents/:id/identity` and `/activity` aren't mapped in `SECTION_ALIASES`. | 11-03 | #18378 | `agents/overview`, `agents/audit`, `agents/revisions` | links done (Nov 5, `integrate/agents-runs`): identity → Instructions, activity and audit → History, runs and costs → Budget. The identity card (creator and signing key) is removed; "Created … by …" moved to the Profile footer, and the signing key is dropped, as upstream did. The rest to compare: the agent's report lists 12 differences. Compared Nov 8 (`integrate/agents-apps`): built New task (assigned to the agent) in the settings header menu, and recent runs filtered by status with "Show all runs" (last 200). Not built: the old Activity tab's filters, cost ranges other than this month, the overview's stat tiles and recent tasks (the task list has no assignee filter in the URL) |
| U12 | **Cursor Cloud** as a Paperclip Runner provider (experimental; repository or cloud environment, per-turn, only `CURSOR_API_KEY`). | 11-03 | #18068, #18069 | `agents/hire`, `agents/runtime` | left out for now (decided Nov 5): revisit with the Runner's managed-provider select (decision 45) |
| U13 | **Writes and reads that survive outages.** Writes: autosave, comments, new tasks and decisions queued and replayed with their idempotency keys; receipt recovery (`X-Paperclip-Receipt-Only`); request answers re-read interactions after an uncertain result. Reads (added by the Nov 5 sync, U51): an allowlist of approved reads persisted across reloads for 24 hours per user and company and dropped on a build change; component reads that keep loaded data and retry through the connectivity policy (`useResilientFetch`); run log chunks kept across stream changes; read errors always shown. `ui-new` only shows a reconnecting notice. | 10-29, 11-05 | #15754, #17960, #18825, #18822 | `shell/live-updates`, `tasks/interactions` | done (Nov 7, `integrate/resilience`), with U51. Writes (comments, explicit document saves, new tasks without attachments, request answers, decisions) queue in local storage per user and company, replay one at a time with their keys, and recover a lost answer by key or read-back; queued and failed writes show where they were made, with a sticky notice. `X-Paperclip-Receipt-Only` is honoured only by project creation, and request answers take no idempotency key, so those recover by re-reading. Not queued: verdicts, dismiss, approvals, routine actions |
| U14 | **Retry on interrupted tasks in the Inbox**: interruption state and Retry on Inbox task rows, as the task list has. | 10-22 | `d33b40a5c` | `inbox-search/triage` | done (Nov 5, `integrate/inbox-shell`): on Updates rows and failed-run alerts |
| U15 | **Subtasks an agent creates, shown inline** in the task feed. | 11-01 | #18320 | `tasks/thread` | done (Nov 5, `integrate/tasks`): subtasks and follow-ups as linked cards in the thread |
| U16 | **Batched run reads** (`GET /issues/:id/runs?runIds=`, up to 100). | 11-01 | — | `tasks/thread` | done (Nov 5, `integrate/tasks`), except the watchdog's per-run read: the batched read has no `outputSilence` |
| U17 | **Image gallery** in task documents. | 11-01 | `cd5f93055` | `documents-artifacts/documents` | done (Nov 5, `integrate/tasks`): a gallery with arrows, kept in the address as `&image=N` |
| U18 | **Routine tasks filter and Needs attention:** `?originKind=routine_execution`, and Needs attention from `GET …/attention/tasks`. Old `/issues?originKind=` links aren't mapped. | 11-01 | #18317, #18323 | `tasks/organize`, `shell/misc` (old links) | done (Nov 5, `integrate/tasks`): old links already work; a "Recurring task runs" filter (the Recurring view can't filter or group all routine-made tasks). Needs attention left out: no `ui-new` task view shows it |
| U19 | **Run events `?view=conversation`** and `alignStartToRecord` on the log, instead of reading everything from offset 0. | 10-26 | #17593, #17756 | `runs-adapters/runs` | done (Nov 5, `integrate/agents-runs`): the log tail starts on a whole record. `?view=conversation` is in `api/runs.ts` but fits only the thread's older-run history (not built) |
| U20 | **Chat history newest first:** the 20 newest comments (`oldestCommentId`), older ones on scroll. `ui-new` pages forward from the oldest. | 11-01 | #18358 | `agent-chat/history + /handoff` | done (Nov 5, `integrate/chat-apps`) |
| U21 | **Resume a saved AI sign-in setup** (`GET …/ai-connections/login/:sessionId/setup`). | 10-29 | #17737 | Apps and tools | done (Nov 5, `integrate/chat-apps`): Claude only, as `ui-new`'s sign-in dialog is |
| U22 | **Kimi Code and Antigravity in New agent** (Runner candidates through `candidateHarnesses`, operator-gated), with labels for `kimi_runtime` and `antigravity_runtime`. | 11-01 | `b866fa4bd`, `09c05c550` | `agents/hire` | done (Nov 5, `integrate/agents-runs`): Kimi Code with `enableNativeRunner`, Antigravity only when `candidateHarnesses` admits it |
| U23 | **Workspace file source label** ("Live workspace" or "Saved copy from …", from `data.workspace.source`). | 11-01 | #18403 | `workspaces/files-git` | done (Nov 5, `integrate/chat-apps`) |
| U24 | **GitHub "Retry access"** banner with a link to the installation settings (`github_installation_required`). | 10-26 | `3edba1157` | Apps and tools | done (Nov 5, `integrate/chat-apps`) |
| U25 | **Runner Test re-qualifies** the saved computer (`qualify-runner`), not only the environment test. | 10-26 | `f0877a9c7` | `agents/runtime` | done (Nov 5, `integrate/agents-runs`) |
| U26 | **Case types** (`GET …/cases/types`). There's no case list (decision F); check whether Group: Case needs it. | 10-22 | `505e1a558` | `cases/browse` | left out (Nov 5): Group: Case uses each case's own type, and nothing filters by type |
| U27 | **Kimi progress channel** (`payload.update.channel`) in native transcripts. | 11-01 | `59da15066` | `runs-adapters/runs` | closed (Nov 5): the channel is only in the old UI's database-event transcript, which `ui-new` doesn't port |
| U28 | **Live update interests:** `live.hello` and `live.interests` for run events, and `live.resync` with `controller_change`. | 10-29, 11-01 | #17456, #18518 | `shell/live-updates` | done (Nov 5, `integrate/chat-apps`), with the read-mark narrowing and Updates refreshing on run changes. A view that streams a run's transcript must hold `useRunInterest` |
| U29 | **Plugin bridge retry policy**: upstream's backoff, keeping the last good data. `ui-new` retries twice. | 10-29 | — | `shell/plugins` | done (Nov 5, `integrate/chat-apps`); `Retry-After` isn't honoured (`ApiError` keeps no headers) |
| U30 | **Plugin task side panels** opened by hand while the agent is idle and on runtime activity (`?view=plugin-panels`), availability checked with `runId` and `issueId` instead of polled. | 11-01 | #18131, #18363 | `shell/plugins` | done (Nov 5, `integrate/chat-apps`) |
| U31 | **`expectedVersionId` on ordinary Studio saves** and deletes, with a notice on 409. | 11-01 | #18334 | Skills | done (Nov 5, `integrate/chat-apps`) |
| U32 | **Nav counts from `GET …/attention/summary`.** | 11-01 | #18323 | `shell/navigation` | left out (Nov 5): the summary still counts requests on the aging shelf, which Needs you folds away, and gives no shelf count, so it can't be the nav's count (decision 24). The nav keeps the feed |
| U33 | **Decision history in the Inbox** (`GET …/attention/history`, cursor-paged). | 10-29 | #17983 | `inbox-search/triage` | done (Nov 5, `integrate/inbox-shell`): a History tab at `/inbox/history` with filters; covers interactions and Decisions, not approvals |
| U34 | **Chat task default**: an unassigned task made in chat goes to the chat's agent. Check `ui-new`'s chat task creation. | 10-29 | #17983 | `agent-chat/history + /handoff` | checked (Nov 5): no conflict; a suggested task in a chat now names the chat's agent |
| U35 | **Onboarding** against the new approval-before-tasks and first-task rules (server-only changes). | 10-29 | #17914, #17940 | Companies and onboarding | checked (Nov 5): matches |
| U36 | **The Coordinator workspace**, and the requests it uses (`pending-questions`, `decision-receipts`, `chat-handoffs`, document revisions, `attention/history`, `workspace-preferences/me`). Since Nov 7 it's the old UI's default for everyone: "Needs you" is renamed Inbox, Mine, Unread, Recent, Blocked and Everything move inside Tasks, All tasks is the first-visit default, and Classic is a per-person opt-in (`classic_workspace_enabled`). | 10-29, 11-01, 11-07 | #17983, #19360, #19363, #19393 | `shell/coordinator-workspace`, `inbox-search/triage`, `tasks/views` | decided (Nov 8, after using it on TES): `ui-new` keeps its own layout, and the Coordinator workspace isn't ported. Two of its ideas come into the Inbox: a minimal collapsed state for every request card, with Collapse all, and grouping by task, agent or project. Designed as [board 14b](design/boards.md#board-14b) (approved Nov 9) and built Nov 9 (`inbox/request-cards`): slim rows for every kind with Collapse all, Group by task, agent or project (plus a Paperclip group for what Paperclip raised), arrow keys, remembered per company on the device. API gaps: History items carry no execution status (no Partly applied / Failed there), the feed doesn't say which kind of confirmation or a budget's scope and amounts, and a decision's proposer is known only once it loads. Earlier (Nov 7): Inbox separate from Tasks (board 14), `classic_workspace_enabled` ignored, as decision 47 did the Coordinator preference |
| U37 | **Recheck the mirrored effort tables** after the model catalog refresh (decision 13's rule). Probably handled on Oct 26, not confirmed. | 10-26 | #17809 | `tasks/run-control` | done (Nov 5): Codex's `gpt-5.6` alias and case, and Claude and Grok efforts on the Runner, fixed |
| U38 | **Unread chat dot on phones.** | 11-01 | #18374 | `agent-chat/history + /handoff` | done (M7 round 3, status cards: the dock's Agents entry) |
| U39 | **Stale decision text:** decision 1 named pipelines (removed upstream), decision 4 the removed "Run with provider trace" button. | 10-22 | `907774889`, #17211 | — | done (Nov 3) |
| U40 | **Provider usage limit on the task.** Codex and Claude rate-limit windows are saved per agent in `GET …/agents/:id/runtime-state` → `stateJson.providerRateLimits` and shown as a "Usage limit" line under the assignee ("5h 78% · resets 15:40", "Limited until …", "using credits") with a popover of every window. The `agent.runtime_state.updated` live event refreshes it; the summary rules are runtime exports of `@paperclipai/shared` (`summarizeProviderRateLimits`), so `ui-new` copies them. While a limit is active, the agent's queued runs wait as `provider_limit_wait` and the task says "Waiting for usage limit reset". | 11-05 | #19270, #19246 | `tasks/properties`, `agents/runtime` | done (Nov 5, `integrate/task-state`): a Usage limit line under the assignee with a popover, a row on the agent's Runtime section, and held or waiting run labels. The scheduled-retry property can't tell a usage-limit wait from a pool wait (`IssueScheduledRetry` has no `wakeReason`) |
| U41 | **Approving a harness-proposed plan.** Planning runs put Codex and Claude into native plan mode; a completed proposal becomes the task's Plan document and a `request_confirmation` (also on standard tasks). Approve resumes the agent, Request changes sends the reason back; receipts read "Approved Plan v1". | 11-05 | #19291 | `tasks/interactions`, `documents-artifacts/documents + /annotations` | checked (Nov 5): the pending card and the Plan document read well; settled cards read "You approved Plan vN" (with the actor, as other settled lines do) and link to that revision (follow-up, Nov 5). The live flow needs a real planning run |
| U42 | **Task-chat transcript upgrades:** tool rows that say what ran and how it went; Claude subagents as a collapsible tree; an inline diff for every file edit (`diffTruncated`); Codex reasoning summaries as headline bullets; hook and auto-review decisions as governance rows; harness status notices as chips; a warning at the top of the run when an MCP server failed to start; dedicated rows for web searches, model switches, waits and verification checks; the agent's native plan as a checklist card above the composer. | 11-05 | #19252, #19262, #19264, #19265, #19266, #19267, #19269, #19271, #19289 | `runs-adapters/runs`, `agent-chat/history + /handoff`, `tasks/thread` | done (Nov 5, `integrate/transcripts`): in the run modal and the chat's live reply, with a plan dock above the chat composer. Not built: the dock's file-change totals |
| U43 | **Re-sync the copied runner parser** (`ui-new/src/runs/paperclip-runner-parser.ts`): the `plan_proposal` family, the `streaming` status, `diffTruncated` on file changes, and rate-limit notices kept out of the transcript (`isProviderRateLimitNotice`, a runtime export to copy). | 11-05 | #19291, #19269, #19270 | `runs-adapters/runs` | done (Nov 5, `integrate/transcripts`): the copy matches upstream apart from its imports |
| U44 | **One status glyph for every task view.** `blockerAttention` now comes on task summaries, search results and case task links as well as tasks and lists. A blocked task covered by an active sub-task or dependency shows the "in queue" glyph with a reason ("Blocked · waiting on active sub-task X"). `ui-new` ignores `blockerAttention`. | 11-05 | #19329 | `tasks/views`, `tasks/properties`, `inbox-search/search`, `cases/task-links` | done (Nov 5, `integrate/task-state`): one `statusLook`; a covered blocked task keeps Blocked with a segmented Ion capsule and "Waiting on active sub-task X". Not where the data lacks `blockerAttention` (parent summaries, the feed's links, the palette). The chat and project dashboard capsules use it too (follow-up, Nov 5) |
| U45 | **Stop for failed native retries:** `execution.canStop` on the projection; cancel with a saved `cancellationRequestId`, checking the run's `nativeCancellation` intent in the reply; a Stop during slow startup answers 409 `native_stop_pending` and settles later; Stop rather than Cancel for failed runs. `ui-new`'s cancel posts `{}`. | 11-05 | #18899, #19189 | `tasks/run-control`, `runs-adapters/runs` | done (Nov 5, `integrate/task-state`) in the task's Runs and thread: Stop with a saved `cancellationRequestId`, 409 as Stopping…, Cancel vs Stop labels. The run modal and chat use it too, with wait labels (follow-up, Nov 5) |
| U46 | **Recovery presentation:** the saved-work recovery step (`recoveryStep`: checking the previous run, saving its files, finishing); a persisted Retry wait (`execution.retryWait`); Retry stays unclickable while a Retry is being prepared; "Recover saved files" on native export holds (`POST …/recovery-actions/recover-workspace`, with a saved idempotency key); named restore failures handed to the board. | 11-05 | #19260, #18845, #19268, #18848, #19207, #19208 | `tasks/recovery` | done (Nov 5, `integrate/task-state`): saved-work step, Retry wait, server-held Retry, Recover saved files with a saved request key, named restore failures |
| U47 | **Setup-draft assignees aren't "paused".** For `pauseReason: "setup"` the task says the agent is still being set up (runs start when setup finishes), or links to Finish setup when the draft is parked, never Resume. `ui-new/src/tasks/TaskNotices.tsx` says "… is paused". | 11-05 | #19322 | `tasks/recovery` | done (Nov 5, `integrate/task-state`): a setup notice with Finish setup instead of Paused |
| U48 | **Enter sends in task composers.** Enter sends task replies and new tasks and Shift+Enter adds a line, keeping autocomplete and IME confirmation; `enableLegacyComposerSubmit` brings back Command/Ctrl+Enter. `ui-new` sends with Command/Ctrl+Enter. | 11-05 | #19272 | `tasks/create`, `tasks/thread`, `steering/*` | done (Nov 5, `integrate/composer-requests`): Enter sends (Cmd/Ctrl+Enter too), Shift+Enter adds a line; with `enableLegacyComposerSubmit` on, only Cmd/Ctrl+Enter sends. Until the setting loads, Enter adds a line. On phones with the setting off there's no way to type a new line, as in the old UI. The runner-goal editor keeps Cmd/Ctrl+Enter; agent chat always sends with Enter, as the old UI's does |
| U49 | **Queued receipts:** a saved card response (approval, answer, declined connection) no longer hides the user's own queued messages, and its entry carries `source.summary` ("Declined: Slack connection"). | 11-05 | #19331 | `steering/*` | done (Nov 5, `integrate/composer-requests`): fixed entries show `source.summary`; the queue scrolls |
| U50 | **Confirmation prompts as Markdown,** in compact and expanded cards and receipts. `ui-new` puts the prompt into a plain title (`request-model.ts`). | 11-05 | #18851 | `tasks/interactions` | done (Nov 5, `integrate/composer-requests`): the prompt renders as Markdown on the card, with a plain title for rows; images become references. Settled receipts show the title only |
| U51 | **Reads that survive outages** (persisted approved reads, resilient component reads, read error rendering). | 11-05 | #18825, #18822 | `shell/live-updates` | done (Nov 7, with U13): an allowlist of reads saved for 24 hours per user and company, cleared on a build change or sign-out, credentials stripped; failed reads say why on the core screens; the run log keeps its chunks through an outage |
| U52 | **Manager picker on the agent profile,** with linked agent chips, blocking the agent itself and its reports; roster status and chat cells. | 11-05 | #18716 | `agents/organization`, `agents/overview` | done (Nov 5, `integrate/settings-checks`): a link to the manager, Direct reports chips, and "Manager unavailable". Not ported: the old roster's chat-cell tooltip, row highlight and floating bulk card, and greyed-out loop managers (ui-new hides them) |
| U53 | **Google Workspace connector flag** (`enableGoogleWorkspaceConnector`, off by default, server-enforced): while it's off, Paperclip's own Google Workspace connector is hidden and blocked and the Composio and Arcade Google apps show. | 11-05 | #19247 | Apps and tools | done (Nov 5, `integrate/settings-checks`): fixed. While the connector is off, Paperclip's per-service Google tiles show only for an existing connection, and the gateways' Google apps show |
| U54 | **`membershipRole` in the company user directory** (`GET …/user-directory`). | 11-05 | #15183 | Company settings | done (Nov 5, `integrate/settings-checks`): Members still needs `/members`, but lists the directory's people and roles read-only on a 403; the GitHub bot's Access tab reads the directory |
| U55 | **Deleting a project or agent can return 409** (`project_execution_admission_pending`, `agent_execution_admission_pending`) while a run's admission is unsettled. Project concurrency limits have storage but no API yet. | 11-05 | #18746 | `projects/lifecycle`, `agents/lifecycle` | checked (Nov 5): ui-new has no project delete, and the rejected-hire delete's toast shows the server's message |
| U56 | **Project storage is fixed at creation:** no "inherit the installed default" choice, and the control is locked on a plugin-backed project (the server refuses the change). `ProjectWorkspaceProviderConfiguration.source` lost `"default"`. | 11-05 | #19036 | `workspaces/project-workspaces` | done (Nov 5, `integrate/settings-checks`): "The installed default" removed; a plugin-backed project's storage is read-only; New project offers storage when the company has storage plugins (the old UI doesn't) |
| U57 | **Agent Chat is always on.** `enableAgentChat` is a deprecated compatibility key: `getExperimental()` always returns true, stored or managed off values are ignored, and the chat routes no longer answer 404 for "disabled". `ui-new` still gates chat on the flag (`chat/use-chat.ts`, `chat-index.ts`, `ChatRedirect.tsx`, `chat-read.tsx`), shows "needs the instance's agent chat setting" (`ChatView.tsx`) and has a Features switch (`settings/app/features-model.ts`). | 11-07 | #19360 | `agent-chat/history + /handoff`, Instance settings | done (Nov 8, `integrate/chat-lists-routines`): the gate, the "Agent chat is off" card and the Features switch are gone; a 404 from the chat routes is an ordinary error |
| U58 | **Context window and Compact now** in task Properties: a Context row ("10% of 258k") with a hover breakdown of tokens, cost and compactions, refreshed every 8 s while a run is active (`GET /issues/:id/context-usage`, `IssueContextUsage` with a `compaction` state); "Compact now" (board only) queues a short run that does no task work (`POST /issues/:id/context/compact`), also while an Agent Chat waits; a finished run's `context.compacted` events become a thread divider. | 11-07 | #19273, #19378, #19801 | `tasks/properties`, `runs-adapters/runs` | done (Nov 8, `integrate/task-thread`): a Context row in Properties ("10% of 258k", amber at 80%, red at 95%) whose breakdown opens by tap, click or hover (a bottom sheet on phones), refreshed every 8 s while a run is live; Compact now with upstream's states; the same in Agent Chat's Activity column; a "Context compacted · 230k → 38k" divider in the thread. The run modal's transcript shows the divider too since Nov 9 (`integrate/run-leftovers`), with the logic shared in `runs/compactions.ts`. API gap: nothing says which runs compacted, so the divider reads each finished run's events (up to 5 pages) while `compactions > 0`, and misses a compaction in an earlier session |
| U59 | **Routine responsible user:** a searchable person picker beside Default agent. `PATCH /routines/:id` takes `responsibleUserId`; `RoutineDetail.canChangeResponsibleUser` says who may change it (`tasks:assign`, instance admins, local operators); each change is a revision and an activity entry. `RecurringDetails.tsx` shows it read-only ("Nobody yet"). | 11-07 | #19128 | `routines/definition` | done (Nov 8, `integrate/chat-lists-routines`): "Runs for" sits beside Assignee as a searchable person picker (new `PersonPicker`), saved with `responsibleUserId` and `baseRevisionId`; read-only with the reason when `canChangeResponsibleUser` is false or the task is archived |
| U60 | **Agent-created task trees stop at parent → child.** A deeper task an agent asks for becomes a sibling of the requester (`parentAdjusted` on the reply); the server-set `Issue.originIssueId` (migration 0434) records where it came from and feeds `createdFrom` and the `createdFromIssueId` filter (a recorded origin wins). Board users aren't limited. `ui-new`'s thread lists tasks made from this one through `createdFromIssueId` (`TaskActivity.tsx`) and marks `parentId === taskId` as a subtask (`thread-model.ts`), so siblings should show as follow-ups. | 11-07 | #19312 | `tasks/thread`, `task-coordination/delegation + /dependencies` | done (Nov 8, `integrate/task-thread`): follow-ups beside the requester show in its thread as "Follow-up created"; a parent's Subtasks and thread say "from TES-x" for a subtask another subtask's agent asked for; the "created this task" line adds "from TES-5" (`createdFrom`). `CompactIssue` doesn't declare `originIssueId`, though list rows carry it |
| U61 | **Every subtask gets its own execution workspace.** A child never reuses a parent's or ancestor's workspace, by any route: an ancestor's `executionWorkspaceId` on create is dropped silently (only the strategy is kept), `inheritExecutionWorkspaceFromIssueId` copies only project and strategy, and old shared children move at their next run. `ui-new`'s New task "reuse another task's workspace" (`new-task.ts`, `NewTaskDialog.tsx`) can offer the parent's workspace for a sub-task, and the choice would be dropped without a word. | 11-07 | #19860 | `tasks/create`, `tasks/workspace` | done (Nov 8, `integrate/chat-lists-routines`): New task, the Details workspace editor and Run now leave out workspaces an ancestor created or is bound to (`workspace-lineage.ts`). Not covered: workspaces a descendant created (needs each workspace's owner lineage), and a phone draft that already holds such a pick. API gap: `IssueAncestor` has no `executionWorkspaceId`, so it reads each ancestor |
| U62 | **In Progress only with a run.** Server summaries now project an `in_progress` task with no queued or running run to todo, blocked, in review or monitoring (`displayStatus`). The old UI uses `displayStatus` only while the stored status is `in_progress`, so a saved or optimistic status edit wins; `ui-new`'s `shownStatus` (`ui/status-meta.ts`) always prefers `displayStatus`. | 11-07 | #19453 | `tasks/views`, `tasks/properties` | done (Nov 8, `integrate/task-run-state`): `shownStatus` reads `displayStatus` only while the stored status is `in_progress`, and queue state, titles and blocked counts follow the shown status. Compact rows lack `displayStatus` (candidate 24), so list marking now reads the scope's in-progress tasks in full (`?status=in_progress`) instead of only the monitored ones |
| U63 | **Recovery: confirm the previous server stopped.** New `userAction: "confirm_owner_stop"` when a killed owner can't be proved gone: owners and admins confirm with how they checked (`POST …/recovery-actions/resume-workspace-finalization` with stop evidence, or `…/confirm-controller-stopped`). Retry or Recover stays offered on retryable retained holds whose source can't be verified (`retainedSourceFallback`, the `native_provider_side_effect_pending` cause), and a pending native resume shows "resuming" with its time (`retry_scheduled`, `canRetry: false`) instead of a competing Retry. | 11-07 | #19717, #19742, #19840, #19503, #19523 | `tasks/recovery` | done (Nov 8, `integrate/task-run-state`): an inline "confirm the previous server stopped" form (how you checked, 20+ characters) for owners and admins, sent to `resume-workspace-finalization` or `confirm-controller-stopped`; Retry kept on retained holds whose source can't be verified, with the reason; `native_provider_side_effect_pending` gets its own card with no Try again; a pending native resume reads "Resuming in 28s…" with no Retry. Since Nov 9 (`integrate/run-leftovers`) the list rows' pill reads "Resuming soon", the provider-failure notice "Resuming in 28s by itself.", and a `workspace_busy` wait sits in a Properties row labelled "Workspace", all from one `pendingResume()` rule. API gap: a pending native resume and a Retry being prepared look the same |
| U64 | **Queued messages: Interrupt when steering is unavailable.** Interrupt is offered for a live native queue whose `steeringDisposition` is `unsupported` or `temporarily_unavailable`, an Interrupt is a hand-off rather than a failed attempt, Send is accepted before the previous run starts, and trailing spaces are kept. `ui-new`'s `rowDelivery` (`tasks/composer/queue-model.ts`) offers Interrupt only for legacy queues and fresh-session entries, and otherwise shows a disabled Steer. | 11-07 | #19450, #19633, #19370, #19456 | `steering/*`, `tasks/run-control` | done (Nov 8, `integrate/task-run-state`): Interrupt replaces the disabled Steer when steering is unsupported or temporarily unavailable, and a deferred queue with no run offers Send (`targetRunId: null`), keeping the messages if the server still defers them. The hand-off and trailing spaces needed no change |
| U65 | **Unread message counts in agent chat pickers** (`unreadMessageCount` on chats). `ui-new` shows unread dots beside agents in the nav and on the dock. | 11-07 | #19627 | `agent-chat/history + /handoff`, `shell/navigation` | done (Nov 8, `integrate/chat-lists-routines`): a count badge beside each agent in the nav and the total on the phone dock, capped at 99+ |
| U66 | **Chat navigation restored:** the contact directory with search and the create-agent dialog, agent chats pinned with pointer and keyboard reordering, and Recents scrolling under a fixed heading with no row limit. | 11-07 | #19685 | `agent-chat/history + /handoff`, `shell/navigation` | left out (decided Nov 7): starred agents are `ui-new`'s pins. Contacts and Recents: check against the nav's agent list |
| U67 | **Copy your own task message as Markdown,** with the copy control left of the timestamp. `ui-new` copies a whole task as Markdown (`TaskActions.tsx`), not a message. | 11-07 | #19442, #19451 | `tasks/thread` | done (Nov 8, `integrate/task-thread`): a copy icon left of the time on your own comments and chat messages copies the body as written (visible on hover or focus with a mouse, always on touch) |
| U68 | **Thread rendering:** GitHub pull request and issue icons with `owner/repo#n` labels on inline links, image results as compact thumbnail grids, and contained patch previews with highlighted diff source. | 11-07 | #19476, #19626, #19478 | `tasks/thread`, `tasks/discussion` | done (Nov 8, `integrate/task-thread`): GitHub pull request, issue and repository links read `owner/repo#n` with their icon; `diff` and `patch` blocks colour their lines and scroll inside the message; two or more images on their own lines become a thumbnail grid. Left as they are: run image results (the thread doesn't show run results) and "Preview patch" on `.patch` attachments |
| U69 | **Assignee avatars in task lists,** people's photos included. `ui-new`'s `TaskList.tsx` draws agent avatars in places. | 11-07 | #18607 | `tasks/views` | done (Nov 8, `integrate/chat-lists-routines`): `PersonAvatar` (photo from `/api/assets/:id/content` only, else initials) in the Assignee cell and group header, Board cards, the assignee menu and filter |
| U70 | **Runner selection hidden in setup.** The old UI drops the runner dropdowns from agent setup, onboarding, built-in agent setup, company import and agent configuration: the server picks a qualified runner, and saved runner settings are kept. `ui-new`'s New agent has a Runner row with a switch link (`NewAgentPage.tsx`, `runnerSwitch`); the agent's Runtime section has "Switch to Paperclip Runner" or "Switch to the legacy runner". | 11-07 | #19517 | `agents/hire`, `agents/runtime` | done (Nov 8, `integrate/agents-apps`): New agent and onboarding show the runner as a read-only pill (the server picks a qualified runner); the switch links are gone. The agent's Runtime keeps its switch until #17905. Built-in setup and company import never offered a choice |
| U71 | **Agent profile refinements:** a reworked header, inline name editing, identity panels and a sticky save footer; instruction files carry `createdAt` and `updatedAt`; empty direct reports hidden; a Chat action on the roster. | 11-07 | #19535 | `agents/overview`, `agents/instructions`, `agents/roster` | done (Nov 8, `integrate/agents-apps`): the open instruction file shows its Updated or Created date (nothing when neither is recorded). Empty Direct reports were already hidden and the roster already had Chat. Upstream's header layout and sticky save footer left out on purpose |
| U72 | **Codex defaults to `gpt-6.1-sol`** (`gpt-5.6-sol` stays selectable; the shared `PAPERCLIP_RUNNER_DEFAULT_MODELS`). The old UI's pool connector takes the new default; `ui-new`'s `apps/pools/pool-model.ts` still adds Codex members on `gpt-5.6-sol`. New local Codex and OpenCode agents now run warm by default (`paperclipRunnerCreationLifecycle`); `ui-new` writes `lifecycleMode: "per_turn"` only for the Runner-only ACPX harnesses, which matches. | 11-07 | #19623, #19888 | Apps and tools, `agents/hire` | done (Nov 8, `integrate/agents-apps`): Codex pool members take `PAPERCLIP_RUNNER_DEFAULT_MODELS.codex`, so the default can't drift; New agent's Codex Default leaves the model to the server |
| U73 | **Connection-intent audience:** `setPhase` can send `setupAccess` (all agents, or a list of agent ids), and a tool connection made from a request defaults to all agents. `ui-new`'s `api/connection-intents.ts` sends only the phase. | 11-07 | #19352 | `tasks/interactions`, Apps and tools | done in part (Nov 8, `integrate/agents-apps`): `setPhase` accepts `setupAccess`, and the card says a new connection is for all agents unless you pick fewer. API gap: `setupAccess` needs a draft connection id the card doesn't have before Apps creates one, so the card can't save the audience; Apps' connect flow already defaults to all agents |
| U74 | **Personal AI account defaults:** a crown on the default account, and "Set as default for OpenAI or Claude" on other eligible personal accounts, with Retry on failure (`aiConnectionsApi.setDefault`). | 11-07 | #19845 | Apps and tools | done (Nov 8, `integrate/agents-apps`): a crown pill on the default ("Your Claude default", or "Default unavailable"), "Set as default for <provider>" on eligible accounts, Retry on failure; `canMakeDefault` respects `canSetDefault` and `unavailableReason` |
| U75 | **Onboarding:** unified sign-in actions with recovery from failed logins, the custom gateway under Advanced, stalled connection checks recover, account changes after Review, the agent starts when the opening question is answered, the onboarding task closes when the interview moves to chat, one question card, and announcements held until the first task is done. | 11-07 | #19336, #19510, #19505, #19557, #19698, #19886, #19643, #19512, #19514 | Companies and onboarding | done (Nov 8, `integrate/agents-apps`): setup checks in onboarding and New agent give up after 2 minutes ("Your setup is saved; test again") and drop late results. The rest was already covered or is server-side; the custom gateway stays a quiet button rather than under Advanced |
| U76 | **Links chat agents now write:** `/<prefix>/approvals/:id`, `/agents/:urlKey`, `/agents/:id/runs/:runId`, `/company/settings/instance/profile`, `/status/:id`, `/activity/commentary`, `/search`. | 11-07 | `29b641166`, `0f19eb39d`, `2fb4837cc`, `38d8ef89c`, #19842 | `shell/misc` | checked (Nov 7, during the sync): each has a route in `App.tsx`; `/company/settings/instance/profile` redirects to Account |
| U77 | **Managed plugin environment rows** (`managedByPaperclip`, `managedPluginEnvironment`; migration 0437), which can fill an unset instance default. `ui-new`'s `isManaged` (`settings/company/environments-model.ts`) will label them "managed by Paperclip". | 11-07 | #19490 | Company settings | done (Nov 8, `integrate/agents-apps`): managed plugin rows keep "managed by Paperclip", show plugin and driver, are never taken for the managed sandbox or the local default, and offer no Edit. Fixed along the way: editing a plugin environment would have saved it as `driver: "local"` |
| U78 | **Exact revision currency:** an exact document-revision read says whether it's still current (`latestRevisionId`, `isLatest`, `ExactDocumentRevision`). | 11-07 | #19939 | `documents-artifacts/documents + /annotations` | left out: `ui-new` lists and restores revisions but doesn't read one alone. Revisit if the U41 revision link starts reading one |
| U79 | **Monitor waits during an active run** read "Monitor waits for current run" with Check now unavailable, and a busy-workspace wait (`workspace_busy`) is a quiet status in the composer strip and Properties rather than a pinned notice. | 11-07 | #19519, #19507 | `tasks/properties`, `tasks/recovery` | done (Nov 8, `integrate/task-run-state`): the Monitor row reads "Monitor waits for current run" with Check now hidden while a run is active; a `workspace_busy` retry reads "Waiting for workspace" with no Retry now. ui-new has no composer monitor strip; the Scheduled retry row keeps its label |
| U80 | **`taskIdentityChanged` on task live events:** the old UI refetches its `@task` mention pool only when a task's identifier, title or status changes. `ui-new`'s live updates refresh every issue list on every task event (`lib/live-events.tsx`). | 11-07 | #19931 | `shell/live-updates`, `tasks/discussion` | done (Nov 8, `integrate/chat-lists-routines`): ui-new has no mention pool, but its 5-result @task search sat under the task-list key and refetched on every task event; it has its own key now and refetches only when `taskIdentityChanged` (or the shared classifier) says so |
| U81 | **Stalled dependencies on the parent task.** When a child or blocker stops on a recovery action that needs the board, the waiting agent is woken once per stall (wake reason `issue_blocker_stalled`, migration 0450), and the issue detail carries `Issue.stalledDependencies` (`IssueBlockerStalledWakeContext[]`: identifier, title, status, relation, recovery action). The old UI's `StalledDependencyNotice` reads "A dependency needs the board" and lists each child with its link and its own Retry, dropping a row once that child's status moves on. `ui-new` shows nothing, and its run list reads the wake as the fallback "Woken: issue blocker stalled" (`runs/run-model.ts`, `WAKE_REASONS`). | 11-09 | #20098 | `task-coordination/delegation + /dependencies`, `tasks/recovery`, `runs-adapters/runs` | done (Nov 9, `tasks/recovery-notices`): "A dependency needs the board" in the parent's notices, one row per stalled child or blocker with its relation, link, next step and its own Retry (shown when that child can retry; each child is read with `GET /issues/:id`, since the stall context carries no interruption), dropping once the child's status moves on; `issue_blocker_stalled` reads "Woken because a dependency needs the board". The Inbox is unchanged |
| U82 | **A waiting Retry names its blockers.** `retryWait.reason: "dependency_blocked"` comes with a message for blocked, cancelled or saving-files dependencies; the old UI's `ExecutionBlockerNotice` lists the unfinished blockers, each with a link, its title and what to do ("Blocked: open it to Retry", "Cancelled: remove or replace it", "Saving its files"). `ui-new` shows only the message (`tasks/TaskNotices.tsx`, `retry.tsx`). Extends U46. | 11-09 | #20109 | `tasks/recovery`, `task-coordination/delegation + /dependencies` | done (Nov 9, `tasks/recovery-notices`): ui-new never showed this wait (upstream sends it with `state: "working"`, and only failed or scheduled retries were read). A new "Retry is waiting on TES-5" notice lists the unfinished blockers with upstream's actions; private blockers show as a locked identifier. Other start waits on a working task (such as an admission budget hold) now show as "Waiting to start". The Details section no longer crashes on a private (locked) blocker |
| U83 | **Confirm an unrecorded owner stopped.** Records saved before Paperclip stored which server held them get the recovery cause `ownership_owner_unprovable`, with `evidence.kind` (sandbox lease, legacy controller lease, teardown claim, sandbox creation, runtime-control operation, workspace finalize attempt, finalizer lease, cleanup lease), `recordId`, `recordUpdatedAt` and `ownerGone`. An owner or admin confirms how they checked with `POST /issues/:id/recovery-actions/confirm-owner-gone` (`{actionId, recordId, stopEvidence, recordVersion?}`, answering `queued` or `released`); each kind has its own copy, and the form resets when the record's version changes. The old UI adds the cause to `isPreviousServerStopCause`, so the generic card offers nothing else; `ui-new`'s `PREVIOUS_SERVER_STOP_CAUSES` (`tasks/recovery-actions.ts`) lacks it, so its generic recovery card would offer the wrong resolutions. Extends U63. | 11-09 | #20067, #20084 | `tasks/recovery` | done (Nov 9, `tasks/recovery-notices`): `ownership_owner_unprovable` joins the previous-server-stop form, with the old UI's wording for each of the eight evidence kinds, `confirmOwnerGone` (`{actionId, recordId, stopEvidence, recordVersion}`), a form keyed by record version, and "already released" when the server answers `released`; the generic card offers nothing else for it |
| U84 | **Queued follow-ups auto-steer after 5 s.** The row reads "Sending in Xs · Edit · Cancel", then the message is steered into the live turn, one attempt per revision. Only your own plain message (`canEdit`, not a request-card answer, not `requiresFreshSession`, not optimistic), only while `steeringDisposition` is `available` on `paperclip_runner_v1` (Codex and Pi) with a queue and target run, and not while you're editing it; the countdown runs from its last edit but never less than 5 s after the view first offered it (`queued-message-auto-steer.ts`). Always on, no flag. A run that is still preparing takes the queue into its first turn (`executionWait.reason: "first_turn_pending"`, #20168), which `QueuedMessages.tsx` already shows through `executionWait.message`. `ui-new` steers only explicitly (`tasks/composer/QueuedMessages.tsx`, `queue-model.ts`, `Composer.tsx`, `chat/ChatComposer.tsx`). Extends U64. | 11-09 | #19970, #20168 | `steering/*`, `agent-chat/history + /handoff` | done (Nov 9, `steering/auto-steer`): "Sending in Xs · Edit · Cancel" on your own plain queued message with upstream's rules, one attempt per revision, in the one queue component behind the task thread, agent chat and the run modal; state is shared across the page so two views never send twice. Differences: closing the editor without saving restarts the 5 s; Cancel holds for that message, as upstream. Chats get no countdown in practice: the server reports steering unsupported for conversations. `first_turn_pending` was already shown |
| U85 | **Environment delete and failed-run copies.** Reusable lease holders carry `leasePolicy` (`reuse_by_environment` or `retain_on_failure`); a consented delete now also destroys retain-on-failure sandboxes and releases restore-source protection. The old UI warns that "1 of them is a failed run's workspace copy kept for file recovery; destroying it loses the files only it holds". `ui-new`'s `deleteSummary` and `reusableLeaseLine` (`settings/company/environments-model.ts`) call every holder a sandbox kept for reuse. The required field broke the test fixtures (fixed in the sync). | 11-09 | #20085, #20099 | Company settings | done (Nov 9, `settings/sync-leftovers`): the delete dialog's lines, consent label and toast name failed runs' workspace copies ("…destroying it loses the files only it holds", plurals made to agree), and a lone copy no longer suggests closing workspaces |
| U86 | **`//PREFIX/...` links stay in the app.** Agents sometimes write a company link as `//PAP/issues/PAP-1`; the old UI renders it as `/PAP/issues/PAP-1` when the "host" is exactly a known company prefix (`companyPathFromProtocolRelativeHref`). `ui-new`'s renderer (`ui/Markdown.tsx`) sends every link to a new tab, so it would open a host named `PAP`. Extends U76. | 11-09 | #19986 | `tasks/thread`, `shell/misc` | done (Nov 9, `steering/auto-steer`): `ui/Markdown.tsx` rewrites `//PREFIX/...` to an in-app link when the host is a known company prefix (the cached company list), routed through the router in messages and in a streaming chat reply; every other link still opens a new tab |
| U87 | **Links agents write in board-only refusals:** plugin settings by key (`/company/settings/instance/plugins/<pluginKey>`), the agent tabs `api-keys`, `permissions`, `budgets`, `identity` and `runtime`, `/activity/budgets`, `/apps/gateways`, `/apps/byo`, `/apps/:id/permissions`, `/apps/assistant-connection`, `/company/settings/instance/experimental`, `/projects/:id/configuration`, `/cases/:id`, and "More task actions, then Pause subtree". The old UI's plugin settings page now matches by key as well as id (#20182). | 11-09 | #20151, #20182, #20213, #20176, #20252 and others | `shell/misc` | checked (Nov 9): every link resolves to the right ui-new page under the company prefix, including plugin settings by key, the agent tabs, `/activity/budgets`, the Apps pages, Experimental, project configuration, cases and Pause subtree; the dev-only lab stays left out |
| U88 | **Skill update diff:** `GET /companies/:companyId/skills/:skillId/update-diff` returns `SkillSourceUpdateDiff`, a per-file unified diff between the installed and the latest tracked GitHub revision. API-only, made for agents; the old UI doesn't call it. Skill routes also accept a slug as `skillId` (#19808). | 11-09 | #20155 | Skills | done (Nov 9, `settings/sync-leftovers`): "What changed" beside Install update for GitHub skills opens a dialog (a full sheet on phones) with each file's numbered, coloured diff in its own scrolling box, loaded only when opened; binary, too large, permission-only, unsupported and already-latest cases have their own lines |
| U89 | **Deleting a referenced secret works and rejects its proposals.** A secret that a pending binding proposal references can now be deleted; its pending proposals are rejected (migration 0452 cascades the reference). `ui-new`'s delete (`settings/company/SecretsSection.tsx`, `remove`) refreshes only the secrets list, so rejected proposals stay on the Proposals card until a reload. | 11-09 | #20193 | Company settings, `agents/secrets` | done (Nov 9, `settings/sync-leftovers`): deleting a secret also refreshes `secretProposals`; the confirmation copy is unchanged, like the old UI |
| U90 | **Raise and resume continues the stopped work, once.** Resolving a budget incident with `raise_budget_and_resume` now files a Retry for each run the budget stopped, once that run's stop settles (migration 0451 `budget_resume_claims`); `AgentLifecycleOperation.pauseCause` records why a pause started. `ui-new`'s toast says "Raised X's budget and resumed it" (`settings/company/BudgetsSection.tsx`, `resolve`). | 11-09 | #20144 | Activity and costs, `projects/budget` | checked (Nov 9): the toast now adds "Tasks the budget stopped are retried on their own." |
| U91 | **Pauses no longer strand tasks.** A pause's stop keeps the task's status and raises no incident (#20143), and new todo work for a manually paused agent waits instead of escalating (#20281). | 11-09 | #20143, #20281 | `tasks/recovery`, `task-coordination/tree-control` | checked (Nov 9): a manual pause's todo work reads right with the paused notice and Resume agent; a budget-paused assignee no longer shows a second "Waiting on someone" notice |
| U92 | **List pagination headers** (`X-Paperclip-Has-More`, `-Limit`, `-Next-Offset`, `-Next-After-Id`) on `GET /companies/:id/issues` for readers who can see the whole company; capped pages say so. | 11-09 | #19972 | `tasks/views` | left out: `ui-new`'s `allPages` (`api/issues.ts`) pages until a short page arrives and works without them; the headers would save one trailing request |
| U93 | **Confirm an unidentified run stopped.** Some native runs were cut off after asking to start the runner, before the runner's process was recorded; a Retry on them waited forever (`process_identity_missing`). The task now presents `state: "waiting_for_user"`, `userAction: "confirm_run_stopped"`, `canRetry: false` and the reason in `retryWait.message`. An owner or admin (`runtime:confirm_owner_stop`) confirms how they checked with `POST /issues/:id/recovery-actions/confirm-run-stopped` (`{runId: observedRunId, stopEvidence}`, 20–12,000 characters), answering `{runId, alreadyStopped, presentation}`; the parked Retry then starts at once, and `issue.run_stop_confirmed` is logged. Old UI copy: "How did you confirm that no agent is still working on this task?", "Confirm it stopped", "Starting your Retry…". The sync added the waiting sentence to `WAITING_TEXT` (`tasks/recovery.ts`), which no longer compiled; `projects/dashboard-model.ts` `WAITING_FOR` falls back to "Waiting for someone to act". Extends U63 and U83. | 11-10 | #20310 | `tasks/recovery` | done (Nov 10, `tasks/notices-3`): "Retry is waiting for a stop check" with the shared stop-confirmation form (`confirmRunStopped`, keyed by task and run, owners and admins), writing the returned presentation into the task cache |
| U94 | **Original-host containment for native recovery.** A board-owned `active_run_watchdog` with cause `native_restart_recovery_blocked` and `evidence.reason: "controller_process_space_unverified"` gets the old UI's new `NativeControllerContainmentRecovery` card, "Verify the original execution stopped": two confirmations (the controller; the provider with its tools), the reviewed action outcome (completed, not performed or mixed) and evidence (20+ characters). It posts `resolveRecoveryAction` with `outcome: "restored"` and `executionReconciliation {runId, controllerStopped: true, providerStopped: true, controllerAuthorityDigest, actionOutcome, outcomeEvidence}`; the digest comes from `evidence.controllerAuthority.digest` and is never typed in. Board only; it doesn't retry. `ui-new`'s generic recovery card shows the cause with only the board-only outcomes and no way to record containment. | 11-10 | #19813 | `tasks/recovery` | done (Nov 10, `tasks/notices-3`): a containment form with separate controller and provider checks, the reviewed outcome and evidence (20+ characters), posting `outcome: "restored"` with `executionReconciliation`; the digest is never shown, the form resets when the authority changes, and the generic card offers nothing else for this cause |
| U95 | **Every Retry starts work or says why.** `POST /issues/:id/retry` adds `scheduledRetry {outcome, message}`: `promoted` and `already_promoted` mean it started; `gate_suppressed`, `waiting` and `no_scheduled_retry` mean it didn't, and the message says why. A Retry during a scheduled retry's countdown now promotes that run, and a stale or not-started Retry shows its reason (the old Inbox no longer navigates for it). "Retry now" (`/scheduled-retry/retry-now`) needs task read and `issue:mutate`, so a private task answers 404; `ui-new`'s caller (`TaskExecution.tsx`) already toasts every outcome. `ui-new`'s `tasks/retry.tsx` toasts "Trying X again" for every accepted, non-stale receipt, and `TaskRetryReceipt` (`api/issues.ts`) lacks `scheduledRetry`. | 11-10 | #20283 | `tasks/recovery`, `inbox-search/triage`, `task-coordination/delegation + /dependencies` (U81's per-child Retry) | done (Nov 10, `tasks/notices-3`): `retryReceiptOutcome()` ports the old UI's not-started reasons, so "Trying X again" shows only when work started, for every `useTaskRetry` caller |
| U96 | **A budget-held Retry stays visible.** A Retry held by a budget hard stop presents `waiting_for_user` with `userAction: "budget"`. Old copy: "Couldn't finish this attempt. Your message is saved. It is waiting for the budget to allow new work. Raise the budget in Costs." (or "This task has not started…"). A new `issue.execution_waiting` activity (actor `system`, `details.reason`), logged when a deferred request's wait reason changes, refreshes open pages. | 11-10 | #20338 | `tasks/recovery`, `tasks/thread` | checked (Nov 10, `tasks/notices-3`): the budget wait uses the old UI's sentences with Open Costs, also under a provider refusal, and the thread labels `issue.execution_waiting` |
| U97 | **A failed workspace setup command is named.** `interruption.setupFailure {step, command, exitCode, output, message}`. Old copy: "Couldn't set up the task workspace. <message>. Fix the command in the project's workspace settings, then retry."; while a retry is scheduled, "<message>. Trying again in…". `ui-new`'s interrupted notice and row tooltip read only `workspaceFailure` (`tasks/recovery.ts`, `TaskNotices.tsx`, `retry.tsx` `interruptionReason`). | 11-10 | #20478 | `tasks/recovery`, `workspaces/project-workspaces` | done (Nov 10, `tasks/notices-3`): "Workspace setup failed" with a Command and output disclosure (step, command, exit code, output tail) and a link to the project's workspace settings |
| U98 | **A rejected model and an adapter failure's cause.** `interruption.rejectedModel` comes with `userAction: "choose_model"` ("The provider rejected the model "X"."). Generic `adapter_failed` runs get `failureCause`, a bounded code such as `40001` or `ECONNRESET` (`normalizeRunFailureCause`, shared `run-failure-cause.ts`), and the old run ledger reads "adapter failed (40001)". SQL statement text is now stripped from errors the board sees. `ui-new`'s `choose_model` sentence is generic, and the run modal prints only `· errorCode`. | 11-10 | #20488, #20483 | `tasks/recovery`, `runs-adapters/runs`, `tasks/run-control` | done (Nov 10, `tasks/notices-3`): "Model rejected" names the model; the run modal and run lines show the cause ("adapter failed (40001)") through shared's `readRunFailureCause` |
| U99 | **Approved app call waiting for sign-in.** Ordinary app-action reviews no longer get an implicit one-hour deadline (`RequestConfirmationToolActionPayload.expiresAt` is `string \| null`; `ui-new` already reads null as "Open until answered"). An approved call whose connection needs signing in again is kept: `result.toolAction.status: "approved"` with `errorCode: "approved_action_connection_required"`. Old UI: "Approved · Sign-in needed", "Your approval is saved. Reconnect the app to continue…", and "Reconnect <app>" to the app's permissions tab. New refusal codes `approved_tool_target_changed` and `approved_tool_managed_arguments_changed`. `ui-new` says "Running the call…" for this state (`requests/request-model.ts`). | 11-10 | #20340 | `tasks/interactions`, `approvals/tool-review`, `inbox-search/triage` | done (Nov 10, `requests/queue-live`): "You approved · Sign-in needed" with Reconnect <app> on the card and "Sign-in needed" on the collapsed Inbox row; the new refusal codes show the server's reason, with a toast |
| U100 | **Queued rows render Markdown and thumbnails.** Each queued row renders Markdown with images left out (two lines on phones, one on desktop), plus up to three thumbnails of `/api/attachments\|assets/:id/content` images and "+N" for the rest. `ui-new`'s row prints the raw `comment.body` (`tasks/composer/QueuedMessages.tsx`), so a screenshot shows as `![…](/api/…)`. Same component as U84. | 11-10 | #20367 | `steering/*` | done (Nov 10, `requests/queue-live`): queued rows render Markdown, clamped to one or two lines, with up to three image thumbnails and +N; auto-steer unchanged |
| U101 | **A chat message held at the agent's daily limit** waits in the outbox instead of being dropped: the queue is `deferred`, with no `queueId` or `targetRunId`, and its `executionWait.message` says why; the old UI shows it under the queue. | 11-10 | #20292 | `agent-chat/history + /handoff`, `steering/*` | checked (Nov 10, `requests/queue-live`): covered by the strip's `executionWait.message`; a held message's dead Send, Edit and menu are now disabled |
| U102 | **Setup repair through the task's connection card.** Verification that fails on a missing AI account default now parks instead of retrying every minute, and the task gets a `connection_intent` card with `agentSetup: true` and `agentSetupOperationId` (purpose `ai`, which ui-new's `ConnectionControls` handles); completing it rechecks verification and releases the queued turn. The old UI hides its "X is paused / Resume" banner while the agent has no `pauseReason` and is `preparing`, `verifying` or `resuming`. `ui-new`'s `taskNotices` would push `agent-paused` (reason null, `canResume` true) and offer Resume agent, which can't complete verification. | 11-10 | #20361 | `tasks/recovery`, `agents/lifecycle`, `tasks/interactions` | done (Nov 10, `tasks/notices-3`): an agent finishing setup gets "X is finishing its setup" with its lifecycle error, pointing to the connection card, instead of Resume agent |
| U103 | **Agent roster filters:** model (or "Harness default"), status, harness and connection (local credentials, managed externally, the responsible user's default, a pool, an assigned connection, not configured), each with All and an active count, on both layouts and the org chart; bulk selection survives hidden rows. `ui-new`'s Manage agents has state filters (`?filter=`) and search only. | 11-10 | #20317 | `agents/roster` | done (Nov 10, `agents/roster-permissions`): a Filter menu in Manage agents (model, status, harness, connection) with counts, kept in the address, selection kept with "N hidden by the filters"; process and HTTP models read "Managed externally"; the org chart has none |
| U104 | **The parent task in the task header.** The old UI's breadcrumbs show the immediate parent (title truncated at 48 characters, a non-interactive lock chip for a private parent, the number hidden on phones), and following it keeps the source list. `ui-new`'s task header (`tasks/TaskPanel.tsx`) shows only the identifier; the parent is the Details "Parent" row (`TaskEditors.tsx` `ParentControl`). | 11-10 | #20366 | `task-coordination/delegation + /dependencies`, `shell/misc` (breadcrumbs) | done (Nov 10, `agents/roster-permissions`): project / parent / ID in the panel and modal header, the title cut at 48 characters, a lock chip for a private parent, the number hidden on phones |
| U105 | **Agent interaction permissions.** Eleven sparse, deny-only switches under `agent.permissions.interactions`, each allowed by default: assign tasks to agents, assign tasks to humans, receive assignments from agents, mention agents, receive mentions, comment on other tasks, receive comments, edit other tasks, receive task edits, configure other agents, receive configuration changes (`AGENT_INTERACTION_PERMISSION_KEYS`). Read and set with `GET` and `PATCH /agents/:id/interaction-permissions` (board only; `null` resets a switch), answering `{agentId, companyId, overrides, effective}`. `PATCH /agents/:id` and `/agents/:id/permissions` now refuse `permissions.interactions` (422); ui-new never sends it, except through a person typing it into the YAML editor. The old UI has no screen. | 11-10 | #20411, #20422 | `agents/permissions` | done (Nov 10, `agents/roster-permissions`): an Interactions card below Trust, six "may do" and five "others may do" switches, each with Reset, plus Reset all; the legacy `/permissions` body never carries `interactions` |
| U106 | **Single agent permission grants:** `PATCH /agents/:id/permission-grants` with `{permissionKey, enabled}` (board only), plus `agent permission:grant` and `permission:revoke` in the CLI. The old UI doesn't use it. | 11-10 | #20323 | `agents/permissions` | left out (decided Nov 10): the Hire agents, Create skills and Assign tasks switches already set the grants the board uses |
| U107 | **Live run status message.** The runtime status a run reports while it works (`currentStatusMessage`, `currentToolName`, `lastAssistantSnippet`) now includes storage waits: phase `waiting_for_storage` (new in `HeartbeatRunStatusPhase`), "Waiting for file storage before starting the run log (45s so far)". The old task thread shows "Using <tool>", the snippet or the status message, plus how long since the last output. `ui-new` reads none of these fields except the AI summary's tool name (`api/heartbeats.ts` `LiveRun` lacks them); the gap predates the range, and storage waits now report only there. | 11-10 | #20460 | `tasks/run-control`, `agent-chat/history + /handoff` | done (Nov 10, `requests/queue-live`): a quiet line under the chat's live reply and in the task's live run ("Using <tool>", the latest words or the status, then time since the last output); the status is kept in server memory only, so it goes blank after a restart |
| U108 | **New links agents write:** `list_projects` rows link `/<prefix>/projects/<id>`, workspaces `/<prefix>/execution-workspaces/<id>` (only with isolated workspaces), and plugin-managed routines link plugin settings by id. The old UI also adds an unprefixed `approvals/:approvalId` redirect. Extends U76 and U87. | 11-10 | #20324, #20409, `f4337bb5f` | `shell/misc` | checked (Nov 10, during the outline): covered by `App.tsx`'s `/projects/:projectKey/*tab`, `ExecutionWorkspaceRedirect`, the unprefixed `/approvals/:id` redirect, and plugin settings by key or id (U87) |
| U109 | **Batch reads for speed:** `GET /companies/:companyId/issues/chat-bootstrap?ids=` (up to 10) and `GET /issues/:ref/chat-bootstrap` return a task chat's whole first frame in one read; workspace summaries accept `?summary=true&ids=` (up to 100); `ISSUE_SUMMARIES_MAX_IDS` goes from 5 to 50. | 11-10 | #20355, #20388, #20389 | `tasks/thread`, `inbox-search/triage`, `tasks/workspace` | left out: performance only, and ui-new's reads work as they are (Recents stay at 5 ids). Revisit if opening a task, or `tasks/workspaces.ts`'s full company summary list, gets slow |
| U110 | **GitHub star prompt:** on self-hosted instances only, after 5 done tasks in a company, a dialog asks once per browser (`localStorage`) to star the repository, waiting until no other dialog is open. | 11-10 | #20453 | `shell/dialogs` | left out (decided Nov 10): it's promotional, and adds a modal to a personal instance |
| U111 | **Codex and Claude sign-in on plugin agent computers:** `agentId` on the login-session requests, `EnvironmentCapabilities.loginPtyDrivers`, the `environmentSupportsLoginPty` helper, and the old UI's "Sign-in computer" picker (`AgentLoginTarget`). | 11-10 | #20417, #20410 | `agents/runtime`, Apps and tools | left out: decision D8 dropped the old sign-in panels in favour of AI connections |
| U112 | **A project's own environment and storage.** `Project.environmentId` (migration 0464 moves it out of `executionWorkspacePolicy.environmentId` into `projects.environment_id`; new runs use it before agent and instance defaults). `GET /companies/:companyId/project-environments` (`ProjectEnvironmentOptions`) groups the environments by the storage plugin they share, with a default; create and `PATCH /projects/:id` take `environmentId` and `expectedStorageProviderPluginId`, and refuse an environment the storage can't reach. The old UI's New project dialog now picks the environment, and Configuration lists the grouped choices. | 11-10 | #20651, #20587 | `projects/defaults`, `projects/lifecycle` | superseded by U126 (Nov 11): upstream #20835 removed the project run environment (migration 0466) and the update fields, so there is nothing left to build here; the `8c48f04b5` reads were reverted in the Nov 11 sync. New project's storage choice stays as it is (U126) |
| U113 | **GitHub pull request previews on links.** `GET /companies/:companyId/link-preview?url=` (board only, `private, no-store`, one request per link per viewer and company) returns a PR's state: open, draft, merged, closed, or blocked by conflicts (`packages/shared/src/link-preview.ts`). The old UI loads it on hover (`LinkPreview`, `MarkdownUrlLink`) and keeps learned previews in the persisted query cache, so a reload shows the saved state. Extends U68. | 11-10 | #20593, #20654 | `tasks/thread`, `tasks/discussion` | done (Nov 11, `integrate/thread-tasks`): a status mark before each pull request link (open, draft, merged, conflicts, closed) and a card on 350 ms hover, keyboard focus or a tap (a sheet on phones); read only while the card is open and cached per company, viewer and link for `maxAgeMs`. Follow-ups done Nov 11 (`thread/preview-followups`): learned previews are kept across a reload (the persisted cache, per viewer and company, within `maxAgeMs`, the last 100, no "no preview" answers), and a still-streaming chat reply shows the marks, updated in place so a mark stays mounted as the text grows |
| U114 | **Agent plugin tabs follow the agent's environment.** A plugin `detailTab` slot for agents can set `agentEnvironmentDriver`; the tab only shows when the agent's environment uses that plugin driver. Environments now report `pluginDriver` (`{pluginKey, driverKey}`) even when their config is redacted. | 11-10 | #20657 | `shell/plugins` | done (Nov 11, `integrate/projects-agents`): a slot with `agentEnvironmentDriver` shows only when the agent's environment (its default, else the instance's) is that plugin driver, on the agent page's rail and tab address and the task's agent panels (`plugins/agent-environment.ts`); environments are read only when a slot asks |
| U115 | **Gateway tokens an agent creates wait for a reveal.** An agent can create and revoke gateway client tokens for its responsible person but never receives the value: the token has `pendingReveal` (migration 0463) and the person reveals it once with `POST /tool-gateway/gateway-tokens/:tokenId/reveal` on the gateway's Tokens tab. Connection intents gain kind `reveal_credential` and resource type `gateway_token` (types only; nothing creates them yet). | 11-10 | #20581, #20613 | Apps and tools | done (Nov 11, `integrate/queues-apps`): pending tokens read "Not revealed" and don't count as active; a "Waiting for you to reveal" list with Reveal (`POST /tool-gateway/gateway-tokens/:id/reveal`), the value shown once with Copy and in Client snippets for the visit; checked with stubs |
| U116 | **Tasks open from the batched chat read.** The old UI now opens tasks from `chat-bootstrap` for task lists, the Inbox and the sidebar, preloads the top Inbox rows' chats, and reads less while a task is open (active run queries wait for live events, 15 s safety interval). Extends U109. | 11-10 | #20592, #20563 | `tasks/thread`, `inbox-search/triage` | left out: performance only, as U109; revisit if opening a task gets slow |
| U117 | **Discard a queued message before its queue is acknowledged.** The old UI keeps the trash button while a fresh message has no queue id yet, and the server accepts the comment-cancel route for it (checking author and dispatch state in one transaction). | 11-10 | #20553 | `steering/*` | done (Nov 11, `integrate/queues-apps`): the row menu opens with Cancel on your own saved message before its queue has an id (`DELETE /issues/:id/comments/:id?mode=cancel`); Move and Edit wait for the id. Today only daily-limit chat messages lack an id, and those can't be discarded |
| U118 | **Why a queued edit wasn't saved.** A 409 on a queued-message edit now shows its reason under the editor: `queued_comment_revision_conflict` or `_stale_queue` (save again), `_stale_target` or `_not_pending` (already sent or removed; queue it as new). | 11-10 | #20583 | `steering/*` | done (Nov 11, `integrate/queues-apps`): an edit's 409 shows under its editor with the old UI's wording; a stale queue keeps the editor open to save again, and an already-sent message keeps the text in a box with Copy text (handing it to the composer is left out) |
| U119 | **A review request in chat opens its document.** A confirmation card that asks the person to review a saved document on the same task links it (`#document-<key>`), not only the plan. | 11-10 | #20590 | `tasks/interactions` | done (Nov 11, `integrate/thread-tasks`): confirmation, pick and verdict cards about a saved document other than the plan show a document chip (label or key, plus the revision), linking `#document-<key>&revision=<id>` on the same task and the task's page elsewhere |
| U120 | **Chat shows Working at once after Send.** During ordinary admission the runner turn shows the Working header and Thinking instead of "Queued"; only a queued state with a cause (setup, maintenance) keeps its label. | 11-10 | #20559 | `agent-chat/history + /handoff`, `tasks/run-control` | done (Nov 11, `integrate/thread-tasks`): it wasn't covered. The chat reply reads "Bob is replying" and "Thinking…" while admitted; only a named hold (a queued run's execution `cause`, `waiting_for_provider`) keeps its label (`chat/admission.ts`). The Activity column and the task's live run line read "Starting" and "is working"; since Nov 11 (`runs/named-holds`) they name a queued run's hold from its run detail ([decision 50](decisions.md#50-gaps-found-in-integration-round-7)) |
| U121 | **Leave the agent page once termination is accepted.** The old UI returns to the Agents index as soon as termination is accepted, while cleanup (`terminating`, `cleaning_up`) continues, instead of staying on "Agent not found". | 11-10 | #20667 | `agents/lifecycle` | done (Nov 11, `integrate/projects-agents`): it was broken; a terminated agent leaves the roster and its URL key stops resolving, so the page fell to "There's no agent called …". Retire now goes to the Agents index once `POST /agents/:id/terminate` succeeds |
| U122 | **Pinned sidebar links restored.** The old sidebar again lists pinned links between Inbox and More, with saved order, agent pins, drag and unpin. | 11-10 | #20369 | `shell/navigation` | checked (Nov 11, `integrate/queues-apps`): Starred covers project and agent pins (kept on the server). Not in ui-new: pinning pages (Routines, Skills, Artifacts, Activity, Settings, Cases) and one drag order mixing pages and agents; an old agent pin opens its chat, a starred agent its page. Left out (decided Nov 11): Starred stays projects and agents |
| U123 | **Agents can't close a case by a direct write.** `PATCH /cases/:id` and the keyed upsert now hold an agent's status writes to the terminal handoff rule (only the primary task's agent closes, cancels or reopens). | 11-10 | #20686 | `cases/structure + /history` | left out: applies to agents only; board writes are unchanged |
| U124 | **Search respects private tasks in artifacts.** Artifact results in company search and the company artifacts list now use the task read condition. | 11-10 | #20595 | `inbox-search/search`, `documents-artifacts/library` | left out: server-side; ui-new gets the filtered results |
| U125 | **Retry a Slack form receipt:** `POST /chat-endpoints/:endpointId/provider-work/:actionId/retry`, with Slack forms and receipts kept through retries and restarts. The old UI has no screen for it. | 11-10 | #19825 | Apps and tools | left out: no old-UI screen, and it's provider-work recovery for operators |
| U126 | **Workspace storage is the project's only placement choice.** Migration 0466 drops `projects.environment_id`: `Project.environmentId` is gone, `PATCH /projects/:id` no longer takes `environmentId` or `expectedStorageProviderPluginId`, and the server strips a legacy `executionWorkspacePolicy.environmentId` on create and update. Runs follow the agent default, then the instance default, then local. `PATCH` refuses any storage change, core to plugin as well as plugin to core (`409 project_storage_locked`); `POST /projects` with `environmentId` only picks that environment's storage and doesn't save it. The old UI's Configuration drops the Environment and Workspace storage selectors for a read-only **Available in** list of the environments that can use the project's storage (`GET /companies/:companyId/project-environments`), shown only when a storage plugin is installed or the project uses one, with "Storage plugin unavailable" when its plugin is gone; the task workspace card drops "· project default". Supersedes U112. | 11-11 | #20835 | `projects/defaults`, `projects/lifecycle`, `routines/run-now + /history` | done (Nov 11, `integrate/projects-agents`): "Runs on" and the storage picker removed; a read-only "Available in" row from `GET /companies/:id/project-environments` (only with a storage plugin, "Storage plugin unavailable" when it's gone); saving drops a legacy `environmentId`; Run now's menu reads "Default · <name>" from the agent's or instance default. The task workspace card had no environment label to drop |
| U127 | **Messages a starting run's first turn takes show as sent.** The queue now lists `firstTurnCommentIds` (`IssueQueuedCommentQueue`): messages the target run's first provider turn sealed or will take while it boots. The old UI places them in the conversation at their send time instead of in the queue, keeps their place when the rest is reordered, and drops a saved message the queue never listed once its run settles, so it doesn't hold back the queue id (and Steer, Discard) from later messages. | 11-11 | #20822 | `steering/*`, `agent-chat/history + /handoff` | done (Nov 11, `integrate/queues-apps`): messages in `firstTurnCommentIds` (with a `targetRunId`) leave the strip, its count and auto-steer, and show in the thread as sent; a reorder keeps hidden messages in their place |
| U128 | **Parent crumbs without the task ID.** The old UI's task header shows only the parent's title at every width, and "Private" for a private parent, so the title doesn't change when the link is followed. | 11-11 | #20804 | `shell/misc`, `task-coordination/delegation + /dependencies` | done (Nov 11, `integrate/thread-tasks`): the header crumb shows only the parent's title, a private parent reads "Private"; Details' Parent row keeps the number |
| U129 | **File recovery on a full sandbox disk hands over to Retry.** A saved-files recovery that rested because the sandbox disk was still full (`systemRecovery.state: "exhausted"`, `failure.retryClass: "user_action_required"`, `failure.cause.label: "sandbox_disk_full"`) is no longer re-saved; the old panel says "Free space, then use Retry to save them and finish the task" and hides Recover saved files. Retry now applies a saved accepted result instead of starting a new turn. | 11-11 | #20758, #20819 | `tasks/recovery` | done (Nov 11, `integrate/thread-tasks`): a recovery stopped on a full sandbox disk says to free space and use Retry, hides Recover saved files and the "needs service help" alert, and shows the task's Retry |
| U130 | **Dependent tasks refresh when a blocker changes.** The old UI's live updates refetch every cached task detail whose `blockedBy` or `blocks` embeds a task that was updated, deleted, checked out, released, retried or recovered. | 11-11 | #20836 | `task-coordination/delegation + /dependencies` | done (Nov 11, `integrate/thread-tasks`): it wasn't covered. For the old UI's nine task actions, every cached task detail whose `blockedBy` or `blocks` names the changed task is refreshed (`lib/live-events.tsx`) |
| U131 | **Slack at-mentions only for channel roots.** With "Require at-mention" on, only a channel message that starts a conversation needs an @mention; replies in existing threads and direct messages don't. The old toggle reads "Require at-mention in channels". | 11-11 | #20821 | Apps and tools | done (Nov 11, `integrate/queues-apps`): "Require at-mention in channels", with help that thread replies and direct messages don't need one |
| U132 | **Sentry by user auth token.** The Sentry app gains a second, API-key method (sent as `Sentry-Bearer <token>`) that doesn't expire like the OAuth grant. Catalog data only. | 11-11 | #20823 | Apps and tools | checked (Nov 11, `integrate/queues-apps`): covered; Apps connect offers "Use a user auth token" for Sentry and sends `mcp-user-token` (the server adds the `Sentry-Bearer` prefix) |
| U133 | **Personal request routing.** Every attention card has an `audience` (a person, the Unassigned pool, or the company) and the feed takes `?view=mine\|unassigned\|company\|archived\|all` (default `all`, what ui-new reads), with `viewCounts`. New card actions: `POST /companies/:id/attention/:sourceKind/:sourceId/claim` (an Unassigned card becomes yours), `/transfer` (route it to another person) and `/close` (`withdraw` for everyone, or `archive` / `snooze` for yourself, by the card's `closeModes`). Dismissals take the card's `changeFingerprint`, so a hidden card returns when it changes. `view=mine` carries receipts for requests someone else handled; history gains `scope`, `handledForMe` and action outcomes, and lists approvals (`issueId` can be null). `POST /approvals/:id/cancel` withdraws an out-of-date approval. `deskBadgeCount` now counts the viewer's "For you" cards. The old Inbox opens on Assigned to you with compact cards, a Close… menu, claim and transfer, a shared review side panel, and an "Other" radio on questions. No flag. | 11-13 | #20959, #20961 | `inbox-search/triage`, `decisions/feed`, `approvals/governance`, `shell/navigation` | done (Nov 13, round 8 A; [decision 53](decisions.md#53-requests-are-routed-to-a-person)): Needs you opens on For you beside Unassigned, Company and Everyone (`?view=`), split client-side by the server's audience rule; a Close… menu (Transfer, snooze and archive for you, withdraw for everyone, by `closeModes`) and an owner line with Claim; receipts and an Unassigned pointer on For you; fingerprinted dismissals; Cleared became Archived; history scope and Handled for me; approval withdraw; the nav count follows For you. Gaps in decision 53 |
| U134 | **Decision owners.** A company's default decision owner (`defaultDecisionOwnerUserId`) and budget owner (`budgetOwnerUserId`), and a project's decision owner (`decisionOwnerUserId`), set with `PATCH /companies/:id` and `PATCH /projects/:id`. Placement only: ownerless cards go to that person's "For you" (project owner first, then the company's), and a budget hard stop also goes to the budget owner. The old UI adds the controls to company settings and project properties. | 11-13 | #20959, #20961 | Company settings, `projects/defaults` | done (Nov 13, round 8 A): company settings → General → Request routing (decision and budget owners), project settings → Details (decision owner), in the shared `OwnerMenu` |
| U135 | **Settings → Secrets redesign.** The list shows the team's secrets with Provided by (Organization, or Each user with a count) and Used by (agents); credentials Paperclip saved collapse into "Managed by Paperclip", grouped by origin. One Filter menu; archived hidden until asked. New secret is one step (name, Organization or Each user, masked value, agents, storage only when there's a choice; `NAME=value` paste fills both). The details panel is one scrolling view; Vaults is one flat list with health and counts. `GET …/secret-proposals` takes `order` and `limit`. | 11-13 | #21225 | Company settings | done (Nov 13, round 8 B): four tabs (`?tab=`). Secrets lists organization and each-user secrets with Provided by and Used by, "Managed by Paperclip" grouped by origin (upstream's name heuristic), one Filter menu with chips (archived hidden until asked; Archive and Restore added), folders always on (`?folder=`, old `?path=`) with search across folders; details in one scrolling dialog (`?secret=`, `?definition=`) with agents to grant or revoke (read then write `replaceAdapterConfig`, as upstream), Also set in, details and activity; one-step New secret; My secrets; Vaults as one flat list; Requests with Recently decided (`order=resolved&limit=10`). Kept: rename or describe, version pins, AWS discovery and import. Dropped as upstream did: the Folders/Flat toggle, new GCP and HashiCorp drafts. Not ported: moving a secret to another vault while replacing its value |
| U136 | **MCP Apps views in the task chat.** A connected app's tool call can render a sandboxed iframe view under the tool card (Circleback first): `GET /issues/:id/mcp-app-views`, `GET …/:viewId`, `POST …/:viewId/tool-calls` (app-only tools, `tools:use`, policy and Ask first apply), `PUT …/model-context` (context for the next run) and `POST …/messages` (a message the view proposed, sent only after the viewer clicks Send). Full screen, and provider tool icons from `GET /companies/:id/tool-icons`. No flag. | 11-13 | #21119, #21266 | `tasks/thread`, `agent-chat/history + /handoff`, Apps and tools | deferred (decided Nov 13): until the user uses an app that has a view. A large addition (an iframe host with a postMessage bridge and CSP) in the task thread and chat |
| U137 | **Connected-app skills to review.** Apps that publish skills over MCP list them for review: `GET /companies/:id/mcp-skills`, `…/:skillId/content`, `POST …/approve` (bound to the manifest digest, optional allowed tools) and `…/decline`. The old Company Skills page has a "Connected app skills" section. | 11-13 | #21219 | Skills | done (Nov 13, round 8 D): a "Connected app skills" card at the top of the Skills Library while an app publishes any; Read instructions as plain text, Approve bound to the manifest digest (optionally with the requested tools), Decline, Turn off; reasons and name collisions shown |
| U138 | **Move it forward now.** While a continuation waits to start, the task's interruption carries `retryAction: "move_forward"`; the old UI reads "Waiting for the agent to finish other work. Paperclip continues this task by itself." with **Move it forward now**, which posts `/issues/:id/retry` with `retryAction`. The answer can be `alreadyMovedOn` ("The task already moved on, so nothing new was started."). | 11-13 | #21373, #21385 | `tasks/recovery`, `tasks/run-control` | done (Nov 13, round 8 C): a waiting continuation reads "Waiting for the agent to finish other work. Paperclip continues this task by itself." with Move it forward now in the task notices (`retryAction: "move_forward"`); `alreadyMovedOn` gets its own toast; rows don't offer it |
| U139 | **Try again on a model-unavailable failure.** A "Model unavailable" failure marker offers Retry like "Run failed", and the server rechecks the model first; when it's still unavailable the error carries `native_provider_model_still_unavailable` and the old UI's toast links the agent's model settings. | 11-13 | #21244 | `tasks/recovery`, `agent-chat/history + /handoff` | done (Nov 13, round 8 C): the Model rejected notice (`choose_model`) offers Try again on the failed run; `native_provider_model_still_unavailable` gives a "Model still unavailable" toast linking the agent's runtime settings, also from the Runs section and the run modal. Gap: chat run lines have no Try again (existed before) |
| U140 | **Configuration warnings after a save.** `PATCH /projects/:id` and the routine writes can return `configurationWarnings`; the old UI shows "Project saved" or "Routine saved" with their messages as a warning toast. | 11-13 | #21280 | `projects/defaults`, `routines/definition` | done (Nov 13, round 8 D): a "Project saved" or "Routine saved" warning toast from `configurationWarnings` (`lib/configuration-warnings.ts`), replacing the card's own success toast |
| U141 | **Agent page and org chart refresh; renaming instruction files.** The old agent detail and identity editing are reworked and the org chart gets three card tiers. `PUT /agents/:id/instructions-bundle/file` takes `renameTo` (with `baseHash`) to rename a file; avatars take `?view=portrait` (`agentAvatarUrl(..., view)`). | 11-13 | #20973 | `agents/instructions`, `agents/roster`, `agents/organization` | done (Nov 13, round 8 D): Rename for managed instruction files (`renameTo`, `baseHash`, with the draft). Portrait avatar not used (ui-new's avatars are small discs; the agent header could try it later); the three card tiers belong to the old canvas org chart and don't apply |
| U142 | **AI Connection sign-in picks the computer itself.** The "which computer" picker before an AI Connection sign-in is gone; the server chooses, and a failed start explains itself. | 11-13 | #20906 | `agents/runtime`, Companies and onboarding | done (Nov 13, checked): ui-new has no computer picker; it only signs in on Core's machine (`local/attempts`) |
| U143 | **The person's time zone.** `PATCH` workspace preferences takes `timeZone` (IANA), and the old UI saves the browser's zone once per load so chat agents read times in it. | 11-13 | #20898 | `agent-chat/history + /handoff`, User profile | done (Nov 13, round 8 D): the company shell saves the browser's IANA zone once per load when it differs (`lib/time-zone.ts`, `PUT /companies/:id/workspace-preferences/me`, silent) |
| U144 | **Chat pins first, drag to reorder.** Pinned agents lead the chat list in their saved order and can be dragged. | 11-13 | #20830 | `agent-chat/history + /handoff` | done (Nov 13, round 8 C): starred agents (the pins, U66) already led the nav; now they drag by a grip (mouse, touch, keyboard), the order kept per person and company in this browser as upstream does. Phones have no nav list |
| U145 | **An open chat refetches when its conversation settles.** `issue.updated` for the visible conversation refreshes its comments. | 11-13 | #21054 | `agent-chat/history + /handoff`, `shell/live-updates` | done (Nov 13, checked): `issue.updated` invalidates the task's detail key as a prefix, which covers the chat's comments; a test covers it |
| U146 | **Task links keep another company's prefix.** Markdown links to `/<PREFIX>/issues/…` of another company stay there instead of being rewritten to the current company. | 11-13 | #21026 | `shell/misc` | done (Nov 13, round 8 D): task links in messages keep another company's prefix (`taskLinkPath`); bare identifiers of other companies in plain text still aren't linked |
| U147 | **Unpriced usage per row.** `CostByAgent`, `CostByAgentModel` and `CostByProject` carry `unpricedEventCount`; the old reports mark rows whose cost is missing rather than zero. | 11-13 | #20889 | Activity and costs | done (Nov 13, round 8 D): agent, model and project cost rows show "— No price" or "N without a price" from `unpricedEventCount` |
| U148 | **No single project storage choice.** New project shows the storage choice only when more than one group is offered. | 11-13 | #20875 | `projects/lifecycle` | done (Nov 13, checked): New project's storage menu only shows with a storage plugin installed, so never with one choice |
| U149 | **Plainer recovery wording.** "An agent is choosing the next step", "Waiting for you", "Needs a fix before Retry", "Task could not continue", and the new "Paperclip tried to continue this task again…" system notice. | 11-13 | #21348 | `tasks/recovery` | done (Nov 13, round 8 C): the recovery card's meta line says what follows in upstream's words; the new "Task could not continue" notice shows as the server writes it |
| U150 | **OAuth error text.** Errors from OAuth endpoints show their `error_description` instead of generic not-found copy. | 11-13 | #21012 | Sign-in and connect flows (outside a company) | done (Nov 13, round 8 D): the API client prefers `error_description` over a bare OAuth `error` code, app-wide |
| U151 | **Waiting for an agent's slot, with place in line.** A queued run that never started no longer counts as live or working. While the agent's `maxConcurrentRuns` is full, its `execution.agentQueue` (`agentName`, `maxConcurrentRuns`, `runningCount`, `position`, `queuedCount`) and cause `agent_at_capacity` give "Waiting for <agent> · N slots max · k of n in line · Configure". A routine hold is cause `routine_execution_in_progress`, "Waiting for <task> to finish". After 30 s with no named hold the old UI shows "Waiting to start" (an hourglass, no spinner). `Issue`/`CompactIssue.runningDescendantCount` counts only started descendants, and the sidebar's live counts drop queued runs. Stop on a run still waiting in line returns the task to `todo` (#21407). ui-new's `liveIssueIds` (`tasks/people.tsx`) counts every live run, queued included. | 11-14 | #21405, #21447, #21564, #21407 | `tasks/run-control`, `agent-chat/history + /handoff`, `shell/navigation`, `tasks/organize` | done (Nov 14, round 9 A): queued runs that haven't started read as waiting (`runs/queue-wait.ts`, `runs/QueueWait.tsx`): a Waiting pill on rows, cards and the task header; "Waiting for <agent> · N slots max · P of Q in line · Configure" (to the agent's runtime settings), the routine hold, or "Waiting to start" after 30 s on the live run line, chat Activity, the live reply and Runs. Project counts leave queued runs out; nav counts already did. Stop on a waiting run re-reads the task. Left: the run modal has no agent line; the Live filter and project "stuck work" still include waiting tasks (as upstream's `liveIssueIds`); queued Stop still reads "Cancel" |
| U152 | **A refused Retry says why.** `POST /issues/:id/retry` waits up to 5 s for admission; a refusal answers `200` with `accepted: false` and `refused: { reason, message }`, and the old UI shows `message`. ui-new's `retryReceiptOutcome` (`tasks/retry.tsx`) reads any `accepted: false` as a replaced attempt. | 11-14 | #21497 | `tasks/recovery` | done (Nov 14, round 9 A): a refused Retry toasts "<task> hasn't started" with `refused.message`, for every `useTaskRetry` caller |
| U153 | **New tasks save in the background.** The old New task dialog closes at once and saves in the background. A failed save reopens its draft and files with the error; if another draft is open, it stays and the failed request is offered as a retry. Each request keeps its creation key through retries and reloads. ui-new's `tasks/NewTaskDialog.tsx` waits for the server; this has to fit with the write queue (U13). | 11-14 | #20831 | `tasks/create` | done (Nov 14, round 9 C): Create closes New task at once and queues the task in the U13 write queue with its creation key, its draft and (in the tab's memory) its files; a pending row tops the task and project lists until it lands (Sending…, Saved offline; Edit, Retry, Discard on failure). A failed save reopens its draft, error and files when the dialog is free, otherwise a toast offers Retry; the key survives Retry, reloads and a reopened draft. Files don't survive a reload (the task is created and a toast names the files to attach again; upstream keeps them). A click on a toast no longer closes an open dialog (`ui/Dialog.tsx`) |
| U154 | **Live progress for connected-app tool calls.** A long app tool call reports progress (`ToolCallProgress`: progress, optional total, a short message) under its tool card in the task chat: `GET /issues/:id/tool-call-progress` (`ToolCallProgressSnapshot[]`, for a reload mid-call) and the live event `heartbeat.run.tool_progress`. Migration 0484. The sync only added the event to `keysForEvent`'s stream-only cases. | 11-14 | #21449 | `tasks/thread`, `agent-chat/history + /handoff` | done (Nov 14, round 9 B): a long app tool call's progress shows under the task thread's live run line and the agent chat's running step: a bar (or a sweep with no total), the app's message, percent and elapsed time (`tasks/tool-call-progress.ts`, `tasks/ToolCallProgress.tsx`). It reads `GET /issues/:id/tool-call-progress` when a tool starts and on tab focus, then `heartbeat.run.tool_progress`; the thread holds the run's interest only while a tool is in use. Not covered, as upstream: the same tool called twice at once, and calls that became MCP Tasks |
| U155 | **An app's form questions in the task chat (MCP elicitation).** An app's question becomes an `ask_user_questions` card titled "<App> needs your input", only a person can answer (`human_only`), its `questionSet` has text (with an initial value and length or date checks), choice, yes/no and number fields, and the button reads "Send to <App>". Skip on an app's question wakes the agent. `requests/RequestCard.tsx` already renders `freeText` options and `submitLabel`; check initial text, validation errors and Skip. | 11-14 | #21466 | `tasks/interactions`, `decisions/feed` | done (Nov 14, round 9 B; was missing): cards with a `questionSet` render it exactly: initial text, number fields, choices with Recommended defaults, checks before sending with per-field errors, "Send to <App>", and a visible Skip for app questions; the card names the app (`requests/QuestionSetForm.tsx`, `requests/question-set.ts`), in the thread and the Inbox |
| U156 | **Tailscale networks for SSH environments.** A Tailscale card in Apps and the page `/apps/tailscale`: device sign-in, the tailnet's machines, disconnect (`GET/POST /companies/:id/tailscale-connections`, `…/:connectionId/device-login`, `…/:id/devices`, `DELETE …/:id`, `/tools/oauth/tailscale/callback`). The SSH environment form gains Network (Direct connection or Tailscale), a machine picker, and pairing (`POST …/:id/pairing` makes the key secret and an install command); the list reads "ssh via Tailscale", and Test waits until the environment is saved. Its secrets are system-owned (hidden from secret lists). Migrations 0480–0482. | 11-14 | #20617, #21526 | Apps and tools, Instance settings (environments) | done (Nov 14, round 9 D): Connections → Tailscale (`/:prefix/connections/tailscale`; `/apps/tailscale` redirects): device sign-in (reserved tab, link if blocked, 2 s checks, needs-approval and 10-minute expiry, cancel), each tailnet's machines, New SSH environment, Disconnect; a Networks card on Browse for instance admins and local access. The SSH environment form gets Network (Direct or Tailscale, once a tailnet is connected), tailnet and machine pickers, and pairing with a copyable command; Tailscale drafts are tested from the list once saved. Gaps: the pairing private key is an ordinary company secret (the server's choice), so it shows in Secrets; legacy auth-key-only Tailscale environments must pick a tailnet and machine; non-admins can't change an environment's machine |
| U157 | **SSH environments use the agent's AI account.** `SshEnvironmentConfig.useHostAuth`: the old UI saves `false` for new SSH environments and offers "Use authentication configured on the remote machine" under Advanced. A missing field means host auth, so SSH environments ui-new creates keep the old behaviour. Creating or testing an agent on an SSH environment without host auth needs an AI account (`422 ssh_ai_connection_required`). Files: `settings/company/environments-model.ts`, `agents/new/*`, onboarding. | 11-14 | #21248 | Instance settings (environments), `agents/runtime`, `agents/hire` | done (Nov 14, round 9 D): new SSH environments save `useHostAuth: false`; Advanced has "Use authentication configured on the remote machine" (on for environments saved without the field). New agent and onboarding warn beside Sign-in and turn `422 ssh_ai_connection_required` into plain words with Connect and Environment settings; the agent runtime's Test environment uses the same message |
| U158 | **Sign-in step for a pasted MCP server.** "Advanced authentication" gives way to a stated default with Change and five options with their fields below each: Let Paperclip check, Key or token, Browser sign-in, Custom headers, No sign-in needed; client ID and secret behind "Use your own client ID"; the stepper reads "Pick app · Connect". Compare `apps/Connect.tsx` and `apps/advanced/PasteConfig.tsx`. | 11-14 | #21469 | Apps and tools | done (Nov 14, round 9 E): the pasted-server sign-in step is a stated default with Change, five radio cards with fields under each, "Use your own client ID" under Browser sign-in, and the App key after a challenge; descriptions behind info tips. ui-new's byo page has no stepper, so "Pick app · Connect" doesn't apply |
| U159 | **Machine sign-in for organization connections** (OAuth client credentials): a key Paperclip holds (the person registers its PEM or JWK with the provider) or a client secret; test and activate, rotate, complete a key rotation. `POST /companies/:id/tools/machine-sign-in`, `GET /tool-connections/:id/machine-sign-in`, `POST …/test`, `…/rotate`, `…/rotate/complete`. In the old UI it's a sign-in option in the pasted-MCP step (`MachineSignInSetup`). | 11-14 | #21473, #21566 | Apps and tools | done (Nov 14, round 9 E): machine sign-in is a sixth choice in the byo step (Paperclip key with PEM and JWK Copy, or a client secret; a passing Test finishes it). The connection's Settings tab has a Machine sign-in card: status, Test (saves client ID and scopes), rotation (stage a key, then Complete; or replace the secret, tested first) and switching method. Secrets are never shown after saving. Rotation is ui-new's control (upstream has it API-only). Drafts aren't resumed in the byo page after a reload; their Settings card finishes them |
| U160 | **Request ids on plain HTTP.** `crypto.randomUUID` is missing outside secure contexts; the old UI's task and chat send paths now use its fallback helper. ui-new has 11 unguarded calls (`requests/DecisionControls.tsx`, `tasks/integrations/ChatBinding.tsx`, `BrowserViewer.tsx`, `agents/new/NewAgentPage.tsx`, `onboarding/AgentOnboarding.tsx`, `apps/chat/SlackSetup.tsx`, `apps/pools/pool-model.ts`) beside two duplicate helpers (`tasks/request-id.ts`, `tasks/new-task.ts`). | 11-14 | #20308 | `shell/misc` | done (Nov 14, round 9 C): one helper, `lib/random-id.ts` (randomUUID, then getRandomValues, then Math.random), replaces about 20 direct calls and the duplicate `tasks/request-id.ts`; a test fails if `randomUUID` appears elsewhere in `src/` |
| U161 | **Activity actors are named.** Activity lists carry `ActivityEvent.actorName` (an agent's or member's name, or "Board"); stopped tasks are explained in plain words, and a Stop while waiting logs `issue.updated` with reason `stopped_while_waiting`. ui-new's `actorName()` (`tasks/activity-format.ts`) says "A plugin" or looks the user up. | 11-14 | #21406 | Activity and costs, `tasks/thread` | done (Nov 14, round 9 B; was wrong): activity lines prefer the server's `actorName` ("You" kept, lookup as fallback); `stopped_while_waiting` reads "stopped the run before it started, so nobody is working on it now" (ui-new's wording; the old UI has none) |
| U162 | **Board users can discard agent-authored queued messages.** The queue's `canDiscard` now allows it; editing stays author-only. ui-new follows `entry.canDiscard`; check the label and the 409 path. | 11-14 | #21458 | `steering/*` | done (Nov 14, round 9 A): agent-authored queued messages offer "Discard message" when `canDiscard` allows; Edit stays author-only; the 409 path was already right (test added) |
| U163 | **GitHub bot sponsors.** A chat task sponsor is yourself unless you're an admin; the old UI uses avatar pickers and defaults new guests to the signed-in member. File: `apps/chat/GitHubBot.tsx`. | 11-14 | #21218 | Apps and tools | done (Nov 14, round 9 E; needed a fix): avatar pickers for the responsible member and guest sponsor, limited to yourself unless you're an owner, admin or instance admin; a new guest defaults to you; Save explains a configuration the server would refuse |
| U164 | **A plugin's first configuration save.** Save is enabled while no configuration is saved yet, even when the form matches its defaults, and a completed save stays with its plugin and company. ui-new's `plugins/PluginConfigForm.tsx` enables Save only when the form changed. | 11-14 | #19847 | Instance settings | done (Nov 14, round 9 C; was wrong): Save is enabled while no configuration is saved, even at the defaults, and a finished save updates the plugin and company it was made for |
| U165 | **Ollama billers by name.** Costs show "Ollama" and "Ollama Cloud" (`activity/costs-model.ts`, `usage-model.ts`). | 11-14 | #20420 | Activity and costs | done (Nov 14, round 9 C; was wrong): one provider-name table for costs and usage, with Ollama and Ollama Cloud, matched in any case |
| U166 | **Tablet composers above the keyboard.** The task composer stays above the on-screen keyboard on tablets, and keyboard sizing is released during pinch zoom. | 11-14 | #19725 | `tasks/thread` | done (Nov 14, round 9 B; was missing): `layout/keyboard.ts` and `keyboard.css` follow `visualViewport`: while the keyboard is open, the docked panel, task card, dialogs and task modal fit the visible area and the chat composer sits on the keyboard; pinch zoom releases the sizing. Checked with a stand-in viewport only; needs a real tablet |
| U167 | **Foldable subtasks under recent tasks.** The old sidebar's recent tasks fold open to show their direct subtasks with unread counts. API: `GET /companies/:id/issues/summaries?navigation=true` (board only) adds `parentId`, `isUnreadForMe`, `subtaskCount`, `unreadSubtaskCount`; the issue list takes `includeReadState=true`; activity and `heartbeat.run.status`/`queued` live events carry `recentSubtaskParentIds` so only affected groups refresh. ui-new's recent tasks (`layout/nav-prefs.tsx` `useRecentTasks`) read plain summaries. | 11-15 | #21649 | `shell/navigation` | done Nov 15: recent tasks in the full nav fold to show their direct subtasks (`layout/RecentTasks.tsx`, `recent-subtasks.ts`). A parent shows its subtask count and how many are unread for you; unfolded (remembered per company and person) it lists subtasks 10 at a time with your read state, at most 3 reads at once; a recent subtask moves into its unfolded parent's group. Refreshes are bounded: recent summaries and groups sit outside the task-list keys, and live events refetch only the batches and groups they name (the task or `recentSubtaskParentIds`). The rail and the phone have no recent tasks, as before |
| U168 | **A message a starting run's first turn took stays sent.** `GET /issues/:id/runs` adds `firstTurnCommentIds` per run, so the old UI no longer infers those messages as queued (with Steer) once the live queue closes. | 11-15 | #21747 | `steering/*` | done (checked Nov 15 in the sync): ui-new isn't affected. Its strip and thread hide only the server queue's own entries (`composer/queue-model.ts` `visibleEntries`, `QueuedMessages.tsx` `queuedIds`) and never infer queued messages from run inputs, so once the queue is empty the taken messages stay in the thread at their send time |
| U169 | **Who started a retry run.** Issue runs carry `retriedBy`: a named person who pressed Retry, or automatic recovery, with a plain-words `summary`; null for a run that isn't a retry. The old UI doesn't show it yet (the chat agent reads it). | 11-15 | #21486 | `tasks/run-control` | done Nov 15: the task's runs and the run modal say "Retried by <name>" or "Retried automatically", with the server's summary as the tooltip; a retry whose starter isn't recorded keeps the "retry" tag. `retriedBy` is typed locally in `api/issues.ts` (not in `@paperclipai/shared`) |
| U170 | **Request changes on a plan always takes a revision note.** For a confirmation whose target is the `plan` document, the old UI opens the note even when the request doesn't set `rejectRequiresReason`, `allowDeclineReason` or `declineReasonPlaceholder`. ui-new's `requests/RequestCard.tsx` asks for a note only when the payload says so, so a plan from an agent's own confirmation is rejected at once. | 11-15 | #21721 | `tasks/interactions` | done Nov 15: a plan review's Request changes always opens the note (`declineNote`), optional unless the request requires it; a `declineReasonPlaceholder` alone now opens the note too, as in the old UI |
| U171 | **Interrupt hand-off wait.** While an Interrupt is delivering queued messages, the queue's `executionWait` reads "Sending your messages." (`interrupt_handoff`), and a starting run takes messages merged into an automatic wake. ui-new shows `executionWait.message` in the strip head. | 11-15 | #21661 | `steering/*` | fixed Nov 15: during an `interrupt_handoff`, your plain messages count as sent and leave the strip for the thread on every page load, as in the old UI (upstream's own test expects the strip gone, so ui-new doesn't show "Sending your messages." there); no error notice |
| U172 | **Chat completion reports.** `ConversationTaskHandoff.completionReportCommentId` names the reply that reported a task's latest completion, once delivered. The old UI doesn't read it; the server uses it to report an outcome once. | 11-15 | #21489 | `agent-chat/history + /handoff` | left out: server-side delivery bookkeeping that the old UI doesn't show either |
| U173 | **Cases and Status links keep the company prefix.** The old UI's `company-routes.ts` now counts `cases` and `status` as board routes. | 11-15 | #21794 | `cases/browse`, Status cards | checked Nov 15, fixed in part: board links to cases and status were already prefixed, and the unprefixed redirects wait for the companies list; an agent's `/cases/…` and `/status/…` links in messages now open under the company, in the same tab (`boardLinkPath`) |
| U174 | **A returning task opens from the browser's saved read cache.** The old UI saves a recently opened task's first chat frame and shows it before any server response, and keeps it on a 404 from the plan, run or work-product read. | 11-15 | #21671, #21650, #21684 | `tasks/thread` | left out: an old-UI loading optimization; ui-new loads tasks its own way. Revisit if task opening feels slow |
| U175 | **Pull request link status on page load.** Link status is now cached in the database (migration 0489, `link_previews`). Once a page has loaded, the old UI reads the saved status of every mounted pull request link in one request, `GET /companies/:companyId/link-previews/cached?url=…` (up to 50 per request, `LINK_PREVIEW_BATCH_LIMIT`; board only; never contacts GitHub), then refreshes links with no saved status on browser idle, three at a time and at most 200 per page, through `GET …/link-preview`. That read is now rate-limited per company and viewer (600, then 429 with `Retry-After`); `maxAgeMs: 0` means stale; a failed refresh keeps the last known preview instead of dropping it. ui-new reads a preview only while its card is open (`tasks/LinkPreview.tsx`, `api/link-previews.ts`), so a link shows no status mark until someone hovers it, and a failed read (now possibly a 429) answers `preview: null`. | 11-16 | #21746 | `tasks/thread`, `tasks/discussion` | done (Nov 16, `thread/link-status-cache`): marks read their saved status on load from `link-previews/cached` (50 a request), a streaming reply included, and refresh the rest on browser idle, 3 at a time and 200 a page (`tasks/link-preview-loader.ts`, `LinkPreviewProvider.tsx` in the company layout). A failed read keeps the last preview; a 429 pauses every preview read for its `Retry-After` (the old UI doesn't). Task descriptions still get no marks (as before). Gaps: `cached` leaves out a link nobody has looked up, so each new page refreshes those once; `api/client.ts` drops response headers, so `api/link-previews.ts` has its own request to read `Retry-After`. |
| U176 | **Recents opens tasks faster.** The old UI's Recents re-warms its tasks on navigation, and opening one no longer waits for the ten-task `chat-bootstrap` preload (#21939, #21904); its status icons are aligned and the fold controls moved right (#21859). The server's `/runs?view=recent` read is now indexed, which ui-new gets for free. | 11-16 | #21939, #21904, #21859 | `shell/navigation` | left out: old-UI loading and layout changes; ui-new doesn't use `chat-bootstrap` (U116) and has its own Recents layout |
| U177 | **Delete data read through a connection.** A tool connection's saved tool results, approval previews, app views and the transcripts of runs that used it can be deleted. `GET /tool-connections/:id/stored-content` gives the counts (`ToolConnectionStoredContent`: tool calls, approvals, app views, runs, runs in progress) and any deletion; `POST …/stored-content/deletion` starts one and `GET …/stored-content/deletion` follows it (`ToolConnectionContentDeletion`, `pending` or `completed`, `retrying`; the old UI polls every 2 s until it completes). `DELETE /tool-connections/:id?deleteStoredContent=true` removes the connection and starts the deletion (`contentDeletion` in the response); `ToolConnection.contentDeletedAt` is new. The old UI shows a "Delete data read through this app" row on the connection's page (people who can configure it, tool connections only) with a confirmation that says whole transcripts go, runs still working are skipped, and what agents wrote into tasks stays; and an "Also delete data read through this connection" checkbox in Remove (not for pools or chat endpoints). Server work runs in the background (migration 0490, `tool_connection_content_deletions`). ui-new has neither (`apps/AppDetail.tsx` Disconnect, `api/tools.ts`). | 11-17 | #22010 | Apps and tools ("Connectors") | build: a row on the connection's Settings tab with the counts, Delete with that confirmation, and progress while it runs; the checkbox in Disconnect |
| U178 | **Google Workspace data-use disclosure, and services on Reconnect.** Google's review requires a visible disclosure just before its consent screen. The old UI's service picker now lists, per chosen service and access level, what agents can do (Gmail drafts but never sends, though Google's screen mentions sending), and that content goes only to the workspace's AI model provider, isn't used to train general models, and stays in tasks and run history until deleted, with a privacy policy link (`googleWorkspaceDataUseDisclosure`, `ui/src/features/connections/googleWorkspaceDisclosure.ts`). Reconnect on a Google Workspace connection now opens the same picker and sends `workspaceServices` with `startOAuth` (#21998). The server also keeps the unified client inside the 14 submitted scopes (#22001). ui-new's Google services field (`apps/setups/SetupExtras.tsx`) has no disclosure, its tip says Google's screen asks for exactly this access, and its Reconnect (`apps/AppDetail.tsx`) sends no services. | 11-17 | #21998, #22001 | Apps and tools ("Connectors") | build: the disclosure under the services field at connect and on Reconnect (visible: it's a required notice, not help text), Reconnect asks for services, and the tip's wording follows Google's sending note |
| U179 | **Inbox badge for the signed-in person.** The old UI's nav count now reads `deskBadgeCount`, keyed by user, and shows 0 until a user is known; it had counted for everyone. | 11-17 | #21953 | `inbox-search/triage` | checked Nov 17: already right. ui-new's count (`inbox/needs-you.ts`) is For you filtered by the session's user, and sign-out clears the query cache |
| U180 | **Routines page: folders load with the list.** The old Routines page waits for its folders before grouping by folder (no more "Unknown folder" or a jumping list), falls back to no grouping if the folder read fails, and trims its toolbar (no Select button or repeated summary; icon Sort and Group). `foldersApi.list` takes a signal. | 11-17 | #22009 | `routines/management` | left out: old-UI layout and loading; ui-new's Recurring panel has its own folder handling and shows no unknown folders |
| U181 | **Connector permission forms stay responsive.** On large action lists the old UI mounted a test dialog per action and waited for reads before showing a saved choice; it now mounts dialogs on open, shows the pending choice at once and reuses the save response (`useConnectionPermissionSave`). Several tool reads take a `signal`. | 11-17 | #22008 | Apps and tools ("Connectors") | check: whether ui-new's Permissions tab (Off / Ask first / Allowed per action, agent access) is slow on a connection with many actions; build only if it is |
| U182 | **Clearing a project's variables with `null`.** `PATCH /api/projects/:id` with `env: null` now clears them (bug list entry 7). ui-new's `projects/settings/settings-model.ts` sends `{}` instead. | 11-17 | #9883 (watch) | Project settings | check: switch to `null` once server1 runs a build from source; until then keep `{}` |
| U183 | **Reparent cycle errors.** Moving a task under itself or one of its descendants (with `parentDepthPolicy: "allow_nested"`, as board routes send) returns 422 "Issue cannot be its own parent", "…under one of its own descendants" or "…parent chain already contains a cycle". | 11-17 | #14119 (watch) | `tasks/*` parent picker | check: the parent picker shows the server's 422 message instead of a generic failure |
| U184 | **Deleting an agent with an open chat or routines.** No longer a 500: open chats are detached, and the agent's routines are unassigned and paused. | 11-17 | #16706, #21923 (watch) | Agents, Recurring | check: the delete dialog says routines will be paused and unassigned; Recurring shows them unassigned afterwards |
| U185 | **Concurrent document saves return 409.** A second save that loses the revision race now gets 409 instead of 500. | 11-17 | #18277 (watch) | Documents | check: ui-new's document editor treats it as its existing conflict case |
| U186 | **Truncated run output in `result_json`.** Runs can carry `stdoutTruncated`, `stdoutFullChars`, `stderrTruncated`, `stderrFullChars`, keeping the last 16 KB of each stream. | 11-17 | #18578 (watch) | Runs | left out: ui-new doesn't read `resultJson.stdout`; the run log is the full record |
| U187 | **Claude Fable 5.2 for `claude_local`.** `claude-fable-5-2` (Bedrock `global.anthropic.claude-fable-5-2`) heads the model list, takes every effort level, and needs Claude Code 2.1.321 or later; Fable 5.1 moves down with the older releases. | 11-19 | #22222 (watch) | Agents (model picker) | check: the picker lists it from the server and offers its effort levels; no build expected |
| U188 | **Held tasks show Blocked, and agents can't move them out.** A task whose wakes are held by a resolved no-replay recovery record now has `displayStatus` `blocked` (it showed `monitoring` or in progress). An agent that moves such a task out of `blocked` (status change, `reopen`/`resume` comment, checkout) gets 409 with `recoveryActionId`, `cause` and `nextAction`; people and closing are unaffected. | 11-19 | #22215, #22245 (watch) | `tasks/*`, task recovery | check: these tasks show the Blocked capsule and their recovery notice with Retry; no build expected |
| U189 | **No Retry button while a due automatic retry starts.** For up to 2 minutes after a scheduled retry is due, the task's interruption state is `working` instead of failed with `canRetry`. | 11-19 | #22306 (watch) | Task recovery (`tasks/TaskRecovery.tsx`) | check: ui-new shows working, not Retry, in that window; no build expected |
| U190 | **Instruction history lists saves.** Instruction history now returns each saved revision with its real writer, run and save time (it returned none, and a current revision dated 1970 credited to the reader). | 11-19 | #19515 (watch) | Agents (instructions) | left out for now: ui-new has no instruction history view; the data is there if one is built |

- Plugin hosting (decision G): built in M6 rounds 2 and 3; the `organizationSwitcher` slot and local
  folders in M7 round 2.
- Parity audit: every row in [capabilities.md](inventory/capabilities.md) is `done` or `dropped` with
  a reason.
- The responsive pass: mobile layouts for every screen not folded in earlier (decision H). And an
  accessibility pass against the design system's patterns.
- Deploy with [deploy/](../../deploy/README.md), run it beside the old UI for a while, then switch.

After M7, stage 3 work starts in earnest.

## Stage 2: upstream bug fixes (ended)

Until the hard fork, fixes for something upstream's code or docs got wrong were sent upstream as
pull requests on `fix/*` branches off `master`. Three are still open (#17828, #17905, #20710); their
changes come into `main` in hard-fork step 2. Since 2026-11-17 the list,
[fork/upstream-fixes.md](../../fork/upstream-fixes.md), is the fork's bug list, fixed in our tree.

Reorganized Nov 16, 2026, ahead of a possible hard fork ([hard-fork-plan.md](../../fork/hard-fork-plan.md)).
Stage 2 used to hold small features too (2b), and upstream-fixes.md held a few API additions. Those
are now feature ideas in stage 3, which may or may not go upstream. Where the old numbers went:

| Was | Now |
| --- | --- |
| 2a-1 to 2a-6 | [Upstream fixes](../../fork/upstream-fixes.md) 34 to 39 |
| 2a-7 (plugin SDK link on Windows) | Upstream fix 4 (closed: Windows-only) |
| 2b-8 (project documents) | [3.4](#34-project-knowledge-base), a new feature |
| 2b-9 to 2b-13 | [F1 to F5](#317-smaller-feature-ideas) |
| 2b-14 (report to chat) | Done upstream on Oct 30, 2026 (#18374, `send_chat_message`; [decision 48](decisions.md#48-upstream-sync-2026-11-01)) |
| 2b-15, 2b-16 | [F6, F7](#317-smaller-feature-ideas) |
| Upstream fixes 8, 10, 11, 12, 13 | [F8 to F12](#317-smaller-feature-ideas) |

## Stage 3: features

Since the hard fork these are built in core: new tables, routes, prompt changes and server logic as
needed, on a branch per feature merged into `main`. A plugin is still fine for something
self-contained. "How they're built" below is the soft fork's plugin-first approach, kept as
history; the per-entry approaches that depend on it get revisited when each feature is picked up.

### How they're built (before the hard fork)

- **Plugin first.** One fork plugin, `packages/plugins/fork-paperclip`, can hold all of these. Plugins
  get their own Postgres schema and migrations, JSON routes under `/api/plugins/:pluginId/api/*` (which
  `ui-new` calls like any other API), agent tools, scheduled jobs, event subscriptions, and read access
  to allowed core tables. Plugins never conflict with upstream.
- **A fork skill to steer agents.** Plugins can't add to the core prompt. The skill in [3.10](#310-core-skill-add-on)
  tells agents when to use the plugin's tools: read project docs, save memory, read announcements
  (and when to message the user with upstream's `send_chat_message`).
  Plugin plus skill covers most of stage 3 without touching upstream code.
- **No changes to upstream's source.** A feature, or the part of one, that a plugin can't hold moves to
  [stage 4](#stage-4-source-change-features-later), or is offered upstream as a feature idea. Keeping stage 3
  this way keeps the deployment on upstream's published image and the syncs as they are
  ([FORK.md](../../FORK.md#plugins-and-the-deployment)).
- **One branch per feature.** `exp/<name>` off `main`, merged back once it's stable. Add the branch
  type to FORK.md's branch table when the first one starts.
- **Known limits.** The plugin worker can't read the attention feed, Decisions, budgets or runs
  (FORK.md). Features that need those combine data in `ui-new` instead.

### How each idea fits

Sorted Nov 15, 2026, from the entries below. "Stage 3" means it fits a plugin, a skill or `ui-new`
alone; anything else is deferred or waits on upstream.

| Idea | Fits stage 3? | Deferred part |
| --- | --- | --- |
| [3.10](#310-core-skill-add-on) Core skill add-on | Yes, no plugin needed. Start first: the other features lean on it. | — |
| [3.13](#313-briefings-and-reports) Briefings and reports | Yes: a recurring task and upstream's `send_chat_message`; a plugin only for milestone triggers | — |
| [3.15](#315-an-in-app-guide-to-paperclip) In-app guide | Yes, `ui-new` only | — |
| [3.1](#31-custom-statuses-and-status-rules) Custom statuses and rules | Yes, as display statuses over the seven | Fully custom workflows (out of scope) |
| [3.2](#32-custom-fields) Custom fields | Yes | Server-side filtering and sorting on fields |
| [3.7](#37-announcement-channels) Announcement channels | Yes, plugin plus skill | — |
| [3.9](#39-meetings) Meetings | Yes, scheduled tasks plus a plugin calendar | — |
| [3.8](#38-assigned-comments-and-review-assignments) Assigned comments | Yes, the assigned comments | Driving review stages from them |
| [3.5](#35-memory-service) Memory service | Yes, in core on Hindsight ([proposal](proposals/memory-service-hindsight.md)); agent tools after hard-fork step 4a | — |
| [3.4](#34-project-knowledge-base) Project knowledge base | Yes, as a new feature (no longer waiting on upstream) | Docs in the run prompt (a plugin tool and the skill stand in) |
| [3.14](#314-company-instructions-companymd) Company instructions | Partly: a plugin keeping a shared section of each agent's instructions in sync | One `COMPANY.md` added to every run's prompt, unless upstream takes it |
| [3.3](#33-lists-and-sprints-on-hold) Lists and sprints | On hold. A plugin first if it resumes | Server-side filters and agent visibility, if the plugin's limits matter |
| [3.6](#36-voting) Voting | Tabled | — |
| [3.11](#311-runner-visibility-beyond-the-api) Runner visibility | No: plugins can't read runs. Propose upstream | Stage 4 if upstream declines |
| [3.12](#312-chat-outside-tasks-dropped-kept-as-a-long-term-idea) Chat outside tasks, prompt suggestions | No | Stage 4, or proposed upstream |
| [3.17](#317-smaller-feature-ideas) Smaller feature ideas (F1 to F12) | No: each changes upstream's server or an adapter | All of it: offered upstream where it would help any user, otherwise stage 4 or the hard fork |
| [3.16](#316-upstreams-coordinator-workspace) Coordinator workspace | Decided; the two Inbox ideas are stage 1 work (U36) | — |
| [3.20](#320-a-dedicated-workspaces-page) Workspaces page | Yes, in core | — |
| [3.21](#321-agent-inboxes-a-recent-changes-feed-for-agents) Agent inboxes | Yes, in core; an idea to try out first | — |

### 3.1 Custom statuses and status rules

**Task:** [BRA-177](/BRA/issues/BRA-177)

- **Have:** seven fixed statuses. Review and approval stages start on `in_review` and `done`.
- **Missing:** your own status names, and rules on other statuses.
- **Approach:** decided ([question 3](#questions-for-you)): keep the seven as the underlying state,
  and let a project define display statuses that each map onto one of them ("QA" maps to `in_review`,
  "Waiting on client" to `blocked`). The plugin stores the mapping and each task's display status, and
  agents and review stages keep working unchanged. Rules ("moving to QA asks Sam to sign off") become
  plugin event handlers that set up review stages through the API. Fully custom workflows, which would
  mean changing upstream's status enum, are out of scope.
- **Risk:** low as a plugin.

### 3.2 Custom fields

**Task:** [BRA-178](/BRA/issues/BRA-178)

- **Have:** labels, priority, project, goal, billing code.
- **Missing:** typed fields per project (text, number, select, date, person) shown as list columns.
- **Approach:** plugin tables for field definitions per project and values per task, plus agent tools
  to read and set fields. `ui-new` merges the values into lists, filters and grouping.
- **Risk:** low. Filtering and sorting on server-side lists can't use plugin fields, so `ui-new` filters
  what it has loaded, or the plugin returns matching task IDs.

### 3.3 Lists and sprints (on hold)

**Task:** [BRA-73](/BRA/issues/BRA-73) (spaces, lists, folders and sprints), with [BRA-90](/BRA/issues/BRA-90)–[BRA-93](/BRA/issues/BRA-93)

On hold since Oct 26, 2026 ([decision 14](decisions.md#14-lists-need-their-own-storage-so-theyre-on-hold)). Boards
[L1 to L4](design/boards.md#lists-on-hold) draw it: the task list grouped by list, a list's panel, New list, and a
Lists section on the dashboard.

- **Have:** nothing that fits. Goals were the plan (decision C), but every task in a project with goals
  gets the first one, goals belong to the company rather than a project, and they mean the "why" behind
  work elsewhere.
- **Missing:** a list table (a list belongs to one project, and a task to at most one list, or none),
  list order, and later start and end dates, capacity, rollover of unfinished tasks and burndown.
- **Approach, when it resumes:** a fork plugin table first, or a proposal upstream if the plugin's
  limits matter: server-side task filters and agents can't see plugin data.
- **Risk:** medium. It's new storage for something the task list leans on.

### 3.4 Project knowledge base

**Task:** [BRA-179](/BRA/issues/BRA-179)

- **Have:** task documents and files, project descriptions, workspace file references on tasks.
- **Missing:** documents and files owned by a project, references to repo files, and getting them to
  every run with a short description of each.
- **Approach:** a new feature (since Nov 16, 2026; it used to wait on upstream as 2b-8). Plugin
  storage for project documents, files and repo-file references, shown in the Docs tab's project
  section beside From tasks, with the task document editor; an agent tool that returns the project's
  document index; and the fork skill telling agents to call it at the start of each task. After a
  hard fork, project documents could instead be core tables, as cases' documents are, and go into
  `heartbeat-context`.
- **Risk:** low as a plugin.

### 3.5 Memory service

**Task:** [BRA-180](/BRA/issues/BRA-180)

- **Have:** three memory systems that don't coordinate (decision 5): `para-memory-files`, Claude
  Code's auto memory, and memory connectors. None of them recalls or saves on its own; each depends
  on the model following prompt text.
- **Missing:** one memory per agent that the server keeps up to date and people can read and edit.
- **Approach (proposed Nov 18, 2026):** [Hindsight](https://github.com/vectorize-io/hindsight) run
  beside Paperclip, in core. The server recalls an agent's memories before each run and puts them in
  the wake prompt, and saves a digest of each run afterwards; agents get `memory_search` and
  `memory_save` in the Paperclip MCP endpoint; a Memory section in agent settings lists, edits and
  retires memories. Auto memory and `para-memory-files` go off for agents that opt in. Design, build
  order and open decisions: [proposals/memory-service-hindsight.md](proposals/memory-service-hindsight.md).
- **Depends on:** hard-fork step 4a for the agent tools. Not hard-fork work: it waits for stage 3.
- **Risk:** medium. Another service to run, an LLM bill for extraction, and stale memories steering
  agents. A short spike decides whether to go ahead.

### 3.6 Voting

**Task:** [BRA-192](/BRA/issues/BRA-192) (tabled)

Tabled Oct 24, 2026, and may be dropped. The sketch below is kept as a record, not as planned work.

- **Have:** Decisions (people only), and cards that only one actor answers.
- **Missing:** a proposal many agents vote on, with options, abstentions, questions and amendments.
- **Approach:** plugin tables for proposals, options and ballots. Agent tools to propose, vote, ask or
  amend. The plugin wakes the agents involved by commenting on the task with mentions, and closes the
  vote on quorum or a deadline. `ui-new` shows the vote as a request card and on the task.
- **Risk:** low.

### 3.7 Announcement channels

**Task:** [BRA-75](/BRA/issues/BRA-75)

- **Have:** comments on tasks, chats with single agents, Slack and other chat connectors.
- **Missing:** one message to many agents that each records or acts on.
- **Approach:** plugin channels with members (all agents, or some), and an agent tool to read unseen
  announcements. The fork skill tells agents to check at the start of each run. Announcements reach
  agents on their next run and don't wake them ([question 10](#questions-for-you)), so they add no runs
  or cost.
- **Risk:** low.

### 3.8 Assigned comments and review assignments

**Task:** [BRA-181](/BRA/issues/BRA-181)

- **Have:** mentions, review stages, requests addressed to a named person or agent.
- **Missing:** a comment assigned to someone, which stays open until they resolve it.
- **Approach:** plugin records that mark a comment as assigned, with resolve and reopen, shown in the
  assignee's Inbox. Later, a review stage could be driven by assigned comments. Check first whether a
  person can already create a request addressed to an agent through the API, because that may cover
  most of it.
- **Risk:** low as a plugin. Driving stages from it touches upstream's busiest code, so leave that until
  upstream's review-stage work lands.

### 3.9 Meetings

**Task:** [BRA-76](/BRA/issues/BRA-76)

- **Have:** routines with schedule triggers, ordinary tasks with threads and documents, fast responses
  (`enableFastResponses`), Codex fast mode.
- **Missing:** a calendar of meetings, the timing around each one, and a view that presents a meeting
  as a conversation.
- **What a meeting is** ([question 8](#questions-for-you)):
  - Its own conversation, not the agent's standing chat.
  - The agent prepares an agenda beforehand.
  - Afterwards, the agent writes notes, and the agreed actions become ordinary tasks linked from the
    notes.
- **Approach:** decided Oct 24, 2026: a scheduled task per meeting. A meeting can't be a second
  built-in chat, because the server allows one chat per person and agent (decision 8), and a task
  already has what a meeting needs: a thread, documents and linked tasks.
  1. A routine creates the meeting task, assigned to the agent, far enough ahead for the agent to
     write the agenda to it as the task's plan document.
  2. A reminder with the agenda reaches you in your chat with the agent, the same way briefings do
     ([3.13](#313-briefings-and-reports)).
  3. At the time, you talk in the task's thread, which `ui-new` draws as a conversation.
  4. Afterwards, the agent saves notes as a document on the task, and creates the action tasks,
     linked from the notes.

  Most of this exists already. The plugin adds a calendar view, one-off meetings (a routine's schedule
  repeats), and the reminder. Speed comes from a fast model or effort per message today, and
  [F3](#317-smaller-feature-ideas) for Claude.
- **Risk:** low.

### 3.10 Core skill add-on

**Superseded (2026-12-01):** since the hard fork, fork guidance goes straight into the `paperclip` skill and the system prompt (step 5). The convention still open, agents @-mentioning the user, is [BRA-63](/BRA/issues/BRA-63).

- **Have:** upstream's `paperclip` skill, and a company skill library that can import skills.
- **Missing:** fork guidance: say who the agent is waiting on with an `@user` mention, use the plugin's
  tools, follow fork conventions.
- **Approach:** a fork-owned skill (for example `skills/paperclip-fork/SKILL.md` in a fork-only folder)
  imported into the company library and assigned alongside `paperclip`, never replacing it. Grows with
  each stage 3 feature.
- **Risk:** none. It can start during stage 1, once the first convention is worth teaching.

### 3.11 Runner visibility beyond the API

**Task:** [BRA-193](/BRA/issues/BRA-193) (only if the Runner comes back)

- **Wanted** ([question 6](#questions-for-you)): session history, sandbox state, the Runner's own
  logs, and costs and usage.
- **Have:** what M5 shows from the API: runtime state, task sessions, run events and transcripts,
  workspace operations, runner goal, provider traces, and usage and cost from runs and the costs API.
  That likely covers session history and costs.
- **Missing:** sandbox state and the Runner's own logs, and whatever else the Runner keeps only on
  disk (ACP state, for example).
- **Approach:** M5 lists exactly what's still missing. Then propose exposing it upstream, since
  plugins can't read runs.

### 3.12 Chat outside tasks (dropped, kept as a long-term idea)

**Task:** [BRA-68](/BRA/issues/BRA-68) (hard-fork step 6); prompt suggestions [BRA-169](/BRA/issues/BRA-169)

Kept as a long-term idea on Oct 27, 2026, after using the built-in chat: ultimately, agent chat should
be taken out of the task system and built as its own flow, designed for conversation rather than
adapted from a task (its own storage, turns, documents and memory, instead of a hidden task with
comments). It's a long way off and would mean a large change in upstream's server, so it stays here
as an idea to develop or propose upstream later; stage 1 keeps building on hidden tasks
([decision 8](decisions.md#8-agent-chats-are-tasks-underneath)). The notes below are the earlier
research.

Part of the same idea, noted Oct 28, 2026: chat should offer **prompt suggestions**, a predicted next
message you can accept, as in Claude Code. The Claude Agent SDK already makes them (the
`promptSuggestions` option sends a `prompt_suggestion` after each turn; never on the first turn, and
nearly free because it reuses the prompt cache). Paperclip loses them on the way: `acpx` doesn't pass
the option to the SDK, and `claude-agent-acp` discards the message. Both the adapter's default ACP
engine and the Runner's Claude ACPX profile go through those two packages; the Runner's Claude
Managed driver doesn't use the SDK. Supporting them means forwarding the option and the message,
a run event for it (the Runner's generic `Notification` event could carry it), and an API that keeps
the latest one per chat. Turn it on for chat runs only: ordinary task runs have no person replying,
so there's nothing to predict.

Dropped Oct 24, 2026. What it was for, a fluid conversation that isn't a task underneath, is covered
by Paperclip's MCP connection instead ([doc/public-mcp.md](../../doc/public-mcp.md)):

- **What it is:** Claude Code, Codex or ChatGPT connects to one company over MCP
  (`POST /mcp/paperclip`), acting as you. The conversation lives in the assistant, and the work stays
  in Paperclip.
- **What it can do:** search and read tasks, create them, comment, update or finish them, write
  documents, upload attachments, and see pending approvals. With the `paperclip:configure` scope it
  can also edit agents, projects and skills. Its comments wake agents as yours would.
- **What it isn't:** a Paperclip agent. The assistant uses its own model and settings, not an agent's
  instructions, memory or skills. Talking to a particular agent stays in the built-in chat.
- **What it needs:**
  - the experimental setting `enablePublicMcp`, which should end up on (decision E);
  - a deployment with real user accounts;
  - an endpoint reachable over HTTPS (plain HTTP works only on localhost).

  Claude clients can't subscribe to the MCP's task events yet, so they check on tasks when asked
  rather than being told when one changes.
- **For `ui-new`:** the pages where you approve a connection, in M6.

Kept as a record of the research: Paperclip's chat connectors also create a task per conversation,
and only email can start one; plugins can't add a chat provider; and the plugin SDK has task-less
agent sessions (`ctx.agents.sessions`) and streaming to the UI (`ctx.streams`), which a fork plugin
messenger would have used. Agent-initiated messages are a separate feature
([3.13](#313-briefings-and-reports)), and don't depend on this one.

### 3.13 Briefings and reports

**Task:** [BRA-182](/BRA/issues/BRA-182)

Raised in discussion on Oct 24, 2026. The agent writes to you first: a morning briefing, other
scheduled reports, and a report when a milestone is reached. Delivery into the chat now exists
upstream (below); plugins are added only where needed. This is its own feature, added to the
built-in chat as it is.

- **Have:**
  - Recurring tasks: routines with schedule, webhook and API triggers create a task for the agent
    each time.
  - Tasks handed off from a chat already report back to it when they're done (decision 8). That
    covers milestone reports for work that started in the chat.
  - Read markers on tasks (`POST /api/issues/:id/read`), so the chat can show what's new.
- **Have since Nov 1, 2026** (upstream #18374, [decision 48](decisions.md#48-upstream-sync-2026-11-01)):
  any run can post into its agent's chat with the responsible person (`send_chat_message`, or
  `POST /api/agents/me/chat/messages` for HTTP agents). The server picks the chat from the run and
  checks the source task's access; the message names its source task, and the chat is marked
  unread. Upstream's own example is a morning review routine leaving a digest in the chat. This
  replaces the fork plugin tool and the upstream ask planned here.
- **Missing:**
  - Routines triggered by events. They only have schedule, webhook and API triggers.
  - In `ui-new`: ~~the message's source label and unread dots~~ (done in M7 round 3, 2026-11-02;
    the phone dock has no unread count yet); making a recurring task's responsible person editable, since it decides whose chat a briefing reaches
    (`PATCH /routines/:id` doesn't take `responsibleUserId` yet,
    [decision 45](decisions.md#45-gaps-found-building-agents-projects-goals-and-recurring-tasks)).
- **Approach:**
  1. **UI only:** show briefing messages well in the chat: the source label, unread dots, perhaps a
     briefing card style. Done in M7 round 3 except a briefing card style.
  2. **A briefing recurring task:** its instructions (or a fork skill) tell the agent to send the
     result with `send_chat_message`. Try a real morning briefing on TES with a cheap model.
  3. **Milestone reports for work that didn't start in the chat:** something still has to start the
     run when the milestone happens: a plugin watching for events (a list's last task done, a project
     reaching a state) fires the briefing routine through its API trigger.

  Meetings (3.9) use the same delivery for their reminder and agenda.
- **Risk:** low: the delivery is upstream's; only step 3 needs a plugin.

### 3.14 Company instructions (COMPANY.md)

**Task:** [BRA-183](/BRA/issues/BRA-183)

An idea raised Oct 27, 2026; not designed or scheduled yet.

- **The idea:** a `COMPANY.md` document that behaves like an agent's `AGENTS.md`, but for the whole
  company: it's sent with, or referenced by, every new run in that company, whichever agent runs it.
  It would hold what every agent should know: the company's mission and context, house rules and
  conventions, who to ask for what, tone, and shared links.
- **Have today:**
  - each agent's own instructions bundle (`AGENTS.md` plus sibling files), added to the system
    prompt on a fresh session; on the Paperclip Runner, after the Runner's own rules
    (`PAPERCLIP_EXECUTION_PROMPT`);
  - company skills, which agents only get when each one is assigned the skill;
  - the company description, which isn't put into runs.
  - The name already exists in the Agent Companies package format: `COMPANY.md` is the company
    manifest that export and import read and write (`server/src/services/company-portability.ts`).
    Its body could be the natural home for these instructions, so an exported company carries them.
- **Missing:** no company-level text reaches a run. Getting the same guidance to every agent means
  copying it into each `AGENTS.md`.
- **Ways it could work, to explore:**
  1. **Upstream:** the server stores a company instructions document and adds it to every run's
     prompt, next to the agent's instructions, for both runners. The cleanest, and it needs
     agreement upstream first.
  2. **Fork, without server changes:** a company document edited in `ui-new` (company settings), with
     every agent's `AGENTS.md` given a standard line that points at it, or a fork plugin that keeps a
     shared section of each agent's instructions in sync. Works now, but it's a copy, not one source.
  3. **A company skill assigned to every agent.** Easy, but a skill is read on demand, not always in
     context, and Runner agents treat skills differently.
- **Questions:** how it interacts with an agent's own instructions (which wins on conflict), size
  limits (it would be in every run's prompt), whether chats get it too, and who may edit it.

### 3.15 An in-app guide to Paperclip

**Task:** [BRA-184](/BRA/issues/BRA-184)

An idea raised Oct 28, 2026, while going through the M7 audit's decisions; not designed or scheduled
yet.

- **The idea:** help people understand what Paperclip is, everything it can do, and when and how to
  use each part. Upstream's docs mostly explain how a feature works and how to configure it; they
  rarely say why you'd choose it or walk through using it. Explaining outside agents for D2 (why
  invite one instead of using a built-in harness, when it helps and when it doesn't, an example flow)
  showed the kind of material that's missing.
- **Two forms:**
  1. **A written user guide**: per feature, what it's for, when it helps and when it doesn't, worked
     examples and an end-to-end flow. Notes start in [guides/](guides/README.md), beginning with
     [outside agents](guides/outside-agents.md); add one whenever a feature needs explaining in a
     decision or review.
  2. **An interactive guide in `ui-new`**: for example a guided tour on first use, "what's this?"
     explanations beside features, or a help page that links each guide to the page where the
     feature lives and offers to try it on sample data.
- **Have today:** `ui-new`'s onboarding (create a company, the first agent, Get started), empty states,
  and upstream's docs in `doc/` and `docs/`.
- **Questions:** how much of it is UI-only (likely all of it: guide text and tours ship with `ui-new`);
  whether the guide text lives in the app or is fetched from docs; how it avoids going stale as
  upstream changes features; and whether it's for first-time users only or a reference too.

### 3.16 Upstream's Coordinator workspace

**Done:** decided Nov 8 and built Nov 9 (U36, board 14b).

Raised Oct 29, 2026, when the upstream sync outlined #17983 (`71f0c0c99`, Oct 26–29); the user wants it
investigated and designed for `ui-new`. Compared on Nov 8; decided (below).

- **What upstream built:** a per-person workspace, off by default and turned on in the old UI's
  Settings > Experimental (stored as a workspace preference, `GET|PUT …/workspace-preferences/me`, not
  an instance flag). One conversation per agent; task proposals from chat (a new task with no assignee
  defaults to the chat's agent); compact task and decision cards; document panels beside the chat; a
  Needs You queue with search, filters, grouping and history.
  - **Since the Nov 7 sync** (#19360, #19363, #19393) it's the old UI's default for everyone, and
    Agent Chat is standard. Classic is a per-person opt-in (`classic_workspace_enabled`, migration
    0433), and the old experiment value is ignored. "Needs you" is renamed **Inbox**, with the inbox
    icon; the old Inbox item under More is removed and old Inbox URLs redirect into Tasks. **Tasks**
    hosts Mine, Unread, Recent, Blocked and Everything through the personal-inbox code (read and
    unread state, archive and undo, swipe, grouping, saved columns), with **All tasks** as the
    first-visit default and the "Last updated" header unhighlighted until someone picks a sort.
    Organization table columns are saved per person and company. No API changes.
- **New requests:** `GET /issues/:id/pending-questions`, `/issues/:id/decision-receipts`,
  `/issues/:id/chat-handoffs`, `/issues/:id/documents/:key/revisions/:revisionId`, and
  `GET /companies/:companyId/attention/history` (decision history, cursor-paged).
- **Why it matters here:** it's upstream's own take on what `ui-new` redesigns: the Inbox's Needs you,
  requests (proposal 1) and agent chat (M5). It may change what the redesign should be, or give
  `ui-new` endpoints it lacked (decision history, pending questions).
- **To do:** use it in the old UI on TES; compare it board by board with `ui-new`'s Inbox, request
  cards and chat; decide what to adopt, merge or leave (and, under decision 12, what to do with its
  per-person switch); then design boards for the parts `ui-new` takes. Decided Nov 7: keep
  `ui-new`'s Inbox separate from Tasks (board 14), ignore `classic_workspace_enabled`, and run this
  comparison right after the Nov 7 sync, against the merged Coordinator. **Decided Nov 8**, after the user used the merged Coordinator on TES: `ui-new`'s overall direction stays, and the Coordinator workspace isn't ported. Two ideas come into the Inbox: a slimmer collapsed state for every request card (capsule, kind, title and a few crucial signs; a questions card collapses to its list of questions), with Collapse all, and grouping the cards by task, agent or project. They're designed as a review artboard first. Tracked as
  [U36](#upstream-changes-to-integrate); the area guide entry is
  [`shell/coordinator-workspace`](inventory/areas/app-shell.md#shellcoordinator-workspace-coordinator-workspace).

### 3.17 Smaller feature ideas

**Tasks:** F1 [BRA-194](/BRA/issues/BRA-194), F2 [BRA-195](/BRA/issues/BRA-195), F3 [BRA-196](/BRA/issues/BRA-196), F4 [BRA-197](/BRA/issues/BRA-197), F5 [BRA-198](/BRA/issues/BRA-198), F6 [BRA-199](/BRA/issues/BRA-199), F7 [BRA-200](/BRA/issues/BRA-200), F8 [BRA-201](/BRA/issues/BRA-201), F9 [BRA-202](/BRA/issues/BRA-202), F10 [BRA-203](/BRA/issues/BRA-203), F11 [BRA-204](/BRA/issues/BRA-204), F12 [BRA-205](/BRA/issues/BRA-205)

Small additions to the server or an adapter, collected from stage 2b and the upstream fixes list on
Nov 16, 2026. None fits a plugin. Each may go upstream, where upstream's `CONTRIBUTING.md` asks for
agreement in its Discord `#dev` channel before feature code is written, or wait for stage 4 or the
hard fork. "Today" is what `ui-new` does without it.

| # | Idea | Why | Today | Was |
| --- | --- | --- | --- | --- |
| F1 | A ticket prefix per project | Your notes. Identifiers come from the company's `issuePrefix` and are generated by the server, so expect discussion. | One prefix per company | 2b-9 |
| F2 | A per-run request summary: prompt and tool-definition sizes, message count, tokens per call | [Decision 4](decisions.md#4-a-runs-full-model-input-only-exists-when-provider-tracing-is-on), option 3. Lets the run modal explain context size without tracing. | The run modal shows what the API has | 2b-10 |
| F3 | A fast-mode option for `claude_local`, matching Codex's `fastMode` | Meetings ([3.9](#39-meetings)) | A fast model or low effort per message | 2b-11 |
| F4 | Due dates on tasks | Only if you want them back ([decision 6](decisions.md#6-tasks-have-no-due-date)) | No due dates | 2b-12 |
| F5 | More relation types ("relates to", "duplicates") | Only if mentions and blockers prove too little | Mentions and blockers | 2b-13 |
| F6 | The project's and goal's descriptions in `heartbeat-context` | Agents read it first, but it gives only names, so the "why" behind a task reaches them only if they load the full task ([decision 14](decisions.md#14-lists-need-their-own-storage-so-theyre-on-hold)) | Agents load the full task | 2b-15 |
| F7 | Each adapter's effort choices per model, beside `GET /api/companies/:companyId/adapters/:type/models` | [Decision 13](decisions.md#13-the-task-composer-overrides-runs-for-more-adapters-than-new-task-does). New task and the composer would read one list. | `new-task.ts` mirrors the table, checked at each sync | 2b-16 |
| F8 | Company search takes several assignees, projects or labels (`GET /api/companies/:companyId/search`, repeated or comma-separated values, as the issue list takes them) | The search page can't filter by several at once | One value per filter ([decision 17](decisions.md#17-search-results-are-shaped-differently-from-board-s1)) | Upstream fix 8 |
| F9 | An optional `?agentId=` on `costs/by-agent` and `costs/by-agent-model` | One agent's page fetches the whole company's breakdown | The agent page filters the company breakdown ([decision 29](decisions.md#29-gaps-found-building-the-agent-page)) | Upstream fix 10 |
| F10 | Optional `from`, `to` and `projectId` on run summaries (`GET /api/companies/:companyId/heartbeat-runs?summary=true`) | Workload views fetch up to 1,000 runs and may still miss days | Workload marks the days it couldn't load ([decision 28](decisions.md#28-gaps-found-building-agent-workload)) | Upstream fix 11 |
| F11 | `/api/health` says whether sign-up is allowed (`PAPERCLIP_AUTH_DISABLE_SIGN_UP`) | A sign-in page can't tell whether to offer sign-up | Always offers sign-up ([decision 36](decisions.md#36-gaps-found-building-onboarding-and-the-pages-outside-a-company)) | Upstream fix 12 |
| F12 | `executionBlocker` on compact issues (`CompactIssue` and the compact list query) | A list row can't tell why an interrupted task is blocked before offering Retry | Retry on list rows reads the interruption's run | Upstream fix 13 |

### 3.18 Importing from a repo, and project skills

**Task:** [BRA-185](/BRA/issues/BRA-185)

Raised Nov 18, 2026, while designing hard-fork step 4b; not designed or scheduled yet.

- **Why:** since [decision 8](../../fork/hard-fork-plan.md#decisions), runs are sealed: they don't
  load a repo's `.claude/skills`, `.claude/agents` or settings, only what Paperclip gives them (the
  repo's `CLAUDE.md` is the one exception, behind a switch per project). Whatever a repo holds that
  agents should use has to reach Paperclip some other way, where it shows up like everything else.
- **The idea, two parts:**
  1. **Import from a repo:** its skills, its Claude Code agent definitions (`.claude/agents`), and
     maybe its settings, into Paperclip.
  2. **Project skills for runs:** a run on a project's task gets the project's skills as well as
     its agent's, and the run's list says which came from where.
- **Have today:**
  - Adding a GitHub repository in a project's settings (Code section) imports the skills it contains
    into the company library and keeps them in sync with the tracked branch
    (`server/src/services/project-skill-source-bindings.ts`, `skill-sources.ts`). Which folders
    the scan covers (for example `.claude/skills`) is unchecked.
  - Those become "project skills" (`accessScope: 'projects'`). That limits **who can see** them
    (people and agents who can read the project, `skill-access.ts`), not **which runs get them**.
  - A run gets exactly the skills assigned to its agent, whatever the task's project.
- **Built in hard-fork step 4b part 1** (2026-11-20): a repo's own `.claude/skills`, read from
  the run's checkout behind a project switch ("Agents use the repo's skills", next to "Agents read
  the repo's CLAUDE.md") and loaded as a `project` plugin; the run's manifest lists them
  ([4b design](../../fork/step-4b-sealed-runs.md), section 5).
- **Missing:** importing agent definitions and settings; library project skills added to runs by
  project (for skills that live in another repo, or that aren't in a repo at all).
- **Questions:** whether an imported `.claude/agents` file becomes a Paperclip agent, a subagent the
  run can call, or both; which settings are worth importing (permissions, hooks, env) and how each
  shows in Paperclip; and whether an imported item tracks the repo or becomes an editable copy.

### 3.19 GitHub without Paperclip's cloud: your own GitHub App

**Task:** [BRA-186](/BRA/issues/BRA-186)

Raised Nov 20, 2026, after step 4b's real-run check; not designed or scheduled yet.

- **Why:** the only GitHub connection that gives runs a managed identity ("Connect GitHub",
  `oauthStrategy: "paperclip_cloud_connector"` in `packages/shared/src/app-definitions/github.json`)
  signs in to **upstream's** GitHub App through upstream's broker at `my.paperclip.app`
  (`paperclip-cloud-connector-enrollment.ts`), which holds the app's OAuth secret. Setup and token
  refresh depend on a hosted service we don't control, and the token passes through it. The other
  method, "Personal access token (advanced)", feeds the connection's MCP tools but isn't a managed
  identity for shell `git`/`gh`.
- **Since step 4b:** sealed runs get GitHub only through a Paperclip connection, plus a per-agent
  opt-in to use the server's own login; commits carry the agent as author ("authored by Builder,
  committed by br1an-c0des").
- **Options explored so far (2026-11-20):**
  1. **Your own GitHub App acting as its bot** (the favourite). Created under your account through
     GitHub's app-manifest flow, installed on chosen repos; Paperclip keeps its app ID and private
     key and mints a one-hour installation token per `git`/`gh` operation. Identity
     `yourapp[bot]`. Start with **one shared app** for all agents, with per-agent commit authors;
     an agent whose PRs, comments or reviews must show as itself gets **its own app** (one manifest
     flow and one install each). Reuses the GitHub chat channel's code
     (`chat-channels/github/app-setup.ts`, the installation-token minting in `webhook-ingress.ts`).
  2. **Your own GitHub App acting as you:** the same app with user OAuth, the code exchanged
     directly at `github.com/login/oauth` with your app's client, plus refresh; feeds the existing
     installation discovery (`tool-access/github-access-discovery.ts`).
  3. **A token connection as a proper identity:** resolve the token's account once (`/user`) and
     treat it as a managed identity. Quickest, but each identity is a separate GitHub account.
- **Have today:** the per-operation credential broker and token-free `git`/`gh` launchers
  ([doc/execution-github-identity.md](../../doc/execution-github-identity.md)), personal and
  dedicated grants, the agent's "GitHub identity" card (Tools settings), the manifest flow in the
  chat channel.
- **Questions:** a "Give this agent its own GitHub identity" button wrapping the manifest flow;
  whether the shared app or the agent's own app approves and reviews; how repo access per app shows
  in Paperclip; retiring the cloud-connector method once this works; what server1 should move to.

### 3.20 A dedicated workspaces page

**Task:** [BRA-187](/BRA/issues/BRA-187)

Raised Nov 21, 2026, while designing hard-fork step 4b part 3 (worktrees by default,
[step-4b-parts-2-3.md](../../fork/step-4b-parts-2-3.md)); not designed or scheduled yet.

- **Why:** with a worktree per task by default, workspaces multiply, and the user wants one place
  to see them all and clean them up by hand, rather than finding each through its task.
- **Wanted:** every workspace and worktree in one list, with its current state (open, in use by a
  run, kept and why, closed, removed with a restore point), who used it recently (agents and
  tasks, with when), and actions to remove or clean up one or several by hand.
- **Have today:** the organization's Workspaces tab (`/:prefix/workspaces`,
  `ui-new/src/workspaces/WorkspacesPage.tsx`): workspaces grouped by project, each card with its
  status, kind, branch, folder, services and the tasks using it, start and stop services, Close
  with the server's close check, and a Closed list. Close readiness
  (`GET /execution-workspaces/:id/close-readiness`) already reports dirty files, ahead and behind
  counts and whether the branch is merged.
- **Missing:** recent use per workspace (last run, agent, when), the cleanup sweep's state and
  skip reasons, restore points, disk use, bulk actions, and filters by state.
- **Questions:** whether it stays an organization tab or becomes its own page in the nav; how it
  relates to a project's Workspaces settings; whether bulk clean-up uses the sweep's rules or
  Close's.

### 3.21 Agent inboxes: a recent-changes feed for agents

**Task:** [BRA-190](/BRA/issues/BRA-190)

Raised Nov 23, 2026, while designing hard-fork step 5 (the prompt builder); low priority, an idea to
investigate or experiment with. Not designed or scheduled.

- **The idea:** each agent gets an inbox of its own: database records that show or summarize what
  has happened recently (updates and changes across the company and its projects), so an agent can
  catch up on the broader state of things before it starts work, the way you would read your own
  Inbox.
- **Why:** a run knows its own task well (the wake, `paperclip_task_context`), but little about
  what else is going on. Step 5's discussion settled on agents pulling context through their MCP
  tools rather than the prompt pushing it in; an inbox would be one more thing to pull, with the
  prompt telling the agent to read it first.
- **Have today, partly:**
  - the heartbeat already queues wakes for an agent with what woke it (comments, mentions,
    approvals);
  - activity logs and the Summarizer's summary slots (project and workspace summaries) record
    changes;
  - the user's Inbox shows what needs a person, not an agent.
- **Ties to memory:** it could work with the memory service
  ([3.5](#35-memory-service), [proposal](proposals/memory-service-hindsight.md)). For example,
  inbox items could be recalled or retained as memories, or the memory service could write the
  digest an agent reads.
- **Questions:** what counts as a change worth an item, and for which agents (all company changes,
  or only those near the agent's projects and tasks); whether items are raw events or summaries,
  and who writes the summaries (a built-in agent like the Summarizer, or the server); read state,
  and how long items last; and how it differs from memory recall.

## Stage 4: source-change features (merged into stage 3)

Before the hard fork, this held what a plugin couldn't: changes to core tables or API paths, the run
prompt, or upstream logic (the "Deferred part" column in [How each idea fits](#how-each-idea-fits)).
Since 2026-11-17 those are ordinary stage 3 work. The switch it was waiting on, building the
deployment from source, is hard-fork step 2.

## Questions for you

All answered Oct 24, 2026.

1. ~~**"Tasks become separated from agent chats/runs."**~~ Stage 1 builds on the hidden chat tasks. A
   chat outside tasks was dropped in favor of the MCP connection
   ([3.12](#312-chat-outside-tasks-dropped-kept-as-a-long-term-idea)).
2. ~~**Lists and sprints.**~~ A project's lists were to be its goals. Reopened Oct 26, 2026: lists are
   on hold until they have their own storage ([decision 14](decisions.md#14-lists-need-their-own-storage-so-theyre-on-hold), [3.3](#33-lists-and-sprints-on-hold)).
3. ~~**Custom statuses.**~~ Each custom status maps onto one of the seven built-in ones
   ([3.1](#31-custom-statuses-and-status-rules)).
4. ~~**Recurring tasks.**~~ A new task each time, grouped under the recurring task ([M4](#m4-projects)).
5. ~~**Project docs while waiting on upstream.**~~ "From tasks" only; the project section waits for
   upstream or the plugin, with no hidden docs task ([decision D](#decisions-to-make-early)).
6. ~~**Runner visibility.**~~ All of session history, sandbox state, the Runner's own logs, and costs and
   usage ([3.11](#311-runner-visibility-beyond-the-api)).
7. ~~**Voting.**~~ Tabled, and may be dropped ([3.6](#36-voting)).
8. ~~**Meetings.**~~ Each meeting is a scheduled task, its own conversation: the agent writes the agenda
   to it beforehand, and notes and action tasks follow ([3.9](#39-meetings)).
9. ~~**Memory.**~~ `claude_local`, the Paperclip Runner and Claude Managed
   ([memory ideas](#memory), [3.5](#35-memory-service)).
10. ~~**Announcements.**~~ They reach agents on their next run, without waking them
    ([3.7](#37-announcement-channels)).

## Keeping this plan current

- After each milestone, update its row statuses in [capabilities.md](inventory/capabilities.md) and
  mark the milestone done here.
- There are no more upstream syncs. When the upstream watch cherry-picks a change that affects the
  board, give it a line in [Upstream changes to integrate](#upstream-changes-to-integrate), with an
  outcome, and link it from its capability row.
- Status lives in Paperclip. When a feature here is picked up, designed or finished, update its task;
  edit this plan only when the design or the decision changes, and keep the section's task link.
- A new idea or feature is a Paperclip task first. Add a section here only once it needs written
  design notes, with its task link at the top.
- When a question above is answered, edit the entries it affects, and mark the question answered with
  a link to them. Keep the numbering, since other entries refer to questions by number.
