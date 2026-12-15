import { parse as parseYaml } from "yaml";
import { splitCommaGlobs } from "./glob";

export interface Frontmatter {
  data: Record<string, unknown>;
  body: string;
}

/**
 * Split a leading `--- ... ---` YAML frontmatter fence from a markdown document.
 * Returns parsed `data` (empty object when absent or unparseable) and the remaining `body`.
 * Only a fence at the very start of the document (after an optional BOM) is treated as
 * frontmatter; a `---` later in the file is a horizontal rule and left in the body.
 */
export function parseFrontmatter(text: string): Frontmatter {
  // Strip a UTF-8 BOM if present so the fence can be matched at index 0.
  const stripped = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  // Match an opening fence on its own line, the YAML block, then a closing fence.
  // Allow CRLF or LF. The body is everything after the closing fence's line break.
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(stripped);
  if (!match) {
    return { data: {}, body: text };
  }

  const yamlSource = match[1] ?? "";
  const body = stripped.slice(match[0].length);

  let data: Record<string, unknown> = {};
  try {
    const parsed = parseYaml(yamlSource);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      data = parsed as Record<string, unknown>;
    }
  } catch {
    // Malformed YAML. The usual culprit is an unquoted glob such as
    // `globs: **/*.ts` (`*` starts a YAML alias), which Cursor writes by default.
    // Recover the simple `key: value` pairs instead of dropping all metadata.
    data = parseLooseFrontmatter(yamlSource);
  }

  return { data, body };
}

/** Strip one pair of matching surrounding quotes. */
function unquote(value: string): string {
  const v = value.trim();
  if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v[v.length - 1] === v[0]) {
    return v.slice(1, -1);
  }
  return v;
}

/** Interpret a loose scalar: booleans, a `[a, b]` flow list, or a (possibly quoted) string. */
function looseScalar(raw: string): unknown {
  const v = raw.trim();
  if (v === "true") return true;
  if (v === "false") return false;
  if (v.startsWith("[") && v.endsWith("]")) {
    return splitCommaGlobs(v.slice(1, -1)).map(unquote);
  }
  return unquote(v);
}

/**
 * Best-effort reader for frontmatter the YAML parser rejects: top-level
 * `key: value` lines plus `- item` block lists. Values are kept verbatim
 * (no alias, tag or flow-mapping interpretation), so glob strings survive.
 */
function parseLooseFrontmatter(source: string): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  let listKey: string | null = null;
  for (const line of source.split(/\r?\n/)) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && listKey !== null) {
      const list = Array.isArray(data[listKey]) ? (data[listKey] as unknown[]) : [];
      list.push(unquote(item[1]!));
      data[listKey] = list;
      continue;
    }
    const pair = /^([A-Za-z_][\w-]*)\s*:(?:\s+(.*))?$/.exec(line);
    if (!pair) {
      listKey = null;
      continue;
    }
    const key = pair[1]!;
    const value = (pair[2] ?? "").trim();
    if (value === "") {
      // `key:` alone: null unless a block list follows.
      data[key] = null;
      listKey = key;
    } else {
      data[key] = looseScalar(value);
      listKey = null;
    }
  }
  return data;
}
