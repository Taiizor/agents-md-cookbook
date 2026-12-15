# agents-md-lint

The tested, tool-agnostic **AGENTS.md** linter. It validates, scores (0-100 + letter grade), and safely autofixes `AGENTS.md` files against verified mid-2026 best practices, and runs anywhere via `bunx`/`npx` or as a GitHub Action.

## Install / Run

No install needed:

```bash
bunx agents-md-lint            # lints ./AGENTS.md
npx agents-md-lint             # same, via npm
```

Or add it as a dev dependency:

```bash
bun add -d agents-md-lint
```

## Usage

```bash
agents-md-lint                                  # lint ./AGENTS.md
agents-md-lint "templates/**/AGENTS.md"         # lint a glob
agents-md-lint "{AGENTS.md,packages/*/AGENTS.md}" # brace alternatives
agents-md-lint AGENTS.md --format json          # machine-readable output
agents-md-lint AGENTS.md --fix                  # apply safe autofixes in place
agents-md-lint AGENTS.md --strict               # warnings fail the build
agents-md-lint AGENTS.md --max-warnings 5       # cap allowed warnings
agents-md-lint AGENTS.md --root .               # enable freshness and load rules
agents-md-lint AGENTS.md --root . --explain-load # which tools actually load this file?
agents-md-lint AGENTS.md --engine agnix         # also merge agnix findings if installed
```

### Flags

