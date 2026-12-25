---
name: vite
description: Use when configuring, building or reviewing a project that uses Vite 6-8, including env variables, vite.config.ts and build or preview issues.
---

# Vite 6–8

## Environment variables

- `import.meta.env` brings `MODE`, `BASE_URL`, `PROD`, `DEV`, `SSR`. There is no `process.env` in the client.
- Only the ones starting with `VITE_` reach the client (configurable with `envPrefix`). They are replaced at build time: **they are public**. No API keys or tokens; those go in a backend or serverless function.
- They are always strings: `import.meta.env.VITE_ACTIVO === 'true'`, `Number(...)`.
- Files: `.env`, `.env.local`, `.env.[mode]`, `.env.[mode].local`. The mode-specific one beats the generic one; variables already defined in the shell beat everything. `*.local` goes in `.gitignore`. Restart the dev server after editing them.
- `--mode staging` loads `.env.staging`. Mode and `NODE_ENV` are different things.

Typing in `src/vite-env.d.ts` (no `import`/`export` in the file, or the augmentation stops working):

```ts
/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_URL: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
```

## vite.config.ts

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [],
  server: { port: 5173 },
});
```

- Config in TypeScript; `defineConfig` to get types.
- Prefer `defineConfig(({ mode }) => ...)` if the config depends on the mode; `loadEnv` to read `.env` inside the config.

## Vite 8: changes LLMs don't know about

- Vite 8 uses Rolldown and Oxc instead of Rollup and esbuild; Lightning CSS minifies the CSS.
- `build.rollupOptions` → `build.rolldownOptions`; `worker.rollupOptions` → `worker.rolldownOptions`; `esbuild` → `oxc` (for now they are converted automatically).
- `output.manualChunks` in object form no longer exists; the function form is deprecated.
- The default `build.target` goes up (Chrome/Edge 111, Firefox 114, Safari 16.4).
- Minifying with esbuild comes back with `build.minify: 'esbuild'` after installing `esbuild`.
- If migrating from v6, read the v7 migration guide first. Always check the installed version before writing options.

## Commands

- `vite` dev, `vite build`, `vite preview`. `--host` and `--port` belong to dev and preview, not build.
- `vite preview` serves `dist` to check the build locally. It isn't a production server; run `vite build` first.
- The dev server isn't the same as the build: what works in dev may fail in `build`/`preview` (paths with `base`, dynamic imports, variables). Check with preview before calling anything done.

## Verify

```bash
npm run build
npm run preview   # open in the browser and check
npx tsc --noEmit
```

## Sources

- https://vite.dev/guide/env-and-mode
- https://vite.dev/guide/migration
- https://vite.dev/guide/cli
