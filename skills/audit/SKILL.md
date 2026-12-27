---
name: audit
description: Use when the user asks to audit the security of the current project, covering vulnerable dependencies, risky code and leaked secrets, or to fix findings from the last audit.
disable-model-invocation: true
model: sonnet
---

Security audit of the current project (any project, especially JS/TS frontend). Apply no fix unless told to, except with `fix` (below).

Argument: empty = audit and propose; `fix <id>` or `fix critical` = apply fixes (`arreglar <id>` / `arreglar criticos` mean the same).

## Audit (no argument)

1. Run at the project root: `bash "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills/audit/audit.sh"`. It launches whatever scanners there are (npm/pnpm/yarn audit, osv-scanner, semgrep, gitleaks), writes `.claude/auditoria/ultima.json` (what the Herdr panel draws), appends a line to `historial.jsonl` and makes sure `.claude/auditoria/` is in `.gitignore`.
2. Read `.claude/auditoria/ultima.json`. Never paste secret values: only rule, file and line.
3. If anything in `herramientas` is `no-disponible`, say which and the command to install them, without installing: `brew install osv-scanner`, `brew install semgrep` (or `pipx install semgrep`), `brew install gitleaks`. If there is `error`, say so and which scanner failed.
4. Check each `critica` or `alta` **code** finding by reading the code. It counts only if it is reachable where it runs for users or on shared infrastructure (production, CI workflows, an installed CLI, script or hook), an attacker controls the data and it gives them something they didn't have. If not, don't propose a fix: save it with `bash "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills/audit/audit.sh" --discard <id> "<reason>" <file:line>...` (every place the protection depends on: the check itself and also where it is switched on) and list it under **Discarded**. Skip the ones that already have `descartado`: none of those files has changed since. If you can't tell, keep it and say so. Dependencies and secrets skip this check.
5. Read `ultima.json` again (the counts have changed). For each `critica` or `alta` finding without `descartado`, propose the fix with a concrete diff:
   - dependency: upgrade to `arreglo.version_fija` (`package.json` diff; the lockfile is regenerated with the project's package manager). If it is a major version jump, warn about what may break.
   - code: the minimal change at `fichero:linea` (escape or sanitize the output, remove `eval`, use a safe API).
   - secret: move it to an environment variable (ignored `.env` + `.env.example` without the value), rotate it at the provider and, if it was in the history, clean it up. Rotating is what counts: always say so.

Output format:

**Summary:** critical · high · medium · low, by type and tools used

**Top 5:** severity · title · file:line or package@version · id

**Proposed fixes:** for each critical/high, the diff

**Discarded:** id · reason · file:line (only if there are any)

End by asking which to apply (by id, or `fix critical`).

## Fix (`fix <id>` or `fix critical`)

1. Read `ultima.json`. If the id doesn't exist, say so and stop. `critical` = all those with severity `critica`, except the ones with `descartado`. If the id asked for has `descartado`, say why and ask before touching it.
2. Apply one at a time, minimal change. If it is code with testable logic, first write a failing test and then the fix. Don't rewrite or reformat what doesn't need it.
3. After each fix, run the project's tests (look at `package.json` or `CLAUDE.md`). If they fail, revert that fix and report it; don't move on to the next without saying so.
4. When done, run `audit.sh` again so the chart updates, and say what was resolved and what remains. Don't commit or push.
