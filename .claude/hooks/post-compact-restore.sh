#!/bin/bash
# Post-Compaction Context Restore V2 — fires via SessionStart with "compact" matcher.
# Injects critical context back into Claude's awareness after auto-compaction.
#
# V2 upgrades (maintainer mandate #9):
#   - Includes maintainer prompt titles for continuity
#   - Includes skills/tools inventory count
#   - Includes handoff doc if exists (bridges sessions)
#
# The stdout of this script gets injected directly into Claude's context.

# Claude Code keeps at most 10,000 characters of a hook's output. Over that, the model sees only the first 2,000. So
# every file gets a share here, and its heading names the file for the rest (test/hook-output-cap.test.js).

set -euo pipefail

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$PROJECT_ROOT}"
ANCHOR_FILE="$PROJECT_DIR/.claude/anchor-state.md"
TODAY=$(date '+%Y-%m-%d')
DAILY_FILE="$PROJECT_DIR/memory/daily/$TODAY.md"
TASK_FILE="$PROJECT_DIR/.claude/active-task.md"
HANDOFF_FILE="$PROJECT_DIR/.claude/handoff.md"
# One count per session, the same file name as in pre-compact-memory-flush.sh.
SESSION_ID=$({ [ -t 0 ] || cat; } | grep -o '"session_id" *: *"[^"]*"' | head -1 | cut -d'"' -f4 | tr -cd 'A-Za-z0-9-' || true)
SESSION_COUNTER="/tmp/claude-compact-session-count${SESSION_ID:+-$SESSION_ID}"

echo "=== CONTEXT RESTORED AFTER COMPACTION ==="
echo ""

# 1. Compaction count warning
if [ -f "$SESSION_COUNTER" ]; then
  COUNT=$(cat "$SESSION_COUNTER")
  echo "Compaction count this session: $COUNT"
  if [ "$COUNT" -ge 1 ]; then
    echo ""
    echo "**HARD STOP: Context has been compacted ${COUNT} times this session.**"
    echo "**Maintainer Directive #16: STOP at 1 compaction. 35 compactions in session 64 was unacceptable.**"
    echo "**IMMEDIATELY: Write /handoff, tell maintainer to start new chat. DO NOT continue working.**"
  else
    echo "First compaction. Next one triggers HARD STOP per Directive #16."
    echo "Finish current task quickly, then write handoff proactively."
  fi
  echo ""
fi

# 2. Active task (RALF-WIGM loop — keep working)
if [ -f "$TASK_FILE" ]; then
  echo "=== ACTIVE TASK (resume this; the start of .claude/active-task.md) ==="
  head -c 1500 "$TASK_FILE"
  echo ""
fi

# 3. Anchor state (what was happening right before compaction)
if [ -f "$ANCHOR_FILE" ]; then
  echo "=== ANCHOR STATE (pre-compaction snapshot; the start of .claude/anchor-state.md) ==="
  head -c 1800 "$ANCHOR_FILE"
  echo ""
fi

# 4. Recent daily log entries (contains maintainer's recent directives)
if [ -f "$DAILY_FILE" ]; then
  echo "=== TODAY'S LOG (the end of memory/daily/$TODAY.md) ==="
  tail -c 1100 "$DAILY_FILE"
  echo ""
fi

# 5. Handoff doc (session continuity — bridges sessions)
if [ -f "$HANDOFF_FILE" ]; then
  echo "=== HANDOFF DOC (session continuity; the start of .claude/handoff.md) ==="
  head -c 1900 "$HANDOFF_FILE"
  echo ""
fi

# 6. Maintainer prompts summary (know what the maintainer cares about)
echo "=== MAINTAINER PROMPTS (titles) ==="
for f in $(find "$PROJECT_DIR/resources/maintainer-prompts" -name "*.md" -type f 2>/dev/null | sort); do
  TITLE=$(head -1 "$f" | sed 's/^# //')
  echo "  - $(basename "$f"): $TITLE"
done
echo ""

# 7. Current git work (what files are being modified)
# `|| true`: with no changed file grep finds nothing, and under pipefail that would end the hook without a word.
MODIFIED=$({ git -C "$PROJECT_DIR" diff --name-only 2>/dev/null | grep -v '.claude/backups/' | head -12 | cut -c1-100; } || true)
if [ -n "$MODIFIED" ]; then
  echo "=== UNCOMMITTED FILES (your active work) ==="
  echo "$MODIFIED"
  echo ""
fi

# 8. Recent commits (momentum context)
echo "=== RECENT COMMITS ==="
{ git -C "$PROJECT_DIR" log --oneline -5 2>/dev/null || echo "(none)"; } | cut -c1-120
echo ""

# 9. Quick inventory
SKILL_COUNT=$({ find "$PROJECT_DIR/.claude/skills" -name "SKILL.md" -type f 2>/dev/null || true; } | wc -l | tr -d ' ')
RESOURCE_COUNT=$({ find "$PROJECT_DIR/resources/read" -name "*.md" -type f 2>/dev/null || true; } | wc -l | tr -d ' ')
echo "=== INVENTORY: $SKILL_COUNT skills | $RESOURCE_COUNT resources ==="
echo ""

echo "=== INSTRUCTIONS ==="
if [ -f "$SESSION_COUNTER" ] && [ "$(cat "$SESSION_COUNTER")" -ge 1 ]; then
  echo ">>> HARD STOP — COMPACTION LIMIT REACHED <<<"
  echo ">>> You MUST do ONLY these 3 things, in order:"
  echo ">>>   1. Write handoff doc (.claude/handoff.md)"
  echo ">>>   2. Commit any uncommitted work"
  echo ">>>   3. Tell maintainer: 'Context compacted $(cat "$SESSION_COUNTER")x — start a new chat.'"
  echo ">>> DO NOT continue feature work. DO NOT start new tasks."
  echo ">>> DO NOT ignore this instruction. Session 86 hit 21 compactions because this was ignored."
else
  # Check for active VP missions (grid spawn in progress)
  MISSION_COUNT=$({ find "$PROJECT_DIR/.claude/vp-missions" -name "*.md" -type f 2>/dev/null || true; } | wc -l | tr -d ' ')
  if [ "$MISSION_COUNT" -gt 0 ]; then
    echo ">>> ACTIVE MISSIONS DETECTED ($MISSION_COUNT VP mission files) <<<"
    echo ">>> A grid spawn was in progress before compaction. RESUME IT."
    echo ">>>   1. Read .claude/vp-missions/ to understand the company"
    echo ">>>   2. Spawn grid: agentgrid NxM claude"
    echo ">>>   3. Tell each pane to read its own mission file: .claude/vp-missions/{role}.md"
    echo ">>> Do NOT pick up random tasks from the shared task list."
    echo ">>> The mission files ARE your next action."
  else
    echo "1. Read the active task above and RESUME working on it"
    echo "2. Do NOT ask the maintainer what to do — the task file tells you"
  fi
  echo "3. Use sub-agents for research to preserve your context window"
  echo "4. Maintainer prompts are SACRED — if recent one exists, address it first"
  echo "5. Next compaction triggers HARD STOP — work efficiently"
fi
echo "=== END COMPACTION RESTORE ==="
