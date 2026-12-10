---
name: auditar-config
description: Use when the user asks to audit or clean up their Claude Code setup itself - installed skills, agents and CLAUDE.md files - for overlaps, broken frontmatter, token cost or redundant instructions.
disable-model-invocation: true
model: sonnet
---

Auditoría de la propia configuración de Claude Code (global y del proyecto actual). Solo lees y propones; no cambies nada sin que te diga que sí.

1. Inventario, con líneas (`wc -l`) y si es global o del proyecto:
   - Skills: `~/.claude/skills/*/SKILL.md`, `.claude/skills/*/SKILL.md` y las de plugins (`~/.claude/plugins/**/skills/*/SKILL.md`).
   - Agentes: `~/.claude/agents/*.md`, `.claude/agents/*.md`.
   - Instrucciones: `~/.claude/CLAUDE.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `.claude/rules/*.md` y lo que importen con `@`.
2. Roto: frontmatter sin `---`, sin `name` o `description`, `name` distinto de la carpeta, campos con valores que no existen. Recuerda a la usuaria que `/status` también lista lo roto y los matchers de hooks que nunca coinciden: eso no lo puedes ejecutar tú.
3. Solapes: skills o agentes cuya `description` cubre lo mismo (p. ej. dos revisores de código), y skills que duplican un comando de Claude Code (`/code-review`, `/simplify`, `/plan`).
4. CLAUDE.md: instrucciones repetidas entre ficheros o con una regla de `rules/`, frases largas que caben en una línea, cosas que el propio Claude ya hace sin que se lo digan, y lo que solo aplica a un proyecto pero está en el global.
5. Coste: todo lo que se carga en cada sesión (CLAUDE.md + imports + descripciones de skills) en líneas, y las 3 piezas más grandes.

Formato de salida:

**Resumen:** nº de skills · agentes · líneas cargadas en cada sesión

**Roto:** fichero · problema

**Solapes:** A ↔ B · qué comparten · cuál quitar o fusionar

**CLAUDE.md:** propuesta numerada con el diff

Termina preguntando cuáles aplicar.
