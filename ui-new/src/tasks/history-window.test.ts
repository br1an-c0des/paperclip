import type { ActivityEvent, HeartbeatRunEvent, IssueComment } from "@paperclipai/shared";
import { describe, expect, it, vi } from "vitest";
import type { RunForIssue } from "@/api/issues";
import savedCompactionEvents from "./__fixtures__/claude-local-compaction-events.json";
import { commentInputs } from "./activity-format";
import { runCompactions } from "./thread-compactions";
import {
  catchUpComments,
  historyFrom,
  mergeActivity,
  mergeComments,
  mergeRuns,
  RECENT_ACTIVITY_LIMIT,
  sameData,
  stableThread,
  windowThread,
  type CommentWindow,
} from "./history-window";

const names = {
  agent: (id: string) => ({ a1: "Ada", a2: "Ben" })[id],
  person: (id: string) => `User ${id}`,
  youId: () => "u1",
};

const at = (minute: number) => new Date(Date.UTC(2026, 9, 26, 10, minute)).toISOString();

function comment(id: string, minute: number) {
  return { id, body: id, createdAt: at(minute), authorType: "user", authorUserId: "u1", authorAgentId: null } as unknown as IssueComment;
}

function event(id: string, minute: number, action = "issue.updated", details: Record<string, unknown> = { priority: "high", _previous: { priority: "low" } }) {
  return { id, action, details, createdAt: at(minute), actorType: "agent", actorId: "a1", agentId: "a1" } as unknown as ActivityEvent;
}

function run(id: string, status: string, minute: number) {
  return { runId: id, status, agentId: "a2", startedAt: at(minute), finishedAt: status === "running" ? null : at(minute + 1), createdAt: at(minute) } as RunForIssue;
}

const ids = (list: { id: string }[]) => list.map((item) => item.id);

describe("mergeComments", () => {
  it("keeps each comment once, the later copy, oldest first", () => {
    const edited = { ...comment("c2", 2), body: "edited" };
    const merged = mergeComments([comment("c3", 3), comment("c2", 2)], [edited, comment("c1", 1)]);
    expect(ids(merged)).toEqual(["c1", "c2", "c3"]);
    expect(merged[1]!.body).toBe("edited");
  });
});

describe("catchUpComments", () => {
  it("takes the first answer as the window, holding everything from its fourth newest comment", async () => {
    const window = await catchUpComments(
      undefined,
      { comments: [comment("c9", 9), comment("c8", 8), comment("c7", 7), comment("c6", 6), comment("c1", 1)], latestCommentId: "c9", hasMore: true },
      vi.fn(),
    );
    expect(ids(window.comments)).toEqual(["c1", "c6", "c7", "c8", "c9"]);
    expect(window.from).toBe(at(6));
    expect(window.hasMore).toBe(true);
  });

  it("holds everything when there's nothing older", async () => {
    const window = await catchUpComments(undefined, { comments: [comment("c1", 1)], latestCommentId: "c1", hasMore: false }, vi.fn());
    expect(window.from).toBeNull();
  });

  it("catches up from the newest comment seen, so a burst isn't lost", async () => {
    const previous: CommentWindow = { comments: [comment("c1", 1), comment("c2", 2)], latestCommentId: "c2", hasMore: true, from: at(1) };
    const fetchAfter = vi.fn(async (cursor: string | null) => (cursor === "c2" ? [comment("c3", 3), comment("c4", 4), comment("c5", 5)] : []));
    const window = await catchUpComments(
      previous,
      { comments: [comment("c8", 8), comment("c7", 7), comment("c6", 6), comment("c5", 5)], latestCommentId: "c8", hasMore: true },
      fetchAfter,
    );
    expect(fetchAfter).toHaveBeenCalledWith("c2");
    // c3 and c4 came between the two refreshes: only the catch-up read them.
    expect(ids(window.comments)).toEqual(["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"]);
    expect(window.from).toBe(at(1));
    expect(window.latestCommentId).toBe("c5");
  });

  it("starts again from the comment before when the cursor was deleted", async () => {
    const previous: CommentWindow = { comments: [comment("c1", 1), comment("c2", 2)], latestCommentId: "c2", hasMore: false, from: null };
    const fetchAfter = vi.fn(async (cursor: string | null) => (cursor === "c1" ? [comment("c3", 3)] : []));
    const window = await catchUpComments(previous, { comments: [comment("c3", 3), comment("c1", 1)], latestCommentId: "c3", hasMore: false }, fetchAfter);
    expect(fetchAfter.mock.calls.map((call) => call[0])).toEqual(["c2", "c1"]);
    // c2 (a cancelled queued message) is newer than the answer's run of comments yet missing from it.
    expect(ids(window.comments)).toEqual(["c1", "c3"]);
  });

  it("doesn't read anything when nothing is new", async () => {
    const previous: CommentWindow = { comments: [comment("c1", 1)], latestCommentId: "c1", hasMore: false, from: null };
    const fetchAfter = vi.fn();
    await catchUpComments(previous, { comments: [comment("c1", 1)], latestCommentId: "c1", hasMore: false }, fetchAfter);
    expect(fetchAfter).not.toHaveBeenCalled();
  });
});

