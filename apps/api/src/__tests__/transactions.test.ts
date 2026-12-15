import { describe, expect, it, vi } from 'vitest';
import { DomainError, NotFoundError } from '../lib/errors';
import { transactionsRouter } from '../routes/transactions';
import { createTransaction } from '../services/transaction-create';
import {
  deleteTransaction,
  getTransaction,
  listTransactions,
  restoreTransaction,
  updateTransaction,
} from '../services/transactions';
import { createRouteTestApp } from './testUtils';
import type { TransactionListParams } from '../data/transactions';
import type { MockDbTransactionClient } from './testUtils';

// Re-import mocked service functions so per-test overrides work

// Mock transaction row — exported so Wave 1/Wave 2 plans can import when filling in stubs
export const mockTxRow = {
  id: 'txn_1',
  orgId: 'org_test123',
  type: 'expense' as const,
  amount: 5000,
  date: '2026-01-15',
  accountId: 'acct_1',
  accountName: 'Chequing',
  accountType: 'chequing',
  description: null,
  merchant: null,
  categoryId: null,
  categoryName: null,
  categoryIcon: null,
  refundOf: null,
  incomeType: null,
  incomeSource: null,
  toAccountId: null,
  settledAccountId: null,
  investmentType: null,
  importBatchId: null,
  recurringTemplateId: null,
  deletedAt: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

// Mock @clerk/hono so getAuth returns a known orgId — identical to accounts.test.ts
vi.mock('@clerk/hono', () => ({
  getAuth: vi.fn(() => ({ orgId: 'org_test123' })),
}));

// Mock @ploutizo/db — extends accounts.test.ts pattern to cover:
//   - base list query: select → from → leftJoin (×2) → where → orderBy → limit → offset
//   - sub-queries: select → from → innerJoin → where (resolves immediately)
//   - db.transaction with multi-table writes (insert, delete, update)
vi.mock('@ploutizo/db', () => ({
  db: {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        leftJoin: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnValue({
          orderBy: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              offset: vi.fn().mockResolvedValue([mockTxRow]),
            }),
          }),
          limit: vi.fn().mockResolvedValue([mockTxRow]),
        }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([mockTxRow]),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([mockTxRow]),
        }),
      }),
    }),
    transaction: vi.fn(
      async (fn: (tx: MockDbTransactionClient) => Promise<unknown>) => {
        const result = await fn({
          select: vi.fn(),
          insert: vi.fn().mockReturnValue({
            values: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue([mockTxRow]),
            }),
          }),
          delete: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue(undefined),
          }),
          update: vi.fn().mockReturnValue({
            set: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                returning: vi.fn().mockResolvedValue([mockTxRow]),
              }),
            }),
          }),
        });
        return result;
      }
    ),
  },
}));

// Mock schema — all tables needed by the joined GET and write routes
vi.mock('@ploutizo/db/schema', () => ({
  transactions: {},
  transactionAssignees: {},
  transactionTags: {},
  categories: {},
  accounts: {},
  tags: {},
  orgMembers: {},
}));

// Mock the service layer — routes are thin HTTP handlers; all business logic tested via services
vi.mock('../services/transaction-create', () => ({
  createTransaction: vi.fn().mockResolvedValue({
    id: 'txn_1',
    orgId: 'org_test123',
    type: 'expense',
    amount: 5000,
    date: '2026-01-15',
    accountId: 'acct_1',
    description: null,
    merchant: null,
    categoryId: null,
    refundOf: null,
    incomeType: null,
    incomeSource: null,
    toAccountId: null,
    settledAccountId: null,
    investmentType: null,
    importBatchId: null,
    recurringTemplateId: null,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }),
}));

