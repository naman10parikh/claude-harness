import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { delimiter, join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

// Stands in for pnpm, so nothing is installed. After a frozen install `wanted` equals `current`;
// only --compatible reports the newest version in range.
const PNPM = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === "outdated") {
  const latest = args.includes("--compatible") ? "1.2.0" : "2.0.0";
  console.log(JSON.stringify({ sample: { current: "1.1.0", wanted: "1.1.0", latest, isDeprecated: false } }));
  process.exitCode = 1;
}
`;

let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-improve-"));
  for (const dir of ["scripts", "eval", "bin"]) mkdirSync(join(tmpDir, dir));
  copyFileSync(join(HARNESS_ROOT, "scripts/improve.mjs"), join(tmpDir, "scripts/improve.mjs"));
  writeFileSync(join(tmpDir, "eval/run-eval.mjs"), 'console.log("=== eval summary: 1/1 passed ===");\n');
  writeFileSync(join(tmpDir, "eval/baseline.json"), JSON.stringify({ evals_passed: 1 }));
  writeFileSync(join(tmpDir, "bin/pnpm"), PNPM, { mode: 0o755 });
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("improve.mjs trial", () => {
  it("tries an in-range update on CI and names the real command", () => {
    const result = spawnSync(process.execPath, [join(tmpDir, "scripts/improve.mjs")], {
      cwd: tmpDir,
      encoding: "utf-8",
      env: { ...process.env, CI: "true", PATH: `${join(tmpDir, "bin")}${delimiter}${process.env.PATH}` },
    });

    expect(result.status).toBe(0);
    const report = JSON.parse(readFileSync(join(tmpDir, "logs/improve/latest.json"), "utf-8"));
    expect(report.trial).toEqual({ tried: ["sample@1.2.0"], ok: true });
    expect(result.stdout).toContain("so run `pnpm update` in a pull request");
  });
});
