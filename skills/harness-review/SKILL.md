---
name: harness-review
description: Review a Claude Code harness for quality, token efficiency, and correctness. Based on harness engineering research.
---

## The Core Insight

A harness that fits its model badly wastes it: GPT-5.4 scored 51.3% in one harness and 94.9% in another on the same test ([arXiv 2606.26158](https://arxiv.org/abs/2606.26158)). Over many models the model counts for more, and the harness mostly changes what a task costs ([arXiv 2612.05657](https://arxiv.org/abs/2612.05657)). So test each part, and take out what does not earn its place.

## Review Checklist

### 1. Context Loading

- [ ] Bootstrap memory under 2,000 tokens?
- [ ] Skills loaded on-demand, not all upfront?
- [ ] Total input under 40% of context window? (past 60% = "dumb zone")

### 2. Tool Design

- [ ] Each tool has a clear, one-sentence description?
- [ ] Failed tool calls return actionable error messages (not stack traces)?
- [ ] Tool results are concise (no dumping raw HTML/JSON)?

### 3. Error Recovery

- [ ] Retry logic with exponential backoff?
- [ ] Graceful degradation (if tool X fails, try alternative)?
- [ ] Never silent swallowing of errors?

### 4. Model Routing

- [ ] Parsing/extraction tasks directed to cheapest tier?
- [ ] Reasoning/planning directed to middle tier?
- [ ] Architecture/complex decisions directed to top tier?
- [ ] Never sending 100K tokens to the expensive model?

### 5. Memory Management

- [ ] Important facts written to disk BEFORE compaction?
- [ ] Memory files have clear structure (not just append-only)?
- [ ] Cross-session memory actually loads at session start?

### 6. Planning

- [ ] Uses task tracking for multi-step coherence?
- [ ] Each step has a testable definition of done?
- [ ] Can explain what it's doing and why at any point?
