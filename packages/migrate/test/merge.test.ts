import { test, expect, describe } from "bun:test";
import { mergeSections, hashBody, extractHeadings } from "../src/merge";

describe("extractHeadings", () => {
  test("collects ATX headings ignoring those inside fenced code blocks", () => {
    const md = "# Title\n\n```\n# not a heading\n```\n\n## Real Section\n";
    expect(extractHeadings(md)).toEqual(["# Title", "## Real Section"]);
  });
});

describe("hashBody", () => {
  test("is stable and ignores leading/trailing whitespace", () => {
    expect(hashBody("  hello\n")).toBe(hashBody("hello"));
    expect(hashBody("a")).not.toBe(hashBody("b"));
  });
});

describe("mergeSections", () => {
  test("appends a new section to existing content", () => {
    const existing = "# AGENTS.md\n\n## Setup\n\nRun bun install.\n";
    const additions = "## Testing\n\nRun bun test.\n";
    const merged = mergeSections(existing, additions);
    expect(merged).toContain("## Setup");
    expect(merged).toContain("## Testing");
    expect(merged.trimEnd().endsWith("Run bun test.")).toBe(true);
  });

  test("does not duplicate a section already present by heading + content", () => {
    const existing = "# AGENTS.md\n\n## Testing\n\nRun bun test.\n";
    const additions = "## Testing\n\nRun bun test.\n";
    const merged = mergeSections(existing, additions);
    const occurrences = merged.split("## Testing").length - 1;
    expect(occurrences).toBe(1);
  });

  test("keeps a same-named heading whose body differs", () => {
    const existing = "## Testing\n\nRun bun test.\n";
    const additions = "## Testing\n\nRun the e2e suite too.\n";
    const merged = mergeSections(existing, additions);
    expect(merged).toContain("Run bun test.");
    expect(merged).toContain("Run the e2e suite too.");
  });

  test("merging into empty existing returns the additions", () => {
    expect(mergeSections("", "## A\n\nbody\n").trim()).toBe("## A\n\nbody");
  });

  test("does not duplicate a headingless preamble block on re-merge", () => {
    // A bare rule file (e.g. plain .cursorrules) renders as headingless preamble.
    const bare = "Root cursor rule.\n";
    const first = mergeSections("# AGENTS.md\n", bare);
    const second = mergeSections(first, bare);
    const third = mergeSections(second, bare);
    expect(second.split("Root cursor rule.").length - 1).toBe(1);
    expect(third.split("Root cursor rule.").length - 1).toBe(1);
  });

  test("does not re-append a bare block a previous merge placed under an existing section", () => {
    // The first merge appends the bare block after "Do not delete me.", inside the
    // "## Hand written" section, so a per-section hash alone cannot see it.
    const existing = "# AGENTS.md\n\n## Hand written\n\nDo not delete me.\n";
    const bare = "Cursor rule.\n";
    const first = mergeSections(existing, bare);
    const second = mergeSections(first, bare);
    expect(second).toBe(first);
    expect(second.split("Cursor rule.").length - 1).toBe(1);
  });

  test("does not re-append a headed section followed by other appended content", () => {
    const existing = "# AGENTS.md\n\n## Frontend\n\nFrontend rule.\n\nLater bare rule.\n";
    const merged = mergeSections(existing, "## Frontend\n\nFrontend rule.\n");
    expect(merged).toBe(existing);
  });

  test("treats CRLF and LF line endings as the same content", () => {
    const existing = "# AGENTS.md\r\n\r\n## Hand\r\n\r\nNote.\r\n\r\nRule one.\r\nRule two.\r\n";
    const merged = mergeSections(existing, "Rule one.\nRule two.\n");
    expect(merged).toBe(existing);
  });

  test("does not treat a partial line match as already present", () => {
    const existing = "# AGENTS.md\n\nUse tabs. Always.\n";
    const merged = mergeSections(existing, "Use tabs.\n");
    expect(merged.split("Use tabs.").length - 1).toBe(2);
  });

  test("appends a distinct headingless preamble block", () => {
    const existing = "# AGENTS.md\n\nFirst bare rule.\n";
    const merged = mergeSections(existing, "Second bare rule.\n");
    expect(merged).toContain("First bare rule.");
    expect(merged).toContain("Second bare rule.");
  });
});
