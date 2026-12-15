#!/usr/bin/env node
import {
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  realpathSync,
  type Dirent,
} from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { lint } from "./index.ts";
import { applyFixes } from "./fix.ts";
import { runAgnix } from "./engine-agnix.ts";
import { formatText, formatJson, formatLoadText, summarize } from "./report.ts";
import { explainLoad, type LoadReport } from "./load-model.ts";
import type { LintResult } from "./types.ts";

interface ParsedArgs {
  files: string[];
  fix: boolean;
  format: "text" | "json";
  maxWarnings: number | null;
  strict: boolean;
  quiet: boolean;
  root: string | null;
  help: boolean;
  engine: "builtin" | "agnix";
  explainLoad: boolean;
  /** Invalid-argument message; run() prints it and exits 2. */
  error: string | null;
}

const HELP = `agents-md-lint — lint your AGENTS.md

Usage:
  agents-md-lint [files-or-globs...] [options]

Options:
  --fix                 Apply safe high-confidence autofixes in place.
  --format <text|json>  Output format (default: text).
  --max-warnings <n>    Fail if warnings exceed n (a non-negative integer).
  --strict              Treat warnings as errors for the exit code.
  --quiet               Hide info-level findings.
  --root <path>         Repo root; enables repo-context rules (paths, scripts,
                        Claude Code / Zed / Codex load checks).
  --engine <builtin|agnix>  Also merge findings from the agnix binary if installed.
  --explain-load        Report which tools load each file (repo: --root or the
                        current directory). Does not affect the exit code.
  --help                Show this help.

Default file: ./AGENTS.md
Exit codes: 0 = clean, 1 = errors / over --max-warnings / warnings under --strict /
            a named file not found, 2 = invalid arguments.
`;

export function parseArgs(argv: string[]): ParsedArgs {
  const parsed: ParsedArgs = {
    files: [],
    fix: false,
    format: "text",
    maxWarnings: null,
    strict: false,
    quiet: false,
    root: null,
    help: false,
    engine: "builtin",
    explainLoad: false,
    error: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    switch (arg) {
      case "--fix":
        parsed.fix = true;
        break;
      case "--strict":
        parsed.strict = true;
        break;
      case "--quiet":
        parsed.quiet = true;
        break;
      case "--explain-load":
        parsed.explainLoad = true;
        break;
      case "--help":
      case "-h":
        parsed.help = true;
        break;
      case "--format":
        parsed.format = argv[++i] === "json" ? "json" : "text";
        break;
      case "--max-warnings": {
        const value = argv[++i];
        if (value === undefined || !/^\d+$/.test(value)) {
          parsed.error = `--max-warnings requires a non-negative integer (got ${value === undefined ? "no value" : JSON.stringify(value)}).`;
        } else {
          parsed.maxWarnings = Number(value);
        }
        break;
      }
      case "--root":
        parsed.root = argv[++i] ?? null;
        break;
      case "--engine":
        parsed.engine = argv[++i] === "agnix" ? "agnix" : "builtin";
        break;
      default:
        if (!arg.startsWith("--")) parsed.files.push(arg);
        break;
    }
  }
  if (parsed.files.length === 0) parsed.files.push("./AGENTS.md");
  return parsed;
}

/** Split `s` on commas that are not nested inside braces. */
function splitTopLevelCommas(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "{") depth++;
    else if (c === "}" && depth > 0) depth--;
    else if (c === "," && depth === 0) {
      parts.push(s.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(s.slice(start));
  return parts;
}

/**
 * Expand brace alternatives, e.g. "{AGENTS.md,pkg/a/AGENTS.md}" into one
 * pattern per alternative (nested braces allowed). Braces without a comma
 * are left as literal text.
 */
function expandBraces(pattern: string): string[] {
  let depth = 0;
  let open = -1;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === "{") {
      if (depth === 0) open = i;
      depth++;
    } else if (c === "}" && depth > 0) {
      depth--;
      if (depth !== 0) continue;
      const alternatives = splitTopLevelCommas(pattern.slice(open + 1, i));
      if (alternatives.length < 2) continue;
      const head = pattern.slice(0, open);
      const tail = pattern.slice(i + 1);
      return alternatives.flatMap((alt) => expandBraces(head + alt + tail));
    }
  }
  return [pattern];
}

/** Translate a glob pattern into a RegExp (supports *, ?, **, character classes). */
function globToRegExp(pattern: string): RegExp {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        i++;
        if (pattern[i + 1] === "/") {
          // **/ matches zero or more whole directories
          re += "(?:.*/)?";
          i++;
        } else {
          // ** matches across path separators
          re += ".*";
        }
      } else {
        re += "[^/]*";
      }
    } else if (c === "?") {
      re += "[^/]";
    } else if (c === "[") {
      let j = i + 1;
      let cls = "[";
      if (pattern[j] === "!") {
        cls += "^";
        j++;
      }
      while (j < pattern.length && pattern[j] !== "]") {
        cls += pattern[j];
        j++;
      }
      cls += "]";
      re += cls;
      i = j;
    } else if (/[.+^${}()|\\]/.test(c)) {
      re += "\\" + c;
    } else {
      re += c;
    }
  }
  return new RegExp("^" + re + "$");
}

/**
 * Recursively collect files under `dir`, returning POSIX-style relative
 * paths. `depth` limits how many directory levels below `dir` are read.
 */
