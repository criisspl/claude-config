# Claude Code commands worth using

They come with Claude Code; nothing to install. Full list: <https://code.claude.com/docs/en/commands>.

## When starting on a project (once)

| Command | What for |
| --- | --- |
| `/run-skill-generator` | Learns how the project is installed, started and tested and saves it in `.claude/skills/run-<name>/`. `/run` and `/verify` use it afterwards. Repeat if the build or the startup changes. |
| `/fewer-permission-prompts` | Looks at which read-only commands you approve often and adds them to the project's `.claude/settings.json`. |

## Day to day

| Command | What for |
| --- | --- |
| `/plan [task]` | Plan mode: designs without touching code. Also `Shift+Tab`. |
| `/code-review` (alias `/review`) | Looks for bugs and CLAUDE.md violations in the diff, the whole branch (no argument) or a PR (`/code-review 123`, `--fix`). Marks each finding Important, Pre-existing or Nit and follows the repo's `REVIEW.md` (see [templates](templates.md)). |
| `/status` | Besides the status, lists broken agents, skills, commands and output styles, and hook matchers that never match. Use it after `claude-config update`. |
| `/simplify` | Cleans up the changed code with several agents in parallel. |
| `/batch <change>` | Spreads a repetitive change over many agents, each in its own worktree, and opens PRs. For migrations, not for redesigns. |
| `/loop <interval> <prompt>` | Repeats a prompt while the session stays open (watching a deploy, CI, logs). |
| `/btw <question>` | Side question that does not clutter the context. |
| `/diff` | See what changed before committing. |
| `/rewind` | Go back (conversation and/or code) to a checkpoint. |
| `/debug [what's happening]` | Diagnose the session itself (failing tools, etc.). |

## Security

| Command | What for |
| --- | --- |
| `/audit` | Audits the project with the installed scanners (`npm audit`, `osv-scanner`, `semgrep`, `gitleaks`), summarizes by severity and proposes fixes for critical and high. Leaves `.claude/auditoria/ultima.json` and `historial.jsonl` (ignored by git) for the Herdr panel. `/audit fix <id>` or `/audit fix critical` applies the fixes and audits again. Without the scanners, it marks them `no-disponible` and says how to install them; it installs nothing. |
| `/security-review` | Built in: reviews the branch's pending changes. To stop before opening a PR. |
| `/claude-security` | In-depth scan of the repo, or only the branch with `/claude-security scan my branch`. Patches are not applied on their own. `claude-security` extra of `install.sh`. |

From cheapest to most expensive: `/audit` (dependencies, secrets and Semgrep) → `/security-review` (the changes) → `/claude-security` (in depth, now and then).

To audit a whole repo in a container there is [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill). It is not in `install.sh`: according to its README, a medium-sized repo costs between $17 and $51.

The `/audit` script can also be run on its own at the root of a project: `skills/audit/audit.sh [--ci]`. With `--ci` it exits with 1 if there are new criticals compared to the previous run. `audit.sh --discard <id> <reason> <file:line>...` saves in `ultima.json` that a code finding is ruled out: it stops counting until its file or any of the ones that stop it changes.

## Tokens and context

| Command | What for |
| --- | --- |
| `/context` | What takes up the context window. |
| `/compact [focus]` | Summarize the conversation when changing phase. |
| `/clear` | Start from scratch when changing task. |
| `/usage` | Plan limits and cost. |
| `/skill-doctor` | Context cost and real use of each skill: uninstall the ones you don't use. Requires a recent version. |
| `/model`, `/fast` | Change model or turn on fast mode. |
