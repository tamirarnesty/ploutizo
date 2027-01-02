import { openOrgDb } from '@ploutizo/db/org';
import { accounts, importBatchRows, importBatches } from '@ploutizo/db/schema';
import { and, desc, eq, inArray, lt, ne, or, sql } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';
import type { ImportContentProfileId } from '@ploutizo/types';
import {
  accountInOrg,
  activeAccounts,
  importBatchInOrg,
  importBatchRowsForOrg,
  importBatchesForOrg,
} from '@/data/scope';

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

export const listImportTargetAccounts = async (o: OrgDb) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select({
      id: accounts.id,
      name: accounts.name,
      institutionId: accounts.institutionId,
      lastFour: accounts.lastFour,
    })
    .from(accounts)
    .where(and(...activeAccounts(orgId), eq(accounts.type, 'credit_card')))
    .orderBy(accounts.name);
};

/** The newest line each card has in a finished import. Cards without one are left out. */
export const listImportedUpToByAccount = async (
  o: OrgDb
): Promise<Map<string, string>> => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select({
      accountId: importBatches.accountId,
      upTo: sql<
        string | null
      >`MAX(COALESCE(${importBatchRows.reviewDate}, ${importBatchRows.parsedDate}))::text`,
    })
    .from(importBatches)
    .innerJoin(importBatchRows, eq(importBatchRows.batchId, importBatches.id))
    .where(
      and(
        ...importBatchesForOrg(orgId),
        ...importBatchRowsForOrg(orgId),
        eq(importBatches.status, 'completed')
      )
    )
    .groupBy(importBatches.accountId);
  return new Map(
    rows.flatMap(({ accountId, upTo }) =>
      accountId && upTo ? [[accountId, upTo]] : []
    )
  );
};

/** Active cards that an import with this layout went to, finished or open. */
export const listAccountsUsingLayout = async (
  o: OrgDb,
  contentProfileId: ImportContentProfileId
) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .selectDistinct({ id: accounts.id, lastFour: accounts.lastFour })
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(
      and(
        ...importBatchesForOrg(orgId),
        ...activeAccounts(orgId),
        eq(importBatches.contentProfileId, contentProfileId),
        ne(importBatches.status, 'discarded')
      )
    );
};

export const fetchActiveCreditCardAccount = async (
  o: OrgDb,
  accountId: string
) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select({ id: accounts.id })
    .from(accounts)
    .where(accountInOrg(orgId, accountId, { type: 'credit_card' }))
    .limit(1);
  return rows.at(0) ?? null;
};

export const listActiveImportDraftSummaries = async (o: OrgDb) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(
      and(...importBatchesForOrg(orgId), eq(importBatches.status, 'draft'))
    )
    .orderBy(desc(importBatches.updatedAt));
};

const HISTORY_CLOSED_AT = sql`COALESCE(${importBatches.completedAt}, ${importBatches.discardedAt})`;

export const listImportHistoryPage = async (
  o: OrgDb,
  options: {
    limit: number;
    cursor?: { closedAt: string; id: string };
  }
) => {
  const { exec, orgId } = openOrgDb(o);
  const conditions = [
    ...importBatchesForOrg(orgId),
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

  return exec
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(and(...conditions))
    .orderBy(sql`${HISTORY_CLOSED_AT} DESC`, desc(importBatches.id))
    .limit(options.limit + 1);
};

export const fetchImportBatchSummaryById = async (
  o: OrgDb,
  batchId: string,
  options?: { forUpdate?: boolean }
) => {
  const { exec, orgId } = openOrgDb(o);
  const query = exec
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(importBatchInOrg(orgId, batchId))
    .limit(1);

  const rows = options?.forUpdate
    ? await query.for('update', { of: importBatches })
    : await query;
  return rows.at(0) ?? null;
};

export const completeImportBatch = async (
  o: OrgDb,
  input: {
    batchId: string;
    completedAt: Date;
    createdCount: number;
    matchedCount: number;
    skippedCount: number;
    invalidCount: number;
  }
) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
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
        importBatchInOrg(orgId, input.batchId),
        eq(importBatches.status, 'draft')
      )
    )
    .returning();
  return rows.at(0) ?? null;
};

export const fetchActiveDraftByAccount = async (
  o: OrgDb,
  accountId: string
) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(
      and(
        ...importBatchesForOrg(orgId),
        eq(importBatches.accountId, accountId),
        eq(importBatches.status, 'draft')
      )
    )
    .limit(1);
  return rows.at(0) ?? null;
};

