import type { LintResult, Finding } from "./types.ts";
import { VERIFIED, type LoadReport } from "./load-model.ts";

function severityTag(s: Finding["severity"]): string {
  return s.padEnd(5, " ");
}

function location(f: Finding): string {
  if (f.line && f.column) return `${f.line}:${f.column}`;
  if (f.line) return `${f.line}`;
  return "-";
}

export interface ReportSummary {
  files: number;
  errors: number;
  warnings: number;
  infos: number;
}

export function summarize(results: LintResult[]): ReportSummary {
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  for (const r of results) {
    for (const f of r.findings) {
      if (f.severity === "error") errors++;
      else if (f.severity === "warn") warnings++;
      else infos++;
    }
  }
  return { files: results.length, errors, warnings, infos };
}

/** Human-readable text report. */
export function formatText(results: LintResult[]): string {
  const out: string[] = [];
  // Rule-id column: at least 15 wide, wider when an id (e.g. AMC-CLAUDE-SHADOW) needs it.
  const idWidth = Math.max(15, ...results.flatMap((r) => r.findings.map((f) => f.ruleId.length)));
  for (const r of results) {
    out.push(`\n${r.file}  [score ${r.score}/100, grade ${r.grade}]`);
    if (r.findings.length === 0) {
      out.push("  0 problems");
      continue;
    }
    for (const f of r.findings) {
      out.push(
        `  ${location(f).padStart(6, " ")}  ${severityTag(f.severity)}  ${f.ruleId.padEnd(idWidth, " ")}  ${f.message}`,
      );
    }
  }
  const s = summarize(results);
  out.push(
    `\n${s.files} file(s): ${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} info.`,
  );
  return out.join("\n");
}

/** Machine-readable JSON report. */
export function formatJson(results: LintResult[]): string {
  return JSON.stringify(
    { results, summary: summarize(results) },
    null,
    2,
  );
}

/** Per-tool load report for one file (text format, --explain-load). */
export function formatLoadText(file: string, report: LoadReport): string {
  const out = [
    `\nLoad check for ${report.rel ?? file} (tool behavior verified ${VERIFIED}, see COMPATIBILITY.md)`,
  ];
  if (report.tools.length === 0) {
    out.push(`  skipped: ${report.skipped ?? "nothing to check"}`);
    return out.join("\n");
  }
  const toolWidth = Math.max(...report.tools.map((t) => t.tool.length)) + 2;
  const statusWidth = 12;
  for (const t of report.tools) {
    out.push(`  ${t.tool.padEnd(toolWidth)}${t.status.padEnd(statusWidth)}${t.detail}`);
    if (t.fix) out.push(`  ${" ".repeat(toolWidth + statusWidth)}fix: ${t.fix}`);
  }
  return out.join("\n");
}
