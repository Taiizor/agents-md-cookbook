import { test, expect, describe, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { run } from "../src/cli";
import pkg from "../package.json";

const cliSrc = join(import.meta.dir, "..", "src", "cli.ts");

let dir: string;
let logs: string[];
let errors: string[];
let origLog: typeof console.log;
let origError: typeof console.error;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cli-"));
  logs = [];
  errors = [];
  origLog = console.log;
  origError = console.error;
  console.log = (...args: unknown[]) => {
    logs.push(args.map(String).join(" "));
  };
  console.error = (...args: unknown[]) => {
    errors.push(args.map(String).join(" "));
  };
});
afterEach(() => {
  console.log = origLog;
  console.error = origError;
  rmSync(dir, { recursive: true, force: true });
});

describe("cli run", () => {
  test("writes AGENTS.md and reports a summary", async () => {
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    const code = await run(["--root", dir]);
    expect(code).toBe(0);
    const out = join(dir, "AGENTS.md");
    expect(existsSync(out)).toBe(true);
    expect(readFileSync(out, "utf8")).toContain("Cursor rule.");
    expect(logs.join("\n")).toContain("AGENTS.md");
  });

  test("--dry-run prints output but does not write a file", async () => {
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    const code = await run(["--root", dir, "--dry-run"]);
    expect(code).toBe(0);
    expect(existsSync(join(dir, "AGENTS.md"))).toBe(false);
    expect(logs.join("\n")).toContain("Cursor rule.");
  });

  test("--dry-run summary says it would write instead of claiming it wrote", async () => {
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    await run(["--root", dir, "--dry-run"]);
    const printed = logs.join("\n");
    expect(printed).toContain("Would write: AGENTS.md");
    expect(printed).not.toContain("Wrote:");
  });

  for (const flag of ["--help", "-h"]) {
    test(`${flag} prints usage, exits 0 and writes nothing`, async () => {
      writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
      const code = await run(["--root", dir, flag]);
      expect(code).toBe(0);
      expect(existsSync(join(dir, "AGENTS.md"))).toBe(false);
      const printed = logs.join("\n");
      expect(printed).toContain("Usage:");
      expect(printed).toContain("--dry-run");
      expect(printed).not.toContain("Cursor rule.");
    });
  }

  for (const flag of ["--version", "-v"]) {
    test(`${flag} prints the package version, exits 0 and writes nothing`, async () => {
      writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
      const code = await run(["--root", dir, flag]);
      expect(code).toBe(0);
      expect(existsSync(join(dir, "AGENTS.md"))).toBe(false);
      expect(logs.join("\n").trim()).toBe(pkg.version);
    });
  }

  test("an unknown flag prints an error and usage, exits non-zero and writes nothing", async () => {
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    const code = await run(["--root", dir, "--bogus"]);
    expect(code).not.toBe(0);
    expect(existsSync(join(dir, "AGENTS.md"))).toBe(false);
    const printed = errors.join("\n");
    expect(printed).toContain("--bogus");
    expect(printed).toContain("Usage:");
  });

  test("an unexpected positional argument is rejected instead of being ignored", async () => {
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    const code = await run(["--root", dir, "stray"]);
    expect(code).not.toBe(0);
    expect(existsSync(join(dir, "AGENTS.md"))).toBe(false);
    expect(errors.join("\n")).toContain("stray");
  });

  test("merges into an existing nested AGENTS.md and stays idempotent on re-run", async () => {
    mkdirSync(join(dir, "frontend"), { recursive: true });
    writeFileSync(join(dir, "frontend", "AGENTS.md"), "# AGENTS.md\n\nHand-written frontend note.\n");
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "fe.mdc"),
      "---\nglobs: frontend/**\n---\nFrontend rule.\n",
    );
    expect(await run(["--root", dir])).toBe(0);
    expect(await run(["--root", dir])).toBe(0);
    const nested = readFileSync(join(dir, "frontend", "AGENTS.md"), "utf8");
    expect(nested).toContain("Hand-written frontend note.");
    expect(nested.split("Frontend rule.").length - 1).toBe(1);
  });

  test("runs as a script under bun (entry guard) and writes AGENTS.md", () => {
    writeFileSync(join(dir, ".cursorrules"), "Script rule.\n");
    const res = spawnSync(process.execPath, [cliSrc, "--root", dir], { encoding: "utf8" });
    expect(res.status).toBe(0);
    expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toContain("Script rule.");
  });

  test("a runtime failure prints only the error message and exits 1", () => {
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    // --out names an existing directory, so reading/writing it fails with EISDIR.
    mkdirSync(join(dir, "out-dir"));
    const res = spawnSync(process.execPath, [cliSrc, "--root", dir, "--out", "out-dir"], {
      encoding: "utf8",
    });
    expect(res.status).toBe(1);
    const stderr = res.stderr.trim();
    expect(stderr).toContain("EISDIR");
    expect(stderr.split("\n")).toHaveLength(1);
  });

  test("--format json emits parseable JSON with warnings", async () => {
    // create the nested file properly
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "x.mdc"),
      "---\nglobs: '**/*.test.ts'\n---\nTest rule.\n",
    );
    const code = await run(["--root", dir, "--dry-run", "--format", "json"]);
    expect(code).toBe(0);
    const printed = logs.join("\n");
    const parsed = JSON.parse(printed);
    expect(parsed.rootAgentsMd).toContain("Test rule.");
    expect(Array.isArray(parsed.warnings)).toBe(true);
  });

  test("--out writes to a custom filename", async () => {
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    const code = await run(["--root", dir, "--out", "GUIDE.md"]);
    expect(code).toBe(0);
    expect(existsSync(join(dir, "GUIDE.md"))).toBe(true);
  });

  test("--only restricts formats", async () => {
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    writeFileSync(join(dir, "CLAUDE.md"), "Claude rule.\n");
    await run(["--root", dir, "--only", "cursor", "--dry-run"]);
    const printed = logs.join("\n");
    expect(printed).toContain("Cursor rule.");
    expect(printed).not.toContain("Claude rule.");
  });

  test("reports exit code 0 and a 'no sources' note when nothing is found", async () => {
    const code = await run(["--root", dir]);
    expect(code).toBe(0);
    expect(logs.join("\n").toLowerCase()).toContain("no ");
  });

  test("writes nested AGENTS.md files unless --no-nested", async () => {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "fe.mdc"),
      "---\nglobs: frontend/**\n---\nFrontend rule.\n",
    );
    await run(["--root", dir]);
    expect(existsSync(join(dir, "frontend", "AGENTS.md"))).toBe(true);
  });
});
