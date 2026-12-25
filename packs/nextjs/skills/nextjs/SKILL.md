---
name: nextjs
description: Use when writing or reviewing code in a project that uses Next.js 16 with the App Router.
---

# Next.js 16 (App Router)

## First: read the local docs

Next.js ships the docs of the installed version in `node_modules/next/dist/docs/` (16.2+) and generates a block in `AGENTS.md` that says: "This version has breaking changes... Read the relevant guide in `node_modules/next/dist/docs/` before writing any code". Do that before touching Next code. If it doesn't exist (16.1 or lower), use nextjs.org/docs.

## Typical LLM mistakes (old APIs)

- Synchronous `params`/`searchParams`. In 16 synchronous access is removed: they are `Promise`s.
- `middleware.ts` / `export function middleware`. Now `proxy.ts` / `proxy` (Node.js runtime, not configurable; `edge` isn't allowed in `proxy`).
- `revalidateTag('x')` with one argument: deprecated and a TS error. Now `revalidateTag('x', 'max')`.
- `unstable_cacheLife` / `unstable_cacheTag`: they are now `cacheLife` / `cacheTag` from `next/cache`.
- `next lint` (removed), `experimental.turbopack`, `experimental.dynamicIO`/`useCache`, `serverRuntimeConfig`/`publicRuntimeConfig`, `next/legacy/image`, `images.domains`, AMP: all gone or deprecated.
- `next dev --turbopack`: Turbopack is the default bundler; the flag is unnecessary.
- Parallel route slots (`@modal`) without `default.tsx`: the build fails.

## Server vs Client Components

Layouts and pages are Server Components. Use `"use client"` only when you need state, handlers (`onClick`), effects or browser APIs, and in the smallest file possible: everything that file imports goes into the client bundle. Server Components passed as `children` to a Client Component remain server ones. Context providers: a Client Component that receives `children`, as low in the tree as possible. Props to a Client Component must be serializable and minimal (don't pass the whole DB record).

## Async APIs and types

```tsx
export default async function Page(props: PageProps<'/blog/[slug]'>) {
  const { slug } = await props.params
  const { q } = await props.searchParams
  const token = (await cookies()).get('t')?.value
}
```

`npx next typegen` generates the global helpers `PageProps`, `LayoutProps` and `RouteContext` (also generated on `next dev`/`next build`). Codemod if old code remains: `npx @next/codemod@canary next-async-request-api .`

## Server Actions / Functions

`"use server"` in the function or at the top of the file. They can be invoked with a direct POST, so in each one:

```ts
'use server'
export async function deletePost(postId: string) {
  const session = await auth()
  if (!session?.user) throw new Error('Unauthorized')
  const id = z.string().uuid().parse(postId) // always validate on the server
  // check the resource belongs to the user (authorization, not just authentication)
  await db.post.delete({ where: { id } })
  revalidatePath('/posts')
}
```

- Don't trust TS types: `FormData`, arguments, params and headers are untrusted input.
- Return only what the UI needs, not DB rows.
- They can't be defined inside a Client Component; import them from a `"use server"` file.
- `redirect()` throws: put it at the end and not inside `try/catch`.
- After mutating: `updateTag(tag)` (read-your-writes, Server Actions only), `revalidateTag(tag, 'max')` (stale-while-revalidate), `revalidatePath(path)` or `refresh()` (refreshes the router, doesn't revalidate tagged data).

## Route Handlers (`app/api/*/route.ts`)

```ts
export async function GET(req: NextRequest, ctx: RouteContext<'/api/users/[id]'>) {
  const { id } = await ctx.params
  return Response.json({ id })
}
```

Export functions named after HTTP methods. `GET`s are dynamic by default (since 15). Validate `await req.json()` / `formData()` and authenticate just like in an Action: `route.ts` and `proxy.ts` have a lot of power, audit them with extra care.

## `proxy.ts`

At the root (or in `src/`), next to `app`. Exports `proxy` (or default) and `config.matcher`; without `matcher` it runs on every request, static ones included. Migration: `npx @next/codemod@canary middleware-to-proxy .`. It isn't the only access control: Server Functions are POSTs to the route where they are used, and a `matcher` that excludes that route leaves them without proxy.

## Caching (only what the docs confirm)

Cache Components is opt-in: `cacheComponents: true` in `next.config.ts` (replaces `experimental.ppr`/`dynamicIO`/`useCache`; enabling it may cause build errors from uncached data outside `<Suspense>`; don't enable it "just because").

```ts
import { cacheLife, cacheTag } from 'next/cache'
export async function getProducts() {
  'use cache'
  cacheLife('hours')
  cacheTag('products')
  return db.products.findMany()
}
```

- `"use cache"` in functions, components or at the top of a file; they must be `async`. Arguments and return value serializable (no class instances).
- Set an explicit `cacheLife` in each scope; without it the `default` profile applies.
- Inside `use cache` you can't read `cookies()`, `headers()` or `searchParams`: read them outside and pass the value as an argument.
- `children` and other JSX props pass "through" a cached component if you don't read them inside.
- Without `cacheComponents`, caching behaves the classic way (segment `revalidate`, etc.): check the local docs before assuming anything.

## Environment variables and server

Only `NEXT_PUBLIC_*` is included in the client bundle (and fixed at build time). To read a variable at runtime instead of at build time: `await connection()` before `process.env`. Code with secrets: `import 'server-only'` and a data access layer that returns minimal DTOs.

## Verify

- `npx next typegen` and then `tsc --noEmit` (route types).
- `next build` (fails on parallel routes without `default`, cache errors, etc.). `next build` no longer runs lint: run ESLint/Biome separately.
- `next dev` and open the affected page; with `next dev` the `AGENTS.md` block stays up to date.

## Sources

- https://nextjs.org/docs/app/guides/upgrading/version-16
- https://nextjs.org/docs/app/guides/ai-agents
- https://nextjs.org/docs/app/getting-started/server-and-client-components
- https://nextjs.org/docs/app/getting-started/mutating-data
- https://nextjs.org/docs/app/guides/data-security
- https://nextjs.org/docs/app/api-reference/file-conventions/route
- https://nextjs.org/docs/app/api-reference/file-conventions/proxy
- https://nextjs.org/docs/app/api-reference/directives/use-cache
