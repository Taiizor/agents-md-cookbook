import { test, expect, describe } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const ACTION = join(import.meta.dir, "..", "..", "..", "action.yml");

function runStep() {
  const doc = parse(readFileSync(ACTION, "utf8"));
  return doc.runs.steps.find((s: { run?: string }) => typeof s.run === "string");
}

describe("action.yml", () => {
  test("declares a composite action with the documented inputs", () => {
    const doc = parse(readFileSync(ACTION, "utf8"));
    expect(doc.name).toBe("agents-md-lint");
    expect(doc.runs.using).toBe("composite");
    expect(Object.keys(doc.inputs).sort()).toEqual(
      ["format", "max-warnings", "path", "root", "strict", "version"].sort(),
    );
  });

  test("pins the published CLI to a major version by default", () => {
    const doc = parse(readFileSync(ACTION, "utf8"));
    expect(doc.inputs.version.default).toBe("1");
    expect(runStep().run).toContain('npx --yes "agents-md-lint@${AML_VERSION}"');
  });

  test("passes inputs through env, never interpolated into the script", () => {
    const step = runStep();
    expect(step.run).not.toContain("${{");
    for (const name of ["path", "root", "strict", "max-warnings", "format", "version"]) {
      const envValues = Object.values(step.env as Record<string, string>);
      expect(envValues).toContain(`${"${{"} inputs.${name} }}`);
    }
  });
});
