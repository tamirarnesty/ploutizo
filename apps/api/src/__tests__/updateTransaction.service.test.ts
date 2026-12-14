import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@ploutizo/db';
import { legacyOrgDb } from '@ploutizo/db/org';
import { DomainError, NotFoundError } from '@/lib/errors';
import { restoreTransaction, updateTransaction } from '@/services/transactions';
import {
  enrichOrgTransactions,
  fetchTransactionById,
  replaceTransactionAssignees,
  replaceTransactionTags,
  restoreTransactionById,
  updateTransactionRow,
} from '@/data/transactions';

const TXN_ID = '550e8400-e29b-41d4-a716-446655440010';
const ORG_ID = 'org_test123';
const ACCOUNT_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const MEMBER_A = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';
const MEMBER_B = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a13';

const CATEGORY_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a14';

const mockTx = { __mockTx: true as const };

const baseTxRow = {
  id: TXN_ID,
  orgId: ORG_ID,
  type: 'expense' as const,
  amount: 5000,
  date: '2026-01-15',
  accountId: ACCOUNT_ID,
  description: 'Groceries',
  categoryId: CATEGORY_ID,
};

const expensePayload = {
  type: 'expense' as const,
  accountId: ACCOUNT_ID,
  amount: 5000,
  date: '2026-01-15',
  description: 'Groceries',
  categoryId: CATEGORY_ID,
  assignees: [
    { memberId: MEMBER_A, amountCents: 3000, percentage: 60 },
    { memberId: MEMBER_B, amountCents: 2000, percentage: 40 },
  ],
};

const amountOnlyPayload = {
  type: 'expense' as const,
  accountId: ACCOUNT_ID,
  amount: 5000,
  date: '2026-01-15',
  description: 'Groceries',
  categoryId: CATEGORY_ID,
};

vi.mock('@ploutizo/db/org', async (importOriginal) => {
  const actual = await importOriginal();
  if (typeof actual !== 'object' || actual === null) {
    throw new Error('Unexpected @ploutizo/db/org module shape.');
  }
  const mod = actual as { legacyOrgDb: typeof legacyOrgDb };
  return { ...actual, legacyOrgDb: vi.fn(mod.legacyOrgDb) };
});

vi.mock('@ploutizo/db', () => ({
  db: {
    transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
      fn(mockTx)
    ),
  },
}));

vi.mock('@/data/transactions', () => ({
  fetchTransactionById: vi.fn(),
  enrichOrgTransactions: vi.fn(),
  updateTransactionRow: vi.fn(),
  replaceTransactionAssignees: vi.fn(),
  replaceTransactionTags: vi.fn(),
  restoreTransactionById: vi.fn(),
  transactionExistsInOrg: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/data/accounts', () => ({
  fetchAccountWriteReference: vi.fn().mockResolvedValue({
    id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    type: 'chequing',
    archivedAt: null,
  }),
}));

vi.mock('@/data/categories', () => ({
  categoryExistsInOrg: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/data/org-members', () => ({
  allOrgMembersInOrg: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/data/tags', () => ({
  allTagsInOrg: vi.fn().mockResolvedValue(true),
}));

const txHandle = () => {
  const results = vi.mocked(legacyOrgDb).mock.results;
  const calls = vi.mocked(legacyOrgDb).mock.calls;
  const index = calls.findIndex(
    ([orgId, tx]) => orgId === ORG_ID && (tx as unknown) === mockTx
  );
  if (index === -1) {
    throw new Error('expected legacyOrgDb called with (ORG_ID, mockTx)');
  }
  return results[index].value;
};

const expectTxConsistentReads = () => {
  expect(legacyOrgDb).toHaveBeenCalledWith(ORG_ID, mockTx);
  expect(fetchTransactionById).toHaveBeenCalledWith(txHandle(), TXN_ID);
  expect(enrichOrgTransactions).toHaveBeenCalledWith(txHandle(), [baseTxRow]);
};

