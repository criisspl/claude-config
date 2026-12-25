---
name: tailwind
description: Use when writing or reviewing Tailwind CSS classes, theme config or build setup in a project that uses Tailwind CSS 4.
---

# Tailwind CSS 4

Supports Safari 16.4+, Chrome 111+, Firefox 128+. For older browsers you have to stay on 3.4.

## CSS-first configuration

```css
@import "tailwindcss";

@theme {
  --color-brand: oklch(0.62 0.19 259);
  --font-display: "Satoshi", sans-serif;
  --breakpoint-3xl: 120rem;
}
```

- A single `@import "tailwindcss";` replaces `@tailwind base/components/utilities`.
- The theme is defined with `@theme` and generates CSS variables (`var(--color-brand)`) and utilities (`bg-brand`). Don't use `theme()` or `resolveConfig`; use the variables.
- There is no `tailwind.config.js` by default and it isn't auto-detected. If an old one is needed: `@config "../tailwind.config.js";`. `corePlugins`, `safelist` and `separator` don't exist; to safelist use `@source inline()`.
- Prefix: `@import "tailwindcss" prefix(tw);` and classes `tw:flex tw:hover:bg-red-600`.

## Installation

Vite (recommended):

```ts
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({ plugins: [tailwindcss()] });
```

PostCSS: `@tailwindcss/postcss` plugin in `postcss.config.mjs`; `postcss-import` and `autoprefixer` are no longer needed. CLI: `@tailwindcss/cli`.

## Classes that changed since v3

| v3 | v4 |
|---|---|
| `shadow-sm` / `shadow` | `shadow-xs` / `shadow-sm` |
| `blur-sm` / `blur` | `blur-xs` / `blur-sm` |
| `rounded-sm` / `rounded` | `rounded-xs` / `rounded-sm` |
| `drop-shadow-sm` / `drop-shadow` | `drop-shadow-xs` / `drop-shadow-sm` |
| `outline-none` | `outline-hidden` |
| `ring` (3px) | `ring-3` |
| `bg-opacity-50` | `bg-black/50` |
| `flex-shrink-0` / `flex-grow` | `shrink-0` / `grow` |
| `overflow-ellipsis` | `text-ellipsis` |
| `!flex` | `flex!` |
| `bg-[--marca]` | `bg-(--marca)` |

- Stacked variants apply left to right: `*:first:pt-0` (previously `first:*:pt-0`).

## Changed defaults

- Border color (`border`, `divide`) = `currentColor`, no longer `gray-200`: always set the color (`border border-gray-200`).
- `ring` defaults to 1px and `currentColor`.
- The placeholder uses the text color at 50%.
- `hover:` only applies if the device supports hover; for the old behavior: `@custom-variant hover (&:hover);`.

## Custom utilities and variants

```css
@utility tab-4 {
  tab-size: 4;
}
```

Use `@utility` instead of classes in `@layer utilities`/`@layer components`; that way they work with variants (`hover:tab-4`).

## Good practices

- Full class names in the code; don't build dynamic names (`bg-${color}-500`), they aren't detected. Map to literal classes.
- Extract components (React, Svelte...) rather than `@apply`.
- Use theme tokens, not repeated arbitrary values (`w-[137px]`).

## Accessibility

- Don't remove focus: replace `outline-none` with `outline-hidden` and add a visible `focus-visible:` (`focus-visible:outline-2`).
- Check text contrast on theme backgrounds, in dark mode too (`dark:`).
- `sr-only` for screen-reader-only text; `motion-reduce:` for animations.

## Verify

```bash
npx @tailwindcss/upgrade   # migrate from v3, on a new branch (Node 20+)
npm run build
```

Open the page in the browser and check the classes come out: a non-existent class fails silently.

## Sources

- https://tailwindcss.com/docs/upgrade-guide
- https://tailwindcss.com/docs/installation/using-vite
