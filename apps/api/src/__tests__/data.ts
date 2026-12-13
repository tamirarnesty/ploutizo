import { systemDb } from '@ploutizo/db/system';
import {
  accountMembers,
  accounts,
  categories,
  merchantRules,
  orgMembers,
  orgs,
  tags,
  users,
} from '@ploutizo/db/schema';
import { eq, inArray } from 'drizzle-orm';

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
  archivedAt: Date | null = null
) => {
  const [row] = await systemDb
    .insert(accounts)
    .values({ orgId, name, type: 'chequing', archivedAt })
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

/** Deletes an org and its org-scoped rows through `systemDb` (test fixture only). */
export const deleteOrg = async (orgId: string) => {
  await systemDb.delete(tags).where(eq(tags.orgId, orgId));
  await systemDb.delete(merchantRules).where(eq(merchantRules.orgId, orgId));
  await systemDb.delete(categories).where(eq(categories.orgId, orgId));
  await systemDb.delete(accounts).where(eq(accounts.orgId, orgId));
  await systemDb.delete(orgMembers).where(eq(orgMembers.orgId, orgId));
  await systemDb.delete(orgs).where(eq(orgs.id, orgId));
};
