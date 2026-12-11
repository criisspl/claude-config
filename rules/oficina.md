# Oficina

Los roles son skills que carga el bucle principal, no subagentes fijos por tipo de problema; solo `planificador` y `revisor-pr` son agentes. El hook `skill-router` puede sugerir uno. Una skill *manual* (`refine`, `decompose`, `delivery`: escriben en Jira) se propone a la persona, nunca se ejecuta sola.

| Rol | Quién | Skills |
| --- | --- | --- |
| PM / PO | sesión + skill `mecanico` | — |
| Tech Lead | `planificador` (Opus) | `refine`, `delivery`, `plan` |
| Dev | sesión + skill `implementador` | `implement` |
| QA | `revisor-pr` | `audit`, `qa` |
| UX | `visual` | `civitatis-ds` |
