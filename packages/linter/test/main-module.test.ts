import { test, expect, describe, afterAll } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { isMainModule } from "../src/cli.ts";

// Lay out a fake installed package: <dir>/pkg/dist/cli.js is the real module,
// plus a link to it the way npm/npx/bun expose bins (node_modules/.bin/<name>).
const dir = mkdtempSync(join(tmpdir(), "aml-main-"));
const realDir = join(dir, "pkg", "dist");
mkdirSync(realDir, { recursive: true });
const realCli = join(realDir, "cli.js");
writeFileSync(realCli, "");
const otherScript = join(dir, "other.js");
writeFileSync(otherScript, "");
const moduleUrl = pathToFileURL(realCli).href;

function makeLinkedPath(): string | null {
  // A file symlink mirrors node_modules/.bin exactly (POSIX, or Windows with
  // Developer Mode). Fall back to a directory junction, which Windows allows
  // without elevation; the "junction" type is ignored on POSIX.
  try {
    const link = join(dir, "agents-md-lint");
    symlinkSync(realCli, link, "file");
    return link;
  } catch {
    try {
      symlinkSync(realDir, join(dir, "linked-dist"), "junction");
      return join(dir, "linked-dist", "cli.js");
    } catch {
      return null;
    }
  }
}
const linkedCli = makeLinkedPath();

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("isMainModule", () => {
  test("is true when argv[1] is this module", () => {
    expect(isMainModule(realCli, moduleUrl)).toBe(true);
  });

  test("is false for a different script", () => {
    expect(isMainModule(otherScript, moduleUrl)).toBe(false);
  });

  test("is false when argv[1] is missing or does not exist", () => {
    expect(isMainModule(undefined, moduleUrl)).toBe(false);
    expect(isMainModule(join(dir, "missing.js"), moduleUrl)).toBe(false);
  });

  // Regression: npx and node_modules/.bin invoke the CLI through a symlink, so
  // argv[1] is the link while import.meta.url is the real file. The old string
  // comparison returned false here and the CLI exited 0 without linting.
  test.skipIf(linkedCli === null)("is true when invoked through a symlinked bin", () => {
    expect(isMainModule(linkedCli as string, moduleUrl)).toBe(true);
  });
});
