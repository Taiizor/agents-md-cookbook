/**
 * Load model: how each coding-agent tool discovers AGENTS.md files.
 *
 * All per-tool knowledge the linter uses (the AMC-CLAUDE-SHADOW,
 * AMC-ZED-SHADOW and AMC-CODEX-CHAIN rules, the XP-007 cap and the
 * --explain-load report) lives in this one module. The source of truth is
 * COMPATIBILITY.md at the root of agents-md-cookbook: when a tool changes,
 * update that file first, then this module and VERIFIED together.
 */
import { readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parse as parseYaml } from "yaml";

/** Date the behavior below was verified (COMPATIBILITY.md "Last verified"). */
export const VERIFIED = "2026-12-15";

/** Codex project_doc_max_bytes default: it stops adding instruction text here. */
export const CODEX_BYTE_CAP = 32768;

/** Antigravity truncates each rule file after this many bytes. */
export const ANTIGRAVITY_BYTE_CAP = 24000;

/**
 * Claude Code (v2.1.277+) reads AGENTS.md only while none of these exists in
 * the working directory or above; otherwise it reads CLAUDE.md only.
 */
export const CLAUDE_SHADOW_FILES = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"];

/** Zed's project-root rule files, highest priority first; only the first match is used. */
export const ZED_PRIORITY = [
  ".rules",
  ".cursorrules",
  ".windsurfrules",
  ".clinerules",
  ".github/copilot-instructions.md",
  "AGENT.md",
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
];

/** Codex candidates per directory, in priority order (at most one is read). */
const CODEX_NAMES = ["AGENTS.override.md", "AGENTS.md"];

/** File names the load check understands; anything else is skipped. */
const AGENTS_NAMES = ["AGENTS.md", "AGENTS.override.md", "AGENTS.local.md"];

export type LoadStatus = "LOADED" | "PARTIAL" | "SHADOWED" | "NOT LOADED";

/** One tool's verdict for one file. */
export interface ToolLoad {
  tool: string;
  /** LOADED; PARTIAL (loaded with a caveat); SHADOWED (another file wins); NOT LOADED. */
  status: LoadStatus;
  detail: string;
  /** One-line fix; present for every status except LOADED. */
  fix?: string;
}

/** Per-file result of explainLoad(). */
export interface LoadReport {
  /** Path relative to the repo root (POSIX), or null when the file is outside it. */
  rel: string | null;
  tools: ToolLoad[];
  /** Why no tool was checked, when tools is empty. */
  skipped?: string;
}

/** An instruction file located inside a repo. */
export interface LoadTarget {
  /** Absolute repo root. */
  root: string;
  /** Absolute path of the file. */
  file: string;
  /** Absolute directory containing the file. */
  dir: string;
  /** POSIX path relative to the root, e.g. "packages/web/AGENTS.md". */
  rel: string;
  /** Exact file name, e.g. "AGENTS.md". */
  name: string;
  /** Byte size of the content being checked (the linted text, which may not be on disk yet). */
  bytes: number;
}

function toPosix(p: string): string {
  return p.split(sep).join("/");
}

function samePath(a: string, b: string): boolean {
  return relative(a, b) === "";
}

function isWithin(root: string, p: string): boolean {
  const rel = relative(root, p);
  return rel !== "" && rel.split(sep)[0] !== ".." && !isAbsolute(rel);
}

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function fileSize(p: string): number {
  try {
    return statSync(p).size;
  } catch {
    return 0;
  }
}

function readText(p: string): string | null {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return null;
  }
}

/**
 * Locate `filename` inside `root`. A relative filename is resolved against
 * the current directory first and, when that lands outside the root, against
 * the root (so lint(content, { filename: "AGENTS.md", root }) means the root
 * file). Returns null when the file is not inside the root.
 */
