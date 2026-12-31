# Database

## Household foreign keys

Lint checks these over `drizzle/*.sql` (`scripts/check-fk-contracts.js`). When
the parent and child tables both carry `org_id`:

- Reference it by both columns: `(parent_id, org_id) -> parent(id, org_id)`.
- Name the column in the delete action: `ON DELETE SET NULL (parent_id)`.
- Give the parent `UNIQUE (id, org_id)`.

The script lists older constraints that break these rules. That list only
shrinks. `sql-only-constraints.test.ts` pins the foreign keys that Drizzle can't
declare.
