#!/usr/bin/env bash
# cost-report.sh [days=7]               — token report by Jira and model (last line per session).
# cost-report.sh --branch <name> | --jira <KEY> (--rama still works) — one line: "1.2 M tokens · $3.40 · 70% Sonnet".
f="$HOME/.cache/claude-guard/cost.jsonl"
[[ -s "$f" ]] || { [[ $1 == --branch || $1 == --rama || $1 == --jira ]] && exit 0; echo "no data yet ($f)"; exit 0; }

if [[ ${1:-} == --branch || ${1:-} == --rama || ${1:-} == --jira ]]; then
  [[ -n ${2:-} ]] || { echo "usage: cost-report.sh --branch <name> | --jira <KEY>" >&2; exit 1; }
  field=${1#--}; [[ $field == rama ]] && field=branch
  # PRICES: USD per million tokens {input, output, cache_read, cache_write (5 min)}. Single place.
  # Source: https://platform.claude.com/docs/en/about-claude/pricing — checked on 2026-11-19.
  # Haiku 5.5 has a x5 rate for prompts >100K per request; only totals are available here, so the <=100K one is used.
  # Output is in dollars (no made-up exchange rate).
  jq -rs --arg field "$field" --arg val "$2" '
    {opus:{i:4,o:20,r:0.2,w:5}, sonnet:{i:2,o:10,r:0.1,w:2.5}, haiku:{i:0.1,o:0.5,r:0.01,w:0.125}, fable:{i:8,o:40,r:0.2,w:10}} as $P
    | def fam: ascii_downcase | (capture("(?<f>opus|sonnet|haiku|fable)").f // "other");
      def f2: (. * 100 | round) as $n | "\($n / 100 | floor).\(($n % 100) | tostring | if length < 2 then "0" + . else . end)";
    group_by(.session) | map(max_by(.ts)) | map(select(.[$field] == $val)) | [ .[].models[] ]
    | if length == 0 then empty else
      map(. + {f: (.model | fam)} | . + {tok: (.input + .output + .cache_write),
           usd: (((.input * ($P[.f].i // 0)) + (.output * ($P[.f].o // 0)) + (.cache_read * ($P[.f].r // 0)) + (.cache_write * ($P[.f].w // 0))) / 1000000)}) as $m
      | ($m | map(.usd) | add) as $total | ($m | map(.tok) | add) as $tok
      | ($m | group_by(.f) | map({f: .[0].f, usd: (map(.usd) | add)}) | max_by(.usd)) as $top
      | (if $tok >= 1000000 then (($tok / 100000 | round) / 10 | tostring) + " M" else (($tok / 1000 | round) | tostring) + " k" end) as $t
      | "\($t) tokens · $\($total | f2)" + (if $total > 0 then " · \(($top.usd * 100 / $total) | round)% \($top.f | (.[0:1] | ascii_upcase) + .[1:])" else "" end)
        + (if ($m | any(.f == "other")) then " · some models have no price" else "" end)
      end' "$f"
  exit 0
fi

d=${1:-7}
since=$(date -d "-$d days" +%Y-%m-%d)
jq -rs --arg since "$since" '
  map(select(.ts >= $since)) | group_by(.session) | map(max_by(.ts))
  | map(.jira as $j | .models[] | {jira:(if $j=="" then "no-ticket" else $j end), model, t:(.input+.output+.cache_write), out:.output, cr:.cache_read})
  | group_by([.jira,.model]) | map({jira:.[0].jira, model:.[0].model, fresh:(map(.t)|add), output:(map(.out)|add), cache_read:(map(.cr)|add)})
  | sort_by(-.fresh) | (["JIRA","MODEL","NEW(in+out+cache_w)","OUTPUT","CACHE_READ"]|@tsv), (.[]|[.jira,.model,.fresh,.output,.cache_read]|@tsv)' "$f" | column -t -s$'\t'