describe('updateTransaction — PATCH split-sum validation', () => {
  beforeEach(() => {
    vi.mocked(db.transaction).mockClear();
    vi.mocked(legacyOrgDb).mockClear();
    vi.mocked(fetchTransactionById).mockReset();
    vi.mocked(enrichOrgTransactions).mockReset();
    vi.mocked(updateTransactionRow).mockReset();
    vi.mocked(replaceTransactionAssignees).mockReset();
    vi.mocked(replaceTransactionTags).mockReset();
    vi.mocked(restoreTransactionById).mockReset();

    vi.mocked(fetchTransactionById).mockResolvedValue(baseTxRow as never);
    vi.mocked(updateTransactionRow).mockResolvedValue({
      ...baseTxRow,
      amount: 6000,
    } as never);
  });

  it('rejects amount-only PATCH when persisted assignees no longer sum to new amount', async () => {
    vi.mocked(enrichOrgTransactions).mockResolvedValue({
      assigneeMap: {
        [TXN_ID]: [
          { memberId: MEMBER_A, amountCents: 3000 },
          { memberId: MEMBER_B, amountCents: 2000 },
        ],
      },
      tagMap: { [TXN_ID]: [] },
    } as never);

    await expect(
      updateTransaction(ORG_ID, TXN_ID, {
        ...amountOnlyPayload,
        amount: 6000,
      })
    ).rejects.toThrow('Assignee amounts must sum to transaction amount');

    expect(updateTransactionRow).not.toHaveBeenCalled();
    expect(replaceTransactionAssignees).not.toHaveBeenCalled();
    expectTxConsistentReads();
  });

  it('allows amount-only PATCH when persisted assignees sum to new amount', async () => {
    vi.mocked(enrichOrgTransactions).mockResolvedValue({
      assigneeMap: {
        [TXN_ID]: [
          { memberId: MEMBER_A, amountCents: 3600 },
          { memberId: MEMBER_B, amountCents: 2400 },
        ],
      },
      tagMap: { [TXN_ID]: [] },
    } as never);

    const result = await updateTransaction(ORG_ID, TXN_ID, {
      ...amountOnlyPayload,
      amount: 6000,
    });

    expect(result).toMatchObject({ amount: 6000 });
    expect(updateTransactionRow).toHaveBeenCalled();
    expect(replaceTransactionAssignees).not.toHaveBeenCalled();
    expectTxConsistentReads();
  });

  it('validates payload assignees when provided on PATCH without loading persisted rows', async () => {
    await expect(
      updateTransaction(ORG_ID, TXN_ID, {
        ...expensePayload,
        amount: 5000,
        assignees: [
          { memberId: MEMBER_A, amountCents: 3000, percentage: 50 },
          { memberId: MEMBER_B, amountCents: 3000, percentage: 50 },
        ],
      })
    ).rejects.toThrow('Assignee amounts must sum to transaction amount');

    expect(updateTransactionRow).not.toHaveBeenCalled();
    expect(fetchTransactionById).toHaveBeenCalledWith(txHandle(), TXN_ID);
    expect(enrichOrgTransactions).not.toHaveBeenCalled();
  });

  it('rejects duplicate member ids on PATCH before any write', async () => {
    const error = await updateTransaction(ORG_ID, TXN_ID, {
      ...expensePayload,
      assignees: [
        { memberId: MEMBER_A, amountCents: 2500, percentage: 50 },
        { memberId: MEMBER_A, amountCents: 2500, percentage: 50 },
      ],
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).statusCode).toBe(400);
    expect(updateTransactionRow).not.toHaveBeenCalled();
    expect(replaceTransactionAssignees).not.toHaveBeenCalled();
  });

  it('replaces assignees after successful split validation without loading persisted rows', async () => {
    const newAssignees = [
      { memberId: MEMBER_A, amountCents: 3000, percentage: 60 },
      { memberId: MEMBER_B, amountCents: 2000, percentage: 40 },
    ];

    await updateTransaction(ORG_ID, TXN_ID, {
      ...expensePayload,
      assignees: newAssignees,
    });

    expect(updateTransactionRow).toHaveBeenCalledWith(
      txHandle(),
      TXN_ID,
      expect.objectContaining({
        type: 'expense',
        categoryId: CATEGORY_ID,
        counterpartAccountId: null,
        refundOf: null,
        incomeType: null,
      })
    );
    expect(replaceTransactionAssignees).toHaveBeenCalledWith(
      txHandle(),
      TXN_ID,
      newAssignees
    );
    expect(fetchTransactionById).toHaveBeenCalledWith(txHandle(), TXN_ID);
    expect(enrichOrgTransactions).not.toHaveBeenCalled();
  });

  it('throws NotFoundError when transaction is not found before validation', async () => {
    vi.mocked(fetchTransactionById).mockResolvedValueOnce(null as never);

    await expect(
      updateTransaction(ORG_ID, TXN_ID, expensePayload)
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(enrichOrgTransactions).not.toHaveBeenCalled();
    expect(updateTransactionRow).not.toHaveBeenCalled();
  });

  it('maps an active external-id conflict during update to a domain conflict', async () => {
    vi.mocked(updateTransactionRow).mockRejectedValueOnce({
      code: '23505',
      constraint: 'transactions_active_account_external_id_idx',
    });

    const error = await updateTransaction(ORG_ID, TXN_ID, expensePayload).catch(
      (caught: unknown) => caught
    );

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).statusCode).toBe(409);
    expect((error as DomainError).code).toBe('EXTERNAL_ID_CONFLICT');
  });

  it('maps an active external-id conflict during restore to a domain conflict', async () => {
    vi.mocked(restoreTransactionById).mockRejectedValueOnce({
      code: '23505',
      constraint: 'transactions_active_account_external_id_idx',
    });

    const error = await restoreTransaction(ORG_ID, TXN_ID).catch(
      (caught: unknown) => caught
    );

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).statusCode).toBe(409);
    expect((error as DomainError).code).toBe('EXTERNAL_ID_CONFLICT');
  });
});
