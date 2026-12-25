#!/usr/bin/env bash
# rm-safety.sh — PreToolUse/Bash: stops catastrophic deletions (rm -r on /, /usr, /etc…, ~, ., .., *; SQL DROP/TRUNCATE).
# Mode in rm-safety.mode: "observe" (only logs to ~/.cache/claude-guard/observe.log) or "block" (exit 2).
# Leaves normal cases alone: rm -rf node_modules, dist, specific paths, worktrees, scratchpad.
set -uo pipefail

command -v jq >/dev/null 2>&1 || { echo "Blocked: jq is missing, the hook cannot check anything (install it: apt/brew install jq)" >&2; exit 2; }
# Minimal block log for /retro (doesn't change the hook's decision).
bloqueo() {
  mkdir -p "$HOME/.cache/claude-guard" 2>/dev/null
  jq -cn --arg ts "$(date -Is)" --arg hook "rm-safety" --arg motivo "$1" --arg cwd "$PWD" '{ts:$ts,hook:$hook,motivo:$motivo,cwd:$cwd}' >> "$HOME/.cache/claude-guard/bloqueos.jsonl" 2>/dev/null || true
}

input=$(cat)
command=$(jq -r '.tool_input.command // ""' <<<"$input")
[[ -z "$command" ]] && exit 0

mode=observe
modefile="$(dirname "$(readlink -f "$0")")/rm-safety.mode"
[[ -f "$modefile" ]] && mode=$(tr -d '[:space:]' < "$modefile")

reason=""
# Strips the value of -m/--message/--body/--title so its text doesn't trigger the SQL check (like git-safety.sh)
stripped=$(sed -E "s/(-[a-zA-Z]*[mb]|--message|--body|--title)(=|[[:space:]]+)(\"[^\"]*\"|'[^']*')//g" <<<"$command")
# recursive rm (-r/-R/--recursive, alone or combined with -f) against a dangerous target
# Dangerous target: /, /*, ~, ~/, ~/*, $HOME|${HOME} (with optional / and *, quoted or not), /home, /home/user, system directories (/usr, /etc, /var, /bin, /sbin, /lib, /opt, /boot, /Users, /System, /Library, /Applications), ., .., *
TARGET='["'"'"']?(?:(?:/|~/?|\$HOME|\$\{HOME\})["'"'"']?/?\*?|/home|/home/[^/\s]+/?\*?|/(?:usr|etc|var|bin|sbin|lib|opt|boot|Users|System|Library|Applications)/?\*?|\.\.?/?\*?|\*)["'"'"']?'
# rm as a command: rm, /bin/rm, \rm
RM='(^|[;&|(\s])(?:\S*/|\\)?rm'
if grep -qP "${RM}"'\s+(?:-[a-zA-Z-]+\s+)*(?:-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)\s+(?:-[a-zA-Z-]+\s+)*(?:--\s+)?'"${TARGET}"'(?=\s|$|[;&|)])' <<<"$command"; then
  reason="recursive rm on /, ~, \$HOME, /home, system directories, ., .. or *"
elif grep -qP "${RM}"'\s.*--no-preserve-root' <<<"$command"; then
  reason="rm with --no-preserve-root"
elif grep -qiP '\b(mysql|mariadb|psql|sqlite3|sqlcmd|liquibase)\b' <<<"$stripped" \
  && grep -qiP '\b(DROP\s+(DATABASE|SCHEMA|TABLE)|TRUNCATE\s+TABLE)\b|\bliquibase\s+.*\b(drop-all|dropAll)\b' <<<"$stripped"; then
  reason="SQL/Liquibase deletion (DROP, TRUNCATE or drop-all)"
fi

[[ -z "$reason" ]] && exit 0

mkdir -p "$HOME/.cache/claude-guard"
printf '%s\t%s\t%s\t%s\n' "$(date -Is)" "$mode" "$reason" "${command:0:300}" >> "$HOME/.cache/claude-guard/observe.log"

if [[ "$mode" == block ]]; then
  bloqueo "$reason"
  echo "Blocked (rm-safety): $reason. If it is intentional, Cristina should run it by hand or set rm-safety.mode to observe." >&2
  exit 2
fi
exit 0
