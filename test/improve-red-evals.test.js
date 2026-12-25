import { it, expect } from "vitest";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

// A stub pnpm: one in-range update exists, and the evals fail after it is applied.
const PNPM = `#!/bin/sh
case "$*" in
  outdated*) echo '{"left":{"current":"1.0.0","wanted":"1.0.0","latest":"1.1.0"}}'; exit 1 ;;
  "run eval") exit 1 ;;
esac
`;
const RED = 'console.log("  FAIL  hooks: broken\\n=== eval summary: 1/2 passed ===");\nprocess.exit(1);\n';
const GREEN = 'console.log("=== eval summary: 2/2 passed ===");\n';

// Run the loop in a scratch folder where `evalScript` is the eval on the installed versions.
function improve(evalScript) {
  const root = mkdtempSync(join(tmpdir(), "ch-improve-"));
  try {
    for (const dir of ["scripts", "eval", "bin"]) mkdirSync(join(root, dir));
    copyFileSync(join(HARNESS_ROOT, "scripts/improve.mjs"), join(root, "scripts/improve.mjs"));
    writeFileSync(join(root, "eval/baseline.json"), '{"evals_passed":2}');
    writeFileSync(join(root, "eval/run-eval.mjs"), evalScript);
    writeFileSync(join(root, "bin/pnpm"), PNPM, { mode: 0o755 });
    const { status } = spawnSync(process.execPath, [join(root, "scripts/improve.mjs")], {
      env: { ...process.env, CI: "true", PATH: `${join(root, "bin")}:${process.env.PATH}` },
    });
    const report = JSON.parse(readFileSync(join(root, "logs/improve/latest.json"), "utf-8"));
    return { status, ok: report.trial.ok, proposals: report.proposals.join("\n") };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

it("does not blame the updates for an eval that already failed", () => {
  const { status, ok, proposals } = improve(RED);
  expect(status).toBe(1);
  expect(ok).toBe(false);
  expect(proposals).toContain("the evals already failed without them");
  expect(proposals).toContain("Fix the failing eval: hooks: broken");
  expect(proposals).not.toContain("keep the current versions");
});

it("still says to keep the current versions when only the updates break the evals", () => {
  const { status, ok, proposals } = improve(GREEN);
  expect(status).toBe(0);
  expect(ok).toBe(false);
  expect(proposals).toContain("fail, so keep the current versions");
});
