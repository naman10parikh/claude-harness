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

it("tries the newest in-range version on CI, not the version already in the lockfile", () => {
  // Like the real pnpm: `wanted` is the lockfile version, and --compatible gives the newest one in range.
  const row = (latest) => JSON.stringify({ commander: { current: "14.0.3", wanted: "14.0.3", latest } });
  const stub = [
    "#!/bin/sh",
    'case "$*" in',
    `  *--compatible*) echo '${row("14.1.0")}'; exit 1;;`,
    `  outdated*) echo '${row("15.0.0")}'; exit 1;;`,
    "esac",
    "exit 0",
    "",
  ].join("\n");
  writeFileSync(join(tmpDir, "bin/pnpm"), stub, { mode: 0o755 });

  const result = spawnSync(process.execPath, [join(tmpDir, "scripts/improve.mjs")], {
    encoding: "utf-8",
    env: { ...process.env, CI: "true", PATH: `${join(tmpDir, "bin")}:${process.env.PATH}` },
  });
  expect(result.status).toBe(0);

  const report = JSON.parse(readFileSync(join(tmpDir, "logs/improve/latest.json"), "utf-8"));
  expect(report.trial).toEqual({ tried: ["commander@14.1.0"], ok: true });
  expect(report.proposals.join("\n")).toContain("to 15.0.0 (wanted 14.1.0)");
});
