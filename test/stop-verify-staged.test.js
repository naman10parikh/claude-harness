import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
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
  rmSync(`/tmp/claude-stop-verify-counter-${basename(tmpDir)}`, { force: true });
});

describe("stop-verify.sh", () => {
  it("blocks the stop when more than three files are staged but not committed", () => {
    expect(spawnSync("git", ["init"], { cwd: tmpDir }).status).toBe(0);
    for (const name of ["a.js", "b.js", "c.js", "d.js"]) writeFileSync(join(tmpDir, name), "x\n");
    expect(spawnSync("git", ["add", "."], { cwd: tmpDir }).status).toBe(0);

    const result = spawnSync("bash", [join(HARNESS_ROOT, "hooks/stop-verify.sh")], {
      cwd: tmpDir,
      input: JSON.stringify({ session_id: basename(tmpDir) }),
      encoding: "utf-8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: tmpDir },
    });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("4 uncommitted files");
  });
});
