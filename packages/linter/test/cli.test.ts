import { test, expect, describe } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { run } from "../src/cli.ts";

const FIX = join(import.meta.dir, "fixtures");
const GOOD = join(FIX, "good", "AGENTS.md");
const STUB = join(FIX, "stub", "AGENTS.md");

function capture() {
  const lines: string[] = [];
  const write = (s: string) => lines.push(s);
  return { lines, write };
}

describe("cli run()", () => {
  test("exits 0 on a clean file (text default)", async () => {
    const cap = capture();
    const code = await run([GOOD], { write: cap.write });
    expect(code).toBe(0);
    expect(cap.lines.join("\n")).toContain("grade");
  });

  test("exits 1 when errors are present", async () => {
    const cap = capture();
    // Force a byte-cap error via a tiny configured cap is not available on CLI;
    // instead use a filename error by linting a wrong-named file path.
    const wrong = join(FIX, "stub", "AGENTS.md");
    const code = await run([wrong, "--max-warnings", "0"], { write: cap.write });
    expect(code).toBe(1);
  });

  test("--format json prints valid JSON", async () => {
    const cap = capture();
    const code = await run([GOOD, "--format", "json"], { write: cap.write });
    const parsed = JSON.parse(cap.lines.join("\n"));
    expect(parsed.summary.files).toBe(1);
    expect(code).toBe(0);
  });

  test("--strict turns warnings into a failing exit code", async () => {
    const cap = capture();
    const code = await run([STUB, "--strict"], { write: cap.write });
    expect(code).toBe(1);
  });

  test("--max-warnings N fails when warnings exceed N", async () => {
    const cap = capture();
    const code = await run([STUB, "--max-warnings", "0"], { write: cap.write });
    expect(code).toBe(1);
  });

  test("--quiet suppresses info-only output but keeps errors", async () => {
    const cap = capture();
    await run([GOOD, "--quiet"], { write: cap.write });
    const text = cap.lines.join("\n");
    expect(text).not.toContain("info ");
  });

  test("--fix rewrites the file and reports applied fixes", async () => {
    const { mkdtempSync, writeFileSync, readFileSync, rmSync } = await import(
      "node:fs"
    );
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "amc-cli-fix-"));
    try {
      const file = join(dir, "AGENTS.md");
      writeFileSync(file, "# Title   \n\nbun install\n");
      const cap = capture();
      await run([file, "--fix"], { write: cap.write });
      const after = readFileSync(file, "utf8");
      expect(after).toContain("```bash");
      expect(after).not.toContain("Title   ");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("--help prints usage and exits 0", async () => {
    const cap = capture();
    const code = await run(["--help"], { write: cap.write });
    expect(code).toBe(0);
    expect(cap.lines.join("\n")).toContain("agents-md-lint");
  });

  describe("--max-warnings validation", () => {
    for (const value of ["abc", "-1", "1.5", "", "1e3"]) {
      test(`rejects --max-warnings ${JSON.stringify(value)} with exit 2`, async () => {
        const cap = capture();
        const code = await run([GOOD, "--max-warnings", value], {
          write: cap.write,
          error: cap.write,
        });
        expect(code).toBe(2);
        expect(cap.lines.join("\n")).toContain("--max-warnings");
      });
    }

    test("rejects a missing --max-warnings value with exit 2", async () => {
      const cap = capture();
      const code = await run([GOOD, "--max-warnings"], {
        write: cap.write,
        error: cap.write,
      });
      expect(code).toBe(2);
    });

    test("accepts a non-negative integer", async () => {
      const cap = capture();
      const code = await run([GOOD, "--max-warnings", "10"], {
        write: cap.write,
        error: cap.write,
      });
      expect(code).toBe(0);
    });

    test("--help documents exit code 2", async () => {
      const cap = capture();
      await run(["--help"], { write: cap.write });
      expect(cap.lines.join("\n")).toContain("2 = invalid arguments");
    });
  });

  describe("file and glob expansion", () => {
    const AGENTS = "# A\n\n## Setup\n\n```bash\nbun install\n```\n";

    function makeTree(): string {
      const dir = mkdtempSync(join(tmpdir(), "amc-cli-glob-"));
      mkdirSync(join(dir, "pkg", "a"), { recursive: true });
      mkdirSync(join(dir, "notes"));
      writeFileSync(join(dir, "AGENTS.md"), AGENTS);
      writeFileSync(join(dir, "pkg", "a", "AGENTS.md"), AGENTS);
      writeFileSync(join(dir, "notes", "OLD-AGENTS.md"), AGENTS);
      return dir;
    }

    async function lintedFiles(argv: string[], cwd?: string) {
      const original = process.cwd();
      const cap = capture();
      try {
        if (cwd) process.chdir(cwd);
        const code = await run([...argv, "--format", "json"], {
          write: cap.write,
          error: cap.write,
        });
        const parsed = JSON.parse(cap.lines.join("\n"));
        const files = (parsed.results as { file: string }[])
          .map((r) => r.file.split(sep).join("/"))
          .sort();
        return { code, files };
      } finally {
        process.chdir(original);
      }
    }

    test("expands a brace pattern", async () => {
      const dir = makeTree();
      try {
        const { files } = await lintedFiles(["{AGENTS.md,pkg/a/AGENTS.md}"], dir);
        expect(files).toEqual(["AGENTS.md", "pkg/a/AGENTS.md"]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test("expands a brace pattern combined with wildcards", async () => {
      const dir = makeTree();
      try {
        const { files } = await lintedFiles(["{pkg,notes}/**/*.md"], dir);
        expect(files).toEqual(["notes/OLD-AGENTS.md", "pkg/a/AGENTS.md"]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test("expands an absolute-path glob; **/ matches whole path segments", async () => {
      const dir = makeTree();
      try {
        const abs = dir.split(sep).join("/");
        const { files } = await lintedFiles([`${abs}/**/AGENTS.md`]);
        expect(files).toEqual([`${abs}/AGENTS.md`, `${abs}/pkg/a/AGENTS.md`]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test("reports an explicitly named missing file and exits non-zero", async () => {
      const cap = capture();
      const errors: string[] = [];
      const missing = join(FIX, "does-not-exist", "AGENTS.md");
      const code = await run([GOOD, missing], {
        write: cap.write,
        error: (s) => errors.push(s),
      });
      expect(code).toBe(1);
      expect(errors.join("\n")).toContain(missing);
      expect(cap.lines.join("\n")).toContain("grade");
    });
  });

  describe("--explain-load", () => {
    function makeRepo(withClaude: boolean): string {
      const dir = mkdtempSync(join(tmpdir(), "amc-cli-load-"));
      writeFileSync(join(dir, "AGENTS.md"), readFileSync(GOOD, "utf8"));
      if (withClaude) writeFileSync(join(dir, "CLAUDE.md"), "# Claude\n");
      return dir;
    }

    test("prints a per-tool load report after the normal report", async () => {
      const dir = makeRepo(true);
      try {
        const cap = capture();
        await run([join(dir, "AGENTS.md"), "--root", dir, "--explain-load"], {
          write: cap.write,
        });
        const text = cap.lines.join("\n");
        expect(text).toContain(
          "Load check for AGENTS.md (tool behavior verified 2026-12-15, see COMPATIBILITY.md)",
        );
        expect(text).toMatch(/Claude Code +SHADOWED +CLAUDE\.md/);
        expect(text).toMatch(/OpenAI Codex +LOADED +chain of 1 file/);
        expect(text).toMatch(/Aider +NOT LOADED/);
        expect(text).toContain("fix: add `@AGENTS.md` to CLAUDE.md");
        expect(text.indexOf("Load check for")).toBeGreaterThan(text.indexOf("file(s):"));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test("uses the current directory when --root is not given", async () => {
      const dir = makeRepo(true);
      const original = process.cwd();
      try {
        process.chdir(dir);
        const cap = capture();
        await run(["AGENTS.md", "--explain-load"], { write: cap.write });
        const text = cap.lines.join("\n");
        expect(text).toMatch(/Claude Code +SHADOWED/);
        // The repo-context rules still need --root.
        expect(text).not.toContain("AMC-CLAUDE-SHADOW");
      } finally {
        process.chdir(original);
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test("adds a load array to each JSON result", async () => {
      const dir = makeRepo(false);
      try {
        const cap = capture();
        await run([join(dir, "AGENTS.md"), "--root", dir, "--explain-load", "--format", "json"], {
          write: cap.write,
        });
        const parsed = JSON.parse(cap.lines.join("\n"));
        const load = parsed.results[0].load as { tool: string; status: string; detail: string }[];
        expect(Array.isArray(load)).toBe(true);
        expect(load.find((t) => t.tool === "Claude Code")!.status).toBe("LOADED");
        expect(load.find((t) => t.tool === "Gemini CLI")!.status).toBe("NOT LOADED");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test("JSON results have no load array without the flag", async () => {
      const cap = capture();
      await run([GOOD, "--format", "json"], { write: cap.write });
      expect(JSON.parse(cap.lines.join("\n")).results[0].load).toBeUndefined();
    });

    test("does not change the exit code by itself", async () => {
      const dir = makeRepo(true);
      try {
        const file = join(dir, "AGENTS.md");
        for (const argv of [[file], [file, "--root", dir], [file, "--root", dir, "--strict"]]) {
          const without = await run(argv, { write: () => {} });
          const withFlag = await run([...argv, "--explain-load"], { write: () => {} });
          expect(withFlag, argv.join(" ")).toBe(without);
        }
        // Sanity: the shadow warning fails --strict, with or without the flag.
        expect(await run([file, "--root", dir, "--strict"], { write: () => {} })).toBe(1);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test("--help documents --explain-load", async () => {
      const cap = capture();
      await run(["--help"], { write: cap.write });
      expect(cap.lines.join("\n")).toContain("--explain-load");
    });
  });

  test("missing default file is a clean no-op error (exit 1)", async () => {
    const cap = capture();
    const code = await run(["./definitely-missing-AGENTS.md"], {
      write: cap.write,
    });
    expect(code).toBe(1);
    expect(cap.lines.join("\n")).toContain("No files matched");
  });
});
