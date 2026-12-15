import type { Rule, Finding } from "../types.ts";

interface SecretPattern {
  name: string;
  pattern: RegExp;
  /** Capture group holding the assigned value, when the pattern has one. */
  valueGroup?: number;
}

/** High-signal secret patterns; deliberately conservative to avoid noise. */
const SECRET_PATTERNS: SecretPattern[] = [
  { name: "AWS access key id", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  {
    name: "private key header",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/,
  },
  {
    name: "Stripe/live API key",
    pattern: /\bsk_(?:live|test)_[0-9a-zA-Z]{16,}\b/,
  },
  {
    name: "Anthropic API key",
    pattern: /\bsk-ant-[0-9A-Za-z_\-]{20,}/,
  },
  {
    name: "OpenAI project key",
    pattern: /\bsk-proj-[0-9A-Za-z_\-]{20,}/,
  },
  {
    name: "GitHub token",
    pattern: /\bgh[pousr]_[0-9A-Za-z]{36,}\b/,
  },
  {
    name: "GitHub fine-grained token",
    pattern: /\bgithub_pat_[0-9A-Za-z_]{36,}/,
  },
  {
    name: "generic API key assignment",
    pattern:
      /\b(?:api[_-]?key|secret|token|password|passwd|access[_-]?token)\b\s*[:=]\s*["']?([0-9A-Za-z._\-]{16,})["']?/i,
    valueGroup: 1,
  },
];

/**
 * Obvious documentation placeholders: `your-api-key`, `<token>`, `${VAR}`,
 * `$VAR`, `process.env.X`, `os.environ`, `xxx...`, `changeme`, and values
 * starting with example/dummy/placeholder.
 */
const PLACEHOLDER_VALUE =
  /^(?:your[-_]|<|\$\{|\$[A-Za-z_]|process\.env\b|os\.environ\b|x{3,}|changeme|example|dummy|placeholder)/i;

/** A masked value or key body (`sk-ant-xxxx...`, `...XXXX`, `****`). */
const MASKED_KEY = /x{4,}|X{4,}|\*{4,}/;

function isPlaceholder(match: RegExpMatchArray, valueGroup?: number): boolean {
  const value = valueGroup !== undefined ? (match[valueGroup] ?? "") : match[0];
  return PLACEHOLDER_VALUE.test(value) || MASKED_KEY.test(value);
}

/**
 * AMC-SECRET: error when an inlined credential is detected. Anything in
 * AGENTS.md is read (and may be echoed) by agents, so secrets must never live
 * here. Plain prose like "never commit secrets" (no value) and obvious
 * placeholders (`API_KEY=your-api-key`, `process.env.TOKEN`) do not match.
 */
export const inlineSecretRule: Rule = {
  id: "AMC-SECRET",
  severity: "error",
  description: "Detect inlined secrets (AWS keys, private keys, API tokens).",
  check(doc): Finding[] {
    const findings: Finding[] = [];
    doc.lines.forEach((lineText, idx) => {
      const hit = SECRET_PATTERNS.find(({ pattern, valueGroup }) => {
        const all = new RegExp(pattern.source, pattern.flags + "g");
        return [...lineText.matchAll(all)].some((m) => !isPlaceholder(m, valueGroup));
      });
      if (hit) {
        findings.push({
          ruleId: "AMC-SECRET",
          severity: "error",
          message: `Possible inlined secret (${hit.name}) on this line. Remove it; AGENTS.md is read verbatim by agents.`,
          line: idx + 1,
          fix: "Delete the secret and reference an env var or secret manager instead.",
        });
      }
    });
    return findings;
  },
};
