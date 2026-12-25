---
name: cloudflare-workers
description: Use when writing or reviewing Worker code or wrangler configuration in a project that uses Cloudflare Workers (wrangler 4).
---

# Cloudflare Workers (wrangler 4)

## Config (`wrangler.jsonc`)
- `name`, `main` and `compatibility_date` (`yyyy-mm-dd` format). Pin the date on purpose; changing it changes the runtime.
- `vars` is visible text: nothing sensitive. `vars` are not inherited by named environments.
- `observability.enabled` to have persisted logs.

```jsonc
{
  "name": "my-worker",
  "main": "worker/index.ts",
  "compatibility_date": "2026-10-01",
  "assets": { "directory": "./dist", "binding": "ASSETS", "run_worker_first": ["/api/*"] },
  "ratelimits": [{ "name": "LIMITER", "namespace_id": "1001", "simple": { "limit": 20, "period": 60 } }]
}
```

## Secrets
- Production: `wrangler secret put NAME` (deploys immediately; with gradual deployments, `wrangler versions secret put`).
- Local: `.dev.vars` next to the config (dotenv). Use `.dev.vars` or `.env`, not both. Add `.dev.vars*` and `.env*` to `.gitignore`.
- Never in `vars`, in the code or in the repo.
- Read them from `env.NAME` (or `import { env } from 'cloudflare:workers'`).

## Types
- `wrangler types` generates `worker-configuration.d.ts` (Env + runtime types). Not edited by hand; regenerate after changing the config.
- Add it to `compilerOptions.types` in tsconfig. In CI, `wrangler types --check` works.
- Your own environment types: declaration merging on `Cloudflare.Env`.

## Handler
```ts
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
      const { success } = await env.LIMITER.limit({ key: 'api' }) // stable key, not the IP
      if (!success) return new Response('Too many requests', { status: 429 })
      // validate the body before using it
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
```

## Assets
- By default, if an asset matches, it is served without running the Worker. `run_worker_first` accepts `true` or a list of patterns (`*`, `!` to exclude; max. 100).
- `env.ASSETS.fetch(request)` applies `html_handling` and `not_found_handling` (e.g. `single-page-application`).
- `binding` only matters if there is `main`.

## Rate limiting
- `ratelimits` binding (wrangler 4.36+). `period` can only be 10 or 60; `limit()` takes `{ key }`.
- It is per location and eventually consistent: good for curbing abuse, not for exact counting.
- A shared `namespace_id` shares counters.

## Limits
- CPU per request: 10 ms on Free; on Paid 30 s by default (up to 5 min with `limits.cpu_ms`). Network wait doesn't count.
- Subrequests: 50 (Free) / 10,000 (Paid). Memory: 128 MB per isolate: use streams, don't load huge bodies.

## Typical LLM mistakes
- Putting the API key in `vars` or in the code.
- Using old syntax (`addEventListener('fetch')`) instead of a module with `export default`.
- Writing `Env` by hand instead of `wrangler types`.
- Trusting the body/headers without validating, or forwarding them as is to a third party.
- Forgetting that `run_worker_first` defaults to `false` and the API route never reaches the Worker.
- Limiting by IP.

## Verify
- `wrangler types` and the project's typecheck.
- `wrangler dev` and try the routes (including an invalid input).
- `wrangler deploy --dry-run` before `wrangler deploy`.
- Check that no secret appears in `git diff` or `wrangler.jsonc`.

## Sources
- https://developers.cloudflare.com/workers/wrangler/configuration/
- https://developers.cloudflare.com/workers/configuration/secrets/
- https://developers.cloudflare.com/workers/languages/typescript/
- https://developers.cloudflare.com/workers/static-assets/binding/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- https://developers.cloudflare.com/workers/platform/limits/
