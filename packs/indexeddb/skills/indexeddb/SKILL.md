---
name: indexeddb
description: Use when writing or reviewing client-side storage code in a project that uses IndexedDB (Dexie, idb or the native API).
---

# IndexedDB (Dexie 4, idb or native API)

## Schema and versions
- Each schema change is a new version. A version with `upgrade` that has reached users is not touched.
- In Dexie 3+ you only need to keep the versions with `upgrade` while there are users on earlier versions.
- Dexie only declares indexes in `stores()`; there's no need to list every field.

```ts
db.version(1).stores({ garments: '++id, category' })
db.version(2)
  .stores({ garments: '++id, category, color' })
  .upgrade((tx) =>
    tx.table('garments').toCollection().modify((p) => { p.color ??= 'unset' }),
  )
```
- With the native API or `idb`: `openDB(name, version, { upgrade(db, oldVersion) { ... } })`, migrating by `oldVersion`.
- Changing the format of stored data without a migration breaks the data of people already using the app.

## Transactions
- They auto-commit when no requests are pending. An `await` of something unrelated to IndexedDB (`fetch`, `setTimeout`, WebCrypto) closes them and the next write fails (`TransactionInactiveError`).
- Do the async work before and open the transaction afterwards. If there is no other way, `Dexie.waitFor()`.
- Group related reads and writes in a single transaction (`db.transaction('rw', db.garments, async () => { ... })`).

## Persistence and Safari
- Safari deletes script-writable storage (IndexedDB included) after 7 days of Safari use without interaction with the site. Web apps added to the home screen have their own count and aren't expected to be deleted.
- `navigator.storage.persist()` asks for persistent storage; the browser may say no (`false`) and there's no guarantee. HTTPS only, not in workers.
- So: request it and offer export/import of a backup (and tell the user). Don't sell it as reliable.
- Catch open/write errors (quota full, private mode, closed connection) and show them.

```ts
const persistent = await navigator.storage?.persist?.()
```

## Reactive UI (Dexie)
- `liveQuery(() => db.garments.toArray())` returns an observable that reruns when the data changes, even from another tab.
- Svelte: it is a valid store (`$garments`). React: `useLiveQuery` from `dexie-react-hooks` (starts as `undefined`).
- Inside the querier don't make async calls unrelated to Dexie without `Dexie.waitFor()`.

## Tests
- `fake-indexeddb`: `import 'fake-indexeddb/auto'` (or pass `IDBFactory` to Dexie). New database per test so data isn't carried over.
- Test the migration: create the database at the previous version, insert data, open it with the new one and check the result.

## Typical LLM mistakes
- Editing `version(1)` instead of adding `version(2)`.
- `await fetch()` inside a transaction.
- Assuming the data is permanent.
- Storing sensitive data without thinking about encryption or cloud backup.
- Leaving a `liveQuery` subscription open without cancelling (in plain JS, `unsubscribe()`).

## Verify
- Tests with `fake-indexeddb` (including the migration).
- Open the app locally with data from a previous version and check it migrates.
- Test by hand in Safari if the flow depends on persistence.

## Sources
- https://dexie.org/docs/Version/Version.upgrade()
- https://dexie.org/docs/Tutorial/Design
- https://dexie.org/docs/liveQuery()
- https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist
- https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction
- https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
