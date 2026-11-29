// Bug 107: a run read as signed out must not condemn a shared AI connection the
// provider still accepts, and a connection marked failed can be checked and
// restored without a new sign-in.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
// Runtime auth tests must not send fixture credentials to a real provider.
vi.mock("../services/subscription-refresh.js", () => ({ refreshSubscriptionConnection: vi.fn().mockResolvedValue(undefined) }));
import { randomUUID } from "node:crypto";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import express from "express";
import request from "supertest";
import { and, eq } from "drizzle-orm";
import {
  activityLog, agents, companies, companyMemberships, connectionGrants, createDb, heartbeatRuns,
  issueThreadInteractions, issues, toolConnections,
} from "@paperclipai/db";
import { startEmbeddedPostgresTestDatabase } from "@paperclipai/db/test-embedded-postgres";
import { aiConnectionService } from "../services/ai-connections.js";
import { checkAiCredential } from "../services/ai-credential-check.js";
import { connectionIntentService } from "../services/connection-intents.js";
import { prepareManagedAiRuntime } from "../services/ai-connection-runtime.js";
import { aiConnectionRoutes } from "../routes/ai-connections.js";

let database: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>>;
let db: ReturnType<typeof createDb>;
let home: string;
const companyId = randomUUID();
const PROFILE = "https://api.anthropic.com/api/oauth/profile";

beforeAll(async () => {
  home = await realpath(await mkdtemp(path.join(os.tmpdir(), "paperclip-ai-check-")));
  vi.stubEnv("PAPERCLIP_HOME", home);
  vi.stubEnv("PAPERCLIP_INSTANCE_ID", "ai-connection-check");
  database = await startEmbeddedPostgresTestDatabase("paperclip-ai-check-db-");
  db = createDb(database.connectionString);
  await db.insert(companies).values({ id: companyId, name: "AI check tests", issuePrefix: "AIC" });
}, 90_000);
afterEach(() => vi.restoreAllMocks());
afterAll(async () => { await database?.cleanup(); vi.unstubAllEnvs(); if (home) await rm(home, { recursive: true, force: true }); });

/** Answer the profile endpoint with `status`; anything else must not be called. */
function provider(status: number) {
  vi.restoreAllMocks();
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (String(url) !== PROFILE) throw new Error(`unexpected provider call: ${String(url)}`);
    return status === 200
      ? Response.json({ account: { email: "ada@example.test" }, organization: { name: "Example" } })
      : new Response("{}", { status });
  });
}

/** A Claude subscription agent whose latest run failed as signed out, on a task. */
async function failedRun() {
  const userId = `owner-${randomUUID()}`;
  const agentId = randomUUID();
  const issueId = randomUUID();
  const runId = randomUUID();
  const binding = { provider: "anthropic", method: "subscription", mode: "responsible_user" } as const;
  await db.insert(companyMemberships).values({ companyId, principalId: userId, principalType: "user", status: "active", membershipRole: "member" });
  await db.insert(agents).values({ id: agentId, companyId, name: "Grace", adapterType: "claude_local", runtimeConfig: { aiConnection: binding } });
  await db.insert(issues).values({ id: issueId, companyId, title: "Work the backlog", status: "in_progress", assigneeAgentId: agentId });
  const service = aiConnectionService(db);
  const account = await service.save(companyId, userId, { provider: "anthropic", method: "subscription", ownership: "personal",
    name: "Company Claude", loginSessionId: "fixture", agentIds: [agentId], allAgents: false }, "fixture-subscription-token");
  await service.setDefault(companyId, userId, account.grantId);
  const runtime = await prepareManagedAiRuntime(db, { companyId, agentId, responsibleUserId: userId, adapterType: "claude_local", binding, config: {} });
  await runtime.cleanup();
  await db.insert(heartbeatRuns).values({ id: runId, companyId, agentId, status: "failed", errorCode: "claude_auth_required",
    responsibleUserId: userId, startedAt: new Date(), contextSnapshot: { issueId, aiConnection: { ...runtime.attribution, identity: runtime.identity } } });
  return { userId, agentId, issueId, runId, account, runtime };
}

async function state(account: { connectionId: string; grantId: string }) {
  const [grant] = await db.select().from(connectionGrants).where(eq(connectionGrants.id, account.grantId));
  const [connection] = await db.select().from(toolConnections).where(eq(toolConnections.id, account.connectionId));
  return { grant: grant!.status, health: connection!.healthStatus };
}

async function actions(entityId: string) {
  return (await db.select().from(activityLog).where(eq(activityLog.entityId, entityId))).map(row => row.action);
}

describe("checkAiCredential", () => {
  const subscription = { provider: "anthropic", method: "subscription" } as const;
  it.each([
    [200, "valid"], [403, "valid"], [401, "invalid"], [429, "unknown"], [500, "unknown"],
  ] as const)("reads a Claude subscription profile answer %s as %s", async (status, outcome) => {
    const request = vi.fn(async () => status === 200 ? Response.json({ account: { email: "ada@example.test" } }) : new Response("{}", { status }));
    expect((await checkAiCredential(subscription, "token", request as typeof fetch)).outcome).toBe(outcome);
    expect(request).toHaveBeenCalledWith(PROFILE, expect.objectContaining({ redirect: "error", headers: expect.objectContaining({ Authorization: "Bearer token" }) }));
  });

  it("reads an API key the provider rejects as invalid, and a network error as unknown", async () => {
    const apiKey = { provider: "anthropic", method: "api_key" } as const;
    expect((await checkAiCredential(apiKey, "key", (async () => new Response("{}", { status: 401 })) as typeof fetch)).outcome).toBe("invalid");
    expect((await checkAiCredential(apiKey, "key", (async () => { throw new Error("offline"); }) as typeof fetch)).outcome).toBe("unknown");
    expect((await checkAiCredential(apiKey, "key", (async () => Response.json({ data: [] })) as typeof fetch)).outcome).toBe("valid");
  });

  it("has no check for methods it can't ask about", async () => {
    const request = vi.fn();
    expect(await checkAiCredential({ provider: "openai", method: "subscription" }, "x", request as never)).toMatchObject({ outcome: "unknown", code: "unsupported" });
    expect(request).not.toHaveBeenCalled();
  });
});

