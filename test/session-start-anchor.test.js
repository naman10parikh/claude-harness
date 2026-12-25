import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-test-"));
  mkdirSync(join(tmpDir, ".claude"));
  // The shape pre-compact-memory-flush.sh writes after a second compaction.
  writeFileSync(
    join(tmpDir, ".claude", "anchor-state.md"),
    [
      "# Anchor State",
      "",
      "## Recent Daily Log (last 40 lines)",
      "",
      "- fixing the login form",
      "",
      "## Compaction Health",
      "",
      "**WARNING: Context compacted 2 times. Quality is degrading.**",
      "**Write handoff doc and start a new session.**",
      "",
    ].join("\n"),
  );
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

function start(source) {
  return spawnSync("bash", [join(HARNESS_ROOT, "hooks/session-start-context.sh")], {
    cwd: tmpDir,
    input: JSON.stringify({ session_id: "b", hook_event_name: "SessionStart", source }),
    encoding: "utf-8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: tmpDir },
  });
}

describe("session-start-context.sh anchor state", () => {
  it("does not pass the last session's compaction warning to a new session", () => {
    const result = start("startup");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("fixing the login form");
    expect(result.stdout).not.toContain("start a new session");
    expect(result.stdout).toContain("=== READY ===");
  });

  it("keeps the warning in the session that was compacted", () => {
    const result = start("compact");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("start a new session");
  });
});