export function locate(filename: string, root: string, bytes?: number): LoadTarget | null {
  const absRoot = resolve(root);
  let file = resolve(filename);
  if (!isWithin(absRoot, file) && !isAbsolute(filename)) file = resolve(absRoot, filename);
  if (!isWithin(absRoot, file)) return null;
  return {
    root: absRoot,
    file,
    dir: dirname(file),
    rel: toPosix(relative(absRoot, file)),
    name: basename(file),
    bytes: bytes ?? fileSize(file),
  };
}

function relToRoot(t: LoadTarget, p: string): string {
  return toPosix(relative(t.root, p));
}

/** True when the file is below the repo root rather than at it. */
export function isNested(t: LoadTarget): boolean {
  return !samePath(t.root, t.dir);
}

/** The file's directory relative to the root, e.g. "packages/web". */
function dirLabel(t: LoadTarget): string {
  return toPosix(relative(t.root, t.dir));
}

/** Directories from the root down to the file's directory, inclusive. */
function chainDirs(t: LoadTarget): string[] {
  const dirs = [t.root];
  let current = t.root;
  for (const part of relative(t.root, t.dir).split(sep).filter(Boolean)) {
    current = join(current, part);
    dirs.push(current);
  }
  return dirs;
}

/** True when `from` has a Claude Code `@path` import that resolves to `target`. */
function importsTarget(from: string, target: string): boolean {
  const text = readText(from);
  if (text === null) return false;
  let fence: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (marker) {
      const ch = marker[1]![0]!;
      if (fence === null) fence = ch;
      else if (fence === ch) fence = null;
      continue;
    }
    if (fence !== null) continue;
    // A bare @path (not inside `code`, not part of an e-mail address).
    for (const m of line.matchAll(/(?:^|\s)@(\S+)/g)) {
      const spec = m[1]!.replace(/[)\]}'",.;:!?]+$/, "");
      if (spec === "" || spec.startsWith("~")) continue;
      if (samePath(resolve(dirname(from), spec), target)) return true;
    }
  }
  return false;
}

/** Claude Code shadowing of an AGENTS.md by CLAUDE.md-family files on its path. */
export interface ClaudeShadow {
  /** Shadowing files from the root down to the file's directory (relative to the root). */
  files: string[];
  /** The shadowing file whose @-import loads this file, if any. */
  importer: string | null;
  /** True when a CLAUDE.local.md (personal, usually uncommitted) is among the files. */
  local: boolean;
  /** Where to add the import: the nearest committed shadowing file (else the nearest one). */
  importInto: string | null;
  /** The import line to add there, e.g. "@AGENTS.md" or "@packages/web/AGENTS.md". */
  importLine: string | null;
}

export function claudeShadow(t: LoadTarget): ClaudeShadow {
  const found: string[] = [];
  for (const dir of chainDirs(t)) {
    for (const name of CLAUDE_SHADOW_FILES) {
      const p = join(dir, name);
      if (isFile(p)) found.push(p);
    }
  }
  const importer = found.find((p) => importsTarget(p, t.file)) ?? null;
  const committed = found.filter((p) => basename(p) !== "CLAUDE.local.md");
  const pool = committed.length > 0 ? committed : found;
  const into = pool.length > 0 ? pool[pool.length - 1]! : null;
  return {
    files: found.map((p) => relToRoot(t, p)),
    importer: importer === null ? null : relToRoot(t, importer),
    local: found.length > committed.length,
    importInto: into === null ? null : relToRoot(t, into),
    importLine: into === null ? null : `@${toPosix(relative(dirname(into), t.file))}`,
  };
}

/** The two Claude Code fixes for a shadowed AGENTS.md. */
export function claudeFix(s: ClaudeShadow): string {
  return `add \`${s.importLine}\` to ${s.importInto}, or set /config -> Project instructions to \`claude-md-and-agents-md\``;
}

/** Zed rule files at the root that come before AGENTS.md, in priority order. */
export function zedShadow(t: LoadTarget): string[] {
  const earlier = ZED_PRIORITY.slice(0, ZED_PRIORITY.indexOf("AGENTS.md"));
  return earlier.filter((name) => isFile(join(t.root, name)));
}

