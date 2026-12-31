# API

## Adding a data function

Every household query in `apps/api` lives in `apps/api/src/data/`, one module
per table or feature. A handle carries the household, so a function never takes an `orgId`.

1. Add the function to the module it belongs to, or create `src/data/<name>.ts`. Take
   an `OrgDb` first, or an `OrgTx` if it must run inside a transaction.
2. Open the handle with `openOrgDb` and filter with a helper from
   `src/data/scope.ts`. If none fits, add one there.
3. Call it from a service with `withOrgDb(ctx)`, or inside
   `withOrgTx(ctx, async (o) => ...)` when several writes must succeed or fail
   together. Pass that same `o` to every call in the block.
4. Test it against Postgres with two households seeded
   (`src/__tests__/data.ts`), and check that only the caller's rows come back or
   change.

```ts
export const findTag = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec.select().from(tags).where(tagInOrg(orgId, id));
  return rows.at(0) ?? null;
};
```

This needs no config change. The package exports and lint keep database access
inside the data modules, and an inline disable comment has no effect.
Only code that writes system tables uses `systemDb`; the files allowed to are
listed in `eslint.config.js`.
