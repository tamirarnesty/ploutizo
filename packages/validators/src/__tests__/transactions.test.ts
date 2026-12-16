import { describe, expect, it } from 'vitest';
import {
  createTransactionSchema,
  patchTransactionSchema,
  transactionListQuerySchema,
} from '../transactions';

const memberId = '550e8400-e29b-41d4-a716-446655440003';

const assignee = (amountCents = 1000, percentage = 100) => ({
  memberId,
  amountCents,
  percentage,
});

const categoryId = '550e8400-e29b-41d4-a716-446655440099';
const baseFields = {
  accountId: '550e8400-e29b-41d4-a716-446655440000',
  amount: 1000,
  date: '2024-01-15',
  description: 'Test transaction',
  categoryId,
  assignees: [assignee()],
};

const validExpense = { ...baseFields, type: 'expense' as const };

describe('createTransactionSchema — common field constraints', () => {
  it.each([
    ['zero amount', { amount: 0 }],
    ['negative amount', { amount: -100 }],
    ['fractional amount', { amount: 1.5 }],
    ['ISO datetime as date', { date: '2024-01-01T00:00:00Z' }],
    ['US-format date', { date: '01/15/2024' }],
    ['unknown transaction type', { type: 'unknown_type' }],
  ] as const)('rejects %s', (_label, override) => {
    expect(
      createTransactionSchema.safeParse({ ...validExpense, ...override })
        .success
    ).toBe(false);
  });
});

describe('VAL-01 — baseTransactionSchema field changes', () => {
  it('rejects expense without assignees', () => {
    const { assignees: _omit, ...withoutAssignees } = baseFields;
    const result = createTransactionSchema.safeParse({
      ...withoutAssignees,
      type: 'expense',
    });
    expect(result.success).toBe(false);
  });

  it('rejects assignee row without percentage', () => {
    const result = createTransactionSchema.safeParse({
      ...baseFields,
      type: 'expense',
      assignees: [{ memberId, amountCents: baseFields.amount }],
    });
    expect(result.success).toBe(false);
  });

  it('accepts payload with notes as optional string', () => {
    const result = createTransactionSchema.safeParse({
      ...baseFields,
      type: 'expense',
      notes: 'coffee run',
    });
    expect(result.success).toBe(true);
  });
});

describe('VAL-02 — transferTransactionSchema field rename', () => {
  it('rejects transfer payload with old toAccountId field (no counterpartAccountId)', () => {
    const result = createTransactionSchema.safeParse({
      ...baseFields,
      type: 'transfer',
      toAccountId: '550e8400-e29b-41d4-a716-446655440002',
    });
    expect(result.success).toBe(false);
  });

  it('accepts transfer payload with counterpartAccountId', () => {
    const result = createTransactionSchema.safeParse({
      ...baseFields,
      type: 'transfer',
      counterpartAccountId: '550e8400-e29b-41d4-a716-446655440002',
    });
    expect(result.success).toBe(true);
  });
});

