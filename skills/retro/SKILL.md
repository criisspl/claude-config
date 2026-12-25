---
name: retro
description: Use when the user asks for the weekly retro of how Claude Code was used, covering spend by model, expensive sessions, what the guard hooks blocked and repeated requests that should become a skill.
disable-model-invocation: true
model: sonnet
---

Weekly retro of Claude Code usage. You only read and propose; change nothing unless told to.

1. Spend: `"${CLAUDE_CONFIG_DIR:-$HOME/.claude}/hooks/cost-report.sh" 7` (tokens by ticket and model) and, for detail, `~/.cache/claude-guard/cost.jsonl` (one line per Stop, cumulative; the last one per `session` counts; last 7 days). If it doesn't exist, say so and stop.
2. Blocks: `~/.cache/claude-guard/bloqueos.jsonl` (`{ts,hook,motivo,cwd}`; only rm-safety, protect-config and read-guard) and, if needed, `observe.log`. Count by hook and reason. No file = no data yet (the hooks create it when they block).
3. Compute: % of spend by model (use `cost-report.sh --jira X` or `--rama X` for the cost of a specific session), Opus spent on mechanical tasks (searches, summaries, git, formatting) that would go to `mecanico`/`buscador`/`implementador`, the 3 most expensive sessions and what made them expensive, and the hooks that block the most.
4. Repetitions: in the week's transcripts (`~/.claude/projects/*/*.jsonl`, only the user's messages), look for requests repeated almost identically (3 times or more) and corrections the user had to make more than once. Each one is a candidate for a skill, rule or memory entry.
5. Propose 3-5 actionable changes to `CLAUDE.md`, `rules/` or `agents/`, each with its evidence in one line and a suggested diff (for a new skill, its whole `SKILL.md`). For example: a delegation rule if Opus does mechanical work; a `.rgignore` pattern if `read-guard` always blocks the same folder; an exception or notice if a hook gets in the way without adding anything.

Output format:

**Summary:** total tokens · % by model · number of blocks

**Expensive sessions:** up to 3, with ticket/branch and likely reason

**Blocks:** hook · reason · times

**Repetitions:** request or correction · times · skill, rule or memory

**Proposals:** numbered, each with evidence and diff

End by asking which to apply.
