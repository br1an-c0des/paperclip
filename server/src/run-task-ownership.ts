import { and, eq, sql } from "drizzle-orm";
import { heartbeatRuns, type Db } from "@paperclipai/db";
import { forbidden } from "./errors.js";

/**
 * A legacy run that hands its own task to another agent (bug 111) keeps running
 * to finish its turn. This run-scoped record names that hand-off, so the run's
 * later mutations of the task it gave away are refused while the other agent
 * owns it. It grants nothing.
 */
export const AGENT_SELF_HANDOFF_KEY = "agentSelfHandoff";

/** Records the hand-off on the still-running legacy run. False when the run is no longer running this task. */
export async function recordLegacyAgentSelfHandoff(db: Db, input: {
  companyId: string; runId: string; agentId: string; issueId: string; assigneeAgentId: string;
}): Promise<boolean> {
  const record = { issueId: input.issueId, assigneeAgentId: input.assigneeAgentId, recordedAt: new Date().toISOString() };
  const updated = await db.update(heartbeatRuns)
    .set({ resultJson: sql`coalesce(${heartbeatRuns.resultJson}, '{}'::jsonb)
      || jsonb_build_object(${AGENT_SELF_HANDOFF_KEY}::text, ${JSON.stringify(record)}::jsonb)` })
    .where(and(eq(heartbeatRuns.id, input.runId), eq(heartbeatRuns.companyId, input.companyId),
      eq(heartbeatRuns.agentId, input.agentId), eq(heartbeatRuns.runtimeMode, "legacy"),
      eq(heartbeatRuns.status, "running"), sql`${heartbeatRuns.contextSnapshot}->>'issueId' = ${input.issueId}`))
    .returning({ id: heartbeatRuns.id });
  return updated.length > 0;
}

/** The run recorded handing this task to another agent, and the task is no longer its agent's. */
export function runHandedTaskToAgent(
  run: { agentId?: string | null; resultJson?: Record<string, unknown> | null } | null | undefined,
  issue: { id: string; assigneeAgentId: string | null },
): boolean {
  const handoff = run?.resultJson?.[AGENT_SELF_HANDOFF_KEY];
  if (!handoff || typeof handoff !== "object") return false;
  return (handoff as Record<string, unknown>).issueId === issue.id && Boolean(run?.agentId) &&
    issue.assigneeAgentId !== run?.agentId;
}

/**
 * A run that handed its own task to a person or another agent keeps running to
 * finish its turn, but it no longer owns the task. Reject its later task
 * mutations, so the new owner's task cannot be changed by the outgoing run.
 */
export function assertHandedOffRunTaskOwnership(
  run: {
    companyId: string;
    runtimeMode: string;
    agentId?: string | null;
    resultJson?: Record<string, unknown> | null;
    contextSnapshot?: Record<string, unknown> | null;
  } | null | undefined,
  issue: {
    id: string;
    companyId: string;
    assigneeAgentId: string | null;
    assigneeUserId: string | null;
  },
) {
  if ((run?.runtimeMode === "legacy" || run?.runtimeMode === "native") && run.companyId === issue.companyId &&
      run.contextSnapshot?.issueId === issue.id &&
      issue.assigneeAgentId === null && issue.assigneeUserId) {
    throw forbidden("This task is assigned to a human; the outgoing run can no longer change it", {
      code: "issue_handed_off",
      issueId: issue.id,
    });
  }
  if (run?.runtimeMode === "legacy" && run.companyId === issue.companyId && runHandedTaskToAgent(run, issue)) {
    throw forbidden("This run handed the task to another agent; it can no longer change it. Comment instead, or end the turn.", {
      code: "issue_handed_off",
      issueId: issue.id,
    });
  }
}
