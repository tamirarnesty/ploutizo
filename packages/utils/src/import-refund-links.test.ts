import { describe, expect, it } from 'vitest';
import {
  evaluateImportRefundLinks,
  suggestImportRefundLink,
  sumSelectedRefundsByTarget,
} from './import-refund-links';

const expenseRow = {
  id: 'expense-1',
  reviewType: 'expense' as const,
  parsedType: 'expense' as const,
  reviewAmount: 5000,
  parsedAmount: 5000,
  reviewCategoryId: 'cat-1',
  reviewAssigneeMemberIds: ['member-1'],
  reviewRefundOf: null,
  reviewRefundOfBatchRowId: null,
  selectedForImport: true,
};

const refundRow = (
  overrides: Partial<{
    id: string;
    reviewAmount: number;
    reviewRefundOf: string | null;
    reviewRefundOfBatchRowId: string | null;
  }> = {}
) => ({
  id: 'refund-1',
  reviewType: 'refund' as const,
  parsedType: 'refund' as const,
  reviewAmount: 2000,
  parsedAmount: 2000,
  reviewCategoryId: null,
  reviewAssigneeMemberIds: [],
  reviewRefundOf: null,
  reviewRefundOfBatchRowId: 'expense-1',
  selectedForImport: true,
  ...overrides,
});

describe('sumSelectedRefundsByTarget', () => {
  it('sums selected refunds toward same-import targets', () => {
    const totals = sumSelectedRefundsByTarget([
      expenseRow,
      refundRow({ reviewAmount: 1500 }),
      refundRow({
        id: 'refund-2',
        reviewAmount: 1000,
        reviewRefundOfBatchRowId: 'expense-1',
      }),
    ]);

    expect(totals.get('row:expense-1')).toBe(2500);
  });
});

describe('evaluateImportRefundLinks', () => {
  it('flags cumulative refunds exceeding the target amount', () => {
    const evaluations = evaluateImportRefundLinks(
      [
        expenseRow,
        refundRow({ reviewAmount: 3000 }),
        refundRow({
          id: 'refund-2',
          reviewAmount: 2500,
          reviewRefundOfBatchRowId: 'expense-1',
        }),
      ],
      { targetAccountId: 'account-1' }
    );

    expect(evaluations.get('refund-2')?.issues).toContain('cumulative_exceeds');
  });

  it('validates existing expense targets when facts are provided', () => {
    const evaluations = evaluateImportRefundLinks(
      [
        refundRow({
          reviewRefundOf: 'tx-missing',
          reviewRefundOfBatchRowId: null,
        }),
      ],
      {
        targetAccountId: 'account-1',
        existingExpenses: new Map(),
      }
    );

    expect(evaluations.get('refund-1')?.issues).toContain('missing_target');
  });

  it('flags existing expense targets on another account', () => {
    const evaluations = evaluateImportRefundLinks(
      [
        refundRow({
          reviewRefundOf: 'tx-other-account',
          reviewRefundOfBatchRowId: null,
        }),
      ],
      {
        targetAccountId: 'account-1',
        existingExpenses: new Map([
          [
            'tx-other-account',
            {
              id: 'tx-other-account',
              accountId: 'other-account',
              amount: 5000,
              categoryId: 'cat-1',
              assigneeMemberIds: ['member-1'],
              type: 'expense',
              deleted: false,
            },
          ],
        ]),
      }
    );

    expect(evaluations.get('refund-1')?.issues).toContain('wrong_account');
  });

  it('includes prior refunds from other imports in cumulative cap', () => {
    const evaluations = evaluateImportRefundLinks(
      [expenseRow, refundRow({ reviewAmount: 2000 })],
      {
        targetAccountId: 'account-1',
        priorRefundsByTarget: new Map([['row:expense-1', 3500]]),
      }
    );

    expect(evaluations.get('refund-1')?.issues).toContain('cumulative_exceeds');
  });
});

