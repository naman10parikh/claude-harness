#!/bin/bash
# Post-compaction context restore. Fires via SessionStart with "compact" matcher.
# Re-injects critical context after auto-compaction.

# Claude Code keeps at most 10,000 characters of a hook's output. Over that, the model sees only the first 2,000. So
# every file gets a share here, and its heading names the file for the rest (test/hook-output-cap.test.js).

set -euo pipefail

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
ANCHOR_FILE="$PROJECT_DIR/.claude/anchor-state.md"
TODAY=$(date '+%Y-%m-%d')
DAILY_FILE="$PROJECT_DIR/memory/daily/$TODAY.md"
TASK_FILE="$PROJECT_DIR/.claude/active-task.md"
HANDOFF_FILE="$PROJECT_DIR/.claude/handoff.md"
# The event on stdin names the session, so each session keeps its own count.
SESSION_ID=""
if [ ! -t 0 ]; then
  SESSION_ID=$(LC_ALL=C sed -n 's/.*"session_id": *"\([A-Za-z0-9_-]*\)".*/\1/p' | tail -1 || true)
fi
SESSION_COUNTER="/tmp/claude-compact-session-count${SESSION_ID:+-$SESSION_ID}"

echo "=== CONTEXT RESTORED AFTER COMPACTION ==="
echo ""

# 1. Compaction count warning
if [ -f "$SESSION_COUNTER" ]; then
  COUNT=$(cat "$SESSION_COUNTER")
  echo "Compaction count this session: $COUNT"
  if [ "$COUNT" -ge 2 ]; then
    echo ""
    echo "**WARNING: Context compacted ${COUNT} times.**"
    echo "**Write handoff doc and start a new session.**"
  else
    echo "First compaction. Work efficiently to avoid another."
  fi
  echo ""
fi

# 2. Active task
if [ -f "$TASK_FILE" ]; then
  echo "=== ACTIVE TASK (resume this; the start of .claude/active-task.md) ==="
  head -c 1500 "$TASK_FILE"
  echo ""
fi

# 3. Anchor state
if [ -f "$ANCHOR_FILE" ]; then
  echo "=== ANCHOR STATE (the start of .claude/anchor-state.md) ==="
  head -c 2000 "$ANCHOR_FILE"
  echo ""
fi

# 4. Recent daily log
if [ -f "$DAILY_FILE" ]; then
  echo "=== TODAY'S LOG (the end of memory/daily/$TODAY.md) ==="
  tail -c 1200 "$DAILY_FILE"
  echo ""
fi

# 5. Handoff doc
if [ -f "$HANDOFF_FILE" ]; then
  echo "=== HANDOFF DOC (the start of .claude/handoff.md) ==="
  head -c 2200 "$HANDOFF_FILE"
  echo ""
fi

# 6. Uncommitted files
MODIFIED=$({ git -C "$PROJECT_DIR" diff --name-only 2>/dev/null || true; } | head -12 | cut -c1-100)
if [ -n "$MODIFIED" ]; then
  echo "=== UNCOMMITTED FILES ==="
  echo "$MODIFIED"
  echo ""
fi

# 7. Recent commits
echo "=== RECENT COMMITS ==="
{ git -C "$PROJECT_DIR" log --oneline -5 2>/dev/null || echo "(none)"; } | cut -c1-120
echo ""

# 8. Instructions
echo "=== INSTRUCTIONS ==="
if [ -f "$SESSION_COUNTER" ] && [ "$(cat "$SESSION_COUNTER")" -ge 2 ]; then
  echo "1. Write handoff doc (.claude/handoff.md)"
  echo "2. Commit any uncommitted work"
  echo "3. Tell the user: 'Context degraded — start a new session.'"
else
  echo "1. Read the active task above and resume working"
  echo "2. Use sub-agents for research to preserve context"
  echo "3. Next compaction triggers degradation warning"
fi
echo "=== END RESTORE ==="
