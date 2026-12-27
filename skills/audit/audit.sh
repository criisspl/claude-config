#!/usr/bin/env bash
# audit.sh — audits the security of the current project (run at its root).
# Runs whatever scanners there are (npm/pnpm/yarn audit, osv-scanner, semgrep, gitleaks), normalizes and writes
# .claude/auditoria/ultima.json (version 1 contract) and a line in historial.jsonl. Installs nothing.
# Usage: audit.sh [--ci]   (--ci: exits 1 if there are new criticals compared to the previous run)
#        audit.sh --discard <id> <reason> <file:line>...   marks a code finding of the last audit as ruled out:
#        it leaves the counts and stays so in later runs until its file or any of the files that stop it changes.
set -uo pipefail

USAGE="usage: audit.sh [--ci] | --discard <id> <reason> <file:line>..."
CI=0
DISCARD=0
case "${1:-}" in
  "") ;;
  --ci) CI=1; [ $# -eq 1 ] || { echo "$USAGE" >&2; exit 2; } ;;
  --discard) DISCARD=1; [ $# -ge 4 ] && [ -n "$3" ] || { echo "$USAGE" >&2; exit 2; } ;;
  *) echo "$USAGE" >&2; exit 2 ;;
esac
command -v jq >/dev/null 2>&1 || { echo "audit: jq is required" >&2; exit 2; }

PROJ="$PWD"
OUT="$PROJ/.claude/auditoria"
mkdir -p "$OUT" || exit 2
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

# Counts, without the discarded ones
COUNT='def count($k; $v): [.hallazgos[] | select(.descartado|not) | select(.[$k]==$v)] | length;
  .resumen = {critica:count("severidad";"critica"), alta:count("severidad";"alta"), media:count("severidad";"media"), baja:count("severidad";"baja")}
  | .por_tipo = {dependencia:count("tipo";"dependencia"), codigo:count("tipo";"codigo"), secreto:count("tipo";"secreto")}'

# Hash of the finding's file and the ones that stop it (file:line): if any changes, the discard no longer holds
fingerprint() {
  local f files=("$1"); shift
  for f in "$@"; do files+=("${f%:*}"); done
  for f in "${files[@]}"; do [ -f "$f" ] || return 1; done
  sha1sum -- "${files[@]}" | sha1sum | cut -c1-40
}

history_line() { jq -c '{ts, resumen, total:([.hallazgos[]|select(.descartado|not)]|length)}' "$OUT/ultima.json"; }

# Notice for the Herdr panel (Alerts): only if there are critical or high ones; if there are none left, the previous one is removed
update_alert() {
  local alert
  alert="$HOME/.local/state/avisos/auditoria-$(basename "$PROJ").json"
  if [ "$(jq '.resumen.critica + .resumen.alta' "$OUT/ultima.json")" -gt 0 ]; then
    mkdir -p "${alert%/*}" && jq -c '{title:"Security audit: \(.proyecto)", msg:"\(.resumen.critica) critical and \(.resumen.alta) high in \(.proyecto) (\(.rama)). Details: /audit.", ts:(.ts|rtrimstr("Z")), toast:true}' "$OUT/ultima.json" >"$alert" 2>/dev/null
  else
    rm -f "$alert"
  fi
}

if [ "$DISCARD" -eq 1 ]; then
  id="$2" reason="$3"; shift 3
  file="$(jq -r --arg id "$id" '.hallazgos[] | select(.id==$id and .tipo=="codigo") | .fichero' "$OUT/ultima.json" 2>/dev/null)"
  [ -n "$file" ] || { echo "audit: $id is not a code finding of the last audit" >&2; exit 2; }
  for place in "$@"; do
    line="${place##*:}"
    [[ "$place" == *:* && "$line" =~ ^[1-9][0-9]*$ ]] && [ -n "$(sed -n "${line}p" -- "${place%:*}" 2>/dev/null)" ] || { echo "audit: $place is not an existing file:line" >&2; exit 2; }
  done
  print="$(fingerprint "$file" "$@")" || { echo "audit: $file does not exist" >&2; exit 2; }
  jq --arg id "$id" --arg motivo "$reason" --arg huella "$print" \
    "(.hallazgos[] | select(.id==\$id)).descartado = {motivo:\$motivo, lugares:\$ARGS.positional, huella:\$huella} | $COUNT" \
    "$OUT/ultima.json" --args "$@" >"$T/ultima.json" && mv "$T/ultima.json" "$OUT/ultima.json" || exit 2
  { sed '$d' "$OUT/historial.jsonl" 2>/dev/null; history_line; } >"$T/historial.jsonl" && mv "$T/historial.jsonl" "$OUT/historial.jsonl"
  update_alert
  echo "Discarded: $id ($*)"
  exit 0
