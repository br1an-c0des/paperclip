import type { Issue } from "@paperclipai/shared";
import { useLocation, useSearchParams } from "@solidjs/router";
import { Activity, FileText, FolderGit2, Layers, Play, Puzzle } from "lucide-solid";
import { createQuery } from "@tanstack/solid-query";
import { createEffect, createMemo, For, Match, on, Show, Switch, type JSX } from "solid-js";
import { issuesApi } from "@/api/issues";
import { queryKeys } from "@/api/queryKeys";
import { viewport } from "@/layout/breakpoints";
import { useMarkReadOnOpen } from "./mark-read";
import { TaskActivity } from "./TaskActivity";
import { TaskDetails } from "./TaskDetails";
import { TaskFiles } from "./TaskFiles";
import { TaskNotices } from "./TaskNotices";
import { TaskRuns } from "./TaskRuns";
import { TaskWorkspace } from "./TaskWorkspace";
import { anchorSection, parseTaskAnchor } from "./task-anchor";
import { isPluginTab } from "@/plugins/model";
import { TaskPluginExtras, TaskPluginSectionView, useTaskPluginSections } from "@/plugins/TaskPlugins";
import { CaseIcon } from "@/cases/CaseChip";
import { TaskCaseSection, useTaskCases } from "@/cases/CaseSection";
import { useCasesOn } from "@/cases/queries";
import "./TaskSections.css";

/*
 * One task's sections, in the docked panel, the modal and on the full page: the open section beside
 * the rail of section buttons on the right (boards 2, 3 and 5). The open section is kept in the URL
 * (`?section=`), so stepping to the next task, reloading, or sharing the link keeps it; Details
 * is the default and leaves the URL alone.
 *
 * The modal (boards 6 and 7) lays them out side by side instead (`layout="split"`): Details stays on
 * the left, and the rail picks what's beside it, Activity by default.
 *
 * The task's health notices (TaskNotices) sit above whichever section is open, then what plugins
 * add to tasks (toolbar buttons, launchers, detail blocks). Above Details they scroll with it. The
 * other sections fill the panel and scroll inside (a file viewer, the thread), so above those they
 * get at most a third of its height and scroll on their own: a tall plugin block can't squeeze the
 * section shut. Plugins' task tabs and agent side panels join the rail as sections of their own
 * (`?section=plugin:<pluginKey>:<slotId>`; src/plugins/).
 *
 * With cases on (`enableCases`), a task that's in a case gets a Case section after Details
 * (board C1, src/cases/CaseSection.tsx).
 *
 * Opening a task here marks it read for you (mark-read.ts), wherever it opens.
 *
 * A link into the task (`#comment-<id>`, `#document-<key>`; task-anchor.ts) opens the section it
 * points into: Activity scrolls to the comment, Docs and files opens the document.
 *
 * On a phone (M2 to M4) the sections are tabs above the open one, with Details, Activity and Files
 * named, and the modal's split becomes the same single column.
 *
 * Sections are a list (SECTIONS), so another one is one entry and one Match below.
 */

/**
 * What scrolls on its own in the sections, for the docked panel's scroll capsules (Panel.tsx
 * `scrollers`): Details, the activity thread, the other sections' shared frame, and the body and the
 * notices above a section, which scroll when the panel is too short for them.
 */
export const TASK_SECTION_SCROLLERS = ".td-main, .ta-log, .tsec-scroll, .tsec-body, .tsec-body--fill > .tsec-lead";

export type TaskSection ="details" | "case" | "activity" | "files" | "runs" | "workspace";

const SECTIONS: { id: TaskSection; label: string; short?: string; icon: () => JSX.Element }[] = [
  { id: "details", label: "Details", short: "Details", icon: () => <Layers size={16} aria-hidden="true" /> },
  { id: "case", label: "Case", short: "Case", icon: () => <CaseIcon size={16} /> },
  { id: "activity", label: "Activity", short: "Activity", icon: () => <Activity size={16} aria-hidden="true" /> },
  { id: "files", label: "Docs and files", short: "Files", icon: () => <FileText size={16} aria-hidden="true" /> },
  { id: "runs", label: "Runs", icon: () => <Play size={16} aria-hidden="true" /> },
  { id: "workspace", label: "Workspace", icon: () => <FolderGit2 size={16} aria-hidden="true" /> },
];

const IDS = new Set<string>(SECTIONS.map((section) => section.id));

