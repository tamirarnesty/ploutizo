import { db } from '@ploutizo/db';
import { legacyOrgDb } from '@ploutizo/db/org';
import {
  OWNERS_REQUIRED_MESSAGE,
  mergeAccountInstitutionViolation,
  mergeAccountStatementDueDay,
} from '@ploutizo/validators';
import type {
  createAccountSchema,
  updateAccountSchema,
} from '@ploutizo/validators';
import type { z } from 'zod';
import { DomainError, NotFoundError } from '@/lib/errors';
import {
  buildAccount,
  buildAccountFromMemberRows,
  buildAccounts,
} from '@/lib/accounts/accountResponse';
import * as accounts from '@/data/accounts';
import * as orgMembers from '@/data/org-members';

const assertMembersInOrg = async (orgId: string, memberIds: string[]) => {
  if (memberIds.length === 0) return;
  const ok = await orgMembers.allMembersInOrg(legacyOrgDb(orgId), memberIds);
  if (!ok) throw new NotFoundError('Member not found in this household');
};

const assertAccountHasOwners = async (orgId: string, accountId: string) => {
  const members = await accounts.listMembers(legacyOrgDb(orgId), accountId);
  if (members.length === 0) {
    throw new DomainError(400, OWNERS_REQUIRED_MESSAGE, 'VALIDATION_ERROR');
  }
};

export const listAccounts = async (orgId: string, includeArchived: boolean) => {
  const rows = await accounts.list(legacyOrgDb(orgId), includeArchived);
  return buildAccounts(orgId, rows);
};

export const createAccount = async (
  orgId: string,
  data: z.infer<typeof createAccountSchema>
) => {
  const { memberIds, ...accountData } = data;
  await assertMembersInOrg(orgId, memberIds);
  return db.transaction(async (tx) => {
    const o = legacyOrgDb(orgId, tx);
    const inserted = await accounts.insert(o, accountData);
    await accounts.insertMembers(o, inserted.id, memberIds);
    const memberRows = await accounts.listMemberDetails(o, [inserted.id]);
    return buildAccountFromMemberRows(inserted, memberRows);
  });
};

export const updateAccount = async (
  orgId: string,
  id: string,
  data: z.infer<typeof updateAccountSchema>
) => {
  const existing = await accounts.fetchById(legacyOrgDb(orgId), id);
  if (!existing) throw new NotFoundError('Account not found.');

  const { memberIds, archivedAt: _archivedAt, ...updateData } = data;
  const message = mergeAccountInstitutionViolation(existing, updateData);
  if (message) {
    throw new DomainError(400, message, 'VALIDATION_ERROR');
  }

  const statementDueDay = mergeAccountStatementDueDay(existing, updateData);
  const accountPatch = {
    ...updateData,
    ...(statementDueDay !== undefined ? { statementDueDay } : {}),
  };

  if (memberIds !== undefined) {
    await assertMembersInOrg(orgId, memberIds);
  } else {
    await assertAccountHasOwners(orgId, id);
  }
  const updated = await db.transaction(async (tx) => {
    const o = legacyOrgDb(orgId, tx);
    const row = await accounts.update(o, id, accountPatch);
    if (!row) return null;
    if (memberIds !== undefined) {
      await accounts.replaceMembers(o, id, memberIds);
    }
    const memberRows = await accounts.listMemberDetails(o, [row.id]);
    return buildAccountFromMemberRows(row, memberRows);
  });
  if (!updated) throw new NotFoundError('Account not found.');
  return updated;
};

export const getAccountMembers = async (orgId: string, accountId: string) => {
  const rows = await accounts.listMembers(legacyOrgDb(orgId), accountId);
  if (rows.length === 0) {
    const account = await accounts.fetchById(legacyOrgDb(orgId), accountId);
    if (!account) throw new NotFoundError('Account not found.');
  }
  return rows;
};

export const archiveAccountById = async (orgId: string, id: string) => {
  const updated = await accounts.archive(legacyOrgDb(orgId), id);
  if (!updated) throw new NotFoundError('Account not found.');
  return buildAccount(orgId, updated);
};
