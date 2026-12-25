import { it, expect, beforeEach, afterEach } from "vitest";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-improve-"));
  for (const dir of ["scripts", "eval", "bin"]) mkdirSync(join(tmpDir, dir));
  cpSync(join(HARNESS_ROOT, "scripts/improve.mjs"), join(tmpDir, "scripts/improve.mjs"));
  writeFileSync(join(tmpDir, "eval/run-eval.mjs"), 'console.log("=== eval summary: 1/1 passed ===");\n');
  writeFileSync(join(tmpDir, "eval/baseline.json"), '{ "evals_passed": 1 }\n');
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

// Run the loop with a stub pnpm and return the markdown proposal it wrote.
function improve(stub) {
  writeFileSync(join(tmpDir, "bin/pnpm"), `#!/bin/sh\n${stub}\n`, { mode: 0o755 });
  spawnSync(process.execPath, [join(tmpDir, "scripts/improve.mjs")], {
    encoding: "utf-8",
    env: { ...process.env, PATH: `${join(tmpDir, "bin")}:${process.env.PATH}` },
  });
  return readFileSync(join(tmpDir, "logs/improve/latest.md"), "utf-8");
}

it("says so when the dependency check fails", () => {
  for (const stub of ["echo 'fetch failed' >&2; exit 1", "echo 'fetch failed'; exit 1"]) {
    const md = improve(stub);
    expect(md).toContain("The dependency check failed");
    expect(md).not.toContain("Nothing to propose today.");
  }
});

it("proposes nothing when the check runs and finds nothing", () => {
  expect(improve("echo '{}'")).toContain("Nothing to propose today.");
});