describe("mergeActivity", () => {
  it("holds everything from the first full answer's oldest row, and keeps every row seen", () => {
    const full = Array.from({ length: RECENT_ACTIVITY_LIMIT }, (_, index) => event(`e${index}`, 59 - index));
    const first = mergeActivity(undefined, full);
    expect(first.from).toBe(at(59 - RECENT_ACTIVITY_LIMIT + 1));
    const next = mergeActivity(first, [event("new", 59)]);
    expect(next.events).toHaveLength(RECENT_ACTIVITY_LIMIT + 1);
    expect(next.from).toBe(first.from);
    expect(mergeActivity(undefined, [event("e1", 1)]).from).toBeNull();
  });
});

describe("mergeRuns", () => {
  it("holds everything from the older of the latest two runs, and keeps every run seen", async () => {
    const fetchAll = vi.fn();
    const first = await mergeRuns(undefined, [run("r3", "running", 30), run("r2", "succeeded", 20)], fetchAll);
    expect(first.from).toBe(at(21));
    const next = await mergeRuns(first, [run("r3", "succeeded", 30), run("r2", "succeeded", 20)], fetchAll);
    expect(next.runs.map((item) => [item.runId, item.status])).toEqual([
      ["r3", "succeeded"],
      ["r2", "succeeded"],
    ]);
    expect(fetchAll).not.toHaveBeenCalled();
  });

  it("reads every run once when a run that was going drops out of the latest two", async () => {
    const all = [run("r5", "succeeded", 50), run("r4", "succeeded", 40), run("r3", "succeeded", 30)];
    const fetchAll = vi.fn(async () => all);
    const previous = { runs: [run("r3", "running", 30)], from: null };
    const next = await mergeRuns(previous, [run("r5", "succeeded", 50), run("r4", "succeeded", 40)], fetchAll);
    expect(fetchAll).toHaveBeenCalledOnce();
    expect(next).toEqual({ runs: all, from: null });
  });

  it("reads only the dropped runs by id when the latest two meet the runs seen before", async () => {
    const fetchAll = vi.fn();
    const fetchByIds = vi.fn(async () => [run("r3", "succeeded", 30)]);
    const previous = { runs: [run("r4", "running", 40), run("r3", "running", 30), run("r2", "succeeded", 20)], from: at(19) };
    const next = await mergeRuns(previous, [run("r5", "running", 50), run("r4", "succeeded", 40)], fetchAll, fetchByIds);
    expect(fetchAll).not.toHaveBeenCalled();
    expect(fetchByIds).toHaveBeenCalledWith(["r3"]);
    expect(next.from).toBe(at(19));
    expect(Object.fromEntries(next.runs.map((item) => [item.runId, item.status]))).toEqual({
      r2: "succeeded",
      r3: "succeeded",
      r4: "succeeded",
      r5: "running",
    });
  });

  it("still reads every run when unseen runs may lie between, and lets go of a run the task no longer lists", async () => {
    const fetchAll = vi.fn(async () => [run("r6", "succeeded", 60)]);
    const fetchByIds = vi.fn(async () => []);
    const previous = { runs: [run("r3", "running", 30)], from: null };
    await mergeRuns(previous, [run("r6", "succeeded", 60), run("r5", "succeeded", 50)], fetchAll, fetchByIds);
    expect(fetchAll).toHaveBeenCalledOnce();
    expect(fetchByIds).not.toHaveBeenCalled();
    const known = { runs: [run("r4", "succeeded", 40), run("r3", "running", 30)], from: null };
    const next = await mergeRuns(known, [run("r5", "succeeded", 50), run("r4", "succeeded", 40)], fetchAll, fetchByIds);
    expect(next.runs.map((item) => item.runId)).toEqual(["r4", "r5"]);
  });
});

describe("historyFrom", () => {
  it("is the latest starting point, or null when every window is whole", () => {
    expect(historyFrom(null, undefined)).toBeNull();
    expect(historyFrom(at(5), null, at(9))).toBe(new Date(at(9)).getTime());
  });
});

