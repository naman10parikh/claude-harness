import { it, expect } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

it("claude-harness verify runs the check in the folder, not the folder's name", () => {
  const tmp = mkdtempSync(join(tmpdir(), "ch-verify-name-"));
  try {
    const project = join(tmp, "cash$(touch ran)");
    mkdirSync(join(project, "scripts"), { recursive: true });
    writeFileSync(join(project, "scripts", "verify.sh"), "echo checked\n");
    const cli = join(HARNESS_ROOT, "bin", "claude-harness.js");
    const run = spawnSync(process.execPath, [cli, "verify"], { cwd: project, encoding: "utf-8" });
    expect(run.stdout, run.stderr).toContain("checked");
    expect(run.stdout).toContain("differs from the harness's own check"); // it is the project's own script
    expect(existsSync(join(project, "ran"))).toBe(false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
