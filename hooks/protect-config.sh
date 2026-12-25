#!/usr/bin/env bash
# protect-config.sh — Claude Code PreToolUse/Edit|Write hook
# Blocks editing lint, type and test configs (so they aren't weakened); asks for confirmation on package.json,
# CI workflows, vite.config and .oxfmtrc.
set -euo pipefail

command -v jq >/dev/null 2>&1 || { echo "Blocked: jq is missing, the hook cannot check anything (install it: apt/brew install jq)" >&2; exit 2; }
# Minimal block log for /retro (doesn't change the hook's decision).
bloqueo() {
  mkdir -p "$HOME/.cache/claude-guard" 2>/dev/null
  jq -cn --arg ts "$(date -Is)" --arg hook "protect-config" --arg motivo "$1" --arg cwd "$PWD" '{ts:$ts,hook:$hook,motivo:$motivo,cwd:$cwd}' >> "$HOME/.cache/claude-guard/bloqueos.jsonl" 2>/dev/null || true
}

input=$(cat)
file=$(echo "$input" | jq -r '.tool_input.file_path // ""')

[[ -z "$file" ]] && exit 0
name=$(basename "$file")

if [[ "$name" =~ ^(\.eslintrc(\..+)?|\.oxlintrc\.jsonc?|tsconfig(\..+)?\.json|jest\.config\..+|vitest\.config\..+)$ ]]; then
  bloqueo "$name"
  echo "Blocked: $name is lint/type/test config; it is not edited to make CI pass" >&2
  exit 2
fi

if [[ "$name" == "package.json" || "$name" =~ ^vite\.config\..+$ || "$name" =~ ^\.oxfmtrc\.jsonc?$ || "$file" == */.github/workflows/* ]]; then
  jq -n --arg r "You're about to edit $name (project/CI config). Are you sure?" \
    '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"ask",permissionDecisionReason:$r}}'
fi

exit 0
