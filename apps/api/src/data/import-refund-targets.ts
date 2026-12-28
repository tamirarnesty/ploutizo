import { openOrgDb } from '@ploutizo/db/org';
import { transactionAssignees, transactions } from '@ploutizo/db/schema';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';
import type { ExistingRefundTargetExpense } from '@ploutizo/utils';
import { activeTransactions, transactionsForOrg } from '@/data/scope';

/**
 * Transaction ids whose expense facts and prior-refund totals gate refund
 * rows: explicit reviewRefundOf targets, plus matched transactions of
 * same-import refund targets. Input rows may be durable rows (post
 * selection decisions) or raw draft records.
 */
export const collectRefundTargetTransactionIds = (
  rows: readonly {
    id: string;
    reviewRefundOf?: string | null;
    reviewRefundOfBatchRowId?: string | null;
    reviewMatchedTransactionId?: string | null;
  }[]
): string[] => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.reviewRefundOf) ids.add(row.reviewRefundOf);
    if (row.reviewRefundOfBatchRowId) {
      const matchedId = byId.get(
        row.reviewRefundOfBatchRowId
      )?.reviewMatchedTransactionId;
      if (matchedId) ids.add(matchedId);
    }
  }
  return [...ids];
};

/**
 * Load transaction targets for import refund-link validation by id.
 * Includes soft-deleted and non-expense rows so invalid saved links stay visible.
 */
export const listRefundTargetExpensesByIds = async (
  o: OrgDb,
  transactionIds: string[]
): Promise<Map<string, ExistingRefundTargetExpense>> => {
  const { exec, orgId } = openOrgDb(o);
  const result = new Map<string, ExistingRefundTargetExpense>();
  if (transactionIds.length === 0) return result;

  const uniqueIds = [...new Set(transactionIds)];
  const rows = await exec
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      amount: transactions.amount,
      categoryId: transactions.categoryId,
      deletedAt: transactions.deletedAt,
      type: transactions.type,
    })
    .from(transactions)
    .where(
      and(...transactionsForOrg(orgId), inArray(transactions.id, uniqueIds))
    );

  const ids = rows.map((row) => row.id);
  const assigneeRows =
    ids.length === 0
      ? []
      : await exec
          .select({
            transactionId: transactionAssignees.transactionId,
            memberId: transactionAssignees.memberId,
          })
          .from(transactionAssignees)
          .where(inArray(transactionAssignees.transactionId, ids));

  const assigneesByTx = new Map<string, string[]>();
  for (const row of assigneeRows) {
    const list = assigneesByTx.get(row.transactionId) ?? [];
    list.push(row.memberId);
    assigneesByTx.set(row.transactionId, list);
  }

  for (const row of rows) {
    result.set(row.id, {
      id: row.id,
      accountId: row.accountId,
      amount: row.amount,
      categoryId: row.categoryId,
      assigneeMemberIds: assigneesByTx.get(row.id) ?? [],
      type: row.type,
      deleted: row.deletedAt != null,
    });
  }

  return result;
};

/**
 * Sum finalized refund amounts per existing-expense target (`tx:${id}` keys).
 * Used at Continue to enforce cross-import cumulative refund caps.
 */
export const sumPriorRefundTotalsByTransactionTarget = async (
  o: OrgDb,
  transactionIds: string[]
): Promise<Map<string, number>> => {
  const { exec, orgId } = openOrgDb(o);
  const totals = new Map<string, number>();
  if (transactionIds.length === 0) return totals;

  const uniqueIds = [...new Set(transactionIds)];
  const rows = await exec
    .select({
      refundOf: transactions.refundOf,
      total: sql<number>`sum(abs(${transactions.amount}))`.mapWith(Number),
    })
    .from(transactions)
    .where(
      and(
        ...activeTransactions(orgId),
        eq(transactions.type, 'refund'),
        inArray(transactions.refundOf, uniqueIds)
      )
    )
    .groupBy(transactions.refundOf);

  for (const row of rows) {
    if (!row.refundOf) continue;
    totals.set(`tx:${row.refundOf}`, row.total);
  }

  return totals;
};
