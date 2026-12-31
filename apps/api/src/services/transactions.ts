import { withOrgDb, withOrgTx } from '@ploutizo/db/org';
import type { OrgContext, OrgTx } from '@ploutizo/db/org';
import type { UpdateTransactionServiceInput } from '@ploutizo/validators';
import type { TransactionListParams } from '@/data/transactions';
import type { TransactionWriteAccounts } from '@/services/transaction-write-planner';
import { assertOrgWriteReferences } from '@/lib/assertOrgWriteReferences';
import { NotFoundError } from '@/lib/errors';
import {
  countOrgTransactions,
  enrichOrgTransactions,
  fetchTransactionById,
  listOrgTransactions,
  replaceTransactionAssignees,
  replaceTransactionTags,
  restoreTransactionById,
  softDeleteTransactionById,
  transactionExistsInOrg,
  updateTransactionRow,
} from '@/data/transactions';
import { fetchAccountWriteReference } from '@/data/accounts';
import {
  assertArchivedAccountAvailability,
  assertTransactionAccountPolicy,
  assertTransactionWriteOrgRefs,
  planUpdateTransactionWrite,
  runTransactionWrite,
} from '@/services/transaction-write-planner';

const TRANSACTION_WRITE_ACCOUNT_REF_OPTIONS = {
  requireActive: false,
  forUpdate: true,
} as const;

const loadTransactionWriteReferences = async (
  otx: OrgTx,
  data: {
    accountId: string;
    counterpartAccountId?: string | null;
    refundOf?: string | null;
    categoryId?: string | null;
    tagIds?: string[];
    assignees?: { memberId: string }[];
  }
): Promise<TransactionWriteAccounts> => {
  const counterpartId = data.counterpartAccountId ?? null;
  // Lock in stable id order so concurrent opposite-direction writes cannot deadlock.
  const idsToLock =
    counterpartId && counterpartId !== data.accountId
      ? [data.accountId, counterpartId].sort()
      : [data.accountId];

  const refs = new Map<string, TransactionWriteAccounts['account']>();
  for (const accountId of idsToLock) {
    const loaded = await fetchAccountWriteReference(
      otx,
      accountId,
      TRANSACTION_WRITE_ACCOUNT_REF_OPTIONS
    );
    if (!loaded) {
      throw new NotFoundError('Account not found');
    }
    refs.set(accountId, loaded);
  }

  const account = refs.get(data.accountId);
  if (!account) {
    throw new NotFoundError('Account not found');
  }

  const counterpartAccount =
    counterpartId === null
      ? null
      : counterpartId === data.accountId
        ? account
        : (refs.get(counterpartId) ?? null);
  if (counterpartId !== null && !counterpartAccount) {
    throw new NotFoundError('Account not found');
  }

  if (data.refundOf) {
    if (!(await transactionExistsInOrg(otx, data.refundOf))) {
      throw new NotFoundError('Transaction not found');
    }
  }

  await assertOrgWriteReferences(otx, {
    categoryId: data.categoryId,
    tagIds: data.tagIds,
    memberIds: data.assignees?.map((assignee) => assignee.memberId),
  });

  return { account, counterpartAccount };
};

export const listTransactions = async (
  ctx: OrgContext,
  params: TransactionListParams
) => {
  const o = withOrgDb(ctx);
  const [baseRows, total] = await Promise.all([
    listOrgTransactions(o, params),
    countOrgTransactions(o, params),
  ]);
  const { assigneeMap, tagMap } = await enrichOrgTransactions(o, baseRows);
  const data = baseRows.map((row) => ({
    ...row,
    assignees: assigneeMap[row.id] ?? [],
    tags: tagMap[row.id] ?? [],
  }));
  return { data, total, page: params.page, limit: params.limit };
};

export const getTransaction = async (ctx: OrgContext, id: string) => {
  const o = withOrgDb(ctx);
  const row = await fetchTransactionById(o, id);
  if (!row) throw new NotFoundError('Transaction not found.');
  const { assigneeMap, tagMap } = await enrichOrgTransactions(o, [row]);
  return {
    ...row,
    assignees: assigneeMap[row.id] ?? [],
    tags: tagMap[row.id] ?? [],
  };
};

export const updateTransaction = async (
  ctx: OrgContext,
  id: string,
  data: UpdateTransactionServiceInput
) => {
  await assertTransactionWriteOrgRefs(withOrgDb(ctx), data);

  return withOrgTx(ctx, async (otx) => {
    const row = await fetchTransactionById(otx, id);
    if (!row) throw new NotFoundError('Transaction not found.');

    const writeReferences = await loadTransactionWriteReferences(otx, {
      accountId: data.accountId,
      counterpartAccountId:
        'counterpartAccountId' in data ? data.counterpartAccountId : undefined,
      refundOf: 'refundOf' in data ? data.refundOf : undefined,
      categoryId: 'categoryId' in data ? data.categoryId : undefined,
      tagIds: data.tagIds,
      assignees: data.assignees,
    });
    assertTransactionAccountPolicy(data.type, writeReferences);
    assertArchivedAccountAvailability(data.date, writeReferences);

    const needsPersistedAssignees = data.assignees === undefined;

    let existingAssignees: readonly { amountCents: number }[] = [];
    if (needsPersistedAssignees) {
      const { assigneeMap } = await enrichOrgTransactions(otx, [row]);
      existingAssignees = (assigneeMap[row.id] ?? []) as readonly {
        amountCents: number;
      }[];
    }

    const { updateData, tagIds, normalizedAssignees } =
      planUpdateTransactionWrite(data, existingAssignees);

    const updated = await runTransactionWrite(() =>
      updateTransactionRow(otx, id, updateData)
    );

    if (!updated) throw new NotFoundError('Transaction not found.');

    if (normalizedAssignees !== undefined) {
      await replaceTransactionAssignees(otx, id, normalizedAssignees);
    }

    if (tagIds !== undefined) {
      await replaceTransactionTags(otx, id, tagIds);
    }

    return updated;
  });
};

export const deleteTransaction = async (
  ctx: OrgContext,
  id: string
): Promise<{ id: string }> => {
  const result = await softDeleteTransactionById(withOrgDb(ctx), id);
  if (!result) throw new NotFoundError('Transaction not found.');
  return result;
};

export const restoreTransaction = async (
  ctx: OrgContext,
  id: string
): Promise<{ id: string }> => {
  const result = await runTransactionWrite(() =>
    restoreTransactionById(withOrgDb(ctx), id)
  );
  if (!result) throw new NotFoundError('Transaction not found.');
  return result;
};
