import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeImportDraft,
  makeImportDraftRow,
} from '@/components/imports/test-fixtures/importDraft';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import {
  endImportDraftRowsCollections,
  getImportDraftRowsCollection,
} from './getImportDraftRowsCollection';
import { applyImportDraftSnapshot } from './importDraftSessionCollections';
import { importDraftQueryKey } from './queryKeys';
import {
  evaluateImportDraftWorkingCopy,
  rederiveImportDraftWorkingCopy,
} from './rederiveImportDraftWorkingCopy';
import { fetchImportDraft } from './fetchImportDraft';
import { getImportReviewRowEvaluation } from './importReviewEvaluations';

vi.mock('./fetchImportDraft', () => ({
  fetchImportDraft: vi.fn(),
}));

describe('rederiveImportDraftWorkingCopy', () => {
  beforeEach(() => {
    getActiveQueryClient().clear();
    vi.mocked(fetchImportDraft).mockReset();
  });

  afterEach(async () => {
    await endImportDraftRowsCollections();
    getActiveQueryClient().clear();
  });

  it('resolves same-import refund targets from batch rows without external facts', async () => {
    const draft = makeImportDraft({
      id: 'draft_same_import_refund',
      refundTargetFacts: {},
      rows: [
        makeImportDraftRow({
          id: 'row_expense',
          reviewType: 'expense',
          parsedType: 'expense',
          reviewAmount: 5000,
          parsedAmount: 5000,
          selectedForImport: true,
        }),
        makeImportDraftRow({
          id: 'row_refund',
          rowNumber: 3,
          reviewType: 'refund',
          parsedType: 'refund',
          reviewAmount: 2000,
          parsedAmount: 2000,
          reviewCategoryId: 'cat_1',
          reviewAssigneeMemberIds: ['member_1'],
          reviewRefundOf: null,
          reviewRefundOfBatchRowId: 'row_expense',
          status: 'needs_review',
          selectedForImport: true,
        }),
      ],
    });

    getActiveQueryClient().setQueryData(importDraftQueryKey(draft.id), draft);
    applyImportDraftSnapshot(draft.id, draft);
    vi.mocked(fetchImportDraft).mockResolvedValue(draft);
    const collection = getImportDraftRowsCollection(draft.id);
    await collection.preload();

    rederiveImportDraftWorkingCopy(draft.id);

    expect(getImportReviewRowEvaluation(draft.id, 'row_refund')?.status).toBe(
      'ready'
    );
    // Derived status never lands in synced rows; the server value stays.
    expect(collection.get('row_refund')?.status).toBe('needs_review');
    expect(
      evaluateImportDraftWorkingCopy(draft.id)?.get('row_refund')?.blockers
    ).toEqual([]);
  });

  it('publishes refund review state from refundTargetFacts without writing synced rows', async () => {
    const expenseId = 'expense_1';
    const draft = makeImportDraft({
      id: 'draft_rederive_refund_facts',
      refundTargetFacts: {
        [expenseId]: {
          id: expenseId,
          accountId: 'other_account',
          amount: 5000,
          categoryId: 'cat_1',
          assigneeMemberIds: ['member_1'],
          type: 'expense',
          deleted: false,
        },
      },
      rows: [
        makeImportDraftRow({
          id: 'row_refund',
          reviewType: 'refund',
          parsedType: 'refund',
          reviewRefundOf: expenseId,
          reviewCategoryId: 'cat_1',
          status: 'ready',
          selectedForImport: true,
        }),
      ],
    });

    getActiveQueryClient().setQueryData(importDraftQueryKey(draft.id), draft);
    applyImportDraftSnapshot(draft.id, draft);
    vi.mocked(fetchImportDraft).mockResolvedValue(draft);
    const collection = getImportDraftRowsCollection(draft.id);
    await collection.preload();

    rederiveImportDraftWorkingCopy(draft.id);

    expect(getImportReviewRowEvaluation(draft.id, 'row_refund')?.status).toBe(
      'needs_review'
    );
    expect(collection.get('row_refund')?.status).toBe('ready');
    expect(
      evaluateImportDraftWorkingCopy(draft.id)?.get('row_refund')?.blockers
    ).toContain('refund_link');
  });
});
