import { it, expect } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { loadEnv } from "../lib/load-env.mjs";

it("a comment behind a value in .env is no part of the value", () => {
  const tmp = mkdtempSync(join(tmpdir(), "ch-env-"));
  try {
    const lines = ["CH_PLAIN=abc#1  # Optional: a note", 'CH_QUOTED="a b" # the "main" one', "CH_EMPTY= # fill this in", 'CH_LONE="'];
    writeFileSync(join(tmp, ".env"), lines.join("\n"));
    loadEnv(join(tmp, ".env"));
    const { CH_PLAIN, CH_QUOTED, CH_EMPTY, CH_LONE } = process.env;
    expect([CH_PLAIN, CH_QUOTED, CH_EMPTY, CH_LONE]).toEqual(["abc#1", "a b", "", '"']);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
