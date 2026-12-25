---
name: vitest
description: Use when writing, fixing or reviewing tests in a project that uses Vitest (3–5), including mocks, fake timers and migration from Jest.
---

# Vitest

## Conventions
- `import { describe, it, expect, vi } from "vitest"` (unless `globals: true`).
- One test, one behavior; a name that says what is expected.
- Bug: first the failing test. Never delete or weaken tests to pass CI.
- If the repo already uses `node:assert/strict`, follow that style: it also works with Vitest.
- Precise assertions: `toEqual` (structure), `toMatchObject` (subset), `toThrow("msg")`, `toHaveBeenCalledWith(...)`.

## Typical LLM mistakes
- Using `jest.fn()`, `jest.mock()`, `jest.useFakeTimers()`: here it is `vi.*`.
- Referencing outer variables inside the `vi.mock` factory: the call is hoisted above the imports and fails. Use `vi.hoisted`.
- `vi.mock` only affects `import`, not `require()`.
- Mocking a function that another one in the same module calls internally: the mock only applies to external access.
- Leaving fake timers, globals or env stubs between tests.
- `vi.advanceTimersByTime` doesn't resolve async timers: use `vi.advanceTimersByTimeAsync`.

## Patterns

Partial module mock:
```ts
vi.mock("./api.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api.ts")>()),
  request: vi.fn(),
}));
```

Variables in the factory:
```ts
const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("./api.ts", () => ({ request }));
```

Fake timers:
```ts
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("retries after 1000 ms", () => {
  const fn = vi.fn();
  setTimeout(fn, 1000);
  vi.advanceTimersByTime(1000);
  expect(fn).toHaveBeenCalledOnce();
});
```
`vi.useFakeTimers` also fakes `Date`; `vi.setSystemTime(...)` sets the time (it isn't reset on its own).

Globals and environment:
```ts
vi.stubGlobal("fetch", vi.fn());
vi.stubEnv("MODE", "test");
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
```
There are also the `unstubGlobals` and `unstubEnvs` config options.

Spy: `const s = vi.spyOn(obj, "metodo").mockReturnValue(1);` and `vi.restoreAllMocks()` to give back the original.

## Verify
```sh
npx vitest run                 # single run, no watch
npx vitest run path/file.test.ts
npx vitest run --coverage      # if there is a coverage threshold
```
Use the repo's `test` script if it exists.

## Sources
- https://vitest.dev/api/vi.html
- https://vitest.dev/guide/mocking.html
