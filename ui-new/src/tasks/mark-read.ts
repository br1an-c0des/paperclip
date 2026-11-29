import type { Issue } from "@paperclipai/shared";
import { useQueryClient, type QueryClient } from "@tanstack/solid-query";
import { createEffect } from "solid-js";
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
 * not for chats (a hidden task, decision 8), which mark themselves read up to the message you saw
 * (chat/chat-read.tsx). Afterwards your Inbox lists, the nav's counts and the recent tasks' dots and
 * subtask counts refresh at once: an authenticated socket's read events don't say who read, so the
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

/** Marks the open task read once it has loaded, once per task while this stays mounted. */
export function useMarkReadOnOpen(task: () => ReadTarget | undefined) {
  const client = useQueryClient();
  const session = useSession();
  let marked: string | null = null;
  createEffect(() => {
    const current = task();
    if (!current || current.id === marked || !marksReadOnOpen(current)) return;
    marked = current.id;
    const viewer = session.youId();
    void inboxApi.markRead(current.id).then(
      () => refreshAfterRead(client, current, viewer),
      // A failed mark leaves the task unread; the next opening tries again.
      () => {
        if (marked === current.id) marked = null;
      },
    );
  });
}
