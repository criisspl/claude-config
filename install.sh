#!/usr/bin/env bash
# Installs the generic Claude Code configuration (token saving) into
# $CLAUDE_CONFIG_DIR or, if unset, into ~/.claude. Safe to repeat.
# Optional extras (see README): ./install.sh agent-skills tdd-guard ...  |  ./install.sh all
# ./install.sh --links-only: only rebuilds the links (used by `claude-config update`).
# The 1.x names `todo` and `--solo-enlaces` still work.
set -euo pipefail
LINKS_ONLY=""
case "${1:-}" in --links-only | --solo-enlaces) LINKS_ONLY=1; shift ;; esac
EXTRAS=("$@")

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
STAMP="$(date +%Y%m%d%H%M%S)"
mkdir -p "$CFG/agents" "$CFG/skills" "$CFG/hooks"
[ -n "$LINKS_ONLY" ] || echo "→ Configuration in $CFG"

have() { command -v "$1" >/dev/null 2>&1; }

# 1. Tools
if [ -z "$LINKS_ONLY" ]; then
  if ! have rtk; then
    if have brew; then brew install rtk; else echo "⚠ rtk is missing: https://www.rtk-ai.app/"; fi
  fi
  if ! have codegraph; then
    if have npm; then npm install -g @colbymchenry/codegraph; else echo "⚠ codegraph is missing (npm i -g @colbymchenry/codegraph)"; fi
  fi
  if ! have headroom; then
    if have uv; then uv tool install headroom-ai; else echo "⚠ headroom is missing (uv tool install headroom-ai)"; fi
  fi
fi