vi.mock('../services/transactions', () => ({
  listTransactions: vi.fn().mockResolvedValue({
    data: [],
    total: 0,
    page: 1,
    limit: 50,
  }),
  getTransaction: vi.fn().mockResolvedValue({
    id: 'txn_1',
    orgId: 'org_test123',
    type: 'expense',
    amount: 5000,
    date: '2026-01-15',
    accountId: 'acct_1',
    accountName: 'Chequing',
    accountType: 'chequing',
    description: null,
    merchant: null,
    categoryId: null,
    categoryName: null,
    categoryIcon: null,
    refundOf: null,
    incomeType: null,
    incomeSource: null,
    toAccountId: null,
    settledAccountId: null,
    investmentType: null,
    importBatchId: null,
    recurringTemplateId: null,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    assignees: [],
    tags: [],
  }),
  updateTransaction: vi.fn().mockResolvedValue({
    id: 'txn_1',
    orgId: 'org_test123',
    type: 'expense',
    amount: 5000,
    date: '2026-01-15',
    accountId: 'acct_1',
    description: 'Updated',
    merchant: null,
    categoryId: null,
    refundOf: null,
    incomeType: null,
    incomeSource: null,
    toAccountId: null,
    settledAccountId: null,
    investmentType: null,
    importBatchId: null,
    recurringTemplateId: null,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }),
  deleteTransaction: vi.fn().mockResolvedValue({ id: 'txn_1' }),
  restoreTransaction: vi.fn().mockResolvedValue({ id: 'txn_1' }),
}));

const app = createRouteTestApp((testApp) => {
  testApp.route('/', transactionsRouter);
});

// Valid UUIDs for test payloads — Zod v4 requires proper version bits ([1-8] in position 15, [89abAB] in position 20)
const VALID_ACCOUNT_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const VALID_MEMBER_ID_1 = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';
const VALID_MEMBER_ID_2 = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a13';
const VALID_CATEGORY_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a14';

const defaultAssignees = [
  { memberId: VALID_MEMBER_ID_1, amountCents: 5000, percentage: 100 },
];

const expenseFields = {
  type: 'expense' as const,
  accountId: VALID_ACCOUNT_ID,
  amount: 5000,
  date: '2026-01-15',
  description: 'Test expense',
  categoryId: VALID_CATEGORY_ID,
  assignees: defaultAssignees,
};

