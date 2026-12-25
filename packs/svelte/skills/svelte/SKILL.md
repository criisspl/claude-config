---
name: svelte
description: Use when writing or reviewing Svelte components or reactive state in a project that uses Svelte 5 (with Vite, not necessarily SvelteKit).
---

# Svelte 5 (runes)

New code always uses Svelte 5 syntax. Runes (`$` prefix) are part of the language: they aren't imported, aren't values and are only valid in certain positions. They work in `.svelte` and in `.svelte.js` / `.svelte.ts`.

## Typical LLM mistakes (Svelte 4)

| No | Yes |
|---|---|
| reactive `let n = 0` | `let n = $state(0)` |
| `$: doble = n * 2` | `let doble = $derived(n * 2)` |
| `$: { effect }` | `$effect(() => { ... })` |
| `export let name` | `let { name } = $props()` |
| `on:click={f}`, `on:click\|preventDefault` | `onclick={f}`, and `e.preventDefault()` inside |
| `createEventDispatcher` | callback prop: `let { onsave } = $props()` |
| `<slot />`, `<slot name="x">`, `let:` | `{@render children?.()}`, snippets with parameters |
| `new App({ target })`, `$set`, `$destroy`, `$on` | `mount(App, { target, props })`, `unmount(app)` |
| `beforeUpdate` / `afterUpdate` | `$effect.pre` / `$effect` (not allowed in runes mode) |
| `<svelte:component this={C}>` | `<C />` (a capitalized variable is already dynamic) |

## State and derived values

```svelte
<script lang="ts">
  let items = $state<Item[]>([]);          // deep proxy: items.push(x) reacts
  let total = $derived(items.length);
  let expensive = $derived.by(() => items.filter((i) => i.price > 100));
</script>
```

- `$state` on arrays and plain objects is deeply reactive; class instances aren't proxied (use `$state` fields in the class).
- Destructuring a `$state` reads the values once: you lose reactivity.
- `$state.raw` for large data that is only reassigned; `$state.snapshot(x)` to pass a non-proxied copy to libraries or `structuredClone`.
- `$derived` must be free of side effects. Derived values can be temporarily reassigned (optimistic UI) if they aren't `const`.

## `$effect`: last resort

For stepping outside Svelte: canvas, third-party libraries, network, analytics. Runs only in the browser. It tracks what is read **synchronously** (not after an `await` or in a `setTimeout`) and only reacts to reassignments, not to internal mutations of an object. Return the cleanup:

```ts
$effect(() => {
  const id = setInterval(tick, ms);
  return () => clearInterval(id);
});
```

Don't sync state with effects: use `$derived`, or an event handler.

## Props, `$bindable`, events, snippets

```svelte
<script lang="ts">
  import type { Snippet } from 'svelte';
  interface Props {
    title: string;
    open?: boolean;
    onclose?: () => void;
    children?: Snippet;
    row?: Snippet<[Item]>;
  }
  let { title, open = $bindable(false), onclose, children, row }: Props = $props();
</script>

<button onclick={() => onclose?.()}>{title}</button>
{@render children?.()}
{#snippet empty()}<p>No data</p>{/snippet}
```

- A child must not mutate its props; if parent and child share a value, `$bindable()` and `bind:open` in the parent. Use it sparingly. If a `$bindable` has a fallback, a parent using `bind:` must pass a value other than `undefined`.
- Content inside the component's tags = implicit `children` snippet (don't also declare a `children` prop). Snippets declared inside are implicit props too.
- Event attributes are case-sensitive (`onclick`, not `onClick`) and accept the `{onclick}` shorthand and spread. For `preventDefault` on passive touch events use `on` from `svelte/events`.
- `$props.id()` (5.20+) gives a unique id per instance for `for`/`aria-labelledby`.

## Shared state in `.svelte.ts`

You can't export a `$state` that is reassigned directly (importers wouldn't see the change). Export an object and mutate its properties, or use getters/setters:

```ts
// cart.svelte.ts
export const cart = $state({ items: [] as Item[] });
// or
let n = $state(0);
export const counter = { get n() { return n; }, inc() { n++; } };
```

## TypeScript and mounting

- `<script lang="ts">`; only type-only features work (no `enum`, no parameter properties in constructors). With Vite: `vitePreprocess`. `tsconfig`: `verbatimModuleSyntax` and `isolatedModules` set to `true`.
- Useful types: `Component<Props>`, `ComponentProps<typeof X>`, `Snippet<[T]>`; when wrapping HTML elements, extend `HTMLButtonAttributes` etc. from `svelte/elements`.
- Mounting: `mount(App, { target: document.getElementById('app')!, props })`. `mount` doesn't run effects immediately; in tests call `flushSync()` right after. `unmount(app, { outro: true })` is asynchronous since 5.13.

## Verify

- `npx svelte-check` (Svelte types and warnings) besides `tsc` and the project's linter.
- The project's tests and build; for UI changes, open the screen locally.
- Look for leftover old syntax: `grep -rnE "export let|\$:|on:[a-z]+=|<slot|createEventDispatcher|new [A-Z][A-Za-z]*\(\{ *target" src`.

## Sources

- https://svelte.dev/docs/svelte/what-are-runes
- https://svelte.dev/docs/svelte/$state
- https://svelte.dev/docs/svelte/$derived
- https://svelte.dev/docs/svelte/$effect
- https://svelte.dev/docs/svelte/$props
- https://svelte.dev/docs/svelte/$bindable
- https://svelte.dev/docs/svelte/snippet
- https://svelte.dev/docs/svelte/basic-markup
- https://svelte.dev/docs/svelte/imperative-component-api
- https://svelte.dev/docs/svelte/typescript
- https://svelte.dev/docs/svelte/v5-migration-guide
