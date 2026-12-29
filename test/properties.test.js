// Rules that must hold for every input, each tried on 1,000 or more generated ones. A broken rule prints its input.
import { it, expect, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import { HARNESS_ROOT, generateSettingsJson, install } from "../bin/install.js";
import { loadEnv } from "../lib/load-env.mjs";

// A small seeded generator, so a failure comes back on every run.
let seed = 1;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const pick = (list) => list[Math.floor(random() * list.length)];
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const PIECES = [..." \t\r\n\"'`\\$&|;()<>*?!#~[]{}%=+,:@-_./aZ09", "é", "日本", "مرحبا", "🚀", "\u{2028}", "\u{2029}", "\x01"];
PIECES.push("$(a)", "toString", "mkfs", "rm -rf /", "x".repeat(300));
const text = () => many(Math.floor(random() * 9), () => pick(PIECES)).join("");

const tmp = mkdtempSync(join(tmpdir(), "ch-rules-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const run = (command, args, input = "") =>
  spawnSync(command, args, { input, cwd: tmp, encoding: "utf-8", maxBuffer: 2 ** 28 }).stdout;

it("MCP server: a request gets one answer under its own id, a notification none, any other line an error with id null", () => {
  const odd = () => pick([null, 12, -0.5, true, [], {}, { id: 1 }, { method: 5 }, { toString: 1 }, "", text()]);
  const call = (name, args) => ({ method: "tools/call", params: { name, arguments: args } });
  const good = () => pick([{ method: "tools/list" }, { method: "initialize", params: odd() }, call("list_tiers", odd())]);
  const bad = () =>
    pick([
      { method: pick([text(), "toString", "__proto__", "notifications/initialized"]), params: odd() },
      { method: "tools/call", params: odd() },
      call(odd(), odd()),
      call("memory_search", { query: pick([null, 5, " "]), limit: odd() }),
      call("scaffold_plan", { tier: "x" + text() }),
    ]);
  // Each case is a line and the answer it must get. Without an answer it is a notification or a blank line.
  const cases = many(1500, () => {
    const [want, body] = pick([["ok", good()], ["error", bad()]]);
    const id = pick([0, -7, 1.5, 2 ** 53 - 1, "", text(), text()]);
    const request = JSON.stringify({ jsonrpc: "2.0", id, ...body });
    return pick([
      [request, [id, want]],
      [request, [id, want]],
      [JSON.stringify(body)],
      [JSON.stringify(pick([odd(), [body]])), [null, -32600]],
      [request.slice(0, 1 + Math.floor(random() * 30)), [null, -32700]],
      [pick(["", " \t"])],
    ]);
  });
  // Two ids too long for one piece of input, so a four-byte letter is cut in half. No newline follows the last line.
  for (const id of ["🚀".repeat(50000), "a" + "🚀".repeat(50000), "last"])
    cases.push([JSON.stringify({ id, method: "tools/list" }), [id, "ok"]]);
  const out = run(process.execPath, [join(HARNESS_ROOT, "mcp-server.mjs")], cases.map(([line]) => line).join("\n"));
  const answers = out.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const wanted = cases.filter(([, want]) => want);
  wanted.forEach(([line, want], i) => {
    const { id, result, error } = answers[i] ?? {};
    expect([id, result ? "ok" : id === null ? error.code : error && "error"], JSON.stringify(line)).toEqual(want);
  });
  expect(answers).toHaveLength(wanted.length);
});

it("hook commands: the shell runs the hook in the project's own folder, whatever that folder is called", () => {
  const dirs = many(1000, () => "/w/" + text());
  const hooks = dirs.map((dir) => JSON.parse(generateSettingsJson(dir, pick(["starter", "pro"]))).hooks);
  const script = hooks.map(({ Stop }) => "printf '%s\\0' " + Stop[0].hooks[0].command).join("\n");
  const words = run("sh", [], script).split("\0");
  dirs.forEach((dir, i) => expect(words[i], JSON.stringify(dir)).toBe(dir + "/.claude/hooks/stop-verify.sh"));
});

it("blockers: a protected file is stopped in every folder, a listed command in its other spellings too, a harmless one never", () => {
  const gap = () => pick([" ", "  ", "    "]);
  const flags = () =>
    pick(["-rf", "-fr", "-Rf", "-r -f", "-f" + gap() + "-R", "-rfv", "-vfr", "-Irvf", "--recursive --force", "--force -r", "-f -v --recursive"]) +
    pick(["", "", " -v", " --no-preserve-root"]);
  const others = () => pick(["", "", "build" + gap(), "build ./a/b" + gap(), '"my dir"' + gap()]);
  const rm = (target) => "rm" + gap() + flags() + gap() + others() + target;
  const home = ["~", "~/", "$HOME", '"$HOME"', "${HOME}/x"];
  const listed = () => pick([rm(pick(["/", "/*", '"/"', ...home])), "sudo" + gap() + rm("x"), "rm build -rf /", "mkfs.ext4 y", "dd  if=/dev/zero", "cat x >/dev/sda"]);
  const harmless = () => pick(["ls", "cat /dev/null > x", rm(pick(["node_modules", "./dist", "$HOMEBREW_CACHE"])) + pick(["", " && ls /", "; cd ~", " 2>/dev/null", " > /dev/null", "\ncd /w", " | tee /w/log"]),
    "rm -f /w/a.log", "rm -r build /w/b", "rm --force /w/a.log", "docker run --rm -v /w:/w -w /w node", "git rm -r --cached /w/a"]);
  const event = (input) => ({ cwd: "/w/" + text(), tool_input: input });
  const commands = many(1000, () => {
    const stop = random() < 0.5;
    const command = pick(["", "cd 'é 🚀'; ", 'echo "a\n\\" && ']) + (stop ? listed() : harmless());
    return [event({ command, description: "Not rm -rf / and not mkfs" }), stop];
  });
  const files = many(1000, () => {
    const stop = random() < 0.5;
    const name = pick(stop ? [".env", ".env.local", "pnpm-lock.yaml", "package-lock.json"] : [".env.example", ".env.production", "a.ts"]);
    return [event({ file_path: "/w/" + text() + "/" + name, content: '"file_path": "/.env"' }), stop];
  });
  JSON.parse(generateSettingsJson("/w", "pro")).hooks.PreToolUse.forEach(({ hooks: [{ command }] }, n) => {
    const cases = [commands, files][n];
    const lines = run("grep", ["-anE", /'([^']+)'/.exec(command)[1]], cases.map(([e]) => JSON.stringify(e)).join("\n"));
    const stopped = new Set(lines.split("\n").map((line) => parseInt(line, 10)));
    cases.forEach(([e, stop], i) => expect(stopped.has(i + 1), JSON.stringify(e)).toBe(stop));
  });
});

it(".env: a value comes back as it was written, and a variable that is already set stays", () => {
  const cases = many(1000, (i) => {
    const value = text().replace(/[\r\n']/g, "");
    const plain = value === value.trim() && !/^["#]|\s#/.test(value) && random() < 0.5;
    const quote = plain ? "" : value.includes('"') ? "'" : pick(['"', "'"]);
    const end = pick(["", '  # the "main" key, it\'s ours', "\t#", "\r"]);
    return ["CH_RULE_" + i, "CH_RULE_" + i + pick(["=", " = "]) + quote + value + quote + end, i % 10 ? value : "already set"];
  });
  for (const [key, , want] of cases) if (want === "already set") process.env[key] = want;
  writeFileSync(join(tmp, "env"), cases.map(([, line]) => line).join("\n"));
  loadEnv(join(tmp, "env"));
  for (const [key, line, want] of cases) expect(process.env[key], JSON.stringify(line)).toBe(want);
});

it("auto-switch: a session that ends well ends the loop, whatever it printed", () => {
  const detect = /^detect_exit_reason[^]*?^}/m.exec(readFileSync(join(HARNESS_ROOT, "scripts/auto-switch.sh"), "utf-8"))[0];
  const logs = many(1000, () => text() + pick(["rate limit", "usage limit", "handoff written", "context compacted"]) + text());
  logs.forEach((log, i) => writeFileSync(join(tmp, "log" + i), log));
  const loop = "SIGNAL_FILE=none; for ((i = 0; i < 1000; i++)); do detect_exit_reason log$i 0; done";
  const reasons = run("bash", ["-c", detect + "\n" + loop]).split("\n");
  logs.forEach((log, i) => expect(reasons[i], JSON.stringify(log)).toBe("normal"));
}, 60_000); // one small process a case, slow on a busy machine

it("init --force on a link keeps the text in the copy, and leaves the file it points to alone", () => {
  const projectDir = join(tmp, "linked");
  mkdirSync(projectDir);
  writeFileSync(join(projectDir, "AGENTS.md"), "mine");
  symlinkSync("AGENTS.md", join(projectDir, "CLAUDE.md"));
  install({ projectDir, projectName: "x", language: "general", projectType: "cli-tool", tier: "starter", quiet: true, force: true });
  const [backup] = readdirSync(join(projectDir, ".claude/backups"));
  expect(readFileSync(join(projectDir, "AGENTS.md"), "utf-8")).toBe("mine");
  expect(readFileSync(join(projectDir, ".claude/backups", backup, "CLAUDE.md"), "utf-8")).toBe("mine");
});

it("init: without --force every file the user has stays as it was; with it, a copy of each replaced one is kept", () => {
  // Every path that init can write, and text of the user's own in about half of them.
  const probe = join(tmp, "probe");
  const base = { projectName: "x", language: "python", projectType: "cli-tool", quiet: true };
  install({ ...base, projectDir: probe, tier: "expert" });
  const paths = readdirSync(probe, { recursive: true }).filter((path) => statSync(join(probe, path)).isFile());
  let files = 0;
  for (let i = 0; i < 70; i++) {
    const projectDir = join(tmp, "user" + i);
    const replace = pick(["", "force", "overwrite"]); // overwrite is a yes to init's question
    const own = paths.filter(() => random() < 0.5).map((path) => [path, "mine " + i + text()]);
    for (const [path, content] of own) {
      mkdirSync(dirname(join(projectDir, path)), { recursive: true });
      writeFileSync(join(projectDir, path), content);
    }
    install({ ...base, projectDir, tier: pick(["starter", "pro", "expert"]), [replace]: true });
    const [backup = "none"] = replace ? readdirSync(join(projectDir, ".claude/backups")) : [];
    for (const [path, content] of own) {
      const now = readFileSync(join(projectDir, path), "utf-8");
      const copy = join(projectDir, ".claude/backups", backup, path);
      expect(now === content || !replace ? now : readFileSync(copy, "utf-8"), path).toBe(content);
    }
    files += own.length;
  }
  expect(files).toBeGreaterThan(1000);
}, 60_000);
