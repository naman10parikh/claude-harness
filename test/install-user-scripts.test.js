import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { install } from "../bin/install.js";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-scripts-"));
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("files the user already has", () => {
  it("broken symlinks do not stop init, and the user's scripts keep their mode", () => {
    const scripts = join(tmpDir, "scripts");
    const hooks = join(tmpDir, ".claude/hooks");
    for (const dir of [scripts, hooks]) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "mine.sh"), "#!/bin/bash\necho mine\n");
      chmodSync(join(dir, "mine.sh"), 0o644);
      symlinkSync(join(tmpDir, "gone"), join(dir, "old-tool.sh"));
    }

    install({
      projectDir: tmpDir,
      projectName: "test",
      language: "general",
      tier: "pro",
      projectType: "cli-tool",
      quiet: true,
    });

    expect(statSync(join(scripts, "mine.sh")).mode & 0o777).toBe(0o644);
    expect(statSync(join(scripts, "verify.sh")).mode & 0o100).toBeTruthy();
    // verify.sh fails when any hook is not executable, so every hook still gets the bit.
    expect(statSync(join(hooks, "mine.sh")).mode & 0o100).toBeTruthy();
    expect(statSync(join(hooks, "stop-verify.sh")).mode & 0o100).toBeTruthy();
  });
});
