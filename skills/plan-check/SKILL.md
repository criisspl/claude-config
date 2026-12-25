---
name: plan-check
description: Use when the user asks whether the implementation follows the agreed plan, or to check plan adherence of the current branch (for example /plan-check PLAN.md) after implementing or after a compaction.
argument-hint: "[plan path] [base branch]"
disable-model-invocation: true
---

Check whether the branch follows the agreed plan, with an isolated read: the thread's self-assessment doesn't see deviations well, especially after compacting. Read-only.

1. Plan: the path in the argument; if there is none, `PLAN.md` at the root or the last plan approved in this conversation (copy it literally, without summarizing). If there is none, ask and stop.
2. Base: the second argument, or the default branch (usually `main`).
3. Launch the `pr-reviewer` agent with just this: «Plan mode. Plan: <plan>. Base: <base>.». Don't pass it the conversation or your opinion on how it went.
4. Show its answer as is. If there is `missing` or `out of plan`, ask whether to fix it, update the plan or leave it.