describe('suggestImportRefundLink', () => {
  it('suggests an existing same-amount expense with a similar description', () => {
    const suggestion = suggestImportRefundLink(
      {
        ...refundRow({ reviewRefundOf: null, reviewRefundOfBatchRowId: null }),
        sourceDescription: 'AMAZON MARKETPLACE',
        parsedDescription: 'AMAZON MARKETPLACE',
      },
      [],
      {
        targetAccountId: 'account-1',
        existingExpenses: [
          {
            id: 'tx-expense',
            accountId: 'account-1',
            amount: 2000,
            description: 'Amazon',
            rawDescription: 'AMAZON MARKETPLACE',
            deleted: false,
          },
        ],
      }
    );

    expect(suggestion).toEqual({
      kind: 'existing',
      transactionId: 'tx-expense',
      batchRowId: null,
      explanation:
        'Suggested refund of an existing expense with the same amount.',
    });
  });

  it('still returns a current suggestion when the user already saved a different link', () => {
    const suggestion = suggestImportRefundLink(
      {
        ...refundRow({
          reviewRefundOf: 'tx-saved',
          reviewRefundOfBatchRowId: null,
        }),
        sourceDescription: 'AMAZON MARKETPLACE',
        parsedDescription: 'AMAZON MARKETPLACE',
      },
      [],
      {
        targetAccountId: 'account-1',
        existingExpenses: [
          {
            id: 'tx-expense',
            accountId: 'account-1',
            amount: 2000,
            description: 'Amazon',
            rawDescription: 'AMAZON MARKETPLACE',
            deleted: false,
          },
        ],
      }
    );

    expect(suggestion?.transactionId).toBe('tx-expense');
  });

  it('does not suggest a soft-deleted or other-account expense', () => {
    const suggestion = suggestImportRefundLink(
      {
        ...refundRow({ reviewRefundOf: null, reviewRefundOfBatchRowId: null }),
        sourceDescription: 'AMAZON MARKETPLACE',
        parsedDescription: 'AMAZON MARKETPLACE',
      },
      [],
      {
        targetAccountId: 'account-1',
        existingExpenses: [
          {
            id: 'tx-deleted',
            accountId: 'account-1',
            amount: 2000,
            description: 'Amazon',
            rawDescription: 'AMAZON MARKETPLACE',
            deleted: true,
          },
          {
            id: 'tx-other',
            accountId: 'other-card',
            amount: 2000,
            description: 'Amazon',
            rawDescription: 'AMAZON MARKETPLACE',
            deleted: false,
          },
        ],
      }
    );

    expect(suggestion).toBeNull();
  });
});

