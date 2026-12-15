import { test, expect, describe } from "bun:test";
import { formatText, formatJson, formatLoadText } from "../src/report.ts";
import type { LintResult } from "../src/types.ts";

const RESULTS: LintResult[] = [
  {
    file: "AGENTS.md",
    score: 72,
    grade: "C",
    findings: [
      { ruleId: "XP-007", severity: "error", message: "too big", line: 1 },
      { ruleId: "AMC-CMD", severity: "warn", message: "no commands" },
    ],
  },
];

describe("formatText", () => {
  test("includes file, findings, severities, and score line", () => {
    const out = formatText(RESULTS);
    expect(out).toContain("AGENTS.md");
    expect(out).toContain("error");
    expect(out).toContain("XP-007");
    expect(out).toContain("too big");
    expect(out).toContain("warn");
    expect(out).toContain("AMC-CMD");
    expect(out).toContain("72");
    expect(out).toContain("C");
  });

  test("shows a clean message when there are no findings", () => {
    const clean = formatText([
      { file: "AGENTS.md", score: 100, grade: "A", findings: [] },
    ]);
    expect(clean).toContain("0 problems");
  });

  test("renders line:column when present", () => {
    const out = formatText([
      {
        file: "AGENTS.md",
        score: 90,
        grade: "A",
        findings: [
          { ruleId: "AMC-SECRET", severity: "error", message: "x", line: 4, column: 2 },
        ],
      },
    ]);
    expect(out).toContain("4:2");
  });

  test("keeps messages aligned when a rule id is longer than 15 chars", () => {
    const out = formatText([
      {
        file: "AGENTS.md",
        score: 90,
        grade: "A",
        findings: [
          { ruleId: "XP-007", severity: "error", message: "first", line: 1 },
          { ruleId: "AMC-CLAUDE-SHADOW", severity: "warn", message: "second", line: 1 },
        ],
      },
    ]);
    const lines = out.split("\n");
    const first = lines.find((l) => l.includes("first"))!;
    const second = lines.find((l) => l.includes("second"))!;
    expect(first.indexOf("first")).toBe(second.indexOf("second"));
  });
});

describe("formatLoadText", () => {
  test("prints a header, aligned tool rows and fix lines", () => {
    const out = formatLoadText("./AGENTS.md", {
      rel: "AGENTS.md",
      tools: [
        { tool: "Claude Code", status: "SHADOWED", detail: "shadowed", fix: "add the import" },
        { tool: "OpenAI Codex", status: "LOADED", detail: "chain of 1 file" },
      ],
    });
    const lines = out.split("\n").filter((l) => l !== "");
    expect(lines[0]).toBe(
      "Load check for AGENTS.md (tool behavior verified 2026-12-15, see COMPATIBILITY.md)",
    );
    expect(lines[1]).toBe("  Claude Code   SHADOWED    shadowed");
    expect(lines[2]).toBe("                            fix: add the import");
    expect(lines[3]).toBe("  OpenAI Codex  LOADED      chain of 1 file");
  });

  test("explains a skipped file", () => {
    const out = formatLoadText("notes/NOTES.md", {
      rel: "notes/NOTES.md",
      tools: [],
      skipped: "tools look for a file named exactly AGENTS.md",
    });
    expect(out).toContain("skipped: tools look for a file named exactly AGENTS.md");
  });
});

describe("formatJson", () => {
  test("emits valid parseable JSON with summary", () => {
    const out = formatJson(RESULTS);
    const parsed = JSON.parse(out);
    expect(parsed.results[0].file).toBe("AGENTS.md");
    expect(parsed.summary.errors).toBe(1);
    expect(parsed.summary.warnings).toBe(1);
    expect(parsed.summary.files).toBe(1);
  });
});
