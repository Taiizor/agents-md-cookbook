import { test, expect, describe, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { detectCursor, convertCursor } from "../src/converters/cursor";
import { convert } from "../src/orchestrator";
import { SourceFormat } from "../src/types";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cursor-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("cursor converter", () => {
  test("legacy .cursorrules becomes a single always-on rule", () => {
    writeFileSync(join(dir, ".cursorrules"), "Always use 2-space indentation.\n");
    expect(detectCursor(dir)).toEqual([".cursorrules"]);
    const rules = convertCursor(dir);
    expect(rules).toHaveLength(1);
    expect(rules[0]!.body).toBe("Always use 2-space indentation.");
    expect(rules[0]!.scope?.mode).toBe("always");
    expect(rules[0]!.format).toBe(SourceFormat.Cursor);
  });

  test(".mdc with alwaysApply true maps to always-on", () => {
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "style.mdc"),
      "---\ndescription: Style guide\nalwaysApply: true\n---\nUse named exports.\n",
    );
    const rules = convertCursor(dir);
    expect(rules).toHaveLength(1);
    expect(rules[0]!.scope?.mode).toBe("always");
    expect(rules[0]!.body).toBe("Use named exports.");
  });

  test(".mdc with comma-separated globs maps to glob mode (split on comma, not YAML)", () => {
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "api.mdc"),
      "---\ndescription: API rules\nglobs: src/api/**, **/*.controller.ts\nalwaysApply: false\n---\nValidate all inputs.\n",
    );
    const rules = convertCursor(dir);
    expect(rules).toHaveLength(1);
    expect(rules[0]!.scope?.mode).toBe("glob");
    expect(rules[0]!.scope?.globs).toEqual(["src/api/**", "**/*.controller.ts"]);
    expect(rules[0]!.scope?.description).toBe("API rules");
  });

  test(".mdc with only a description (Agent Requested) maps to agent mode", () => {
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "release.mdc"),
      "---\ndescription: Release steps\nalwaysApply: false\n---\nTag and publish.\n",
    );
    const rules = convertCursor(dir);
    expect(rules[0]!.scope?.mode).toBe("agent");
    expect(rules[0]!.scope?.description).toBe("Release steps");
  });

  test(".mdc with no description, no globs and no alwaysApply maps to manual", () => {
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "release.mdc"),
      "---\nalwaysApply: false\n---\nTag and publish.\n",
    );
    const rules = convertCursor(dir);
    expect(rules[0]!.scope?.mode).toBe("manual");
  });

  test("unquoted `globs: **/*.ts` does not lose alwaysApply: true", () => {
    // `*` starts a YAML alias, so this common Cursor form is invalid YAML.
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "ts.mdc"),
      "---\ndescription: TypeScript rules\nglobs: **/*.ts\nalwaysApply: true\n---\nPrefer strict types.\n",
    );
    const rules = convertCursor(dir);
    expect(rules).toHaveLength(1);
    expect(rules[0]!.scope?.mode).toBe("always");
    expect(rules[0]!.scope?.description).toBe("TypeScript rules");

    const result = convert({ root: dir, nested: true, dropManual: false });
    expect(result.rootAgentsMd).toContain("Prefer strict types.");
    expect(result.rootAgentsMd).not.toContain("Optional / on-demand rules");
    expect(result.warnings.join("\n")).not.toContain("manual");
  });

  test("unquoted `globs: **/*.ts` without alwaysApply maps to glob mode", () => {
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "ts.mdc"),
      "---\ndescription: TypeScript rules\nglobs: **/*.ts, src/**\nalwaysApply: false\n---\nPrefer strict types.\n",
    );
    const rules = convertCursor(dir);
    expect(rules[0]!.scope?.mode).toBe("glob");
    expect(rules[0]!.scope?.globs).toEqual(["**/*.ts", "src/**"]);
    expect(rules[0]!.scope?.description).toBe("TypeScript rules");
  });

  test("array globs (flow and block YAML lists) map to glob mode", () => {
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "a.mdc"),
      "---\nglobs: [\"src/**\"]\n---\nFlow array rule.\n",
    );
    writeFileSync(
      join(dir, ".cursor", "rules", "b.mdc"),
      "---\nglobs:\n  - lib/**\n  - \"**/*.test.ts\"\n---\nBlock list rule.\n",
    );
    const rules = convertCursor(dir);
    const a = rules.find((r) => r.sourceFile === ".cursor/rules/a.mdc")!;
    const b = rules.find((r) => r.sourceFile === ".cursor/rules/b.mdc")!;
    expect(a.scope?.mode).toBe("glob");
    expect(a.scope?.globs).toEqual(["src/**"]);
    expect(b.scope?.mode).toBe("glob");
    expect(b.scope?.globs).toEqual(["lib/**", "**/*.test.ts"]);
  });

  test("returns no rules when no cursor files exist", () => {
    expect(detectCursor(dir)).toEqual([]);
    expect(convertCursor(dir)).toEqual([]);
  });
});
