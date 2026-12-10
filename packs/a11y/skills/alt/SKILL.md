---
name: alt
description: Use when the user asks to audit image accessibility or missing/generic alt text on a page (for example /alt http://localhost:5173), or to suggest alt texts for its images.
argument-hint: "<url>"
disable-model-invocation: true
allowed-tools: Bash(pixelalt auditar:*), Bash(command -v pixelalt)
---

Audita las imágenes de una página con [pixelalt](https://github.com/criisspl/claude-config/tree/main/tools/pixelalt) y propone los `alt` en el código del proyecto. No edites nada sin que te diga que sí.

1. URL: el argumento (`$ARGUMENTS`). Si no hay, pregunta cuál (la app en local, p. ej. `http://localhost:5173`, o la publicada).
2. `command -v pixelalt`. Si no está, dilo con la instalación y para: `uv tool install "git+https://github.com/criisspl/claude-config#subdirectory=tools/pixelalt"` (y `ollama pull moondream` para generar texto en local; con `ANTHROPIC_API_KEY` usa Claude).
3. `pixelalt auditar <url> --sugerir`. Sale con 1 si hay problemas: eso no es un error. Si falla de verdad (sin red, Ollama apagado), enseña el mensaje y para.
4. Para cada imagen con problema, busca en el código dónde se pinta (por `src`, nombre de fichero o componente) y propone el cambio: el `alt` sugerido revisado para que diga lo que aporta en esa pantalla, o `alt=""` si es decorativa. Si el texto viene de datos o de i18n, propón la clave, no el texto suelto.

Formato: tabla `imagen · problema · fichero:línea · alt propuesto`, y debajo las imágenes que no encuentres en el código. Termina preguntando cuáles aplicar.
