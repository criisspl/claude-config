---
name: supabase
description: Use when writing or reviewing database, auth or client code in a project that uses Supabase (supabase-js v2).
---

# Supabase (supabase-js v2)

## Keys
- `sb_publishable_...` (formerly `anon`, JWT): public, goes in the client.
- `sb_secret_...` (formerly `service_role`, JWT): bypasses RLS. Server only (Edge Function, Worker, backend). Never in the bundle, `VITE_*`/`NEXT_PUBLIC_*`, or in the repo.
- If the project still uses `anon`/`service_role`, same rules; don't migrate the keys unless asked.
- A client with the secret key ignores RLS: if a request carries a user's token, RLS does apply.

## RLS
- Enable it on every table in an exposed schema. Without RLS, any role with a grant reads and writes.
- Policies don't remove grants: revoke from `anon`/`authenticated` whatever isn't needed.
- One policy per operation, always with `to authenticated` (or the relevant role). An `update` also needs a `select` policy.
- `auth.uid()` is `null` without a session: also check `is not null`.
- Index the columns the policies filter on.
- Views: `with (security_invoker = true)` (Postgres 15+), or they bypass RLS.

```sql
alter table public.garments enable row level security;

create policy "garments_select_own" on public.garments
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "garments_insert_own" on public.garments
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
```

## Migrations and types
- `supabase migration new <name>` creates `supabase/migrations/<timestamp>_<name>.sql`. Each change, a new file.
- Never edit an applied migration: create another one that fixes it.
- Local: `supabase db reset` rebuilds from the migrations and `seed.sql`. Remote: `supabase db push`.
- Types: `supabase gen types typescript --local > database.types.ts` (or `--project-id <ref>`). Don't write them by hand.

```ts
import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
const supabase = createClient<Database>(url, publishableKey)
```

## Magic link auth
```ts
const { error } = await supabase.auth.signInWithOtp({
  email,
  options: { emailRedirectTo: 'https://myapp.com/', shouldCreateUser: false },
})
```
- `signInWithOtp` sends a magic link by default. It expires in 1 h and can be requested at most once a minute.
- `emailRedirectTo` must be in the project's redirect URL list (Site URL + additional ones).
- With PKCE, the email template points to an endpoint that calls `verifyOtp` with `token_hash` and `type: 'email'`.

## Typical LLM mistakes
- Using `data` without looking at `error`: supabase-js doesn't throw, it returns `{ data, error }`.
- Creating a table without RLS "to try it out" and leaving it that way.
- Using the secret key in the client because "it works that way".
- Writing policies with `auth.uid()` without `select` (slower: evaluated per row).
- Editing an old migration instead of creating a new one.
- Making up types by hand instead of regenerating them.

## Verify
- `supabase db lint --local` (use `--fail-on error` in CI).
- Security advisors in the dashboard, if the project is linked.
- pgTAP tests with `supabase test db`: an allowed and a denied case per operation and role.
- Check with a normal user that they don't see someone else's rows.

## Sources
- https://supabase.com/docs/guides/api/api-keys
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/local-development/overview
- https://supabase.com/docs/guides/api/rest/generating-types
- https://supabase.com/docs/reference/cli/supabase-db-lint
- https://supabase.com/docs/guides/auth/auth-email-passwordless
