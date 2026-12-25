# Verify before saying "done"

"Done" means checked, not written.

## Checklist

1. **Lint** of the repo (whatever script it has).
2. **Types**.
3. **Tests**. A bug is fixed with a test that fails first.
4. **Build**.
5. **UI**: open the page locally and look at it. Compiling is not enough.

## Rules

- Use the repo's own scripts, not made-up commands.
- If something couldn't be verified (no tests, no environment, a missing credential), say so clearly in the reply. Never silently assume it's fine.
- Tests are never deleted or weakened to make CI pass.
- Failures are reported with their real output, without softening.
- Long or noisy checks go to a subagent that returns only the result.
- Once verified, say it plainly: «hecho y verificado».

It fits as the last part of [`flujo-plan-implementar-auditar.md`](flujo-plan-implementar-auditar.md).
