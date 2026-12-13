import { db } from '@ploutizo/db';
import { accounts, importBatchRows, importBatches } from '@ploutizo/db/schema';
import {
  and,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from 'drizzle-orm';
import type { DbClient, Transaction } from '@ploutizo/db';
import type { SQL } from 'drizzle-orm';

const IMPORT_SUMMARY_COLUMNS = {
  id: importBatches.id,
  accountId: importBatches.accountId,
  accountName: accounts.name,
  accountInstitutionId: accounts.institutionId,
  accountLastFour: accounts.lastFour,
  contentProfileId: importBatches.contentProfileId,
  status: importBatches.status,
  fileName: importBatches.fileName,
  rowCount: importBatches.rowCount,
  importedAt: importBatches.importedAt,
  completedAt: importBatches.completedAt,
  discardedAt: importBatches.discardedAt,
  createdCount: importBatches.createdCount,
  matchedCount: importBatches.matchedCount,
  skippedCount: importBatches.skippedCount,
  invalidCount: importBatches.invalidCount,
  createdAt: importBatches.createdAt,
  updatedAt: importBatches.updatedAt,
} as const;

export const listImportTargetAccounts = async (orgId: string) =>
  db
    .select({
      id: accounts.id,
      name: accounts.name,
      institutionId: accounts.institutionId,
      lastFour: accounts.lastFour,
    })
    .from(accounts)
    .where(
      and(
        eq(accounts.orgId, orgId),
        eq(accounts.type, 'credit_card'),
        isNull(accounts.archivedAt)
      )
    )
    .orderBy(accounts.name);

export const fetchActiveCreditCardAccount = async (
  orgId: string,
  accountId: string
) => {
  const rows = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(
        eq(accounts.id, accountId),
        eq(accounts.orgId, orgId),
        eq(accounts.type, 'credit_card'),
        isNull(accounts.archivedAt)
      )
    )
    .limit(1);
  return rows.at(0) ?? null;
};

export const listActiveImportDraftSummaries = async (orgId: string) =>
  db
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(
      and(eq(importBatches.orgId, orgId), eq(importBatches.status, 'draft'))
    )
    .orderBy(desc(importBatches.updatedAt));

const HISTORY_CLOSED_AT = sql`COALESCE(${importBatches.completedAt}, ${importBatches.discardedAt})`;

export const listImportHistoryPage = async (
  orgId: string,
  options: {
    limit: number;
    cursor?: { closedAt: string; id: string };
  }
) => {
  const conditions = [
    eq(importBatches.orgId, orgId),
    inArray(importBatches.status, ['completed', 'discarded']),
  ];

  if (options.cursor) {
    const cursorClosedAt = options.cursor.closedAt;
    const cursorFilter = or(
      sql`${HISTORY_CLOSED_AT} < ${cursorClosedAt}::timestamptz`,
      and(
        sql`${HISTORY_CLOSED_AT} = ${cursorClosedAt}::timestamptz`,
        lt(importBatches.id, options.cursor.id)
      )
    );
    if (cursorFilter) conditions.push(cursorFilter);
  }

  return db
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(and(...conditions))
    .orderBy(sql`${HISTORY_CLOSED_AT} DESC`, desc(importBatches.id))
    .limit(options.limit + 1);
};

export const fetchImportBatchSummaryById = async (
  orgId: string,
  batchId: string,
  client: DbClient = db,
  options?: { forUpdate?: boolean }
) => {
  const query = client
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(and(eq(importBatches.orgId, orgId), eq(importBatches.id, batchId)))
    .limit(1);

  const rows = options?.forUpdate
    ? await query.for('update', { of: importBatches })
    : await query;
  return rows.at(0) ?? null;
};

export const completeImportBatch = async (
  tx: Transaction,
  input: {
    orgId: string;
    batchId: string;
    completedAt: Date;
    createdCount: number;
    matchedCount: number;
    skippedCount: number;
    invalidCount: number;
  }
) => {
  const rows = await tx
    .update(importBatches)
    .set({
      status: 'completed',
      completedAt: input.completedAt,
      updatedAt: input.completedAt,
      createdCount: input.createdCount,
      matchedCount: input.matchedCount,
      skippedCount: input.skippedCount,
      invalidCount: input.invalidCount,
    })
    .where(
      and(
        eq(importBatches.orgId, input.orgId),
        eq(importBatches.id, input.batchId),
        eq(importBatches.status, 'draft')
      )
    )
    .returning();
  return rows.at(0) ?? null;
};

