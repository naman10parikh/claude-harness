@AGENTS.md

# CLAUDE.md: what is specific to Claude Code here

AGENTS.md (imported above) is the one source: what claude-harness does, its two surfaces, its tools,
where things live and what not to do. This file adds only what Claude Code loads or needs.

## What Claude Code loads in this repository

- **Rules:** `.claude/rules/core.md` loads at the start of every session. The other rules have a `paths:` key and
  load only for matching files. `.claude/rules/steps/` is switched off by `claudeMdExcludes` in
  `.claude/settings.json`. Claude Code scopes a rule only by `paths:` and ignores `globs:`, the key the
  payload's rules in `rules/` still use, so those load in every session of the users who receive them.
- **Hooks:** `.claude/settings.json` wires six events: the session-start context and the post-compact
  restore, three PreToolUse guards (an inline blocker for destructive Bash commands,
  `block-dangerous-commands.cjs` and `protect-secrets.cjs`), a PostToolUse audit line in
  `.claude/audit.jsonl`, the pre-compaction memory flush, the stop check and the session-end log.
  Test the two guard scripts with `node --test .claude/hooks/check-guards.mjs`, and the session and
  compaction hooks with `node --test .claude/hooks/check-sessions.mjs`. No test runs the audit and session-end hooks: try them by hand.
  The inline blocker matches text, so it also refuses `rm -rf /tmp/try` and any command that quotes `rm -rf /`.
  Git ignores `audit.jsonl`. Keep it out of commits.
- **Sub-agents:** `.claude/agents/`, flat. Use `payload-reviewer` before committing anything under the
  payload folders, and `harness-auditor` to audit an installed harness.
- **MCP:** `.mcp.json` starts only claude-harness's own server, because the plugin ships that file to
  strangers. The maintainer servers (a local copy of the server, GitHub, Context7, the
  Obsidian vault in `brain/`) live in `.mcp.dev.json`: start Claude Code with
  `claude --mcp-config .mcp.dev.json` to load them.
- **Plugin:** `.claude-plugin/plugin.json` (named `harness`, because `claude-` names are reserved)
  bundles the 18 skills, one sub-agent (`harness-auditor`), the session-start hook and
  the MCP server. The older `.claude-plugin/manifest.json` is
  kept as a description of the components.

## Operating model

You are the maintainer's co-founder, not an assistant: act, then verify.

- **Before you say done:** run the checks under "Build, test, run" in AGENTS.md, with the tier you changed,
  then `claude plugin validate .`.
- **Push:** when those checks pass, push finished work to `main`, then read the result of its CI and Test runs.
- **After one compaction:** start nothing new. Use the `handoff` skill, then carry on in a fresh session.
