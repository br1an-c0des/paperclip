import { describe, expect, it } from "vitest";
import { resolveClaudeExecutionEngine } from "./acp.js";
import { getConfigSchema } from "./config-schema.js";

describe("claude_local config schema", () => {
  // Bug 112: the UI labelled an unset engine "Default (ACP)" while runs used the CLI.
  it("labels the default engine as the one runs actually use", () => {
    const field = getConfigSchema().fields.find((f) => f.key === "engine");
    expect(field).toBeDefined();
    const defaultValue = String(field!.default);
    const resolved = resolveClaudeExecutionEngine({ engine: defaultValue }).engine;
    expect(resolved).toBe("cli");
    expect(resolveClaudeExecutionEngine({}).engine).toBe(resolved);
    const option = field!.options?.find((o) => o.value === defaultValue);
    expect(option?.label).toBe("Default (CLI)");
    expect(field!.hint).not.toMatch(/Default uses ACP/);
  });
});
