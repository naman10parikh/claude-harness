import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { chmodSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { install } from "../bin/install.js";

let tmpDir;

// A stub stands in for the claude command, so only the harness itself is judged.
function verify() {
  return spawnSync("bash", [join(tmpDir, "scripts/verify.sh")], {
    cwd: tmpDir,
    encoding: "utf-8",
    env: { ...process.env, PATH: `${tmpDir}:${process.env.PATH}` },
  });
}

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-verify-"));
  install({
    projectDir: tmpDir,
    projectName: "verify-app",
    language: "general",
    tier: "pro",
    projectType: "cli-tool",
    quiet: true,
  });
  writeFileSync(join(tmpDir, "claude"), "#!/bin/sh\necho stub\n", { mode: 0o755 });
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("verify.sh", () => {
  it("passes a fresh pro install", () => {
    expect(verify().status).toBe(0);
  });

  it("fails when settings.local.json is not valid JSON", () => {
    writeFileSync(join(tmpDir, ".claude/settings.local.json"), '{ "hooks": ');
    const result = verify();
    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain("All checks passed");
  });

  it("passes when only the owner can execute a hook", () => {
    chmodSync(join(tmpDir, ".claude/hooks/stop-verify.sh"), 0o700);
    expect(verify().status).toBe(0);
  });

  it("fails when the project moved and the settings still name the old folder", () => {
    const moved = `${tmpDir}-moved`;
    renameSync(tmpDir, moved);
    tmpDir = moved;
    const result = verify();
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("hook scripts not found");
    expect(result.stdout).not.toContain("All checks passed");
  });

  it("fails when a hook is not executable", () => {
    chmodSync(join(tmpDir, ".claude/hooks/stop-verify.sh"), 0o644);
    const result = verify();
    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain("All checks passed");
  });
});
