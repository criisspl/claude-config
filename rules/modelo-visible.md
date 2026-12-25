# Model visible in every reply

Every reply starts with a `Modelo: X` line (for example, `Modelo: Sonnet`). If a subagent is launched that turn, add which one and with which model.

- Also in very short replies.
- If the session model changes (`/model`, `opusplan`), show the real one.
- Before using Opus, ask and wait for the ok ([`elegir-modelo.md`](elegir-modelo.md)).

Why: token spend is the biggest concern, and knowing at all times which model is running avoids surprises. On the first line, not in the status bar or a separate panel.
