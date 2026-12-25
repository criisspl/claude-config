# claude.ai (web chat/app)

The chat has no hooks, RTK or CLAUDE.md. What there is:

## 1. Profile preferences
Settings → Profile → "What preferences should Claude consider?". Paste:

```
Reply in informal Spanish, short and to the point. No introductions, no repeating my question and no summary at the end. If one sentence is enough, one sentence. Code: only the fragment that changes, not the whole file, unless I ask. If something is ambiguous, ask before writing a long answer.
```

## 2. Account skills
The chat has `grill-me` and `preparar-pr` (the ones in `skills/`), plus `revisar`, `limpiar`, `plan` and `caveman`, which aren't needed in Claude Code because `/code-review`, `/simplify`, plan mode and the caveman plugin already exist.

To upload a new skill to the chat, leave only `name`, `description`, `allowed-tools`, `license`, `compatibility` and `metadata` in the frontmatter. claude.ai rejects the rest (`model`, `effort`, `argument-hint`, `disable-model-invocation`…) instead of ignoring it.

## 3. Plugins
- Active and useful: zizi-skills, Engineering, Design, GitHub, modern-web-guidance.
- Superpowers disabled: it duplicates zizi-skills' TDD, debugging and plans and forces brainstorming.
- Disable the ones you don't use (Settings → Plugins): every installed skill takes up context and may trigger when it shouldn't.

## 4. Equivalents of what only exists in Claude Code

| In Claude Code | In the chat |
| --- | --- |
| `/plan`, `opusplan` | `plan` skill, or ask "make a plan". You pick the model in the selector. |
| `/code-review`, `/simplify` | `revisar` and `limpiar` skills (don't also use `engineering:code-review`: it does the same). |
| `/batch` | Ask it to split the work across parallel subagents (or the agent-army plugin for big jobs). |
| `/loop` | Scheduled tasks: "check X every hour / tomorrow at 9". |
| `/run-skill-generator` | `project-config` skill (zizi-skills): note how each repo is installed, started and tested. Or the repo's `CLAUDE.md`. |
| `/fewer-permission-prompts` | Doesn't apply: approve with "always allow" when the prompt appears. |
| `/skill-doctor`, `/context` | `explain-usage` skill (where the session's tokens went) and disabling plugins you don't use. |
| `/btw`, `/rewind`, `/compact` | Just ask; edit the message that went wrong; new chat with a summary. |
| addyosmani/agent-skills | Already covered by zizi-skills (same skills: planning, tdd, debugging, source-driven-development, security-and-hardening…). |
| tdd-guard | `zizi-skills:tdd-skill` skill (guides, but doesn't block). |
| ui-ux-pro-max | Design plugin, `frontend-design` skill and `zizi-skills:design-guide`. |
| trailofbits | `zizi-skills:security-and-hardening`; in the plugin directory, *finecomb* (security audit). |
| dev-browser | Built-in browser or Claude in Chrome: it opens your app and checks it. |
| mobile-mcp | No direct equivalent. For the PWA, the built-in browser in mobile view; for emulators, computer use from the desktop app with the emulator open. |
| RTK, CodeGraph, headroom, hooks | Don't apply: the chat runs no commands on your machine and has no hooks. |
| agnix | Runs in this repo's CI; in the chat, ask "run agnix on the repo". |

## 5. Memory
- In saved preferences: the code rules (think first, the simplest thing, surgical changes, verify) and the token ones (simple questions answered directly; complex tasks with a plan and subagents of the right model).
- One Project per topic (finances, jobs, each app) with its own separate memory, so they don't mix.

## 6. Habits
- A new chat per topic: every message resends the whole previous conversation.
- When a chat gets long, ask for a summary and carry on in a new chat, pasting it.
- Documents you use often: in a Project, not pasted into each chat.
- Edit the message that went wrong instead of adding "no, not that".
- Turn on web search, research or tools only when needed.