describe('POST /api/transactions', () => {
  it('TXN-POST-01: creates expense with valid payload → 201', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(expenseFields),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.data.id).toBe('txn_1');
    expect(body.data.orgId).toBe('org_test123');
  });

  it('TXN-POST-01b: expense without categoryId → 400 VALIDATION_ERROR', async () => {
    const { categoryId: _omit, ...withoutCategory } = expenseFields;
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(withoutCategory),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('TXN-POST-02: income without incomeType → 400 VALIDATION_ERROR', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'income',
        accountId: VALID_ACCOUNT_ID,
        amount: 5000,
        date: '2026-01-15',
        assignees: defaultAssignees,
        // incomeType intentionally omitted
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('TXN-POST-03: transfer without toAccountId → 400 VALIDATION_ERROR', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'transfer',
        accountId: VALID_ACCOUNT_ID,
        amount: 5000,
        date: '2026-01-15',
        description: 'Test transfer',
        assignees: defaultAssignees,
        // toAccountId intentionally omitted
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('TXN-POST-04: assignees sum mismatch → 400 BAD_REQUEST', async () => {
    vi.mocked(createTransaction).mockRejectedValueOnce(
      new DomainError(
        400,
        'Assignee amounts must sum to transaction amount',
        'BAD_REQUEST'
      )
    );
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...expenseFields,
        assignees: [
          { memberId: VALID_MEMBER_ID_1, amountCents: 3000, percentage: 50 },
          { memberId: VALID_MEMBER_ID_2, amountCents: 3000, percentage: 50 },
        ],
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(body.error.message).toBe(
      'Assignee amounts must sum to transaction amount'
    );
  });

  it('TXN-POST-05: assignees omitted → 400 VALIDATION_ERROR', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'expense',
        accountId: VALID_ACCOUNT_ID,
        amount: 5000,
        date: '2026-01-15',
        description: 'Test expense',
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/transactions', () => {
  it('TXN-GET-01: GET / returns {data, total, page, limit} envelope', async () => {
    const res = await app.request('/');
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(Array.isArray(body.data)).toBe(true);
    expect(typeof body.total).toBe('number');
    expect(typeof body.page).toBe('number');
    expect(typeof body.limit).toBe('number');
    expect(body.total).toBe(0);
    expect(body.page).toBe(1);
    expect(body.limit).toBe(50);
  });

  it('TXN-LIST-SORT-01: GET /?sort=type — passes sort=type to listTransactions', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?sort=type');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0][1];
    expect(callArgs.sort).toBe('type');
  });

  it('TXN-LIST-SORT-02: GET /?sort=category — passes sort=category to listTransactions', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?sort=category');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0][1];
    expect(callArgs.sort).toBe('category');
  });

  it('TXN-LIST-SORT-03: GET /?sort=account — passes sort=account to listTransactions', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?sort=account');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0][1];
    expect(callArgs.sort).toBe('account');
  });

  it('TXN-LIST-ROUTE-SEARCH-01: GET /?search=%20groceries%20 — passes trimmed search to listTransactions', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?search=%20groceries%20');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.search).toBe('groceries');
  });

  it('TXN-LIST-ROUTE-SEARCH-02: GET /?search=   — search is undefined when blank', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?search=%20%20');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.search).toBeUndefined();
  });

  it('TXN-LIST-ROUTE-FILTER-01: comma-separated filters become distinct, trimmed lists', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request(
      '/?type=expense,%20income,expense&accountId=a,,b,&categoryId=none&assigneeId=,&tagIds=t1,t2'
    );
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.types).toEqual(['expense', 'income']);
    expect(callArgs?.accountIds).toEqual(['a', 'b']);
    expect(callArgs?.categoryIds).toEqual(['none']);
    expect(callArgs?.assigneeIds).toBeUndefined();
    expect(callArgs?.tagIds).toEqual(['t1', 't2']);
  });

  it('TXN-LIST-ROUTE-FILTER-DATE-01: passes a known dateRange_op through', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?dateFrom=2026-01-01&dateRange_op=after');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.dateRange_op).toBe('after');
    expect(callArgs?.dateFrom).toBe('2026-01-01');
  });

  it('TXN-LIST-ROUTE-FILTER-DATE-02: rejects an unknown dateRange_op', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request(
      '/?dateFrom=2026-01-01&dateTo=2026-01-31&dateRange_op=bogus'
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(listTransactions).not.toHaveBeenCalled();
  });

  it('TXN-LIST-ROUTE-FILTER-DATE-03: rejects a malformed dateFrom', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?dateFrom=2026-13-01');
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(listTransactions).not.toHaveBeenCalled();
  });

  it('TXN-LIST-ROUTE-FILTER-02: rejects unknown transaction types', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?type=expense,bogus');
    expect(res.status).toBe(400);
    expect(listTransactions).not.toHaveBeenCalled();
  });

  it('TXN-LIST-ROUTE-PARAMS-01: absent paging and sort params default to page 1, limit 50, sort date, order desc', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.page).toBe(1);
    expect(callArgs?.limit).toBe(50);
    expect(callArgs?.sort).toBe('date');
    expect(callArgs?.order).toBe('desc');
  });

  it('TXN-LIST-ROUTE-PARAMS-02: fractional page floors and limit clamps to 200', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?page=2.9&limit=999');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.page).toBe(2);
    expect(callArgs?.limit).toBe(200);
  });

  it('TXN-LIST-ROUTE-PARAMS-03: non-positive page and limit clamp to 1', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?page=0&limit=-5');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.page).toBe(1);
    expect(callArgs?.limit).toBe(1);
  });

  it('TXN-LIST-ROUTE-PARAMS-04: non-numeric page and limit fall back to 1 and 50', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?page=abc&limit=xyz');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.page).toBe(1);
    expect(callArgs?.limit).toBe(50);
  });

  it('TXN-LIST-ROUTE-PARAMS-05: unknown sort falls back to date and unknown order to desc', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?sort=bogus&order=sideways');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.sort).toBe('date');
    expect(callArgs?.order).toBe('desc');
  });

  it('TXN-LIST-ROUTE-PARAMS-06: sort=amount and order=asc pass through', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request('/?sort=amount&order=asc');
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.sort).toBe('amount');
    expect(callArgs?.order).toBe('asc');
  });

  it('passes created/matched import provenance filters to listTransactions', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request(
      '/?importBatchId=550e8400-e29b-41d4-a716-446655440040&importOutcome=matched'
    );
    expect(res.status).toBe(200);
    const callArgs = vi.mocked(listTransactions).mock.calls[0]?.[1] as
      TransactionListParams | undefined;
    expect(callArgs?.importLink).toEqual({
      batchId: '550e8400-e29b-41d4-a716-446655440040',
      outcome: 'matched',
    });
  });

  it('rejects a partial import provenance filter', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request(
      '/?importBatchId=550e8400-e29b-41d4-a716-446655440040'
    );
    expect(res.status).toBe(400);
    expect(listTransactions).not.toHaveBeenCalled();
  });

  it('rejects unknown importOutcome values', async () => {
    vi.mocked(listTransactions).mockClear();
    const res = await app.request(
      '/?importBatchId=550e8400-e29b-41d4-a716-446655440040&importOutcome=skipped'
    );
    expect(res.status).toBe(400);
    expect(listTransactions).not.toHaveBeenCalled();
  });
});

