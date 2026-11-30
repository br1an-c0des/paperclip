import type { AgentDetail } from "@paperclipai/shared";
import { A } from "@solidjs/router";
import { createQuery, useQueryClient } from "@tanstack/solid-query";
import { BadgeCheck, MessageCircle, Play, Repeat, Square, UserPlus, X, type LucideProps } from "lucide-solid";
import { createMemo, createSignal, For, Show, type JSX } from "solid-js";
import { agentsApi } from "@/api/agents";
import { chatApi } from "@/api/chat";
import type { LiveRun } from "@/api/heartbeats";
import { issuesApi } from "@/api/issues";
import { queryKeys } from "@/api/queryKeys";
import { useNow } from "@/lib/clock";
import { useCommands } from "@/lib/commands";
import { useCompany } from "@/lib/company";
import { useAgentsQuery } from "@/lib/company-data";
import { activityLine, type ActivityLine } from "@/org/org-model";
import { agoLabel, dayLabel, formatDuration } from "@/runs/run-model";
import type { TaskPeople } from "@/tasks/people";
import { stopLabel, stopRun } from "@/tasks/run-stop";
import { ChatContextSection } from "@/tasks/TaskContext";
import { InfoTip } from "@/ui/InfoTip";
import { Capsule } from "@/ui/Status";
import { pushToast } from "@/ui/Toast";
import { WaitLine } from "@/runs/QueueWait";
import type { QueueWait } from "@/runs/queue-wait";
import { useQueueWait } from "./admission-hold";
import { messageTime } from "./chat-model";
import { readNote } from "@/lib/offline/read-state";

/*
 * The column beside the chat (board 12's Activity): what the agent is doing right now, what's up
 * next, and what it did lately, by day.
 *
 * - Right now: replying in this chat, working on a task (with Watch run and Stop), or idle (with
 *   Run now). Runs come from the company's live runs; a queued one's named hold (maintenance, agent
 *   setup…) comes from its run detail (admission-hold.ts).
 * - Up next: its assigned tasks waiting to start (`status=todo`).
 * - Documents: the chat's own, the plan first, once it has any (ChatDocuments.tsx).
 * - The timeline: its activity (`/activity?agentId=`), worded as the Org dashboard words it, with
 *   this chat's own entries called "this chat".
 *
 * On a phone it's a sheet behind the header's Activity button (mobile.md, M9).
 */

const TIMELINE_LIMIT = 40;

/** What a run that hasn't started waits for (U151); a started run reads its running time instead. */
function startWait(run: { startedAt: string | null }, wait: QueueWait | null) {
  return run.startedAt ? null : wait;
}

/** Bookkeeping the column leaves out: workspace leases and cost reports. */
const SKIPPED = /^(environment|cost|budget)\./;

const ICONS: Record<ActivityLine["tone"], (props: LucideProps) => JSX.Element> = {
  run: Play,
  green: BadgeCheck,
  amber: UserPlus,
  gray: Repeat,
};

