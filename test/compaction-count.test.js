import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { basename, join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

let tmpDir;
let sessions;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-test-"));
  sessions = [`${basename(tmpDir)}-a`, `${basename(tmpDir)}-b`];
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
  for (const id of sessions) rmSync(`/tmp/claude-compact-session-count-${id}`, { force: true });
});

function fire(hook, sessionId) {
  return spawnSync("bash", [join(HARNESS_ROOT, "hooks", hook)], {
    cwd: tmpDir,
    input: JSON.stringify({ session_id: sessionId }),
    encoding: "utf-8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: tmpDir },
  });
}

describe("compaction count", () => {
  it("starts at 1 in a new session after another session compacted", () => {
    const [a, b] = sessions;
    expect(fire("pre-compact-memory-flush.sh", a).status).toBe(0);

    const flush = fire("pre-compact-memory-flush.sh", b);
    expect(flush.status).toBe(0);
    expect(flush.stdout).toContain("Memory flushed (compaction #1)");

    const restore = fire("post-compact-restore.sh", b);
    expect(restore.status).toBe(0);
    expect(restore.stdout).toContain("Compaction count this session: 1\n");
  });
});
