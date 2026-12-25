---
name: playwright
description: Use when writing, fixing or reviewing end-to-end tests in a project that uses Playwright Test (@playwright/test), including locators, assertions and flaky-test debugging.
---

# Playwright Test

## Conventions
- Locators by what the user sees, in this order: `getByRole`, `getByLabel`, `getByText`, `getByPlaceholder`, and `getByTestId` as a last resort.
- Locators are evaluated when acting and retry on their own; actions wait for the element to be actionable.
- Web-first assertions: `await expect(locator)...` waits and retries until the timeout.
- Independent tests: each with its own state; shared setup in `beforeEach` or in a setup project.
- No external services: `page.route` to respond with made-up data.

## Typical LLM mistakes
- `page.waitForTimeout(...)`: fixed waits that make the test slow and flaky. Wait for a condition with `expect`.
- `expect(await loc.isVisible()).toBe(true)`: doesn't wait. Use `await expect(loc).toBeVisible()`.
- CSS selectors by class or XPath that break with any DOM change.
- Forgetting `await` before `expect(locator)`/actions.
- Fixing a flaky test with `.first()`/`.nth()`: they hide the problem (skip the strictness check). Better narrow with `filter`.
- A locator matching several elements throws on actions (strict mode): refine it.

## Patterns
```ts
import { test, expect } from "@playwright/test";

test("saves a garment", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add garment" }).click();
  await page.getByLabel("Name").fill("Blue shirt");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Blue shirt")).toBeVisible();
});
```

Narrow with filter:
```ts
const row = page.getByRole("listitem").filter({ hasText: "Blue shirt" });
await row.getByRole("button", { name: "Delete" }).click();
await expect(row).toHaveCount(0);
```

Intercept network:
```ts
await page.route("**/api/analyze", (route) =>
  route.fulfill({ json: { ok: true } }),
);
```

`getByText` accepts a substring, `{ exact: true }` or a regex; `getByRole` accepts `name` as a string or regex.

## Debugging
```sh
npx playwright test --debug
npx playwright test file.spec.ts:9 --debug
npx playwright test --trace on
npx playwright show-report
```
In CI, the trace on the first retry is more useful than video or screenshots.

## Verify
```sh
npx playwright test            # or the repo's `e2e` script
```
If e2e runs against the built app, build first.

## Sources
- https://playwright.dev/docs/best-practices
- https://playwright.dev/docs/locators
