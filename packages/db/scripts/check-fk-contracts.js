// Tenant FK contracts for org-owned tables (see docs/STANDARDS.md).
// Rules, for FKs whose child table carries org_id and whose parent is org-owned:
// 1. Composite FK only: (parent_id, org_id) -> parent(id, org_id). No parallel
//    single-column FK on parent_id (existence + tenancy in one constraint).
// 2. ON DELETE SET NULL/DEFAULT must name the nullable column(s):
//    `SET NULL (parent_id)` — bare SET NULL would also try to null org_id.
// 3. Every org-owned parent targeted by a composite FK exposes UNIQUE (id, org_id).
// Child tables without org_id are exempt (application-level ownership checks).
// Baseline violations are grandfathered by constraint name; the list only shrinks
// when a migration drops or fixes the constraint.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GRANDFATHERED = new Set([
  'import_batch_rows_review_counterpart_account_id_org_id_accounts_id_org_id_fk',
  'merchant_rules_assignee_id_org_members_id_fk',
  'merchant_rules_category_id_categories_id_fk',
  'transactions_account_id_accounts_id_fk',
  'transactions_category_id_categories_id_fk',
  'transactions_counterpart_account_id_accounts_id_fk',
  'transactions_import_batch_id_org_id_import_batches_id_org_id_fk',
  'transactions_refund_of_transactions_id_fk',
]);

const drizzleDir = process.argv[2]
  ? resolve(process.argv[2])
  : join(dirname(fileURLToPath(import.meta.url)), '../drizzle');
const sql = readdirSync(drizzleDir)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(join(drizzleDir, name), 'utf8'))
  .join('\n');

const orgTables = new Set(
  [
    ...sql.matchAll(
      /CREATE TABLE(?: IF NOT EXISTS)? "(\w+)" \(([\s\S]*?)\n\);/g
    ),
  ]
    .filter(([, , body]) => /"org_id"/.test(body))
    .map(([, table]) => table)
);
orgTables.delete('orgs');
for (const [, table] of sql.matchAll(/DROP TABLE(?: IF EXISTS)? "(\w+)"/g)) {
  orgTables.delete(table);
}

const dropped = new Set(
  [...sql.matchAll(/DROP CONSTRAINT[^"]*"(\w+)"/g)].map(([, name]) => name)
);

const uniqueKeys = new Map();
// Per-table unique (id, org_id): from CREATE TABLE bodies and unique indexes.
for (const [, table, body] of sql.matchAll(
  /CREATE TABLE(?: IF NOT EXISTS)? "(\w+)" \(([\s\S]*?)\n\);/g
)) {
  if (/UNIQUE ?\("id","org_id"\)/.test(body)) uniqueKeys.set(table, true);
}
for (const [, table] of sql.matchAll(
  /CREATE UNIQUE INDEX[^;]*? ON "(\w+)" USING \w+ \("id","org_id"\)/g
)) {
  uniqueKeys.set(table, true);
}
const fkPattern =
  /ALTER TABLE "(\w+)" ADD CONSTRAINT "(\w+)" FOREIGN KEY \(([^)]+)\) REFERENCES (?:\"public\"\.)?"(\w+)"\(([^)]+)\) ON DELETE ([^;]*?)(?: ON UPDATE|;|-->)/g;

const violations = [];
const compositeParents = new Set();
for (const [, child, name, colsRaw, ref, rcolsRaw, actionRaw] of sql.matchAll(
  fkPattern
)) {
  if (dropped.has(name) || GRANDFATHERED.has(name)) continue;
  if (!orgTables.has(child) || !orgTables.has(ref)) continue;
  const cols = colsRaw.split(',').map((col) => col.trim().replaceAll('"', ''));
  const rcols = rcolsRaw
    .split(',')
    .map((col) => col.trim().replaceAll('"', ''));
  const action = actionRaw.trim();
  const composite =
    cols.length === 2 &&
    cols[1] === 'org_id' &&
    rcols.join(',') === 'id,org_id';
  if (composite) compositeParents.add(ref);
  if (!composite) {
    violations.push(
      `${name}: ${child}(${cols.join(',')}) -> ${ref}(${rcols.join(',')}) is not composite (parent_id, org_id) -> ${ref}(id, org_id)`
    );
  }
  if (cols.length > 1 && /^set (null|default)$/i.test(action)) {
    violations.push(
      `${name}: bare ON DELETE ${action.toUpperCase()} on composite FK; name the nullable column, e.g. SET NULL (${cols[0]})`
    );
  }
}

for (const parent of compositeParents) {
  if (!uniqueKeys.has(parent)) {
    violations.push(
      `${parent}: no UNIQUE (id, org_id) for composite FK targets`
    );
  }
}

if (violations.length > 0) {
  console.error('Tenant FK contract violations:');
  for (const violation of violations) console.error(`- ${violation}`);
  process.exit(1);
}
console.log(
  `Tenant FK contracts OK (${orgTables.size} org-owned tables, ${GRANDFATHERED.size} grandfathered).`
);
