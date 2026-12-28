/**
 * Org-scoped predicates shared by data modules.
 * Compose these instead of restating eq(table.orgId, orgId) in a data module.
 */
import {
  accounts,
  categories,
  importBatchRows,
  importBatches,
  importTransactionLinks,
  merchantRules,
  orgMembers,
  tags,
  transactions,
} from '@ploutizo/db/schema';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import type { AccountType } from '@ploutizo/types';
import type { SQL } from 'drizzle-orm';

/** Transactions for an org (active and soft-deleted). */
export const transactionsForOrg = (orgId: string): SQL[] => [
  eq(transactions.orgId, orgId),
];

/** Active transactions for an org: org_id + not soft-deleted. */
export const activeTransactions = (orgId: string): SQL[] => [
  ...transactionsForOrg(orgId),
  isNull(transactions.deletedAt),
];

/** Import batches for an org (any status). */
export const importBatchesForOrg = (orgId: string): SQL[] => [
  eq(importBatches.orgId, orgId),
];

/** Predicate: import batch id belongs to org (any status). */
export const importBatchInOrg = (orgId: string, batchId: string): SQL =>
  and(eq(importBatches.id, batchId), eq(importBatches.orgId, orgId))!;

/** Import batch rows for an org. */
export const importBatchRowsForOrg = (orgId: string): SQL[] => [
  eq(importBatchRows.orgId, orgId),
];

/** Import transaction links for an org. */
export const importTransactionLinksForOrg = (orgId: string): SQL[] => [
  eq(importTransactionLinks.orgId, orgId),
];

/** Predicate: transaction id belongs to org (optional account restriction). */
export const transactionInOrg = (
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
