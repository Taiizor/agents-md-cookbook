# agents-md-cookbook

> **The tested, tool-agnostic AGENTS.md kit.**

[![CI](https://github.com/Taiizor/agents-md-cookbook/actions/workflows/ci.yml/badge.svg)](https://github.com/Taiizor/agents-md-cookbook/actions/workflows/ci.yml)
[![npm: agents-md-lint](https://img.shields.io/npm/v/agents-md-lint?label=agents-md-lint)](https://www.npmjs.com/package/agents-md-lint)
[![npm: agents-md-migrate](https://img.shields.io/npm/v/agents-md-migrate?label=agents-md-migrate)](https://www.npmjs.com/package/agents-md-migrate)
[![GitHub Marketplace](https://img.shields.io/badge/Marketplace-agents--md--lint-2ea44f?logo=github)](https://github.com/marketplace/actions/agents-md-lint)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/Taiizor/agents-md-cookbook?style=social)](https://github.com/Taiizor/agents-md-cookbook/stargazers)

Copy a battle-tested `AGENTS.md` into your repo, lint it in CI, and migrate your
old `CLAUDE.md` / `.cursorrules` in one command. Every template is short on
purpose, leads with runnable commands, and is checked by our own linter.

`AGENTS.md` is a single Markdown file at your repo root that tells coding agents
how to build, test, and behave in your project. It is stewarded by the Linux
Foundation's Agentic AI Foundation, is used by 60k+ open-source projects (per
[agents.md](https://agents.md/)), and is read natively by 20+ tools. One file,
every agent.

---

## 30-second value prop

- **Tool-agnostic.** One `AGENTS.md` works across Claude Code, Codex,
  Copilot, Grok Build (formerly Cursor), Devin Desktop (formerly Windsurf),
  Antigravity, Cline, Zed, Jules, Amp, and more. See the full
  [compatibility matrix](./COMPATIBILITY.md).
- **Tested, not vibes.** Templates follow evidence from GitHub's review of
  2,500+ agent files, ETH Zurich's context-file study, Augment's AuggieBench
  eval, and Vercel's Next.js evals — and CI lints every template with our own
  [`agents-md-lint`](#tooling).
- **Short by design.** 60-150 lines, commands first, real code snippets,
  explicit boundaries. No platitudes, no architecture essays, no token bloat.
- **Migrate in one command.** Turn an existing `CLAUDE.md`, `.cursorrules`, or
  `GEMINI.md` into a clean `AGENTS.md` with [`agents-md-migrate`](#tooling).

## Quick start

1. **Copy a template** for your stack into your repo root as `AGENTS.md`
   (filename must be exactly `AGENTS.md` — uppercase `AGENTS`, lowercase `.md`):

   ```bash
   curl -fsSL \
     https://raw.githubusercontent.com/Taiizor/agents-md-cookbook/main/templates/typescript-node/AGENTS.md \
     -o AGENTS.md
   ```

   Browse the full [template index](#templates) for other stacks.

2. **Already have agent instructions?** Migrate them instead of starting over:

   ```bash
   bunx agents-md-migrate          # or: npx agents-md-migrate
   ```

   This detects `CLAUDE.md`, `.cursorrules`, `GEMINI.md`, and friends, then
   produces a single `AGENTS.md`. (Published by the
   [`agents-md-migrate`](#tooling) package.)

3. **Lint it in CI** so the file stays accurate as your project grows:

   ```yaml
   # .github/workflows/ci.yml
   - name: Lint AGENTS.md
     run: bunx agents-md-lint AGENTS.md   # or: npx agents-md-lint AGENTS.md
   ```

   Prefer a one-line GitHub Action? Use the bundled [`action.yml`](./action.yml):

   ```yaml
   # .github/workflows/ci.yml
   - uses: Taiizor/agents-md-cookbook@v1
     with:
       path: AGENTS.md
   ```

## Compatibility at a glance

| Tool | Reads `AGENTS.md`? |
| --- | --- |
| Claude Code | NATIVE (only while no `CLAUDE.md` / `CLAUDE.local.md` exists) |
| Grok Build (formerly Cursor) | NATIVE |
| OpenAI Codex | NATIVE |
| GitHub Copilot cloud agent | NATIVE |
| GitHub Copilot (VS Code chat) | NATIVE |
| Antigravity / Antigravity CLI | NATIVE |
| Devin Desktop (formerly Windsurf) | NATIVE |
| Cline | NATIVE |
| Zed | NATIVE (first-match) |
| Amp | NATIVE |
| Google Jules | NATIVE |
| opencode | NATIVE |
| Aider | ADAPTER (`--read AGENTS.md`) |
| Gemini CLI | CONFIG (opt-in) |

Full mechanism, nesting behavior, own-file fallbacks, and sources are in
**[COMPATIBILITY.md](./COMPATIBILITY.md)** (with a dated last-verified line).

## Templates

Each template is a complete, copy-pasteable `AGENTS.md` for one stack.

| Stack | Path |
| --- | --- |
| TypeScript + Node | [`templates/typescript-node/AGENTS.md`](./templates/typescript-node/AGENTS.md) |
| Python | [`templates/python/AGENTS.md`](./templates/python/AGENTS.md) |
| Go | [`templates/go/AGENTS.md`](./templates/go/AGENTS.md) |
| Rust | [`templates/rust/AGENTS.md`](./templates/rust/AGENTS.md) |
| Java + Spring Boot | [`templates/java-spring/AGENTS.md`](./templates/java-spring/AGENTS.md) |
| .NET / C# | [`templates/dotnet-csharp/AGENTS.md`](./templates/dotnet-csharp/AGENTS.md) |
| Next.js | [`templates/nextjs/AGENTS.md`](./templates/nextjs/AGENTS.md) |
| React + Vite | [`templates/react-vite/AGENTS.md`](./templates/react-vite/AGENTS.md) |
| Django | [`templates/django/AGENTS.md`](./templates/django/AGENTS.md) |
| FastAPI | [`templates/fastapi/AGENTS.md`](./templates/fastapi/AGENTS.md) |
| Ruby on Rails | [`templates/rails/AGENTS.md`](./templates/rails/AGENTS.md) |
| Monorepo (root) | [`templates/monorepo/AGENTS.md`](./templates/monorepo/AGENTS.md) |
| Data / ML | [`templates/data-ml/AGENTS.md`](./templates/data-ml/AGENTS.md) |
| React Native / Expo | [`templates/react-native/AGENTS.md`](./templates/react-native/AGENTS.md) |
| Minimal starter | [`templates/minimal/AGENTS.md`](./templates/minimal/AGENTS.md) |

Each stack template carries a *Last verified* date for its versions and
commands.

## Integrations (vendor-maintained)

Integration guides contributed and maintained by the vendor of the product
they cover. They pass the same lint gate as the stack templates, but the
cookbook does not vouch for the vendor's product or CLI.

| Integration | Path |
| --- | --- |
| Primitive Systems + Node.js + SQLite | [`templates/primitive-node-worker/AGENTS.md`](./templates/primitive-node-worker/AGENTS.md) |
| Tuurio OIDC + React + Vite | [`templates/tuurio-oidc-react-vite/AGENTS.md`](./templates/tuurio-oidc-react-vite/AGENTS.md) |

## Why AGENTS.md

Coding agents **auto-execute** the commands you list, so a single file that is
accurate, short, and command-first beats scattered per-tool config. The
research is blunt about what works:

- **Lead with commands and flags.** GitHub's review of 2,500+ Copilot custom
  agent files (`.github/agents/*.md`) found the best ones put executable
  commands early, show a real code snippet instead of prose, and set
  three-tier boundaries (always / ask first / never). We apply the same
  patterns to `AGENTS.md`.
- **Keep it short and non-inferable.** ETH Zurich's study (arXiv:2602.11988)
  found LLM-generated context files raise inference cost ~20-23% without
  improving task success: v1 (Feb 2026) reported a ~3% drop, and the v3
  revision (2026-09-29) finds neither generated nor human-written files moves
  success by a statistically significant amount. Agents follow files
  faithfully, so every wrong line is executed. Limit content to what an agent
  cannot infer (custom tooling, unusual builds).
- **Aim for 100-150 lines.** Augment's AuggieBench eval (2026-04-22) found
  100-150-line files with a few linked docs worked best and saw gains reverse
  once files grew longer; its single-example results credit numbered
  workflows (+25% correctness), decision tables, and 3-10 line real-code
  examples (+20% reuse). philschmid reports a general consensus of <300 lines
  as the outer bound.
- **Keep always-needed knowledge in the file.** Vercel's Next.js evals
  (2026-01-27) scored 100% with a compressed docs index in `AGENTS.md`, vs.
  79% for skills with explicit instructions and 53% with no docs.

Read the full handbook: [anatomy](./docs/anatomy.md) ·
[best practices](./docs/best-practices.md) ·
[nesting & monorepos](./docs/nesting-monorepos.md) ·
[common mistakes](./docs/common-mistakes.md).

## Tooling

Published to npm so you can run them with `bunx` or `npx` (no install needed):

- **`agents-md-lint`** — scores an `AGENTS.md` against the evidence-based rules
  and fails CI on regressions.
- **`agents-md-migrate`** — converts existing `CLAUDE.md` / `.cursorrules` /
  `GEMINI.md` into a clean `AGENTS.md`.

> Both CLIs live under `packages/` in this repo and are published to npm; this
> repo dogfoods `agents-md-lint` on its own templates in CI.

## Contributing

Templates and matrix updates are the lifeblood of this repo. To add a stack,
fix a command, or correct a tool's support status, read
**[CONTRIBUTING.md](./CONTRIBUTING.md)** and open an issue from one of our
[templates](./.github/ISSUE_TEMPLATE). Every PR is link-checked and
content-linted automatically.

## Credits & sources

- The `AGENTS.md` standard: <https://agents.md/>
- GitHub Blog — *How to write a great agents.md: Lessons from over 2,500
  repositories* (Matt Nigh, published 2025-11-19, updated 2025-11-25). It
  analyzes Copilot custom agent files (`.github/agents/*.md`), not repo-root
  `AGENTS.md`.
- ETH Zurich and LogicStar.ai — *Evaluating AGENTS.md: Are Repository-Level
  Context Files Helpful for Coding Agents?* (arXiv:2602.11988; v1 2026-02-12
  named the benchmark AGENTbench, v3 2026-09-29 renamed it CTXbench).
- Augment Code — *A good AGENTS.md is a model upgrade. A bad one is worse than
  no docs at all.* (2026-04-22; internal AuggieBench eval).
- Vercel — *AGENTS.md outperforms skills in our agent evals* (Jude Gao,
  2026-01-27).
- philschmid — *Writing a Good AGENTS.md* (2026-02-24): length and structure
  guidance.

## License

[MIT](./LICENSE) © 2026 Taiizor