export const fetchDraftSummaryById = async (o: OrgDb, draftId: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select(IMPORT_SUMMARY_COLUMNS)
    .from(importBatches)
    .innerJoin(accounts, eq(accounts.id, importBatches.accountId))
    .where(
      and(importBatchInOrg(orgId, draftId), eq(importBatches.status, 'draft'))
    )
    .limit(1);
  return rows.at(0) ?? null;
};

export const listDraftRows = async (o: OrgDb, draftId: string) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select()
    .from(importBatchRows)
    .where(
      and(...importBatchRowsForOrg(orgId), eq(importBatchRows.batchId, draftId))
    )
    .orderBy(importBatchRows.rowNumber);
};

/**
 * Narrow projection for import-set verification: every field verification
 * and create-projection consume, excluding `rawData` and source provenance
 * columns the durable-row mapping does not read.
 */
export const listDraftRowsForVerification = async (
  o: OrgDb,
  draftId: string
) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select({
      id: importBatchRows.id,
      reviewDate: importBatchRows.reviewDate,
      reviewAmount: importBatchRows.reviewAmount,
      reviewType: importBatchRows.reviewType,
      reviewDescription: importBatchRows.reviewDescription,
      parsedDate: importBatchRows.parsedDate,
      parsedAmount: importBatchRows.parsedAmount,
      parsedType: importBatchRows.parsedType,
      parsedDescription: importBatchRows.parsedDescription,
      reviewCategoryId: importBatchRows.reviewCategoryId,
      reviewAssigneeMemberIds: importBatchRows.reviewAssigneeMemberIds,
      reviewCounterpartAccountId: importBatchRows.reviewCounterpartAccountId,
      reviewRefundOf: importBatchRows.reviewRefundOf,
      reviewRefundOfBatchRowId: importBatchRows.reviewRefundOfBatchRowId,
      reviewNotes: importBatchRows.reviewNotes,
      reviewTagIds: importBatchRows.reviewTagIds,
      externalId: importBatchRows.externalId,
      sourceDescription: importBatchRows.sourceDescription,
      reviewMatchedTransactionId: importBatchRows.reviewMatchedTransactionId,
      reviewMatchDismissed: importBatchRows.reviewMatchDismissed,
    })
    .from(importBatchRows)
    .where(
      and(...importBatchRowsForOrg(orgId), eq(importBatchRows.batchId, draftId))
    )
    .orderBy(importBatchRows.rowNumber);
};

export type ImportDraftVerificationRow = Awaited<
  ReturnType<typeof listDraftRowsForVerification>
>[number];

export const listDraftRowsForBatches = async (
  o: OrgDb,
  batchIds: readonly string[]
) => {
  const { exec, orgId } = openOrgDb(o);
  if (batchIds.length === 0) return [];
  return exec
    .select()
    .from(importBatchRows)
    .where(
      and(
        ...importBatchRowsForOrg(orgId),
        inArray(importBatchRows.batchId, [...batchIds])
      )
    )
    .orderBy(importBatchRows.batchId, importBatchRows.rowNumber);
};

export const insertImportBatch = async (
  o: OrgDb,
  values: Omit<typeof importBatches.$inferInsert, 'orgId'>
) => {
  const { exec, orgId } = openOrgDb(o);
  const [row] = await exec
    .insert(importBatches)
    .values({ ...values, orgId })
    .returning();
  return row;
};

export const insertImportBatchRows = async (
  o: OrgDb,
  values: Omit<typeof importBatchRows.$inferInsert, 'orgId'>[]
) => {
  const { exec, orgId } = openOrgDb(o);
  if (values.length === 0) return [];
  return exec
    .insert(importBatchRows)
    .values(values.map((row) => ({ ...row, orgId })))
    .returning();
};

export const fetchImportBatchInOrg = async (o: OrgDb, batchId: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select({ id: importBatches.id })
    .from(importBatches)
    .where(importBatchInOrg(orgId, batchId))
    .limit(1);
  return rows.at(0) ?? null;
};

export const discardImportDraftQuery = async (o: OrgDb, draftId: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(importBatches)
    .set({
      status: 'discarded',
      discardedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(importBatchInOrg(orgId, draftId), eq(importBatches.status, 'draft'))
    )
    .returning({ id: importBatches.id });
  return rows.at(0) ?? null;
};

export type ImportDraftSummaryRow = Awaited<
  ReturnType<typeof listActiveImportDraftSummaries>
>[number];

export type ImportDraftRowRecord = Awaited<
  ReturnType<typeof listDraftRows>
>[number];
