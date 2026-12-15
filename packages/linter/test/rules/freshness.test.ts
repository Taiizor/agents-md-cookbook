import { test, expect, describe, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDocument } from "../../src/document.ts";
import {
  referencedPathsRule,
  referencedScriptsRule,
  staleMarkersRule,
} from "../../src/rules/freshness.ts";

let repo: string;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "amc-fresh-"));
  mkdirSync(join(repo, "src"));
  writeFileSync(join(repo, "src", "index.ts"), "export {};\n");
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({ scripts: { test: "bun test", build: "bun build" } }),
  );
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("AMC-PATH referenced paths exist", () => {
  test("no findings without repo context (standalone)", () => {
    const doc = parseDocument("See `src/missing.ts`.\n", {
      filename: "AGENTS.md",
    });
    expect(referencedPathsRule.check(doc)).toEqual([]);
  });

  test("passes when referenced path exists", () => {
    const doc = parseDocument("Entry: `src/index.ts`.\n", {
      filename: "AGENTS.md",
      root: repo,
    });
    expect(referencedPathsRule.check(doc)).toEqual([]);
  });

  test("errors when referenced path is missing", () => {
    const doc = parseDocument("Entry: `src/missing.ts`.\n", {
      filename: "AGENTS.md",
      root: repo,
    });
    const f = referencedPathsRule.check(doc);
    expect(f[0]!.ruleId).toBe("AMC-PATH");
    expect(f[0]!.severity).toBe("error");
  });

  test("ignores package names, git refs, product names and versions", () => {
    const doc = parseDocument(
      [
        "Install `@types/node` and `@scope/pkg`; pin `actions/checkout@v4`.",
        "Rebase on `origin/main` or `upstream/main`.",
        "Requires `Node.js` (or `Next.js`) `v1.2` / `3.12` / `20.x`.",
        "",
      ].join("\n"),
      { filename: "AGENTS.md", root: repo },
    );
    expect(referencedPathsRule.check(doc)).toEqual([]);
  });

  test("still flags real missing paths next to excluded tokens", () => {
    const doc = parseDocument(
      "Uses `@types/node` on `origin/main`. See `src/missing.ts` and `docs/api.md`.\n",
      { filename: "AGENTS.md", root: repo },
    );
    const f = referencedPathsRule.check(doc);
    expect(f.map((x) => x.message)).toEqual([
      "Referenced path `src/missing.ts` does not exist in the repo.",
      "Referenced path `docs/api.md` does not exist in the repo.",
    ]);
  });

  test("ignores slashless dotted identifiers (no known file extension)", () => {
    const doc = parseDocument(
      [
        "Query `db.order`, style with `StyleSheet.create`, read `config.issuer`.",
        "Train via `src.train`; log with `console.log`; env from `process.env`.",
        "Guard it with `threading.Lock`.",
        "",
      ].join("\n"),
      { filename: "AGENTS.md", root: repo },
    );
    expect(referencedPathsRule.check(doc)).toEqual([]);
  });

  test("still flags missing slashless files with a known extension", () => {
    const doc = parseDocument(
      "Read `README.md`, `package.json`, `tsconfig.json` and `Cargo.lock`.\n",
      { filename: "AGENTS.md", root: repo },
    );
    const f = referencedPathsRule.check(doc);
    // package.json exists in the fixture repo; the other three do not.
    expect(f.map((x) => x.message)).toEqual([
      "Referenced path `README.md` does not exist in the repo.",
      "Referenced path `tsconfig.json` does not exist in the repo.",
      "Referenced path `Cargo.lock` does not exist in the repo.",
    ]);
  });
});

describe("AMC-SCRIPT referenced npm scripts exist", () => {
  test("passes for an existing script", () => {
    const doc = parseDocument("Run `npm run test`.\n", {
      filename: "AGENTS.md",
      root: repo,
    });
    expect(referencedScriptsRule.check(doc)).toEqual([]);
  });

  test("warns for a missing script", () => {
    const doc = parseDocument("Run `npm run nope`.\n", {
      filename: "AGENTS.md",
      root: repo,
    });
    const f = referencedScriptsRule.check(doc);
    expect(f[0]!.ruleId).toBe("AMC-SCRIPT");
    expect(f[0]!.severity).toBe("warn");
  });

  test("ignores `run <file>`: a file path is not a script name", () => {
    const doc = parseDocument(
      "Run `bun run src/index.ts`, `bun run ./scripts/gen.mjs` or `bun run index.ts`.\nThen npm run build.\n",
      { filename: "AGENTS.md", root: repo },
    );
    expect(referencedScriptsRule.check(doc)).toEqual([]);
  });

  test("still warns for a missing script next to a file run", () => {
    const doc = parseDocument(
      "Run `bun run src/index.ts`, then `npm run nope`.\n",
      { filename: "AGENTS.md", root: repo },
    );
    const f = referencedScriptsRule.check(doc);
    expect(f.map((x) => x.message)).toEqual([
      'Referenced script "nope" is not defined in package.json.',
    ]);
  });
});

describe("AMC-STALE markers", () => {
  test("info on TODO/FIXME", () => {
    const doc = parseDocument("# P\n\nTODO: finish this.\n", {
      filename: "AGENTS.md",
      root: repo,
    });
    const f = staleMarkersRule.check(doc);
    expect(f.some((x) => x.ruleId === "AMC-STALE")).toBe(true);
    expect(f[0]!.severity).toBe("info");
  });

  test("info on a stale year", () => {
    const doc = parseDocument("# P\n\nUpdated in 2019.\n", {
      filename: "AGENTS.md",
      root: repo,
    });
    const f = staleMarkersRule.check(doc);
    expect(f.some((x) => x.message.includes("2019"))).toBe(true);
  });
});
