import { it, expect } from "vitest";
import { spawnSync } from "child_process";
import { generateSettingsJson } from "../bin/install.js";

// Fire the installed blocker as Claude Code does: the event on stdin, exit code 2 stops the call.
function fire(tier, tool_name, tool_input, cwd = "/w/app") {
  const { PreToolUse } = JSON.parse(generateSettingsJson(cwd, tier)).hooks;
  const { hooks } = PreToolUse.find(({ matcher }) => matcher.split("|").includes(tool_name));
  return spawnSync("sh", ["-c", hooks[0].command], { input: JSON.stringify({ cwd, tool_name, tool_input }) }).status;
}

it("a write to .env is stopped in a folder with a quote in its name", () => {
  expect(fire("pro", "Write", { file_path: '/w/my "app"/.env', content: "KEY=1" })).toBe(2);
  expect(fire("pro", "Write", { file_path: '/w/my "app"/a.ts', content: ".env" })).toBe(0);
});

it("a folder called mkfs-tools does not stop every command in it", () => {
  for (const tier of ["starter", "pro"]) {
    expect(fire(tier, "Bash", { command: "ls" }, "/w/mkfs-tools"), tier).toBe(0);
    expect(fire(tier, "Bash", { command: "mkfs.ext4 /dev/sdb" }, "/w/mkfs-tools"), tier).toBe(2);
  }
});

it("a listed command is stopped in its other spellings too", () => {
  const listed = ["rm -rf ~", 'rm -rf "$HOME"', "rm -fr /", "rm -r -f /", "rm -rf --no-preserve-root /", "rm  -rf  /", "sudo  rm -rf x"];
  listed.push("rm -rfv /", "rm --recursive --force /", "rm -rf build /", "sudo rm --force --recursive x");
  for (const command of [...listed, "cat x >/dev/sda"])
    expect(fire("starter", "Bash", { command }), command).toBe(2);
  for (const command of ["rm -rf ./dist", 'rm -rf "$HOMEBREW_CACHE"', "cat /dev/null > x"])
    expect(fire("starter", "Bash", { command }), command).toBe(0);
});
