import { test, expect, describe, afterEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseDocument } from "../../src/document.ts";
import { lint } from "../../src/index.ts";
import {
  claudeShadowRule,
  zedShadowRule,
  codexChainRule,
} from "../../src/rules/load.ts";

const BODY = "# Project\n\nRun `bun test`.\n";
const repos: string[] = [];

/** Build a temp repo from { relPath: content }; keys ending in "/" become directories. */
function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "amc-load-rule-"));
  repos.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel);
    if (rel.endsWith("/")) {
      mkdirSync(abs, { recursive: true });
      continue;
    }
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return root;
}

function docAt(root: string, rel: string, content = BODY) {
  return parseDocument(content, { filename: join(root, rel), root });
}

afterEach(() => {
  for (const root of repos.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("AMC-CLAUDE-SHADOW", () => {
  test("no findings without repo context (standalone)", () => {
    const doc = parseDocument(BODY, { filename: "AGENTS.md" });
    expect(claudeShadowRule.check(doc)).toEqual([]);
  });

  test("no findings when no CLAUDE.md is on the path", () => {
    const root = makeRepo({ "AGENTS.md": BODY, "README.md": "# r\n" });
    expect(claudeShadowRule.check(docAt(root, "AGENTS.md"))).toEqual([]);
  });

  test("warns when a CLAUDE.md next to the file does not import it", () => {
    const root = makeRepo({ "AGENTS.md": BODY, "CLAUDE.md": "# Claude\n" });
    const f = claudeShadowRule.check(docAt(root, "AGENTS.md"));
    expect(f.length).toBe(1);
    expect(f[0]!.ruleId).toBe("AMC-CLAUDE-SHADOW");
    expect(f[0]!.severity).toBe("warn");
    expect(f[0]!.message).toContain("CLAUDE.md");
    expect(f[0]!.message).toContain("`@AGENTS.md`");
    expect(f[0]!.message).toContain("claude-md-and-agents-md");
    expect(f[0]!.message).not.toContain("personal");
  });

  for (const line of ["@AGENTS.md", "@./AGENTS.md", "Shared rules: @AGENTS.md"]) {
    test(`an import line ${JSON.stringify(line)} clears it`, () => {
      const root = makeRepo({ "AGENTS.md": BODY, "CLAUDE.md": `# Claude\n\n${line}\n` });
      expect(claudeShadowRule.check(docAt(root, "AGENTS.md"))).toEqual([]);
    });
  }

  test("an @-path that resolves to a nested file clears it", () => {
    const root = makeRepo({
      "CLAUDE.md": "# Claude\n\n@packages/web/AGENTS.md\n",
      "packages/web/AGENTS.md": BODY,
    });
    expect(claudeShadowRule.check(docAt(root, "packages/web/AGENTS.md"))).toEqual([]);
  });

  test("a root @AGENTS.md import does not cover a nested AGENTS.md", () => {
    const root = makeRepo({
      "CLAUDE.md": "# Claude\n\n@AGENTS.md\n",
      "AGENTS.md": BODY,
      "packages/web/AGENTS.md": BODY,
    });
    expect(claudeShadowRule.check(docAt(root, "AGENTS.md"))).toEqual([]);
    const f = claudeShadowRule.check(docAt(root, "packages/web/AGENTS.md"));
    expect(f.length).toBe(1);
    expect(f[0]!.message).toContain("`@packages/web/AGENTS.md`");
  });

  test(".claude/CLAUDE.md shadows too; its @-paths resolve from .claude/", () => {
    const root = makeRepo({ "AGENTS.md": BODY, ".claude/CLAUDE.md": "# Claude\n" });
    const f = claudeShadowRule.check(docAt(root, "AGENTS.md"));
    expect(f[0]!.message).toContain(".claude/CLAUDE.md");
    expect(f[0]!.message).toContain("`@../AGENTS.md`");

    writeFileSync(join(root, ".claude", "CLAUDE.md"), "# Claude\n\n@../AGENTS.md\n");
    expect(claudeShadowRule.check(docAt(root, "AGENTS.md"))).toEqual([]);
  });

  test("calls out CLAUDE.local.md as a personal, usually uncommitted file", () => {
    const root = makeRepo({ "AGENTS.md": BODY, "CLAUDE.local.md": "# Mine\n" });
    const f = claudeShadowRule.check(docAt(root, "AGENTS.md"));
    expect(f[0]!.message).toContain("CLAUDE.local.md");
    expect(f[0]!.message).toContain("personal, usually uncommitted");
  });

  test("names every shadowing file on the path, root first", () => {
    const root = makeRepo({
      "CLAUDE.md": "# Claude\n",
      "packages/web/CLAUDE.local.md": "# Mine\n",
      "packages/web/AGENTS.md": BODY,
    });
    const f = claudeShadowRule.check(docAt(root, "packages/web/AGENTS.md"));
    expect(f.length).toBe(1);
    expect(f[0]!.message).toContain("CLAUDE.md, packages/web/CLAUDE.local.md");
    // The import hint targets the nearest committed CLAUDE.md.
    expect(f[0]!.message).toContain("add `@packages/web/AGENTS.md` to CLAUDE.md");
  });

  test("an @-path in a code fence or inline code is not an import", () => {
    const root = makeRepo({
      "AGENTS.md": BODY,
      "CLAUDE.md": "# Claude\n\n```\n@AGENTS.md\n```\n\nWrite `@AGENTS.md` to import.\n",
    });
    expect(claudeShadowRule.check(docAt(root, "AGENTS.md")).length).toBe(1);
  });

  test("a CLAUDE.md below the file's directory does not shadow it", () => {
    const root = makeRepo({ "AGENTS.md": BODY, "packages/web/CLAUDE.md": "# c\n" });
    expect(claudeShadowRule.check(docAt(root, "AGENTS.md"))).toEqual([]);
  });

  test("only applies to files named AGENTS.md", () => {
    const root = makeRepo({ "AGENTS.override.md": BODY, "CLAUDE.md": "# c\n" });
    expect(claudeShadowRule.check(docAt(root, "AGENTS.override.md"))).toEqual([]);
  });

  test("lint() runs it with --root and resolves a bare filename against the root", () => {
    const root = makeRepo({ "AGENTS.md": BODY, "CLAUDE.md": "# c\n" });
    const withRoot = lint(BODY, { filename: "AGENTS.md", root });
    expect(withRoot.findings.some((f) => f.ruleId === "AMC-CLAUDE-SHADOW")).toBe(true);
    const standalone = lint(BODY, { filename: join(root, "AGENTS.md") });
    expect(standalone.findings.some((f) => f.ruleId === "AMC-CLAUDE-SHADOW")).toBe(false);
  });

  test("ignores a file outside the repo root", () => {
    const root = makeRepo({ "CLAUDE.md": "# c\n" });
    const other = makeRepo({ "AGENTS.md": BODY, "CLAUDE.md": "# c\n" });
    const doc = parseDocument(BODY, { filename: join(other, "AGENTS.md"), root });
    expect(claudeShadowRule.check(doc)).toEqual([]);
  });
});

describe("AMC-ZED-SHADOW", () => {
  test("no findings when AGENTS.md is Zed's first match", () => {
    const root = makeRepo({ "AGENTS.md": BODY, "CLAUDE.md": "# c\n", "GEMINI.md": "# g\n" });
    expect(zedShadowRule.check(docAt(root, "AGENTS.md"))).toEqual([]);
  });

  test("warns when .cursorrules at the root comes first", () => {
    const root = makeRepo({ "AGENTS.md": BODY, ".cursorrules": "x\n" });
    const f = zedShadowRule.check(docAt(root, "AGENTS.md"));
    expect(f.length).toBe(1);
    expect(f[0]!.ruleId).toBe("AMC-ZED-SHADOW");
    expect(f[0]!.severity).toBe("warn");
    expect(f[0]!.message).toStartWith("Zed reads .cursorrules instead of this AGENTS.md");
  });

  test("names the first match and the other files ahead of AGENTS.md", () => {
    const root = makeRepo({ "AGENTS.md": BODY, ".cursorrules": "x\n", ".rules": "y\n" });
    const f = zedShadowRule.check(docAt(root, "AGENTS.md"));
    expect(f[0]!.message).toStartWith("Zed reads .rules instead");
    expect(f[0]!.message).toContain("Also ahead of AGENTS.md: .cursorrules.");
  });

  for (const name of [".windsurfrules", ".github/copilot-instructions.md", "AGENT.md"]) {
    test(`${name} shadows the root AGENTS.md`, () => {
      const root = makeRepo({ "AGENTS.md": BODY, [name]: "x\n" });
      const f = zedShadowRule.check(docAt(root, "AGENTS.md"));
      expect(f[0]!.message).toContain(`Zed reads ${name}`);
    });
  }

  test("a .clinerules directory is not a Zed rules file", () => {
    const root = makeRepo({ "AGENTS.md": BODY, ".clinerules/style.md": "x\n" });
    expect(zedShadowRule.check(docAt(root, "AGENTS.md"))).toEqual([]);
  });

  test("only checks the AGENTS.md at the repo root", () => {
    const root = makeRepo({ ".cursorrules": "x\n", "packages/web/AGENTS.md": BODY });
    expect(zedShadowRule.check(docAt(root, "packages/web/AGENTS.md"))).toEqual([]);
  });
});

describe("AMC-CODEX-CHAIN", () => {
  /** Markdown of exactly n bytes. */
  const sized = (n: number) => "# Doc\n\n" + "x".repeat(n - 7);

  test("no findings when the chain fits the cap", () => {
    const root = makeRepo({ "AGENTS.md": sized(9000), "packages/web/AGENTS.md": sized(9000) });
    expect(codexChainRule.check(docAt(root, "packages/web/AGENTS.md", sized(9000)))).toEqual([]);
  });

  test("warns with byte numbers when the chain root..D exceeds the cap", () => {
    const root = makeRepo({
      "AGENTS.md": sized(20000),
      "packages/AGENTS.md": sized(10000),
      "packages/web/AGENTS.md": sized(5000),
    });
    const f = codexChainRule.check(docAt(root, "packages/web/AGENTS.md", sized(5000)));
    expect(f.length).toBe(1);
    expect(f[0]!.ruleId).toBe("AMC-CODEX-CHAIN");
    expect(f[0]!.severity).toBe("warn");
    expect(f[0]!.message).toContain("35000 bytes in 3 files");
    expect(f[0]!.message).toContain("32768-byte");
    expect(f[0]!.message).toContain("truncates packages/web/AGENTS.md to 2768 of 5000 bytes");
  });

  test("names files dropped entirely once the cap is reached", () => {
    const root = makeRepo({
      "AGENTS.md": sized(30000),
      "packages/AGENTS.md": sized(5000),
      "packages/web/AGENTS.md": sized(5000),
    });
    const f = codexChainRule.check(docAt(root, "packages/web/AGENTS.md", sized(5000)));
    expect(f[0]!.message).toContain("truncates packages/AGENTS.md to 2768 of 5000 bytes");
    expect(f[0]!.message).toContain("drops packages/web/AGENTS.md (5000 bytes)");
  });

  test("uses the linted content's size for this file", () => {
    const root = makeRepo({ "AGENTS.md": sized(30000), "pkg/AGENTS.md": "# tiny\n" });
    const f = codexChainRule.check(docAt(root, "pkg/AGENTS.md", sized(5000)));
    expect(f[0]!.message).toContain("35000 bytes");
  });

  test("leaves a single oversized file to XP-007", () => {
    const root = makeRepo({ "AGENTS.md": sized(40000) });
    expect(codexChainRule.check(docAt(root, "AGENTS.md", sized(40000)))).toEqual([]);
  });

  test("an AGENTS.override.md in a parent counts instead of its AGENTS.md", () => {
    const root = makeRepo({
      "AGENTS.md": "# small\n",
      "AGENTS.override.md": sized(30000),
      "packages/web/AGENTS.md": sized(5000),
    });
    const f = codexChainRule.check(docAt(root, "packages/web/AGENTS.md", sized(5000)));
    expect(f[0]!.message).toContain("35000 bytes in 2 files");
  });

  test("notes an AGENTS.override.md in the same directory", () => {
    const root = makeRepo({ "AGENTS.md": BODY, "AGENTS.override.md": "# o\n" });
    const f = codexChainRule.check(docAt(root, "AGENTS.md"));
    expect(f.length).toBe(1);
    expect(f[0]!.message).toStartWith("Codex reads AGENTS.override.md instead of this AGENTS.md");
  });

  test("checks the chain for a linted AGENTS.override.md too", () => {
    const root = makeRepo({ "AGENTS.md": sized(30000), "pkg/AGENTS.override.md": sized(5000) });
    const f = codexChainRule.check(docAt(root, "pkg/AGENTS.override.md", sized(5000)));
    expect(f[0]!.message).toContain("pkg/AGENTS.override.md");
  });

  test("shares XP-007's maxBytes, or takes its own", () => {
    const root = makeRepo({ "AGENTS.md": sized(600), "pkg/AGENTS.md": sized(600) });
    const file = join(root, "pkg", "AGENTS.md");
    const ids = (cfg: Record<string, Record<string, unknown>>) =>
      lint(sized(600), { filename: file, root, ruleConfig: cfg }).findings.map((f) => f.ruleId);
    expect(ids({})).not.toContain("AMC-CODEX-CHAIN");
    expect(ids({ "XP-007": { maxBytes: 1000 } })).toContain("AMC-CODEX-CHAIN");
    expect(ids({ "AMC-CODEX-CHAIN": { maxBytes: 1000 } })).toContain("AMC-CODEX-CHAIN");
  });
});
