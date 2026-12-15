import { test, expect, describe, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { convert } from "../src/orchestrator";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "idem-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("idempotency", () => {
  test("re-running over a written AGENTS.md produces no duplicate content", () => {
    writeFileSync(join(dir, "CONVENTIONS.md"), "## Code style\n\nUse type hints.\n");

    const first = convert({ root: dir, nested: true, dropManual: false });
    writeFileSync(join(dir, "AGENTS.md"), first.rootAgentsMd);

    const second = convert({ root: dir, nested: true, dropManual: false });
    const occurrences = second.rootAgentsMd.split("## Code style").length - 1;
    expect(occurrences).toBe(1);
    expect(second.rootAgentsMd.split("Use type hints.").length - 1).toBe(1);
  });

  test("preserves hand-written sections in an existing AGENTS.md", () => {
    writeFileSync(
      join(dir, "AGENTS.md"),
      "# AGENTS.md\n\n## Hand written\n\nDo not delete me.\n",
    );
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    const result = convert({ root: dir, nested: true, dropManual: false });
    expect(result.rootAgentsMd).toContain("Do not delete me.");
    expect(result.rootAgentsMd).toContain("Cursor rule.");
  });

  test("re-running over a hand-edited AGENTS.md produces no duplicates", () => {
    writeFileSync(
      join(dir, "AGENTS.md"),
      "# AGENTS.md\n\n## Hand written\n\nDo not delete me.\n",
    );
    writeFileSync(join(dir, ".cursorrules"), "Cursor rule.\n");
    for (let i = 0; i < 3; i++) {
      const result = convert({ root: dir, nested: true, dropManual: false });
      writeFileSync(join(dir, "AGENTS.md"), result.rootAgentsMd);
    }
    const content = readFileSync(join(dir, "AGENTS.md"), "utf8");
    expect(content).toContain("Do not delete me.");
    expect(content.split("Cursor rule.").length - 1).toBe(1);
  });

  test("re-running over a bare headingless rule file produces no duplicates", () => {
    // A plain .cursorrules has no markdown heading -> headingless preamble.
    writeFileSync(join(dir, ".cursorrules"), "Root cursor rule.\n");

    const first = convert({ root: dir, nested: true, dropManual: false });
    writeFileSync(join(dir, "AGENTS.md"), first.rootAgentsMd);

    const second = convert({ root: dir, nested: true, dropManual: false });
    writeFileSync(join(dir, "AGENTS.md"), second.rootAgentsMd);

    const third = convert({ root: dir, nested: true, dropManual: false });
    expect(second.rootAgentsMd.split("Root cursor rule.").length - 1).toBe(1);
    expect(third.rootAgentsMd.split("Root cursor rule.").length - 1).toBe(1);
  });

  test("merges nested output into an existing nested AGENTS.md instead of replacing it", () => {
    mkdirSync(join(dir, "frontend"), { recursive: true });
    writeFileSync(
      join(dir, "frontend", "AGENTS.md"),
      "# AGENTS.md\n\n## Hand written\n\nKeep me.\n",
    );
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "fe.mdc"),
      "---\nglobs: frontend/**\n---\nFrontend rule.\n",
    );

    const result = convert({ root: dir, nested: true, dropManual: false });
    const nested = result.nestedFiles.find((f) => f.path === "frontend/AGENTS.md")!;
    expect(nested.content).toContain("Keep me.");
    expect(nested.content).toContain("Frontend rule.");
    expect(nested.content.split("# AGENTS.md").length - 1).toBe(1);
  });

  test("re-running over written nested files produces no duplicate content", () => {
    mkdirSync(join(dir, "frontend"), { recursive: true });
    writeFileSync(join(dir, "frontend", "AGENTS.md"), "# AGENTS.md\n\nHand-written note.\n");
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "rules", "fe.mdc"),
      "---\nglobs: frontend/**\n---\n## Frontend\n\nFrontend rule.\n",
    );

    for (let i = 0; i < 3; i++) {
      const result = convert({ root: dir, nested: true, dropManual: false });
      for (const f of result.nestedFiles) writeFileSync(join(dir, f.path), f.content);
    }
    const content = readFileSync(join(dir, "frontend", "AGENTS.md"), "utf8");
    expect(content).toContain("Hand-written note.");
    expect(content.split("Frontend rule.").length - 1).toBe(1);
    expect(content.split("## Frontend").length - 1).toBe(1);
  });

  test("respects a custom out filename when checking for an existing file", () => {
    writeFileSync(join(dir, "CONVENTIONS.md"), "## Code style\n\nUse type hints.\n");
    const first = convert({ root: dir, out: "GUIDE.md", nested: true, dropManual: false });
    writeFileSync(join(dir, "GUIDE.md"), first.rootAgentsMd);
    const second = convert({ root: dir, out: "GUIDE.md", nested: true, dropManual: false });
    expect(second.rootAgentsMd.split("## Code style").length - 1).toBe(1);
  });
});
