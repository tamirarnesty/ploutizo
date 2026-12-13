import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@ploutizo/db';
import { listAccountWriteReferences } from '@/data/accounts';
import { listCategoryIdsInOrg } from '@/data/categories';
import { listOrgMemberIdsInOrg, listOrgMembers } from '@/data/org-members';
import { listTagIdsInOrg } from '@/data/tags';
import { listTransactionIdsInOrg } from '@/data/transactions';
import { DomainError, NotFoundError } from '@/lib/errors';
import { updateImportDraftRows } from '@/services/imports';
import {
  fetchDraftSummaryById,
  listAllDraftRowIdsForDraft,
  listDraftRows,
  listDraftRowsByIds,
  lockImportDraftBatch,
  updateImportDraftRowsQuery,
} from '@/lib/queries/imports';
import { listImportMatchTargets } from '@/lib/queries/import-match-targets';
import { listRefundTargetExpensesByIds } from '@/lib/queries/import-refund-targets';

vi.mock('@ploutizo/db', () => ({
  db: { transaction: vi.fn() },
}));

vi.mock('@/lib/queries/imports', () => ({
  fetchDraftSummaryById: vi.fn(),
  listAllDraftRowIdsForDraft: vi.fn(),
  listDraftRows: vi.fn(),
  listDraftRowsByIds: vi.fn(),
  lockImportDraftBatch: vi.fn(),
  updateImportDraftRowsQuery: vi.fn(),
}));

vi.mock('@/lib/queries/import-refund-targets', () => ({
  listRefundTargetExpensesByIds: vi.fn(),
}));

vi.mock('@/lib/queries/import-match-targets', () => ({
  listImportMatchTargets: vi.fn(),
}));

vi.mock('@/data/accounts', () => ({
  listAccountWriteReferences: vi.fn(),
}));

vi.mock('@/data/categories', () => ({
  listCategoryIdsInOrg: vi.fn(),
}));

vi.mock('@/data/tags', () => ({
  listTagIdsInOrg: vi.fn(),
}));

vi.mock('@/data/org-members', () => ({
  listOrgMembers: vi.fn(),
  listOrgMemberIdsInOrg: vi.fn(),
}));

vi.mock('@/data/transactions', () => ({
  listTransactionIdsInOrg: vi.fn(),
}));

const summaryRow = {
  id: '11111111-1111-4111-8111-111111111111',
  accountId: '22222222-2222-4222-8222-222222222222',
  accountName: 'Visa',
  accountInstitutionId: 'td',
  accountLastFour: '1234',
  contentProfileId: null,
  status: 'draft' as const,
  fileName: 'statement.csv',
  rowCount: 1,
  importedAt: new Date('2026-05-20T12:00:00Z'),
  completedAt: null,
  discardedAt: null,
  createdCount: null,
  matchedCount: null,
  skippedCount: null,
  invalidCount: null,
  createdAt: new Date('2026-05-20T12:00:00Z'),
  updatedAt: new Date('2026-05-20T12:00:00Z'),
};

const draftRow = {
  id: '33333333-3333-4333-8333-333333333333',
  batchId: summaryRow.id,
  orgId: 'org_1',
  rowNumber: 1,
  rawData: { date: '2026-05-02' },
  externalId: null,
  sourceDate: '2026-05-02',
  sourceAmount: '42.18',
  sourceDescription: 'Coffee',
  sourceType: 'expense',
  parsedDate: '2026-05-02',
  parsedAmount: 4218,
  parsedType: 'expense' as const,
  parsedDescription: 'Coffee',
  reviewDate: '2026-05-02',
  reviewAmount: 4218,
  reviewType: 'expense' as const,
  reviewDescription: 'Coffee',
  reviewCategoryId: '55555555-5555-4555-8555-555555555555',
  reviewAssigneeMemberIds: ['44444444-4444-4444-8444-444444444444'],
  reviewCounterpartAccountId: null,
  reviewRefundOf: null,
  reviewRefundOfBatchRowId: null,
  reviewRefundLinkHint: null,
  reviewMatchedTransactionId: null,
  reviewMatchDismissed: false,
  reviewNotes: null,
  reviewTagIds: [],
  createdAt: new Date('2026-05-20T12:00:00Z'),
  updatedAt: new Date('2026-05-20T12:00:00Z'),
};

