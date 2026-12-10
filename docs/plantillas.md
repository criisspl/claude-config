# Plantillas por proyecto

Se copian a mano al proyecto que las necesite; `install.sh` no las instala.

- `templates/rules/tests.md` → `<proyecto>/.claude/rules/tests.md`. Regla con `paths:`: solo se carga al leer ficheros que encajan (aquí, tests). Es una regla de prueba: cambia los globs y el texto.
- `templates/rgignore` → `<proyecto>/.rgignore`. Evita que las búsquedas con `rg` entren en snapshots, SVG, `coverage/` y ficheros minificados. Añade lo que sea ruido en ese proyecto.
- `templates/CLAUDE.proyecto.md` → `<proyecto>/CLAUDE.md`.
- `templates/REVIEW.md` → `<proyecto>/REVIEW.md`. Lo que `/code-review` debe mirar además de bugs y `CLAUDE.md` (sigue el de la raíz y los de carpetas por encima del cambio). `claude-config init` lo copia si no existe; después es del proyecto.
- `templates/git/prepare-commit-msg` → `<proyecto>/.git/hooks/prepare-commit-msg` (o en tu `core.hooksPath`). Propone el mensaje con [commitcat](https://github.com/criisspl/claude-config/tree/main/tools/commitcat) cuando haces `git commit` sin `-m`, fuera de Claude Code. Instala commitcat con `go install github.com/criisspl/claude-config/tools/commitcat@latest`. Sin `commitcat` instalado o si falla, no hace nada.
- `templates/github/senior-pr.yml` → `<repo>/.github/workflows/senior-pr.yml`. Revisión de PRs con el agente `senior` (Opus): al abrir la PR o pasarla de draft a lista, y cuando comentas `/senior`. Paga tu suscripción, no la API: ejecuta `claude setup-token` una vez y guarda el token en cada repo con `gh secret set CLAUDE_CODE_OAUTH_TOKEN -R criisspl/<repo>`. Sin el secreto, el job no hace nada. Las instrucciones las lee siempre de `agents/senior.md` en `main` de `criisspl/claude-config`.
