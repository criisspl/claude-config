#!/usr/bin/env bash
# no-screenshot-main.sh — Claude Code PreToolUse hook (Chrome DevTools take_screenshot)
# Blocks screenshots in the main thread (each one weighs tens of kB of context).
# In subagents (agent_id present) it passes. Requires jq.
command -v jq >/dev/null 2>&1 || { echo "Blocked: jq is missing, the hook cannot check anything (install it: apt/brew install jq)" >&2; exit 2; }
[[ -n "$(jq -r '.agent_id // empty' 2>/dev/null)" ]] && exit 0
jq -nc '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"Screenshots don'\''t go in the main session. Launch a subagent (model: sonnet) that returns only text, or use take_snapshot/evaluate_script."}}'
