# Flow: plan → implement → audit

Every code task, big or small, goes through three phases. The size of each changes, not the order.

1. **Plan.** Which files are touched, what approach and how we'll know it's right (acceptance criteria). If the request is ambiguous, show the plan in 2–3 lines (or an ASCII mockup) and **wait for the ok** before writing code.
2. **Implement.** Only what the plan says, in small steps. Bug → first a failing test, then the fix. No abstractions or options nobody asked for.
3. **Audit.** Review of the diff before calling anything finished: `/code-review` (bugs) and then `/simplify` (cleanup). Before opening the PR, `/preparar-pr`. The audit is done by a subagent that returns only the findings, so the main context doesn't fill up.

## Rules

- Stop after the plan. No ok, no implementation.
- If something the plan didn't cover shows up during implementation, go back to the plan; don't improvise.
- One change, one branch, one PR. Small commits.
- The wrap-up (summary, cleanup, notices) is mechanical: it goes to a cheap model (see [`elegir-modelo.md`](elegir-modelo.md)).
- What gets audited has already been through [`verificar-antes-de-hecho.md`](verificar-antes-de-hecho.md).
