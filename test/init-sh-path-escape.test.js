import { it, expect } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

it("init.sh writes hook commands that run in a folder with spaces and symbols in its path", () => {
  const tmp = mkdtempSync(join(tmpdir(), "ch-init-sh-"));
  try {
    const project = join(tmp, "my app & co");
    mkdirSync(project);
    const init = spawnSync("bash", [join(HARNESS_ROOT, "bin", "init.sh"), project], { input: "2\n", encoding: "utf-8" });
    expect(init.status, init.stderr).toBe(0);

    const settings = JSON.parse(readFileSync(join(project, ".claude", "settings.local.json"), "utf-8"));
    const hook = spawnSync("bash", ["-c", settings.hooks.SessionStart[0].hooks[0].command], {
      cwd: project,
      input: "{}",
      encoding: "utf-8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: project },
    });
    expect(hook.status, hook.stderr).toBe(0);
    expect(hook.stdout).toContain("=== READY ===");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