describe("windowThread", () => {
  it("holds back changes and runs from before the windows start, and marks the gap", () => {
    const items = windowThread({
      comments: [comment("first", 1), comment("c8", 8), comment("c9", 9)],
      events: [event("old", 3), event("new", 7)],
      runs: [run("r-old", "succeeded", 2), run("r-new", "succeeded", 5)],
      names,
      from: new Date(at(5)).getTime(),
    });
    expect(items.map((item) => item.kind)).toEqual(["comment", "gap", "lines", "comment", "comment"]);
    const lines = items.find((item) => item.kind === "lines");
    expect(lines?.kind === "lines" && lines.lines.map((line) => line.key)).toEqual(["run:r-new", "event:new"]);
  });

  it("keeps a shown run's compactions, which happened before the run ended and so before the window starts", async () => {
    // TES-50 on the dev instance: the older of the two recent runs compacted twice and ended at
    // 01:01:04, which is where the run window starts; its compactions came at 01:00:46 and 01:01:00.
    const compacted = { runId: "b273640f-cdc1-4b38-94ef-40ae51eb074c", status: "succeeded", agentId: "a2", adapterType: "claude_local",
      startedAt: "2026-11-26T01:00:29.463Z", finishedAt: "2026-11-26T01:01:04.524Z", createdAt: "2026-11-26T01:00:29.000Z", compacted: true } as RunForIssue;
    const later = { ...compacted, runId: "0ca5e0c5", startedAt: "2026-11-26T01:01:26.228Z", finishedAt: "2026-11-26T01:01:31.942Z",
      createdAt: "2026-11-26T01:01:26.000Z", compacted: false } as RunForIssue;
    const window = await mergeRuns(undefined, [later, compacted], async () => []);
    expect(window.from).toBe(compacted.finishedAt);
    const compactions = runCompactions(compacted.runId, savedCompactionEvents as unknown as HeartbeatRunEvent[]);
    expect(compactions).toHaveLength(2);
    const items = windowThread({
      comments: [{ ...comment("c1", 0), createdAt: new Date("2026-11-26T01:00:30.000Z") }],
      events: [],
      runs: window.runs,
      compactions,
      names,
      from: historyFrom(window.from),
    });
    expect(items.map((item) => item.kind)).toEqual(["comment", "compaction", "compaction", "gap", "lines"]);
  });

  it("still holds back a compaction of a run from before the window", () => {
    const items = windowThread({
      comments: [],
      events: [],
      runs: [run("r-old", "succeeded", 2)],
      compactions: [{ key: "k", runId: "r-old", at: new Date(at(2)), preTokens: null, postTokens: null }],
      names,
      from: new Date(at(5)).getTime(),
    });
    expect(items.map((item) => item.kind)).toEqual(["gap"]);
  });

  it("puts the gap first when nothing comes before it, and leaves it out for a whole history", () => {
    const input = { comments: [comment("c8", 8)], events: [], runs: [], names };
    expect(windowThread({ ...input, from: new Date(at(8)).getTime() }).map((item) => item.kind)).toEqual(["gap", "comment"]);
    expect(windowThread({ ...input, from: null }).map((item) => item.kind)).toEqual(["comment"]);
  });
});

describe("commentInputs", () => {
  it("reads what each comment did to the run, ignoring replayed steers", () => {
    const inputs = commentInputs([
      event("e1", 1, "issue.comment_added", { commentId: "c1", interruptedRunId: "r1", reopened: true }),
      event("e2", 2, "issue.queued_comment_steered", { commentId: "c2", targetRunId: "r2", duplicate: false }),
      event("e3", 3, "issue.queued_comment_steered", { commentId: "c3", targetRunId: "r3", duplicate: true }),
      event("e4", 4, "issue.comment_added", { commentId: "c4" }),
    ]);
    expect(Object.fromEntries(inputs)).toEqual({
      c1: { interruptedRunId: "r1", reopened: true },
      c2: { steeredRunId: "r2" },
    });
  });
});

describe("stableThread", () => {
  const build = (comments: IssueComment[]) =>
    windowThread({ comments, events: [event("e1", 2)], runs: [run("r1", "succeeded", 3)], names, from: null });

  it("keeps the previous list when a refetch brings the same data as new objects", () => {
    const first = stableThread([], build([comment("c1", 1), comment("c2", 4)]));
    const again = stableThread(first, build([comment("c1", 1), comment("c2", 4)]));
    expect(again).toBe(first);
  });

  it("keeps unchanged items and replaces the changed and the new", () => {
    const first = stableThread([], build([comment("c1", 1), comment("c2", 4)]));
    const edited = { ...comment("c2", 4), body: "edited" } as IssueComment;
    const next = stableThread(first, build([comment("c1", 1), edited, comment("c3", 5)]));
    expect(next).not.toBe(first);
    const byKey = (items: typeof first, key: string) => items.find((item) => item.key === key);
    expect(byKey(next, "comment:c1")).toBe(byKey(first, "comment:c1"));
    expect(byKey(next, "comment:c2")).not.toBe(byKey(first, "comment:c2"));
    expect(byKey(next, "comment:c3")).toBeDefined();
  });
});

describe("sameData", () => {
  it("compares plain data deeply, Dates by time and anything else by identity", () => {
    expect(sameData({ a: [1, { b: new Date(5) }] }, { a: [1, { b: new Date(5) }] })).toBe(true);
    expect(sameData({ a: new Date(5) }, { a: new Date(6) })).toBe(false);
    expect(sameData({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameData([1, 2], [1, 2, 3])).toBe(false);
    expect(sameData(() => 1, () => 1)).toBe(false);
    expect(sameData(new Set([1]), new Set([1]))).toBe(false);
  });
});
