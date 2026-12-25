#!/usr/bin/env bash
# promptSubmit: suggests the skill and agent for a prompt. Plain grep over the table below, no LLM.
# Prints at most 2 lines; no match prints nothing. A "manual" skill is only proposed to the user, never run.
command -v jq >/dev/null || exit 0
prompt=$(jq -r '.prompt // .userPrompt // empty' 2>/dev/null)
[[ -n "$prompt" ]] || exit 0

# shortcut: the table lives here (not in a skill-router.tsv) because civikit copies one file per hook, upgrade when hooks can ship auxiliary files.
# Columns, tab-separated: regex (verb + object, case-insensitive)  skill  agent  auto|manual. Skill "-" = agent only.
table() {
  cat <<'TSV'
(refina|refinar|refine)\b.*([a-z]+-[0-9]+|ticket|historia|story|issue)	refine	planificador	manual
(descompon|descompón|descomponer|decompose|divide|dividir|break down|split)\b.*([a-z]+-[0-9]+|epic|epica|épica|ticket|historia|story)	decompose	planificador	manual
(planifica|prepara|haz|(^|[,.;:] *|\bplease |\bto |\byou |\blet'?s )(plan|prepare|make))\b.*delivery	delivery	planificador	manual
(planifica|planificar|diseña|(^|[,.;:] *|\bplease |\bto |\byou |\blet'?s )(plan|design))\b.*(feature|cambio|change|tarea|task|implementacion|implementación|implementation|[a-z]+-[0-9]+)	plan	planificador	auto
(implementa|implementar|implement|desarrolla|develop|programa|build|code)\b.*(feature|cambio|change|plan|componente|component|endpoint|[a-z]+-[0-9]+)	implement	implementador	auto
(audita|auditar|audit)\b.*(pr|rama|branch|cambio|change|diff|[a-z]+-[0-9]+)	audit	revisor-pr	auto
(haz qa|qa de|qa (of|on|for)|do qa|prueba|testea|test|valida|validate)\b.*(pr|rama|branch|pantalla|screen|flujo|flow|[a-z]+-[0-9]+)	qa	revisor-pr	auto
(compara|compare|revisa|review|implementa|implement)\b.*(figma|diseño|design|mockup)	civitatis-ds	visual	auto
(actualiza|update|mueve|move|resume|resumen|summarize|summarise|summary)\b.*(ticket|jira|issue|hilo|thread|[a-z]+-[0-9]+)	-	mecanico	auto
TSV
}

n=0
while IFS=$'\t' read -r re skill agent mode && ((n < 2)); do
  grep -Eiq -- "$re" <<<"$prompt" || continue
  if [[ $skill == - ]]; then
    echo "Office: role -> agent $agent"
  elif [[ $mode == manual ]]; then
    echo "Office: suggest the /$skill skill to the user, don't run it; role -> agent $agent"
  else
    echo "Office: use skill $skill, role -> agent $agent"
  fi
  n=$((n + 1))
done < <(table)
