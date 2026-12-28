import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { install } from "../bin/install.js";

let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-test-"));
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("hook commands in a project path with a space or a line break", () => {
  for (const [tier, folder] of [["starter", "my app"], ["pro", "my app"], ["pro", "my\napp"]]) {
    it(`run for the ${tier} tier in ${JSON.stringify(folder)}`, () => {
      const projectDir = join(tmpDir, folder);
      install({
        projectDir,
        projectName: "test",
        language: "general",
        tier,
        projectType: "web-app",
        quiet: true,
      });

      const settings = JSON.parse(
        readFileSync(join(projectDir, ".claude/settings.local.json"), "utf-8"),
      );
      const command = settings.hooks.SessionStart[0].hooks[0].command;
      const result = spawnSync("sh", ["-c", command], {
        cwd: projectDir,
        input: "{}",
        encoding: "utf-8",
        env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
      });

      expect(result.status).toBe(0);
      expect(result.stdout).toContain("=== READY ===");
    });
  }
});