# 2. Files linked to the repo (a git pull updates them)
link() {
  local src="$1" dst="$2"
  if [ -e "$dst" ] && [ ! -L "$dst" ]; then
    mv "$dst" "$dst.bak-$STAMP"
    echo "  backup: $dst.bak-$STAMP"
  fi
  [ -L "$dst" ] || echo "  + $dst"
  ln -sfn "$src" "$dst"
}
link "$REPO/CLAUDE.md" "$CFG/CLAUDE.md"
link "$REPO/RTK.md" "$CFG/RTK.md"
for f in "$REPO"/agents/*.md; do link "$f" "$CFG/agents/$(basename "$f")"; done
for f in "$REPO"/hooks/*.sh; do link "$f" "$CFG/hooks/$(basename "$f")"; done
for d in "$REPO"/skills/*/; do d="${d%/}"; link "$d" "$CFG/skills/$(basename "$d")"; done
# claude-config command (per-project packs)
BIN="${CLAUDE_CONFIG_BIN:-$HOME/.local/bin}"
mkdir -p "$BIN"
link "$REPO/bin/claude-config.mjs" "$BIN/claude-config"
[ -n "$LINKS_ONLY" ] || case ":$PATH:" in *":$BIN:"*) ;; *) echo "⚠ Add $BIN to your PATH to use the claude-config command" ;; esac
# Links to things no longer in the repo (e.g. retired skills)
for l in "$CFG"/skills/* "$CFG"/agents/*; do
  if [ -L "$l" ] && [ ! -e "$l" ]; then
    case "$(readlink "$l")" in "$REPO"/*) rm "$l"; echo "  removed: $l" ;; esac
  fi
done
[ -z "$LINKS_ONLY" ] || exit 0

# 3. settings.json: merges without overwriting what's already there
[ -f "$CFG/settings.json" ] && cp "$CFG/settings.json" "$CFG/settings.json.bak-$STAMP"
python3 - "$REPO/settings.json" "$CFG/settings.json" <<'PY'
import json, os, sys
src, dst = sys.argv[1:]
new = json.load(open(src))
cur = json.load(open(dst)) if os.path.exists(dst) else {}

def merge(a, b):
    for k, v in b.items():
        if isinstance(v, dict) and isinstance(a.get(k), dict):
            merge(a[k], v)
        elif isinstance(v, list) and isinstance(a.get(k), list):
            for item in v:
                # Hook groups: merge with the one with the same matcher instead of duplicating it
                same = next((x for x in a[k] if isinstance(item, dict) and "hooks" in item
                             and isinstance(x, dict) and x.get("matcher") == item.get("matcher")), None)
                if same is not None:
                    # Same command: updated (timeout, onFailure...) instead of duplicated
                    for h in item["hooks"]:
                        old = next((x for x in same["hooks"] if x.get("command") == h.get("command")), None)
                        if old is None:
                            same["hooks"].append(h)
                        else:
                            old.update(h)
                elif item not in a[k]:
                    a[k].append(item)
        else:
            a[k] = v

merge(cur, new)
json.dump(cur, open(dst, "w"), indent=2, ensure_ascii=False)
open(dst, "a").write("\n")
PY

# 4. MCP (user scope)
if have claude; then
  claude mcp get codegraph >/dev/null 2>&1 ||
    claude mcp add-json -s user codegraph '{"type":"stdio","command":"codegraph","args":["serve","--mcp"],"alwaysLoad":true}'
  claude mcp get headroom >/dev/null 2>&1 ||
    claude mcp add-json -s user headroom '{"type":"stdio","command":"headroom","args":["mcp","serve"]}'

  # 5. Base plugins
  plugin() { # <marketplace> [plugin@marketplace]
    claude plugin marketplace add "$1" >/dev/null 2>&1 || true
    if [ -n "${2:-}" ]; then
      claude plugin install -y "$2" >/dev/null 2>&1 || echo "⚠ Could not install $2 (do it with /plugin)"
    fi
  }
  plugin JuliusBrussee/caveman caveman@caveman
  plugin DietrichGebert/ponytail ponytail@ponytail

  # 6. Optional extras: only the ones requested (each installed skill takes up context)
  wants() { local e; for e in ${EXTRAS[@]+"${EXTRAS[@]}"}; do if [ "$e" = "$1" ] || [ "$e" = all ] || [ "$e" = todo ]; then return 0; fi; done; return 1; }
  if wants agent-skills; then plugin addyosmani/agent-skills agent-skills@addy-agent-skills; fi
  if wants anthropic-skills; then
    plugin anthropics/skills document-skills@anthropic-agent-skills
  fi
  if wants ui-ux; then plugin nextlevelbuilder/ui-ux-pro-max-skill ui-ux-pro-max@ui-ux-pro-max-skill; fi
  if wants tdd-guard; then
    plugin nizos/tdd-guard tdd-guard@tdd-guard
    echo "  tdd-guard: run /tdd-guard:setup in every project where you want it"
  fi
  if wants claude-security; then
    plugin anthropics/claude-plugins-official claude-security@claude-plugins-official
  fi
  if wants trailofbits; then
    plugin trailofbits/skills static-analysis@trailofbits
    plugin trailofbits/skills insecure-defaults@trailofbits
    echo "  trailofbits: there are more plugins (sharp-edges, fp-check...) in /plugin"
  fi
  if wants mobile-mcp; then
    claude mcp get mobile-mcp >/dev/null 2>&1 ||
      claude mcp add -e MOBILEMCP_DISABLE_TELEMETRY=1 -s user mobile-mcp -- npx -y @mobilenext/mobile-mcp@1.0.11
  fi
  if wants dev-browser; then
    have dev-browser || npm install -g dev-browser@0.2.9 || echo "⚠ Could not install dev-browser"
    claude mcp get dev-browser >/dev/null 2>&1 ||
      claude mcp add -s user dev-browser -- dev-browser mcp --headless
  fi
  if wants vercel; then npx -y skills add vercel-labs/agent-skills || echo "⚠ Could not add the Vercel skills"; fi
else
  echo "⚠ Can't find the claude command: add the MCP servers and plugins by hand"
fi

echo "✓ Done. Open a new Claude Code session for them to apply."