export interface CodexChainEntry {
  /** Path relative to the root. */
  rel: string;
  bytes: number;
  /** Bytes Codex keeps under the cap (0 = dropped, < bytes = truncated). */
  kept: number;
}

export interface CodexChain {
  /** One file per directory, root first, as Codex concatenates them. */
  entries: CodexChainEntry[];
  /** Combined size of the chain. */
  total: number;
  cap: number;
  /** This file's entry, or null when Codex reads another file in its directory. */
  target: CodexChainEntry | null;
  /** An AGENTS.override.md next to this AGENTS.md that Codex reads instead. */
  override: string | null;
}

/** The Codex instruction chain from the root down to the file's directory. */
export function codexChain(t: LoadTarget, cap: number = CODEX_BYTE_CAP): CodexChain {
  const entries: CodexChainEntry[] = [];
  let remaining = cap;
  let target: CodexChainEntry | null = null;
  for (const dir of chainDirs(t)) {
    const pick = CODEX_NAMES.map((name) => join(dir, name)).find(
      (p) => samePath(p, t.file) || isFile(p),
    );
    if (pick === undefined) continue;
    const self = samePath(pick, t.file);
    const bytes = self ? t.bytes : fileSize(pick);
    const kept = Math.min(bytes, remaining);
    remaining -= kept;
    const entry = { rel: relToRoot(t, pick), bytes, kept };
    entries.push(entry);
    if (self) target = entry;
  }
  const override = join(t.dir, "AGENTS.override.md");
  return {
    entries,
    total: entries.reduce((sum, e) => sum + e.bytes, 0),
    cap,
    target,
    override: t.name === "AGENTS.md" && isFile(override) ? relToRoot(t, override) : null,
  };
}

/** Context names Gemini CLI loads, from the repo's .gemini/settings.json. */
function geminiContextNames(root: string): string[] {
  const text = readText(join(root, ".gemini", "settings.json"));
  if (text === null) return [];
  let settings: any;
  try {
    settings = JSON.parse(text);
  } catch {
    try {
      // settings.json may carry comments; drop whole-line and block comments.
      settings = JSON.parse(text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""));
    } catch {
      return [];
    }
  }
  const value = settings?.context?.fileName ?? settings?.contextFileName;
  if (typeof value === "string") return [value];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/**
 * Aider config files (.aider.conf.yml at the root or in the file's directory)
 * and the one whose `read:` lists this file, if any.
 */
function aiderConfig(t: LoadTarget): { configs: string[]; reader: string | null } {
  const dirs = isNested(t) ? [t.root, t.dir] : [t.root];
  const configs: string[] = [];
  for (const dir of dirs) {
    const conf = join(dir, ".aider.conf.yml");
    const text = readText(conf);
    if (text === null) continue;
    configs.push(relToRoot(t, conf));
    let read: unknown;
    try {
      read = (parseYaml(text) as { read?: unknown } | null)?.read;
    } catch {
      continue;
    }
    const entries = typeof read === "string" ? [read] : Array.isArray(read) ? read : [];
    if (entries.some((e) => typeof e === "string" && samePath(resolve(dir, e), t.file))) {
      return { configs, reader: relToRoot(t, conf) };
    }
  }
  return { configs, reader: null };
}

