import type { Rule, Finding, Document } from "../types.ts";
import {
  CODEX_BYTE_CAP,
  ZED_PRIORITY,
  claudeFix,
  claudeShadow,
  codexChain,
  isNested,
  locate,
  zedShadow,
  type LoadTarget,
} from "../load-model.ts";

/** The linted file inside the repo, or null outside repo-context mode. */
function target(doc: Document): LoadTarget | null {
  return doc.repoRoot ? locate(doc.filename, doc.repoRoot, doc.byteLength) : null;
}

/**
 * AMC-CLAUDE-SHADOW: warn when a CLAUDE.md, .claude/CLAUDE.md or
 * CLAUDE.local.md in the file's directory or above makes Claude Code skip
 * this AGENTS.md, and none of them @-imports it. Repo-context mode only.
 */
export const claudeShadowRule: Rule = {
  id: "AMC-CLAUDE-SHADOW",
  severity: "warn",
  requiresRepo: true,
  description:
    "Claude Code skips AGENTS.md when a CLAUDE.md on its path does not @-import it (repo-context mode only).",
  check(doc): Finding[] {
    const t = target(doc);
    if (t === null || t.name !== "AGENTS.md") return [];
    const s = claudeShadow(t);
    if (s.files.length === 0 || s.importer !== null) return [];
    const many = s.files.length > 1;
    const fix = claudeFix(s);
    return [
      {
        ruleId: "AMC-CLAUDE-SHADOW",
        severity: "warn",
        message:
          `Claude Code does not load this AGENTS.md: ${s.files.join(", ")} ${many ? "exist" : "exists"} on its path ` +
          `and ${many ? "none imports" : "does not import"} it, so Claude reads only CLAUDE.md.` +
          (s.local ? " CLAUDE.local.md is a personal, usually uncommitted file, so teammates may not see this." : "") +
          ` Fix: ${fix}.`,
        line: 1,
        fix: `${fix[0]!.toUpperCase()}${fix.slice(1)}.`,
      },
    ];
  },
};

/**
 * AMC-ZED-SHADOW: warn when a rules file that Zed ranks above AGENTS.md
 * exists at the repo root (Zed reads only the first match). Applies to the
 * root AGENTS.md only. Repo-context mode only.
 */
export const zedShadowRule: Rule = {
  id: "AMC-ZED-SHADOW",
  severity: "warn",
  requiresRepo: true,
  description:
    "Zed reads only the first root rules file; a .rules/.cursorrules/... ahead of AGENTS.md shadows it (repo-context mode only).",
  check(doc): Finding[] {
    const t = target(doc);
    if (t === null || t.name !== "AGENTS.md" || isNested(t)) return [];
    const earlier = zedShadow(t);
    if (earlier.length === 0) return [];
    const order = ZED_PRIORITY.slice(0, ZED_PRIORITY.indexOf("AGENTS.md") + 1).join(" > ");
    const fix = `Merge ${earlier.join(", ")} into AGENTS.md and delete ${earlier.length === 1 ? "it" : "them"}.`;
    return [
      {
        ruleId: "AMC-ZED-SHADOW",
        severity: "warn",
        message:
          `Zed reads ${earlier[0]} instead of this AGENTS.md: it uses only the first match in ${order}.` +
          (earlier.length > 1 ? ` Also ahead of AGENTS.md: ${earlier.slice(1).join(", ")}.` : "") +
          ` ${fix}`,
        line: 1,
        fix,
      },
    ];
  },
};

/**
 * AMC-CODEX-CHAIN: Codex concatenates one instruction file per directory
 * from the repo root down to the working directory and stops at
 * project_doc_max_bytes. Warn when the chain ending at this file is over the
 * cap (a single oversized file is XP-007's job), and when an
 * AGENTS.override.md next to this AGENTS.md replaces it. The cap is
 * { maxBytes } (shared with XP-007). Repo-context mode only.
 */
export const codexChainRule: Rule = {
  id: "AMC-CODEX-CHAIN",
  severity: "warn",
  requiresRepo: true,
  description: `Codex stops reading the root-to-directory AGENTS.md chain at ${CODEX_BYTE_CAP} bytes (configurable; repo-context mode only).`,
  check(doc, config): Finding[] {
    const t = target(doc);
    if (t === null || (t.name !== "AGENTS.md" && t.name !== "AGENTS.override.md")) return [];
    const cap = (config?.maxBytes as number | undefined) ?? CODEX_BYTE_CAP;
    const chain = codexChain(t, cap);
    const findings: Finding[] = [];
    if (chain.override !== null) {
      findings.push({
        ruleId: "AMC-CODEX-CHAIN",
        severity: "warn",
        message: `Codex reads ${chain.override} instead of this AGENTS.md: in each directory AGENTS.override.md wins. Merge the two files, or delete the override if it is stale.`,
        line: 1,
        fix: "Merge AGENTS.override.md into AGENTS.md or delete it.",
      });
    }
    const onlyThisFile = chain.entries.length === 1 && chain.target !== null;
    if (chain.total > cap && !onlyThisFile) {
      const cut = chain.entries
        .filter((e) => e.kept < e.bytes)
        .map((e) =>
          e.kept === 0 ? `drops ${e.rel} (${e.bytes} bytes)` : `truncates ${e.rel} to ${e.kept} of ${e.bytes} bytes`,
        );
      findings.push({
        ruleId: "AMC-CODEX-CHAIN",
        severity: "warn",
        message:
          `Codex instruction chain from the repo root to this directory is ${chain.total} bytes in ${chain.entries.length} files, ` +
          `over the ${cap}-byte project_doc_max_bytes cap, so Codex ${cut.join(" and ")}. ` +
          "Trim the parent AGENTS.md files or raise project_doc_max_bytes.",
        line: 1,
        fix: "Move detail out of the parent AGENTS.md files, or raise project_doc_max_bytes in ~/.codex/config.toml.",
      });
    }
    return findings;
  },
};
