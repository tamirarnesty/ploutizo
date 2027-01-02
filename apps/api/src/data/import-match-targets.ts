import { openOrgDb } from '@ploutizo/db/org';
import {
  importBatchRows,
  importTransactionLinks,
  transactions,
} from '@ploutizo/db/schema';
import { and, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';
import type { MatchTargetFact } from '@ploutizo/types';
import type { SQL } from 'drizzle-orm';
import {
  activeTransactions,
  importBatchRowsForOrg,
  importTransactionLinksForOrg,
  transactionsForOrg,
} from '@/data/scope';

export interface ImportMatchTargetQueryInput {
  /** Saved decision IDs — loaded even when soft-deleted. */
  extraIds?: readonly string[];
  minDate?: string | null;
  maxDate?: string | null;
  externalIds?: readonly string[];
}

const activeAccountCandidateFilter = (
  accountId: string,
  input: ImportMatchTargetQueryInput
): SQL | undefined => {
  const candidateParts: SQL[] = [];
  if (input.minDate && input.maxDate) {
    const dateRangeFilter = and(
      gte(transactions.date, input.minDate),
      lte(transactions.date, input.maxDate)
    );
    if (dateRangeFilter) {
      candidateParts.push(dateRangeFilter);
    }
  }

  const externalIds = [...new Set((input.externalIds ?? []).filter(Boolean))];
  if (externalIds.length > 0) {
    candidateParts.push(inArray(transactions.externalId, externalIds));
  }

  if (candidateParts.length === 0) return undefined;

  return and(
    eq(transactions.accountId, accountId),
    isNull(transactions.deletedAt),
    candidateParts.length === 1 ? candidateParts[0] : or(...candidateParts)
  );
};

/** Dates of the statement lines finished imports already tied to each transaction. */
const listImportedLineDates = async (
  o: OrgDb,
  transactionIds: readonly string[]
): Promise<Map<string, string[]>> => {
  const { exec, orgId } = openOrgDb(o);
  const dates = new Map<string, string[]>();
  if (transactionIds.length === 0) return dates;

  const rows = await exec
    .select({
      transactionId: importTransactionLinks.transactionId,
      date: importBatchRows.parsedDate,
    })
    .from(importTransactionLinks)
    .innerJoin(
      importBatchRows,
      eq(importBatchRows.id, importTransactionLinks.batchRowId)
    )
    .where(
      and(
        ...importBatchRowsForOrg(orgId),
        ...importTransactionLinksForOrg(orgId),
        inArray(importTransactionLinks.transactionId, [...transactionIds])
      )
    );
  for (const { transactionId, date } of rows) {
    if (date === null) continue;
    dates.set(transactionId, [...(dates.get(transactionId) ?? []), date]);
  }
  return dates;
};

/**
 * Load match/refund suggestion targets for the destination card.
 * Active rows are constrained to the import date window (plus settlement
 * tolerance) and row external IDs; extra ids (saved decisions) are loaded even
 * when soft-deleted so invalidated matches stay explainable.
 */
export const listImportMatchTargets = async (
  o: OrgDb,
  accountId: string,
  input: ImportMatchTargetQueryInput = {}
): Promise<Map<string, MatchTargetFact>> => {
  const { exec, orgId } = openOrgDb(o);
  const result = new Map<string, MatchTargetFact>();
  const uniqueExtraIds = [...new Set((input.extraIds ?? []).filter(Boolean))];
  const activeAccountFilter = activeAccountCandidateFilter(accountId, input);

  const scopeFilter =
    activeAccountFilter && uniqueExtraIds.length > 0
      ? or(activeAccountFilter, inArray(transactions.id, uniqueExtraIds))
      : (activeAccountFilter ??
        (uniqueExtraIds.length > 0
          ? inArray(transactions.id, uniqueExtraIds)
          : undefined));

  if (!scopeFilter) return result;

  const rows = await exec
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      type: transactions.type,
      date: transactions.date,
      amount: transactions.amount,
      description: transactions.description,
      rawDescription: transactions.rawDescription,
      externalId: transactions.externalId,
      counterpartAccountId: transactions.counterpartAccountId,
      deletedAt: transactions.deletedAt,
    })
    .from(transactions)
    .where(and(...transactionsForOrg(orgId), scopeFilter));

  const lineDates = await listImportedLineDates(
    o,
    rows.map((row) => row.id)
  );
  for (const row of rows) {
    result.set(row.id, {
      id: row.id,
      accountId: row.accountId,
      type: row.type,
      date: row.date,
      amount: row.amount,
      description: row.description,
      rawDescription: row.rawDescription,
      externalId: row.externalId,
      counterpartAccountId: row.counterpartAccountId,
      importedLineDates: lineDates.get(row.id) ?? [],
      deleted: row.deletedAt != null,
    });
  }

  return result;
};

/** Active (non-deleted) external-id owners on one account. */
export const listActiveExternalIdOwners = async (
  o: OrgDb,
  accountId: string,
  externalIds: readonly string[]
): Promise<Map<string, string>> => {
  const { exec, orgId } = openOrgDb(o);
  const ids = [...new Set(externalIds.filter(Boolean))];
  if (ids.length === 0) return new Map();

  const rows = await exec
    .select({
      id: transactions.id,
      externalId: transactions.externalId,
    })
    .from(transactions)
    .where(
      and(
        ...activeTransactions(orgId),
        eq(transactions.accountId, accountId),
        inArray(transactions.externalId, ids)
      )
    );

  return new Map(
    rows.flatMap((row) =>
      row.externalId ? [[row.externalId, row.id] as const] : []
    )
  );
};
