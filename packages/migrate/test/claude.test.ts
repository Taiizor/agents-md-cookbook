import { test, expect, describe, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { detectClaude, convertClaude } from "../src/converters/claude";
import { convert } from "../src/orchestrator";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "claude-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("claude converter", () => {
  test("root CLAUDE.md becomes an always-on rule", () => {
    writeFileSync(join(dir, "CLAUDE.md"), "# Project\n\nRun bun test before commits.\n");
    expect(detectClaude(dir)).toContain("CLAUDE.md");
    const rules = convertClaude(dir);
    const root = rules.find((r) => r.sourceFile === "CLAUDE.md")!;
    expect(root.scope?.mode).toBe("always");
    expect(root.body).toContain("Run bun test before commits.");
  });

  test("resolves @path imports by inlining the referenced file", () => {
    writeFileSync(join(dir, "CLAUDE.md"), "Style rules:\n\n@docs/style.md\n");
    mkdirSync(join(dir, "docs"), { recursive: true });
    writeFileSync(join(dir, "docs", "style.md"), "Use tabs, not spaces.\n");
    const rules = convertClaude(dir);
    const root = rules.find((r) => r.sourceFile === "CLAUDE.md")!;
    expect(root.body).toContain("Use tabs, not spaces.");
    expect(root.body).not.toContain("@docs/style.md");
  });

  test("does not resolve @path references inside fenced code blocks", () => {
    writeFileSync(
      join(dir, "CLAUDE.md"),
      "Example:\n\n```\n@docs/style.md\n```\n",
    );
    mkdirSync(join(dir, "docs"), { recursive: true });
    writeFileSync(join(dir, "docs", "style.md"), "SHOULD NOT APPEAR.\n");
    const rules = convertClaude(dir);
    const root = rules.find((r) => r.sourceFile === "CLAUDE.md")!;
    expect(root.body).toContain("@docs/style.md");
    expect(root.body).not.toContain("SHOULD NOT APPEAR.");
  });

  test("subdir CLAUDE.md becomes a glob-scoped rule for nesting", () => {
    mkdirSync(join(dir, "frontend"), { recursive: true });
    writeFileSync(join(dir, "frontend", "CLAUDE.md"), "Use React function components.\n");
    const rules = convertClaude(dir);
    const sub = rules.find((r) => r.sourceFile === "frontend/CLAUDE.md")!;
    expect(sub.scope?.mode).toBe("glob");
    expect(sub.scope?.globs).toEqual(["frontend/**"]);
  });

  test("concatenates .claude/rules/* files", () => {
    mkdirSync(join(dir, ".claude", "rules"), { recursive: true });
    writeFileSync(join(dir, ".claude", "rules", "a.md"), "Rule A.\n");
    writeFileSync(join(dir, ".claude", "rules", "b.md"), "Rule B.\n");
    const rules = convertClaude(dir);
    const bodies = rules.map((r) => r.body).join("\n");
    expect(bodies).toContain("Rule A.");
    expect(bodies).toContain("Rule B.");
  });

  test(".claude/rules frontmatter is stripped and paths become the glob scope", () => {
    mkdirSync(join(dir, ".claude", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".claude", "rules", "api.md"),
      "---\npaths:\n  - \"src/api/**\"\n---\nValidate every request.\n",
    );
    writeFileSync(
      join(dir, ".claude", "rules", "tests.md"),
      "---\npaths: **/*.test.ts\n---\nUse bun:test.\n",
    );
    const rules = convertClaude(dir);
    const api = rules.find((r) => r.sourceFile === ".claude/rules/api.md")!;
    expect(api.body).toBe("Validate every request.");
    expect(api.scope?.mode).toBe("glob");
    expect(api.scope?.globs).toEqual(["src/api/**"]);
    const tests = rules.find((r) => r.sourceFile === ".claude/rules/tests.md")!;
    expect(tests.body).toBe("Use bun:test.");
    expect(tests.scope?.globs).toEqual(["**/*.test.ts"]);

    const result = convert({ root: dir, nested: true, dropManual: false });
    expect(result.rootAgentsMd).not.toContain("paths:");
    expect(result.nestedFiles.some((f) => f.path === "src/api/AGENTS.md")).toBe(true);
  });

  test(".claude/rules is scanned recursively", () => {
    mkdirSync(join(dir, ".claude", "rules", "sub"), { recursive: true });
    writeFileSync(join(dir, ".claude", "rules", "top.md"), "Top rule.\n");
    writeFileSync(join(dir, ".claude", "rules", "sub", "deep.md"), "Deep rule.\n");
    expect(detectClaude(dir)).toContain(".claude/rules/sub/deep.md");
    const bodies = convertClaude(dir).map((r) => r.body).join("\n");
    expect(bodies).toContain("Top rule.");
    expect(bodies).toContain("Deep rule.");
  });

  test(".claude/CLAUDE.md is project memory and becomes a root always-on rule", () => {
    mkdirSync(join(dir, ".claude"), { recursive: true });
    writeFileSync(join(dir, ".claude", "CLAUDE.md"), "Project memory rule.\n");
    expect(detectClaude(dir)).toContain(".claude/CLAUDE.md");
    const rule = convertClaude(dir).find((r) => r.sourceFile === ".claude/CLAUDE.md")!;
    expect(rule.scope?.mode).toBe("always");

    const result = convert({ root: dir, nested: true, dropManual: false });
    expect(result.rootAgentsMd).toContain("Project memory rule.");
    expect(result.nestedFiles).toHaveLength(0);
  });

  test("skips heavy and generated directories when scanning for CLAUDE.md", () => {
    writeFileSync(join(dir, "CLAUDE.md"), "Root rule.\n");
    for (const d of ["node_modules/pkg", ".git", "dist", "build", "target", ".venv", ".claude/worktrees/wt"]) {
      mkdirSync(join(dir, d), { recursive: true });
      writeFileSync(join(dir, d, "CLAUDE.md"), "SHOULD NOT BE FOUND.\n");
    }
    expect(detectClaude(dir)).toEqual(["CLAUDE.md"]);
    expect(convertClaude(dir).map((r) => r.body).join("\n")).not.toContain("SHOULD NOT BE FOUND.");
  });

  test("a broken symlink in the tree does not crash detection or conversion", () => {
    writeFileSync(join(dir, "CLAUDE.md"), "Root rule.\n");
    mkdirSync(join(dir, "pkg"), { recursive: true });
    let linked = true;
    try {
      symlinkSync(join(dir, "missing-target"), join(dir, "pkg", "dangling"), "junction");
    } catch {
      linked = false;
    }
    if (!linked) return; // Symlinks unavailable on this machine.
    expect(() => detectClaude(dir)).not.toThrow();
    expect(convertClaude(dir).map((r) => r.body).join("\n")).toContain("Root rule.");
  });

  test("excludes CLAUDE.local.md (personal file)", () => {
    writeFileSync(join(dir, "CLAUDE.md"), "Shared rules.\n");
    writeFileSync(join(dir, "CLAUDE.local.md"), "MY SECRET LOCAL RULE.\n");
    expect(detectClaude(dir)).not.toContain("CLAUDE.local.md");
    const rules = convertClaude(dir);
    expect(rules.map((r) => r.body).join("\n")).not.toContain("MY SECRET LOCAL RULE.");
  });
});
