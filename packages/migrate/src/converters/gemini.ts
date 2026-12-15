import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { findFilesNamed, resolveImports } from "../memory";
import { SourceFormat, type ParsedRule } from "../types";

/**
 * Find all GEMINI.md files relative to root. `.gemini/` (settings, commands,
 * extensions) is never walked, so the global `~/.gemini/GEMINI.md` is never read.
 */
export function detectGemini(root: string): string[] {
  return findFilesNamed(root, "GEMINI.md", { skipDirs: [".gemini"] });
}

/** Convert Gemini CLI context files (GEMINI.md, root + subdirs) into ParsedRules. */
export function convertGemini(root: string): ParsedRule[] {
  const rules: ParsedRule[] = [];

  for (const rel of detectGemini(root)) {
    const abs = join(root, rel);
    const raw = readFileSync(abs, "utf8");
    const resolved = resolveImports(raw, abs, root, 5, new Set([abs.toLowerCase()])).trim();
    if (resolved === "") continue;

    const dir = posix.dirname(rel);
    rules.push({
      body: resolved,
      // Root GEMINI.md is always-on; a subdir GEMINI.md nests under that directory.
      scope: dir === "." ? { mode: "always" } : { mode: "glob", globs: [`${dir}/**`] },
      sourceFile: rel,
      format: SourceFormat.Gemini,
    });
  }

  return rules;
}
