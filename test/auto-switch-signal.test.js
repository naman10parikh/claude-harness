import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { HARNESS_ROOT } from "../bin/install.js";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";

// Stands in for claude: its first run fires the pre-compact hook twice, later runs just finish.
const STUB = `#!/bin/bash
echo run >> "$CALLS"
echo "$CLAUDE_CODE_RETRY_WATCHDOG" > "$CALLS.waits"
[ "$(wc -l < "$CALLS")" -eq 1 ] || exit 0
if [ "$FROM" = "other" ]; then unset CLAUDE_SESSION_SIGNAL; fi
for _ in 1 2; do
  printf '{"session_id":"%s"}' "$SID" | CLAUDE_PROJECT_DIR="$HOOK_DIR" bash "$HOOK" > /dev/null
done
exit 0
`;

let tmpDir;
let sid;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-signal-"));
  sid = `signal-test-${process.pid}-${Date.now()}`;
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
  rmSync(`/tmp/claude-compact-session-count-${sid}`, { force: true });
});

function sessionsStarted(from) {
  const project = join(tmpDir, "project");
  const other = join(tmpDir, "other");
  const bin = join(tmpDir, "bin");
  const calls = join(tmpDir, "calls");
  for (const dir of [join(project, "scripts"), other, bin]) mkdirSync(dir, { recursive: true });
  copyFileSync(join(HARNESS_ROOT, "scripts/auto-switch.sh"), join(project, "scripts/auto-switch.sh"));
  writeFileSync(join(bin, "claude"), STUB, { mode: 0o755 });

  const run = spawnSync("bash", [join(project, "scripts/auto-switch.sh")], {
    cwd: project,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      CALLS: calls,
      FROM: from,
      SID: sid,
      HOOK: join(HARNESS_ROOT, "hooks/pre-compact-memory-flush.sh"),
      HOOK_DIR: from === "other" ? other : project,
    },
  });
  expect(run.status).toBe(0);
  return readFileSync(calls, "utf-8").trim().split("\n").length;
}

describe("auto-switch signal", () => {
  it("restarts for its own degraded session, not for one in another project", () => {
    expect(sessionsStarted("other")).toBe(1);
    rmSync(join(tmpDir, "calls"));
    rmSync(`/tmp/claude-compact-session-count-${sid}`, { force: true });
    expect(sessionsStarted("own")).toBe(2);
  }, 30000);

  it("tells each session to wait at a usage limit, so it keeps its place", () => {
    sessionsStarted("other");
    expect(readFileSync(join(tmpDir, "calls.waits"), "utf-8")).toBe("1\n");
  }, 30000);
});
