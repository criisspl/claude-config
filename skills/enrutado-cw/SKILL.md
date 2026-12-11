---
name: enrutado-cw
description: Enrutado de tareas con spaces de herdr. Cargar solo al abrir un space nuevo con `cw <repo>` (o `cw <KEY> -r <repo>`), al cambiar de tarea o repo, o al cerrar un space. No cargar en tareas normales del repo actual.
---

# Enrutado de tareas con `cw`

Por este orden:

1. **Dónde.** Tarea ligada a un repo distinto del cwd (código, worktree, rama, PR, o larga): space nuevo con `cw <repo>` y un agente Claude, para que herdr detecte el repo. Al cambiar de tarea o repo, cierra el space anterior solo si todo está pusheado y sin cambios; si no, avisa y déjalo abierto. Excepción: cambios de aspecto/config de herdr y lecturas o consultas puntuales (`gh`/`jq`/Jira): aquí, directas o con `Explore`/`codegraph_explore` apuntando a la ruta, sin space (cada space recarga CLAUDE.md, memoria, MCPs y hooks).
2. **Cuántos agentes.** Un bucle principal con skills por defecto. Subagente solo si el contexto se satura, si hay trabajo paralelo independiente con contexto limpio, o si hace falta verificación de caja negra o permisos acotados (`revisor-pr`, `planificador`).
3. **Varios repos con código.** Un solo space en el repo principal, tocando los demás por ruta. Otro space solo si un repo necesita su propia PR.
4. **Vuelta.** El agente del space avisa «TERMINADO <space>: <resumen corto>» solo si la sesión de origen necesita algo (decisión, bloqueo, PR abierta, resultado del que depende otro paso). Si no, deja el estado en artifact/Jira/Confluence y no avisa.

Para tareas simples sin decisión (boilerplate, renombrados, explicar código) se puede usar un agente externo directo por Bash (`agent -p "<tarea>"`, o `cursor-agent`) y revisar el diff después. Nada crítico ni de debugging.
