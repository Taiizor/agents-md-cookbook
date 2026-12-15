import { existsSync, readFileSync, readdirSync, statSync, type Dirent } from "node:fs";
import { join, dirname, relative, isAbsolute, resolve } from "node:path";
import { homedir } from "node:os";

/** Dependency, VCS and build-output directories never scanned for rule files. */
export const SKIP_DIRS: ReadonlySet<string> = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "target",
  ".venv",
]);

/** True when `target` resolves to a path strictly inside `root`. */
export function isInsideRoot(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

/** List a directory, or [] when it cannot be read. */
function readEntries(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** True for a regular file, or a symlink that resolves to one (broken links => false). */
function isFileEntry(dir: string, entry: Dirent): boolean {
  if (entry.isFile()) return true;
  if (!entry.isSymbolicLink()) return false;
  try {
    return statSync(join(dir, entry.name)).isFile();
  } catch {
    return false;
  }
}

export interface FindOptions {
  /** Extra directory names not to enter (in addition to SKIP_DIRS). */
  skipDirs?: string[];
  /**
   * A tool config directory (e.g. ".claude") that is never walked; only a
   * `fileName` directly inside it is collected. The one in the user's home
   * directory (global, personal config) is always ignored.
   */
  configDir?: string;
}

/**
 * Recursively find files named `fileName` under `root`, as sorted POSIX paths
 * relative to root. Unreadable directories and broken symlinks are skipped, and
 * symlinked directories are not followed (no cycles, no escaping the root).
 */
export function findFilesNamed(root: string, fileName: string, options: FindOptions = {}): string[] {
  const skip = new Set([...SKIP_DIRS, ...(options.skipDirs ?? [])]);
  const homeConfig = options.configDir ? resolve(homedir(), options.configDir) : null;
  const out: string[] = [];

  const walk = (dir: string, rel: string): void => {
    for (const entry of readEntries(dir)) {
      const childRel = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        if (skip.has(entry.name)) continue;
        if (entry.name === options.configDir) {
          const configPath = join(dir, entry.name);
          if (resolve(configPath) === homeConfig) continue;
          const inner = readEntries(configPath).find((e) => e.name === fileName);
          if (inner && isFileEntry(configPath, inner)) out.push(`${childRel}/${fileName}`);
          continue;
        }
        walk(join(dir, entry.name), childRel);
      } else if (entry.name === fileName && isFileEntry(dir, entry)) {
        out.push(childRel);
      }
    }
  };

  if (existsSync(root)) walk(root, "");
  return out.sort();
}

/**
 * Recursively list files under `relDir` (relative to `root`) whose names end
 * with one of `exts`, as sorted POSIX paths relative to root.
 */
export function listFilesRecursive(root: string, relDir: string, exts: string[]): string[] {
  const out: string[] = [];
  const walk = (dir: string, rel: string): void => {
    for (const entry of readEntries(dir)) {
      const childRel = `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(join(dir, entry.name), childRel);
      } else if (exts.some((e) => entry.name.endsWith(e)) && isFileEntry(dir, entry)) {
        out.push(childRel);
      }
    }
  };
  walk(join(root, relDir), relDir);
  return out.sort();
}

/**
 * Inline `@path` imports relative to `importerAbs`, up to `depth` levels,
 * skipping any `@` reference that occurs inside a fenced code block.
 * Shared by CLAUDE.md and GEMINI.md, which both support `@file` imports.
 */
export function resolveImports(
  text: string,
  importerAbs: string,
  root: string,
  depth: number,
  seen: Set<string>,
): string {
  if (depth <= 0) return text;
  const lines = text.split("\n");
  const out: string[] = [];
  let inFence = false;

  for (const line of lines) {
    if (/^(```|~~~)/.test(line.trim())) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    const m = !inFence ? /^\s*@([^\s`]+)\s*$/.exec(line) : null;
    if (m) {
      const target = join(dirname(importerAbs), m[1]!);
      const key = target.toLowerCase();
      // Stay within the repo root: never inline a file resolved outside it
      // (e.g. `@../../../etc/passwd` or an absolute path from a hostile file).
      if (isInsideRoot(root, target) && existsSync(target) && statSync(target).isFile() && !seen.has(key)) {
        seen.add(key);
        const imported = readFileSync(target, "utf8");
        out.push(resolveImports(imported, target, root, depth - 1, seen).trimEnd());
        continue;
      }
    }
    out.push(line);
  }
  return out.join("\n");
}
