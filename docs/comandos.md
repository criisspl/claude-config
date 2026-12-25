# Comandos de Claude Code que conviene usar

Vienen con Claude Code; no hay que instalar nada. Lista completa: <https://code.claude.com/docs/en/commands>.

## Al empezar en un proyecto (una vez)

| Comando | Para qué |
| --- | --- |
| `/run-skill-generator` | Aprende cómo se instala, arranca y prueba el proyecto y lo guarda en `.claude/skills/run-<nombre>/`. Después `/run` y `/verify` lo usan. Repetir si cambia el build o el arranque. |
| `/fewer-permission-prompts` | Mira qué comandos de solo lectura apruebas a menudo y los añade a `.claude/settings.json` del proyecto. |

## Día a día

| Comando | Para qué |
| --- | --- |
| `/plan [tarea]` | Modo plan: diseña sin tocar código. También `Shift+Tab`. |
| `/code-review` (alias `/review`) | Busca bugs y violaciones de CLAUDE.md en el diff, la rama entera (sin argumento) o un PR (`/code-review 123`, `--fix`). Marca cada hallazgo Important, Pre-existing o Nit y sigue el `REVIEW.md` del repo (ver [plantillas](plantillas.md)). |
| `/status` | Además del estado, lista agentes, skills, comandos y output styles rotos, y matchers de hooks que nunca coinciden. Úsalo después de `claude-config update`. |
| `/simplify` | Limpia el código cambiado con varios agentes en paralelo. |
| `/batch <cambio>` | Reparte un cambio repetitivo en muchos agentes, cada uno en su worktree, y abre PRs. Para migraciones, no para rediseños. |
| `/loop <intervalo> <prompt>` | Repite un prompt mientras la sesión sigue abierta (vigilar un deploy, la CI, logs). |
| `/btw <pregunta>` | Pregunta lateral que no ensucia el contexto. |
| `/diff` | Ver lo que ha cambiado antes de commitear. |
| `/rewind` | Volver atrás (conversación y/o código) a un checkpoint. |
| `/debug [qué pasa]` | Diagnosticar la propia sesión (herramientas que fallan, etc.). |

## Seguridad

| Comando | Para qué |
| --- | --- |
| `/auditar` | Audita el proyecto con los escáneres instalados (`npm audit`, `osv-scanner`, `semgrep`, `gitleaks`), resume por severidad y propone el arreglo de lo crítico y alto. Deja `.claude/auditoria/ultima.json` y `historial.jsonl` (ignorados por git) para el panel de Herdr. `/auditar arreglar <id>` o `arreglar criticos` aplica los arreglos y vuelve a auditar. Sin los escáneres, los marca `no-disponible` y dice cómo instalarlos; no instala nada. |
| `/security-review` | De serie: revisa los cambios pendientes de la rama. Para antes de abrir una PR. |
| `/claude-security` | Escaneo a fondo del repo, o solo de la rama con `/claude-security scan my branch`. Los parches no se aplican solos. Extra `claude-security` de `install.sh`. |

De menos a más gasto: `/auditar` (dependencias, secretos y Semgrep) → `/security-review` (los cambios) → `/claude-security` (a fondo, de vez en cuando).

Para auditar un repo entero en un contenedor está [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill). No va en `install.sh`: según su README, un repo mediano cuesta entre 17 y 51 $.

El script de `/auditar` también se puede lanzar suelto en la raíz de un proyecto: `skills/auditar/auditar.sh [--ci]`. Con `--ci` sale con 1 si hay críticos nuevos respecto a la ejecución anterior.

## Tokens y contexto

| Comando | Para qué |
| --- | --- |
| `/context` | Qué ocupa la ventana de contexto. |
| `/compact [foco]` | Resumir la conversación al cambiar de fase. |
| `/clear` | Empezar de cero al cambiar de tarea. |
| `/usage` | Límites del plan y coste. |
| `/skill-doctor` | Coste de contexto y uso real de cada skill: desinstala las que no uses. Requiere una versión reciente. |
| `/model`, `/fast` | Cambiar de modelo o activar el modo rápido. |
