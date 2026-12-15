# Contributing to agents-md-cookbook

Thanks for helping make `AGENTS.md` better for everyone. The two highest-value
contributions are **new templates** and **compatibility-matrix corrections**.

## Ground rules

- The default branch is `main`; open PRs against it.
- This is a **bun workspace**. Use `bun` / `bunx` for development. (Published
  CLIs also work via `npx` for end users.)
- Every Markdown file is content-linted and link-checked in CI. Run the checks
  locally before pushing (see below).

## Local setup

```bash
git clone https://github.com/Taiizor/agents-md-cookbook.git
cd agents-md-cookbook
bun install
bun run lint:md           # markdownlint over all Markdown
bun run lint:md:fix       # auto-fix what is fixable
```

## Adding a template

1. Create a directory under `templates/<stack>/` and a single file named exactly
   `AGENTS.md` inside it (uppercase `AGENTS`, lowercase `.md`).
2. Follow the **template style bar** below.
3. Add a row to the Templates table in [README.md](./README.md).
4. Run `bun run lint:md` and fix any issues.
5. Open a PR using the [new-template issue](./.github/ISSUE_TEMPLATE/new-template.md)
   as the basis for your description.

### Template style bar (required)

Every template must:

- [ ] Be **60-150 lines** (the `minimal` template may be shorter).
- [ ] Put **commands early**, with real flags, that work copy-pasted.
- [ ] Use the **correct package manager / test runner** for the ecosystem
      (e.g. `uv` for Python, `cargo nextest` for Rust, `./mvnw` for Maven).
- [ ] Include **1-2 short real code snippets** (3-10 lines), not prose essays.
- [ ] Have a **Security / Boundaries** section that includes
      **"never commit secrets"** and pairs each "never" with a "do."
- [ ] State the **stack with versions**.
- [ ] **Avoid** vague platitudes and long architecture/file-tour prose.

These rules come from the evidence in
[docs/best-practices.md](./docs/best-practices.md). CI lints every template
with `agents-md-lint` and fails on any error or warning, so run it locally
first:

```bash
bun packages/linter/src/cli.ts "templates/**/AGENTS.md" --max-warnings 0
```

## Updating the compatibility matrix

1. Edit [COMPATIBILITY.md](./COMPATIBILITY.md).
2. Keep the column structure (Tool | Reads AGENTS.md? | Mechanism | Own/primary
   file | Nested/monorepo | Notes | Source).
3. **Cite a primary source** (official docs, changelog, or issue) in the Source
   column.
4. Bump the "Last verified" date at the top.
5. Open a PR using the
   [compatibility-update issue](./.github/ISSUE_TEMPLATE/compatibility-update.md).

## Editing the handbook

`docs/*.md` should stay evidence-backed. If you add a claim, cite the source
(GitHub study, ETH Zurich AGENTbench/CTXbench, Augment AuggieBench, philschmid, or
official tool docs). Keep examples short and runnable.

## Commit & PR conventions

- Use **Conventional Commits**: `feat(templates): add svelte AGENTS.md`,
  `fix(compat): correct Zed priority order`, `docs(handbook): ...`.
- Keep commits small and focused (one template or one logical change per PR).
- Fill in the [pull request template](./.github/pull_request_template.md).
- A PR is mergeable when CI (content lint, link check, package tests, the
  Node smoke tests and the Action self-test) is green and a maintainer
  approves.

## Releasing (maintainers)

Both CLIs are versioned in lockstep with the repo.

1. Bump `version` in `package.json`, `packages/linter/package.json` and
   `packages/migrate/package.json` to the same value, run `bun install` so
   `bun.lock` follows, and merge that to `main`.
2. Tag the merge commit and push the tag:

   ```bash
   git tag v1.2.3
   git push origin v1.2.3
   ```

3. [`release.yml`](./.github/workflows/release.yml) checks the versions,
   runs the tests, publishes both packages to npm with provenance, moves the
   floating major tag (`v1`) used by the GitHub Action, and creates the
   GitHub release.

npm auth uses trusted publishing only (no token): on npmjs.com, add this
repository and the `release.yml` workflow as the trusted publisher of both
packages. A new trusted publisher expires unless it completes a publish within
48 hours, so push the release tag soon after adding it. Once it works, set the
packages' publishing access to "Require two-factor authentication and disallow
tokens".

## Code of conduct

Be respectful and constructive. Assume good faith; review the work, not the
person.
