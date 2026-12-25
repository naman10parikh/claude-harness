import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "fs";
import { basename, join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-test-"));
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
  rmSync(`/tmp/claude-compact-session-count-${basename(tmpDir)}`, { force: true });
});

describe("backup pruning", () => {
  it("removes only old backups when the project path has a space", () => {
    const projectDir = join(tmpDir, "my app");
    const backups = join(projectDir, ".claude/backups");
    mkdirSync(backups, { recursive: true });
    for (let i = 0; i < 11; i++) writeFileSync(join(backups, `pre-compact-old-${i}.md`), "old\n");
    const unrelated = join(tmpDir, "my");
    writeFileSync(unrelated, "keep me\n");

    const result = spawnSync("bash", [join(HARNESS_ROOT, "hooks/pre-compact-memory-flush.sh")], {
      cwd: projectDir,
      input: JSON.stringify({ session_id: basename(tmpDir) }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
    });

    expect(result.status).toBe(0);
    expect(existsSync(unrelated)).toBe(true);
    expect(readdirSync(backups)).toHaveLength(10);
  });
});