export const fetchActiveDraftByAccount = async (
  orgId: string,
  accountId: string
) => {
  const rows = await db
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(
      and(
        eq(importBatches.orgId, orgId),
        eq(importBatches.accountId, accountId),
        eq(importBatches.status, 'draft')
      )
    )
    .limit(1);
  return rows.at(0) ?? null;
};

export const fetchDraftSummaryById = async (
  orgId: string,
  draftId: string,
  client: DbClient = db
) => {
  const rows = await client
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(
      and(
        eq(importBatches.orgId, orgId),
        eq(importBatches.id, draftId),
        eq(importBatches.status, 'draft')
      )
    )
    .limit(1);
  return rows.at(0) ?? null;
};

export const listDraftRows = async (
  orgId: string,
  draftId: string,
  client: DbClient = db
) =>
  client
    .select()
    .from(importBatchRows)
    .where(
      and(
        eq(importBatchRows.orgId, orgId),
        eq(importBatchRows.batchId, draftId)
      )
    )
    .orderBy(importBatchRows.rowNumber);

export const listDraftRowsForBatches = async (
  orgId: string,
  batchIds: readonly string[],
  client: DbClient = db
) => {
  if (batchIds.length === 0) return [];
  return client
    .select()
    .from(importBatchRows)
    .where(
      and(
        eq(importBatchRows.orgId, orgId),
        inArray(importBatchRows.batchId, [...batchIds])
      )
    )
    .orderBy(importBatchRows.batchId, importBatchRows.rowNumber);
};

export const insertImportBatch = async (
  tx: Transaction,
  values: typeof importBatches.$inferInsert
) => {
  const [row] = await tx.insert(importBatches).values(values).returning();
  return row;
};

export const insertImportBatchRows = async (
  tx: Transaction,
  values: (typeof importBatchRows.$inferInsert)[]
) => {
  if (values.length === 0) return [];
  return tx.insert(importBatchRows).values(values).returning();
};

export const fetchImportBatchInOrg = async (
  orgId: string,
  batchId: string,
  client: DbClient = db
) => {
  const rows = await client
    .select({ id: importBatches.id })
    .from(importBatches)
    .where(and(eq(importBatches.id, batchId), eq(importBatches.orgId, orgId)))
    .limit(1);
  return rows.at(0) ?? null;
};

export const discardImportDraftQuery = async (
  orgId: string,
  draftId: string
) => {
  const rows = await db
    .update(importBatches)
    .set({
      status: 'discarded',
      discardedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(importBatches.orgId, orgId),
        eq(importBatches.id, draftId),
        eq(importBatches.status, 'draft')
      )
    )
    .returning({ id: importBatches.id });
  return rows.at(0) ?? null;
};

export interface ImportDraftRowPatchEntry {
  id: string;
  patch: Partial<typeof importBatchRows.$inferInsert>;
}

const PATCHABLE_ROW_COLUMNS = [
  ['reviewDate', importBatchRows.reviewDate],
  ['reviewAmount', importBatchRows.reviewAmount],
  ['reviewType', importBatchRows.reviewType],
  ['reviewDescription', importBatchRows.reviewDescription],
  ['reviewCategoryId', importBatchRows.reviewCategoryId],
  ['reviewAssigneeMemberIds', importBatchRows.reviewAssigneeMemberIds],
  ['reviewCounterpartAccountId', importBatchRows.reviewCounterpartAccountId],
  ['reviewRefundOf', importBatchRows.reviewRefundOf],
  ['reviewRefundOfBatchRowId', importBatchRows.reviewRefundOfBatchRowId],
  ['reviewRefundLinkHint', importBatchRows.reviewRefundLinkHint],
  ['reviewMatchedTransactionId', importBatchRows.reviewMatchedTransactionId],
  ['reviewMatchDismissed', importBatchRows.reviewMatchDismissed],
  ['reviewNotes', importBatchRows.reviewNotes],
  ['reviewTagIds', importBatchRows.reviewTagIds],
] as const;

