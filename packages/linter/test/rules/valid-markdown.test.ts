import { test, expect, describe } from "bun:test";
import { parseDocument } from "../../src/document.ts";
import { validMarkdownRule } from "../../src/rules/valid-markdown.ts";

describe("AGM-001 valid-markdown", () => {
  test("passes on well-formed markdown", () => {
    const doc = parseDocument("# Title\n\nText.\n", { filename: "AGENTS.md" });
    expect(validMarkdownRule.check(doc)).toEqual([]);
  });

  test("flags an unterminated code fence", () => {
    const doc = parseDocument("# Title\n\n```bash\nbun test\n", {
      filename: "AGENTS.md",
    });
    const findings = validMarkdownRule.check(doc);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0]!.ruleId).toBe("AGM-001");
    expect(findings[0]!.severity).toBe("error");
  });

  test("flags the opening line of the unterminated fence", () => {
    const doc = parseDocument(
      "# Title\n\n```bash\nbun test\n```\n\nText.\n\n~~~\nbun build\n",
      { filename: "AGENTS.md" },
    );
    const findings = validMarkdownRule.check(doc);
    expect(findings.length).toBe(1);
    expect(findings[0]!.line).toBe(9);
  });

  test("passes when a longer fence contains a shorter fence line", () => {
    const doc = parseDocument(
      "# Title\n\n````markdown\nClose a block with:\n```\n````\n",
      { filename: "AGENTS.md" },
    );
    expect(validMarkdownRule.check(doc)).toEqual([]);
  });

  test("passes when a backtick fence contains a tilde line", () => {
    const doc = parseDocument("# Title\n\n```text\n~~~\n```\n", {
      filename: "AGENTS.md",
    });
    expect(validMarkdownRule.check(doc)).toEqual([]);
  });

  test("passes on fences inside blockquotes and list items", () => {
    const doc = parseDocument(
      "# Title\n\n> ```js\n> code\n> ```\n\n- item\n\n  ```bash\n  bun test\n  ```\n",
      { filename: "AGENTS.md" },
    );
    expect(validMarkdownRule.check(doc)).toEqual([]);
  });

  test("passes on a CRLF file with closed fences", () => {
    const doc = parseDocument("# Title\r\n\r\n```bash\r\nbun test\r\n```\r\n", {
      filename: "AGENTS.md",
    });
    expect(validMarkdownRule.check(doc)).toEqual([]);
  });

  test("flags an unterminated longer fence whose content ends in a shorter fence", () => {
    const doc = parseDocument(
      "# Title\n\n````markdown\n```bash\nbun install\n```\n",
      { filename: "AGENTS.md" },
    );
    const findings = validMarkdownRule.check(doc);
    expect(findings.length).toBe(1);
    expect(findings[0]!.line).toBe(3);
  });

  test("flags an unterminated fence inside a blockquote", () => {
    const doc = parseDocument("# Title\n\n> ```js\n> code\n\nAfter.\n", {
      filename: "AGENTS.md",
    });
    const findings = validMarkdownRule.check(doc);
    expect(findings.length).toBe(1);
    expect(findings[0]!.line).toBe(3);
  });

  test("rule metadata is correct", () => {
    expect(validMarkdownRule.id).toBe("AGM-001");
    expect(validMarkdownRule.severity).toBe("error");
  });
});
