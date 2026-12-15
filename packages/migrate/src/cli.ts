#!/usr/bin/env node
import { writeFileSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { detect, convert } from "./orchestrator";
import { SourceFormat, type ConvertOptions } from "./types";

interface CliFlags {
  root: string;
  out: string;
  dryRun: boolean;
  nested: boolean;
  dropManual: boolean;
  format: "text" | "json";
  only: SourceFormat[];
  help: boolean;
  version: boolean;
  /** First argument that is not a known option (reported as a usage error). */
  unknown: string | null;
}

const KNOWN_FORMATS = new Set<string>(Object.values(SourceFormat));

const USAGE = `agents-md-migrate — convert legacy AI-assistant rule files into AGENTS.md

Usage:
  agents-md-migrate [options]

Options:
  --root <dir>          Directory to scan and write into (default: .).
  --out <file>          Root output filename (default: AGENTS.md).
  --dry-run             Print the result; write nothing.
  --nested              Emit nested AGENTS.md for clean directory-prefix globs (default).
  --no-nested           Keep everything in the root file.
  --drop-manual         Drop manual/on-demand rules instead of an "Optional" section.
  --format <text|json>  Output format for the summary/result (default: text).
  --only <a,b>          Restrict to formats: ${[...KNOWN_FORMATS].join(",")}.
  -h, --help            Show this help.
  -v, --version         Show the version.

Existing AGENTS.md files (root and nested) are merged into, never overwritten.
`;

/** Read the package version; package.json sits one level above both src/ and dist/. */
function readVersion(): string {
  const pkgPath = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
  return (JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string }).version;
}

function parseArgs(argv: string[]): CliFlags {
  const flags: CliFlags = {
    root: ".",
    out: "AGENTS.md",
    dryRun: false,
    nested: true,
    dropManual: false,
    format: "text",
    only: [],
    help: false,
    version: false,
    unknown: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--root":
        flags.root = argv[++i] ?? ".";
        break;
      case "--out":
        flags.out = argv[++i] ?? "AGENTS.md";
        break;
      case "--dry-run":
        flags.dryRun = true;
        break;
      case "--nested":
        flags.nested = true;
        break;
      case "--no-nested":
        flags.nested = false;
        break;
      case "--drop-manual":
        flags.dropManual = true;
        break;
      case "--format":
        flags.format = argv[++i] === "json" ? "json" : "text";
        break;
      case "--only": {
        const value = argv[++i] ?? "";
        flags.only = value
          .split(",")
          .map((s) => s.trim())
          .filter((s) => KNOWN_FORMATS.has(s)) as SourceFormat[];
        break;
      }
      case "--help":
      case "-h":
        flags.help = true;
        break;
      case "--version":
      case "-v":
        flags.version = true;
        break;
      default:
        // Unknown flags (or stray positionals) must not silently run a conversion.
        if (flags.unknown === null) flags.unknown = arg ?? "";
        break;
    }
  }
  return flags;
}

/** Run the migrate CLI. Returns a process exit code. */
export async function run(argv: string[]): Promise<number> {
  const flags = parseArgs(argv);

  if (flags.help) {
    console.log(USAGE);
    return 0;
  }
  if (flags.version) {
    console.log(readVersion());
    return 0;
  }
  if (flags.unknown !== null) {
    console.error(`Unknown option: ${flags.unknown}\n`);
    console.error(USAGE);
    return 2;
  }

  const detected = detect(flags.root);
  if (detected.length === 0) {
    console.log("No known legacy rule files found. Nothing to convert.");
    return 0;
  }

  const options: ConvertOptions = {
    root: flags.root,
    out: flags.out,
    nested: flags.nested,
    dropManual: flags.dropManual,
    only: flags.only,
  };
  const result = convert(options);

  if (flags.format === "json") {
    console.log(JSON.stringify(result, null, 2));
    if (!flags.dryRun) writeOutputs(flags, result.rootAgentsMd, result.nestedFiles);
    return 0;
  }

  if (flags.dryRun) {
    console.log(`# Dry run — would write ${flags.out}:`);
    console.log(result.rootAgentsMd);
    for (const f of result.nestedFiles) {
      console.log(`\n# Dry run — would write ${f.path}:`);
      console.log(f.content);
    }
  } else {
    writeOutputs(flags, result.rootAgentsMd, result.nestedFiles);
  }

  // Summary.
  const formatList = detected.map((d) => `${d.format} (${d.files.length})`).join(", ");
  console.log(`\nConverted formats: ${formatList}`);
  console.log(flags.dryRun ? `Would write: ${flags.out} (dry run)` : `Wrote: ${flags.out}`);
  if (result.nestedFiles.length > 0) {
    console.log(`Nested files: ${result.nestedFiles.map((f) => f.path).join(", ")}`);
  }
  if (result.warnings.length > 0) {
    console.log(`\nWarnings (${result.warnings.length}):`);
    for (const w of result.warnings) console.log(`  - ${w}`);
  }
  return 0;
}

function writeOutputs(
  flags: CliFlags,
  rootContent: string,
  nestedFiles: { path: string; content: string }[],
): void {
  writeFileSync(join(flags.root, flags.out), rootContent, "utf8");
  if (!flags.nested) return;
  for (const f of nestedFiles) {
    const abs = join(flags.root, f.path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, f.content, "utf8");
  }
}

// Direct-execution entry (node dist/cli.js ..., npx, node_modules/.bin).
// `import.meta.main` is Bun-only: the bundler rewrites it for Node into a
// require.main comparison that only holds by accident. Package managers also
// expose the bin as a symlink, so import.meta.url is the real path while
// process.argv[1] is the link; compare the resolved real paths of both.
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
