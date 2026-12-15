import type { Rule, Finding } from "../types.ts";

/**
 * Exact filenames tools auto-load: AGENTS.md (the spec), AGENTS.override.md
 * (Codex, takes precedence over AGENTS.md in the same directory) and
 * AGENTS.local.md (Devin Desktop, personal rules).
 */
const ACCEPTED_FILENAMES = [
  "AGENTS.md",
  "AGENTS.override.md",
  "AGENTS.local.md",
] as const;

/** Extract the basename from a path using either separator. */
function basename(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts[parts.length - 1] ?? p;
}

/**
 * AMC-FILENAME: the file must be named exactly "AGENTS.md"
 * (uppercase AGENTS, lowercase .md), or one of the exact tool-specific
 * variants "AGENTS.override.md" / "AGENTS.local.md".
 */
export const filenameRule: Rule = {
  id: "AMC-FILENAME",
  severity: "error",
  description:
    'File must be named exactly "AGENTS.md" (or "AGENTS.override.md" / "AGENTS.local.md").',
  check(doc): Finding[] {
    const name = basename(doc.filename);
    if ((ACCEPTED_FILENAMES as readonly string[]).includes(name)) return [];
    return [
      {
        ruleId: "AMC-FILENAME",
        severity: "error",
        message: `Filename must be exactly "AGENTS.md" (got "${name}"). Tools only auto-load the exact casing; "AGENTS.override.md" (Codex) and "AGENTS.local.md" (Devin Desktop) are also accepted.`,
        line: 1,
        fix: 'Rename the file to "AGENTS.md".',
      },
    ];
  },
};
