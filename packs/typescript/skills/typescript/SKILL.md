---
name: typescript
description: Use when writing or reviewing TypeScript code or tsconfig in a project that uses TypeScript (5.x–6), especially with strict mode, verbatimModuleSyntax or allowImportingTsExtensions.
---

# TypeScript

## Conventions
- `strict: true`. No `any`: use `unknown` at the edges (JSON, `catch`, responses) and narrow it before using it.
- Domain types live in one place (e.g. `types.ts`); don't redeclare them per file.
- `satisfies` validates without widening the type; an annotation does widen.
- Prefer discriminated unions and exhaustive `switch` over optional flags.

## Typical LLM mistakes
- Importing types as values. With `verbatimModuleSyntax` every import without `type` is kept as is in the output, so a type without `type` errors.
- Forgetting the extension in relative imports when the project uses `allowImportingTsExtensions` (`./foo.ts`).
- Silencing errors with `as any`, `as unknown as X` or `@ts-ignore` instead of fixing the type.
- Annotating a configuration table and losing the literals (see `satisfies`).
- `catch (e)` and using `e.message` without checking: `e` is `unknown` (with `useUnknownInCatchVariables`, included in `strict`).

## Patterns

Type-only imports (either form):
```ts
import type { Garment } from "./types.ts";
import { calculate, type Result } from "./calculation.ts";
```
With `import { type X } from "m"` the import of `m` stays as a side effect; if you don't want it, use `import type`.

`satisfies`:
```ts
const palette = {
  red: [255, 0, 0],
  green: "#00ff00",
} satisfies Record<string, string | [number, number, number]>;
palette.green.toUpperCase(); // still a string
```

Narrowing `unknown`:
```ts
function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
```

Exhaustiveness:
```ts
function f(x: "a" | "b") {
  switch (x) {
    case "a": return 1;
    case "b": return 2;
    default: { const _: never = x; return _; }
  }
}
```

## tsconfig
- `allowImportingTsExtensions` can only be used together with `noEmit` or `emitDeclarationOnly` (the emitted JS can't carry `.ts` imports). That is the usual case if the bundler (Vite) compiles.
- `verbatimModuleSyntax` and `noEmit` coexist: the typecheck still requires `type` where needed.

## Verify
```sh
npx tsc --noEmit        # or the repo's `typecheck` script
npm run lint            # typescript-eslint, if present
```
If the repo has `typecheck` in `package.json`, use that one.

## Sources
- https://www.typescriptlang.org/tsconfig/verbatimModuleSyntax.html
- https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html (`satisfies`)
- https://www.typescriptlang.org/tsconfig/
