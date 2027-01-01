import { openOrgDb } from '@ploutizo/db/org';
import {
  accounts,
  categories,
  importTransactionLinks,
  orgMembers,
  tags,
  transactionAssignees,
  transactionTags,
  transactions,
  users,
} from '@ploutizo/db/schema';
import { alias } from 'drizzle-orm/pg-core';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  not,
  or,
  sql,
} from 'drizzle-orm';
import { TRANSACTION_FILTER_SENTINELS } from '@ploutizo/types';
import type { DbClient, OrgDb, OrgTx } from '@ploutizo/db/org';
import type {
  DateRangeOperator,
  SortOrder,
  TransactionSortField,
  TransactionType,
} from '@ploutizo/types';
import type { SQL } from 'drizzle-orm';
import {
  accountsForOrg,
  activeTransactions,
  categoriesForOrg,
  importTransactionLinksForOrg,
  orgMembersForOrg,
  tagsForOrg,
  transactionInOrg,
  transactionsForOrg,
} from '@/data/scope';
import { allOrgMembersInOrg } from '@/data/org-members';
import { allTagsInOrg } from '@/data/tags';
import { DomainError, NotFoundError } from '@/lib/errors';

// Aliases for the counterpart-account join and the refund self-join.
const counterpartAccounts = alias(accounts, 'counterpart_accounts');
const refundSource = alias(transactions, 'refund_source');

// Full column projection for joined transaction rows
const TX_COLUMNS = {
  id: transactions.id,
  orgId: transactions.orgId,
  type: transactions.type,
  amount: transactions.amount,
  date: transactions.date,
  description: transactions.description,
  categoryId: transactions.categoryId,
  categoryName: categories.name,
  categoryIcon: categories.icon,
  categoryColour: categories.colour,
  accountId: transactions.accountId,
  accountName: accounts.name,
  accountType: accounts.type,
  refundOf: transactions.refundOf,
  incomeType: transactions.incomeType,
  counterpartAccountId: transactions.counterpartAccountId,
  counterpartAccountName: counterpartAccounts.name,
  rawDescription: transactions.rawDescription,
  notes: transactions.notes,
  refundOfId: refundSource.id,
  refundOfDate: refundSource.date,
  refundOfAmountCents: refundSource.amount,
  importBatchId: transactions.importBatchId,
  externalId: transactions.externalId,
  recurringTemplateId: transactions.recurringTemplateId,
  deletedAt: transactions.deletedAt,
  createdAt: transactions.createdAt,
  updatedAt: transactions.updatedAt,
} as const;

export type TransactionListParams = {
  page: number;
  limit: number;
  sort: TransactionSortField;
  order: SortOrder;
  types?: TransactionType[];
  accountIds?: string[];
  dateFrom?: string;
  dateTo?: string;
  categoryIds?: string[];
  assigneeIds?: string[];
  tagIds?: string[];
  /** Case-insensitive substring match on description, rawDescription, category, account, and tag names. Not assignee, amount, or date. */
  search?: string;
  dateRange_op?: DateRangeOperator;
  importLink?: { batchId: string; outcome: 'created' | 'matched' };
};

const escapeIlikeLiteral = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');

const ilikePattern = (value: string) => `%${escapeIlikeLiteral(value)}%`;

// Uncorrelated IN subqueries let Postgres hash each lookup once instead of
// running correlated EXISTS lookups per row inside the OR.
const searchMatchesCondition = (
  exec: DbClient,
  orgId: string,
  term: string
): SQL => {
  const pattern = ilikePattern(term);
  const matchingAccountIds = exec
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(...accountsForOrg(orgId), ilike(accounts.name, pattern)));
  return or(
    ilike(transactions.description, pattern),
    ilike(transactions.rawDescription, pattern),
    inArray(
      transactions.categoryId,
      exec
        .select({ id: categories.id })
        .from(categories)
        .where(and(...categoriesForOrg(orgId), ilike(categories.name, pattern)))
    ),
    inArray(transactions.accountId, matchingAccountIds),
    inArray(transactions.counterpartAccountId, matchingAccountIds),
    inArray(
      transactions.id,
      exec
        .select({ id: transactionTags.transactionId })
        .from(transactionTags)
        .innerJoin(tags, eq(transactionTags.tagId, tags.id))
        .where(and(...tagsForOrg(orgId), ilike(tags.name, pattern)))
    )
  )!;
};

