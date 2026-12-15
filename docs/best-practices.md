# AGENTS.md Best Practices

Evidence-based rules for writing an `AGENTS.md` that actually helps agents.
Citations point to the studies behind each rule; read the
[caveats](#caveats-on-the-evidence) before treating any single source as proof.

## DO

- **Lead with runnable commands and flags.** Put build/test/lint commands
  early with exact flags (`pnpm test`, `pytest -v`, `go test -race ./...`).
  Agents auto-execute them, so they must be copy-pasteable. *(GitHub
  agent-file review.)*
- **Add file-scoped verify commands.** Give a fast way to check one file/test
  so the agent can validate its own change cheaply. *(Cookbook practice; none
  of the cited studies measures it.)*
- **Use a few short real code snippets.** 3-10 line examples from production
  code beat explanations; in one example they raised code reuse ~+20%.
  *(Augment; GitHub agent-file review.)*
- **Pair every boundary with a "do."** "Never edit an applied migration —
  add a new one." Pairing keeps the agent unblocked. *(GitHub: three-tier
  always / ask first / never boundaries; Augment: 15+ "don'ts" with no "dos"
  caused over-exploration.)*
- **Write numbered workflows.** A six-step workflow raised correctness ~+25%
  in Augment's example. *(Augment.)*
- **Use decision tables.** Small "if X, do Y" tables raised best-practice
  scores ~+25% in Augment's example. *(Augment.)*
- **State the stack with versions.** Naming a tool steers agents hard: `uv`
  was used 1.6 times per task when the context file mentioned it vs. fewer
  than 0.01 times when it did not (~160x) — so name the *right* one
  explicitly, with versions. *(GitHub agent-file review; ETH Zurich.)*
- **Put always-needed knowledge in the file.** A compressed 8 KB docs index in
  `AGENTS.md` passed 100% of Vercel's Next.js evals vs. 79% for skills with
  explicit instructions (53% with no docs). *(Vercel.)*
- **Use progressive disclosure with linked refs.** Keep the file short and link
  deeper docs: `AGENTS.md` itself was discovered ~100% of the time, linked
  refs were read in >90% of sessions, a directory-level README in 80%+ of
  sessions working in that directory, nested READMEs only ~40%, and orphan
  docs <10%. Cap links at ~10-15. *(Augment.)*
- **Nest per package in monorepos.** One `AGENTS.md` per package; the nearest
  file wins. See [nesting-monorepos.md](./nesting-monorepos.md).
- **Treat it as a living doc.** Update it when commands change; a stale command
  gets executed and wastes a run. *(ETH Zurich.)*
- **Always include "never commit secrets."** It was the most common helpful
  constraint in GitHub's review. *(GitHub agent-file review.)*

## DON'T

- **Don't auto-generate via `/init`.** LLM-generated context files raised
  inference cost ~20-23% without improving task success; the paper's first
  version reported a ~3% *drop*, and the v3 revision (2026-09-29) finds the
  effect not statistically significant, with human-written files significantly
  ahead of generated ones. Write it by hand. *(ETH Zurich.)*
- **Don't write vague platitudes.** "Write clean code," "be helpful," "follow
  best practices" add tokens and zero signal; GitHub cites "You are a helpful
  coding assistant" as a line that does not work. *(GitHub agent-file review.)*
- **Don't include long architecture/file-tour prose.** Codebase overviews did
  **not** help agents find relevant files faster, and in one Augment example
  an architecture overview cut completeness ~25%. *(ETH Zurich; Augment.)*
- **Don't exceed length budgets.** Aim for 100-150 lines: Augment saw gains
  start reversing once files grew past that range. As an outer bound,
  philschmid reports a general consensus of <300 lines (HumanLayer keeps
  theirs under 60). *(Augment; philschmid.)*
- **Don't stack 30+ naked "don'ts."** In one Augment example, a file with 30+
  "don't" rules made a simple CRUD task take twice as long and come out 20%
  less complete; pair each rule with a "do" instead. *(Augment.)*
- **Don't duplicate the README.** Link to it; don't restate it. *(philschmid.)*
- **Don't leave orphan, unlinked docs.** They were read in <10% of sessions —
  link every reference explicitly. *(Augment.)*
- **Don't introduce patterns not yet in the codebase.** Agents follow the file
  faithfully, so describing an aspirational pattern makes them implement it
  prematurely. *(ETH Zurich.)*
- **Don't add inferable detail.** Limit content to non-inferable specifics:
  custom tooling, unusual build commands, repo-specific rules. *(ETH Zurich.)*

## Length & byte budgets enforced by tools

- **OpenAI Codex** stops adding `AGENTS.md` files once their combined size
  reaches **32 KiB (32768 bytes)** by default (`project_doc_max_bytes`).
- **Antigravity** truncates any single rule file after **24,000 bytes**, and
  active global and always-on rules share a 20,000-token budget.
- **Devin Desktop (formerly Windsurf)** no longer documents a size limit; its
  old 6,000/12,000-character caps are gone from the docs, though it still asks
  for short, specific rules.

Keeping files to ~100-150 lines stays comfortably under all of these. See
[COMPATIBILITY.md](../COMPATIBILITY.md) for each tool's source.

## Caveats on the evidence

- The **GitHub blog** (Matt Nigh, published 2025-11-19, updated 2025-11-25)
  analyzed 2,500+ Copilot custom agent files (`.github/agents/*.md`), not
  repo-root `AGENTS.md`. It is a pattern piece, not a controlled study — cite
  it for patterns, not proof.
- **ETH Zurich's study** (arXiv:2602.11988, 138 tasks across 12 repos) named
  its benchmark AGENTbench in v1 (2026-02-12) and CTXbench in v3
  (2026-09-29). v1 reported human-written files helping ~+4%; v3 measures
  +2.4% for human-written and -0.5% to -2% for generated files, neither
  statistically significant. The realistic goal is "don't hurt" more than
  "big win"; the strongest finding is that agents follow files literally, so
  accuracy matters more than volume.
- **Augment's AuggieBench** is an internal eval suite (blog post 2026-04-22,
  updated 2026-06-18). Most of its percentages come from single illustrative
  examples; treat them as directional, stack-dependent signals.
- **Vercel's eval** (2026-01-27) covers one framework (Next.js) and was run by
  that framework's vendor.

## The one-paragraph version

Lead with exact commands and flags, add a couple of short real code snippets,
pair every "never" with a "do," keep it to ~100-150 non-inferable lines, link
(don't inline) deeper docs, nest per package, never auto-generate, and never
commit secrets.
