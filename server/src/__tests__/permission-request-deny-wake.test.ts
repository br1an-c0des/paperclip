import { randomUUID } from "node:crypto";
import express, { type Request } from "express";
import request from "supertest";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { agents, companies, createDb, issueComments, issues } from "@paperclipai/db";
import { resolveAgentAccess } from "@paperclipai/shared";
import {
  EMBEDDED_POSTGRES_TEST_TIMEOUT_MS,
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";
import type { McpCaller } from "../mcp/catalog/types.js";

vi.hoisted(() => {
  process.env.PAPERCLIP_HOME = "/tmp/paperclip-test-home";
  process.env.PAPERCLIP_INSTANCE_ID = "vitest";
  process.env.PAPERCLIP_LOG_DIR = "/tmp/paperclip-test-home/logs";
  process.env.PAPERCLIP_IN_WORKTREE = "false";
});

// Wakes are recorded, not run: the rest of the heartbeat service is the real one.
const wakeups = vi.hoisted(() => [] as Array<{ agentId: string; reason: string | null | undefined; payload: Record<string, unknown> | null | undefined }>);
vi.mock("../services/heartbeat.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/heartbeat.js")>();
  return {
    ...actual,
    heartbeatService: (...args: Parameters<typeof actual.heartbeatService>) => {
      const service = actual.heartbeatService(...args);
      return {
        ...service,
        wakeup: async (agentId: string, options: { reason?: string | null; payload?: Record<string, unknown> | null } = {}) => {
          wakeups.push({ agentId, reason: options.reason, payload: options.payload });
          return null;
        },
      };
    },
  };
});

const support = await getEmbeddedPostgresTestSupport();

/**
 * Bug 78 end to end: denying a permission request posts its comment through the real task comment
 * route, and that comment is what wakes the task's assignee.
 */
describe.skipIf(!support.supported)("denying a permission request wakes the assignee", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;
  let companyId = "";
  let agentId = "";
  let task = { id: "", identifier: "" };
  let app!: express.Express;
  let createPermissionRequest!: typeof import("../services/permission-requests.js").createPermissionRequest;

  const board: Request["actor"] = { type: "board", source: "local_implicit", userId: "local-board", isInstanceAdmin: true };

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-permission-deny-");
    db = createDb(tempDb.connectionString);
    const [company] = await db.insert(companies).values({ name: "Deny", issuePrefix: "DNY" }).returning();
    companyId = company!.id;

    const [{ issueRoutes }, { approvalRoutes }, { agentRoutePolicy }, { catalogDeps }, { createPaperclipCatalog }, permissionRequests, { errorHandler }] =
      await Promise.all([
        import("../routes/issues.js"),
        import("../routes/approvals.js"),
        import("../middleware/agent-route-policy.js"),
        import("../mcp/catalog-deps.js"),
        import("../mcp/catalog/index.js"),
        import("../services/permission-requests.js"),
        import("../middleware/error-handler.js"),
      ]);
    createPermissionRequest = permissionRequests.createPermissionRequest;
    // The API as app.ts mounts it, with the real task and approval routes.
    const api = express.Router();
    api.use(agentRoutePolicy(db));
    api.use(issueRoutes(db, {} as never));
    const replayer = permissionRequests.createPermissionRequestReplayer({ db, api, catalog: createPaperclipCatalog(catalogDeps(db)) });
    api.use(approvalRoutes(db, { permissionRequests: replayer }));
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.actor = board; next(); });
    app.use("/api", api);
    app.use(errorHandler);
  }, EMBEDDED_POSTGRES_TEST_TIMEOUT_MS);
  afterAll(async () => {
    await db?.$client.end();
    await tempDb?.cleanup();
  });

  beforeEach(async () => {
    wakeups.length = 0;
    const [agent] = await db.insert(agents).values({
      companyId, name: `M7 test ${randomUUID().slice(0, 8)}`, permissions: { access: { level: "worker" } },
    }).returning();
    agentId = agent!.id;
    const identifier = `DNY-${Math.floor(Math.random() * 1_000_000)}`;
    const [row] = await db.insert(issues).values({
      companyId, title: "M7 test task", identifier, status: "in_progress", assigneeAgentId: agentId,
    }).returning();
    task = { id: row!.id, identifier };
  });

  it("posts the denial with its note on the task and wakes the assignee", async () => {
    const caller: McpCaller = {
      kind: "run", actor: { type: "agent", source: "agent_jwt", agentId, companyId, runId: null }, companyId, agentId,
      userId: null, runId: null, grantId: null, access: resolveAgentAccess({ level: "worker" }),
    };
    const { approvalId } = await createPermissionRequest(db, {
      caller, tool: "paperclip_delete_task", arguments: { taskId: task.identifier }, missingAction: "tasks:delete", taskId: task.identifier,
    });

    const response = await request(app).post(`/api/approvals/${approvalId}/reject`).send({ decisionNote: "Archive it instead." });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("rejected");

    const comments = await db.select().from(issueComments).where(eq(issueComments.issueId, task.id));
    expect(comments.map(comment => ({ body: comment.body, authorUserId: comment.authorUserId }))).toEqual([
      { body: `Permission request denied: Delete task ${task.identifier}. Note: Archive it instead.`, authorUserId: "local-board" },
    ]);
    // The comment route queues its wakes after it answers, so wait for this one.
    await vi.waitFor(() => expect(wakeups).toContainEqual(expect.objectContaining({
      agentId,
      reason: "issue_commented",
      payload: expect.objectContaining({ issueId: task.id, commentId: comments[0]!.id }),
    })), { timeout: 5_000 });
  });
});
