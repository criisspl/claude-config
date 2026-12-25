#!/usr/bin/env bash
# Repo checks: agent and skill frontmatter, packs, version, command tests,
# valid settings.json and install.sh in a temporary folder (twice, to see that it can be repeated).
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
fallos=0
mal() { echo "✗ $*"; fallos=$((fallos + 1)); }

# 1. Frontmatter: starts with ---, has name and description, and in skills name = folder
for f in "$REPO"/agents/*.md "$REPO"/skills/*/SKILL.md "$REPO"/packs/*/skills/*/SKILL.md "$REPO"/packs/*/agents/*.md; do
  [ -e "$f" ] || continue
  rel="${f#"$REPO"/}"
  [ "$(head -n1 "$f")" = "---" ] || { mal "$rel: does not start with ---"; continue; }
  fm="$(awk 'NR>1 && /^---$/ {exit} NR>1 {print}' "$f")"
  nombre="$(sed -n 's/^name: *//p' <<<"$fm")"
  [ -n "$nombre" ] || mal "$rel: name is missing"
  grep -q '^description: *[^ ]' <<<"$fm" || mal "$rel: description is missing"
  case "$rel" in
    skills/* | packs/*/skills/*) [ "$nombre" = "$(basename "$(dirname "$f")")" ] || mal "$rel: name ($nombre) does not match the folder" ;;
  esac
  # Optional fields with a limited set of values
  v="$(sed -n 's/^disable-model-invocation: *//p' <<<"$fm")"
  [ -z "$v" ] || [[ "$v" =~ ^(true|false)$ ]] || mal "$rel: disable-model-invocation must be true or false ($v)"
  v="$(sed -n 's/^maxTurns: *//p' <<<"$fm")"
  [ -z "$v" ] || [[ "$v" =~ ^[0-9]+$ ]] || mal "$rel: maxTurns must be a number ($v)"
  v="$(sed -n 's/^memory: *//p' <<<"$fm")"
  [ -z "$v" ] || [[ "$v" =~ ^(user|project|local)$ ]] || mal "$rel: memory must be user, project or local ($v)"
done

# 2. settings.json
python3 -m json.tool "$REPO/settings.json" >/dev/null || mal "settings.json is not valid JSON"

# 3. Packs: valid pack.json, name = folder, requirements that exist, known detection
#    rules and unique skill names (across packs and against the global ones)
python3 "$REPO/tests/paquetes.py" "$REPO" || mal "malformed packs"

# 4. Version: VERSION is X.Y.Z and has its CHANGELOG entry
ver="$(tr -d '[:space:]' < "$REPO/VERSION")"
[[ "$ver" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || mal "VERSION is not X.Y.Z ($ver)"
grep -q "^## $ver" "$REPO/CHANGELOG.md" || mal "CHANGELOG.md has no ## $ver section"

# 5. Tests of the claude-config command (includes the pack and hook lint: tests/lint.test.mjs)
node --test "$REPO"/tests/*.test.mjs >/dev/null || mal "claude-config tests fail (node --test tests/*.test.mjs)"

# 6. install.sh without installing tools: minimal PATH (no npm, uv, brew or claude)
cfg="$(mktemp -d)"
trap 'rm -rf "$cfg"' EXIT
for i in 1 2; do
  PATH=/usr/bin:/bin CLAUDE_CONFIG_DIR="$cfg" CLAUDE_CONFIG_BIN="$cfg/bin" bash "$REPO/install.sh" >/dev/null || mal "install.sh fails (pass $i)"
done
enlazado() { if [ "$(readlink "$cfg/$1" || true)" != "$REPO/$2" ]; then mal "$1 is not linked"; fi; }
enlazado CLAUDE.md CLAUDE.md
enlazado RTK.md RTK.md
enlazado bin/claude-config bin/claude-config.mjs
for f in "$REPO"/agents/*.md; do enlazado "agents/$(basename "$f")" "agents/$(basename "$f")"; done
for d in "$REPO"/skills/*/; do d="$(basename "$d")"; [ "$d" = "*" ] || enlazado "skills/$d" "skills/$d"; done
python3 - "$REPO/settings.json" "$cfg/settings.json" <<'PY' || mal "the installed settings.json does not contain the repo's"
import json, sys
src, dst = (json.load(open(p)) for p in sys.argv[1:])
assert dst.get("model") == src.get("model")
assert all(dst["enabledPlugins"].get(k) == v for k, v in src.get("enabledPlugins", {}).items())
PY

if [ "$fallos" -gt 0 ]; then echo "$fallos failure(s)"; exit 1; fi
echo "✓ All good"
