import { openOrgDb } from '@ploutizo/db/org';
import {
  accountMembers,
  accounts,
  orgMembers,
  users,
} from '@ploutizo/db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';
import type { AccountType } from '@ploutizo/types';
import type { AccountInOrgOptions } from '@/data/scope';
import { allOrgMembersInOrg } from '@/data/org-members';
import { NotFoundError } from '@/lib/errors';
import {
  accountInOrg,
  accountsForOrg,
  activeAccounts,
  orgMembersForOrg,
} from '@/data/scope';

// GET / — list accounts for the org; active only unless includeArchived=true
export const listOrgAccounts = async (o: OrgDb, includeArchived: boolean) => {
  const { exec, orgId } = openOrgDb(o);
  const condition = includeArchived
    ? and(...accountsForOrg(orgId))
    : and(...activeAccounts(orgId));
  return exec
    .select()
    .from(accounts)
    .where(condition)
    .orderBy(accounts.createdAt);
};

// POST / — insert account row
export const insertAccount = async (
  o: OrgDb,
  data: Omit<
    typeof accounts.$inferInsert,
    'orgId' | 'id' | 'createdAt' | 'updatedAt' | 'archivedAt'
  >
) => {
  const { exec, orgId } = openOrgDb(o);
  const [row] = await exec
    .insert(accounts)
    .values({ orgId, ...data })
    .returning();
  return row;
};

// GET /:id/members — verify account belongs to org (for member endpoint scope check)
export const fetchAccountById = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select()
    .from(accounts)
    .where(accountInOrg(orgId, id, { requireActive: false }))
    .limit(1);
  return rows.at(0) ?? null;
};

// POST / — insert account member rows in batch
export const insertAccountMembers = async (
  o: OrgDb,
  accountId: string,
  memberIds: string[]
) => {
  const { exec } = openOrgDb(o);
  if (memberIds.length === 0) return;
  if (!(await fetchAccountById(o, accountId))) return;
  if (!(await allOrgMembersInOrg(o, memberIds))) {
    throw new NotFoundError('Member not found in this household');
  }
  await exec
    .insert(accountMembers)
    .values(memberIds.map((memberId) => ({ accountId, memberId })));
};

// PATCH /:id — update account scalar fields; returns updated row or null
export const updateAccountRow = async (
  o: OrgDb,
  id: string,
  data: Partial<
    Omit<typeof accounts.$inferInsert, 'orgId' | 'id' | 'createdAt'>
  >
) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(accounts)
    .set({ ...data, updatedAt: new Date() })
    .where(accountInOrg(orgId, id, { requireActive: false }))
    .returning();
  return rows.at(0) ?? null;
};

// PATCH /:id — replace all member rows for an account
export const replaceAccountMembers = async (
  o: OrgDb,
  accountId: string,
  memberIds: string[]
) => {
  const { exec } = openOrgDb(o);
  if (!(await fetchAccountById(o, accountId))) return;
  if (!(await allOrgMembersInOrg(o, memberIds))) {
    throw new NotFoundError('Member not found in this household');
  }
  await exec
    .delete(accountMembers)
    .where(eq(accountMembers.accountId, accountId));
  await insertAccountMembers(o, accountId, memberIds);
};

// GET /:id/members — list members of an account scoped via accounts anchor
export const listAccountMembers = async (o: OrgDb, accountId: string) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select({
      id: accountMembers.id,
      accountId: accountMembers.accountId,
      memberId: accountMembers.memberId,
    })
    .from(accountMembers)
    .innerJoin(accounts, eq(accounts.id, accountMembers.accountId))
    .innerJoin(orgMembers, eq(orgMembers.id, accountMembers.memberId))
    .where(
      and(
        eq(accountMembers.accountId, accountId),
        ...accountsForOrg(orgId),
        ...orgMembersForOrg(orgId)
      )
    );
};

// GET / enrichment — fetch member display names for account IDs in this org.
// Guard: inArray([]) generates invalid SQL in some Drizzle/PG versions (Pitfall 4).
export const listAccountMemberDetails = async (
  o: OrgDb,
  accountIds: string[]
) => {
  const { exec, orgId } = openOrgDb(o);
  if (accountIds.length === 0) return [];
  return exec
    .select({
      accountId: accountMembers.accountId,
      memberId: orgMembers.id,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      imageUrl: users.imageUrl,
    })
    .from(accountMembers)
    .innerJoin(accounts, eq(accounts.id, accountMembers.accountId))
    .innerJoin(orgMembers, eq(orgMembers.id, accountMembers.memberId))
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(
      and(
        ...accountsForOrg(orgId),
        ...orgMembersForOrg(orgId),
        inArray(accountMembers.accountId, accountIds)
      )
    );
};

// DELETE /:id/archive — soft-archive account; returns updated row or null
export const archiveAccount = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(accounts)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(accountInOrg(orgId, id, { requireActive: false }))
    .returning();
  return rows.at(0) ?? null;
};

/** Account fields needed for saved-write policy and archive-date validation. */
export type AccountWriteReference = {
  id: string;
  type: AccountType;
  archivedAt: Date | null;
};

export type AccountWriteReferenceOptions = AccountInOrgOptions & {
  /**
   * Take `FOR UPDATE` on the selected snapshot. Pass an `OrgTx` handle
   * when the caller must lock the row inside its transaction.
   */
  forUpdate?: boolean;
};

/**
 * Loads an org-scoped account reference for write validation.
 */
export const fetchAccountWriteReference = async (
  o: OrgDb,
  accountId: string,
  options: AccountWriteReferenceOptions = {}
): Promise<AccountWriteReference | null> => {
  const { exec, orgId } = openOrgDb(o);
  const { forUpdate = false, ...accountOptions } = options;
  const query = exec
    .select({
      id: accounts.id,
      type: accounts.type,
      archivedAt: accounts.archivedAt,
    })
    .from(accounts)
    .where(accountInOrg(orgId, accountId, accountOptions))
    .limit(1);
  const rows = await (forUpdate ? query.for('update') : query);
  return rows.at(0) ?? null;
};

/**
 * Batched fetchAccountWriteReference with the same semantics (active,
 * org-scoped). Returns found references in no particular order.
 */
export const listAccountWriteReferences = async (
  o: OrgDb,
  accountIds: readonly string[]
): Promise<AccountWriteReference[]> => {
  const { exec, orgId } = openOrgDb(o);
  if (accountIds.length === 0) return [];
  return exec
    .select({
      id: accounts.id,
      type: accounts.type,
      archivedAt: accounts.archivedAt,
    })
    .from(accounts)
    .where(
      and(
        ...activeAccounts(orgId),
        inArray(accounts.id, [...new Set(accountIds)])
      )
    );
};

/**
 * Locks org-scoped account write references (active and archived) in one
 * statement. Rows lock in id order, so concurrent writers touching
 * overlapping accounts acquire locks in the same global order and cannot
 * deadlock.
 */
export const lockAccountWriteReferences = async (
  o: OrgDb,
  accountIds: readonly string[]
): Promise<AccountWriteReference[]> => {
  const { exec, orgId } = openOrgDb(o);
  if (accountIds.length === 0) return [];
  return exec
    .select({
      id: accounts.id,
      type: accounts.type,
      archivedAt: accounts.archivedAt,
    })
    .from(accounts)
    .where(and(...accountsForOrg(orgId), inArray(accounts.id, [...accountIds])))
    .orderBy(accounts.id)
    .for('update');
};
