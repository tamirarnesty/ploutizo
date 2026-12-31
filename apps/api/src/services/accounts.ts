import { withOrgDb, withOrgTx } from '@ploutizo/db/org';
import {
  OWNERS_REQUIRED_MESSAGE,
  mergeAccountInstitutionViolation,
  mergeAccountStatementDueDay,
} from '@ploutizo/validators';
import type { OrgContext } from '@ploutizo/db/org';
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
import {
  archiveAccount,
  fetchAccountById,
  insertAccount,
  insertAccountMembers,
  listAccountMemberDetails,
  listAccountMembers,
  listOrgAccounts,
  replaceAccountMembers,
  updateAccountRow,
} from '@/data/accounts';
import { allOrgMembersInOrg } from '@/data/org-members';

const assertMembersInOrg = async (ctx: OrgContext, memberIds: string[]) => {
  if (memberIds.length === 0) return;
  const ok = await allOrgMembersInOrg(withOrgDb(ctx), memberIds);
  if (!ok) throw new NotFoundError('Member not found in this household');
};

const assertAccountHasOwners = async (ctx: OrgContext, accountId: string) => {
  const members = await listAccountMembers(withOrgDb(ctx), accountId);
  if (members.length === 0) {
    throw new DomainError(400, OWNERS_REQUIRED_MESSAGE, 'VALIDATION_ERROR');
  }
};

export const listAccounts = async (
  ctx: OrgContext,
  includeArchived: boolean
) => {
  const rows = await listOrgAccounts(withOrgDb(ctx), includeArchived);
  return buildAccounts(withOrgDb(ctx), rows);
};

export const createAccount = async (
  ctx: OrgContext,
  data: z.infer<typeof createAccountSchema>
) => {
  const { memberIds, ...accountData } = data;
  await assertMembersInOrg(ctx, memberIds);
  return withOrgTx(ctx, async (otx) => {
    const inserted = await insertAccount(otx, accountData);
    await insertAccountMembers(otx, inserted.id, memberIds);
    const memberRows = await listAccountMemberDetails(otx, [inserted.id]);
    return buildAccountFromMemberRows(inserted, memberRows);
  });
};

export const updateAccount = async (
  ctx: OrgContext,
  id: string,
  data: z.infer<typeof updateAccountSchema>
) => {
  const existing = await fetchAccountById(withOrgDb(ctx), id);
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
    await assertMembersInOrg(ctx, memberIds);
  } else {
    await assertAccountHasOwners(ctx, id);
  }
  const updated = await withOrgTx(ctx, async (otx) => {
    const row = await updateAccountRow(otx, id, accountPatch);
    if (!row) return null;
    if (memberIds !== undefined) {
      await replaceAccountMembers(otx, id, memberIds);
    }
    const memberRows = await listAccountMemberDetails(otx, [row.id]);
    return buildAccountFromMemberRows(row, memberRows);
  });
  if (!updated) throw new NotFoundError('Account not found.');
  return updated;
};

export const getAccountMembers = async (ctx: OrgContext, accountId: string) => {
  const o = withOrgDb(ctx);
  const rows = await listAccountMembers(o, accountId);
  if (rows.length === 0) {
    const account = await fetchAccountById(o, accountId);
    if (!account) throw new NotFoundError('Account not found.');
  }
  return rows;
};

export const archiveAccountById = async (ctx: OrgContext, id: string) => {
  const updated = await archiveAccount(withOrgDb(ctx), id);
  if (!updated) throw new NotFoundError('Account not found.');
  return buildAccount(withOrgDb(ctx), updated);
};
