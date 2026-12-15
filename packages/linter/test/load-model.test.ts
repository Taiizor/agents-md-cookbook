import { test, expect, describe, afterEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  VERIFIED,
  explainLoad,
  type LoadReport,
  type ToolLoad,
} from "../src/load-model.ts";

const BODY = "# Project\n\nRun `bun test`.\n";
const repos: string[] = [];

/** Build a temp repo from { relPath: content }; keys ending in "/" become directories. */
function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "amc-load-model-"));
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

afterEach(() => {
  for (const root of repos.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** Markdown of exactly n bytes. */
const sized = (n: number) => "# Doc\n\n" + "x".repeat(n - 7);

function explain(root: string, rel: string): LoadReport {
  return explainLoad(join(root, rel), root);
}

function tool(report: LoadReport, name: string): ToolLoad {
  const found = report.tools.find((t) => t.tool === name);
  if (!found) throw new Error(`no ${name} in report`);
  return found;
}

function statuses(report: LoadReport): Record<string, string> {
  return Object.fromEntries(report.tools.map((t) => [t.tool, t.status]));
}

const TOOLS = [
  "Claude Code",
  "OpenAI Codex",
  "Copilot cloud agent",
  "Copilot in VS Code",
  "Grok Build",
  "Devin Desktop",
  "Zed",
  "Cline",
  "Amp",
  "opencode",
  "Google Jules",
  "Antigravity",
  "Gemini CLI",
  "Aider",
];

describe("load model", () => {
  test("VERIFIED matches COMPATIBILITY.md's last-verified date", () => {
    const compat = readFileSync(join(import.meta.dir, "..", "..", "..", "COMPATIBILITY.md"), "utf8");
    expect(compat).toContain(`**Last verified:** ${VERIFIED}`);
  });

  test("reports every tool in a stable order", () => {
    const root = makeRepo({ "AGENTS.md": BODY });
    expect(explain(root, "AGENTS.md").tools.map((t) => t.tool)).toEqual(TOOLS);
  });

  test("a plain root AGENTS.md: native tools LOADED, opt-in tools NOT LOADED", () => {
    const root = makeRepo({ "AGENTS.md": BODY });
    const report = explain(root, "AGENTS.md");
    expect(report.rel).toBe("AGENTS.md");
    const expected: Record<string, string> = Object.fromEntries(TOOLS.map((t) => [t, "LOADED"]));
    expected["Gemini CLI"] = "NOT LOADED";
    expected["Aider"] = "NOT LOADED";
    expect(statuses(report)).toEqual(expected);
  });

  test("every status other than LOADED carries a one-line fix", () => {
    const root = makeRepo({
      "CLAUDE.md": "# c\n",
      ".cursorrules": "x\n",
      "AGENTS.md": sized(31000),
      "packages/web/AGENTS.md": sized(30000),
    });
    for (const rel of ["AGENTS.md", "packages/web/AGENTS.md"]) {
      for (const t of explain(root, rel).tools) {
        if (t.status === "LOADED") expect(t.fix).toBeUndefined();
        else expect(t.fix, `${t.tool} ${t.status}`).toBeTruthy();
      }
    }
  });

  describe("Claude Code", () => {
    test("SHADOWED by a CLAUDE.md without an import", () => {
      const root = makeRepo({ "AGENTS.md": BODY, "CLAUDE.md": "# c\n" });
      const t = tool(explain(root, "AGENTS.md"), "Claude Code");
      expect(t.status).toBe("SHADOWED");
      expect(t.detail).toContain("CLAUDE.md");
      expect(t.fix).toContain("@AGENTS.md");
      expect(t.fix).toContain("claude-md-and-agents-md");
    });

    test("SHADOWED by CLAUDE.local.md mentions it is personal", () => {
      const root = makeRepo({ "AGENTS.md": BODY, "CLAUDE.local.md": "# mine\n" });
      const t = tool(explain(root, "AGENTS.md"), "Claude Code");
      expect(t.status).toBe("SHADOWED");
      expect(t.detail).toContain("personal");
    });

    test("LOADED via @import", () => {
      const root = makeRepo({ "AGENTS.md": BODY, "CLAUDE.md": "@AGENTS.md\n" });
      const t = tool(explain(root, "AGENTS.md"), "Claude Code");
      expect(t.status).toBe("LOADED");
      expect(t.detail).toBe("loaded via @import in CLAUDE.md");
    });

    test("nested file LOADED when Claude reads a file there", () => {
      const root = makeRepo({ "packages/web/AGENTS.md": BODY });
      const t = tool(explain(root, "packages/web/AGENTS.md"), "Claude Code");
      expect(t.status).toBe("LOADED");
      expect(t.detail).toContain("packages/web");
    });
  });

  describe("OpenAI Codex", () => {
    test("LOADED with the chain size", () => {
      const root = makeRepo({ "AGENTS.md": sized(4096), "packages/web/AGENTS.md": sized(5222) });
      const t = tool(explain(root, "packages/web/AGENTS.md"), "OpenAI Codex");
      expect(t.status).toBe("LOADED");
      expect(t.detail).toBe("chain of 2 files, 9.1 KiB of 32 KiB");
    });

    test("SHADOWED by AGENTS.override.md in the same directory", () => {
      const root = makeRepo({ "AGENTS.md": BODY, "AGENTS.override.md": "# o\n" });
      const t = tool(explain(root, "AGENTS.md"), "OpenAI Codex");
      expect(t.status).toBe("SHADOWED");
      expect(t.detail).toContain("AGENTS.override.md");
    });

    test("PARTIAL when the cap truncates this file", () => {
      const root = makeRepo({ "AGENTS.md": sized(30000), "pkg/AGENTS.md": sized(5000) });
      const t = tool(explain(root, "pkg/AGENTS.md"), "OpenAI Codex");
      expect(t.status).toBe("PARTIAL");
      expect(t.detail).toContain("2768 of 5000 bytes");
      expect(t.fix).toContain("project_doc_max_bytes");
    });

    test("NOT LOADED when the files above already fill the cap", () => {
      const root = makeRepo({
        "AGENTS.md": sized(30000),
        "pkg/AGENTS.md": sized(5000),
        "pkg/web/AGENTS.md": sized(1000),
      });
      const t = tool(explain(root, "pkg/web/AGENTS.md"), "OpenAI Codex");
      expect(t.status).toBe("NOT LOADED");
      expect(t.fix).toContain("project_doc_max_bytes");
    });

    test("honors a custom cap", () => {
      const root = makeRepo({ "AGENTS.md": sized(900), "pkg/AGENTS.md": sized(900) });
      const report = explainLoad(join(root, "pkg", "AGENTS.md"), root, undefined, {
        codexMaxBytes: 1000,
      });
      expect(tool(report, "OpenAI Codex").status).toBe("PARTIAL");
    });
  });

  describe("Zed", () => {
    test("SHADOWED by an earlier rules file at the root", () => {
      const root = makeRepo({ "AGENTS.md": BODY, ".cursorrules": "x\n" });
      const t = tool(explain(root, "AGENTS.md"), "Zed");
      expect(t.status).toBe("SHADOWED");
      expect(t.detail).toContain(".cursorrules");
    });

    test("NOT LOADED for a nested file", () => {
      const root = makeRepo({ "AGENTS.md": BODY, "packages/web/AGENTS.md": BODY });
      const t = tool(explain(root, "packages/web/AGENTS.md"), "Zed");
      expect(t.status).toBe("NOT LOADED");
      expect(t.detail).toBe("Zed only reads project-root instruction files");
    });
  });

  test("a nested file: nearest-wins tools LOADED, root-only tools NOT LOADED, Antigravity PARTIAL", () => {
    const root = makeRepo({ "AGENTS.md": BODY, "packages/web/AGENTS.md": BODY });
    const s = statuses(explain(root, "packages/web/AGENTS.md"));
    for (const name of ["Copilot cloud agent", "Copilot in VS Code", "Grok Build", "Devin Desktop", "Amp", "opencode"]) {
      expect(s[name], name).toBe("LOADED");
    }
    expect(s["Cline"]).toBe("NOT LOADED");
    expect(s["Google Jules"]).toBe("NOT LOADED");
    expect(s["Antigravity"]).toBe("PARTIAL");
  });

  test("Antigravity is PARTIAL when the file is over 24,000 bytes", () => {
    const root = makeRepo({ "AGENTS.md": sized(24001) });
    const t = tool(explain(root, "AGENTS.md"), "Antigravity");
    expect(t.status).toBe("PARTIAL");
    expect(t.detail).toContain("24,000 bytes");
    const ok = makeRepo({ "AGENTS.md": sized(24000) });
    expect(tool(explain(ok, "AGENTS.md"), "Antigravity").status).toBe("LOADED");
  });

  describe("Gemini CLI", () => {
    test("NOT LOADED by default, with the settings.json fix", () => {
      const root = makeRepo({ "AGENTS.md": BODY });
      const t = tool(explain(root, "AGENTS.md"), "Gemini CLI");
      expect(t.status).toBe("NOT LOADED");
      expect(t.fix).toContain(".gemini/settings.json");
    });

    for (const [label, settings] of [
      ["an array", '{ "context": { "fileName": ["AGENTS.md", "GEMINI.md"] } }'],
      ["a string", '{ "context": { "fileName": "AGENTS.md" } }'],
      ["the legacy key", '{ "contextFileName": ["AGENTS.md"] }'],
      ["comments", '{\n  // use AGENTS.md\n  "context": { "fileName": ["AGENTS.md"] }\n}'],
    ] as const) {
      test(`LOADED when context.fileName lists AGENTS.md (${label})`, () => {
        const root = makeRepo({ "AGENTS.md": BODY, ".gemini/settings.json": settings });
        expect(tool(explain(root, "AGENTS.md"), "Gemini CLI").status).toBe("LOADED");
      });
    }

    test("NOT LOADED when settings.json names other files only", () => {
      const root = makeRepo({
        "AGENTS.md": BODY,
        ".gemini/settings.json": '{ "context": { "fileName": ["GEMINI.md"] } }',
      });
      expect(tool(explain(root, "AGENTS.md"), "Gemini CLI").status).toBe("NOT LOADED");
    });
  });

  describe("Aider", () => {
    test("LOADED when .aider.conf.yml reads the file", () => {
      const root = makeRepo({ "AGENTS.md": BODY, ".aider.conf.yml": "read: AGENTS.md\n" });
      const t = tool(explain(root, "AGENTS.md"), "Aider");
      expect(t.status).toBe("LOADED");
      expect(t.detail).toContain(".aider.conf.yml");
    });

    test("LOADED for a nested file listed under read:", () => {
      const root = makeRepo({
        "packages/web/AGENTS.md": BODY,
        ".aider.conf.yml": "read:\n  - CONVENTIONS.md\n  - packages/web/AGENTS.md\n",
      });
      expect(tool(explain(root, "packages/web/AGENTS.md"), "Aider").status).toBe("LOADED");
    });

    test("NOT LOADED when read: names a different file", () => {
      const root = makeRepo({
        "AGENTS.md": BODY,
        "packages/web/AGENTS.md": BODY,
        ".aider.conf.yml": "read: AGENTS.md\n",
      });
      const t = tool(explain(root, "packages/web/AGENTS.md"), "Aider");
      expect(t.status).toBe("NOT LOADED");
      expect(t.detail).toBe(".aider.conf.yml does not list this file under read:");
      expect(t.fix).toContain("read: packages/web/AGENTS.md");
    });
  });

  describe("file names and locations", () => {
    test("AGENTS.override.md is read by Codex only", () => {
      const root = makeRepo({ "AGENTS.override.md": BODY });
      const s = statuses(explain(root, "AGENTS.override.md"));
      expect(s["OpenAI Codex"]).toBe("LOADED");
      expect(s["Claude Code"]).toBe("NOT LOADED");
      expect(s["Zed"]).toBe("NOT LOADED");
    });

    test("AGENTS.local.md is read by Devin Desktop only", () => {
      const root = makeRepo({ "AGENTS.local.md": BODY });
      const report = explain(root, "AGENTS.local.md");
      expect(tool(report, "Devin Desktop").status).toBe("LOADED");
      expect(tool(report, "Claude Code").status).toBe("NOT LOADED");
      expect(tool(report, "OpenAI Codex").detail).toContain("AGENTS.local.md");
    });

    test("skips files that are not AGENTS.md variants", () => {
      const root = makeRepo({ "NOTES.md": BODY });
      const report = explain(root, "NOTES.md");
      expect(report.tools).toEqual([]);
      expect(report.skipped).toContain("AGENTS.md");
    });

    test("skips a file outside the repo root", () => {
      const root = makeRepo({ "README.md": "# r\n" });
      const other = makeRepo({ "AGENTS.md": BODY });
      const report = explainLoad(join(other, "AGENTS.md"), root);
      expect(report.rel).toBeNull();
      expect(report.tools).toEqual([]);
      expect(report.skipped).toContain("outside");
    });

    test("a relative filename outside the cwd resolves against the root", () => {
      const root = makeRepo({ "AGENTS.md": BODY, "CLAUDE.md": "# c\n" });
      const report = explainLoad("AGENTS.md", root);
      expect(report.rel).toBe("AGENTS.md");
      expect(tool(report, "Claude Code").status).toBe("SHADOWED");
    });
  });
});
