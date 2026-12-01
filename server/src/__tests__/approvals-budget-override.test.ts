import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { agents, approvals, budgetIncidents, budgetPolicies, companies, createDb, EMBEDDED_POSTGRES_TEST_TIMEOUT_MS } from "@paperclipai/db";
import { approvalService } from "../services/approvals.js";
import { budgetService } from "../services/budgets.js";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";

vi.mock("../services/activity-log.js", () => ({ logActivity: vi.fn() }));
const support = await getEmbeddedPostgresTestSupport();

// Bug 34: deciding a budget stop through the approvals endpoints flipped the approval but left the
// incident open and the scope paused. It's decided by resolving the incident instead.
describe.skipIf(!support.supported)("deciding a budget override approval", () => {
  let db: ReturnType<typeof createDb>;
  let database: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>>;
  beforeAll(async () => {
    database = await startEmbeddedPostgresTestDatabase("paperclip-approvals-budget-override-");
    db = createDb(database.connectionString);
  }, EMBEDDED_POSTGRES_TEST_TIMEOUT_MS);
  afterEach(async () => {
    await db.delete(budgetIncidents); await db.delete(approvals); await db.delete(budgetPolicies);
    await db.delete(agents); await db.delete(companies);
  });
  afterAll(async () => { await db?.$client.end({ timeout: 1 }); await database?.cleanup(); });

  async function budgetStop() {
    const companyId = randomUUID(), agentId = randomUUID();
    await db.insert(companies).values({ id: companyId, name: "Budget stop company", issuePrefix: `B${companyId.replace(/-/g, "").slice(0, 6).toUpperCase()}` });
    await db.insert(agents).values({ id: agentId, companyId, name: "Paused agent", role: "engineer", status: "paused", pauseReason: "budget" });
    const [policy] = await db.insert(budgetPolicies).values({ companyId, scopeType: "agent", scopeId: agentId,
      metric: "billed_cents", windowKind: "calendar_month_utc", amount: 100 }).returning();
    const [approval] = await db.insert(approvals).values({ companyId, type: "budget_override_required", status: "pending",
      payload: { scopeType: "agent", scopeId: agentId } }).returning();
    const [incident] = await db.insert(budgetIncidents).values({ companyId, policyId: policy!.id, approvalId: approval!.id,
      scopeType: "agent", scopeId: agentId, metric: "billed_cents", windowKind: "calendar_month_utc",
      windowStart: new Date("2020-01-01"), windowEnd: new Date("2020-02-01"), thresholdType: "hard", amountLimit: 100, amountObserved: 101 }).returning();
    return { companyId, agentId, approval: approval!, incident: incident! };
  }

  const read = async (approvalId: string, incidentId: string, agentId: string) => ({
    approval: (await db.select().from(approvals).where(eq(approvals.id, approvalId)))[0],
    incident: (await db.select().from(budgetIncidents).where(eq(budgetIncidents.id, incidentId)))[0],
    agent: (await db.select().from(agents).where(eq(agents.id, agentId)))[0],
  });

  it.each(["approve", "reject"] as const)("refuses to %s it, pointing to the incident, and changes nothing", async verb => {
    const { companyId, agentId, approval, incident } = await budgetStop();
    const before = await read(approval.id, incident.id, agentId);
    const svc = approvalService(db);

    const decided = verb === "approve" ? svc.approve(approval.id, "board", "go on") : svc.reject(approval.id, "board", "no");
    await expect(decided).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining(`POST /api/companies/${companyId}/budget-incidents/${incident.id}/resolve`),
      details: { code: "budget_override_decided_by_incident", incidentId: incident.id },
    });

    const after = await read(approval.id, incident.id, agentId);
    expect(after).toEqual(before);
    expect(after.approval).toMatchObject({ status: "pending", decidedAt: null, decidedByUserId: null });
    expect(after.incident).toMatchObject({ status: "open" });
  });

  it("still lets the incident settle it", async () => {
    const { companyId, agentId, approval, incident } = await budgetStop();
    await expect(approvalService(db).approve(approval.id, "board")).rejects.toMatchObject({ status: 409 });

    await budgetService(db).resolveIncident(companyId, incident.id, { action: "keep_paused", decisionNote: "not this month" }, "board");

    const after = await read(approval.id, incident.id, agentId);
    expect(after.approval).toMatchObject({ status: "rejected", decisionNote: "not this month", decidedByUserId: "board" });
    expect(after.incident).toMatchObject({ status: "dismissed" });
  });

  it.each([["approve", "approved"], ["reject", "rejected"]] as const)("still lets other approvals %s normally", async (verb, status) => {
    const { companyId } = await budgetStop();
    const [other] = await db.insert(approvals).values({ companyId, type: "approve_ceo_strategy", status: "pending", payload: { title: "Plan" } }).returning();
    const svc = approvalService(db);

    const result = verb === "approve" ? await svc.approve(other!.id, "board", "ok") : await svc.reject(other!.id, "board", "no");

    expect(result).toMatchObject({ applied: true, approval: { id: other!.id, status } });
    expect((await db.select().from(approvals).where(eq(approvals.id, other!.id)))[0]).toMatchObject({ status, decidedByUserId: "board" });
  });
});
