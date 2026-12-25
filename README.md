# claude-config

[![CI](https://github.com/criisspl/claude-config/actions/workflows/ci.yml/badge.svg)](https://github.com/criisspl/claude-config/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/criisspl/claude-config)](https://github.com/criisspl/claude-config/releases) ![Red-team](https://img.shields.io/badge/red--team-309%20cases%2C%200%20leaks-brightgreen)

**Try it without installing anything:** <https://criisspl.github.io/claude-config/>

Claude Code, safer, cheaper and easier to follow:

- **Safe:** 16 hooks stop force pushes, pushes to `main`, dangerous `rm -rf`, secrets in code and config edits. Tested in CI against a corpus of 309 cases.
- **Cheap:** each task goes to the cheapest model that does it well (Opus plans, Sonnet implements, Haiku does the mechanical work) and each PR says what it cost.
- **Audit:** `/auditar` pulls out the project's vulnerabilities (dependencies, code and secrets), proposes a fix for each one and Herdr shows them in charts.
- **Self-improving:** `/retro` reads the spend, the blocks and what you repeat each week and proposes config changes (including new skills); `/auditar-config` looks for overlaps, broken things and leftovers in skills, agents and `CLAUDE.md`.
- **For the team:** it installs as a plugin with one command; PRs are reviewed automatically in CI.

```bash
/plugin marketplace add criisspl/claude-config
/plugin install guardas@criisspl    # hooks
/plugin install flujo@criisspl      # agents and skills
```

More on the plugins in [`docs/plugins.md`](docs/plugins.md). The full installation (rules, permissions, per-project packs) is still done with `install.sh`:

- **Global** (`install.sh`, once per machine): rules in `CLAUDE.md` to spend fewer tokens (`opusplan`, RTK, CodeGraph, headroom, caveman/ponytail), agents `implementador`, `revisor-pr` and `visual` (sonnet), `mecanico` and `buscador` (haiku) and `experto`, `planificador` and `senior` (opus), skills `grill-me`, `preparar-pr`, `plan-check`, `retro`, `auditar-config`, `pr-threads`, `jira-ac-check` and `small-safe-steps` (for reviewing and cleaning up, the built-in `/code-review` and `/simplify` are used), permissions and optional extras.
- **Per project** (`claude-config` command): detects the project's tech stack and installs into its `.claude/` the packs that apply, with rules, skills and agents; `claude-config update` brings it up to date with the latest version.

Optional: `herdr-app/` holds my herdr-app configuration (`mi-*` mods, settings, themes, layout and the `cw` script), with a GitHub Issues-style to-do panel and command palette; see [`herdr-app/README.md`](herdr-app/README.md).

Nothing from any company.

## Install

```bash
git clone https://github.com/criisspl/claude-config.git ~/projects/claude-config
~/projects/claude-config/install.sh            # into ~/.claude
CLAUDE_CONFIG_DIR=~/.claude-personal ~/projects/claude-config/install.sh   # into another directory
```

Hooks (details in [`rules/`](rules/)):

| What for | Hooks |
| --- | --- |
| Git and deletions | `git-safety` (force push, push to `main`, `reset --hard`, `restore .`, `clean -f`, `--no-verify`), `rm-safety` (`rm -rf` on `/`, `~`, system directories; `DROP`/`TRUNCATE`) |
| Secrets and config | `no-secret-leak` (AWS, GitHub, Anthropic, OpenAI, Slack and private keys), `protect-config` (eslint, oxlint, tsconfig, test configs), `read-guard` (lockfiles, `dist/`, `.next/`) |
| Context and model | `ctx-guard` (stops above 140k tokens), `compact-reinject`, `opus-watch`, `no-screenshot-main`, `memory-lint` |
| Session | `permission-readonly` (approves read-only `gh`/`git`), `worktree-link`, `gh-account-check`, `stop-guard` (`console.log`, `.only(`), `cost-log`, `oficina-subagent` |

Blocking hooks fail closed if `jq` is missing. CI runs them against [`tests/redteam/`](tests/redteam/). `syncClaudeAiPlugins: false` so that claude.ai plugins are not loaded in every session.

`CLAUDE.md`, `RTK.md`, the agents, the skills and the hooks are linked to the repo. To bring everything up to date: `claude-config update` (from any folder; inside a project, it also updates its packs). `settings.json` is merged (with a backup) and includes permissions for read-only commands, tests, lint and build, without asking for confirmation; `git push` asks, and `git push --force` and reading `.env` are blocked.

## Method (`rules/`)

How to work with AI: few rules, each in its own note.

- [`flujo-plan-implementar-auditar`](rules/flujo-plan-implementar-auditar.md): the three phases of every code task.
- [`elegir-modelo`](rules/elegir-modelo.md): the cheapest model that gives enough quality.
- [`ahorro-de-tokens`](rules/ahorro-de-tokens.md): small context, read little, delegate.
- [`verificar-antes-de-hecho`](rules/verificar-antes-de-hecho.md): lint, types, tests, build and UI.
- [`worktrees-y-ramas`](rules/worktrees-y-ramas.md): one branch per change and cleanup when done.
- [`oficina`](rules/oficina.md): roles, agent and skills; suggested by the `skill-router` hook.
- [`una-peticion-por-turno`](rules/una-peticion-por-turno.md), [`explicaciones-claras`](rules/explicaciones-claras.md), [`modelo-visible`](rules/modelo-visible.md).
- [`hooks-de-contexto`](rules/hooks-de-contexto.md) (`ctx-guard`, `compact-reinject`) and [`capturas-en-subagente`](rules/capturas-en-subagente.md) (`no-screenshot-main`).

## Per-project packs

```bash
cd ~/projects/gestor-finanzas
claude-config           # terminal interface: packs, status, library and what's new
claude-config init      # or directly; detects: react, supabase, typescript, vite, vitest → installs them
claude-config update    # later on: downloads the latest version and updates
```

Available packs: `typescript`, `zod`, `vitest`, `playwright`, `react`, `vite`, `tailwind`, `nextjs`, `svelte`, `supabase`, `cloudflare-workers`, `indexeddb`, `oxc` (oxlint and oxfmt) and `a11y` (`/alt <url>` with [pixelalt](https://github.com/criisspl/claude-config/tree/main/tools/pixelalt)). `init` also copies a `REVIEW.md` for `/code-review` if the project has none; the git hook with [commitcat](https://github.com/criisspl/claude-config/tree/main/tools/commitcat) is in [`docs/plantillas.md`](docs/plantillas.md). How they work, all the commands and how to create a new one (Java, Go, Python, PHP…): [`docs/paquetes.md`](docs/paquetes.md).

## Measure and improve

- `hooks/cost-report.sh` summarizes tokens and cost per week; `--rama <r>` or `--jira <KEY>` gives the cost of a branch or ticket (`1.1 M tokens · $3.16 · 93% Sonnet`). `/preparar-pr` adds it to the description.
- `/auditar`: security audit of the project with proposed fixes; `--ci` fails on new criticals. Details in [`docs/comandos.md`](docs/comandos.md).
- `/retro`: weekly retrospective of the spend, the blocks and the repeated requests, with 3-5 proposed changes.
- `/plan-check [plan]`: the `revisor-pr` agent, without the conversation, compares the diff with the plan (done, partial, missing, out of plan).
- Senior review on GitHub: the `senior` agent (Opus) reviews each PR when it is opened and when you comment `/senior`, with inline comments and a verdict. Reusable workflow `.github/workflows/senior.yml`; each repo calls it with [`templates/github/senior-pr.yml`](templates/github/senior-pr.yml) and the `CLAUDE_CODE_OAUTH_TOKEN` secret (see [`docs/plantillas.md`](docs/plantillas.md)).

## Presentation page

`web/` generates <https://criisspl.github.io/claude-config/>: `node web/construir.mjs` leaves a single HTML file in `web/dist/`. The packs, agents and commands come from the repo, the front page runs the hooks and the interface is the same `lib/tui.mjs` as in the console. It is published on reaching `main` (Settings → Pages → Source: GitHub Actions).

## Versions

`VERSION` + [`CHANGELOG.md`](CHANGELOG.md). When a new `VERSION` reaches `main`, an Action creates the `vX.Y.Z` tag and the release. `claude-config update` always uses the latest release.

## Optional extras

They are not installed by default because each skill takes up context and several overlap. Pick the ones you want:

```bash
~/projects/claude-config/install.sh agent-skills tdd-guard   # only those
~/projects/claude-config/install.sh todo                     # all of them
```

| Extra | What it is | Watch out |
| --- | --- | --- |
| `agent-skills` | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills): 25 engineering skills (spec → plan → build → test → review → ship) and `/agent-skills:*` commands. | Chosen over Superpowers, which does the same but is pushier and spends more tokens. |
| `anthropic-skills` | [anthropics/skills](https://github.com/anthropics/skills) (`document-skills`): PDF, Word, Excel and PowerPoint. Not the example ones, because they clash with `ui-ux` and `agent-skills`. | — |
| `ui-ux` | [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill): palettes, typography and UX guidelines. | Needs Python 3. |
| `tdd-guard` | [nizos/tdd-guard](https://github.com/nizos/tdd-guard): blocks code without a failing test. Then `/tdd-guard:setup` in each project. | Node 22+; adds latency and tokens to every edit. |
| `claude-security` | [Claude Security](https://code.claude.com/docs/en/claude-security), Anthropic's official one: multi-agent scan of the repo or the branch, verifies each finding and proposes patches. Used with `/claude-security`. | Python 3.9+ and a paid plan; a whole repo spends a lot of tokens. |
| `trailofbits` | [trailofbits/skills](https://github.com/trailofbits/skills): installs `static-analysis` (Semgrep and CodeQL) and `insecure-defaults`. The rest is picked with `/plugin`. | CC BY-SA 4.0 license. `fp-check` is not on by default: its hook runs a prompt every time Claude finishes. |
| `mobile-mcp` | [mobile-mcp](https://github.com/mobile-next/mobile-mcp): controls iOS simulators and Android emulators (pinned version, telemetry off). | Xcode or the Android SDK with an emulator running. |
| `dev-browser` | [dev-browser](https://github.com/SawyerHood/dev-browser): Claude opens an isolated Chrome and checks its own work (headless MCP). | macOS or Linux; don't connect it to your signed-in Chrome. |
| `vercel` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills): React/Next best practices and deployment on Vercel. | Interactive installer (`npx skills add`). |

Claude Code commands that are built in and worth using (`/batch`, `/loop`, `/run-skill-generator`, `/fewer-permission-prompts`, `/skill-doctor`…): see [`docs/comandos.md`](docs/comandos.md).

CI runs [agnix](https://github.com/agent-sh/agnix) on the repo to validate `CLAUDE.md`, skills and agents; locally: `npx agnix . --target claude-code`.

For the claude.ai chat: see `claude-ai.md`.

## License

[MIT](LICENSE)
