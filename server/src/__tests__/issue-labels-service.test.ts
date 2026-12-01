import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { companies, createDb, labels } from "@paperclipai/db";
import { HttpError } from "../errors.js";
import { issueService } from "../services/issues.ts";
import {
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";

const embeddedPostgresSupport = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;

// Label names are unique per company (labels_company_name_idx). Creating one whose name is taken
// is a 409 label_name_taken, like a rename, not a 500 from the index (bug 44, BRA-103).
describeEmbeddedPostgres("issueService labels: a taken name", () => {
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;
  let db: ReturnType<typeof createDb>;
  let svc: ReturnType<typeof issueService>;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-issue-labels-");
    db = createDb(tempDb.connectionString);
    svc = issueService(db);
  }, 60_000);

  afterAll(async () => {
    await tempDb?.cleanup();
  });

  async function seedCompany() {
    const companyId = randomUUID();
    await db.insert(companies).values({
      id: companyId,
      name: "M7 test labels",
      issuePrefix: `L${companyId.replace(/-/g, "").slice(0, 6).toUpperCase()}`,
      requireBoardApprovalForNewAgents: false,
    });
    return companyId;
  }

  async function caught(promise: Promise<unknown>) {
    return promise.then(() => null, (error: unknown) => error);
  }

  it("creating a label whose name is taken is a 409 and leaves the existing label alone", async () => {
    const companyId = await seedCompany();
    const existing = await svc.createLabel(companyId, { name: "bug", color: "#ff0000" });

    const error = await caught(svc.createLabel(companyId, { name: "  bug ", color: "#00ff00" }));
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 409, details: { code: "label_name_taken" } });
    expect((error as Error).message).toBe('A label named "bug" already exists in this company.');

    const rows = await db.select().from(labels).where(eq(labels.companyId, companyId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: existing.id, name: "bug", color: "#ff0000" });
  });

  it("the same name in another company is fine", async () => {
    const first = await seedCompany();
    const second = await seedCompany();
    await svc.createLabel(first, { name: "feature", color: "#ff0000" });
    await expect(svc.createLabel(second, { name: "feature", color: "#ff0000" })).resolves.toMatchObject({ name: "feature" });
  });

  it("two creates racing for one name give one label and one 409", async () => {
    const companyId = await seedCompany();
    const results = await Promise.allSettled([
      svc.createLabel(companyId, { name: "race", color: "#111111" }),
      svc.createLabel(companyId, { name: "race", color: "#222222" }),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({ status: 409, details: { code: "label_name_taken" } });
    expect(await db.select().from(labels).where(eq(labels.companyId, companyId))).toHaveLength(1);
  });

  it("renaming onto a taken name is the same 409", async () => {
    const companyId = await seedCompany();
    await svc.createLabel(companyId, { name: "bug", color: "#ff0000" });
    const other = await svc.createLabel(companyId, { name: "defect", color: "#00ff00" });
    const error = await caught(svc.updateLabel(other.id, { name: " bug" }));
    expect(error).toMatchObject({ status: 409, details: { code: "label_name_taken" } });
  });

  it("two renames racing onto one name give one rename and one 409", async () => {
    const companyId = await seedCompany();
    const first = await svc.createLabel(companyId, { name: "first", color: "#111111" });
    const second = await svc.createLabel(companyId, { name: "second", color: "#222222" });
    const results = await Promise.allSettled([
      svc.updateLabel(first.id, { name: "same" }),
      svc.updateLabel(second.id, { name: "same" }),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({ status: 409, details: { code: "label_name_taken" } });
    const names = (await db.select().from(labels).where(eq(labels.companyId, companyId))).map(row => row.name).sort();
    expect(names).toHaveLength(2);
    expect(names).toContain("same");
  });
});
