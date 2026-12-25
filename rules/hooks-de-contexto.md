# Context hooks: `ctx-guard` and `compact-reinject`

Two hooks that uphold [`ahorro-de-tokens.md`](ahorro-de-tokens.md) without relying on anyone's memory.

## `ctx-guard` (UserPromptSubmit)

Blocks the prompt when the session context goes over a limit (140,000 tokens by default) and asks for `/compact` (same task) or `/clear` (new task). Lets `/compact` and `/clear` through. Counts only what comes after the last compact, because right after it the old usage would still show. Tune it with `CTX_GUARD_LIMIT`. With `CTX_GUARD_MODE=light` it doesn't block: it only warns (`additionalContext`); the default is `hard`. From `CTX_GUARD_HANDOFF` (120,000) up to the limit, it injects an instruction for Claude to end its reply with a handoff prompt to paste after `/clear`.

## `compact-reinject` (SessionStart, matcher `compact`)

After compacting, reinjects the person's first and last real prompts (trimmed to 1,500 characters), so the summary doesn't lose the original goal or the last thing asked. Saves repeating anything.

## Installation

`install.sh` links the scripts in `hooks/` and merges their registration into `settings.json`. They require `jq`.
