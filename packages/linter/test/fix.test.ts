import { test, expect, describe } from "bun:test";
import { applyFixes } from "../src/fix.ts";

describe("applyFixes", () => {
  test("strips trailing whitespace from each line", () => {
    const out = applyFixes("# Title   \n\nText\t\n");
    expect(out.content).toBe("# Title\n\nText\n");
    expect(out.changed).toBe(true);
    expect(out.applied).toContain("trailing-whitespace");
  });

  test("ensures a single trailing newline", () => {
    expect(applyFixes("# Title").content).toBe("# Title\n");
    expect(applyFixes("# Title\n\n\n").content).toBe("# Title\n");
  });

  test("wraps a bare command line in a fenced block", () => {
    const input = "## Setup\n\nbun install --frozen-lockfile\n\nDone.\n";
    const out = applyFixes(input);
    expect(out.content).toContain("```bash\nbun install --frozen-lockfile\n```");
    expect(out.applied).toContain("wrap-bare-command");
  });

  test("does not wrap commands already inside a fence", () => {
    const input = "## Setup\n\n```bash\nbun install\n```\n";
    const out = applyFixes(input);
    expect(out.content).toBe(input);
    expect(out.changed).toBe(false);
  });

  test("does not touch prose lines that merely mention a tool", () => {
    const input = "We use bun for everything in this repo.\n";
    const out = applyFixes(input);
    expect(out.content).toBe(input);
    expect(out.changed).toBe(false);
  });

  test("preserves CRLF line endings when fixing", () => {
    const out = applyFixes("# Title   \r\n\r\nbun install\r\n\r\nText\t\r\n");
    expect(out.content).toBe(
      "# Title\r\n\r\n```bash\r\nbun install\r\n```\r\n\r\nText\r\n",
    );
    expect(out.content.replace(/\r\n/g, "")).not.toContain("\n");
  });

  test("normalizes the final newline of a CRLF file to CRLF", () => {
    expect(applyFixes("# Title\r\n\r\nText").content).toBe("# Title\r\n\r\nText\r\n");
    expect(applyFixes("# Title\r\n\r\n\r\n").content).toBe("# Title\r\n");
  });

  test("leaves a clean CRLF file unchanged", () => {
    const input = "# Title\r\n\r\n```bash\r\nbun install\r\n```\r\n";
    const out = applyFixes(input);
    expect(out.content).toBe(input);
    expect(out.changed).toBe(false);
  });

  test("does not wrap commands inside a fence that contains another fence char", () => {
    const input = [
      "```text",
      "~~~",
      "```",
      "",
      "```bash",
      "npm ci",
      "",
      "npm test",
      "",
      "npm run build",
      "```",
      "",
    ].join("\n");
    const out = applyFixes(input);
    expect(out.content).toBe(input);
    expect(out.changed).toBe(false);
  });

  test("reports changed=false when nothing to fix", () => {
    const input = "# Title\n\nClean.\n";
    const out = applyFixes(input);
    expect(out.changed).toBe(false);
    expect(out.applied).toEqual([]);
  });
});
