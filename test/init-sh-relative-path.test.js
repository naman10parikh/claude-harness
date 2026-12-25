import { it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { isAbsolute, join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

it("init.sh writes absolute hook paths when it is given a relative folder", () => {
  const tmp = mkdtempSync(join(tmpdir(), "ch-init-rel-"));
  try {
    const init = spawnSync("bash", [join(HARNESS_ROOT, "bin", "init.sh"), "app"], { cwd: tmp, input: "2\n", encoding: "utf-8" });
    expect(init.status, init.stderr).toBe(0);

    const project = join(tmp, "app");
    const settings = JSON.parse(readFileSync(join(project, ".claude", "settings.local.json"), "utf-8"));
    const command = settings.hooks.SessionStart[0].hooks[0].command;
    expect(isAbsolute(command)).toBe(true);
    const hook = spawnSync("bash", ["-c", command], {
      cwd: project,
      input: "{}",
      encoding: "utf-8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: project },
    });
    expect(hook.status, hook.stderr).toBe(0);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
