---
name: zod
description: Use when writing or reviewing schema validation in a project that uses Zod 4, or when migrating Zod 3 code; use for any parsing of external input (requests, JSON, API responses).
---

# Zod 4

## Conventions
- `import * as z from "zod"`.
- The type comes from the schema: `type Persona = z.infer<typeof Persona>`. For input vs. output (coerce, transform, default): `z.input<typeof S>` / `z.output<typeof S>`.
- All external data goes through `safeParse`; check `success` and handle `error.issues`.
- By default `z.object` drops unknown keys. To reject them: `z.strictObject`; to keep them: `z.looseObject`.

## Zod 3 to 4 changes (typical LLM mistakes)
| Zod 3 (avoid) | Zod 4 |
|---|---|
| `z.string().email()`, `.uuid()`, `.url()` | `z.email()`, `z.uuid()`, `z.url()` |
| `z.string().datetime()` | `z.iso.datetime()` |
| `{ message: "..." }` | `{ error: "..." }` |
| `invalid_type_error`, `required_error` | `error` as a function (`iss.input === undefined` for "missing") |
| `errorMap` | `error` |
| `z.record(value)` | `z.record(key, value)`; optional keys: `z.partialRecord` |
| `z.nativeEnum(E)` | `z.enum(E)` |
| `.strict()` / `.passthrough()` | `z.strictObject()` / `z.looseObject()` |
| `err.format()`, `err.flatten()` | `z.treeifyError(err)` |
| `err.errors` | `err.issues` |
| `.default(x)` parsed `x` | `.default(x)` must be of the output type; `.prefault(x)` gives the old behavior |
| `z.function().args().returns()` | `z.function({ input, output })` |

`z.uuid()` is strict (RFC 9562); for the lax 8-4-4-4-12 pattern there is `z.guid()`.

## Patterns
```ts
import * as z from "zod";

const User = z.object({
  email: z.email({ error: "Invalid email" }),
  age: z.int().min(0),
  web: z.url().optional(),
});
type User = z.infer<typeof User>;

const r = User.safeParse(JSON.parse(text));
if (!r.success) {
  console.error(r.error.issues); // [{ code, path, message }]
  return;
}
const user = r.data;
```

Custom error:
```ts
z.string().min(5, { error: "At least 5 characters" });
z.string({ error: (iss) => (iss.input === undefined ? "Required" : "Must be text") });
```

Discriminated union:
```ts
const Res = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok"), data: z.string() }),
  z.object({ status: z.literal("error"), error: z.string() }),
]);
```

Coercion (query strings, forms): `z.coerce.number()`. Note: its input type is `unknown`.

Refinements: `.refine(fn, { error })` or `.superRefine`. The functions must not throw; if async, `parseAsync`.

`z.number()` doesn't accept `NaN` or `Infinity`; `z.int()` is a safe integer.

## Verify
```sh
npx tsc --noEmit
npm test
```
A new schema gets a test with one valid case and at least one invalid per rule.

## Sources
- https://zod.dev/v4/changelog
- https://zod.dev/api
