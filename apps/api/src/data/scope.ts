/**
 * Org-scoped predicates shared by data modules.
 * Compose these instead of restating eq(table.orgId, orgId) in a data module.
 * The transaction existence queries at the bottom stay here until
 * transactions migrate to their own data module.
 */
import { db } from '@ploutizo/db';
import {
  accounts,
  categories,
  merchantRules,
  orgMembers,
  tags,
  transactionAssignees,
  transactions,
} from '@ploutizo/db/schema';
import { SETTLEMENT_QUALIFYING_TRANSACTION_TYPE_VALUES } from '@ploutizo/types';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Transaction } from '@ploutizo/db';
import type { AccountType } from '@ploutizo/types';
import type { SQL } from 'drizzle-orm';

const SETTLEMENT_QUALIFYING_TX_TYPES =
  SETTLEMENT_QUALIFYING_TRANSACTION_TYPE_VALUES;

/** Active transactions for an org: org_id + not soft-deleted. */
export const activeTransactions = (orgId: string): SQL[] => [
  eq(transactions.orgId, orgId),
  isNull(transactions.deletedAt),
];

/** Accounts for an org (active and archived). */
export const accountsForOrg = (orgId: string): SQL[] => [
  eq(accounts.orgId, orgId),
];

/** Active (non-archived) accounts for an org. */
export const activeAccounts = (orgId: string): SQL[] => [
  ...accountsForOrg(orgId),
  isNull(accounts.archivedAt),
];

/** Categories for an org (active and archived). */
export const categoriesForOrg = (orgId: string): SQL[] => [
  eq(categories.orgId, orgId),
];

/** Active (non-archived) categories for an org. */
export const activeCategories = (orgId: string): SQL[] => [
  ...categoriesForOrg(orgId),
  isNull(categories.archivedAt),
];

export type CategoryInOrgOptions = {
  /** When true, only non-archived categories match. */
  requireActive?: boolean;
  /** When true, only archived categories match. */
  requireArchived?: boolean;
};

/** Predicate: category id belongs to org (optional active/archived filters). */
export const categoryInOrg = (
  orgId: string,
  categoryId: string,
  options: CategoryInOrgOptions = {}
): SQL => {
  const { requireActive = false, requireArchived = false } = options;
  const parts: SQL[] = [
    eq(categories.id, categoryId),
    eq(categories.orgId, orgId),
  ];
  if (requireActive) parts.push(isNull(categories.archivedAt));
  if (requireArchived) parts.push(isNotNull(categories.archivedAt));
  return and(...parts)!;
};

/** Tags for an org (active and archived). */
export const tagsForOrg = (orgId: string): SQL[] => [eq(tags.orgId, orgId)];

/** Active (non-archived) tags for an org. */
export const activeTags = (orgId: string): SQL[] => [
  ...tagsForOrg(orgId),
  isNull(tags.archivedAt),
];

/** Predicate: tag id belongs to org. */
export const tagInOrg = (orgId: string, tagId: string): SQL =>
  and(eq(tags.id, tagId), eq(tags.orgId, orgId))!;

/** Merchant rules for an org. */
export const merchantRulesForOrg = (orgId: string): SQL[] => [
  eq(merchantRules.orgId, orgId),
];

/** Predicate: merchant rule id belongs to org. */
export const merchantRuleInOrg = (orgId: string, ruleId: string): SQL =>
  and(eq(merchantRules.id, ruleId), eq(merchantRules.orgId, orgId))!;

/** Org members for an org. */
export const orgMembersForOrg = (orgId: string): SQL[] => [
  eq(orgMembers.orgId, orgId),
];

/** Predicate: org member id belongs to org. */
export const memberInOrg = (orgId: string, memberId: string): SQL =>
  and(eq(orgMembers.id, memberId), eq(orgMembers.orgId, orgId))!;

/** Settlement balance aggregates: active tx + active credit_card account + qualifying types. */
export const settlementQualifying = (orgId: string): SQL =>
  and(
    eq(transactions.orgId, orgId),
    eq(accounts.orgId, orgId),
    isNull(transactions.deletedAt),
    isNull(accounts.archivedAt),
    inArray(transactions.type, SETTLEMENT_QUALIFYING_TX_TYPES),
    eq(accounts.type, 'credit_card')
  )!;

export type AccountInOrgOptions = {
  /** When true, only non-archived accounts match (default). */
  requireActive?: boolean;
  /** Restrict to a specific account type (e.g. credit_card for settlement target). */
  type?: AccountType;
};

/** Predicate: account id belongs to org (optional active/type filters). */
export const accountInOrg = (
  orgId: string,
  accountId: string,
  options: AccountInOrgOptions = {}
): SQL => {
  const { requireActive = true, type } = options;
  const parts: SQL[] = [eq(accounts.id, accountId), eq(accounts.orgId, orgId)];
  if (requireActive) parts.push(isNull(accounts.archivedAt));
  if (type) parts.push(eq(accounts.type, type));
  return and(...parts)!;
};

/** Per-org assignee counts for settlement classification (no global scan). */
export const assigneeCountsForOrg = (orgId: string) =>
  db
    .select({
      transactionId: transactionAssignees.transactionId,
      assigneeCount: sql<number>`COUNT(*)::int`.as('assignee_count'),
    })
    .from(transactionAssignees)
    .innerJoin(
      transactions,
      eq(transactions.id, transactionAssignees.transactionId)
    )
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(settlementQualifying(orgId))
    .groupBy(transactionAssignees.transactionId)
    .as('assignee_counts');

const transactionInOrg = (
  orgId: string,
  transactionId: string,
  accountId?: string
): SQL => {
  const parts: SQL[] = [
    eq(transactions.id, transactionId),
    eq(transactions.orgId, orgId),
  ];
  if (accountId) parts.push(eq(transactions.accountId, accountId));
  return and(...parts)!;
};

const findTransactionInScope = async (
  orgId: string,
  transactionId: string,
  accountId: string | undefined,
  tx?: Transaction
): Promise<boolean> => {
  const ex = tx ?? db;
  const rows = await ex
    .select({ id: transactions.id })
    .from(transactions)
    .where(transactionInOrg(orgId, transactionId, accountId))
    .limit(1);
  return rows.length > 0;
};

export const transactionExistsInOrg = async (
  orgId: string,
  transactionId: string,
  tx?: Transaction
): Promise<boolean> =>
  findTransactionInScope(orgId, transactionId, undefined, tx);

/**
 * Org + destination-account ownership for import match writes.
 * Includes soft-deleted rows so a saved decision can still be cleared;
 * review evaluation explains `deleted_target`.
 */
export const transactionExistsOnAccount = async (
  orgId: string,
  transactionId: string,
  accountId: string,
  tx?: Transaction
): Promise<boolean> =>
  findTransactionInScope(orgId, transactionId, accountId, tx);

/** Transaction ids (including soft-deleted) from the list that exist under orgId. */
export const listTransactionIdsInOrg = async (
  orgId: string,
  transactionIds: readonly string[],
  tx?: Transaction
): Promise<Set<string>> => {
  if (transactionIds.length === 0) return new Set();
  const ex = tx ?? db;
  const rows = await ex
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.orgId, orgId),
        inArray(transactions.id, [...new Set(transactionIds)])
      )
    );
  return new Set(rows.map((row) => row.id));
};
