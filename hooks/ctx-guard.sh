#!/usr/bin/env bash
# ctx-guard.sh — Claude Code UserPromptSubmit hook
# Blocks the prompt if the context goes over LIMIT tokens until /compact or /clear is run.
# Tunable with CTX_GUARD_LIMIT. CTX_GUARD_MODE=hard (blocks, default) | light (only warns). CTX_GUARD_HANDOFF (120000): from there it asks for a handoff prompt. Requires jq.
LIMIT=${CTX_GUARD_LIMIT:-140000}
input=$(cat)
prompt=$(jq -r '.prompt // ""' <<<"$input")
transcript=$(jq -r '.transcript_path // ""' <<<"$input")
[[ "$prompt" =~ ^[[:space:]]*/(compact|clear) || ! -f "$transcript" ]] && exit 0
# automatic prompts (background task and subagent notices): not blocked, or the agent is cut off mid-task
[[ "$prompt" == "<task-notification"* || "$prompt" == "<agent-message"* ]] && exit 0

# Only counts responses after the last compact: right after /compact the old usage would still be there
used=$(tail -n 400 "$transcript" | jq -rs '(map(.subtype=="compact_boundary" or .isCompactSummary==true) | rindex(true) // -1) as $i | .[$i+1:] | map(select(.type=="assistant" and .message.usage) | .message.usage | (.input_tokens + .cache_read_input_tokens + .cache_creation_input_tokens)) | last // 0' 2>/dev/null)
HANDOFF=${CTX_GUARD_HANDOFF:-120000}
if [[ "${used:-0}" -ge "$HANDOFF" && "${used:-0}" -lt "$LIMIT" ]]; then
  jq -nc --arg r "Context at $((used/1000))k (it will be blocked at $((LIMIT/1000))k). At the end of your reply, add a 5-10 line handoff prompt (goal, state, files touched, next step) to paste after /clear in a new session." '{hookSpecificOutput:{hookEventName:"UserPromptSubmit", additionalContext:$r}}'
  exit 0
fi
[[ "${used:-0}" -ge "$LIMIT" ]] || exit 0

msg="Context at $((used/1000))k (limit $((LIMIT/1000))k). Run /compact (same task) or /clear (new task)"
if [[ "${CTX_GUARD_MODE:-hard}" == "light" ]]; then
  jq -nc --arg r "$msg when you can." '{hookSpecificOutput:{hookEventName:"UserPromptSubmit", additionalContext:$r}}'
else
  jq -nc --arg r "$msg before continuing." '{decision:"block", reason:$r}'
fi
