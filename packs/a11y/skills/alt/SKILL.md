---
name: alt
description: Use when the user asks to audit image accessibility or missing/generic alt text on a page (for example /alt http://localhost:5173), or to suggest alt texts for its images.
argument-hint: "<url>"
disable-model-invocation: true
allowed-tools: Bash(pixelalt audit:*), Bash(command -v pixelalt)
---

Audit a page's images with [pixelalt](https://github.com/criisspl/claude-config/tree/main/tools/pixelalt) and propose the `alt` texts in the project code. Edit nothing unless told to.

1. URL: the argument (`$ARGUMENTS`). If there is none, ask which (the local app, e.g. `http://localhost:5173`, or the published one).
2. `command -v pixelalt`. If it isn't there, say so with the install command and stop: `uv tool install "git+https://github.com/criisspl/claude-config#subdirectory=tools/pixelalt"` (and `ollama pull moondream` to generate text locally; with `ANTHROPIC_API_KEY` it uses Claude).
3. `pixelalt audit <url> --suggest`. It exits 1 if there are problems: that isn't an error. If it really fails (no network, Ollama off), show the message and stop.
4. For each image with a problem, find in the code where it is rendered (by `src`, file name or component) and propose the change: the suggested `alt` (in the page's language) revised so it says what it adds on that screen, or `alt=""` if it is decorative. If the text comes from data or i18n, propose the key, not the loose text.

Format: table `image · problem · file:line · proposed alt`, and below it the images you can't find in the code. End by asking which to apply.
