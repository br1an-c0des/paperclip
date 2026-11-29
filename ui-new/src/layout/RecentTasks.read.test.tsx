import type { Company, Issue, LiveEvent } from "@paperclipai/shared";
import { createMemoryHistory, MemoryRouter, Route } from "@solidjs/router";
import { cleanup, render, screen, waitFor } from "@solidjs/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompanyProvider } from "@/lib/company";
import { useMarkReadOnOpen } from "@/tasks/mark-read";
import { useRecentTasks } from "./nav-prefs";
import { refreshRecentNav } from "./recent-subtasks";
import { RecentTasks } from "./RecentTasks";

/*
 * The recent tasks' unread dot against a server that keeps your read state (BRA-48): it shows when
 * someone else comments, stays off for your own activity, and clears as soon as you open the task,
 * without a reload. Whether a comment or a change counts as unread is the server's rule (the
 * Inbox's, `unreadForUserCondition`; server issue-summaries-routes.test.ts checks the two agree):
 * here the fake server applies it and the nav must follow what it says.
 */

const company = { id: "c1", name: "Test Co", issuePrefix: "TST" } as Company;
const YOU = "user-1";

vi.mock("@/lib/session", () => ({
  useSession: () => ({ isAuthenticatedMode: () => true, session: () => null, userId: () => YOU, youId: () => YOU }),
}));

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }));

/** The server: one task, read or unread for you, and the requests it got. */
function fakeServer() {
  const state = { unread: false, reads: [] as string[] };
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://x");
    const method = init?.method ?? "GET";
    if (method === "POST" && /\/issues\/[^/]+\/read$/.test(url.pathname)) {
      const id = url.pathname.split("/").at(-2)!;
      state.reads.push(id);
      state.unread = false;
      return json({ id, lastReadAt: "2026-11-29T00:00:00.000Z" });
    }
    if (url.pathname.endsWith("/issues/summaries")) {
      return json(
        (url.searchParams.get("ids") ?? "").split(",").map((id) => ({
          id,
          identifier: "TST-1",
          title: "Task 1",
          status: "in_progress",
          parentId: null,
          isUnreadForMe: state.unread,
          subtaskCount: 0,
          unreadSubtaskCount: 0,
        })),
      );
    }
    return json([]);
  });
  return state;
}

const comment = (actor: { actorType: "user" | "agent"; actorId: string }): LiveEvent => ({
  id: 1,
  companyId: "c1",
  type: "activity.logged",
  createdAt: "2026-11-29T00:00:00.000Z",
  payload: { entityType: "issue", entityId: "t1", action: "issue.comment_added", recentSubtaskParentIds: [], ...actor },
});

const opened = (extra: Partial<Issue> = {}) => ({ id: "t1", companyId: "c1", parentId: null, conversationAgentId: null, ...extra });

/** The nav's recent tasks, and a task page that opens `open()` when it's set. */
function renderNav(client: QueryClient, open: () => ReturnType<typeof opened> | undefined) {
  localStorage.setItem(`paperclip.ui-new.recent-tasks:c1:${YOU}`, JSON.stringify([{ id: "t1", identifier: "TST-1", title: "Task 1", status: "in_progress", at: 1 }]));
  const history = createMemoryHistory();
  history.set({ value: "/TST/dashboard" });
  function Nav() {
    const recent = useRecentTasks();
    return <RecentTasks tasks={recent()} base="/TST" />;
  }
  function TaskPage() {
    useMarkReadOnOpen(open);
    return null;
  }
  render(() => (
    <QueryClientProvider client={client}>
      <CompanyProvider company={company}>
        <MemoryRouter
          history={history}
          root={() => (
            <>
              <Nav />
              <TaskPage />
            </>
          )}
        >
          <Route path="*" component={() => null} />
        </MemoryRouter>
      </CompanyProvider>
    </QueryClientProvider>
  ));
}

const link = () => screen.getByRole("link", { name: /Task 1/ });
/** Waits for the nav's first summaries to land, so a later event's refetch isn't folded into it. */
const loaded = (client: QueryClient) => waitFor(() => expect(client.getQueryCache().findAll({ queryKey: ["recent-nav", "c1", "summaries"] }).some((query) => query.state.status === "success")).toBe(true));
const dot = () => link().querySelector('[aria-label="Unread"]');

describe("Recent tasks' unread dot", () => {
  let client: QueryClient;
  beforeEach(() => {
    localStorage.clear();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows when someone else comments", async () => {
    const server = fakeServer();
    renderNav(client, () => undefined);
    await loaded(client);
    expect(dot()).toBeNull();

    // An agent comments: the server now counts it unread, and the live event refetches the nav.
    server.unread = true;
    refreshRecentNav(client, "c1", comment({ actorType: "agent", actorId: "agent-1" }), { userId: YOU });
    await waitFor(() => expect(dot()).not.toBeNull());
    expect(link().classList.contains("navi--unread")).toBe(true);
  });

  it("stays off for your own comments and changes", async () => {
    fakeServer();
    renderNav(client, () => undefined);
    await loaded(client);
    refreshRecentNav(client, "c1", comment({ actorType: "user", actorId: YOU }), { userId: YOU });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(dot()).toBeNull();
    expect(link().classList.contains("navi--unread")).toBe(false);
  });

  it("clears as soon as you open the task, and marks it read once", async () => {
    const server = fakeServer();
    server.unread = true;
    const [open, setOpen] = createSignal<ReturnType<typeof opened>>();
    renderNav(client, open);
    await waitFor(() => expect(dot()).not.toBeNull());

    setOpen(opened());
    await waitFor(() => expect(dot()).toBeNull());
    expect(server.reads).toEqual(["t1"]);
    expect(link().classList.contains("navi--unread")).toBe(false);

    // The task refetching (a new object for the same task) doesn't mark it again.
    setOpen(opened({ parentId: null }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.reads).toEqual(["t1"]);
  });

  it("leaves a chat to mark its own read point", async () => {
    const server = fakeServer();
    server.unread = true;
    renderNav(client, () => opened({ conversationAgentId: "agent-1" }));
    await waitFor(() => expect(dot()).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.reads).toEqual([]);
  });
});
