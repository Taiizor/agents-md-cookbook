# agents-md-migrate

> Paste your `.cursorrules`, get an `AGENTS.md`.

`agents-md-migrate` auto-detects legacy AI-assistant rule files in a directory
(Cursor, Claude Code, Windsurf, GitHub Copilot, Cline, Aider, Gemini CLI) and
converts them into a single, tool-agnostic [`AGENTS.md`](https://agents.md) — plus
optional nested `AGENTS.md` files for directory-scoped rules. It is **idempotent**:
run it as often as you like and it will not duplicate content that is already present.

Existing `AGENTS.md` files — the root one and any nested ones — are **merged into,
never overwritten**: hand-written content is kept and only rule blocks that are not
already present are appended.

Part of [agents-md-cookbook](../../README.md) — the tested, tool-agnostic AGENTS.md kit.

## Quick start

```bash
# Convert the current directory in place.
bunx agents-md-migrate

# Or with npm/npx:
npx agents-md-migrate

# Preview without writing anything.
bunx agents-md-migrate --dry-run

# Convert another directory.
bunx agents-md-migrate --root ./my-repo

# Show usage / version (writes nothing).
bunx agents-md-migrate --help
bunx agents-md-migrate --version
```

## Supported formats

| Tool | Source files it reads | Scoping field it understands |
| --- | --- | --- |
| Cursor | `.cursorrules`, `.cursor/rules/**/*.mdc` | `alwaysApply`, `globs` (comma-separated, quoted or not, or a YAML list), `description` (description only = agent-requested) |
| Claude Code | `CLAUDE.md` (root + subdirs), `.claude/CLAUDE.md` (root), `.claude/rules/**/*.md` | nesting by directory; resolves `@path` imports; rule `paths` frontmatter |
| Windsurf / Devin | `.windsurfrules`, `.windsurf/rules/*.md`, `.devin/rules/*.md` | `trigger` (`always_on`/`glob`/`model_decision`/`manual`), `globs`, `description` |
| GitHub Copilot | `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md` | `applyTo` (`**` = all), `description`, `excludeAgent` |
| Cline | `.clinerules` (file or dir), numeric-prefixed `*.md`/`*.txt` | `paths` (YAML array) |
| Aider | `CONVENTIONS.md`, `.aider.conf.yml` (`read:`, `lint-cmd`, `test-cmd`, `auto-test`) | always-on; build/test commands; `read:` files outside the repo are skipped with a warning |
| Gemini CLI | `GEMINI.md` (root + subdirs) | nesting by directory; resolves `@path` imports |

Personal/global files are **never** read: `~/.claude/CLAUDE.md`, `CLAUDE.local.md`,
`~/.gemini/GEMINI.md`, Windsurf `global_rules.md`, and Cline's global
`~/Documents/Cline/Rules` are excluded. `@path` imports and Aider `read:` entries
that resolve outside the scanned directory are not inlined. Dependency and build
directories (`node_modules`, `.git`, `dist`, `build`, `target`, `.venv`) are not scanned.

## Options

| Flag | Default | Meaning |
| --- | --- | --- |
| `--root <dir>` | `.` | Directory to scan and write into. |
| `--out <file>` | `AGENTS.md` | Root output filename. |
| `--dry-run` | off | Print the result; write nothing. |
| `--nested` / `--no-nested` | on | Emit nested `AGENTS.md` for clean directory-prefix globs (e.g. `src/**`). |
| `--drop-manual` | off | Drop manual/on-demand rules instead of an "Optional" section. |
| `--format text\|json` | `text` | Output format for the summary/result. |
| `--only <a,b>` | all | Restrict to formats: `cursor,claude,windsurf,copilot,cline,aider,gemini`. |
| `-h`, `--help` | | Print usage and exit; writes nothing. |
| `-v`, `--version` | | Print the version and exit. |

An unknown option prints an error plus usage and exits with code `2` without
writing anything; any other failure prints the error message and exits `1`.

## Lossy-mapping caveats

`AGENTS.md` is plain Markdown, so rule **bodies** transfer losslessly. The only
thing `AGENTS.md` lacks is **activation/scoping metadata**, so this tool degrades
it predictably and records a warning for every degradation:

- **Always-on rules** are inlined directly into the root `AGENTS.md`.
- **Glob-scoped rules** with a clean directory prefix (e.g. `src/**`) become a
  nested `src/AGENTS.md`. Other globs (e.g. `**/*.test.ts`) become a prose prefix:
  ``Applies to `**/*.test.ts`:`` before the rule block.
- **Agent/model-requested rules** ("apply when relevant") become a
  `> When relevant: <description>` lead-in.
- **Manual / on-demand rules** move under an `## Optional / on-demand rules`
  section, or are removed entirely with `--drop-manual`.
- **Copilot `excludeAgent`** is preserved as an inline `> (excluded for: ...)` note.

Review the printed warnings after each run — they tell you exactly which scoping
decisions were approximated.

## Programmatic API

```ts
import { detect, convert, convertCursor } from "agents-md-migrate";

const sources = detect("./my-repo");
const result = convert({ root: "./my-repo", nested: true });
console.log(result.rootAgentsMd);
console.log(result.warnings);
```

## License

MIT
