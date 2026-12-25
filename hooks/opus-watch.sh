#!/usr/bin/env bash
# opus-watch.sh — Claude Code UserPromptSubmit hook
# Warns if the session is on Opus outside plan mode with `opusplan` as the default model
# (it happens: sessions that start on Opus and stay there after /clear). Always exit 0.

input=$(cat)
mode=$(jq -r '.permission_mode // ""' <<<"$input")
transcript=$(jq -r '.transcript_path // ""' <<<"$input")
settings="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json"

[[ "$mode" == plan || ! -f "$transcript" ]] && exit 0
[[ "$(jq -r '.model // ""' "$settings" 2>/dev/null)" == opusplan ]] || exit 0

# requestedModel only exists in recent versions; before that the model was in .message.model
last=$(tail -n 200 "$transcript" | jq -r 'select(.type=="assistant") | .requestedModel // .message.model // empty' 2>/dev/null | tail -n 1)
[[ -z "$last" ]] && last=$(tail -n 200 "$transcript" | grep -o '"requestedModel":"[^"]*"' | tail -n 1)
if [[ "$last" == *opus* ]]; then
  jq -nc '{systemMessage: "⚠ Session on Opus outside plan mode: /model → Opus Plan Mode (Enter) to go back to Sonnet."}'
fi
exit 0
