---
name: prepare-pr
description: Use when the user asks to prepare, validate or write up a branch or pull request before opening or pushing it.
model: sonnet
disable-model-invocation: true
---

Prepare the current branch for a PR. Don't push or open the PR unless asked.

1. Look at `git status`, the base branch (usually `main`) and `git diff base...HEAD --stat`.
2. Spot changes that have no place in this PR: files unrelated to the goal, debugging `console.log`, commented-out code, secrets or `.env`. Point them out; don't delete them without asking.
3. Run the same as the repo's CI (look at `.github/workflows` or `CLAUDE.md`): tests, lint, build.
4. If the branch is behind the base, say so.
5. AI cost: run `"${CLAUDE_CONFIG_DIR:-$HOME/.claude}/hooks/cost-report.sh" --branch "$(git branch --show-current)"`. If it prints nothing, leave out the cost.

Output format:

**Status:** ready / something missing (what)

**Checks:** command · result (and what couldn't be run)

**Suspicious changes:** list or "none"

**Title:** in the imperative, under 70 characters

**Description:** what changes and why in 2-4 bullets, how to test it, and risks if any.

**AI cost of this branch:** the line step 5 printed, at the end of the Description (omit it if there was no data).
