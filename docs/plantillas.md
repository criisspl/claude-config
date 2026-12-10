# Plantillas por proyecto

Se copian a mano al proyecto que las necesite; `install.sh` no las instala.

- `templates/rules/tests.md` → `<proyecto>/.claude/rules/tests.md`. Regla con `paths:`: solo se carga al leer ficheros que encajan (aquí, tests). Es una regla de prueba: cambia los globs y el texto.
- `templates/rgignore` → `<proyecto>/.rgignore`. Evita que las búsquedas con `rg` entren en snapshots, SVG, `coverage/` y ficheros minificados. Añade lo que sea ruido en ese proyecto.
- `templates/CLAUDE.proyecto.md` → `<proyecto>/CLAUDE.md`.
- `templates/REVIEW.md` → `<proyecto>/REVIEW.md`. Lo que `/code-review` debe mirar además de bugs y `CLAUDE.md` (sigue el de la raíz y los de carpetas por encima del cambio). `claude-config init` lo copia si no existe; después es del proyecto.
- `templates/git/prepare-commit-msg` → `<proyecto>/.git/hooks/prepare-commit-msg` (o en tu `core.hooksPath`). Propone el mensaje con [commitcat](https://github.com/criisspl/commitcat) cuando haces `git commit` sin `-m`, fuera de Claude Code. Sin `commitcat` instalado o si falla, no hace nada.
