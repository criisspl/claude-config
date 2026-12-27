# herdr-app

My Herdr configuration. It is copied to `~/.config/herdr-app` (for example `cp -r herdr-app/. ~/.config/herdr-app/`) and Herdr is restarted. It needs `git` and `gh` (signed in) on the PATH.

## my-issues (new; formerly my-todos)

- «Issues» tab in the right side panel, with the open count on the button. The `issues` block in the status bar (`barra: true`, 0 px, invisible) is the engine: every ~60 s it looks at git and gh of the open spaces, without blocking the UI.
- Palette with `ctrl-shift-j` (modal) or the panel tab: Open/Closed tabs (Tab), arrows and Enter, Esc to leave.
- Automatic labels: `agent-waiting`, `uncommitted`, `unpushed`, `pr-comments`, `ci-failing`, `stale` (branch with no commits for more than 3 days) and `manual`. The automatic ones close themselves once resolved. In `pendientes.json` they are stored under their original names (`agente-esperando`, `sin-commit`, `sin-push`, `pr-comentarios`, `ci-rojo`, `olvidado`, `vulnerabilidad`), and filters accept both.
- GitHub-like filters: `is:open|closed`, `repo:web`, `-repo:web`, `label:ci-failing`, `-label:manual`, `sort:oldest|newest` and free text. Free text also jumps to a ticket, branch or space.
- Actions: «New to-do» (title, repo, labels), «Close to-do» (manual ones). Enter on a PR opens it in the browser; on the rest it jumps to the space or agent.
- To-dos (open and closed, with dates) are saved in `~/.config/herdr-app/pendientes.json`.

## my-audit (new)

- Panel with the security audit of the active space (written by `/audit` in the repo's `.claude/auditoria/`): project, branch, date, scanners, bars by severity and by type, trend over the last 12 runs and list of findings (the ones `/audit` discarded go last, in grey, with the reason, and do not count).
- It no longer opens from Issues. `/audit` leaves an alert in the Alerts tab (and a toast) if there are criticals or highs; it removes it when the count reaches 0.
- Arrows to move; Enter on a finding sends `/audit fix <id>` to the space's agent; «Run audit again» sends `/audit`. Esc closes. Sending uses `herdr pane send-text`, like `cw`.

## my-alerts and side panel

- «Alerts» and «Issues» tabs in the tab bar, with a counter. They read the panel's `/api/avisos` (files in `~/.local/state/avisos/`: bots, CatBot and `/audit`); «Done» removes the alert and the full text expands on click. Alerts with `toast: true` pop up as a toast once.
- The `avisos` block in the sidebar is 0 px tall: it only fires the toasts.

## my-db (SQL query viewer)

- Bottom panel under the terminal, only in the tab where Claude ran the query, with ✕ to close. It is fed by the `hooks/db-visor.sh` hook (PostToolUse), which writes `~/.config/herdr-app/data/db-ultima.json`. The hook has to be registered in `settings.json`.

## Other mods

- `my-todos`: Jira and PR panel in the sidebar (from the `127.0.0.1:4777` panel), with an icon header and one row per PR with an icon by state.
- `my-account`: 3 px stripe at the top and a label in the status bar: «PERSONAL» (pink) if the space is called `me` or `me · …`, «WORK» (orange) otherwise.
- `my-panel-summary`: summary of the panel's bots, expanded by default.

## Changed

- `my-agents`: each row shows the ticket (or branch), the status in words and the time (`working 12m`, `waiting 3m`, `ready 1h`).
- `my-tabs`: each tab shows the ticket (or branch) and, if working or waiting, the time.
- Personal account: the spaces created by `cw -P` are called «me · …»; in tabs, agents and to-dos they are marked in pink with «me» or «personal».
- `keys.json`: only one new key, `ctrl-shift-j` (opens `my-issues`).
