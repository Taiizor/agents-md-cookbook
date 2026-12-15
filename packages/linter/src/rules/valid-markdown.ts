import type { Rule, Finding } from "../types.ts";

interface Point {
  line?: number;
  offset?: number;
}

interface AstNode {
  type?: string;
  position?: { start?: Point; end?: Point };
  children?: AstNode[];
}

/** An opening code fence: up to 3 spaces, then 3+ backticks or tildes. */
const OPENING_FENCE = /^ {0,3}(`{3,}|~{3,})/;

function collectCodeNodes(node: AstNode, acc: AstNode[]): AstNode[] {
  if (node.type === "code") acc.push(node);
  for (const child of node.children ?? []) collectCodeNodes(child, acc);
  return acc;
}

/**
 * True when a fenced code node's source ends with a valid closing fence: the
 * same character as the opening fence, at least as long, followed only by
 * whitespace (CommonMark). An unclosed fence instead runs to the end of its
 * container, so its source ends with a content line.
 */
function isClosed(raw: string, start: number, end: number, fence: string): boolean {
  const source = raw.slice(start, end);
  const lastBreak = source.lastIndexOf("\n");
  if (lastBreak < 0) return false;
  const lastLine = source.slice(lastBreak + 1);
  const char = fence[0] === "`" ? "`" : "~";
  const closing = new RegExp(`^([ \\t>]*)${char}{${fence.length},}[ \\t\\r]*$`);
  const m = closing.exec(lastLine);
  if (!m) return false;
  // Container prefix (blockquote markers) must match the opening line's.
  const openingLineStart = raw.lastIndexOf("\n", start - 1) + 1;
  const quoteDepth = (s: string) => s.split(">").length - 1;
  return quoteDepth(m[1]!) === quoteDepth(raw.slice(openingLineStart, start));
}

/**
 * AGM-001: the file must parse as valid Markdown. mdast is permissive, so we
 * additionally detect the highest-signal structural breakage: an unterminated
 * fenced code block. Fences are taken from the parsed code nodes, so a longer
 * fence containing a shorter one, or a backtick block containing ~~~, is fine.
 */
export const validMarkdownRule: Rule = {
  id: "AGM-001",
  severity: "error",
  description: "File must be valid CommonMark/GFM Markdown.",
  check(doc): Finding[] {
    const findings: Finding[] = [];
    for (const node of collectCodeNodes(doc.ast as AstNode, [])) {
      const start = node.position?.start?.offset;
      const end = node.position?.end?.offset;
      if (start === undefined || end === undefined) continue;
      const fence = OPENING_FENCE.exec(doc.raw.slice(start, end))?.[1];
      if (!fence) continue; // indented code block, not fenced
      if (isClosed(doc.raw, start, end, fence)) continue;
      const finding: Finding = {
        ruleId: "AGM-001",
        severity: "error",
        message: `Unterminated fenced code block: an opening ${fence} has no matching closing fence.`,
        fix: `Add a closing ${fence} fence (same character, at least as long as the opening).`,
      };
      const line = node.position?.start?.line;
      if (line !== undefined) finding.line = line;
      findings.push(finding);
    }
    return findings;
  },
};
