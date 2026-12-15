# AGENTS.md

Next.js app (App Router). Example names and paths below (e.g.
`app/orders/page.tsx`, `db.order`) are placeholders; replace them with your
project's own.

Last verified: 2026-12-15 (stack versions and commands).

## Stack

- Next.js 16.5 (App Router), React 19.3, TypeScript strict, Node.js 26 LTS.
- Package manager: **pnpm 12**. Tests: Vitest (unit) + Playwright (e2e).
- Lint/format: ESLint CLI with `eslint-config-next` (flat config) + Prettier.

## Project Structure

- `app/` — App Router routes, layouts, and route handlers (server by default).
- `components/` — shared React components; co-locate route-specific ones under `app/`.
- `lib/` — server utilities, data access, and `NEXT_PUBLIC_*`-aware config.
- `e2e/` — Playwright specs; unit tests live as `*.test.tsx` beside source.
- `proxy.ts` — request proxy (Next.js 16 renamed `middleware.ts` to `proxy.ts`).
- `next.config.ts`, `eslint.config.mjs`, `package.json` — build/lint config and scripts.

## Setup

```bash
pnpm install
cp .env.example .env.local   # Next reads .env.local; never commit it
```

## Commands

```bash
pnpm dev               # next dev (http://localhost:3000)
pnpm build             # next build (also type-checks)
pnpm start             # serve the production build
pnpm test              # vitest run
pnpm test:e2e          # playwright test
pnpm lint              # eslint . (Next.js 16 removed `next lint`)
pnpm typecheck         # tsc --noEmit
```

## Code style

- Default to **Server Components**; add `"use client"` only when you need state,
  effects, or browser APIs.
- Fetch data in server components / route handlers; never expose secrets to the
  client bundle (only `NEXT_PUBLIC_*` vars reach the browser).
- Co-locate components with their route segment under `app/`.

Example — a server component fetching data:

```tsx
// app/orders/page.tsx (Server Component by default)
export default async function OrdersPage() {
  const orders = await db.order.findMany({ take: 20 }); // runs on the server
  return <OrderList orders={orders} />;
}
```

## Testing

- Unit tests as `*.test.tsx` beside components; e2e specs under `e2e/`.
- A change is done when `pnpm lint`, `pnpm typecheck`, and `pnpm test` pass;
  run `pnpm test:e2e` for routing/flow changes.
- Add a failing test first, then make it pass (TDD).

## Next.js agent docs block

- `create-next-app` (16.2+) ships its own `AGENTS.md`, and `next dev` (16.5+)
  keeps a managed block between `nextjs-agent-rules` comment markers that
  points agents at version-matched docs in `node_modules/next/dist/docs/`.
- Merge this template around that block: keep the markers and their content,
  and put project rules outside them (Next.js rewrites only between markers).
- Commit the block with your work; set `agentRules: false` in
  `next.config.ts` only if you maintain the docs pointer yourself.
- On Next.js 16.1 or older, run `pnpm dlx @next/codemod@latest agents-md`.

## Git & PRs

1. Branch from `main`: `git switch -c feat/<short-name>`.
2. Conventional Commits (`feat:`, `fix:`, `chore:`).
3. Before pushing: `pnpm lint && pnpm typecheck && pnpm test`.
4. PR description: one-line summary + the test command you ran.

## Boundaries

- Always: edit `app/**`, `components/**`, and `lib/**`, and keep browser-safe
  config in `NEXT_PUBLIC_*` vars.
- Always: read `.env.example` and add new keys there with a placeholder value.
- Always: fix the underlying issue when ESLint or `tsc` complains.
- Ask first: before changing `next.config.ts`, `proxy.ts`, auth, or DB schema.
- Ask first: before adding a new dependency or bumping a major version.
- Never: reference a server-only secret inside a `"use client"` component.
- Never: disable ESLint rules inline just to ship.
- Never: commit secrets (`.env.local` and real keys stay out of git).

## More

Optional examples — link only docs that exist in your repo:

- Routing & data conventions: `docs/architecture.md`.
