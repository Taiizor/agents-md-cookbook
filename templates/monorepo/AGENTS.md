# AGENTS.md

Root of a multi-package monorepo. This file holds shared rules; each package
keeps its own nested `AGENTS.md` with package-specific commands. Package
names and paths below (e.g. `@acme/web`, `apps/api`) are placeholders; replace
them with your workspace's own.

Last verified: 2026-12-15 (stack versions and commands).

## Stack

- Workspace manager: **pnpm 12 workspaces** + **Turborepo 2.x** for task running.
- Runtime: **Node.js 26 LTS** (see `.nvmrc`); per-package toolchains vary.
- Packages live under `packages/*` and `apps/*`; defer to each package's nested `AGENTS.md`.

## Project Structure

- `packages/*` — shared libraries (e.g. `@acme/core`, `@acme/config`).
- `apps/*` — deployable apps (e.g. `apps/web`, `apps/api`).
- `pnpm-workspace.yaml` — workspace package globs.
- `turbo.json` — task pipeline and dependency graph.
- `package.json` — root scripts and shared devDependencies.

## Setup

```bash
pnpm install            # install all workspace deps once at the root
cp .env.example .env    # shared local config; never commit .env
```

## Commands (run at the repo root)

```bash
pnpm build              # turbo run build (respects the dependency graph)
pnpm test               # turbo run test across all packages
pnpm lint               # turbo run lint across all packages
pnpm --filter @acme/web dev          # run one package's dev task
pnpm --filter @acme/api test         # test only one package
pnpm --filter ...@acme/core build    # build a package and its dependents
```

Prefer `--filter` to scope work to the package you changed instead of building
the whole repo.

## Nested AGENTS.md (read this)

- Agents use the **nearest** `AGENTS.md` in the tree; the closest file to the
  edited file wins, and a user's chat prompt overrides everything.
- This root file covers cross-cutting rules only. Put package-specific build,
  test, and style commands in that package's own `AGENTS.md`, e.g.
  `packages/core/AGENTS.md`, `apps/web/AGENTS.md`.
- Keep each file short; do not duplicate root rules into every package.

Example — a minimal nested package file (`apps/web/AGENTS.md`):

```markdown
# AGENTS.md
Next.js app. Commands: `pnpm --filter @acme/web dev|build|test`.
Tests: Playwright in `e2e/`. Never call the DB directly — use `@acme/core`.
```

## Code style

- Shared ESLint/Prettier config lives in `packages/config`; do not fork it
  per package.
- Cross-package imports go through published package entry points
  (`@acme/core`), never deep relative paths across package boundaries.

## Testing

- A change is done when `pnpm lint && pnpm test` pass at the root (or the
  scoped `--filter` equivalents for the package you touched).
- Add tests in the package that owns the behavior.

## Git & PRs

1. Branch from `main`: `git switch -c feat/<pkg>-<short-name>`.
2. Conventional Commits scoped to the package: `feat(web): ...`.
3. Before pushing: `pnpm --filter ...<changed-pkg> lint test build`.
4. PR description lists which packages changed and the commands you ran.

## Boundaries

- Always: scope each PR to a single package when possible and use `--filter`.
- Always: add new packages under `packages/` and import via published entry points (`@acme/core`).
- Always: bump shared dependencies at the root so versions stay aligned across packages.
- Always: read `.env.example` for the config a package expects.
- Ask first: before changing the workspace root `package.json`, `turbo.json`, or `pnpm-workspace.yaml`.
- Ask first: before adding a cross-package dependency (it reshapes the build graph).
- Never: introduce a circular dependency between packages (CI rejects it).
- Never: commit secrets or `.env`.

## More

- When to split a package: the cookbook's
  [nesting & monorepos guide](https://github.com/Taiizor/agents-md-cookbook/blob/main/docs/nesting-monorepos.md).
- Optional example — link only if it exists in your repo: dependency graph &
  ownership in `docs/architecture.md`.
