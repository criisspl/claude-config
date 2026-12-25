---
name: react
description: Use when writing or reviewing React components, hooks, forms or effects in a project that uses React 19.
---

# React 19

## Typical LLM mistakes (old APIs)

- `forwardRef`: in React 19 `ref` is just another prop. Use `function Input({ ref, ...props })`.
- `<Ctx.Provider value>`: now `<Ctx value>`.
- `useFormState` (renamed): it is `useActionState` from `react`. `useFormStatus` is still in `react-dom`.
- `useEffect` + `fetch` + `useState` for everything, `useMemo`/`useCallback` everywhere, index as `key`.
- Ref callbacks with implicit return: `ref={el => (x = el)}` breaks in TS; use `{ x = el }`. They can return a cleanup function.
- `react-helmet` libraries for a simple `<title>`: React 19 hoists `<title>`, `<meta>` and `<link>` from any component.

## Forms and Actions

```tsx
import { useActionState } from 'react';

async function save(prev: { error: string | null }, formData: FormData) {
  const name = String(formData.get('name') ?? '');
  if (!name) return { error: 'Name is required' };
  await api.save(name);
  return { error: null };
}

function NameForm() {
  const [state, action, pending] = useActionState(save, { error: null });
  return (
    <form action={action}>
      <input name="name" />
      <button disabled={pending}>Save</button>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  );
}
```

- The action receives `(prevState, formData)`. Expected errors are returned; if it throws, the Error Boundary kicks in.
- If you call `action` by hand (outside `<form action>`), wrap it in `startTransition`.
- `useFormStatus()` (from `react-dom`) reads `pending` of the parent `<form>` from a child, without prop drilling.
- `useOptimistic(value)` shows the expected result while the action is in progress and returns to the real one when it ends:

```tsx
const [optimisticItems, addOptimistic] = useOptimistic(items);
// inside the action: addOptimistic(newItem); await api.create(newItem);
```

## `use`

- `use(promise)` suspends until it resolves; `use(Context)` reads context and, unlike a hook, can go after an `if`/early return.
- Don't create the promise during the render of the same component: pass it from a parent/framework/Suspense-compatible cache. Wrap in `<Suspense>` and an Error Boundary.

## Effects: "You Might Not Need an Effect"

Ask: does this run because the user did something (→ event handler) or because the component was shown (→ effect)?

- Derived data: compute it during render, not `useEffect(() => setX(...))`.
- Reset state when a prop changes: `<Profile key={userId} />`.
- Logic shared between handlers: a function, not an effect.
- External stores (`navigator.onLine`): `useSyncExternalStore`.
- If you fetch in an effect, ignore stale responses:

```tsx
useEffect(() => {
  let ignore = false;
  search(q).then(r => { if (!ignore) setResults(r); });
  return () => { ignore = true; };
}, [q]);
```

## Memoization and React Compiler

- The compiler (`babel-plugin-react-compiler`, via `@vitejs/plugin-react` in `babel.plugins`) memoizes on its own. With it on, don't write `useMemo`/`useCallback`/`React.memo` in new code; existing ones can stay.
- Without the compiler, memoize only after measuring. Keep `useMemo` if you need a specific stable identity (an effect dependency, for example).
- The compiler requires following the Rules of React: pure render, no mutating props/state.

## Keys and lists

- `key` = stable id of the data. Index only in static lists that are never reordered or filtered.
- Never `Math.random()` or `crypto.randomUUID()` during render as a key.

## Accessibility

- Native elements (`<button>`, `<a>`, `<label htmlFor>`) before `div` with `onClick`.
- Form errors with `role="alert"` or `aria-live`; associate messages with `aria-describedby`.
- Manage focus when opening/closing dialogs (native `<dialog>` when possible).

## Verify

```bash
npm run lint        # with eslint-plugin-react-hooks
npx tsc --noEmit
npm test
npm run build
```

If you use the compiler, check the lint warnings about components it can't optimize.

## Sources

- https://react.dev/blog/2024/12/05/react-19
- https://react.dev/reference/react/useActionState
- https://react.dev/learn/you-might-not-need-an-effect
- https://react.dev/learn/react-compiler
