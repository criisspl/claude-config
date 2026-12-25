# Screenshots in a subagent

A screenshot weighs tens of kB of context and is paid for again on every turn. Never in the main thread.

- To check a UI: a subagent (Sonnet) that opens the page, looks and returns **text only** (✅/❌ per point and the value read). It saves the screenshots in a temporary folder and returns the path.
- If one value is enough (a text, a style, an attribute): `take_snapshot` or `evaluate_script`, no image.
- Repeating the check = a new subagent, don't carry on in the same one.

The `no-screenshot-main` hook enforces it: it denies Chrome DevTools `take_screenshot` in the main thread and lets it through in subagents. Requires `jq`.

Related: [`verificar-antes-de-hecho.md`](verificar-antes-de-hecho.md) (the UI is checked locally).