fi

for f in npm osv semgrep gitleaks; do echo '[]' >"$T/$f.json"; done
ST_NPM=no-disponible ST_OSV=no-disponible ST_SEMGREP=no-disponible ST_GITLEAKS=no-disponible

has() { command -v "$1" >/dev/null 2>&1; }

# --- dependencies: npm / pnpm / yarn audit (same normalized output format, tool "npm-audit")
if [ -f package.json ]; then
  if [ -f pnpm-lock.yaml ] && has pnpm; then PM=pnpm; LOCK=pnpm-lock.yaml
  elif [ -f yarn.lock ] && has yarn; then PM=yarn; LOCK=yarn.lock
  elif [ ! -f pnpm-lock.yaml ] && [ ! -f yarn.lock ] && has npm; then PM=npm; LOCK=package-lock.json
  else PM=""; fi
  if [ -n "$PM" ]; then
    "$PM" audit --json >"$T/npm.raw" 2>/dev/null
    case "$PM" in
      npm)
        LOCK_JSON='[{}]'; [ -f package-lock.json ] && LOCK_JSON="$(jq -c '[.]' package-lock.json 2>/dev/null || echo '[{}]')"
        if jq -e '.vulnerabilities and (.error|not)' "$T/npm.raw" >/dev/null 2>&1; then
          jq --argjson lock "$LOCK_JSON" --arg lock_name "$LOCK" '
            def sev: {"critical":"critica","high":"alta","moderate":"media","low":"baja","info":"baja"}[.] // "media";
            [ .vulnerabilities | to_entries[] | .value as $v | $v.fixAvailable as $fx
              | $v.via[]? | select(type=="object") | . as $a
              | { herramienta:"npm-audit", tipo:"dependencia", severidad:($a.severity|sev), titulo:$a.title,
                  fichero:$lock_name, linea:null, paquete:$a.name,
                  version:($lock[0].packages["node_modules/\($a.name)"].version // null),
                  arreglo:(if ($fx|type)=="object" then {descripcion:"Upgrade \($fx.name) to \($fx.version)", version_fija:$fx.version}
                           elif $fx==true then {descripcion:"Run npm audit fix", version_fija:null} else null end),
                  url:($a.url // null), regla:((($a.url // "") | split("/") | last | select(length>0)) // ($a.source|tostring)) } ]' \
            "$T/npm.raw" >"$T/npm.json" && ST_NPM=ok || ST_NPM=error
        else ST_NPM=error; fi ;;
      pnpm|yarn)
        # pnpm: {"advisories":{id:{...}}}; yarn classic: one JSON line per advisory
        if [ "$PM" = pnpm ]; then jq -c '[.advisories // {} | .[]]' "$T/npm.raw" >"$T/adv.json" 2>/dev/null
        else jq -sc '[.[] | select(.type=="auditAdvisory") | .data.advisory]' "$T/npm.raw" >"$T/adv.json" 2>/dev/null; fi
        if [ -s "$T/adv.json" ] && jq -e 'type=="array"' "$T/adv.json" >/dev/null 2>&1; then
          jq --arg lock_name "$LOCK" '
            def sev: {"critical":"critica","high":"alta","moderate":"media","low":"baja","info":"baja"}[.] // "media";
            [ .[] | (.patched_versions // "" | select(test("^>=[0-9]")) | ltrimstr(">=")) as $fix
              | { herramienta:"npm-audit", tipo:"dependencia", severidad:(.severity|sev), titulo:.title,
                  fichero:$lock_name, linea:null, paquete:.module_name, version:(.findings[0].version // null),
                  arreglo:(if $fix then {descripcion:"Upgrade \(.module_name) to \($fix)", version_fija:$fix} else null end),
                  url:(.url // null), regla:(((.url // "") | split("/") | last | select(length>0)) // (.id|tostring)) } ]' \
            "$T/adv.json" >"$T/npm.json" && ST_NPM=ok || ST_NPM=error
        else ST_NPM=error; fi ;;
    esac
  fi
fi

# --- dependencies: osv-scanner
if has osv-scanner; then
  osv-scanner --format json -r . >"$T/osv.raw" 2>/dev/null
  rc=$?
  if jq -e '.results' "$T/osv.raw" >/dev/null 2>&1; then
    jq --arg pwd "$PROJ/" '
      def ghsa: ([.id] + (.aliases // [])) | map(select(startswith("GHSA-"))) | first // .id;
      [ .results[]? | (.source.path | ltrimstr($pwd)) as $src | .packages[]? | . as $pk | .package as $p
        | $pk.vulnerabilities[]? | . as $v
        | (($v.database_specific.severity // "") | ascii_upcase) as $ds
        | (try (($pk.groups // []) | map(select(.ids | index($v.id))) | .[0].max_severity | tonumber) catch null) as $score
        | { herramienta:"osv-scanner", tipo:"dependencia",
            severidad:(if $ds=="CRITICAL" then "critica" elif $ds=="HIGH" then "alta" elif ($ds=="MODERATE" or $ds=="MEDIUM") then "media" elif $ds=="LOW" then "baja"
                       elif $score != null then (if $score>=9 then "critica" elif $score>=7 then "alta" elif $score>=4 then "media" else "baja" end) else "media" end),
            titulo:($v.summary // $v.id), fichero:$src, linea:null, paquete:$p.name, version:$p.version,
            arreglo:(([$v.affected[]? | select(.package.name==$p.name) | .ranges[]? | .events[]? | .fixed // empty] | first) as $f
                     | if $f then {descripcion:"Upgrade \($p.name) to \($f)", version_fija:$f} else null end),
            url:"https://osv.dev/\($v.id)", regla:($v|ghsa) } ]' \
      "$T/osv.raw" >"$T/osv.json" && ST_OSV=ok || ST_OSV=error
  elif [ "$rc" -eq 128 ]; then ST_OSV=ok   # nothing to scan
  else ST_OSV=error; fi
fi

# --- code: semgrep (only if installed)
if has semgrep; then
  semgrep --config auto --json --quiet >"$T/semgrep.raw" 2>/dev/null
  if jq -e '.results' "$T/semgrep.raw" >/dev/null 2>&1; then
    jq '[ .results[] | { herramienta:"semgrep", tipo:"codigo",
          severidad:({"ERROR":"alta","WARNING":"media","INFO":"baja"}[.extra.severity] // "media"),
          titulo:((.extra.message // .check_id) | split("\n")[0] | .[0:200]), fichero:.path, linea:.start.line,
          paquete:null, version:null,
          arreglo:(if .extra.fix then {descripcion:"Replace with: \(.extra.fix)", version_fija:null} else null end),
          url:(.extra.metadata.references[0]? // null), regla:.check_id } ]' \
      "$T/semgrep.raw" >"$T/semgrep.json" && ST_SEMGREP=ok || ST_SEMGREP=error
  else ST_SEMGREP=error; fi
fi

# --- secrets: gitleaks (redacted; only rule, file and line: never Secret or Match)
if has gitleaks; then
  GL=(detect --report-format json --report-path - --redact)
  git rev-parse --git-dir >/dev/null 2>&1 || GL+=(--no-git)
  gitleaks "${GL[@]}" >"$T/gl.raw" 2>/dev/null
  if jq -e 'type=="array" or .==null' "$T/gl.raw" >/dev/null 2>&1; then
    jq '[ (. // [])[] | { herramienta:"gitleaks", tipo:"secreto", severidad:"critica",
          titulo:"\(.Description // .RuleID) (\(.RuleID))", fichero:.File, linea:.StartLine, paquete:null, version:null,
          arreglo:{descripcion:"Move the secret to an environment variable, rotate it and remove it from history", version_fija:null},
          url:null, regla:.RuleID } ]' "$T/gl.raw" >"$T/gitleaks.json" && ST_GITLEAKS=ok || ST_GITLEAKS=error
  else ST_GITLEAKS=error; fi
fi

# --- merge, deduplicate (same package+advisory) and assign stable ids
jq -s '
  def rank: {"critica":0,"alta":1,"media":2,"baja":3}[.];
  add
  | map(. + {clave: ([.herramienta,.regla,.fichero,.linea,.paquete] | map(tostring) | join("|"))})
  | map(. + {dk: (if .tipo=="dependencia" then "\(.paquete)|\(.regla)" else .clave end)})
  | reduce .[] as $h ([]; if any(.[]; .dk==$h.dk) then . else . + [$h] end)
  | sort_by([(.severidad|rank), .tipo, .fichero, .linea])' \
  "$T/npm.json" "$T/osv.json" "$T/semgrep.json" "$T/gitleaks.json" >"$T/todos.json" || { echo "audit: could not merge the results" >&2; exit 2; }

: >"$T/con_id.jsonl"
while IFS= read -r line; do
  key="$(jq -r .clave <<<"$line")"
  id="$(printf '%s' "$key" | sha1sum | cut -c1-10)"
  jq -c --arg id "$id" '{id:$id} + del(.clave,.dk,.regla)' <<<"$line" >>"$T/con_id.jsonl"
done < <(jq -c '.[]' "$T/todos.json")

# Discards of the previous run that still hold
echo '{}' >"$T/descartes.json"
while IFS= read -r d; do
  places=()   # no mapfile: macOS ships bash 3.2
  while IFS= read -r p; do places+=("$p"); done < <(jq -r '.descartado.lugares[]' <<<"$d")
  [ "$(fingerprint "$(jq -r .fichero <<<"$d")" "${places[@]}")" = "$(jq -r .descartado.huella <<<"$d")" ] || continue
  jq --argjson d "$d" '.[$d.id] = $d.descartado' "$T/descartes.json" >"$T/d.json" && mv "$T/d.json" "$T/descartes.json"
done < <(jq -c '.hallazgos[]? | select(.descartado)' "$OUT/ultima.json" 2>/dev/null)

TS="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
BRANCH="$(git branch --show-current 2>/dev/null)"; [ -n "$BRANCH" ] || BRANCH="unknown"

jq -s --arg ts "$TS" --arg proyecto "$(basename "$PROJ")" --arg rama "$BRANCH" \
  --arg npm "$ST_NPM" --arg osv "$ST_OSV" --arg semgrep "$ST_SEMGREP" --arg gitleaks "$ST_GITLEAKS" --slurpfile desc "$T/descartes.json" '
  map(if $desc[0][.id] then .descartado = $desc[0][.id] else . end) as $h | {
    version:1, ts:$ts, proyecto:$proyecto, rama:$rama,
    herramientas:{"npm-audit":$npm, "osv-scanner":$osv, semgrep:$semgrep, gitleaks:$gitleaks},
    resumen:{}, por_tipo:{}, hallazgos:$h } | '"$COUNT" "$T/con_id.jsonl" >"$T/ultima.json" || { echo "audit: could not write the result" >&2; exit 2; }

# new or reopened criticals compared to the previous run (by id), before overwriting
PREV='[]'; [ -f "$OUT/ultima.json" ] && PREV="$(jq -c '[.hallazgos[]? | select(.descartado|not) | .id]' "$OUT/ultima.json" 2>/dev/null || echo '[]')"
NEW="$(jq -r --argjson prev "$PREV" '.hallazgos[] | select(.severidad=="critica" and (.descartado|not) and (.id as $i | $prev | index($i) | not)) | "\(.id) \(.titulo)"' "$T/ultima.json")"

mv "$T/ultima.json" "$OUT/ultima.json"
history_line >>"$OUT/historial.jsonl"
update_alert

# .claude/auditoria/ out of git
if ! grep -qxE '/?\.claude/auditoria/?' "$PROJ/.gitignore" 2>/dev/null; then
  { [ -s "$PROJ/.gitignore" ] && [ -n "$(tail -c1 "$PROJ/.gitignore")" ] && echo; echo ".claude/auditoria/"; } >>"$PROJ/.gitignore"
fi

jq -r '"Audit: \(.resumen.critica) critical, \(.resumen.alta) high, \(.resumen.media) medium, \(.resumen.baja) low"
  + " | tools: " + ([.herramientas | to_entries[] | "\(.key)=\(.value)"] | join(" "))' "$OUT/ultima.json"
echo "Result: ${OUT#"$PROJ"/}/ultima.json"

if [ "$CI" -eq 1 ] && [ -n "$NEW" ]; then
  echo "New criticals:" >&2
  echo "$NEW" >&2
  exit 1
fi
exit 0