describe("verify before condemning a connection", () => {
  it("keeps the connection and asks nobody to sign in when the provider still accepts the credential", async () => {
    const run = await failedRun();
    const fetchSpy = provider(403); // a setup-token: authenticated, no profile scope
    const card = await connectionIntentService(db).requestForRunAuthFailure(run.runId);
    expect(card).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(PROFILE, expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer fixture-subscription-token" }) }));
    expect(await state(run.account)).toEqual({ grant: "active", health: "ok" });
    expect(await actions(run.account.connectionId)).toContain("ai_connection.authentication_failure_not_confirmed");
    expect(await actions(run.account.connectionId)).not.toContain("ai_connection.authentication_failed");
    const pending = await db.select().from(issueThreadInteractions).where(eq(issueThreadInteractions.issueId, run.issueId));
    expect(pending).toEqual([]);
  });

  it.each([[401, "authentication_required"], [503, "provider_unavailable"]] as const)(
    "marks the connection failed when the check answers %s, and records the check",
    async (status, code) => {
      const run = await failedRun();
      provider(status);
      const card = await connectionIntentService(db).requestForRunAuthFailure(run.runId);
      expect(card).toMatchObject({ service: "anthropic", state: "needs_user_action" });
      expect(await state(run.account)).toEqual({ grant: "needs_reauthorization", health: "error" });
      const [failed] = await db.select().from(activityLog).where(and(
        eq(activityLog.entityId, run.account.connectionId), eq(activityLog.action, "ai_connection.authentication_failed")));
      expect(failed?.details).toMatchObject({ credentialCheck: code });
    },
  );
});

describe("POST /companies/:companyId/ai-connections/:connectionId/check", () => {
  function app(userId: string) {
    const server = express();
    server.use(express.json());
    server.use((req, _res, next) => {
      req.actor = { type: "board", source: "session", userId, companyIds: [companyId],
        memberships: [{ companyId, status: "active", membershipRole: "member" }] } as never;
      next();
    });
    server.use("/api", aiConnectionRoutes(db));
    server.use(((error, _req, res, _next) => res.status(error.status ?? 500).json({ error: error.message })) as express.ErrorRequestHandler);
    return server;
  }

  it("restores a connection marked failed and continues the request waiting on it", async () => {
    const run = await failedRun();
    provider(401);
    const card = await connectionIntentService(db).requestForRunAuthFailure(run.runId);
    expect(await state(run.account)).toEqual({ grant: "needs_reauthorization", health: "error" });

    // The credential was fine all along (or the provider recovered): checking restores it.
    const fetchSpy = provider(200);
    const response = await request(app(run.userId))
      .post(`/api/companies/${companyId}/ai-connections/${run.account.connectionId}/check`)
      .send({ grantId: run.account.grantId });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "ok", restored: true, resolvedRequests: 1, connectionId: run.account.connectionId });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await state(run.account)).toEqual({ grant: "active", health: "ok" });
    expect(await actions(run.account.connectionId)).toContain("ai_connection.check_restored");
    const [intent] = await db.select().from(issueThreadInteractions).where(eq(issueThreadInteractions.id, card!.interactionId!));
    expect(intent).toMatchObject({ status: "accepted", result: expect.objectContaining({ outcome: "connected", connectionId: run.account.connectionId }) });
    // The restored connection selects for the agent's next run.
    const selected = await aiConnectionService(db).select({ companyId, agentId: run.agentId, userId: run.userId, adapterType: "claude_local",
      binding: { provider: "anthropic", method: "subscription", mode: "responsible_user" } });
    expect(selected.connection.id).toBe(run.account.connectionId);

    // Checking a healthy connection changes nothing.
    const again = await request(app(run.userId)).post(`/api/companies/${companyId}/ai-connections/${run.account.connectionId}/check`).send({});
    expect(again.body).toMatchObject({ status: "ok", restored: false });
  });

  it("returns the provider's refusal and leaves a failed connection as it is", async () => {
    const run = await failedRun();
    provider(401);
    await connectionIntentService(db).requestForRunAuthFailure(run.runId);
    const response = await request(app(run.userId))
      .post(`/api/companies/${companyId}/ai-connections/${run.account.connectionId}/check`).send({});
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "failed", restored: false, message: expect.stringContaining("Reconnect") });
    expect(await state(run.account)).toEqual({ grant: "needs_reauthorization", health: "error" });
  });

  it("lets only the account owner check a personal connection", async () => {
    const run = await failedRun();
    const other = `other-${randomUUID()}`;
    await db.insert(companyMemberships).values({ companyId, principalId: other, principalType: "user", status: "active", membershipRole: "member" });
    const fetchSpy = provider(200);
    const response = await request(app(other)).post(`/api/companies/${companyId}/ai-connections/${run.account.connectionId}/check`).send({});
    expect([403, 404]).toContain(response.status);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
