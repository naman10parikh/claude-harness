// Core install logic — separated from CLI prompts for testability.

import {
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  chmodSync,
  statSync,
  lstatSync,
  rmSync,
} from "fs";
import { join, dirname, relative, resolve } from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import { logRun } from "../lib/run-log.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
export const HARNESS_ROOT = resolve(__dirname, "..");

// ─── Tier definitions ───
export const TIERS = {
  starter: {
    label: "Starter",
    description: "CLAUDE.md + 2 rules + 2 skills + 2 hooks",
    skills: ["troubleshoot", "validate"],
    hooks: ["session-start-context.sh", "stop-verify.sh"],
    rules: ["code-quality.md"],
    scripts: ["verify.sh"],
    includeMemory: false,
    includeAutoSwitch: false,
  },
  pro: {
    label: "Pro",
    description: "5 skills + 6 hooks + memory + scripts",
    skills: [
      "troubleshoot",
      "validate",
      "deep-think",
      "architect",
      "self-improve",
    ],
    // Every hook that templates/settings.local.json names, so no setting points at a missing file.
    hooks: [
      "session-start-context.sh",
      "context-monitor.sh",
      "post-compact-restore.sh",
      "stop-verify.sh",
      "pre-compact-memory-flush.sh",
      "session-end-log.sh",
    ],
    rules: ["code-quality.md", "docs.md"],
    scripts: ["verify.sh", "auto-switch.sh"],
    includeMemory: true,
    includeAutoSwitch: false,
  },
  expert: {
    label: "Expert",
    description: "Full Energy-grade harness (everything)",
    skills: null,
    hooks: null,
    rules: null,
    scripts: null,
    includeMemory: true,
    includeAutoSwitch: true,
  },
};

// ─── Helpers ───
// OS-generated junk that should never be copied into a scaffolded project.
// Skipping these also keeps payload file counts deterministic across platforms
// (macOS sprinkles .DS_Store into browsed dirs; Windows leaves Thumbs.db).
const JUNK_FILES = new Set([".DS_Store", "Thumbs.db"]);

/**
 * Returns the function that writes every payload file, plus the lists it fills. A file of the user's own, which differs
 * from ours, is kept. With `replace` it is replaced, after a copy of it is put in .claude/backups/.
 */
function fileWriter(projectDir, replace) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = join(".claude", "backups", `before-init-${stamp}`);
  const kept = [];
  const replaced = [];
  const put = (dest, content, mode) => {
    if (existsSync(dest)) {
      if (readFileSync(dest).equals(Buffer.from(content))) return;
      const rel = relative(projectDir, dest);
      if (!replace) {
        kept.push(rel);
        return;
      }
      mkdirSync(dirname(join(projectDir, backup, rel)), { recursive: true });
      // Read and write, not cpSync: that copies a link as a link, which holds none of the text.
      writeFileSync(join(projectDir, backup, rel), readFileSync(dest), { mode: statSync(dest).mode & 0o777 });
      // Take a link away before the write, which would go through it: CLAUDE.md is often a link to AGENTS.md.
      if (lstatSync(dest).isSymbolicLink()) rmSync(dest);
      replaced.push(rel);
    }
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content);
    if (mode) chmodSync(dest, mode);
  };
  return { put, kept, replaced, backup };
}

function copyDir(src, dest, put) {
  if (!existsSync(src)) return 0;
  mkdirSync(dest, { recursive: true });
  let count = 0;
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (JUNK_FILES.has(entry.name)) continue;
    const srcPath = join(src, entry.name);
    const destPath = join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyDir(srcPath, destPath, put);
    } else {
      copyFile(srcPath, destPath, put);
      count++;
    }
  }
  return count;
}

function copyFile(src, dest, put) {
  put(dest, readFileSync(src), dest.endsWith(".sh") ? 0o755 : statSync(src).mode & 0o777);
}

function makeExecutable(dir) {
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir)) {
    const fp = join(dir, f);
    // existsSync is false for a broken symlink, where statSync would throw.
    if (f.endsWith(".sh") && existsSync(fp) && statSync(fp).isFile()) {
      chmodSync(fp, 0o755);
    }
  }
}

function gitCheck(projectDir) {
  try {
    execSync("git rev-parse --is-inside-work-tree", {
      cwd: projectDir,
      stdio: "pipe",
    });
    return true;
  } catch {
    return false;
  }
}

function updateGitignore(projectDir) {
  const gitignorePath = join(projectDir, ".gitignore");
  const entries = [
    ".claude/backups/",
    ".claude/anchor-state.md",
    ".claude/last-session-output.md",
    ".claude/handoff.md",
    ".claude/overnight-logs/",
  ];

  const content = existsSync(gitignorePath)
    ? readFileSync(gitignorePath, "utf-8")
    : "";
  // Add only what is missing, so a project installed earlier gets the newer entries too.
  const lines = content.split("\n").map((line) => line.trim());
  const missing = entries.filter((entry) => !lines.includes(entry));
  if (missing.length === 0) return;
  const additions = ["# claude-harness", ...missing].join("\n") + "\n";
  writeFileSync(gitignorePath, content ? content + "\n" + additions : additions);
}

