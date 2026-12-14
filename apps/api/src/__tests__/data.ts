import { systemDb } from '@ploutizo/db/system';
import {
  accountMembers,
  accounts,
  categories,
  importBatchRows,
  importBatches,
  merchantRules,
  orgMembers,
  orgs,
  tags,
  transactionAssignees,
  transactionTags,
  transactions,
  users,
} from '@ploutizo/db/schema';
import { eq, inArray } from 'drizzle-orm';
import type { AccountType } from '@ploutizo/types';

/** Seeds an org row through `systemDb` (test fixture only). */
export const seedOrg = async (orgId: string, name?: string) => {
  await systemDb.insert(orgs).values({ id: orgId, name }).onConflictDoNothing();
};

/** Seeds a tag row through `systemDb` (test fixture only). */
export const seedTag = async (
  orgId: string,
  name: string,
  archivedAt: Date | null = null
) => {
  const [row] = await systemDb
    .insert(tags)
    .values({ orgId, name, archivedAt })
    .returning();
  return row;
};

/** Reads one tag by id through `systemDb` (test fixture only). */
export const getTagById = async (id: string) => {
  const rows = await systemDb.select().from(tags).where(eq(tags.id, id));
  return rows.at(0) ?? null;
};

/** Seeds an account row through `systemDb` (test fixture only). */
export const seedAccount = async (
  orgId: string,
  name: string,
  archivedAt: Date | null = null,
  type: AccountType = 'chequing'
) => {
  const [row] = await systemDb
    .insert(accounts)
    .values({ orgId, name, type, archivedAt })
    .returning();
  return row;
};

/** Reads one account by id through `systemDb` (test fixture only). */
export const getAccountById = async (id: string) => {
  const rows = await systemDb
    .select()
    .from(accounts)
    .where(eq(accounts.id, id));
  return rows.at(0) ?? null;
};

/** Seeds a category row through `systemDb` (test fixture only). */
export const seedCategory = async (
  orgId: string,
  name: string,
  archivedAt: Date | null = null
) => {
  const [row] = await systemDb
    .insert(categories)
    .values({ orgId, name, colour: 'green-500', archivedAt })
    .returning();
  return row;
};

/** Reads one category by id through `systemDb` (test fixture only). */
export const getCategoryById = async (id: string) => {
  const rows = await systemDb
    .select()
    .from(categories)
    .where(eq(categories.id, id));
  return rows.at(0) ?? null;
};

/** Seeds a merchant rule row through `systemDb` (test fixture only). */
export const seedMerchantRule = async (orgId: string, pattern: string) => {
  const [row] = await systemDb
    .insert(merchantRules)
    .values({ orgId, pattern, matchType: 'contains' })
    .returning();
  return row;
};

/** Reads one merchant rule by id through `systemDb` (test fixture only). */
export const getMerchantRuleById = async (id: string) => {
  const rows = await systemDb
    .select()
    .from(merchantRules)
    .where(eq(merchantRules.id, id));
  return rows.at(0) ?? null;
};

/** Seeds a user row through `systemDb` (test fixture only). */
export const seedUser = async (externalId: string, email: string) => {
  const [row] = await systemDb
    .insert(users)
    .values({ externalId, email, firstName: 'Test', lastName: 'User' })
    .returning();
  return row;
};

/** Deletes seeded users through `systemDb` (test fixture only). */
export const deleteUsers = async (ids: string[]) => {
  if (ids.length === 0) return;
  await systemDb.delete(users).where(inArray(users.id, ids));
};

/** Seeds an account member row through `systemDb` (test fixture only). */
export const seedAccountMember = async (
  accountId: string,
  memberId: string
) => {
  const [row] = await systemDb
    .insert(accountMembers)
    .values({ accountId, memberId })
    .returning();
  return row;
};

/** Seeds an org member row through `systemDb` (test fixture only). */
export const seedOrgMember = async (
  orgId: string,
  userId: string,
  clerkMembershipId?: string,
  role?: typeof orgMembers.$inferInsert.role
) => {
  const [row] = await systemDb
    .insert(orgMembers)
    .values({ orgId, userId, externalId: clerkMembershipId, role })
    .returning();
  return row;
};

