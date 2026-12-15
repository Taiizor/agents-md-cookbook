export interface FixResult {
  content: string;
  changed: boolean;
  /** Names of the fixes that were applied. */
  applied: string[];
}

/** A line is a bare command if it alone looks like a runnable shell command. */
const BARE_COMMAND =
  /^(npx|bunx|bun|npm|pnpm|yarn|node|deno|python|python3|pip|pip3|uv|uvx|poetry|pytest|go|cargo|make|mvn|gradle|docker|git|tsc|eslint|prettier|ruff|black|mypy|jest|vitest)\b.*$/;

function stripTrailingWhitespace(content: string): { out: string; changed: boolean } {
  const lines = content.split("\n");
  const fixed = lines.map((l) => l.replace(/[ \t]+$/, ""));
  const changed = fixed.some((l, i) => l !== lines[i]);
  return { out: fixed.join("\n"), changed };
}

function normalizeFinalNewline(content: string): { out: string; changed: boolean } {
  const out = content.replace(/\n*$/, "\n");
  return { out, changed: out !== content };
}

/** A code fence line: the fence run (3+ backticks or tildes), then the rest. */
const FENCE_LINE = /^\s*(`{3,}|~{3,})(.*)$/;

/**
 * Wrap standalone bare command lines (surrounded by blank lines / boundaries
 * and not already inside a fence) in a ```bash fence. Conservative: only acts
 * on a line that is, by itself, an obvious command.
 */
function wrapBareCommands(content: string): { out: string; changed: boolean } {
  const lines = content.split("\n");
  const result: string[] = [];
  // The open fence run; only the same character, at least as long and with
  // no info string, closes it (CommonMark), so ```` blocks may hold ```.
  let openFence: string | null = null;
  let changed = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = FENCE_LINE.exec(line);
    if (fence) {
      const run = fence[1]!;
      if (openFence === null) {
        openFence = run;
      } else if (
        run[0] === openFence[0] &&
        run.length >= openFence.length &&
        fence[2]!.trim() === ""
      ) {
        openFence = null;
      }
      result.push(line);
      continue;
    }
    const prev = lines[i - 1];
    const next = lines[i + 1];
    const isolated =
      (prev === undefined || prev.trim() === "") &&
      (next === undefined || next.trim() === "");
    if (openFence === null && isolated && BARE_COMMAND.test(line.trim())) {
      result.push("```bash");
      result.push(line.trim());
      result.push("```");
      changed = true;
    } else {
      result.push(line);
    }
  }
  return { out: result.join("\n"), changed };
}

/** The file's dominant line ending, so fixes never produce mixed endings. */
function detectEol(content: string): "\r\n" | "\n" {
  const crlf = content.match(/\r\n/g)?.length ?? 0;
  const lf = (content.match(/\n/g)?.length ?? 0) - crlf;
  return crlf > lf ? "\r\n" : "\n";
}

/**
 * Apply only HIGH-confidence, safe autofixes. Filename casing and content
 * rewrites are intentionally NOT autofixed (advisory only). The file's line
 * ending style (LF or CRLF) is preserved.
 */
export function applyFixes(raw: string): FixResult {
  const applied: string[] = [];
  const eol = detectEol(raw);
  // Fix LF-normalized text, then restore the file's line endings.
  let content = raw.replace(/\r\n/g, "\n");

  const ws = stripTrailingWhitespace(content);
  if (ws.changed) {
    content = ws.out;
    applied.push("trailing-whitespace");
  }

  const wrap = wrapBareCommands(content);
  if (wrap.changed) {
    content = wrap.out;
    applied.push("wrap-bare-command");
  }

  const nl = normalizeFinalNewline(content);
  if (nl.changed) {
    content = nl.out;
    applied.push("final-newline");
  }

  if (applied.length === 0) return { content: raw, changed: false, applied };
  if (eol === "\r\n") content = content.replace(/\n/g, "\r\n");
  return { content, changed: true, applied };
}
