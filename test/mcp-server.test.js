import { it, expect } from "vitest";
import { join } from "path";
import { spawnSync } from "child_process";
import { HARNESS_ROOT } from "../bin/install.js";

// Send one scaffold_plan call per argument set and return the answers in order.
function plan(...argSets) {
  const input = argSets
    .map((args, id) =>
      JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "scaffold_plan", arguments: args } }),
    )
    .join("\n");
  const out = spawnSync(process.execPath, [join(HARNESS_ROOT, "mcp-server.mjs")], {
    input: input + "\n",
    encoding: "utf-8",
  });
  return out.stdout.trim().split("\n").map((line) => JSON.parse(line));
}

it("scaffold_plan refuses an unknown value instead of planning a default", () => {
  const answers = plan({ tier: "Expert" }, { language: "rust" }, { projectType: "library" });
  expect(answers).toHaveLength(3);
  for (const answer of answers) {
    expect(answer.result).toBeUndefined();
    expect(answer.error.code).toBe(-32602);
  }
});

it("scaffold_plan still uses its defaults for values left out", () => {
  const [answer] = plan({});
  expect(answer.result.content[0].text).toContain("tier=pro, language=general, projectType=cli-tool");
});