describe('matched same-import refunds', () => {
  const matchedExpenseRow = {
    ...expenseRow,
    reviewMatchedTransactionId: 'tx-9',
  };
  const matchedExpenseFact = (amount: number) => ({
    id: 'tx-9',
    accountId: 'account-1',
    amount,
    categoryId: 'cat-1',
    assigneeMemberIds: ['member-1'],
    type: 'expense',
    deleted: false,
  });

  it('sums same-import refunds under the matched transaction key', () => {
    const totals = sumSelectedRefundsByTarget([
      matchedExpenseRow,
      refundRow({ reviewAmount: 2000 }),
    ]);

    expect(totals.get('tx:tx-9')).toBe(2000);
    expect(totals.has('row:expense-1')).toBe(false);
  });

  it('takes a matched target with no category or assignees of its own', () => {
    const evaluation = evaluateImportRefundLinks(
      [
        {
          ...matchedExpenseRow,
          reviewCategoryId: null,
          reviewAssigneeMemberIds: [],
        },
        refundRow(),
      ],
      {
        targetAccountId: 'account-1',
        existingExpenses: new Map([['tx-9', matchedExpenseFact(5000)]]),
      }
    ).get('refund-1');

    expect(evaluation?.issues).toEqual([]);
    expect(evaluation?.inheritedCategoryId).toBe(
      matchedExpenseFact(5000).categoryId
    );
  });

  it('counts prior external refunds against a matched target', () => {
    const evaluations = evaluateImportRefundLinks(
      [matchedExpenseRow, refundRow({ reviewAmount: 2000 })],
      {
        targetAccountId: 'account-1',
        existingExpenses: new Map([['tx-9', matchedExpenseFact(5000)]]),
        priorRefundsByTarget: new Map([['tx:tx-9', 3500]]),
      }
    );

    expect(evaluations.get('refund-1')?.issues).toContain('cumulative_exceeds');
  });

  it('caps by the matched expense amount when it is below the row amount', () => {
    const evaluations = evaluateImportRefundLinks(
      [matchedExpenseRow, refundRow({ reviewAmount: 4000 })],
      {
        targetAccountId: 'account-1',
        existingExpenses: new Map([['tx-9', matchedExpenseFact(1000)]]),
      }
    );

    expect(evaluations.get('refund-1')?.issues).toContain('cumulative_exceeds');
  });

  it('allows refunds up to the matched expense amount above the row amount', () => {
    const evaluations = evaluateImportRefundLinks(
      [
        { ...matchedExpenseRow, reviewAmount: 1000, parsedAmount: 1000 },
        refundRow({ reviewAmount: 4000 }),
      ],
      {
        targetAccountId: 'account-1',
        existingExpenses: new Map([['tx-9', matchedExpenseFact(5000)]]),
      }
    );

    expect(evaluations.get('refund-1')?.valid).toBe(true);
  });

  it('accumulates explicit and same-import refunds under one matched key', () => {
    const evaluations = evaluateImportRefundLinks(
      [
        matchedExpenseRow,
        refundRow({
          id: 'refund-explicit',
          reviewAmount: 2000,
          reviewRefundOf: 'tx-9',
          reviewRefundOfBatchRowId: null,
        }),
        refundRow({ id: 'refund-same-import', reviewAmount: 2000 }),
      ],
      {
        targetAccountId: 'account-1',
        existingExpenses: new Map([['tx-9', matchedExpenseFact(5000)]]),
        priorRefundsByTarget: new Map([['tx:tx-9', 1500]]),
      }
    );

    expect(evaluations.get('refund-explicit')?.issues).toContain(
      'cumulative_exceeds'
    );
    expect(evaluations.get('refund-same-import')?.issues).toContain(
      'cumulative_exceeds'
    );
  });

  it('keeps dual-link rows invalid with explicit winning the cumulative key', () => {
    const evaluations = evaluateImportRefundLinks(
      [matchedExpenseRow, refundRow({ reviewRefundOf: 'tx-9' })],
      {
        targetAccountId: 'account-1',
        existingExpenses: new Map([['tx-9', matchedExpenseFact(5000)]]),
      }
    );

    const evaluation = evaluations.get('refund-1');
    expect(evaluation?.valid).toBe(false);
    expect(evaluation?.issues).toContain('dual_link');
  });

  it('excludes matched refund rows from draft totals', () => {
    const matchedRefundRow = {
      ...refundRow({ id: 'refund-matched', reviewAmount: 6000 }),
      reviewMatchedTransactionId: 'tx-refund-1',
    };
    const totals = sumSelectedRefundsByTarget([
      matchedExpenseRow,
      matchedRefundRow,
      refundRow({ id: 'refund-new', reviewAmount: 4000 }),
    ]);

    expect(totals.get('tx:tx-9')).toBe(4000);
  });

  it('does not double-count a matched refund against prior totals', () => {
    const matchedRefundRow = {
      ...refundRow({ id: 'refund-matched', reviewAmount: 6000 }),
      reviewMatchedTransactionId: 'tx-refund-1',
    };
    const evaluations = evaluateImportRefundLinks(
      [
        matchedExpenseRow,
        matchedRefundRow,
        refundRow({ id: 'refund-new', reviewAmount: 4000 }),
      ],
      {
        targetAccountId: 'account-1',
        existingExpenses: new Map([['tx-9', matchedExpenseFact(10000)]]),
        priorRefundsByTarget: new Map([['tx:tx-9', 6000]]),
      }
    );

    expect(evaluations.get('refund-new')?.valid).toBe(true);
    expect(evaluations.get('refund-matched')?.issues).not.toContain(
      'cumulative_exceeds'
    );
  });
});
