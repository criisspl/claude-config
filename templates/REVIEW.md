# REVIEW.md

What `/code-review` should look at in this repo, besides bugs and `CLAUDE.md`. Adapt each point to the project and delete what doesn't apply.

## Important

- Loading, empty and error states in everything that fetches data: no screen is left blank or with an endless spinner.
- Accessibility: interactive elements reachable by keyboard, `alt` on meaningful images, `label` on form fields and enough contrast.
- Visible text translated with the project's i18n system, no loose strings in the JSX.
- No secrets, tokens or internal URLs in client code.
- Effects with cleanup (listeners, timers, subscriptions) and no missing dependencies.

## Don't flag

- Style and formatting: the linter and prettier handle it.
- Naming or small refactors: that's for `/simplify`.