const importTransactionLinkExists = (
  exec: DbClient,
  orgId: string,
  link: { batchId: string; outcome: 'created' | 'matched' }
) =>
  exists(
    exec
      .select({ one: sql`1` })
      .from(importTransactionLinks)
      .where(
        and(
          eq(importTransactionLinks.transactionId, transactions.id),
          ...importTransactionLinksForOrg(orgId),
          eq(importTransactionLinks.batchId, link.batchId),
          eq(importTransactionLinks.outcome, link.outcome)
        )
      )
  );

const partitionNone = (values: string[]) => ({
  ids: values.filter((value) => value !== TRANSACTION_FILTER_SENTINELS.none),
  none: values.includes(TRANSACTION_FILTER_SENTINELS.none),
});

const pushAnyOf = (conditions: SQL[], clauses: (SQL | undefined)[]) => {
  const defined = clauses.filter((clause) => clause !== undefined);
  if (defined.length > 0) conditions.push(or(...defined)!);
};

// Absent operator is between. Every known operator has its own arm.
const pushDateRangeCondition = (
  conditions: SQL[],
  params: TransactionListParams
) => {
  const operator: DateRangeOperator = params.dateRange_op ?? 'between';
  switch (operator) {
    case 'after':
      if (params.dateFrom) {
        conditions.push(gt(transactions.date, params.dateFrom));
      }
      return;
    case 'before':
      if (params.dateTo) {
        conditions.push(lt(transactions.date, params.dateTo));
      }
      return;
    case 'is':
      if (params.dateFrom) {
        conditions.push(eq(transactions.date, params.dateFrom));
      }
      return;
    case 'is_not':
      if (params.dateFrom) {
        conditions.push(ne(transactions.date, params.dateFrom));
      }
      return;
    case 'not_between': {
      const clauses: SQL[] = [];
      if (params.dateFrom) {
        clauses.push(gte(transactions.date, params.dateFrom));
      }
      if (params.dateTo) clauses.push(lte(transactions.date, params.dateTo));
      if (clauses.length > 0) conditions.push(not(and(...clauses)!));
      return;
    }
    case 'between':
      if (params.dateFrom) {
        conditions.push(gte(transactions.date, params.dateFrom));
      }
      if (params.dateTo) conditions.push(lte(transactions.date, params.dateTo));
      return;
    default: {
      const unreachable: never = operator;
      throw new Error(`Unexpected date range operator: ${String(unreachable)}`);
    }
  }
};

const buildConditions = (
  exec: DbClient,
  orgId: string,
  params: TransactionListParams
): SQL[] => {
  const conditions: SQL[] = [...activeTransactions(orgId)];

  if (params.types?.length) {
    conditions.push(inArray(transactions.type, params.types));
  }

  if (params.accountIds?.length) {
    conditions.push(inArray(transactions.accountId, params.accountIds));
  }

  pushDateRangeCondition(conditions, params);

  if (params.categoryIds?.length) {
    const { ids, none } = partitionNone(params.categoryIds);
    pushAnyOf(conditions, [
      ids.length > 0 ? inArray(transactions.categoryId, ids) : undefined,
      none ? isNull(transactions.categoryId) : undefined,
    ]);
  }

  // Selected members are ANDed; selecting both shapes cancels the shape constraint.
  if (params.assigneeIds?.length) {
    const { personal, shared } = TRANSACTION_FILTER_SENTINELS;
    const memberIds = params.assigneeIds.filter(
      (value) => value !== personal && value !== shared
    );
    const wantsPersonal = params.assigneeIds.includes(personal);
    const wantsShared = params.assigneeIds.includes(shared);
    for (const memberId of memberIds) {
      conditions.push(
        exists(
          exec
            .select({ one: sql`1` })
            .from(transactionAssignees)
            .where(
              and(
                eq(transactionAssignees.transactionId, transactions.id),
                eq(transactionAssignees.memberId, memberId)
              )
            )
        )
      );
    }
    if (wantsPersonal !== wantsShared) {
      const assigneeCount = sql<number>`(select count(*)::int from ${transactionAssignees} where ${transactionAssignees.transactionId} = ${transactions.id})`;
      conditions.push(
        wantsPersonal ? eq(assigneeCount, 1) : gte(assigneeCount, 2)
      );
    }
  }

  if (params.tagIds?.length) {
    const { ids, none } = partitionNone(params.tagIds);
    const taggedWith = (tagIds?: string[]) =>
      exec
        .select({ one: sql`1` })
        .from(transactionTags)
        .where(
          and(
            eq(transactionTags.transactionId, transactions.id),
            tagIds ? inArray(transactionTags.tagId, tagIds) : undefined
          )
        );
    pushAnyOf(conditions, [
      ids.length > 0 ? exists(taggedWith(ids)) : undefined,
      none ? not(exists(taggedWith())) : undefined,
    ]);
  }

  if (params.search) {
    conditions.push(searchMatchesCondition(exec, orgId, params.search));
  }

  if (params.importLink) {
    conditions.push(
      importTransactionLinkExists(exec, orgId, params.importLink)
    );
  }

  return conditions;
};

