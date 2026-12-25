import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { install } from "../bin/install.js";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "ch-name-"));
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("project name", () => {
  it("is the title of the new CLAUDE.md for every project type", () => {
    for (const projectType of ["web-app", "cli-tool", "agent-project"]) {
      const projectDir = join(tmpDir, projectType);
      install({
        projectDir,
        projectName: "Cash$$ Shop",
        language: "general",
        tier: "starter",
        projectType,
        quiet: true,
      });
      const [title] = readFileSync(join(projectDir, "CLAUDE.md"), "utf-8").split("\n");
      expect(title, projectType).toBe("# Cash$$ Shop");
    }
  });
});
