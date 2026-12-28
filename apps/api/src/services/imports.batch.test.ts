import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@ploutizo/db';
import { openOrgDb } from '@ploutizo/db/org';
import type { PatchRowContext } from '@/data/import-draft-rows';
import {
  applyImportDraftRowPatches,
  lockImportDraftBatch,
} from '@/data/import-draft-rows';
import { DomainError, NotFoundError } from '@/lib/errors';
import { updateImportDraftRows } from '@/services/imports';
import { listRefundTargetExpensesByIds } from '@/data/import-refund-targets';

vi.mock('@ploutizo/db', () => ({
  db: { transaction: vi.fn() },
}));

vi.mock('@/data/import-draft-rows', () => ({
  applyImportDraftRowPatches: vi.fn(),
  lockImportDraftBatch: vi.fn(),
}));

vi.mock('@/data/import-refund-targets', async (importOriginal) => {
  const actual = await importOriginal();
  if (typeof actual !== 'object' || actual === null) {
    throw new Error('Unexpected refund-targets module shape.');
  }
  return {
    ...actual,
    listRefundTargetExpensesByIds: vi.fn(),
  };
});

const ORG = 'org_1';
const BATCH = '11111111-1111-4111-8111-111111111111';
const CARD = '22222222-2222-4222-8222-222222222222';
const ROW1 = '33333333-3333-4333-8333-333333333333';
const ROW2 = '44444444-4444-4444-8444-444444444444';
const OTHER_ACCOUNT = '55555555-5555-4555-8555-555555555555';
const UPDATED = '2026-05-20T12:00:00.000Z';

const makeContext = (
  overrides: Partial<PatchRowContext> = {}
): PatchRowContext => ({
  seq: 0,
  id: ROW1,
  draftFound: true,
  draftAccountId: CARD,
  draftAccountType: 'credit_card',
  draftAccountArchivedAt: null,
  rowFound: true,
  storedUpdatedAt: UPDATED,
  categoryOk: null,
  tagsOk: null,
  membersOk: null,
  counterpartOk: null,
  refundOfOk: null,
  matchFound: null,
  matchAccountId: null,
  refundBatchRowOk: null,
  storedReviewType: 'expense',
  parsedType: 'expense',
  patchHasReviewType: false,
  patchReviewType: null,
  storedCounterpartId: null,
  storedCounterpartType: null,
  patchHasCounterpart: false,
  patchCounterpartId: null,
  counterpartType: null,
  ...overrides,
});

