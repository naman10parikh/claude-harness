import { it, expect } from "vitest";
import { spawnSync } from "child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

const init = (project) =>
  spawnSync("bash", [join(HARNESS_ROOT, "bin", "init.sh"), project], { input: "2\n", encoding: "utf-8" });

it("init.sh keeps the user's own files, and stops before it would replace their settings", () => {
  const tmp = mkdtempSync(join(tmpdir(), "ch-own-files-"));
  try {
    const own = ["scripts/verify.sh", ".claude/skills/validate/SKILL.md", ".claude/rules/docs.md", ".claude/hooks/stop-verify.sh"];
    for (const path of own) {
      mkdirSync(join(tmp, path, ".."), { recursive: true });
      writeFileSync(join(tmp, path), "mine");
    }
    const first = init(tmp);
    expect(first.status, first.stderr).toBe(0);
    for (const path of own) expect(readFileSync(join(tmp, path), "utf-8"), path).toBe("mine");
    expect(first.stdout).toContain("Kept your own scripts/verify.sh");
    expect(existsSync(join(tmp, "scripts/auto-switch.sh"))).toBe(true);

    writeFileSync(join(tmp, ".claude/settings.local.json"), "{}");
    const second = init(tmp);
    expect(second.status).toBe(1);
    expect(second.stderr).toContain("already exists");
    expect(readFileSync(join(tmp, ".claude/settings.local.json"), "utf-8")).toBe("{}");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