function walk(dir: string, base: string, acc: string[], depth = Infinity): void {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const abs = join(dir, entry.name);
    const rel = base === "" ? entry.name : `${base}/${entry.name}`;
    if (entry.isDirectory()) {
      if (depth > 1) walk(abs, rel, acc, depth - 1);
    } else if (entry.isFile()) {
      acc.push(rel);
    }
  }
}

const GLOB_CHARS = /[*?[\]]/;

/**
 * Match one (brace-free) glob. The walk starts at the pattern's static
 * leading directory, so relative ("pkg/*.md"), parent-relative ("../x/*.md")
 * and absolute ("/repo/docs/*.md", "C:/repo/*.md") patterns all work.
 */
function matchGlob(pattern: string): string[] {
  const segments = pattern.split(sep).join("/").replace(/^\.\//, "").split("/");
  const firstGlob = segments.findIndex((s) => GLOB_CHARS.test(s));
  let base = segments.slice(0, firstGlob).join("/");
  if (firstGlob > 0 && base === "") base = "/"; // filesystem root
  else if (/^[A-Za-z]:$/.test(base)) base += "/"; // Windows drive root
  const rest = segments.slice(firstGlob);
  const files: string[] = [];
  walk(base === "" ? "." : base, "", files, rest.some((s) => s.includes("**")) ? Infinity : rest.length);
  const matcher = globToRegExp(rest.join("/"));
  const prefix = base === "" || base.endsWith("/") ? base : `${base}/`;
  return files.filter((f) => matcher.test(f)).map((f) => prefix + f);
}

/**
 * Resolve CLI file arguments. Plain paths must exist (reported in
 * `missing` otherwise); globs and brace patterns match zero or more files.
 */
function expandGlobs(patterns: string[]): { files: string[]; missing: string[] } {
  const out = new Set<string>();
  const missing: string[] = [];
  for (const pattern of patterns) {
    const expanded = expandBraces(pattern);
    for (const p of expanded) {
      if (GLOB_CHARS.test(p)) {
        for (const file of matchGlob(p)) out.add(file);
      } else if (existsSync(p)) {
        out.add(p);
      } else if (expanded.length === 1) {
        missing.push(p);
      }
    }
  }
  return { files: [...out], missing };
}

export interface RunIO {
  /** Sink for output lines (defaults to console.log). */
  write?: (line: string) => void;
  /** Sink for error lines such as invalid arguments (defaults to console.error). */
  error?: (line: string) => void;
}

/** Programmatic CLI entry. Returns the process exit code. */
export async function run(argv: string[], io: RunIO = {}): Promise<number> {
  const write = io.write ?? ((s: string) => console.log(s));
  const error = io.error ?? ((s: string) => console.error(s));
  const args = parseArgs(argv);

  if (args.help) {
    write(HELP);
    return 0;
  }

  if (args.error !== null) {
    error(`Error: ${args.error}`);
    error("Run agents-md-lint --help for usage.");
    return 2;
  }

  const { files, missing } = expandGlobs(args.files);
  if (files.length === 0) {
    write(`No files matched: ${args.files.join(", ")}`);
    return 1;
  }
  for (const file of missing) error(`File not found: ${file}`);

  const results: LintResult[] = [];
  const loadReports: LoadReport[] = [];
  for (const file of files) {
    let content = readFileSync(file, "utf8");
    if (args.fix) {
      const fixed = applyFixes(content);
      if (fixed.changed) {
        writeFileSync(file, fixed.content, "utf8");
        content = fixed.content;
        write(`Fixed ${file}: ${fixed.applied.join(", ")}`);
      }
    }
    const result = lint(content, {
      filename: file,
      ...(args.root !== null ? { root: args.root } : {}),
    });
    if (args.engine === "agnix") {
      const agnixFindings = runAgnix(file);
      const seen = new Set(
        result.findings.map((f) => `${f.ruleId}:${f.line ?? 0}:${f.message}`),
      );
      for (const f of agnixFindings) {
        const key = `${f.ruleId}:${f.line ?? 0}:${f.message}`;
        if (!seen.has(key)) result.findings.push(f);
      }
      result.findings.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
    }
    if (args.quiet) {
      result.findings = result.findings.filter((f) => f.severity !== "info");
    }
    if (args.explainLoad) {
      const report = explainLoad(
        file,
        args.root ?? process.cwd(),
        Buffer.byteLength(content, "utf8"),
      );
      result.load = report.tools;
      loadReports.push(report);
    }
    results.push(result);
  }

  if (args.format === "json") {
    write(formatJson(results));
  } else {
    write(formatText(results));
    loadReports.forEach((report, i) => write(formatLoadText(results[i]!.file, report)));
  }

  const summary = summarize(results);
  if (missing.length > 0) return 1;
  if (summary.errors > 0) return 1;
  if (args.strict && summary.warnings > 0) return 1;
  if (args.maxWarnings !== null && summary.warnings > args.maxWarnings) {
    return 1;
  }
  return 0;
}

// Direct-execution entry (node dist/cli.js ..., npx, node_modules/.bin).
// Package managers expose the bin as a symlink (node_modules/.bin/agents-md-lint
// -> ../agents-md-lint/dist/cli.js). Node resolves the main module through that
// link, so import.meta.url is the real path while process.argv[1] is the link.
// Comparing the raw strings made every symlinked invocation exit 0 without
// linting anything; compare the resolved real paths of both instead.
export function isMainModule(
  entry: string | undefined = process.argv[1],
  moduleUrl: string = import.meta.url,
): boolean {
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  run(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