describe('VAL-04 — all types require assignees', () => {
  it('rejects settlement with assignees: []', () => {
    const result = createTransactionSchema.safeParse({
      ...baseFields,
      type: 'settlement',
      counterpartAccountId: '550e8400-e29b-41d4-a716-446655440002',
      assignees: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects refund without assignees', () => {
    const { assignees: _omit, ...withoutAssignees } = baseFields;
    const result = createTransactionSchema.safeParse({
      ...withoutAssignees,
      type: 'refund',
    });
    expect(result.success).toBe(false);
  });

  it('accepts refund with one assignee matching amount', () => {
    const result = createTransactionSchema.safeParse({
      ...baseFields,
      type: 'refund',
    });
    expect(result.success).toBe(true);
  });

  it('rejects income without assignees', () => {
    const { assignees: _omit, ...withoutAssignees } = baseFields;
    expect(
      createTransactionSchema.safeParse({
        ...withoutAssignees,
        type: 'income',
        incomeType: 'direct_deposit',
      }).success
    ).toBe(false);
  });

  it('rejects refund with assignees: []', () => {
    const result = createTransactionSchema.safeParse({
      ...baseFields,
      type: 'refund',
      assignees: [],
    });
    expect(result.success).toBe(false);
  });
});

describe('VAL-05 — patchTransactionSchema', () => {
  it('rejects expense PATCH without assignees', () => {
    const { assignees: _omit, ...withoutAssignees } = baseFields;
    const result = patchTransactionSchema.safeParse({
      ...withoutAssignees,
      type: 'expense',
    });
    expect(result.success).toBe(false);
  });
});

describe('createTransactionSchema — category + import provenance', () => {
  it('accepts settlement without categoryId and with optional Bill Payment category', () => {
    const { categoryId: _omit, ...withoutCategory } = baseFields;
    expect(
      createTransactionSchema.safeParse({
        ...withoutCategory,
        type: 'settlement',
        counterpartAccountId: '550e8400-e29b-41d4-a716-446655440002',
      }).success
    ).toBe(true);
    expect(
      createTransactionSchema.safeParse({
        ...baseFields,
        type: 'settlement',
        counterpartAccountId: '550e8400-e29b-41d4-a716-446655440002',
      }).success
    ).toBe(true);
  });

  it('accepts import provenance on expense writes', () => {
    const result = createTransactionSchema.safeParse({
      ...baseFields,
      type: 'expense',
      importBatchId: '550e8400-e29b-41d4-a716-446655440010',
      rawDescription: 'COFFEE SHOP #42',
      externalId: 'visa-1001',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toMatchObject({
        importBatchId: '550e8400-e29b-41d4-a716-446655440010',
        rawDescription: 'COFFEE SHOP #42',
        externalId: 'visa-1001',
      });
    }
  });

  it('strips import provenance from PATCH payloads', () => {
    const result = patchTransactionSchema.safeParse({
      ...baseFields,
      type: 'expense',
      importBatchId: '550e8400-e29b-41d4-a716-446655440010',
      rawDescription: 'COFFEE SHOP #42',
      externalId: 'visa-1001',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty('importBatchId');
      expect(result.data).not.toHaveProperty('rawDescription');
      expect(result.data).not.toHaveProperty('externalId');
    }
  });
});

describe('transactionListQuerySchema', () => {
  const batchId = '550e8400-e29b-41d4-a716-446655440040';

  it('defaults paging and sort when absent', () => {
    const result = transactionListQuerySchema.parse({});
    expect(result.page).toBe(1);
    expect(result.limit).toBe(50);
    expect(result.sort).toBe('date');
    expect(result.order).toBe('desc');
    expect(result.types).toBeUndefined();
    expect(result.importLink).toBeUndefined();
  });

  it('floors page, clamps limit, and falls back on non-numeric values', () => {
    expect(transactionListQuerySchema.parse({ page: '2.9' }).page).toBe(2);
    expect(transactionListQuerySchema.parse({ page: 'abc' }).page).toBe(1);
    expect(transactionListQuerySchema.parse({ limit: '999' }).limit).toBe(200);
    expect(transactionListQuerySchema.parse({ limit: 'xyz' }).limit).toBe(50);
    expect(transactionListQuerySchema.parse({ limit: '0' }).limit).toBe(1);
  });

  it('falls back to date/desc for unknown sort and order', () => {
    const result = transactionListQuerySchema.parse({
      sort: 'bogus',
      order: 'sideways',
    });
    expect(result.sort).toBe('date');
    expect(result.order).toBe('desc');
  });

  it('splits comma filters into distinct trimmed lists', () => {
    const result = transactionListQuerySchema.parse({
      type: 'expense, income,expense',
      accountId: 'a,,b,',
      assigneeId: '',
      search: '  groceries  ',
    });
    expect(result.types).toEqual(['expense', 'income']);
    expect(result.accountIds).toEqual(['a', 'b']);
    expect(result.assigneeIds).toBeUndefined();
    expect(result.search).toBe('groceries');
  });

  it('reads a blank search as undefined', () => {
    expect(
      transactionListQuerySchema.parse({ search: '   ' }).search
    ).toBeUndefined();
  });

  it('pairs importBatchId and importOutcome into importLink', () => {
    const result = transactionListQuerySchema.parse({
      importBatchId: batchId,
      importOutcome: 'matched',
    });
    expect(result.importLink).toEqual({
      batchId,
      outcome: 'matched',
    });
  });

  it.each([
    ['unknown transaction type', { type: 'expense,bogus' }],
    ['unknown date operator', { dateRange_op: 'bogus' }],
    ['malformed dateFrom', { dateFrom: '2026-13-01' }],
    ['malformed dateTo', { dateTo: '01/31/2026' }],
    ['partial import link', { importBatchId: batchId }],
    [
      'unknown import outcome',
      { importBatchId: batchId, importOutcome: 'skipped' },
    ],
    [
      'non-uuid import batch',
      { importBatchId: 'batch_1', importOutcome: 'created' },
    ],
  ])('rejects %s', (_label, query) => {
    expect(transactionListQuerySchema.safeParse(query).success).toBe(false);
  });
});
