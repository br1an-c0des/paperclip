import type { Issue } from "@paperclipai/shared";
import { useQueryClient, type QueryClient } from "@tanstack/solid-query";
import { createEffect, createMemo, on, onCleanup, untrack } from "solid-js";
import { inboxApi } from "@/api/inbox";
import { queryKeys } from "@/api/queryKeys";
import { refreshRecentNavForTasks } from "@/layout/recent-subtasks";
import { useSession } from "@/lib/session";

/*
 * Opening a task marks it read for you (`POST /issues/:id/read`), as the old UI's task page did
 * (ui/src/pages/IssueDetail.tsx at upstream-freeze, `markIssueRead`; inventory areas/tasks.md). The
 * server's unread rule (services/issues.ts `unreadForUserCondition`, which the Inbox's Updates and
 * the nav's recent tasks both read) counts what others posted after your last read, so without the
 * mark an opened task stayed unread everywhere until you marked it in the Inbox.
 *
 * Once per task each time it opens (the full page, the docked panel or the modal; TaskSections),
 * and again when it turns unread while it's open (BRA-140, `useMarkReadOnOpen`). Not for chats (a
 * hidden task, decision 8), which mark themselves read up to the message you saw (chat/chat-read.tsx).
 * Afterwards your Inbox lists, the nav's counts and the recent tasks' dots and subtask counts refresh at once: an authenticated socket's read events don't say who read, so the
 * live events can't do it.
 */

type ReadTarget = Pick<Issue, "id" | "companyId" | "parentId" | "conversationAgentId">;

/** Whether an opened task is marked read: tasks yes, chats no (they track their own read point). */
export function marksReadOnOpen(task: Pick<Issue, "conversationAgentId"> | null | undefined) {
  return !!task && !task.conversationAgentId;
}

/** Refreshes what your read mark on a task changes: your Inbox lists, the nav's badges and its recent tasks. */
export function refreshAfterRead(client: QueryClient, task: Pick<ReadTarget, "id" | "companyId" | "parentId">, viewer: string | null) {
  void client.invalidateQueries({ queryKey: ["issues", task.companyId, "inbox"] });
  void client.invalidateQueries({ queryKey: queryKeys.sidebarBadges(task.companyId) });
  refreshRecentNavForTasks(client, task.companyId, [{ id: task.id, parentId: task.parentId ?? null }], viewer);
}

/** Whether a read of the nav or the Inbox lists your read state, per task. */
function holdsReadState(queryKey: readonly unknown[], companyId: string) {
  if (queryKey[1] !== companyId) return false;
  return queryKey[0] === "recent-nav" || (queryKey[0] === "issues" && queryKey[2] === "inbox");
}

type ReadRow = { id?: unknown; isUnreadForMe?: unknown };

/** What a read of the nav or the Inbox says of one task: unread, read, or nothing (it doesn't list it). */
function unreadIn(data: unknown, id: string): boolean | undefined {
  const pages = data && typeof data === "object" && "pages" in data ? (data as { pages: unknown }).pages : [data];
  if (!Array.isArray(pages)) return undefined;
  let found: boolean | undefined;
  for (const page of pages) {
    if (!Array.isArray(page)) continue;
    for (const row of page as ReadRow[]) {
      if (row?.id !== id || typeof row.isUnreadForMe !== "boolean") continue;
      if (row.isUnreadForMe) return true;
      found = false;
    }
  }
  return found;
}

/**
 * Marks the open task read once it has loaded, and again whenever it turns unread while it stays
 * open (BRA-140): someone else comments, the live event refetches the nav, and the nav would show
 * the dot for a comment you're looking at.
 *
 * "Turns unread" is a fresh read of the nav or the Inbox (a successful fetch, not cached data)
 * that lists the task as unread after the last one said read: one mark per change to unread, not
 * one per refetch. While a mark is on its way, what refetches say doesn't count (they may predate
 * it); once it lands, the next fresh read (the refresh after the mark) is where the task stands,
 * without a mark of its own, so a server that keeps calling it unread gets no more marks.
 */
export function useMarkReadOnOpen(task: () => ReadTarget | undefined) {
  const client = useQueryClient();
  const session = useSession();
  const target = () => {
    const current = task();
    return current && marksReadOnOpen(current) ? current : undefined;
  };
  // Once per opening: a refetch of the task (a new object, the same id) doesn't open it again.
  const openId = createMemo(() => target()?.id);
  createEffect(
    on(openId, (id) => {
      if (!id) return;
      const companyId = untrack(target)!.companyId;
      let unread = false;
      // marking: a mark is on its way, and what refetches say may predate it. settling: it landed,
      // and the next fresh read says where the task stands now, without a mark of its own.
      let phase: "idle" | "marking" | "settling" = "idle";
      const mark = () => {
        const current = untrack(target);
        if (!current || current.id !== id) return;
        phase = "marking";
        const viewer = session.youId();
        void inboxApi.markRead(id).then(
          () => {
            phase = "settling";
            refreshAfterRead(client, current, viewer);
          },
          // A failed mark leaves the task unread; the next opening, or the next change to unread, tries again.
          () => {
            phase = "idle";
          },
        );
      };
      const unsubscribe = client.getQueryCache().subscribe((event) => {
        if (event.type !== "updated" || event.action.type !== "success") return;
        if (!holdsReadState(event.query.queryKey, companyId)) return;
        const now = unreadIn(event.query.state.data, id);
        if (now === undefined || phase === "marking") return;
        const turned = phase === "idle" && now && !unread;
        unread = now;
        phase = "idle";
        if (turned) mark();
      });
      onCleanup(unsubscribe);
      mark();
    }),
  );
}