describe('GET /api/transactions/:id', () => {
  it('TXN-GET-02: GET /:id returns joined shape with assignees[] and tags[]', async () => {
    const res = await app.request('/txn_1');
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(Array.isArray(body.data.assignees)).toBe(true);
    expect(Array.isArray(body.data.tags)).toBe(true);
  });

  it('TXN-GET-03: GET /:id on soft-deleted transaction → 404', async () => {
    vi.mocked(getTransaction).mockRejectedValueOnce(
      new NotFoundError('Transaction not found.')
    );
    const res = await app.request('/txn_missing');
    expect(res.status).toBe(404);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe('NOT_FOUND');
  });
});

describe('PATCH /api/transactions/:id', () => {
  // PATCH now requires createTransactionSchema (discriminated union, D-08) — full payload required
  it('TXN-PATCH-01: updates fields with full expense payload; assignees replace-all', async () => {
    const res = await app.request('/txn_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...expenseFields,
        description: 'Updated',
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { description: string } };
    expect(body.data.description).toBe('Updated');
  });

  it('TXN-PATCH-06: expense with assignees: [] → 400 VALIDATION_ERROR', async () => {
    const res = await app.request('/txn_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...expenseFields,
        description: 'Updated',
        assignees: [],
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('TXN-PATCH-02: wrong orgId → 404', async () => {
    vi.mocked(updateTransaction).mockRejectedValueOnce(
      new NotFoundError('Transaction not found.')
    );
    const res = await app.request('/txn_missing', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...expenseFields,
        description: 'X',
      }),
    });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});

describe('PATCH /api/transactions/:id — discriminated union enforcement (D-08)', () => {
  it('TXN-PATCH-03: income type without incomeType → 400 VALIDATION_ERROR', async () => {
    // D-08/T-03.4-03: createTransactionSchema enforces incomeType required for income type
    const res = await app.request('/txn_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'income',
        accountId: VALID_ACCOUNT_ID,
        amount: 5000,
        date: '2026-01-15',
        description: 'Pay',
        assignees: defaultAssignees,
        // incomeType intentionally omitted — should fail discriminated union validation
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('TXN-PATCH-04: income type with full required fields → 200', async () => {
    // D-08: valid income payload passes discriminated union validation
    const res = await app.request('/txn_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'income',
        incomeType: 'direct_deposit',
        accountId: VALID_ACCOUNT_ID,
        amount: 5000,
        date: '2026-01-15',
        description: 'Test income',
        assignees: defaultAssignees,
      }),
    });
    expect(res.status).toBe(200);
  });

  it('TXN-PATCH-05: transfer without toAccountId → 400 VALIDATION_ERROR', async () => {
    // D-08: createTransactionSchema enforces toAccountId required for transfer type
    const res = await app.request('/txn_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'transfer',
        accountId: VALID_ACCOUNT_ID,
        amount: 5000,
        date: '2026-01-15',
        description: 'Transfer',
        assignees: defaultAssignees,
        // counterpartAccountId intentionally omitted
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('DELETE /api/transactions/:id', () => {
  it('TXN-DELETE-01: sets deletedAt → 200 {data: {id}}', async () => {
    const res = await app.request('/txn_1', { method: 'DELETE' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string } };
    expect(body.data.id).toBe('txn_1');
  });

  it('TXN-DELETE-02: already-deleted → 404', async () => {
    vi.mocked(deleteTransaction).mockRejectedValueOnce(
      new NotFoundError('Transaction not found.')
    );
    const res = await app.request('/txn_1', { method: 'DELETE' });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});

describe('PATCH /:id/restore', () => {
  it('TXN-RESTORE-01: PATCH /:id/restore — 200 with matching orgId', async () => {
    const res = await app.request('/txn_1/restore', { method: 'PATCH' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string } };
    expect(body.data.id).toBe('txn_1');
  });

  it('TXN-RESTORE-02: PATCH /:id/restore — 404 when not found (wrong org or already active)', async () => {
    vi.mocked(restoreTransaction).mockRejectedValueOnce(
      new NotFoundError('Transaction not found.')
    );
    const res = await app.request('/txn_1/restore', { method: 'PATCH' });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});
