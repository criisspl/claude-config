# Token saving

Each turn pays for all the accumulated context again. Almost all the saving comes from keeping it small.

## Context

- New task with the conversation loaded with something else: `/clear` before starting (the model can't run it; it reminds once at the start of the session).
- Same task and the context goes over ~100k: `/compact`. It costs about 70k, so don't repeat it; when changing phase, `/clear` with a 5–10 line summary is better.
- Optional hook that enforces it: [`hooks-de-contexto.md`](hooks-de-contexto.md).

## Reading and searching

- Understanding or locating code: CodeGraph first (if there is `.codegraph/`).
- Large files with `offset`/`limit`; don't reread what was already read.
- Long tests, logs and broad searches: to a subagent, so only the summary comes back to the main thread.

## Writing

- Targeted changes with `Edit`; don't rewrite whole files.
- Code in the chat: only the fragment that changes.
- Short answers: what was asked, no closing summaries or extras.

## Delegating

- Mechanical work goes to Haiku, code with a plan to Sonnet, Opus when needed, without asking for an ok ([`elegir-modelo.md`](elegir-modelo.md)).
- Screenshots: never in the main thread ([`capturas-en-subagente.md`](capturas-en-subagente.md)).
- Parallel agents: the minimum needed (max. 5) and only with independent tasks.