function kib(bytes: number): string {
  const k = bytes / 1024;
  return `${Number.isInteger(k) ? k : k.toFixed(1)} KiB`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

type Verdict = Omit<ToolLoad, "tool">;

const loaded = (detail: string): Verdict => ({ status: "LOADED", detail });

interface ToolModel {
  tool: string;
  /** File names the tool reads; "configured" means whatever its config lists. */
  reads: string[] | "configured";
  check(t: LoadTarget, opts: ExplainOptions): Verdict;
}

export interface ExplainOptions {
  /** Codex project_doc_max_bytes (defaults to CODEX_BYTE_CAP). */
  codexMaxBytes?: number;
}

const CODEX_FIX = "trim the AGENTS.md files on the path or raise project_doc_max_bytes in ~/.codex/config.toml";

/** Every tool the load check covers, in report order. Keep in sync with COMPATIBILITY.md. */
const TOOLS: ToolModel[] = [
  {
    tool: "Claude Code",
    reads: ["AGENTS.md"],
    check(t) {
      const s = claudeShadow(t);
      if (s.files.length === 0) {
        return loaded(
          isNested(t)
            ? `no CLAUDE.md on the path; loads when Claude reads a file in ${dirLabel(t)}`
            : "no CLAUDE.md on the path",
        );
      }
      if (s.importer !== null) return loaded(`loaded via @import in ${s.importer}`);
      return {
        status: "SHADOWED",
        detail:
          (s.files.length === 1
            ? `${s.files[0]} on the path does not @import this file`
            : `${s.files.join(", ")} on the path; none @imports this file`) +
          (s.local ? " (CLAUDE.local.md is personal, usually uncommitted)" : ""),
        fix: claudeFix(s),
      };
    },
  },
  {
    tool: "OpenAI Codex",
    reads: ["AGENTS.md", "AGENTS.override.md"],
    check(t, opts) {
      const c = codexChain(t, opts.codexMaxBytes ?? CODEX_BYTE_CAP);
      if (c.override !== null || c.target === null) {
        return {
          status: "SHADOWED",
          detail: `${c.override ?? "AGENTS.override.md"} in the same directory wins`,
          fix: "merge it into AGENTS.md or delete AGENTS.override.md",
        };
      }
      const chain = `chain of ${plural(c.entries.length, "file")}, ${kib(c.total)} of ${kib(c.cap)}`;
      const e = c.target;
      if (e.kept === 0) {
        return { status: "NOT LOADED", detail: `${chain}; the files above fill the cap first`, fix: CODEX_FIX };
      }
      if (e.kept < e.bytes) {
        return { status: "PARTIAL", detail: `truncated to ${e.kept} of ${e.bytes} bytes; ${chain}`, fix: CODEX_FIX };
      }
      return loaded(chain);
    },
  },
  {
    tool: "Copilot cloud agent",
    reads: ["AGENTS.md"],
    check: (t) =>
      loaded(isNested(t) ? `nearest AGENTS.md wins for files under ${dirLabel(t)}` : "repo-wide; a nearer nested AGENTS.md wins"),
  },
  {
    tool: "Copilot in VS Code",
    reads: ["AGENTS.md"],
    check: (t) =>
      loaded(
        isNested(t)
          ? "Copilot harness combines nested files (Local harness: chat.useNestedAgentsMdFiles)"
          : "on by default (chat.useAgentsMdFile)",
      ),
  },
  {
    tool: "Grok Build",
    reads: ["AGENTS.md"],
    check: (t) => loaded(isNested(t) ? "combined with parent files; the more specific wins" : "project root, combined with nested files"),
  },
  {
    tool: "Devin Desktop",
    reads: ["AGENTS.md", "AGENTS.local.md"],
    check: (t) =>
      loaded(isNested(t) ? `always-on rule while the agent works in ${dirLabel(t)}` : "always-on rule at the workspace root"),
  },
  {
    tool: "Zed",
    reads: ["AGENTS.md"],
    check(t) {
      if (isNested(t)) {
        return {
          status: "NOT LOADED",
          detail: "Zed only reads project-root instruction files",
          fix: "put what Zed needs in the root AGENTS.md",
        };
      }
      const earlier = zedShadow(t);
      if (earlier.length > 0) {
        return {
          status: "SHADOWED",
          detail: `Zed reads ${earlier[0]} instead (first match wins)`,
          fix: `merge ${earlier.join(", ")} into AGENTS.md and delete ${earlier.length === 1 ? "it" : "them"}`,
        };
      }
      return loaded("first match among Zed's project-root rule files");
    },
  },
  {
    tool: "Cline",
    reads: ["AGENTS.md"],
    check: (t) =>
      isNested(t)
        ? {
            status: "NOT LOADED",
            detail: "Cline reads only the project-root AGENTS.md",
            fix: "move these rules into the root AGENTS.md or a .clinerules/ file",
          }
        : loaded("project-root AGENTS.md is autoloaded"),
  },
  {
    tool: "Amp",
    reads: ["AGENTS.md"],
    check: (t) =>
      loaded(isNested(t) ? `loads when the agent reads a file in ${dirLabel(t)}` : "working directory and parents are always included"),
  },
  {
    tool: "opencode",
    reads: ["AGENTS.md"],
    check: (t) =>
      loaded(isNested(t) ? `loads nearest-first when the agent reads files in ${dirLabel(t)}` : "workspace AGENTS.md is always included"),
  },
  {
    tool: "Google Jules",
    reads: ["AGENTS.md"],
    check: (t) =>
      isNested(t)
        ? {
            status: "NOT LOADED",
            detail: "Jules reads only the repo-root AGENTS.md",
            fix: "move what Jules needs into the root AGENTS.md",
          }
        : loaded("repo-root AGENTS.md (README.md is read too)"),
  },
  {
    tool: "Antigravity",
    reads: ["AGENTS.md"],
    check(t) {
      const over = t.bytes > ANTIGRAVITY_BYTE_CAP;
      const truncated = `truncated after 24,000 bytes (file is ${t.bytes})`;
      const trim = "trim this file below 24,000 bytes";
      if (isNested(t)) {
        return {
          status: "PARTIAL",
          detail: `only when the session starts in ${dirLabel(t)} or below` + (over ? `; ${truncated}` : ""),
          fix:
            `open ${dirLabel(t)} as the workspace, or move shared rules to the root AGENTS.md` +
            (over ? `; ${trim}` : ""),
        };
      }
      if (over) return { status: "PARTIAL", detail: truncated, fix: `${trim} or split it into nested AGENTS.md files` };
      return loaded(`start folder and parents; ${t.bytes} of 24,000 bytes`);
    },
  },
  {
    tool: "Gemini CLI",
    reads: "configured",
    check: (t) =>
      geminiContextNames(t.root).includes(t.name)
        ? loaded(`.gemini/settings.json lists ${t.name} in context.fileName`)
        : {
            status: "NOT LOADED",
            detail: "reads GEMINI.md unless .gemini/settings.json lists AGENTS.md",
            fix: `add "context": { "fileName": ["${t.name}", "GEMINI.md"] } to .gemini/settings.json`,
          },
  },
  {
    tool: "Aider",
    reads: "configured",
    check(t) {
      const { configs, reader } = aiderConfig(t);
      if (reader !== null) return loaded(`listed under read: in ${reader}`);
      return {
        status: "NOT LOADED",
        detail:
          configs.length > 0
            ? `${configs.join(", ")} does not list this file under read:`
            : "Aider loads no instruction file on its own",
        fix: `add "read: ${t.rel}" to .aider.conf.yml (or run aider --read ${t.rel})`,
      };
    },
  },
];

/**
 * Explain which tools load `filename` (an AGENTS.md inside `root`) and why.
 * `bytes` is the size of the content being checked; it defaults to the size
 * on disk.
 */
export function explainLoad(
  filename: string,
  root: string,
  bytes?: number,
  opts: ExplainOptions = {},
): LoadReport {
  const t = locate(filename, root, bytes);
  if (t === null) {
    return { rel: null, tools: [], skipped: `the file is outside the repo root (${resolve(root)})` };
  }
  if (!AGENTS_NAMES.includes(t.name)) {
    return { rel: t.rel, tools: [], skipped: "tools look for a file named exactly AGENTS.md" };
  }
  const tools = TOOLS.map((model): ToolLoad => {
    if (model.reads !== "configured" && !model.reads.includes(t.name)) {
      return {
        tool: model.tool,
        status: "NOT LOADED",
        detail: `reads ${model.reads.join(" / ")}, not ${t.name}`,
        fix: "keep instructions every tool needs in AGENTS.md",
      };
    }
    return { tool: model.tool, ...model.check(t, opts) };
  });
  return { rel: t.rel, tools };
}