// Paginated base rows, joined to categories + accounts
export const listOrgTransactions = async (
  o: OrgDb,
  params: TransactionListParams
) => {
  const { exec, orgId } = openOrgDb(o);
  const conditions = buildConditions(exec, orgId, params);
  const orderCol =
    params.sort === 'amount'
      ? transactions.amount
      : params.sort === 'type'
        ? transactions.type
        : params.sort === 'category'
          ? categories.name
          : params.sort === 'account'
            ? accounts.name
            : transactions.date;
  const orderFn = params.order === 'asc' ? asc : desc;
  const offset = (params.page - 1) * params.limit;

  return (
    exec
      .select(TX_COLUMNS)
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .leftJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(
        counterpartAccounts,
        eq(transactions.counterpartAccountId, counterpartAccounts.id)
      )
      .leftJoin(refundSource, eq(transactions.refundOf, refundSource.id))
      .where(and(...conditions))
      // Without a fixed order for ties, a page can repeat or skip a row.
      .orderBy(
        orderFn(orderCol),
        desc(transactions.createdAt),
        desc(transactions.id)
      )
      .limit(params.limit)
      .offset(offset)
  );
};

// Total matching rows for the pagination envelope
export const countOrgTransactions = async (
  o: OrgDb,
  params: TransactionListParams
): Promise<number> => {
  const { exec, orgId } = openOrgDb(o);
  const conditions = buildConditions(exec, orgId, params);
  const [{ total }] = await exec
    .select({ total: sql<number>`count(*)::int` })
    .from(transactions)
    .where(and(...conditions));
  return total;
};

// Single transaction by id — same column projection as list
export const fetchTransactionById = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select(TX_COLUMNS)
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(accounts, eq(transactions.accountId, accounts.id))
    .leftJoin(
      counterpartAccounts,
      eq(transactions.counterpartAccountId, counterpartAccounts.id)
    )
    .leftJoin(refundSource, eq(transactions.refundOf, refundSource.id))
    .where(and(eq(transactions.id, id), ...activeTransactions(orgId)))
    .limit(1);
  return rows.at(0) ?? null;
};

// Enrich a page of base rows with assignees and tags via parallel sub-queries,
// avoiding a cartesian product from multi-level left joins.
export const enrichOrgTransactions = async (
  o: OrgDb,
  baseRows: { id: string }[]
) => {
  const { exec, orgId } = openOrgDb(o);
  const txIds = baseRows.map((r) => r.id);
  if (txIds.length === 0) {
    return {
      assigneeMap: {} as Record<string, never[]>,
      tagMap: {} as Record<string, never[]>,
    };
  }

  // Guard against inArray([]) which generates invalid SQL
  const [assigneeRows, tagRows] = await Promise.all([
    exec
      .select({
        transactionId: transactionAssignees.transactionId,
        memberId: transactionAssignees.memberId,
        amountCents: transactionAssignees.amountCents,
        percentage: sql<
          number | null
        >`${transactionAssignees.percentage}`.mapWith(Number), // numeric column → number; display only
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        imageUrl: users.imageUrl,
      })
      .from(transactionAssignees)
      .innerJoin(
        transactions,
        eq(transactions.id, transactionAssignees.transactionId)
      )
      .innerJoin(orgMembers, eq(transactionAssignees.memberId, orgMembers.id))
      .innerJoin(users, eq(users.id, orgMembers.userId))
      .where(
        and(
          ...transactionsForOrg(orgId),
          ...orgMembersForOrg(orgId),
          inArray(transactionAssignees.transactionId, txIds)
        )
      ),

    exec
      .select({
        transactionId: transactionTags.transactionId,
        id: tags.id,
        name: tags.name,
        colour: tags.colour,
      })
      .from(transactionTags)
      .innerJoin(
        transactions,
        eq(transactions.id, transactionTags.transactionId)
      )
      .innerJoin(tags, eq(transactionTags.tagId, tags.id))
      .where(
        and(
          ...transactionsForOrg(orgId),
          ...tagsForOrg(orgId),
          inArray(transactionTags.transactionId, txIds)
        )
      ),
  ]);

  const assigneeMap: Record<string, typeof assigneeRows> = {};
  for (const a of assigneeRows) {
    (assigneeMap[a.transactionId] ??= []).push(a);
  }
  const tagMap: Record<string, typeof tagRows> = {};
  for (const t of tagRows) {
    (tagMap[t.transactionId] ??= []).push(t);
  }
  return { assigneeMap, tagMap };
};