export function ChatActivity(props: {
  agent: AgentDetail;
  base: string;
  chatId: string | null;
  replyRuns: readonly LiveRun[];
  otherRuns: readonly LiveRun[];
  people: TaskPeople;
  /** The chat's documents (ChatDocuments.tsx), under Up next. */
  documents?: JSX.Element;
  /** On a phone: shown as a sheet, with a close button. */
  sheet?: boolean;
  onClose?: () => void;
}) {
  const company = useCompany();
  const commands = useCommands();
  const client = useQueryClient();
  const agents = useAgentsQuery();
  const now = useNow(() => props.replyRuns.length > 0 || props.otherRuns.length > 0);

  const work = () => props.otherRuns.find((run) => run.status === "running") ?? props.otherRuns[0];
  // A queued run's named hold (maintenance, agent setup…) (decision 50, U120), its place in the
  // agent's line, or "Waiting to start" after 30 seconds (U151, runs/queue-wait.ts).
  const replyWait = useQueueWait(() => props.replyRuns[0]);
  const workWait = useQueueWait(work);
  const workTask = createQuery(() => ({
    queryKey: queryKeys.issues.section(work()?.issueId ?? "", "core"),
    queryFn: ({ signal }) => issuesApi.getCore(work()!.issueId!, signal),
    enabled: !!work()?.issueId,
  }));
  const upNext = createQuery(() => ({
    queryKey: queryKeys.chat.upNext(company().id, props.agent.id),
    queryFn: ({ signal }) => chatApi.upNext(company().id, props.agent.id, signal),
  }));
  const activity = createQuery(() => ({
    queryKey: queryKeys.chat.activity(company().id, props.agent.id),
    queryFn: ({ signal }) => chatApi.activity(company().id, props.agent.id, TIMELINE_LIMIT, signal),
  }));

  const days = createMemo(() => {
    const byId = new Map((agents.data ?? []).map((agent) => [agent.id, agent] as const));
    const names = { agent: (id: string) => byId.get(id), person: props.people.personName, youId: props.people.youId() };
    const groups: { day: string; lines: (ActivityLine & { chat: boolean })[] }[] = [];
    for (const event of activity.data ?? []) {
      if (SKIPPED.test(event.action)) continue;
      const line = activityLine(event, names);
      if (!line) continue;
      const chat = event.entityType === "issue" && event.entityId === props.chatId;
      const entry = chat ? { ...line, target: "this chat", href: undefined, chat } : { ...line, chat };
      const day = dayLabel(line.at);
      const last = groups[groups.length - 1];
      if (last?.day === day) last.lines.push(entry);
      else groups.push({ day, lines: [entry] });
    }
    return groups;
  });

  // Stop as task run control does it (tasks/run-stop.ts): a native session still starting records
  // the Stop and settles later (409 `native_stop_pending`), which reads "Stopping…", not a failure.
  const [stopping, setStopping] = createSignal<ReadonlySet<string>>(new Set());
  const mark = (runId: string, on: boolean) =>
    setStopping((current) => {
      const next = new Set(current);
      if (on) next.add(runId);
      else next.delete(runId);
      return next;
    });
  const stop = async (run: { id: string; status: string }) => {
    if (stopping().has(run.id)) return;
    mark(run.id, true);
    let settling = false;
    try {
      settling = (await stopRun({ runId: run.id, status: run.status }, company().id)) === "pending";
      if (settling) pushToast({ tone: "info", title: "Stopping the run", body: "The Stop is recorded. The run ends as cancelled once its session opens." });
    } catch (error) {
      pushToast({ tone: "error", title: "Couldn't stop the run", body: error instanceof Error ? error.message : String(error) });
    } finally {
      // A settling Stop stays marked; the run leaves the live list once it's cancelled.
      if (!settling) mark(run.id, false);
      void client.invalidateQueries({ queryKey: queryKeys.liveRuns(company().id) });
    }
  };
  const runNow = async () => {
    try {
      await agentsApi.invoke(props.agent.id, company().id);
      void client.invalidateQueries({ queryKey: queryKeys.liveRuns(company().id) });
      pushToast({ tone: "success", title: `Started a run for ${props.agent.name}` });
    } catch (error) {
      pushToast({ tone: "error", title: "Couldn't start a run", body: error instanceof Error ? error.message : String(error) });
    }
  };
  const since = (run: LiveRun) => (run.startedAt ? formatDuration(now() - new Date(run.startedAt).getTime()) : null);
  const openTask = (task: { id: string; identifier: string | null; title: string; projectId: string | null }) => commands.openTaskModal(task);

  return (
    <aside class="ch-side card" classList={{ "ch-side--sheet": props.sheet }} aria-labelledby={`ch-activity-${props.agent.id}`} role={props.sheet ? "dialog" : undefined}>
      <div class="ch-side-head">
        <h2 class="disp" id={`ch-activity-${props.agent.id}`}>
          Activity
        </h2>
        <Show when={props.sheet}>
          <button type="button" class="btn btn--icon btn--ghost btn--compact ch-push" aria-label="Close activity" onClick={() => props.onClose?.()}>
            <X size={16} aria-hidden="true" />
          </button>
        </Show>
      </div>

      <div class="ch-side-body">
        <Show
          when={props.replyRuns[0]}
          fallback={
            <Show
              when={work()}
              fallback={
                <section class="ch-now" aria-label="Right now">
                  <span class="ch-now-kicker">
                    <Capsule gradient={props.agent.status === "paused" ? "ember" : "ash"} size="tiny" />
                    {props.agent.status === "paused" ? "Paused" : "Idle"}
                  </span>
                  <Show when={props.agent.status === "paused"} fallback={
                    <span class="info-line">
                      <span class="ch-now-title">Nothing running</span>
                      <InfoTip label="About when it runs">It runs when you message it or assign it work, and on its heartbeat timer if it has one.</InfoTip>
                    </span>
                  }>
                    <span class="ch-now-title">Nothing running</span>
                    <span class="ch-muted">Resume it under Manage agent to chat.</span>
                  </Show>
                  <Show when={props.agent.status !== "paused" && props.agent.status !== "terminated"}>
                    <div class="ch-now-actions">
                      <button type="button" class="ch-pill-btn" onClick={() => void runNow()}>
                        Run now
                      </button>
                    </div>
                  </Show>
                </section>
              }
            >
              {(run) => (
                <section class="ch-now ch-now--live" aria-label="Right now">
                  <span class="ch-now-kicker">
                    <Capsule gradient="ion" size="tiny" live={!startWait(run(), workWait())} queued={!!startWait(run(), workWait())} />
                    {startWait(run(), workWait()) ? "Waiting" : "Working now"}
                  </span>
                  <Show when={workTask.data} fallback={<span class="ch-now-title">On a task</span>}>
                    {(task) => (
                      <button type="button" class="ch-now-title ch-link" onClick={() => openTask(task())}>
                        <span class="mono">{task().identifier}</span> · {task().title}
                      </button>
                    )}
                  </Show>
                  <span class="ch-muted">
                    {/* No "Queued" while the run is admitted, and no time until it has started; only a named hold or the agent's line says so (U120, U151). */}
                    <Show when={startWait(run(), workWait())} fallback={run().startedAt ? `Started ${since(run()) ?? "just now"} ago` : "Starting"}>
                      {(wait) => <WaitLine wait={wait()} />}
                    </Show>
                  </span>
                  <div class="ch-now-actions">
                    <button type="button" class="ch-pill-btn" onClick={() => commands.openRunModal(run().id)}>
                      Watch run
                    </button>
                    <button type="button" class="ch-pill-btn ch-pill-btn--stop" disabled={stopping().has(run().id)} onClick={() => void stop(run())}>
                      <Square size={11} aria-hidden="true" />
                      {stopLabel(run().status, stopping().has(run().id))}
                    </button>
                  </div>
                </section>
              )}
            </Show>
          }
        >
          {(run) => (
            <section class="ch-now ch-now--live" aria-label="Right now">
              <span class="ch-now-kicker">
                <Capsule gradient="ion" size="tiny" live={!startWait(run(), replyWait())} queued={!!startWait(run(), replyWait())} />
                {startWait(run(), replyWait()) ? "Waiting" : "Working now"}
              </span>
              <span class="ch-now-title">Replying to you in this chat</span>
              <span class="ch-muted">
                <Show when={startWait(run(), replyWait())} fallback={run().startedAt ? `Started ${since(run()) ?? "just now"} ago by your message` : "From your message"}>
                  {(wait) => <WaitLine wait={wait()} />}
                </Show>
              </span>
              <div class="ch-now-actions">
                <button type="button" class="ch-pill-btn ch-pill-btn--stop" disabled={stopping().has(run().id)} onClick={() => void stop(run())}>
                  <Square size={11} aria-hidden="true" />
                  {stopLabel(run().status, stopping().has(run().id))}
                </button>
              </div>
            </section>
          )}
        </Show>

        {/* The chat's context window and Compact now (U58, tasks/TaskContext.tsx). */}
        <Show when={props.chatId}>{(chatId) => <ChatContextSection chatId={chatId()} agentId={props.agent.id} />}</Show>

        <section class="ch-side-sec" aria-labelledby={`ch-next-${props.agent.id}`}>
          <h3 class="disp" id={`ch-next-${props.agent.id}`}>
            Up next
          </h3>
          <ul class="ch-next">
            <For each={upNext.data ?? []} fallback={<li class="ch-muted">{readNote(upNext, "Nothing waiting.")}</li>}>
              {(task) => (
                <li>
                  <button type="button" class="ch-next-row" onClick={() => openTask(task)}>
                    <span class="mono ch-muted">{task.identifier}</span>
                    <span class="ch-ellipsis">{task.title}</span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </section>

        {props.documents}

        <div class="ch-side-sec ch-tl">
          <For each={days()} fallback={<p class="ch-muted">{readNote(activity, "No activity yet.", { loading: "Loading activity…" })}</p>}>
            {(group) => (
              <section aria-label={group.day}>
                <h3 class="disp">{group.day}</h3>
                <ol>
                  <For each={group.lines}>
                    {(line) => {
                      const Icon = line.chat ? MessageCircle : ICONS[line.tone];
                      return (
                        <li>
                          <span class={`ch-tl-icon ch-tl-icon--${line.chat ? "run" : line.tone}`} aria-hidden="true">
                            <Icon size={13} />
                          </span>
                          <div class="ch-tl-text">
                            <span>{line.who === props.agent.name ? "" : `${line.who} `}</span>
                            {line.who === props.agent.name ? line.verb.charAt(0).toUpperCase() + line.verb.slice(1) : line.verb}{" "}
                            <Show when={line.href} fallback={<span class="ch-tl-target">{line.target}</span>}>
                              {(href) => (
                                <A class="ch-tl-target" href={`/${company().issuePrefix}${href()}`}>
                                  {line.target}
                                </A>
                              )}
                            </Show>
                          </div>
                          <time class="ch-muted" datetime={line.at}>
                            {group.day === "Today" ? agoLabel(line.at, new Date(now())).replace(" ago", "") : messageTime(line.at)}
                          </time>
                        </li>
                      );
                    }}
                  </For>
                </ol>
              </section>
            )}
          </For>
        </div>
      </div>

      <div class="ch-side-foot">
        <A class="ch-link" href={`/${company().issuePrefix}/workload`}>
          Workload
        </A>
        <A class="ch-link" href={`${props.base}/runtime`}>
          Sessions and runs
        </A>
        <A class="ch-link" href={`${props.base}/profile`}>
          Manage agent
        </A>
      </div>
    </aside>
  );
}
