# AGENTS.md Tool Compatibility Matrix

How each major coding-agent tool consumes `AGENTS.md`, what its own/primary
file is, and how it behaves in nested/monorepo layouts.

> **Last verified:** 2026-12-15, each row against its linked source (the
> long-tail row against the official tool list). Tool behavior changes fast —
> if a row is stale, please open a [compatibility update issue](./.github/ISSUE_TEMPLATE/compatibility-update.md).

## Legend

| Code | Meaning |
| --- | --- |
| **NATIVE** | Reads `AGENTS.md` automatically with no configuration. |
| **CONFIG** | Reads `AGENTS.md` only after you opt in via a setting. |
| **ADAPTER** | Does not read `AGENTS.md`; needs a symlink, import, or flag. |
| **NO** | Does not read `AGENTS.md` (see ADAPTER workaround if listed). |
| **DISCONTINUED** | The product has shut down; kept so old links still resolve. |

The filename must be exactly `AGENTS.md` (uppercase `AGENTS`, lowercase `.md`),
at the repo root. Monorepos use nested `AGENTS.md` files: most tools combine
them and let the nearest file win, but Zed takes only the first match and
Claude Code skips `AGENTS.md` entirely when a `CLAUDE.md` is present. A user's
chat prompt overrides everything.

## Matrix

