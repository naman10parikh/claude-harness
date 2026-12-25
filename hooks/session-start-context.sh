#!/bin/bash
# Injects full project context on session start.
# Loads: CLAUDE.md state, memory, learnings, git status, inventory.

# Claude Code keeps at most 10,000 characters of a hook's output. Over that, the model sees only the first 2,000. So
# every file gets a share here, and its heading names the file for the rest (test/hook-output-cap.test.js).

set -euo pipefail

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
CLAUDE_DIR="$PROJECT_DIR/.claude"
TODAY=$(date '+%Y-%m-%d')
DAILY_FILE="$PROJECT_DIR/memory/daily/$TODAY.md"
# The event on stdin says how the session began: startup, clear, resume or compact.
SOURCE=""
if [ ! -t 0 ]; then
  SOURCE=$(LC_ALL=C sed -n 's/.*"source": *"\([a-z]*\)".*/\1/p' | tail -1 || true)
fi

echo "=== SESSION CONTEXT ==="
echo "Date: $TODAY"
echo ""

# Current state
if [ -f "$PROJECT_DIR/CONTEXT.md" ]; then
  head -c 1200 "$PROJECT_DIR/CONTEXT.md"
  echo ""
fi

echo ""
echo "=== TODAY'S MEMORY (the end of memory/daily/$TODAY.md) ==="
if [ -f "$DAILY_FILE" ]; then
  tail -c 1200 "$DAILY_FILE"
else
  echo "(First session today — no entries yet)"
fi

echo ""
echo "=== LONG-TERM MEMORY (the start of memory/MEMORY.md) ==="
if [ -f "$PROJECT_DIR/memory/MEMORY.md" ]; then
  head -c 1300 "$PROJECT_DIR/memory/MEMORY.md"
  echo ""
fi

echo ""
echo "=== LEARNINGS (the end of memory/LEARNINGS.md) ==="
if [ -f "$PROJECT_DIR/memory/LEARNINGS.md" ]; then
  tail -c 1200 "$PROJECT_DIR/memory/LEARNINGS.md"
fi

echo ""
echo "=== RECENT COMMITS ==="
{ git -C "$PROJECT_DIR" log --oneline -10 2>/dev/null || echo "(no git history)"; } | cut -c1-90

# Auto-detect unread resources
if [ -d "$PROJECT_DIR/resources/unread" ]; then
  UNREAD_COUNT=$(find "$PROJECT_DIR/resources/unread" -name "*.md" -type f 2>/dev/null | wc -l | tr -d ' ')
  if [ "$UNREAD_COUNT" -gt 0 ]; then
    echo ""
    echo "=== ACTION REQUIRED: $UNREAD_COUNT UNREAD RESOURCES ==="
    { find "$PROJECT_DIR/resources/unread" -name "*.md" -type f -exec basename {} \; 2>/dev/null | sort | head -8 | cut -c1-80; } || true
    echo ">>> Process these with /integrate-resources before starting work."
  fi
fi

# Git status
# `|| true` keeps pipefail from ending the hook in a folder that is not a git repository.
MODIFIED=$({ git -C "$PROJECT_DIR" diff --name-only 2>/dev/null || true; } | wc -l | tr -d ' ')
UNTRACKED=$({ git -C "$PROJECT_DIR" ls-files --others --exclude-standard 2>/dev/null || true; } | wc -l | tr -d ' ')
if [ "$MODIFIED" -gt 0 ] || [ "$UNTRACKED" -gt 0 ]; then
  echo ""
  echo "=== GIT STATUS: $MODIFIED modified, $UNTRACKED untracked ==="
fi

# Skills & tools inventory
echo ""
echo "=== INVENTORY ==="
SKILL_COUNT=$({ find "$CLAUDE_DIR/skills" -name "SKILL.md" -type f 2>/dev/null || true; } | wc -l | tr -d ' ')
RULE_COUNT=$({ find "$CLAUDE_DIR/rules" -name "*.md" -type f 2>/dev/null || true; } | wc -l | tr -d ' ')
echo "Skills: $SKILL_COUNT | Rules: $RULE_COUNT"

# Load anchor state if recent (post-compaction recovery)
ANCHOR_FILE="$CLAUDE_DIR/anchor-state.md"
if [ -f "$ANCHOR_FILE" ]; then
  if [ "$(uname)" = "Darwin" ]; then
    ANCHOR_AGE=$(( ($(date +%s) - $(stat -f %m "$ANCHOR_FILE")) / 60 ))
  else
    ANCHOR_AGE=$(( ($(date +%s) - $(stat -c %Y "$ANCHOR_FILE")) / 60 ))
  fi
  if [ "$ANCHOR_AGE" -lt 120 ]; then
    echo ""
    echo "=== POST-COMPACTION ANCHOR STATE (${ANCHOR_AGE}m ago; the start of .claude/anchor-state.md) ==="
    # The compaction warning is about the session that wrote it, so a new session does not get it.
    case "$SOURCE" in
      startup|clear) { LC_ALL=C sed '/^## Compaction Health$/,$d' "$ANCHOR_FILE" | head -c 1200; } || true ;;
      *) head -c 1200 "$ANCHOR_FILE" ;;
    esac
    echo ""
    echo ">>> Context was recently compacted. Read the anchor state above."
  else
    rm -f "$ANCHOR_FILE"
  fi
fi

# Load last-session-output if recent (auto-switch continuity)
LAST_OUTPUT_FILE="$CLAUDE_DIR/last-session-output.md"
if [ -f "$LAST_OUTPUT_FILE" ]; then
  if [ "$(uname)" = "Darwin" ]; then
    LAST_AGE=$(( ($(date +%s) - $(stat -f %m "$LAST_OUTPUT_FILE")) / 60 ))
  else
    LAST_AGE=$(( ($(date +%s) - $(stat -c %Y "$LAST_OUTPUT_FILE")) / 60 ))
  fi
  if [ "$LAST_AGE" -lt 60 ]; then
    echo ""
    echo "=== LAST SESSION STATE (${LAST_AGE}m ago; the start of .claude/last-session-output.md) ==="
    head -c 1200 "$LAST_OUTPUT_FILE"
    echo ""
    echo ">>> Resume from where the previous session left off."
  else
    rm -f "$LAST_OUTPUT_FILE"
  fi
fi

echo ""
echo "=== READY ==="
