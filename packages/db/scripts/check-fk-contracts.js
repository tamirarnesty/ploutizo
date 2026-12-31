// Tenant FK contracts for org-owned tables (see packages/db/AGENTS.md).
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

const parseCols = (raw) =>
  raw.split(',').map((col) => col.trim().replaceAll('"', ''));

const fkRecord = (child, name, colsRaw, ref, rcolsRaw, actionRaw) => {
  const cols = parseCols(colsRaw);
  return {
    child,
    name: name ?? `${child}_${cols[0]}_fkey`,
    cols,
    ref,
    rcols: parseCols(rcolsRaw),
    action: (actionRaw ?? '').trim(),
  };
};

const createTablePattern =
  /CREATE TABLE(?: IF NOT EXISTS)? "(\w+)" \(([\s\S]*?)\n\);/g;
const addFkPattern =
  /ALTER TABLE "(\w+)" ADD (?:CONSTRAINT "(\w+)" )?FOREIGN KEY \(([^)]+)\) REFERENCES (?:\"public\"\.)?"(\w+)"\(([^)]+)\)(?: ON DELETE ([^;]*?))?(?: ON UPDATE|;|-->|\s*$)/g;
const addColumnFkPattern =
  /ALTER TABLE "(\w+)" ADD COLUMN (?:IF NOT EXISTS )?"(\w+)"(?:(?!\b(?:CONSTRAINT|REFERENCES)\b)[^;])*?(?:CONSTRAINT "(\w+)" )?REFERENCES (?:\"public\"\.)?"(\w+)"\(([^)]+)\)(?: ON DELETE ([^;]*?))?(?: ON UPDATE|;|-->|\s*$)/g;
const dropConstraintPattern =
  /ALTER TABLE "(\w+)" DROP CONSTRAINT (?:IF EXISTS )?"(\w+)"/g;
const dropTablePattern = /DROP TABLE(?: IF EXISTS)? "(\w+)"/g;
const inlineTableFkPattern =
  /(?:CONSTRAINT "(\w+)" )?FOREIGN KEY \(([^)]+)\) REFERENCES (?:\"public\"\.)?"(\w+)"\(([^)]+)\)(?: ON DELETE ((?:SET (?:NULL|DEFAULT)(?:\s*\([^)]+\))?|[^,\n(]+?))(?=\s+ON UPDATE\b|[,\n]|$))?/g;
const inlineColumnFkPattern =
  /^[ \t]*"(\w+)"[^,\n]*?(?:CONSTRAINT "(\w+)" )?REFERENCES (?:\"public\"\.)?"(\w+)"\(([^)]+)\)(?: ON DELETE ((?:SET (?:NULL|DEFAULT)(?:\s*\([^)]+\))?|[^,\n(]+?))(?=\s+ON UPDATE\b|[,\n]|$))?/gm;

const events = [];
for (const match of sql.matchAll(createTablePattern)) {
  events.push({
    index: match.index,
    kind: 'create',
    table: match[1],
    body: match[2],
  });
}
for (const match of sql.matchAll(addFkPattern)) {
  events.push({
    index: match.index,
    kind: 'addFk',
    fk: fkRecord(match[1], match[2], match[3], match[4], match[5], match[6]),
  });
}
for (const match of sql.matchAll(addColumnFkPattern)) {
  events.push({
    index: match.index,
    kind: 'addFk',
    fk: fkRecord(match[1], match[3], match[2], match[4], match[5], match[6]),
  });
}
for (const match of sql.matchAll(dropConstraintPattern)) {
  events.push({
    index: match.index,
    kind: 'dropConstraint',
    child: match[1],
    name: match[2],
  });
}
for (const match of sql.matchAll(dropTablePattern)) {
  events.push({ index: match.index, kind: 'dropTable', table: match[1] });
}
events.sort((a, b) => a.index - b.index);

const orgTables = new Set();
const liveForeignKeys = new Map();
let parsedForeignKeys = 0;
const putFk = (fk) => {
  parsedForeignKeys += 1;
  liveForeignKeys.set(`${fk.child}.${fk.name}`, fk);
};

for (const event of events) {
  if (event.kind === 'create') {
    if (event.table !== 'orgs' && /"org_id"/.test(event.body)) {
      orgTables.add(event.table);
    }
    for (const [
      ,
      name,
      colsRaw,
      ref,
      rcolsRaw,
      actionRaw,
    ] of event.body.matchAll(inlineTableFkPattern)) {
      putFk(fkRecord(event.table, name, colsRaw, ref, rcolsRaw, actionRaw));
    }
    for (const [, col, name, ref, rcolsRaw, actionRaw] of event.body.matchAll(
      inlineColumnFkPattern
    )) {
      putFk(fkRecord(event.table, name, col, ref, rcolsRaw, actionRaw));
    }
  } else if (event.kind === 'addFk') {
    putFk(event.fk);
  } else if (event.kind === 'dropConstraint') {
    liveForeignKeys.delete(`${event.child}.${event.name}`);
    GRANDFATHERED.delete(event.name);
  } else {
    orgTables.delete(event.table);
    for (const [key, fk] of liveForeignKeys) {
      if (fk.child === event.table) {
        liveForeignKeys.delete(key);
        GRANDFATHERED.delete(fk.name);
      }
    }
  }
}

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

const violations = [];
// Every FK declaration has exactly one REFERENCES; mismatch means an unparsed form.
const declaredForeignKeys = sql.match(/\bREFERENCES\b/g)?.length ?? 0;
if (parsedForeignKeys !== declaredForeignKeys) {
  violations.push(
    `parsed ${parsedForeignKeys} foreign key(s) but found ${declaredForeignKeys} REFERENCES declaration(s); unrecognized FK syntax`
  );
}
const compositeParents = new Set();
for (const {
  child,
  name,
  cols,
  ref,
  rcols,
  action,
} of liveForeignKeys.values()) {
  if (GRANDFATHERED.has(name)) continue;
  if (!orgTables.has(child) || !orgTables.has(ref)) continue;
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
