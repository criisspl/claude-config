#!/usr/bin/env bash
# gh-account-check.sh — Claude Code SessionStart hook
# Prints the active gh account and the org of the origin remote; warns if they don't match.
# Only informs: exit 0 always, never switches accounts. Silent without gh, remote or network.

set -uo pipefail

input=$(cat)
cwd=""
command -v jq >/dev/null 2>&1 && cwd=$(echo "$input" | jq -r '.cwd // ""')
[[ -n "$cwd" ]] && { cd "$cwd" 2>/dev/null || true; }

command -v gh >/dev/null 2>&1 || exit 0
url=$(git remote get-url origin 2>/dev/null) || exit 0
[[ -n "$url" ]] || exit 0

# https://github.com/ORG/repo(.git) or git@github.com:ORG/repo(.git)
org=$(echo "$url" | sed -E 's#^(https?://[^/]+/|[^@/]+@[^:]+:|ssh://[^/]+/)##; s#/.*$##')
[[ -n "$org" ]] || exit 0

login=$(gh api user -q .login 2>/dev/null) || exit 0
[[ -n "$login" ]] || exit 0

lo=$(echo "$org" | tr '[:upper:]' '[:lower:]')
ll=$(echo "$login" | tr '[:upper:]' '[:lower:]')

ok=0
[[ "$lo" == "$ll" ]] && ok=1
# GH_ACCOUNT_MAP="org=login,org2=login2": accounts allowed for an org other than the login
[[ ",${GH_ACCOUNT_MAP:-}," == *",$lo=$ll,"* ]] && ok=1

echo "gh: active account $login, origin remote org $org"
if [[ $ok -eq 0 ]]; then
  echo "WARNING: the gh account ($login) doesn't look like the one for org $org (switch accounts with GH_CONFIG_DIR or allow the pair with GH_ACCOUNT_MAP=org=login)."
fi
exit 0
