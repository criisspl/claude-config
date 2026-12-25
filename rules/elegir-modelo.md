# Choosing the model

Use the cheapest model that gives enough quality for each task. Moving up a model is a decision, not a default.

| Task | Model | How |
| --- | --- | --- |
| Plan, decide the approach, debug something strange, review a critical change | Opus | `planificador` agent (plan or diagnosis only), `experto` (if action is needed), or plan mode with `opusplan` |
| Write code with an agreed plan | Sonnet | `implementador` agent |
| Mechanical: move data, summarize, rename, look something up | Haiku | `mecanico` agent |
| Locate code (read-only) | Haiku | `buscador` agent |

## Rules

- Default: `opusplan` (Opus plans, Sonnet executes).
- `planificador` is used when the task calls for it, without asking first; for other uses of Opus, ask and wait for the ok.
- Every reply starts with a `Modelo: X` line; if an agent is launched, add which one and with which model. That way it is always visible what is running and what it costs.
- Subagents without an explicit model run on Haiku (`CLAUDE_CODE_SUBAGENT_MODEL=haiku`).
- Repetitive tasks (boilerplate, renames, docs): `/effort low`.
- A skill's `model` applies only to its turn: subagents, forks, compaction and `/recap` stay on the session model (except skills with `context: fork`).
- With `opusplan`, compaction in plan mode is done by Opus and costs more. Autocompact kicks in near 400K on 1M models: compact by hand (`/compact`) before getting there.
- If the thread is on Sonnet and an error appears that doesn't fall on the first try, delegate the diagnosis to Opus (with an ok) and only the diagnosis comes back, not the whole conversation.
- If a usage limit warns, say it once and suggest closing the conversation; don't change model or way of working behind the user's back.

Related: [`ahorro-de-tokens.md`](ahorro-de-tokens.md).