// Soft-delete a transaction by setting deletedAt = now().
// WHERE: eq(id) + eq(orgId) + isNull(deletedAt) — prevents cross-org and double-delete.
// Returns {id} on success or null if not found / wrong org / already deleted.
export const softDeleteTransactionById = async (
  o: OrgDb,
  id: string
): Promise<{ id: string } | null> => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(transactions)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(transactions.id, id), ...activeTransactions(orgId)))
    .returning({ id: transactions.id });
  return rows.at(0) ?? null;
};

// Restore a soft-deleted transaction by setting deletedAt = null.
// WHERE: eq(id) + eq(orgId) + isNotNull(deletedAt) — only restores actually-deleted rows.
// Returns {id} on success or null if not found / wrong org / already active.
export const restoreTransactionById = async (
  o: OrgDb,
  id: string
): Promise<{ id: string } | null> => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(transactions)
    .set({ deletedAt: null, updatedAt: new Date() })
    .where(
      and(
        eq(transactions.id, id),
        ...transactionsForOrg(orgId),
        isNotNull(transactions.deletedAt) // only restore actually-deleted rows
      )
    )
    .returning({ id: transactions.id });
  return rows.at(0) ?? null;
};

/**
 * Columns the PATCH write owns. Soft-delete state (`deletedAt`) has dedicated
 * writers; import provenance (`importBatchId`, `externalId`, `rawDescription`)
 * is immutable after create, so none of them are writable here.
 */
export type TransactionRowUpdate = Partial<
  Pick<
    typeof transactions.$inferInsert,
    | 'type'
    | 'amount'
    | 'date'
    | 'description'
    | 'categoryId'
    | 'refundOf'
    | 'incomeType'
    | 'counterpartAccountId'
    | 'accountId'
    | 'notes'
  >
>;

// WHERE: eq(id) + eq(orgId) + isNull(deletedAt) — 0 rows → returns null → caller sends 404.
// Returns the updated row or null if not found / wrong org / already deleted.
export const updateTransactionRow = async (
  o: OrgDb,
  id: string,
  data: TransactionRowUpdate
) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(transactions)
    .set({ ...data, updatedAt: new Date() })
    .where(and(eq(transactions.id, id), ...activeTransactions(orgId)))
    .returning();
  return rows.at(0) ?? null;
};

type TransactionInsert = typeof transactions.$inferInsert;

/** Multi-row insert; every row is written under the bound org. */
export const insertTransactionRows = async (
  otx: OrgTx,
  rows: readonly Omit<TransactionInsert, 'orgId'>[]
) => {
  const { exec, orgId } = openOrgDb(otx);
  return exec
    .insert(transactions)
    .values(rows.map((row) => ({ ...row, orgId })))
    .returning();
};

/**
 * Multi-row insert for transactions created earlier in the same `OrgTx`.
 * The table has no org column: the caller must have verified every member id.
 */
export const insertTransactionAssignees = async (
  otx: OrgTx,
  rows: (typeof transactionAssignees.$inferInsert)[]
): Promise<void> => {
  const { exec } = openOrgDb(otx);
  await exec.insert(transactionAssignees).values(rows);
};

/**
 * Multi-row insert for transactions created earlier in the same `OrgTx`.
 * The table has no org column: the caller must have verified every tag id.
 */
export const insertTransactionTags = async (
  otx: OrgTx,
  rows: (typeof transactionTags.$inferInsert)[]
): Promise<void> => {
  const { exec } = openOrgDb(otx);
  await exec.insert(transactionTags).values(rows);
};

