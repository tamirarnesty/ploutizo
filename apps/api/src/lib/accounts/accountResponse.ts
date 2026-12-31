import { toFinancialInstitutionId } from '@ploutizo/types';
import type { OrgDb } from '@ploutizo/db/org';
import type { MemberIdentity } from '@ploutizo/types';
import type { accounts } from '@ploutizo/db/schema';
import type { Account, ImportTargetAccount } from '@ploutizo/validators';
import { listAccountMemberDetails } from '@/data/accounts';

type AccountRow = typeof accounts.$inferSelect;

export type AccountMemberDetailRow = {
  accountId: string;
  memberId: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  imageUrl: string | null;
};

const toIsoString = (value: Date | string) =>
  value instanceof Date ? value.toISOString() : value;

const mapAccountRow = (row: AccountRow, owners: MemberIdentity[]): Account => ({
  id: row.id,
  orgId: row.orgId,
  name: row.name,
  type: row.type,
  institutionId: toFinancialInstitutionId(row.institutionId),
  lastFour: row.lastFour,
  statementDueDay: row.statementDueDay ?? null,
  archivedAt: row.archivedAt ? toIsoString(row.archivedAt) : null,
  createdAt: toIsoString(row.createdAt),
  updatedAt: toIsoString(row.updatedAt),
  owners,
});

const ownersByAccountIdFromMemberRows = (
  memberRows: AccountMemberDetailRow[]
) => {
  const ownersByAccountId = new Map<string, MemberIdentity[]>();
  for (const member of memberRows) {
    const owners = ownersByAccountId.get(member.accountId) ?? [];
    owners.push({
      id: member.memberId,
      firstName: member.firstName,
      lastName: member.lastName,
      email: member.email,
      imageUrl: member.imageUrl ?? null,
    });
    ownersByAccountId.set(member.accountId, owners);
  }
  return ownersByAccountId;
};

export const fetchOwnersByAccountId = async (
  o: OrgDb,
  accountIds: string[]
) => {
  if (accountIds.length === 0) return new Map<string, MemberIdentity[]>();
  const memberRows = await listAccountMemberDetails(o, accountIds);
  return ownersByAccountIdFromMemberRows(memberRows);
};

export const buildAccounts = async (
  o: OrgDb,
  rows: AccountRow[]
): Promise<Account[]> => {
  if (rows.length === 0) return [];
  const ownersByAccountId = await fetchOwnersByAccountId(
    o,
    rows.map((row) => row.id)
  );
  return rows.map((row) =>
    mapAccountRow(row, ownersByAccountId.get(row.id) ?? [])
  );
};

export const buildAccountFromMemberRows = (
  row: AccountRow,
  memberRows: AccountMemberDetailRow[]
): Account => {
  const ownersByAccountId = ownersByAccountIdFromMemberRows(memberRows);
  return mapAccountRow(row, ownersByAccountId.get(row.id) ?? []);
};

export const buildAccount = async (
  o: OrgDb,
  row: AccountRow
): Promise<Account> => {
  const ownersByAccountId = await fetchOwnersByAccountId(o, [row.id]);
  return mapAccountRow(row, ownersByAccountId.get(row.id) ?? []);
};

export const toImportTargetAccount = (row: {
  id: string;
  name: string;
  institutionId: string | null;
  lastFour: string | null;
}): ImportTargetAccount => ({
  id: row.id,
  name: row.name,
  institutionId: toFinancialInstitutionId(row.institutionId),
  lastFour: row.lastFour,
});
