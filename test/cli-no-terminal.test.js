import { it, expect } from "vitest";
import { existsSync, mkdtempSync, rmSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

it("init without a terminal fails and names the flag that is missing", () => {
  const tmp = mkdtempSync(join(tmpdir(), "ch-no-tty-"));
  try {
    const cli = join(HARNESS_ROOT, "bin", "claude-harness.js");
    const args = [cli, "init", tmp, "--name", "shop", "--language", "typescript", "--type", "web-app"];
    const run = spawnSync(process.execPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf-8",
      env: { ...process.env, CLAUDE_HARNESS_RUNS_FILE: join(tmp, "runs.jsonl") },
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("Run init with: --tier");
    expect(existsSync(join(tmp, ".claude"))).toBe(false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