describe('updateImportDraftRows', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(db.transaction).mockImplementation(async (fn) => fn({} as never));
    vi.mocked(fetchDraftSummaryById).mockResolvedValue(summaryRow);
    vi.mocked(listDraftRows).mockResolvedValue([draftRow]);
    vi.mocked(listDraftRowsByIds).mockImplementation(
      async (_org, _draft, ids) =>
        [draftRow].filter((row) => ids.includes(row.id))
    );
    vi.mocked(listAllDraftRowIdsForDraft).mockResolvedValue([draftRow.id]);
    vi.mocked(listRefundTargetExpensesByIds).mockResolvedValue(new Map());
    vi.mocked(listOrgMembers).mockResolvedValue([]);
    vi.mocked(listCategoryIdsInOrg).mockResolvedValue(
      new Set([draftRow.reviewCategoryId])
    );
    vi.mocked(listTagIdsInOrg).mockResolvedValue(
      new Set(draftRow.reviewTagIds)
    );
    vi.mocked(listOrgMemberIdsInOrg).mockResolvedValue(
      new Set(draftRow.reviewAssigneeMemberIds)
    );
    vi.mocked(listAccountWriteReferences).mockResolvedValue([
      {
        id: summaryRow.accountId,
        type: 'credit_card',
        archivedAt: null,
      },
    ]);
    vi.mocked(listTransactionIdsInOrg).mockImplementation(
      async (_orgId, ids) => new Set(ids)
    );
    vi.mocked(listImportMatchTargets).mockImplementation(
      async (_orgId, _accountId, input) =>
        new Map(
          (input?.extraIds ?? []).map((id) => [
            id,
            {
              id,
              accountId: summaryRow.accountId,
              type: 'expense',
              date: '2026-05-02',
              amount: 4218,
              description: 'Coffee',
              rawDescription: null,
              externalId: null,
              deleted: false,
            },
          ])
        )
    );
  });

  it('persists multiple row patches in one transaction', async () => {
    const rowB = { ...draftRow, id: '44444444-4444-4444-8444-444444444444' };
    vi.mocked(listDraftRows).mockResolvedValue([draftRow, rowB]);
    vi.mocked(listDraftRowsByIds).mockResolvedValue([draftRow, rowB]);
    vi.mocked(listAllDraftRowIdsForDraft).mockResolvedValue([
      draftRow.id,
      rowB.id,
    ]);
    vi.mocked(updateImportDraftRowsQuery).mockResolvedValue([
      { ...draftRow, reviewNotes: 'a' },
      { ...rowB, reviewNotes: 'b' },
    ]);

    const result = await updateImportDraftRows('org_1', summaryRow.id, {
      rows: [
        { id: draftRow.id, reviewNotes: 'a' },
        { id: rowB.id, reviewNotes: 'b' },
      ],
    });

    expect(lockImportDraftBatch).toHaveBeenCalledWith(
      {},
      'org_1',
      summaryRow.id
    );
    expect(updateImportDraftRowsQuery).toHaveBeenCalledTimes(1);
    expect(updateImportDraftRowsQuery).toHaveBeenCalledWith(
      'org_1',
      [
        { id: draftRow.id, patch: { reviewNotes: 'a' } },
        { id: rowB.id, patch: { reviewNotes: 'b' } },
      ],
      {}
    );
    expect(result.rows.map((row) => row.reviewNotes)).toEqual(['a', 'b']);
  });

  it('404s when a row id is not on the draft', async () => {
    await expect(
      updateImportDraftRows('org_1', summaryRow.id, {
        rows: [
          { id: '99999999-9999-4999-8999-999999999999', reviewNotes: 'x' },
        ],
      })
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(updateImportDraftRowsQuery).not.toHaveBeenCalled();
  });

  it('rejects a cross-account match without persisting', async () => {
    const matchTargetId = '66666666-6666-4666-8666-666666666666';
    vi.mocked(listImportMatchTargets).mockResolvedValue(
      new Map([
        [
          matchTargetId,
          {
            id: matchTargetId,
            accountId: '88888888-8888-4888-8888-888888888888',
            type: 'expense',
            date: '2026-05-02',
            amount: 4218,
            description: 'Coffee',
            rawDescription: null,
            externalId: null,
            deleted: false,
          },
        ],
      ])
    );

    await expect(
      updateImportDraftRows('org_1', summaryRow.id, {
        rows: [
          {
            id: draftRow.id,
            reviewMatchedTransactionId: '66666666-6666-4666-8666-666666666666',
          },
        ],
      })
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(updateImportDraftRowsQuery).not.toHaveBeenCalled();
  });

  it('returns refundTargetFacts when reviewRefundOf is patched', async () => {
    const refundTargetId = '77777777-7777-4777-8777-777777777777';
    vi.mocked(updateImportDraftRowsQuery).mockResolvedValue([
      {
        ...draftRow,
        reviewRefundOf: refundTargetId,
      },
    ]);
    vi.mocked(listRefundTargetExpensesByIds).mockResolvedValue(
      new Map([
        [
          refundTargetId,
          {
            id: refundTargetId,
            accountId: summaryRow.accountId,
            amount: 4218,
            categoryId: draftRow.reviewCategoryId,
            assigneeMemberIds: draftRow.reviewAssigneeMemberIds,
            type: 'expense',
            deleted: false,
          },
        ],
      ])
    );

    const result = await updateImportDraftRows('org_1', summaryRow.id, {
      rows: [{ id: draftRow.id, reviewRefundOf: refundTargetId }],
    });

    expect(result.refundTargetFacts?.[refundTargetId]).toMatchObject({
      id: refundTargetId,
    });
  });

  it('rejects duplicate row ids in one batch', async () => {
    await expect(
      updateImportDraftRows('org_1', summaryRow.id, {
        rows: [
          { id: draftRow.id, reviewNotes: 'a' },
          { id: draftRow.id, reviewNotes: 'b' },
        ],
      })
    ).rejects.toBeInstanceOf(DomainError);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('aborts the batch when persistence fails inside the transaction', async () => {
    const rowB = { ...draftRow, id: '44444444-4444-4444-8444-444444444444' };
    vi.mocked(listDraftRows).mockResolvedValue([draftRow, rowB]);
    vi.mocked(listDraftRowsByIds).mockResolvedValue([draftRow, rowB]);
    vi.mocked(listAllDraftRowIdsForDraft).mockResolvedValue([
      draftRow.id,
      rowB.id,
    ]);
    vi.mocked(updateImportDraftRowsQuery).mockRejectedValueOnce(
      new Error('persist failed')
    );

    await expect(
      updateImportDraftRows('org_1', summaryRow.id, {
        rows: [
          { id: draftRow.id, reviewNotes: 'a' },
          { id: rowB.id, reviewNotes: 'b' },
        ],
      })
    ).rejects.toThrow('persist failed');

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(updateImportDraftRowsQuery).toHaveBeenCalledTimes(1);
  });

  it('loads and validates rows only after taking the draft lock', async () => {
    const order: string[] = [];
    vi.mocked(lockImportDraftBatch).mockImplementation(async () => {
      order.push('lock');
    });
    vi.mocked(listDraftRowsByIds).mockImplementation(async () => {
      order.push('load');
      return [draftRow];
    });
    vi.mocked(listAllDraftRowIdsForDraft).mockResolvedValue([draftRow.id]);
    vi.mocked(listCategoryIdsInOrg).mockImplementation(async () => {
      order.push('validate');
      return new Set([draftRow.reviewCategoryId]);
    });
    vi.mocked(updateImportDraftRowsQuery).mockResolvedValue([draftRow]);

    await updateImportDraftRows('org_1', summaryRow.id, {
      rows: [{ id: draftRow.id, reviewNotes: 'a' }],
    });

    expect(order).toEqual(['lock', 'load', 'validate']);
  });

  it('reads refund target facts inside the locked transaction', async () => {
    const tx = { id: 'tx' };
    vi.mocked(db.transaction).mockImplementation(async (fn) => fn(tx as never));
    const refundTargetId = '77777777-7777-4777-8777-777777777777';
    vi.mocked(updateImportDraftRowsQuery).mockResolvedValue([
      {
        ...draftRow,
        reviewRefundOf: refundTargetId,
      },
    ]);

    await updateImportDraftRows('org_1', summaryRow.id, {
      rows: [{ id: draftRow.id, reviewRefundOf: refundTargetId }],
    });

    expect(listRefundTargetExpensesByIds).toHaveBeenCalledWith(
      'org_1',
      [refundTargetId],
      tx
    );
  });

  it('rejects a same-import refund target that is not on this draft', async () => {
    await expect(
      updateImportDraftRows('org_1', summaryRow.id, {
        rows: [
          {
            id: draftRow.id,
            reviewRefundOfBatchRowId: '99999999-9999-4999-8999-999999999999',
          },
        ],
      })
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(updateImportDraftRowsQuery).not.toHaveBeenCalled();
  });
});
