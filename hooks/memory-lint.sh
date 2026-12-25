#!/usr/bin/env bash
# memory-lint.sh — SessionStart: deterministic (token-free) lint of the current project's memory.
# Silent if all is well; otherwise a summary line + at most 5 details on stdout (goes into the context).
# Checks: MEMORY.md >200 lines or >25000 bytes, links to missing files,
# unindexed files, broken [[wikilinks]] and frontmatter without name/description.
set -uo pipefail

input=$(cat 2>/dev/null || true)
cwd=$(jq -r '.cwd // empty' <<<"$input" 2>/dev/null)
cwd=${cwd:-$PWD}
slug=$(printf '%s' "$cwd" | sed 's#[/.]#-#g')

dir=""
for base in "${CLAUDE_CONFIG_DIR:-}" "$HOME/.claude" "$HOME/.claude-personal"; do
  [[ -n "$base" && -d "$base/projects/$slug/memory" ]] || continue
  # First directory that has .md files
  if [[ -n "$(find "$base/projects/$slug/memory" -maxdepth 1 -name '*.md' -print -quit)" ]]; then
    dir="$base/projects/$slug/memory"; break
  fi
done
[[ -z "$dir" ]] && exit 0

issues=()
idx="$dir/MEMORY.md"
if [[ -f "$idx" ]]; then
  lines=$(wc -l < "$idx"); bytes=$(wc -c < "$idx")
  (( lines > 200 || bytes > 25000 )) && issues+=("MEMORY.md is large (${lines} lines, ${bytes} B): only ~200 lines/25 KB load")
  while IFS= read -r f; do
    [[ -f "$dir/$f" ]] || issues+=("MEMORY.md links to a missing file: $f")
  done < <(grep -oP '\]\(\K[^)]+\.md(?=\))' "$idx" | grep -v '^http')
else
  issues+=("MEMORY.md is missing")
fi

shopt -s nullglob
for f in "$dir"/*.md; do
  b=${f##*/}; [[ "$b" == MEMORY.md ]] && continue
  [[ -f "$idx" ]] && ! grep -qF "($b)" "$idx" && issues+=("not indexed in MEMORY.md: $b")
  head -6 "$f" | grep -q '^name:' && head -6 "$f" | grep -q '^description:' || issues+=("no name/description frontmatter: $b")
done
while IFS= read -r w; do
  [[ -f "$dir/$w.md" ]] || issues+=("broken wikilink: [[$w]]")
done < <(cat "$dir"/*.md 2>/dev/null | grep -oP '\[\[\K[^]]+(?=\]\])' | sort -u)

(( ${#issues[@]} )) || exit 0
echo "memory-lint: ${#issues[@]} problem(s) in $dir"
printf ' - %s\n' "${issues[@]:0:5}"
(( ${#issues[@]} > 5 )) && echo " - … and $(( ${#issues[@]} - 5 )) more"
exit 0
