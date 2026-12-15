import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseFrontmatter } from "../frontmatter";
import { normalizeGlobs } from "../glob";
import { findFilesNamed, listFilesRecursive, resolveImports } from "../memory";
import { SourceFormat, type ParsedRule, type Scope } from "../types";

/**
 * Find all CLAUDE.md files (excluding CLAUDE.local.md), relative to root.
 * `.claude/` itself is not walked (settings, skills, worktrees); only the
 * project-memory file `.claude/CLAUDE.md` inside it is collected.
 */
function findClaudeFiles(root: string): string[] {
  return findFilesNamed(root, "CLAUDE.md", { configDir: ".claude" });
}

/** List .claude/rules/** files (md/txt) relative to root, sorted. */
function findClaudeRules(root: string): string[] {
  return listFilesRecursive(root, ".claude/rules", [".md", ".txt"]);
}

/** Return claude source files (relative to root), excluding personal files. */
export function detectClaude(root: string): string[] {
  return [...findClaudeFiles(root), ...findClaudeRules(root)];
}

/** Convert all Claude Code sources in `root` into ParsedRules. */
export function convertClaude(root: string): ParsedRule[] {
  const rules: ParsedRule[] = [];

  for (const rel of findClaudeFiles(root)) {
    const abs = join(root, rel);
    const raw = readFileSync(abs, "utf8");
    const resolved = resolveImports(raw, abs, root, 5, new Set([abs.toLowerCase()])).trim();
    if (resolved === "") continue;

    // `<dir>/.claude/CLAUDE.md` is project memory for `<dir>`, same as `<dir>/CLAUDE.md`.
    let dir = posix.dirname(rel);
    if (posix.basename(dir) === ".claude") dir = posix.dirname(dir);
    if (dir === "." || dir === "") {
      rules.push({
        body: resolved,
        scope: { mode: "always" },
        sourceFile: rel,
        format: SourceFormat.Claude,
      });
    } else {
      // Subdir CLAUDE.md => nest under that directory.
      rules.push({
        body: resolved,
        scope: { mode: "glob", globs: [`${dir}/**`] },
        sourceFile: rel,
        format: SourceFormat.Claude,
      });
    }
  }

  for (const rel of findClaudeRules(root)) {
    const { data, body } = parseFrontmatter(readFileSync(join(root, rel), "utf8"));
    const trimmed = body.trim();
    if (trimmed === "") continue;

    // `paths:` scopes a rule to matching files, like Copilot `applyTo` / Cursor `globs`.
    const paths = normalizeGlobs(data.paths);
    const description = typeof data.description === "string" ? data.description : undefined;
    const scope: Scope =
      paths.length > 0 ? { mode: "glob", globs: paths, description } : { mode: "always", description };

    rules.push({ body: trimmed, scope, sourceFile: rel, format: SourceFormat.Claude });
  }

  return rules;
}