/** Reads one org member by id through `systemDb` (test fixture only). */
export const getOrgMemberById = async (id: string) => {
  const rows = await systemDb
    .select()
    .from(orgMembers)
    .where(eq(orgMembers.id, id));
  return rows.at(0) ?? null;
};

/** Seeds a transaction row through `systemDb` (test fixture only). */
export const seedTransaction = async (
  orgId: string,
  accountId: string,
  values: Partial<
    Omit<typeof transactions.$inferInsert, 'orgId' | 'accountId' | 'id'>
  > = {}
) => {
  const [row] = await systemDb
    .insert(transactions)
    .values({
      orgId,
      accountId,
      type: 'expense',
      amount: 1000,
      date: '2026-03-01',
      description: 'seeded transaction',
      ...values,
    })
    .returning();
  return row;
};

/** Seeds a transaction assignee row through `systemDb` (test fixture only). */
export const seedTransactionAssignee = async (
  transactionId: string,
  memberId: string,
  amountCents: number
) => {
  const [row] = await systemDb
    .insert(transactionAssignees)
    .values({ transactionId, memberId, amountCents, percentage: '100' })
    .returning();
  return row;
};

/** Seeds a transaction tag link through `systemDb` (test fixture only). */
export const seedTransactionTag = async (
  transactionId: string,
  tagId: string
) => {
  const [row] = await systemDb
    .insert(transactionTags)
    .values({ transactionId, tagId })
    .returning();
  return row;
};

/** Reads one transaction by id through `systemDb` (test fixture only). */
export const getTransactionById = async (id: string) => {
  const rows = await systemDb
    .select()
    .from(transactions)
    .where(eq(transactions.id, id));
  return rows.at(0) ?? null;
};

/** Seeds an import batch through `systemDb` (test fixture only). */
export const seedImportBatch = async (
  orgId: string,
  accountId: string,
  overrides: Partial<typeof importBatches.$inferInsert> = {}
) => {
  const [row] = await systemDb
    .insert(importBatches)
    .values({
      orgId,
      accountId,
      status: 'draft',
      fileName: 'statement.csv',
      importedAt: new Date('2026-05-20T12:00:00Z'),
      rowCount: 2,
      ...overrides,
    })
    .returning();
  return row;
};

/** Seeds one import draft row through `systemDb` (test fixture only). */
export const seedImportDraftRow = async (
  orgId: string,
  batchId: string,
  rowNumber: number,
  overrides: Partial<typeof importBatchRows.$inferInsert> = {}
) => {
  const [row] = await systemDb
    .insert(importBatchRows)
    .values({
      orgId,
      batchId,
      rowNumber,
      rawData: { date: '2026-05-02', amount: '-42.18' },
      sourceDate: '2026-05-02',
      sourceAmount: '42.18',
      sourceDescription: 'Coffee',
      sourceType: 'expense',
      parsedDate: '2026-05-02',
      parsedAmount: 4218,
      parsedType: 'expense',
      parsedDescription: 'Coffee',
      reviewDate: '2026-05-02',
      reviewAmount: 4218,
      reviewType: 'expense',
      reviewDescription: 'Coffee',
      ...overrides,
    })
    .returning();
  return row;
};

/** Deletes an org and its org-scoped rows through `systemDb` (test fixture only). */
export const deleteOrg = async (orgId: string) => {
  await systemDb.delete(transactions).where(eq(transactions.orgId, orgId));
  await systemDb
    .delete(importBatchRows)
    .where(eq(importBatchRows.orgId, orgId));
  await systemDb.delete(importBatches).where(eq(importBatches.orgId, orgId));
  await systemDb.delete(tags).where(eq(tags.orgId, orgId));
  await systemDb.delete(merchantRules).where(eq(merchantRules.orgId, orgId));
  await systemDb.delete(categories).where(eq(categories.orgId, orgId));
  await systemDb.delete(accounts).where(eq(accounts.orgId, orgId));
  await systemDb.delete(orgMembers).where(eq(orgMembers.orgId, orgId));
  await systemDb.delete(orgs).where(eq(orgs.id, orgId));
};
