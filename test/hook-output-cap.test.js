import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

// Claude Code keeps at most 10,000 characters of a hook's output. Over that, the model sees only the first 2,000
// (https://code.claude.com/docs/en/hooks). A hook that exits with an error is not shown to the model at all.
const CAP = 10000;
let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "ch-test-"));
  for (const dir of [".claude/terminals", "memory/daily", "resources/unread"]) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  spawnSync("git", ["init", "-q", root]);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function fill() {
  const long = "a long line of notes\n".repeat(2000);
  const today = spawnSync("date", ["+%Y-%m-%d"], { encoding: "utf-8" }).stdout.trim();
  for (const file of [
    "CONTEXT.md",
    "MAINTAINER-CHECKLIST.md",
    `memory/daily/${today}.md`,
    "memory/MEMORY.md",
    "memory/LEARNINGS.md",
    ".claude/anchor-state.md",
    ".claude/last-session-output.md",
    ".claude/handoff.md",
    ".claude/terminals/_shared.md",
  ]) {
    writeFileSync(join(root, file), long);
  }
  writeFileSync(join(root, ".claude/active-task.md"), `# Task: fix the parser\n${long}`);
  for (let i = 0; i < 60; i += 1) {
    writeFileSync(join(root, "resources/unread", `an-article-with-a-rather-long-file-name-${i}.md`), "x\n");
  }
}

function run(script, source) {
  return spawnSync("bash", [join(HARNESS_ROOT, script)], {
    cwd: root,
    input: JSON.stringify({ session_id: "output-cap", hook_event_name: "SessionStart", source }),
    encoding: "utf-8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, CLAUDE_TERMINAL_CONTEXT: "" },
  });
}

describe("what the session hooks print reaches the model", { timeout: 30_000 }, () => {
  const hooks = [
    ["hooks/session-start-context.sh", "startup", "=== READY ==="],
    ["hooks/post-compact-restore.sh", "compact", "=== END RESTORE ==="],
    [".claude/hooks/session-start-context.sh", "startup", "=== READY."],
    [".claude/hooks/post-compact-restore.sh", "compact", "=== END COMPACTION RESTORE ==="],
  ];

  for (const [script, source, end] of hooks) {
    it(`${script} stays under the cap in a project with long notes`, () => {
      fill();
      const { status, stdout } = run(script, source);
      expect(status).toBe(0);
      expect(stdout).toContain(end);
      expect(stdout.length).toBeLessThan(CAP);
      if (source === "compact") expect(stdout).toContain("# Task: fix the parser");
    });

    it(`${script} works in a project with no changed files`, () => {
      const { status, stdout } = run(script, source);
      expect(status).toBe(0);
      expect(stdout).toContain(end);
    });
  }
});
