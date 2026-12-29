# Per-project templates

They are copied by hand into the project that needs them; `install.sh` does not install them.

- `templates/rules/tests.md` → `<project>/.claude/rules/tests.md`. A rule with `paths:`: only loaded when reading files that match (here, tests). It is an example rule: change the globs and the text.
- `templates/rgignore` → `<project>/.rgignore`. Keeps `rg` searches out of snapshots, SVG, `coverage/` and minified files. Add whatever is noise in that project.
- `templates/CLAUDE.project.md` → `<project>/CLAUDE.md`.
- `templates/REVIEW.md` → `<project>/REVIEW.md`. What `/code-review` should look at besides bugs and `CLAUDE.md` (it follows the root one and those in folders above the change). `claude-config init` copies it if it does not exist; after that it belongs to the project.
- `templates/git/prepare-commit-msg` → `<project>/.git/hooks/prepare-commit-msg` (or in your `core.hooksPath`). Proposes the message with [commitcat](https://github.com/criisspl/claude-config/tree/main/tools/commitcat) when you run `git commit` without `-m`, outside Claude Code. Install commitcat with `go install github.com/criisspl/claude-config/tools/commitcat@latest`. Without `commitcat` installed, or if it fails, it does nothing.
- `templates/github/senior-pr.yml` → `<repo>/.github/workflows/senior-pr.yml`. PR review with the `senior` agent: when the PR is opened or moved from draft to ready, and when you comment `/senior`. PRs of up to 100 changed lines go to Sonnet, unless they touch CI, hooks, scripts, Claude config, auth, dependencies or the database; the rest, and every `/senior`, go to Opus. Your subscription pays, not the API: run `claude setup-token` once and save the token in each repo with `gh secret set CLAUDE_CODE_OAUTH_TOKEN -R criisspl/<repo>`. Without the secret, the job does nothing. It always reads the instructions from `agents/senior.md` on `main` of `criisspl/claude-config`.
