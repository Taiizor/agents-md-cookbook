import { test, expect, describe } from "bun:test";
import { parseDocument } from "../../src/document.ts";
import { inlineSecretRule } from "../../src/rules/inline-secret.ts";

describe("AMC-SECRET", () => {
  test("detects an AWS access key id", () => {
    const doc = parseDocument("# P\n\nKey: AKIAIOSFODNN7EXAMPLE\n", {
      filename: "AGENTS.md",
    });
    const f = inlineSecretRule.check(doc);
    expect(f[0]!.ruleId).toBe("AMC-SECRET");
    expect(f[0]!.severity).toBe("error");
  });

  test("detects a private key header", () => {
    const doc = parseDocument(
      "# P\n\n```\n-----BEGIN RSA PRIVATE KEY-----\n```\n",
      { filename: "AGENTS.md" },
    );
    expect(inlineSecretRule.check(doc).length).toBeGreaterThan(0);
  });

  test("detects a generic api key assignment", () => {
    const doc = parseDocument(
      '# P\n\napi_key = "sk_live_0123456789abcdef0123456789"\n',
      { filename: "AGENTS.md" },
    );
    const f = inlineSecretRule.check(doc);
    expect(f.length).toBeGreaterThan(0);
  });

  test("reports the line number", () => {
    const doc = parseDocument("# P\n\nline2\nAKIAIOSFODNN7EXAMPLE\n", {
      filename: "AGENTS.md",
    });
    const f = inlineSecretRule.check(doc);
    expect(f[0]!.line).toBe(4);
  });

  // Realistic-looking keys are assembled at runtime so this file never holds a
  // literal key that secret scanners (e.g. push protection) would block.
  const body = "Zr8kQ2wLx7Vb4NcT9mHs3JdP".repeat(4);

  test("detects an Anthropic API key (sk-ant-...)", () => {
    const doc = parseDocument(
      `# P\n\nANTHROPIC_API_KEY=sk-ant-api03-${body}-AA\n`,
      { filename: "AGENTS.md" },
    );
    const f = inlineSecretRule.check(doc);
    expect(f.length).toBe(1);
    expect(f[0]!.message).toContain("Anthropic");
  });

  test("detects an OpenAI project key (sk-proj-...)", () => {
    const doc = parseDocument(`# P\n\nOPENAI_API_KEY=sk-proj-${body}\n`, {
      filename: "AGENTS.md",
    });
    const f = inlineSecretRule.check(doc);
    expect(f.length).toBe(1);
    expect(f[0]!.message).toContain("OpenAI");
  });

  test("detects a GitHub fine-grained PAT (github_pat_...)", () => {
    const doc = parseDocument(
      `# P\n\nUse github_pat_11${body.slice(0, 20)}_${body.slice(0, 59)} here.\n`,
      { filename: "AGENTS.md" },
    );
    const f = inlineSecretRule.check(doc);
    expect(f.length).toBe(1);
    expect(f[0]!.message).toContain("GitHub");
  });

  test("ignores obvious placeholders", () => {
    const lines = [
      "API_KEY=your-api-key-here-xx",
      "api_key = your_api_key_goes_here",
      "token = process.env.GITHUB_TOKEN",
      "secret = os.environ.get_secret_value",
      'api_key: "<your-api-key-goes-here>"',
      "password = ${DB_PASSWORD_FROM_VAULT}",
      "token = $GITHUB_TOKEN_FOR_CI_JOBS",
      "api_key = xxxxxxxxxxxxxxxxxxxx",
      "password = changeme-please-1234",
      "api_key = example-key-0123456789",
      "token = dummy-token-0123456789",
      "secret = placeholder-0123456789",
      "ANTHROPIC_API_KEY=sk-ant-xxxxxxxxxxxxxxxxxxxxxxxx",
      "api_key: sk-ant-xxxxxxxxxxxxxxxxxxxxxxxx",
      "token = sk_live_************************",
      "OPENAI_API_KEY=sk-proj-XXXXXXXXXXXXXXXXXXXXXXXX",
      "GITHUB_TOKEN=github_pat_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    ];
    const doc = parseDocument(`# P\n\n${lines.join("\n")}\n`, {
      filename: "AGENTS.md",
    });
    expect(inlineSecretRule.check(doc)).toEqual([]);
  });

  test("a placeholder does not hide a real key later on the same line", () => {
    const doc = parseDocument(
      "# P\n\ntoken = process.env.GITHUB_TOKEN, api_key = Zr8kQ2wLx7Vb4NcT9mHs3JdP\n",
      { filename: "AGENTS.md" },
    );
    expect(inlineSecretRule.check(doc).length).toBe(1);
  });

  test("passes on a clean file with the word 'secret' but no value", () => {
    const doc = parseDocument("# P\n\nNever commit secrets to the repo.\n", {
      filename: "AGENTS.md",
    });
    expect(inlineSecretRule.check(doc)).toEqual([]);
  });
});