| Flag | Description |
| ---- | ----------- |
| `--fix` | Apply safe, high-confidence autofixes in place (trailing whitespace, final newline, wrap bare commands). Keeps the file's LF or CRLF line endings. |
| `--format <text\|json>` | Output format. Default `text`. |
| `--max-warnings <n>` | Fail if warnings exceed `n`. `n` must be a non-negative integer; anything else exits `2`. |
| `--strict` | Treat warnings as errors for the exit code. |
| `--quiet` | Hide info-level findings. |
| `--root <path>` | Repo root; enables the repo-context rules (referenced paths/scripts, stale markers, and the Claude Code / Zed / Codex load rules). |
| `--explain-load` | After the report, print which tools load each file and why (see [Load check](#load-check---explain-load)); in JSON, adds a `load` array to each result. Uses `--root`, or the current directory without it. Never changes the exit code by itself. |
| `--engine <builtin\|agnix>` | Also merge findings from the `agnix` binary if it is on PATH. |
| `--help` | Show usage. |

File arguments may be paths or globs (`*`, `?`, `**`, `[...]`, `{a,b}`), relative or absolute. A plain path that does not exist is reported and fails the run; a glob may match nothing.

Exit codes: `0` clean; `1` on errors, on warnings under `--strict`, when warnings exceed `--max-warnings`, or when a named file does not exist; `2` on invalid arguments (for example a non-integer `--max-warnings`).

## Programmatic API

```ts
import { lint, lintAll, explainLoad } from "agents-md-lint";

const result = lint(content, { filename: "AGENTS.md", root: process.cwd() });
console.log(result.score, result.grade, result.findings);

const results = lintAll(["AGENTS.md", "packages/api/AGENTS.md"]);

const report = explainLoad("packages/api/AGENTS.md", process.cwd());
console.log(report.tools); // [{ tool, status, detail, fix? }, ...]
```

## GitHub Action

```yaml
- uses: Taiizor/agents-md-cookbook@v1
  with:
    path: "AGENTS.md"
    strict: "true"
    max-warnings: "0"
    format: "text"
```

| Input | Default | Description |
| ----- | ------- | ----------- |
| `path` | `AGENTS.md` | File or glob to lint. |
| `root` | *(empty)* | Repo root; enables the freshness rules (same as `--root`). |
| `strict` | `false` | Treat warnings as errors. |
| `max-warnings` | *(empty)* | Fail if warnings exceed this count. |
| `format` | `text` | `text` or `json`. |
| `version` | `1` | npm version or range of `agents-md-lint` to run (for example `1.1.0`). |

## Rules

Standalone rules run everywhere. **Freshness** and **load** rules run only with `--root` (repo-context mode).

| Rule ID | Severity | Description |
| ------- | -------- | ----------- |
| `AGM-001` | error | File must be valid CommonMark/GFM Markdown (detects unterminated code fences; a longer fence may contain shorter ones). |
| `AMC-FILENAME` | error | File must be named exactly `AGENTS.md`; the exact variants `AGENTS.override.md` (Codex) and `AGENTS.local.md` (Devin Desktop) are also accepted. |
| `AMC-NONEMPTY` | warn | Flags near-empty stubs (under 100 non-whitespace chars). |
| `AMC-HEADINGS` | warn | Requires >= 1 heading and forbids skipped heading levels. |
| `AGM-002` | warn / info | Recommended sections (Setup, Testing, Project Structure, Code Style, Git Workflow, Boundaries); INFO suggests three-tier Boundaries. |
| `XP-007` | error | Codex 32768-byte cap (configurable). |
| `AGM-003` | info | Legacy Windsurf/Cascade 6000-char per-file limit. Current Devin Desktop (formerly Windsurf) docs no longer document a limit, so this is informational only. |
| `AMC-LENGTH` | warn | Soft >150-line and heavy >300-line budgets. |
| `AMC-PLATITUDE` | warn | Flags vague platitudes ("write clean code", "be helpful", ...). |
| `AMC-CMD` | warn | Requires >= 1 runnable shell command. |
| `AMC-VERSION` | info | Suggests pinning tool/runtime versions when tools are named. |
| `AMC-DONTS` | warn | Flags >20 don'ts or a high don't:do ratio. |
| `AMC-SECRET` | error | Detects inlined secrets (AWS, Anthropic `sk-ant-`, OpenAI `sk-proj-`, GitHub `ghp_`/`github_pat_` and Stripe keys, private keys, API token assignments). Obvious placeholders (`your-api-key`, `<token>`, `${VAR}`, `process.env.X`, `xxxx`, `changeme`, ...) are ignored. |
| `AMC-FRONTMATTER` | warn | Validates optional v1.1 frontmatter (`description`, `tags`); ignores unknown keys. |
| `AMC-PATH` | error (freshness) | Referenced repo paths must exist. A token without a slash counts only when it ends in a known file extension (`README.md`, `package.json`), so identifiers such as `db.order`, `StyleSheet.create` or `process.env` are ignored. Package names (`@types/node`), git refs (`origin/main`), `X.js` product names and versions (`v1.2`) are not treated as paths. |
| `AMC-SCRIPT` | warn (freshness) | Referenced `package.json` scripts must exist (`bun run src/index.ts` runs a file, not a script, and is ignored). |
| `AMC-STALE` | info (freshness) | Flags TODO/FIXME markers and stale years. |
| `AMC-CLAUDE-SHADOW` | warn (load) | Claude Code reads `AGENTS.md` only when no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` exists in its directory or above (up to the root). Warns when one does and none of them `@`-imports this file (`@AGENTS.md`, `@./AGENTS.md`, or any `@`-path that resolves to it). Fix: add the import, or set `/config` -> Project instructions to `claude-md-and-agents-md`. |
| `AMC-ZED-SHADOW` | warn (load) | Root `AGENTS.md` only: Zed reads just the first match among `.rules`, `.cursorrules`, `.windsurfrules`, `.clinerules`, `.github/copilot-instructions.md`, `AGENT.md`, `AGENTS.md`, ... Warns when a file ahead of `AGENTS.md` exists at the root. |
| `AMC-CODEX-CHAIN` | warn (load) | Codex concatenates one file per directory from the root down (`AGENTS.override.md` beats `AGENTS.md`) and stops at `project_doc_max_bytes` (32768 bytes; shares XP-007's `maxBytes` config). Warns when the chain ending at this file is over the cap, naming the truncated/dropped files, and when an `AGENTS.override.md` next to this file replaces it. A single oversized file is left to XP-007. |

Rule IDs in the `AGM-`/`XP-` namespaces are reused from the prior-art [agnix](https://github.com/agent-sh/agnix) taxonomy for interoperability; `AMC-` IDs are specific to this kit.

## Load check (`--explain-load`)

Linting tells you whether a file is good; `--explain-load` tells you whether each tool will actually read it. For every linted file it prints one row per tool:

| Status | Meaning |
| ------ | ------- |
| `LOADED` | The tool reads this file. |
| `PARTIAL` | Read with a caveat: truncated by a byte cap, or only when the session starts in that folder. |
| `SHADOWED` | Another file wins (a `CLAUDE.md` without `@AGENTS.md`, a Zed rules file earlier in its priority order, a Codex `AGENTS.override.md`). |
| `NOT LOADED` | The tool never reads it here (root-only tools and nested files, opt-in tools without config). A one-line fix follows. |

Covered: Claude Code, OpenAI Codex, GitHub Copilot cloud agent, Copilot in VS Code, Grok Build, Devin Desktop, Zed, Cline, Amp, opencode, Google Jules, Antigravity, Gemini CLI (`.gemini/settings.json` `context.fileName`) and Aider (`.aider.conf.yml` `read:`). The tool behavior lives in one module, `src/load-model.ts`, verified against the repo's [COMPATIBILITY.md](https://github.com/Taiizor/agents-md-cookbook/blob/main/COMPATIBILITY.md) (`VERIFIED` date in the report header).

```text
$ agents-md-lint packages/web/AGENTS.md --root . --explain-load
...
Load check for packages/web/AGENTS.md (tool behavior verified 2026-12-15, see COMPATIBILITY.md)
  Claude Code          SHADOWED    CLAUDE.md on the path does not @import this file
                                   fix: add `@packages/web/AGENTS.md` to CLAUDE.md, or set /config -> Project instructions to `claude-md-and-agents-md`
  OpenAI Codex         LOADED      chain of 2 files, 9.1 KiB of 32 KiB
  Copilot cloud agent  LOADED      nearest AGENTS.md wins for files under packages/web
  Zed                  NOT LOADED  Zed only reads project-root instruction files
                                   fix: put what Zed needs in the root AGENTS.md
  Antigravity          PARTIAL     only when the session starts in packages/web or below
                                   fix: open packages/web as the workspace, or move shared rules to the root AGENTS.md
  Gemini CLI           NOT LOADED  reads GEMINI.md unless .gemini/settings.json lists AGENTS.md
                                   fix: add "context": { "fileName": ["AGENTS.md", "GEMINI.md"] } to .gemini/settings.json
  ...
```

The repo-context rules `AMC-CLAUDE-SHADOW`, `AMC-ZED-SHADOW` and `AMC-CODEX-CHAIN` turn the most common of these problems into warnings, so `--root` in CI catches them without `--explain-load`.

## Scoring

Each file gets a 0-100 score and a letter grade (A >= 90, B >= 80, C >= 70, D >= 60, else F). The score starts at 100, subtracts per-finding penalties, adds points for positive signals (build+test commands, commands early, boundaries + security, "never commit secrets", paired do/don't, 1-3 short examples, version pins, links within budget, ideal 50-150 line length), and subtracts for negative signals (over-length, platitudes, large architecture prose, too many links/examples, generated-file banners such as `<!-- Generated by ... -->` or a `DO NOT EDIT.` header, README duplication).

## License

MIT — part of [agents-md-cookbook](https://github.com/Taiizor/agents-md-cookbook).
