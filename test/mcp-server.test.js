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

// Send lines as they are and return every answer in order.
function ask(lines, env = {}) {
  const out = spawnSync(process.execPath, [join(HARNESS_ROOT, "mcp-server.mjs")], {
    input: lines.join("\n") + "\n",
    encoding: "utf-8",
    env: { ...process.env, ...env },
  });
  expect(out.status, out.stderr).toBe(0);
  return out.stdout.trim().split("\n").map((line) => JSON.parse(line));
}

it("answers odd lines as JSON-RPC 2.0 asks, and goes on", () => {
  const search = '{"id":4,"method":"tools/call","params":{"name":"memory_search","arguments":{"query":"hooks\u{2028}and\u{2029}memory"}}}';
  const answers = ask([
    "null",
    "12",
    "[]",
    '{"id":1,"method":"tools/call"}',
    '{"id":2,"method":"tools/call","params":{"name":"toString"}}',
    '{"id":3,"method":"toString"}',
    search, // the line separators in the text are not escaped
    '{"method":"notifications/cancelled"}', // no id, so no answer
    '{"method":"tools/list"}', // no id, so no answer
    '{"id":5,"method":"notifications/initialized"}',
    '{"id":6,"method":"tools/call","params":{"name":{"toString":1}}}',
    '{"id":7,"method":"tools/list"}',
  ]);
  expect(answers.map(({ id, error }) => [id, error?.code])).toEqual([
    [null, -32600],
    [null, -32600],
    [null, -32600],
    [1, -32601],
    [2, -32601],
    [3, -32601],
    [4, undefined],
    [5, -32601],
    [6, -32603],
    [7, undefined],
  ]);
  expect(answers[6].result.content[0].text).toContain("hooks\u{2028}and\u{2029}memory");
});

it("a temp folder that is gone fails one scaffold_plan call, not the server", () => {
  const answers = ask(
    ['{"id":1,"method":"tools/call","params":{"name":"scaffold_plan"}}', '{"id":2,"method":"tools/list"}'],
    { TMPDIR: "/no/such/folder" },
  );
  expect(answers.map(({ id, error }) => [id, error?.code])).toEqual([
    [1, -32603],
    [2, undefined],
  ]);
});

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

it("answers ping, keeps the digits of a long id, and reads a limit below 1 as the usual one", () => {
  const search = { id: 2, method: "tools/call", params: { name: "memory_search", arguments: { query: "hooks", limit: 0.5 } } };
  const lines = ['{"id":1,"method":"ping"}', JSON.stringify(search), '{"params":{"id":5,"a":"\\"id\\": 1"},"id":12345678901234567890,"method":"ping"}'];
  const out = spawnSync(process.execPath, [join(HARNESS_ROOT, "mcp-server.mjs")], { input: lines.join("\n"), encoding: "utf-8" });
  const [ping, found, long] = out.stdout.split("\n");
  expect(JSON.parse(ping)).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
  expect(JSON.parse(found).result.content[0].text).toContain("5 hit(s)");
  expect(long).toBe('{"id":12345678901234567890,"jsonrpc":"2.0","result":{}}');
});
