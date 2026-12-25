import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { install } from "../bin/install.js";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";

let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-ignore-"));
  spawnSync("git", ["init", "-q"], { cwd: tmpDir });
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe(".gitignore update", () => {
  it("keeps handoff notes and overnight logs out of git, once, also in an older install", () => {
    writeFileSync(join(tmpDir, ".gitignore"), "dist\n\n# claude-harness\n.claude/backups/\n");
    const opts = {
      projectDir: tmpDir,
      projectName: "test",
      language: "general",
      tier: "pro",
      projectType: "web-app",
      quiet: true,
    };
    install(opts);
    install(opts);

    const lines = readFileSync(join(tmpDir, ".gitignore"), "utf-8").split("\n");
    expect(lines).toContain("dist");
    for (const entry of [".claude/backups/", ".claude/handoff.md", ".claude/overnight-logs/"]) {
      expect(lines.filter((line) => line === entry), entry).toHaveLength(1);
    }
  });
});
