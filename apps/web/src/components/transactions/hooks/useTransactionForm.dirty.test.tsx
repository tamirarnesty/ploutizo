import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { lrmSplit } from '@ploutizo/utils/assignee-split';
import { formatGeneratedTransactionDescriptionFromAccounts } from '@ploutizo/utils/transaction-policy';
import type { Account, TransactionRow } from '@ploutizo/validators';
import { buildDefaultValues, useTransactionForm } from './useTransactionForm';

const accounts: Account[] = [
  {
    id: 'card-1',
    orgId: 'org-1',
    name: 'Amex Cobalt',
    type: 'credit_card',
    institutionId: null,
    lastFour: null,
    statementDueDay: null,
    archivedAt: null,
    createdAt: '',
    updatedAt: '',
    owners: [],
  },
  {
    id: 'bank-1',
    orgId: 'org-1',
    name: 'Emily WS',
    type: 'chequing',
    institutionId: null,
    lastFour: null,
    statementDueDay: null,
    archivedAt: null,
    createdAt: '',
    updatedAt: '',
    owners: [],
  },
];

const settlementTransaction = (): TransactionRow =>
  ({
    id: 'tx-settlement-1',
    orgId: 'org-1',
    type: 'settlement',
    amount: 1976,
    date: '2026-06-04',
    description: 'Settlement from Emily WS to Amex Cobalt',
    categoryId: null,
    categoryName: null,
    categoryIcon: null,
    categoryColour: null,
    accountId: 'card-1',
    accountName: 'Amex Cobalt',
    accountType: 'credit_card',
    refundOf: null,
    incomeType: null,
    counterpartAccountId: 'bank-1',
    counterpartAccountName: 'Emily WS',
    rawDescription: null,
    externalId: null,
    notes: 'pay bill',
    refundOfId: null,
    refundOfDate: null,
    refundOfAmountCents: null,
    importBatchId: null,
    recurringTemplateId: null,
    deletedAt: null,
    createdAt: '2026-06-04T00:00:00.000Z',
    updatedAt: '2026-06-04T00:00:00.000Z',
    assignees: [
      {
        transactionId: 'tx-settlement-1',
        memberId: 'member-emily',
        amountCents: 1976,
        percentage: 100,
        firstName: 'Emily Gauvreau',
        lastName: null,
        email: 'Emily Gauvreau@example.com',
        imageUrl: null,
      },
    ],
    tags: [],
  }) as TransactionRow;

const createMutation = () => ({ mutate: vi.fn(), isPending: false });
const updateMutation = () => ({ mutate: vi.fn(), isPending: false });

describe('useTransactionForm pristine state on edit mount', () => {
  it('stays at default values for a settlement after locked-description sync', async () => {
    const transaction = settlementTransaction();
    const { result } = renderHook(() =>
      useTransactionForm({
        transaction,
        accounts,
        onClose: vi.fn(),
        createMutation: createMutation() as never,
        updateMutation: updateMutation() as never,
      })
    );

    const locked = formatGeneratedTransactionDescriptionFromAccounts(
      {
        type: 'settlement',
        accountId: 'card-1',
        counterpartAccountId: 'bank-1',
        refundOf: '',
        accountName: 'Amex Cobalt',
        counterpartAccountName: 'Emily WS',
      },
      accounts
    );

    await act(() => {
      const field = result.current.form.getFieldInfo('description');
      if (locked && result.current.form.state.values.description !== locked) {
        result.current.form.setFieldValue('description', locked);
      }
      return Promise.resolve();
    });

    await waitFor(() => {
      expect(result.current.form.state.isDefaultValue).toBe(true);
    });
    expect(result.current.form.state.isDirty).toBe(false);
  });

  it('stays pristine when assignees are re-synced via lrmSplit on mount', async () => {
    const transaction = settlementTransaction();
    const { result } = renderHook(() =>
      useTransactionForm({
        transaction,
        accounts,
        onClose: vi.fn(),
        createMutation: createMutation() as never,
        updateMutation: updateMutation() as never,
      })
    );

    const split = lrmSplit(1976, ['member-emily']);

    await act(() => {
      result.current.form.setFieldValue('assignees', split);
      return Promise.resolve();
    });

    await waitFor(() => {
      expect(result.current.form.state.isDefaultValue).toBe(true);
    });
  });

  it('flips isDefaultValue synchronously when description departs from and returns to the default', () => {
    const transaction = settlementTransaction();
    const { result } = renderHook(() =>
      useTransactionForm({
        transaction,
        accounts,
        onClose: vi.fn(),
        createMutation: createMutation() as never,
        updateMutation: updateMutation() as never,
      })
    );

    act(() => {
      result.current.form.setFieldValue(
        'description',
        `${transaction.description} suffix`
      );
      expect(result.current.form.state.isDefaultValue).toBe(false);
    });

    act(() => {
      result.current.form.setFieldValue('description', transaction.description);
      expect(result.current.form.state.isDefaultValue).toBe(true);
    });
  });
});
