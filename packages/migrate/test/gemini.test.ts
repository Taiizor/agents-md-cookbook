import { test, expect, describe, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { detectGemini, convertGemini } from "../src/converters/gemini";
import { detect, convert } from "../src/orchestrator";
import { SourceFormat } from "../src/types";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "gemini-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("gemini converter", () => {
  test("root GEMINI.md becomes an always-on rule", () => {
    writeFileSync(join(dir, "GEMINI.md"), "# Project\n\nRun bun test before commits.\n");
    expect(detectGemini(dir)).toEqual(["GEMINI.md"]);
    const rules = convertGemini(dir);
    expect(rules).toHaveLength(1);
    expect(rules[0]!.scope?.mode).toBe("always");
    expect(rules[0]!.format).toBe(SourceFormat.Gemini);
    expect(rules[0]!.body).toContain("Run bun test before commits.");
  });

  test("subdir GEMINI.md becomes a nested AGENTS.md for that directory", () => {
    mkdirSync(join(dir, "backend"), { recursive: true });
    writeFileSync(join(dir, "backend", "GEMINI.md"), "Use dependency injection.\n");
    const rule = convertGemini(dir).find((r) => r.sourceFile === "backend/GEMINI.md")!;
    expect(rule.scope?.mode).toBe("glob");
    expect(rule.scope?.globs).toEqual(["backend/**"]);

    const result = convert({ root: dir, nested: true, dropManual: false });
    const nested = result.nestedFiles.find((f) => f.path === "backend/AGENTS.md")!;
    expect(nested.content).toContain("Use dependency injection.");
  });

  test("resolves @path imports, but not outside the repo root", () => {
    const repo = join(dir, "repo");
    mkdirSync(join(repo, "docs"), { recursive: true });
    writeFileSync(join(dir, "secret.md"), "OUTSIDE SECRET.\n");
    writeFileSync(join(repo, "docs", "style.md"), "Use tabs, not spaces.\n");
    writeFileSync(join(repo, "GEMINI.md"), "Style:\n\n@./docs/style.md\n\n@../secret.md\n");
    const body = convertGemini(repo)[0]!.body;
    expect(body).toContain("Use tabs, not spaces.");
    expect(body).not.toContain("@./docs/style.md");
    expect(body).not.toContain("OUTSIDE SECRET.");
  });

  test("ignores .gemini/ (settings, extensions) and heavy directories", () => {
    writeFileSync(join(dir, "GEMINI.md"), "Root rule.\n");
    for (const d of [".gemini", ".gemini/extensions/ext", "node_modules/pkg", "dist"]) {
      mkdirSync(join(dir, d), { recursive: true });
      writeFileSync(join(dir, d, "GEMINI.md"), "SHOULD NOT BE FOUND.\n");
    }
    expect(detectGemini(dir)).toEqual(["GEMINI.md"]);
    expect(convertGemini(dir).map((r) => r.body).join("\n")).not.toContain("SHOULD NOT BE FOUND.");
  });

  test("is detected and converted by the orchestrator", () => {
    writeFileSync(join(dir, "GEMINI.md"), "Gemini rule.\n");
    expect(detect(dir).map((d) => d.format)).toContain(SourceFormat.Gemini);
    const result = convert({ root: dir, nested: true, dropManual: false });
    expect(result.rootAgentsMd).toContain("Gemini rule.");
  });

  test("returns no rules when no GEMINI.md exists", () => {
    expect(detectGemini(dir)).toEqual([]);
    expect(convertGemini(dir)).toEqual([]);
  });
});
