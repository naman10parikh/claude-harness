import { it, expect } from "vitest";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT } from "../bin/install.js";

// Stands in for claude: its first run prints SAYS and ends with CODE, later runs just finish.
const CLAUDE = '#!/bin/sh\necho run >> runs\n[ "$(wc -l < runs)" -eq 1 ] || exit 0\necho "$SAYS"\nexit "$CODE"\n';
const SLEEP = '#!/bin/sh\necho "$1" >> waits\n';

// Returns how many sessions the loop started and how many seconds it waited between them.
function loop(SAYS, CODE) {
  const tmp = mkdtempSync(join(tmpdir(), "ch-exit-"));
  try {
    for (const dir of ["scripts", "bin"]) mkdirSync(join(tmp, dir));
    copyFileSync(join(HARNESS_ROOT, "scripts/auto-switch.sh"), join(tmp, "scripts/auto-switch.sh"));
    writeFileSync(join(tmp, "bin/claude"), CLAUDE, { mode: 0o755 });
    writeFileSync(join(tmp, "bin/sleep"), SLEEP, { mode: 0o755 });
    const env = { ...process.env, PATH: join(tmp, "bin") + ":" + process.env.PATH, SAYS, CODE };
    spawnSync("bash", [join(tmp, "scripts/auto-switch.sh")], { cwd: tmp, env });
    const lines = (name) => (existsSync(join(tmp, name)) ? readFileSync(join(tmp, name), "utf-8").trim().split("\n") : []);
    return { sessions: lines("runs").length, waits: lines("waits") };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

it("auto-switch starts no new session after one that ended well, whatever it said", () => {
  for (const says of ["Added the rate limit to the API.", "Handoff written. All work is finished."])
    expect(loop(says, "0"), says).toEqual({ sessions: 1, waits: [] });
}, 30000);

it("auto-switch waits an hour after a limit and 30 seconds after a crash", () => {
  for (const code of ["1", "0"])
    expect(loop("You've hit your limit · resets 3pm", code), code).toEqual({ sessions: 2, waits: ["3600"] });
  expect(loop("Something broke", "1")).toEqual({ sessions: 2, waits: ["30"] });
}, 30000);
