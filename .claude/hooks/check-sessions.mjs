// The session and compaction hooks, run the way Claude Code runs them: a JSON payload on stdin.
// Run: node --test .claude/hooks/check-sessions.mjs
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import test from "node:test";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");

// A scratch project. Each hook runs as a copy whose /tmp/ files land in the scratch folder,
// so a test never touches the count or the signal of a real session.
function project(t) {
  const dir = mkdtempSync(join(tmpdir(), "sessions-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, ".claude"));
  mkdirSync(join(dir, "bin"));
  // `stat -f %m` is the macOS form. The stub answers "now", so the test also runs on Linux.
  writeFileSync(join(dir, "bin", "stat"), "#!/bin/sh\ndate +%s\n", { mode: 0o755 });
  const run = (hook, session_id) => {
    const copy = join(dir, hook);
    writeFileSync(copy, readFileSync(join(here, hook), "utf8").replaceAll("/tmp/", () => `${dir}/`));
    return spawnSync("bash", [copy], {
      cwd: dir,
      input: JSON.stringify({ session_id }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: dir, TMUX_PANE: "", PATH: `${join(dir, "bin")}:${process.env.PATH}` },
      encoding: "utf8",
    });
  };
  return { dir, run };
}

test("the compaction count belongs to one session", (t) => {
  const { run } = project(t);
  run("pre-compact-memory-flush.sh", "aaa-1");
  assert.match(run("post-compact-restore.sh", "aaa-1").stdout, /Compaction count this session: 1/);
  assert.doesNotMatch(run("post-compact-restore.sh", "bbb-2").stdout, /Compaction count this session/);
  assert.match(run("stop-verify.sh", "aaa-1").stderr, /FORCING stop/);
  assert.doesNotMatch(run("stop-verify.sh", "bbb-2").stderr, /FORCING stop/);
});

test("session start asks for a new chat after one compaction", (t) => {
  const { dir, run } = project(t);
  writeFileSync(join(dir, ".claude", "anchor-state.md"), "# Anchor State\n");
  const { stdout } = run("session-start-context.sh", "aaa-1");
  assert.match(stdout, /compacted, even once/);
  assert.doesNotMatch(stdout, /count >= 3/);
});

test("session start reports no TypeScript count", (t) => {
  const { stdout } = project(t).run("session-start-context.sh", "aaa-1");
  assert.match(stdout, /=== READY/);
  assert.doesNotMatch(stdout, /TypeScript:/);
});

test("the migration note claims only what exists", (t) => {
  const { dir, run } = project(t);
  run("pre-compact-memory-flush.sh", "aaa-1");
  const { stderr } = run("stop-verify.sh", "aaa-1");
  assert.doesNotMatch(stderr, /Handoff \+ anchor-state written/);
  assert.doesNotMatch(readFileSync(join(dir, ".claude", "migration-pending.md"), "utf8"), /ceo-launch/);
});

for (const hook of ["session-start-context.sh", "pre-compact-memory-flush.sh", "post-compact-restore.sh", "stop-verify.sh"])
  test(`${hook} names only scripts that exist`, () => {
    for (const path of readFileSync(join(here, hook), "utf8").match(/scripts\/[\w-]+\.sh/g) ?? [])
      assert.ok(existsSync(join(root, path)), path);
  });
