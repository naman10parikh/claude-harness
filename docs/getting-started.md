# Getting Started

## Prerequisites

- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) installed and authenticated
- Node.js 20.18.1 or later
- Bash (macOS/Linux/WSL)
- Git (the hooks read commits and changed files)

## Installation

From your project folder:

```bash
npx -y -p github:naman10parikh/claude-harness claude-harness init
```

It asks for a name, a language, a tier and a project type. Pass `--name`, `--language`, `--tier` and `--type` to skip the questions.

This:
1. Copies the tier's skills, hooks and rules into `.claude/`, and its scripts into `scripts/`
2. Writes `.claude/settings.local.json` with the hook wiring and environment variables
3. For `pro` and `expert`, creates `memory/` with MEMORY.md, LEARNINGS.md and a `daily/` folder
4. Writes `CLAUDE.md` only when you have none. `--force` replaces the one you have

A skill, hook, rule or script of your own with the same name stays as it is, and `init` names it. When you choose to
overwrite, or pass `--force`, the old copy of each replaced file goes to `.claude/backups/before-init-<time>/`.

### What Gets Installed

```
your-project/
├── .claude/
│   ├── settings.local.json      # Hook wiring + env vars
│   ├── hooks/                   # starter 2, pro 6, expert 6
│   ├── skills/                  # starter 2, pro 5, expert 18
│   └── rules/                   # rules for the tier and your language
├── scripts/                     # verify.sh; pro and expert add auto-switch.sh
└── memory/                      # pro and expert only
    ├── MEMORY.md                # Long-term memory index
    ├── LEARNINGS.md             # Mistake/rule database
    └── daily/                   # Daily session logs
```

### What You Write

The installer creates a minimal `CLAUDE.md` if one doesn't exist. Customize it with your project's:

- **Identity** — What the project is, what you're building
- **Tech stack** — Languages, frameworks, databases
- **Code style** — Your conventions, not the harness defaults
- **Principles** — How Claude should operate in your project

The harness provides the *infrastructure* (hooks, skills, memory). You provide the *identity* (CLAUDE.md).

## First Session

After installation, start Claude Code in your project:

```bash
cd your-project
claude
```

On startup, the session-start hook adds the project's context to the session. Its output looks like this (shortened, pro tier, TypeScript):

```
=== SESSION CONTEXT ===
Date: 2026-03-17

=== INVENTORY ===
Skills: 5 | Rules: 3

=== READY ===
```

This means the session-start hook ran. It does not test the other hooks.

## Core Workflow

### 1. Session Start (Automatic)

The `session-start-context.sh` hook runs on every session start. It loads:

- Current state from CONTEXT.md
- Today's daily log (if exists)
- Long-term memory from MEMORY.md
- Recent learnings from LEARNINGS.md
- Last 10 git commits
- Unread resources alert
- Git status summary
- Skills and rules count

You don't need to do anything — this happens automatically.

### 2. Working (Skills On-Demand)

Use skills with slash commands:

```
/deep-think         # Before architecture decisions
/troubleshoot       # When stuck on an error
/sprint             # To plan a focused work session
/self-improve       # Weekly: analyze sessions, extract patterns
```

Skills are loaded on-demand. Only ~70 tokens of metadata per skill are in memory at startup. The full skill content loads when you invoke it.

### 3. Context Compaction (Automatic)

When your context hits 80% capacity:

1. **PreCompact hook fires** — writes anchor state, backup, and daily log entry
2. **Claude auto-compacts** — summarizes the conversation
3. **The SessionStart hook with the `compact` matcher fires.** It re-injects the anchor state, active task, daily log and recent commits
4. **You continue working**

Starter has no compaction hooks. From the second compaction on, the hooks print a warning and ask for a handoff. They do not end the session, so start a new one yourself.

### 4. Session End (Automatic)

In `pro` and `expert`, the `session-end-log.sh` hook adds the time and the number of modified files to `memory/daily/YYYY-MM-DD.md`.

## Verifying the Installation

Check that everything is wired correctly:

```bash
bash scripts/verify.sh
```

It checks CLAUDE.md, skills, hooks, rules, settings, memory, git and the `claude` command. The settings of `pro` and `expert` wire SessionStart, PreToolUse, PreCompact, Stop and SessionEnd. Starter wires SessionStart, PreToolUse and Stop.

## Customizing for Your Project

### Disable Hooks You Don't Need

Edit `.claude/settings.local.json` and remove the hook's entry. For example, remove the `Stop` entry if you do not want `stop-verify.sh` to hold the session while more than three files are uncommitted.

### Change the Compaction Threshold

In `settings.local.json`, adjust:

```json
{
  "env": {
    "CLAUDE_AUTOCOMPACT_PCT_OVERRIDE": "80"
  }
}
```

Lower values (70-80) = more frequent but higher-quality compactions.
Higher values (85-95) = less frequent but lower-quality compactions.

Research suggests 80% is the sweet spot (claudefa.st).

### Add Project-Specific Rules

Create `.claude/rules/my-rule.md` with your project's conventions. A rule loads in every session unless its frontmatter has a `paths:` list, such as `paths: ["**/*.ts"]`. Claude Code ignores a `globs:` key.

### Enable MCP Servers

Edit `settings.local.json`:

```json
{
  "enabledMcpjsonServers": ["github", "context7", "memory"]
}
```

`init` does not write a `.mcp.json`. Define your servers in one at your project root first, then list their names here.

## Next Steps

- [Skills Guide](skills-guide.md) — How to use, create, and manage skills
- [Hooks Guide](hooks-guide.md) — How every hook works and how to create your own