const findTransactionInScope = async (
  exec: DbClient,
  orgId: string,
  transactionId: string,
  accountId?: string
): Promise<boolean> => {
  const rows = await exec
    .select({ id: transactions.id })
    .from(transactions)
    .where(transactionInOrg(orgId, transactionId, accountId))
    .limit(1);
  return rows.length > 0;
};

export const transactionExistsInOrg = async (
  o: OrgDb,
  transactionId: string
): Promise<boolean> => {
  const { exec, orgId } = openOrgDb(o);
  return findTransactionInScope(exec, orgId, transactionId);
};

/**
 * Org + destination-account ownership for import match writes.
 * Includes soft-deleted rows so a saved decision can still be cleared;
 * review evaluation explains `deleted_target`.
 */
export const transactionExistsOnAccount = async (
  o: OrgDb,
  transactionId: string,
  accountId: string
): Promise<boolean> => {
  const { exec, orgId } = openOrgDb(o);
  return findTransactionInScope(exec, orgId, transactionId, accountId);
};

/** Transaction ids (including soft-deleted) from the list that exist under the bound org. */
export const listTransactionIdsInOrg = async (
  o: OrgDb,
  transactionIds: readonly string[]
): Promise<Set<string>> => {
  const { exec, orgId } = openOrgDb(o);
  if (transactionIds.length === 0) return new Set();
  const rows = await exec
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        ...transactionsForOrg(orgId),
        inArray(transactions.id, [...new Set(transactionIds)])
      )
    );
  return new Set(rows.map((row) => row.id));
};

/**
 * Replace-all assignees for a transaction. Duplicate memberIds are rejected
 * with a 400 validation error, and ownership of the transaction and every
 * member is verified, all before existing rows are deleted — so an invalid
 * payload throws and leaves valid links intact.
 * Always deletes existing rows first; inserts new ones if assignees is non-empty.
 * percentage column is numeric — Drizzle expects string.
 *
 * Must run inside a transaction so validation, delete, and insert commit or
 * roll back together.
 */
export const replaceTransactionAssignees = async (
  o: OrgDb,
  transactionId: string,
  assignees: {
    memberId: string;
    amountCents: number;
    percentage: number;
  }[]
): Promise<void> => {
  const uniqueMemberIds = [...new Set(assignees.map((a) => a.memberId))];
  if (uniqueMemberIds.length !== assignees.length) {
    throw new DomainError(400, 'Duplicate assignee member ids.', 'BAD_REQUEST');
  }
  if (!(await transactionExistsInOrg(o, transactionId))) {
    throw new NotFoundError('Transaction not found.');
  }
  if (!(await allOrgMembersInOrg(o, uniqueMemberIds))) {
    throw new NotFoundError('Member not found in this household');
  }
  const { exec } = openOrgDb(o);
  await exec
    .delete(transactionAssignees)
    .where(eq(transactionAssignees.transactionId, transactionId));
  if (assignees.length > 0) {
    await exec.insert(transactionAssignees).values(
      assignees.map((a) => ({
        transactionId,
        memberId: a.memberId,
        amountCents: a.amountCents,
        percentage: a.percentage.toString(),
      }))
    );
  }
};

/**
 * Replace-all tags for a transaction. Ownership of the transaction and every
 * tag is verified before existing rows are deleted, so a foreign tagId
 * throws and leaves valid links intact. Duplicate tagIds are deduplicated
 * before insert.
 * Always deletes existing rows first; inserts new ones if tagIds is non-empty.
 *
 * Must run inside a transaction so validation, delete, and insert commit or
 * roll back together.
 */
export const replaceTransactionTags = async (
  o: OrgDb,
  transactionId: string,
  tagIds: string[]
): Promise<void> => {
  if (!(await transactionExistsInOrg(o, transactionId))) {
    throw new NotFoundError('Transaction not found.');
  }
  const uniqueTagIds = [...new Set(tagIds)];
  if (!(await allTagsInOrg(o, uniqueTagIds))) {
    throw new NotFoundError('Tag not found');
  }
  const { exec } = openOrgDb(o);
  await exec
    .delete(transactionTags)
    .where(eq(transactionTags.transactionId, transactionId));
  if (uniqueTagIds.length > 0) {
    await exec
      .insert(transactionTags)
      .values(uniqueTagIds.map((tagId) => ({ transactionId, tagId })));
  }
};