describe('updateImportDraftRows', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(db.transaction).mockImplementation(async (fn) => fn({} as never));
    vi.mocked(lockImportDraftBatch).mockResolvedValue(undefined);
    vi.mocked(listRefundTargetExpensesByIds).mockResolvedValue(new Map());
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [makeContext()],
      deltas: [{ id: ROW1, updatedAt: UPDATED, values: { reviewNotes: 'a' } }],
    });
  });

  it('returns deltas in input order', async () => {
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [
        makeContext({ seq: 0, id: ROW1 }),
        makeContext({ seq: 1, id: ROW2 }),
      ],
      deltas: [
        { id: ROW1, updatedAt: UPDATED, values: { reviewNotes: 'a' } },
        { id: ROW2, updatedAt: UPDATED, values: { reviewNotes: 'b' } },
      ],
    });

    const result = await updateImportDraftRows(ORG, BATCH, {
      rows: [
        { id: ROW1, reviewNotes: 'a' },
        { id: ROW2, reviewNotes: 'b' },
      ],
    });

    expect(lockImportDraftBatch).toHaveBeenCalledTimes(1);
    expect(applyImportDraftRowPatches).toHaveBeenCalledWith(
      expect.anything(),
      BATCH,
      [
        { id: ROW1, patch: { reviewNotes: 'a' } },
        { id: ROW2, patch: { reviewNotes: 'b' } },
      ]
    );
    expect(result.rows).toEqual([
      { id: ROW1, updatedAt: UPDATED, reviewNotes: 'a' },
      { id: ROW2, updatedAt: UPDATED, reviewNotes: 'b' },
    ]);
  });

  it('rejects duplicate row ids before opening a transaction', async () => {
    await expect(
      updateImportDraftRows(ORG, BATCH, {
        rows: [
          { id: ROW1, reviewNotes: 'a' },
          { id: ROW1, reviewNotes: 'b' },
        ],
      })
    ).rejects.toBeInstanceOf(DomainError);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('404s when the draft is missing', async () => {
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [makeContext({ draftFound: false })],
      deltas: [],
    });

    await expect(
      updateImportDraftRows(ORG, BATCH, {
        rows: [{ id: ROW1, reviewNotes: 'a' }],
      })
    ).rejects.toMatchObject({ message: 'Import draft not found.' });
  });

  it('reports the first failure in input order', async () => {
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [
        makeContext({ seq: 0, id: ROW1, categoryOk: false }),
        makeContext({ seq: 1, id: ROW2, rowFound: false }),
      ],
      deltas: [],
    });

    await expect(
      updateImportDraftRows(ORG, BATCH, {
        rows: [
          { id: ROW1, reviewCategoryId: OTHER_ACCOUNT },
          { id: ROW2, reviewNotes: 'b' },
        ],
      })
    ).rejects.toMatchObject({ message: 'Category not found' });
  });

  it('rejects a cross-account match without loading refund facts', async () => {
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [
        makeContext({
          matchFound: true,
          matchAccountId: OTHER_ACCOUNT,
        }),
      ],
      deltas: [],
    });

    await expect(
      updateImportDraftRows(ORG, BATCH, {
        rows: [{ id: ROW1, reviewMatchedTransactionId: OTHER_ACCOUNT }],
      })
    ).rejects.toMatchObject({ message: 'Transaction not found' });
    expect(listRefundTargetExpensesByIds).not.toHaveBeenCalled();
  });

  it('accepts notes-only patches over decayed stored references', async () => {
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [
        makeContext({
          membersOk: null,
          storedCounterpartId: OTHER_ACCOUNT,
          storedCounterpartType: null,
        }),
      ],
      deltas: [{ id: ROW1, updatedAt: UPDATED, values: { reviewNotes: 'a' } }],
    });

    const result = await updateImportDraftRows(ORG, BATCH, {
      rows: [{ id: ROW1, reviewNotes: 'a' }],
    });
    expect(result.rows[0]?.reviewNotes).toBe('a');
  });

  it('rejects a settlement policy violation on type touch', async () => {
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [
        makeContext({
          patchHasReviewType: true,
          patchReviewType: 'settlement',
          patchHasCounterpart: true,
          patchCounterpartId: OTHER_ACCOUNT,
          counterpartOk: true,
          counterpartType: 'credit_card',
        }),
      ],
      deltas: [],
    });

    await expect(
      updateImportDraftRows(ORG, BATCH, {
        rows: [
          {
            id: ROW1,
            reviewType: 'settlement',
            reviewCounterpartAccountId: OTHER_ACCOUNT,
          },
        ],
      })
    ).rejects.toMatchObject({
      code: 'TRANSACTION_ACCOUNT_POLICY_VIOLATION',
    });
  });

  it('rejects a type touch when the stored counterpart decayed', async () => {
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [
        makeContext({
          patchHasReviewType: true,
          patchReviewType: 'settlement',
          storedCounterpartId: OTHER_ACCOUNT,
          storedCounterpartType: null,
        }),
      ],
      deltas: [],
    });

    await expect(
      updateImportDraftRows(ORG, BATCH, {
        rows: [{ id: ROW1, reviewType: 'settlement' }],
      })
    ).rejects.toMatchObject({ message: 'Account not found' });
  });

  it('maps truncated foreign-key constraint names to domain errors', async () => {
    // Postgres truncates identifiers at 63 bytes; these are the stored forms.
    const cases: readonly (readonly [string, string])[] = [
      [
        'import_batch_rows_review_category_id_org_id_categories_id_org_i',
        'Category not found',
      ],
      [
        'import_batch_rows_review_counterpart_account_id_org_id_accounts',
        'Account not found',
      ],
      [
        'import_batch_rows_review_refund_of_org_id_transactions_id_org_i',
        'Transaction not found',
      ],
      [
        'import_batch_rows_review_matched_transaction_id_org_id_transact',
        'Transaction not found',
      ],
      [
        'import_batch_rows_review_refund_of_batch_row_id_org_id_fk',
        'Import draft row not found.',
      ],
    ];

    for (const [constraint, message] of cases) {
      const fkError = Object.assign(new Error('fk failed'), {
        code: '23503',
        constraint,
      });
      vi.mocked(applyImportDraftRowPatches).mockRejectedValueOnce(
        Object.assign(new Error('wrapper'), { cause: fkError })
      );

      const error: unknown = await updateImportDraftRows(ORG, BATCH, {
        rows: [{ id: ROW1, reviewCategoryId: OTHER_ACCOUNT }],
      }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(NotFoundError);
      expect(error).toMatchObject({ message });
    }
  });

  it('returns refundTargetFacts when reviewRefundOf is patched', async () => {
    const refundTargetId = '77777777-7777-4777-8777-777777777777';
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [makeContext({ refundOfOk: true })],
      deltas: [
        {
          id: ROW1,
          updatedAt: UPDATED,
          values: { reviewRefundOf: refundTargetId },
        },
      ],
    });
    vi.mocked(listRefundTargetExpensesByIds).mockResolvedValue(
      new Map([
        [
          refundTargetId,
          {
            id: refundTargetId,
            accountId: CARD,
            amount: 4218,
            categoryId: null,
            assigneeMemberIds: [],
            type: 'expense',
            deleted: false,
          },
        ],
      ])
    );

    const result = await updateImportDraftRows(ORG, BATCH, {
      rows: [{ id: ROW1, reviewRefundOf: refundTargetId }],
    });

    expect(result.refundTargetFacts?.[refundTargetId]).toMatchObject({
      id: refundTargetId,
    });
  });

  it('reads refund target facts inside the locked transaction', async () => {
    const tx = { id: 'tx' };
    vi.mocked(db.transaction).mockImplementation(async (fn) => fn(tx as never));
    const refundTargetId = '77777777-7777-4777-8777-777777777777';
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [makeContext({ refundOfOk: true })],
      deltas: [
        {
          id: ROW1,
          updatedAt: UPDATED,
          values: { reviewRefundOf: refundTargetId },
        },
      ],
    });

    await updateImportDraftRows(ORG, BATCH, {
      rows: [{ id: ROW1, reviewRefundOf: refundTargetId }],
    });

    expect(listRefundTargetExpensesByIds).toHaveBeenCalledWith(
      expect.anything(),
      [refundTargetId]
    );
    const [o] = vi.mocked(listRefundTargetExpensesByIds).mock.calls[0];
    expect(openOrgDb(o).orgId).toBe(ORG);
    expect(openOrgDb(o).exec).toBe(tx);
  });

  it('aborts when persistence fails inside the transaction', async () => {
    vi.mocked(applyImportDraftRowPatches).mockRejectedValueOnce(
      new Error('persist failed')
    );

    await expect(
      updateImportDraftRows(ORG, BATCH, {
        rows: [{ id: ROW1, reviewNotes: 'a' }],
      })
    ).rejects.toThrow('persist failed');
    expect(db.transaction).toHaveBeenCalledTimes(1);
  });

  it('takes the lock before applying patches', async () => {
    const order: string[] = [];
    vi.mocked(lockImportDraftBatch).mockImplementation(() => {
      order.push('lock');
      return Promise.resolve();
    });
    vi.mocked(applyImportDraftRowPatches).mockImplementation(() => {
      order.push('apply');
      return Promise.resolve({ contexts: [makeContext()], deltas: [] });
    });

    await updateImportDraftRows(ORG, BATCH, {
      rows: [{ id: ROW1, reviewNotes: 'a' }],
    });

    expect(order).toEqual(['lock', 'apply']);
  });

  it('rejects a same-import refund target that is not on this draft', async () => {
    vi.mocked(applyImportDraftRowPatches).mockResolvedValue({
      contexts: [makeContext({ refundBatchRowOk: false })],
      deltas: [],
    });

    await expect(
      updateImportDraftRows(ORG, BATCH, {
        rows: [
          {
            id: ROW1,
            reviewRefundOfBatchRowId: '99999999-9999-4999-8999-999999999999',
          },
        ],
      })
    ).rejects.toMatchObject({ message: 'Import draft row not found.' });
  });
});