export function TaskSections(props: {
  taskId: string;
  initial?: Issue;
  /** The page header already shows the title (the full page). */
  hideTitle?: boolean;
  /** The task's title, for the headings of the other sections. */
  title?: string;
  /** "rail" (the panel and the full page) or "split" (the modal: Details beside another section). */
  layout?: "rail" | "split";
  onOpenTask: (task: { id: string; identifier: string | null }) => void;
}) {
  const [params, setParams] = useSearchParams<{ section?: string }>();
  const location = useLocation();
  const phone = () => viewport() === "phone";
  const split = () => props.layout === "split" && !phone();
  const pluginSections = useTaskPluginSections(() => props.taskId);
  const pluginSection = () => (isPluginTab(params.section) ? params.section : null);
  // The Case section is there while cases are on and the task is in one.
  const casesOn = useCasesOn();
  const taskCases = useTaskCases(() => props.taskId, casesOn);
  const caseLinks = () => (casesOn() ? (taskCases.data ?? []) : []);
  const offered = (id: TaskSection) => id !== "case" || caseLinks().length > 0;
  const requested = (): TaskSection => {
    const wanted = params.section && IDS.has(params.section) ? (params.section as TaskSection) : "details";
    // A link to the Case section waits for the task's cases before falling back to Details.
    if (wanted === "case" && !offered("case")) return casesOn() && taskCases.isPending ? "case" : "details";
    return wanted;
  };
  // Split, Details is always shown, so the other pane shows Activity unless something else is asked for.
  const section = (): TaskSection | "plugin" => (pluginSection() ? "plugin" : split() && requested() === "details" ? "activity" : requested());
  const choose = (next: string) => setParams({ section: next === "details" ? undefined : next }, { replace: true });
  const rail = () => SECTIONS.filter((entry) => offered(entry.id) && !(split() && entry.id === "details"));

  // The task as Details reads it (the same query), to mark it read once it has loaded.
  const task = createQuery(() => ({
    queryKey: queryKeys.issues.detail(props.taskId),
    queryFn: ({ signal }) => issuesApi.get(props.taskId, signal),
    initialData: props.initial,
  }));
  useMarkReadOnOpen(() => (task.data?.id === props.taskId ? task.data : undefined));

  // A link into the task opens the section it points into, when it arrives or another task opens.
  const anchor = createMemo(() => parseTaskAnchor(location.hash));
  createEffect(
    on([() => location.hash, () => props.taskId], () => {
      const target = anchor();
      if (!target) return;
      const wanted = anchorSection(target);
      if (section() !== wanted) choose(wanted);
    }),
  );
  const focusComment = () => {
    const target = anchor();
    return target?.kind === "comment" ? target.id : undefined;
  };
  const openDocument = () => {
    const target = anchor();
    return target?.kind === "document" ? target.key : undefined;
  };
  const openImage = () => {
    const target = anchor();
    return target?.kind === "document" ? target.image : null;
  };
  const openRevision = () => {
    const target = anchor();
    return target?.kind === "document" ? target.revision : null;
  };

  const details = () => <TaskDetails taskId={props.taskId} initial={props.initial} hideTitle={props.hideTitle} onOpenTask={props.onOpenTask} />;
  const other = () => (
    <Switch>
      <Match when={section() === "case"}>
        <Show when={caseLinks().length > 0} fallback={<p class="tsec-muted tsec-pad">Loading the task's cases…</p>}>
          <TaskCaseSection taskId={props.taskId} links={caseLinks()} onOpenTask={props.onOpenTask} />
        </Show>
      </Match>
      <Match when={section() === "activity"}>
        <TaskActivity taskId={props.taskId} title={props.hideTitle || split() ? undefined : props.title} focusCommentId={focusComment()} onOpenTask={props.onOpenTask} />
      </Match>
      <Match when={section() === "files"}>
        <TaskFiles taskId={props.taskId} openDocKey={openDocument()} openImage={openImage()} openRevision={openRevision()} />
      </Match>
      <Match when={section() === "runs"}>
        <TaskRuns taskId={props.taskId} />
      </Match>
      <Match when={section() === "workspace"}>
        <TaskWorkspace taskId={props.taskId} />
      </Match>
      <Match when={pluginSection()}>{(id) => <TaskPluginSectionView sections={pluginSections()} id={id()} />}</Match>
    </Switch>
  );

  return (
    <div class="tsec" classList={{ "tsec--split": split(), "tsec--tabs": phone() }} data-section={section()}>
      <Show
        when={split()}
        fallback={
          <div class="tsec-body" classList={{ "tsec-body--fill": section() !== "details" }}>
            <div class="tsec-lead">
              <TaskNotices taskId={props.taskId} />
              {/* On phones, plugins' blocks follow the task's own details instead of leading them. */}
              <Show when={!phone()}>
                <TaskPluginExtras taskId={props.taskId} />
              </Show>
            </div>
            <Show when={section() === "details"} fallback={<div class="tsec-main">{other()}</div>}>
              {details()}
              <Show when={phone()}>
                <TaskPluginExtras taskId={props.taskId} />
              </Show>
            </Show>
          </div>
        }
      >
        <div class="tsec-details">
          <TaskNotices taskId={props.taskId} />
          <TaskPluginExtras taskId={props.taskId} />
          {details()}
        </div>
        <div class="tsec-body tsec-side">{other()}</div>
      </Show>
      <nav class="tsec-rail" aria-label="Task sections">
        <For each={rail()}>
          {(entry) => (
            <button
              type="button"
              class="tsec-rail-btn"
              aria-current={section() === entry.id ? "page" : undefined}
              aria-label={entry.label}
              title={entry.label}
              data-named={entry.short ? "" : undefined}
              onClick={() => choose(entry.id)}
            >
              {entry.icon()}
              <Show when={phone() && entry.short}>
                <span class="tsec-rail-label">{entry.short}</span>
              </Show>
            </button>
          )}
        </For>
        <For each={pluginSections()}>
          {(entry) => (
            <button
              type="button"
              class="tsec-rail-btn"
              aria-current={pluginSection() === entry.id ? "page" : undefined}
              aria-label={`${entry.label} (plugin)`}
              title={`${entry.label} (from ${entry.slot.pluginDisplayName})`}
              onClick={() => choose(entry.id)}
            >
              <Puzzle size={16} aria-hidden="true" />
            </button>
          )}
        </For>
      </nav>
    </div>
  );
}