| Tool | Reads AGENTS.md? | Mechanism | Own / primary file | Nested / monorepo | Notes | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Claude Code | NATIVE (v2.1.277+), unless a `CLAUDE.md` is present | Reads `AGENTS.md` and `.claude/AGENTS.md` in the working directory and above **only when** no `CLAUDE.md`, `.claude/CLAUDE.md`, or `CLAUDE.local.md` exists there; otherwise it reads `CLAUDE.md` only. To load both, set `/config` -> **Project instructions** to `claude-md-and-agents-md`, or put `@AGENTS.md` in `CLAUDE.md`. | `CLAUDE.md` (+ `~/.claude/CLAUDE.md`) | Only while no `CLAUDE.md` is at or above the working directory: a subdirectory's `AGENTS.md` then loads when Claude reads a file there and that directory has no `CLAUDE.md` of its own. | A `CLAUDE.md`, or even a personal `CLAUDE.local.md`, silently shadows `AGENTS.md`. `AGENTS.local.md`, `AGENTS.override.md`, and `.agents/` are not read. | <https://code.claude.com/docs/en/memory#agents-md> |
| Grok Build (formerly Cursor) | NATIVE | Reads `AGENTS.md` at the project root and in subdirectories automatically; coexists with project rules in `.cursor/rules/*.mdc` (desktop app) and `.grok/rules/*.md` (terminal UI, which also reads `.cursor/rules/` and `.claude/rules/`). | `.cursor/rules/*.mdc`, `.grok/rules/*.md` | Yes — combines with parents, more specific wins. | Cursor became Grok Build on 2026-11-30; `cursor.com/docs` links now redirect to `docs.grok.com`. | <https://docs.grok.com/build/agents-window/rules> |
| OpenAI Codex (CLI + cloud) | NATIVE | Richest cascade: global `~/.codex` (or `CODEX_HOME`), then project root -> cwd, <=1 file/dir, concatenated root-down, closer overrides; `AGENTS.override.md` > `AGENTS.md` > `project_doc_fallback_filenames`. | `AGENTS.md` | Yes — full cascade, closer dir overrides. | Stops adding files at `project_doc_max_bytes` (32 KiB by default). | <https://learn.chatgpt.com/docs/agent-configuration/agents-md> |
| GitHub Copilot cloud agent (formerly coding agent) | NATIVE | Reads `AGENTS.md` files anywhere in the repo; the nearest one in the directory tree takes precedence. A single root `CLAUDE.md` or `GEMINI.md` also works, alongside `.github/copilot-instructions.md` and `.github/instructions/**/*.instructions.md`. | `.github/copilot-instructions.md` | Yes — nearest file wins. | Treated as strong context, not strict enforcement. | <https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/add-custom-instructions/add-repository-instructions> |
| GitHub Copilot (VS Code chat) | NATIVE | Copilot harness discovers `AGENTS.md` at the repo root, the working directory, intermediate directories, and along paths to files it works with, and combines them. In the Local harness, `chat.useAgentsMdFile` (default `true`) attaches the workspace-root file. | `.github/copilot-instructions.md` | Yes in the Copilot harness. Local harness nested files need `chat.useNestedAgentsMdFiles` (experimental, off by default). | On by default; no opt-in needed. | <https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference> |
| Antigravity / Antigravity CLI (`agy`) | NATIVE | Reads `AGENTS.md` and `GEMINI.md` (also under `.agents/`) in the folder where you start and in each parent up to the repo root; cumulative, not first-match. Global `~/.gemini/AGENTS.md`. | `GEMINI.md` / `AGENTS.md` | Start folder and parents only; subfolders below the workspace folder are not loaded. | Successor to Gemini CLI for free, Google AI Pro, and Ultra users. Each rule file is truncated after 24,000 bytes. | <https://antigravity.google/docs/rules/> |
| Gemini CLI | CONFIG (not default) | Set `settings.json` `context.fileName: ["AGENTS.md","GEMINI.md"]`. | `GEMINI.md` | Per configured filename list. | Since 2026-06-18 it no longer serves free, Google AI Pro, or Ultra users; they moved to Antigravity CLI (row above). | <https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/gemini-md.md> |
| Devin Desktop / Devin Local (formerly Windsurf / Cascade) | NATIVE | `AGENTS.md`, `AGENTS.local.md`, and `AGENT.md` are read as always-on rules at the workspace root and in each directory between the root and the one the agent works in. | Legacy `.windsurfrules`, `.windsurf/rules/*.md` | Yes — by location, root -> working directory. | The old ~6,000/12,000-character limits are no longer documented. | <https://docs.devin.ai/desktop/devin-local/customizations> |
| Aider | NO (not automatic) | ADAPTER — `aider --read AGENTS.md`, `/read`, or `read: AGENTS.md` in `.aider.conf.yml`. | `CONVENTIONS.md` (also not auto-loaded). | Manual per invocation. | Conventions file is likewise opt-in. | <https://aider.chat/docs/usage/conventions.html> |
| Google Jules | NATIVE (repo-root) | Reads root `AGENTS.md` automatically; also uses `README.md` for context. | `AGENTS.md` | Repo-root. | Pulls README as supplementary context. | <https://jules.google/docs/> |
| Cline | NATIVE | Project-root `AGENTS.md` + global `~/.agents/AGENTS.md`, autoloaded; also reads `.clinerules/`, `.cursorrules`, `.windsurfrules`. | `.clinerules/` | Workspace wins over global. | Wide vendor-file fallback set; each detected rule can be toggled in the Rules panel. | <https://docs.cline.bot/customization/cline-rules> |
| Zed | NATIVE but FIRST-MATCH | Priority order (not merge): `.rules` > `.cursorrules` > `.windsurfrules` > `.clinerules` > `.github/copilot-instructions.md` > `AGENT.md` > `AGENTS.md` > `CLAUDE.md` > `GEMINI.md`. | `AGENTS.md` (Zed's "primary instruction file"), though `.rules` still wins the priority order | First match wins; a personal `~/.config/zed/AGENTS.md` also applies, and project instructions override it. | A stray vendor file SHADOWS `AGENTS.md`. | <https://zed.dev/docs/ai/instructions> |
| Amp | NATIVE | `AGENTS.md` in the working directory and its parents (up to `$HOME`) is always included; per directory it falls back to `AGENT.md` or `CLAUDE.md`. | `AGENTS.md` | Yes — subtree files load when the agent reads a file there. | Personal `$HOME/.config/amp/AGENTS.md`. | <https://ampcode.com/docs/customize/agents-md> |
| opencode | NATIVE | Global `~/.config/opencode/AGENTS.md`, then every `AGENTS.md` from the workspace; a directory without `AGENTS.md` falls back to its `CLAUDE.md`. | `AGENTS.md` | Yes — nested files load nearest-first as the agent reads nearby files. | Without a global file it reads `~/.claude/CLAUDE.md`. | <https://opencode.ai/docs/instructions/> |
| Gemini in Android Studio | NATIVE | Scans the current directory and all parent directories for `AGENTS.md` on each query. | `AGENTS.md` | Yes — multiple files across directories. | Needs Narwhal 4 Feature Drop Canary 4 or later; older builds read `AGENT.md`. | <https://developer.android.com/studio/gemini/agent-files> |
| RooCode | DISCONTINUED | All Roo Code products shut down on 2026-05-15 and the repository is archived. | — | — | The Roo team points users to Cline (row above). | <https://github.com/RooCodeInc/Roo-Code-Docs/blob/main/docs/sunset.md> |
| Factory, goose, Warp, JetBrains Junie, Kilo Code, Augment Code, Phoenix, Ona, UiPath Autopilot, Semgrep | NATIVE | Read `AGENTS.md` per the official tool list. | `AGENTS.md` | Standard. | Listed on the official directory; not individually re-verified here. | <https://agents.md/> |

## What changed since 2026-06-14

- **Claude Code** reads `AGENTS.md` natively since v2.1.277 — but only when no
  `CLAUDE.md` or `CLAUDE.local.md` is on the path.
- **GitHub Copilot in VS Code** reads `AGENTS.md` by default; the old row
  wrongly listed it as an experimental opt-in.
- **Cursor** is now **Grok Build**; **Copilot coding agent** is now **Copilot
  cloud agent**; **Windsurf** is now **Devin Desktop / Devin Local**, which
  scopes subdirectory files by location rather than by glob.
- **Gemini CLI** stopped serving free, Pro, and Ultra users on 2026-06-18;
  its successor **Antigravity CLI** reads `AGENTS.md` natively.
- **RooCode** shut down on 2026-05-15.
- **Zed** now calls `AGENTS.md` its primary instruction file.
- Added **Gemini in Android Studio**. Dropped "Gemini Code Assist (agent mode)"
  from the long-tail row (no source shows native support) and moved Devin to
  its own row.

## How to read this table

- If your tool is **NATIVE**, just drop `AGENTS.md` at your repo root.
- **Claude Code** reads it only while no `CLAUDE.md` or `CLAUDE.local.md`
  exists on the path. If you keep one, add an `@AGENTS.md` line to it or set
  **Project instructions** to `claude-md-and-agents-md` in `/config`.
- If it is **CONFIG**, copy the one-line setting from the *Mechanism* column.
- If it is **ADAPTER / NO**, use the flag or config entry in the *Mechanism*
  column.
- In a monorepo, prefer nested `AGENTS.md` files; remember Zed uses
  **first-match** priority, so a stray `.cursorrules` can shadow `AGENTS.md`.
