import type { Rule, Finding } from "../types.ts";

/**
 * Legacy Windsurf/Cascade limit: older docs said at most 6,000 characters
 * were read from a single rules file. Windsurf is now Devin Desktop, whose
 * current docs (https://docs.devin.ai/desktop/devin-local/customizations)
 * no longer document any limit.
 */
export const WINDSURF_FILE_CHAR_CAP = 6000;

/**
 * AGM-003: info when the file exceeds the legacy Windsurf/Cascade per-file
 * char limit. Kept (as info) for users on older Windsurf builds; the ID
 * mirrors agnix's AGM- taxonomy.
 */
export const windsurfCharsRule: Rule = {
  id: "AGM-003",
  severity: "info",
  description: `Legacy Windsurf/Cascade ${WINDSURF_FILE_CHAR_CAP}-char per-file limit (no longer documented by Devin Desktop).`,
  check(doc, config): Finding[] {
    const cap =
      (config?.maxChars as number | undefined) ?? WINDSURF_FILE_CHAR_CAP;
    if (doc.raw.length <= cap) return [];
    return [
      {
        ruleId: "AGM-003",
        severity: "info",
        message: `File is ${doc.raw.length} chars, over the legacy Windsurf/Cascade ${cap}-char per-file limit. Current Devin Desktop (formerly Windsurf) docs no longer document a limit; this only matters for older Windsurf versions.`,
        line: 1,
        fix: "If you support older Windsurf versions, trim prose or split into nested AGENTS.md files.",
      },
    ];
  },
};
