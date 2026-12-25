---
name: auditar-config
description: Use when the user asks to audit or clean up their Claude Code setup itself - installed skills, agents and CLAUDE.md files - for overlaps, broken frontmatter, token cost or redundant instructions.
disable-model-invocation: true
model: sonnet
---

Audit of Claude Code's own configuration (global and the current project's). You only read and propose; change nothing unless told to.

1. Inventory, with line counts (`wc -l`) and whether it is global or project:
   - Skills: `~/.claude/skills/*/SKILL.md`, `.claude/skills/*/SKILL.md` and plugin ones (`~/.claude/plugins/**/skills/*/SKILL.md`).
   - Agents: `~/.claude/agents/*.md`, `.claude/agents/*.md`.
   - Instructions: `~/.claude/CLAUDE.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `.claude/rules/*.md` and whatever they import with `@`.
2. Broken: frontmatter without `---`, without `name` or `description`, `name` different from the folder, fields with values that don't exist. Remind the user that `/status` also lists what is broken and hook matchers that never match: you can't run that yourself.
3. Overlaps: skills or agents whose `description` covers the same (e.g. two code reviewers), and skills that duplicate a Claude Code command (`/code-review`, `/simplify`, `/plan`).
4. CLAUDE.md: instructions repeated between files or with a rule in `rules/`, long sentences that fit in one line, things Claude already does without being told, and what only applies to one project but sits in the global one.
5. Cost: everything loaded in each session (CLAUDE.md + imports + skill descriptions) in lines, and the 3 biggest pieces.

Output format:

**Summary:** number of skills · agents · lines loaded per session

**Broken:** file · problem

**Overlaps:** A ↔ B · what they share · which to remove or merge

**CLAUDE.md:** numbered proposal with the diff

End by asking which to apply.
