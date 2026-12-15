import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SourceFormat,
  type ConversionResult,
  type ConvertOptions,
  type DetectedSource,
  type ParsedRule,
} from "./types";
import { rulesToMarkdown } from "./rules";
import { detectCursor, convertCursor } from "./converters/cursor";
import { detectClaude, convertClaude } from "./converters/claude";
import { detectWindsurf, convertWindsurf } from "./converters/windsurf";
import { detectCopilot, convertCopilot } from "./converters/copilot";
import { detectCline, convertCline } from "./converters/cline";
import { detectAider, convertAider } from "./converters/aider";
import { detectGemini, convertGemini } from "./converters/gemini";
import { mergeSections } from "./merge";

interface FormatHandler {
  format: SourceFormat;
  detect: (root: string) => string[];
  /** Converters may push source-level warnings (e.g. skipped paths) into `warnings`. */
  convert: (root: string, warnings: string[]) => ParsedRule[];
}

const HANDLERS: FormatHandler[] = [
  { format: SourceFormat.Cursor, detect: detectCursor, convert: convertCursor },
  { format: SourceFormat.Claude, detect: detectClaude, convert: convertClaude },
  { format: SourceFormat.Windsurf, detect: detectWindsurf, convert: convertWindsurf },
  { format: SourceFormat.Copilot, detect: detectCopilot, convert: convertCopilot },
  { format: SourceFormat.Cline, detect: detectCline, convert: convertCline },
  { format: SourceFormat.Aider, detect: detectAider, convert: convertAider },
  { format: SourceFormat.Gemini, detect: detectGemini, convert: convertGemini },
];

/**
 * Merge freshly generated markdown into the file at `absPath` when it already
 * exists (appending only unseen sections, so re-runs are idempotent);
 * otherwise return `generated` unchanged.
 */
function mergeWithExisting(absPath: string, generated: string, body: string): string {
  if (!existsSync(absPath)) return generated;
  return mergeSections(readFileSync(absPath, "utf8"), body);
}

/** Drop the generated leading "# AGENTS.md" title, leaving only the rule blocks to merge. */
function stripTitle(content: string): string {
  return content.replace(/^# AGENTS\.md\n+/, "");
}

/** Scan a directory and report which known formats are present. */
export function detect(root: string): DetectedSource[] {
  if (!existsSync(root)) return [];
  const out: DetectedSource[] = [];
  for (const h of HANDLERS) {
    const files = h.detect(root);
    if (files.length > 0) out.push({ format: h.format, files });
  }
  return out;
}

/** Convert all matching sources in `root` into a ConversionResult (non-idempotent core). */
export function convert(options: ConvertOptions): ConversionResult {
  const { root, only, nested = true, dropManual = false } = options;
  const allow = only && only.length > 0 ? new Set(only) : null;

  const rules: ParsedRule[] = [];
  const sourceWarnings: string[] = [];
  for (const h of HANDLERS) {
    if (allow && !allow.has(h.format)) continue;
    rules.push(...h.convert(root, sourceWarnings));
  }

  const rendered = rulesToMarkdown(rules, { nested, dropManual });
  const { rootBody } = rendered;
  const warnings = [...sourceWarnings, ...rendered.warnings];

  const generated =
    rootBody.trim() === "" ? "# AGENTS.md\n" : `# AGENTS.md\n\n${rootBody.trim()}\n`;

  const outName = options.out ?? "AGENTS.md";
  const rootAgentsMd = mergeWithExisting(
    join(root, outName),
    generated,
    rootBody.trim() === "" ? "" : `${rootBody.trim()}\n`,
  );

  // Nested files get the same treatment as the root: never clobber an existing
  // AGENTS.md, merge the generated rule blocks into it instead.
  const nestedFiles = rendered.nestedFiles.map((f) => ({
    path: f.path,
    content: mergeWithExisting(join(root, f.path), f.content, stripTitle(f.content)),
  }));

  return { rootAgentsMd, nestedFiles, warnings };
}