function generatePythonRule() {
  return `# Python Code Standards

- Type hints on all function signatures (PEP 484)
- Use \`pydantic\` or \`dataclasses\` for data models
- No bare \`except:\` — always catch specific exceptions
- Use \`pathlib.Path\` over \`os.path\`
- Docstrings on public functions (Google style)
- Use \`ruff\` for linting, \`black\` for formatting
- Files under 400 lines. Break into modules when exceeded.
- Prefer composition over inheritance
- Use \`logging\` module, never \`print()\` for diagnostics
`;
}

export function generateSettingsJson(projectDir, tier) {
  // Hook commands run in a shell, so escape spaces and other special characters in the path.
  // A shell drops a newline after a backslash, so that one goes in quotes.
  const shellDir = projectDir.replace(/[\s"'\\$`&|;()<>*?!#~[\]{}^]/g, (c) => (c === "\n" ? "'\n'" : `\\${c}`));
  const template = readFileSync(
    join(HARNESS_ROOT, "templates", "settings.local.json"),
    "utf-8",
  );

  if (tier === "starter") {
    const minimal = {
      $schema: "https://json.schemastore.org/claude-code-settings.json",
      env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "80" },
      hooks: {
        SessionStart: [
          {
            hooks: [
              {
                type: "command",
                command: `${shellDir}/.claude/hooks/session-start-context.sh`,
              },
            ],
          },
        ],
        PreToolUse: [JSON.parse(template).hooks.PreToolUse[0]], // the Bash blocker, the same in every tier
        Stop: [
          {
            hooks: [
              {
                type: "command",
                command: `${shellDir}/.claude/hooks/stop-verify.sh`,
              },
            ],
          },
        ],
      },
    };
    return JSON.stringify(minimal, null, 2);
  }

  return template.replace(/\$PROJECT_DIR/g, () => JSON.stringify(shellDir).slice(1, -1));
}

/**
 * Core install function. Takes resolved options, no prompts.
 * @param {object} opts
 * @param {string} opts.projectDir - Absolute path to target directory
 * @param {string} opts.projectName - Display name
 * @param {string} opts.language - typescript | python | general
 * @param {string} opts.tier - starter | pro | expert
 * @param {string} opts.projectType - web-app | cli-tool | agent-project
 * @param {boolean} [opts.force] - Replace existing files, CLAUDE.md too. A copy of each goes to .claude/backups/
 * @param {boolean} [opts.overwrite] - The same, but keep CLAUDE.md. With neither, the user's own files are kept.
 * @param {boolean} [opts.quiet] - Suppress console output
 * @returns {{ skillCount: number, hookCount: number, ruleCount: number, scriptCount: number }}
 */
export function install(opts) {
  const {
    projectDir,
    projectName,
    language,
    tier,
    projectType,
    force = false,
    overwrite = false,
    quiet = false,
  } = opts;
  const claudeDir = join(projectDir, ".claude");
  const tierConfig = TIERS[tier];
  const log = quiet ? () => {} : (msg) => console.log(msg);
  const { put, kept, replaced, backup } = fileWriter(projectDir, force || overwrite);

  // ─── Create directories ───
  mkdirSync(join(claudeDir, "skills"), { recursive: true });
  mkdirSync(join(claudeDir, "hooks"), { recursive: true });
  mkdirSync(join(claudeDir, "rules"), { recursive: true });
  mkdirSync(join(claudeDir, "backups"), { recursive: true });

  if (tierConfig.includeMemory) {
    mkdirSync(join(projectDir, "memory", "daily"), { recursive: true });
  }
  if (tier === "expert") {
    mkdirSync(join(projectDir, "resources", "unread"), { recursive: true });
    mkdirSync(join(projectDir, "resources", "read"), { recursive: true });
  }

  // ─── Copy skills ───
  const skillsSrc = join(HARNESS_ROOT, "skills");
  let skillCount = 0;
  if (tierConfig.skills === null) {
    skillCount = copyDir(skillsSrc, join(claudeDir, "skills"), put);
  } else {
    for (const skill of tierConfig.skills) {
      const src = join(skillsSrc, skill);
      if (existsSync(src)) {
        copyDir(src, join(claudeDir, "skills", skill), put);
        skillCount++;
      }
    }
  }
  log(`  + ${skillCount} skills -> .claude/skills/`);

  // ─── Copy hooks ───
  const hooksSrc = join(HARNESS_ROOT, "hooks");
  let hookCount = 0;
  if (tierConfig.hooks === null) {
    for (const f of readdirSync(hooksSrc)) {
      if (f.endsWith(".sh")) {
        copyFile(join(hooksSrc, f), join(claudeDir, "hooks", f), put);
        hookCount++;
      }
    }
  } else {
    for (const hook of tierConfig.hooks) {
      const src = join(hooksSrc, hook);
      if (existsSync(src)) {
        copyFile(src, join(claudeDir, "hooks", hook), put);
        hookCount++;
      }
    }
  }
  makeExecutable(join(claudeDir, "hooks"));
  log(`  + ${hookCount} hooks -> .claude/hooks/`);

  // ─── Copy rules ───
  const rulesSrc = join(HARNESS_ROOT, "rules");
  let ruleCount = 0;
  if (tierConfig.rules === null) {
    for (const f of readdirSync(rulesSrc)) {
      if (f.endsWith(".md")) {
        copyFile(join(rulesSrc, f), join(claudeDir, "rules", f), put);
        ruleCount++;
      }
    }
  } else {
    for (const rule of tierConfig.rules) {
      const src = join(rulesSrc, rule);
      if (existsSync(src)) {
        copyFile(src, join(claudeDir, "rules", rule), put);
        ruleCount++;
      }
    }
  }

  // Add language-specific rule
  if (language === "typescript") {
    const tsRule = join(rulesSrc, "typescript.md");
    // Expert has copied it already, with every other rule.
    if (existsSync(tsRule) && tierConfig.rules !== null) {
      copyFile(tsRule, join(claudeDir, "rules", "typescript.md"), put);
      ruleCount++;
    }
  } else if (language === "python") {
    put(join(claudeDir, "rules", "python.md"), generatePythonRule());
    ruleCount++;
  }
  log(`  + ${ruleCount} rules -> .claude/rules/`);

  // ─── Generate settings.local.json ───
  const settingsContent = generateSettingsJson(projectDir, tier);
  put(join(claudeDir, "settings.local.json"), settingsContent);

  // ─── CLAUDE.md ───
  if (!existsSync(join(projectDir, "CLAUDE.md")) || force) {
    const examplePath = join(
      HARNESS_ROOT,
      "examples",
      projectType,
      "CLAUDE.md",
    );
    const templatePath = join(HARNESS_ROOT, "templates", "CLAUDE.md.template");
    let claudeContent;

    if (existsSync(examplePath)) {
      // The examples carry a sample title; the project's own name goes there.
      claudeContent = readFileSync(examplePath, "utf-8").replace(
        /^# .*/,
        "# [PROJECT_NAME]",
      );
    } else {
      claudeContent = readFileSync(templatePath, "utf-8");
    }

    claudeContent = claudeContent
      .replace(/\[PROJECT_NAME\]/g, () => projectName)
      .replace(/\[SKILL_COUNT\]/g, String(skillCount));

    put(join(projectDir, "CLAUDE.md"), claudeContent);
  }

  // ─── Memory templates ───
  if (tierConfig.includeMemory) {
    const memoryDir = join(projectDir, "memory");
    if (!existsSync(join(memoryDir, "MEMORY.md"))) {
      copyFile(
        join(HARNESS_ROOT, "templates", "memory", "MEMORY.md.template"),
        join(memoryDir, "MEMORY.md"),
        put,
      );
    }
    if (!existsSync(join(memoryDir, "LEARNINGS.md"))) {
      copyFile(
        join(HARNESS_ROOT, "templates", "memory", "LEARNINGS.md.template"),
        join(memoryDir, "LEARNINGS.md"),
        put,
      );
    }
  }

  // ─── Scripts ───
  const scriptsSrc = join(HARNESS_ROOT, "scripts");
  let scriptCount = 0;
  if (tierConfig.scripts === null) {
    for (const f of readdirSync(scriptsSrc)) {
      if (f.endsWith(".sh")) {
        mkdirSync(join(projectDir, "scripts"), { recursive: true });
        copyFile(join(scriptsSrc, f), join(projectDir, "scripts", f), put);
        scriptCount++;
      }
    }
  } else {
    for (const script of tierConfig.scripts) {
      const src = join(scriptsSrc, script);
      if (existsSync(src)) {
        mkdirSync(join(projectDir, "scripts"), { recursive: true });
        copyFile(src, join(projectDir, "scripts", script), put);
        scriptCount++;
      }
    }
  }
  // copyFile made our scripts executable; the user's own files in scripts/ keep their mode.

  // ─── .gitignore update ───
  if (gitCheck(projectDir)) {
    updateGitignore(projectDir);
  }

  if (kept.length > 0) log(`  ! kept your own ${kept.join(", ")}`);
  if (replaced.length > 0) log(`  ! replaced ${replaced.join(", ")}; the old copies are in ${backup}/`);

  const result = { skillCount, hookCount, ruleCount, scriptCount };

  // ─── Observability: append a run record for this state-mutating scaffold install ───
  // Suppressed under quiet (tests/eval) so the suite never writes to the real audit log.
  if (!quiet) {
    logRun("scaffold-install", {
      projectName,
      language,
      tier,
      projectType,
      ...result,
    });
  }

  return result;
}