const JSONB_PATCH_FIELDS: ReadonlySet<string> = new Set([
  'reviewAssigneeMemberIds',
  'reviewTagIds',
]);

/**
 * Apply every row patch in one UPDATE. Each patched column becomes a
 * CASE over row id, so rows keep values for fields their patch omits —
 * the same semantics as one UPDATE per row, without the round-trips.
 */
export const updateImportDraftRowsQuery = async (
  orgId: string,
  entries: readonly ImportDraftRowPatchEntry[],
  client: DbClient = db
) => {
  const setValues: Partial<
    Record<(typeof PATCHABLE_ROW_COLUMNS)[number][0], SQL>
  > & { updatedAt: Date } = { updatedAt: new Date() };

  for (const [field, column] of PATCHABLE_ROW_COLUMNS) {
    const whens = entries
      .filter((entry) => Object.hasOwn(entry.patch, field))
      .map((entry) => {
        const value = entry.patch[field];
        const param =
          value != null && JSONB_PATCH_FIELDS.has(field)
            ? JSON.stringify(value)
            : value;
        return sql`when ${entry.id} then ${param}`;
      });
    if (whens.length === 0) continue;
    setValues[field] =
      sql`case ${importBatchRows.id} ${sql.join(whens, sql.raw(' '))} else ${column} end`;
  }

  return client
    .update(importBatchRows)
    .set(setValues)
    .where(
      and(
        inArray(
          importBatchRows.id,
          entries.map((entry) => entry.id)
        ),
        eq(importBatchRows.orgId, orgId),
        exists(
          db
            .select({ one: sql`1` })
            .from(importBatches)
            .where(
              and(
                eq(importBatches.id, importBatchRows.batchId),
                eq(importBatches.orgId, orgId),
                eq(importBatches.status, 'draft')
              )
            )
        )
      )
    )
    .returning();
};

/** Advisory lock for Continue/Finalize on one import draft. */
export const lockImportDraftBatch = async (
  tx: Transaction,
  orgId: string,
  batchId: string
) => {
  await tx.execute(
    sql`select pg_advisory_xact_lock(abs(hashtext(${`import-draft:${orgId}:${batchId}`})::bigint))`
  );
};

const draftRowInActiveDraftCondition = (orgId: string) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(importBatches)
      .where(
        and(
          eq(importBatches.id, importBatchRows.batchId),
          eq(importBatches.orgId, orgId),
          eq(importBatches.status, 'draft')
        )
      )
  );

export const listAllDraftRowIdsForDraft = async (
  orgId: string,
  draftId: string,
  client: DbClient = db
) => {
  const rows = await client
    .select({ id: importBatchRows.id })
    .from(importBatchRows)
    .where(
      and(
        eq(importBatchRows.orgId, orgId),
        eq(importBatchRows.batchId, draftId)
      )
    );
  return rows.map((row) => row.id);
};

export const listDraftRowsByIds = async (
  orgId: string,
  draftId: string,
  rowIds: readonly string[],
  client: DbClient = db
) => {
  if (rowIds.length === 0) return [];
  return client
    .select()
    .from(importBatchRows)
    .where(
      and(
        eq(importBatchRows.orgId, orgId),
        eq(importBatchRows.batchId, draftId),
        inArray(importBatchRows.id, [...rowIds]),
        draftRowInActiveDraftCondition(orgId)
      )
    )
    .orderBy(importBatchRows.rowNumber);
};

export const listDraftRowIdsForDraft = async (
  orgId: string,
  draftId: string,
  rowIds: string[]
) => {
  if (rowIds.length === 0) return [];
  return db
    .select({ id: importBatchRows.id })
    .from(importBatchRows)
    .where(
      and(
        eq(importBatchRows.orgId, orgId),
        eq(importBatchRows.batchId, draftId),
        inArray(importBatchRows.id, rowIds),
        draftRowInActiveDraftCondition(orgId)
      )
    );
};

export type ImportDraftSummaryRow = Awaited<
  ReturnType<typeof listActiveImportDraftSummaries>
>[number];

export type ImportDraftRowRecord = Awaited<
  ReturnType<typeof listDraftRows>
>[number];
