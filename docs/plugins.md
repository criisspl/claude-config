# Plugins

An additional route to `install.sh`: install parts of this config as Claude Code plugins, with one command and without cloning the repo. `install.sh` and `settings.json` keep working the same.

## Use

```bash
claude plugin marketplace add criisspl/claude-config   # or inside Claude Code: /plugin marketplace add criisspl/claude-config
claude plugin install guards@criisspl
claude plugin install flow@criisspl
```

## What each plugin brings

| Plugin | Contents |
| --- | --- |
| `guards` | Hooks: `git-safety`, `rm-safety`, `no-secret-leak`, `protect-config`, `read-guard`, `stop-guard`, `ctx-guard`, `compact-reinject`, `opus-watch`, `permission-readonly`, `worktree-link`, `gh-account-check`, `memory-lint`, `cost-log`. Same events and matchers as `settings.json` |
| `flow` | The agents in `agents/` and the skills in `skills/` |

`herdr-app` is not part of Claude Code and is not a plugin. Neither are the hooks that depend on external tools (`rtk`, `codegraph`) or the herdr ones.

## How it is put together

- `.claude-plugin/marketplace.json` declares the `criisspl` marketplace and points to `plugins/guards` and `plugins/flow`.
- Those folders duplicate nothing: they are symlinks to `hooks/*.sh`, `agents/` and `skills/`. The only thing of their own is `plugins/guards/hooks/hooks.json`, which uses `${CLAUDE_PLUGIN_ROOT}` in its paths.
- If you change the hooks in `settings.json`, mirror the change in `plugins/guards/hooks/hooks.json`.

## Things to keep in mind

- Don't install `guards` if you already have the hooks through `install.sh`: they would run twice. Pick one route.
- Plugins don't install `CLAUDE.md`, permissions or `settings.json`; that is still `install.sh`'s job.
- A plugin's skills and agents carry the plugin prefix (`flow:grill-me`).
- To check the manifest: `claude plugin validate .`
