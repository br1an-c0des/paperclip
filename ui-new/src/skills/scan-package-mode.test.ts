import type { SkillSourceDiscovery } from "@paperclipai/shared";
import { describe, expect, it } from "vitest";
import { needsRepositoryMode } from "./SourceExtras";

type Candidate = SkillSourceDiscovery["candidates"][number];
const candidate = (references: { kind: string }[]): Candidate =>
  ({ path: "skills/a/SKILL.md", name: "a", description: null, fileCount: 1, error: null,
    inspection: { files: [], requirements: null, references: references.map((ref) => ({ fromPath: "SKILL.md", target: "x", resolvedPath: "x", ...ref })), warnings: [] } }) as unknown as Candidate;

// A source scan starts with only each skill's folder and takes the whole repository
// only when a skill links outside its folder.
describe("needsRepositoryMode", () => {
  it("keeps skills mode when every skill is self-contained", () => {
    expect(needsRepositoryMode({ candidates: [candidate([]), candidate([])] })).toBe(false);
  });
  it("switches to repository mode when a skill links outside its folder", () => {
    expect(needsRepositoryMode({ candidates: [candidate([]), candidate([{ kind: "outside_package" }])] })).toBe(true);
  });
});
