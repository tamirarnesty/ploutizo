import '@/lib/access/working-set-cleanup';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  makeImportDraft,
  makeImportDraftRow,
} from '@/components/imports/test-fixtures/importDraft';
import {
  getActiveQueryClient,
  resetWorkingSetRegistryForTests,
} from '@/lib/access/working-set-registry';
import { endImportDraftRowsCollections } from './getImportDraftRowsCollection';
import { fetchImportDraft } from './fetchImportDraft';
import {
  applyImportDraftSnapshot,
  endImportDraftSessionCollections,
  getImportDraftEvaluationContext,
  getImportDraftMatchFactsCollection,
  getImportDraftMetaCollection,
  getImportDraftRefundFactsCollection,
} from './importDraftSessionCollections';

vi.mock('./fetchImportDraft', () => ({
  fetchImportDraft: vi.fn(),
}));

const draftWithFacts = (refundIds: string[]) =>
  makeImportDraft({
    id: 'draft_session_facts',
    rows: [makeImportDraftRow({ id: 'row_1' })],
    refundTargetFacts: Object.fromEntries(
      refundIds.map((id) => [
        id,
        {
          id,
          accountId: 'acct_1',
          amount: 1000,
          categoryId: null,
          assigneeMemberIds: [],
          type: 'expense',
          deleted: false,
        },
      ])
    ),
    matchTargetFacts: {
      tx_1: {
        id: 'tx_1',
        accountId: 'acct_1',
        type: 'expense',
        date: '2026-05-01',
        amount: 4218,
        description: 'Coffee',
        rawDescription: null,
        externalId: null,
        deleted: false,
      },
    },
    priorRefundsByTarget: { 'tx:tx_1': 500 },
  });

describe('import draft session collections', () => {
  afterEach(async () => {
    await endImportDraftRowsCollections();
    await endImportDraftSessionCollections();
    resetWorkingSetRegistryForTests();
    getActiveQueryClient().clear();
    vi.mocked(fetchImportDraft).mockReset();
  });

  it('fans one draft snapshot into meta and fact collections', () => {
    const draft = draftWithFacts(['tx_1']);
    applyImportDraftSnapshot(draft.id, draft);

    expect(
      getImportDraftMetaCollection(draft.id).get(draft.id)?.account.id
    ).toBe(draft.account.id);
    expect(
      getImportDraftRefundFactsCollection(draft.id).get('tx_1')?.amount
    ).toBe(1000);
    expect(
      getImportDraftMatchFactsCollection(draft.id).get('tx_1')?.amount
    ).toBe(4218);

    const context = getImportDraftEvaluationContext(draft.id);
    expect(context?.targetAccountId).toBe(draft.account.id);
    expect(context?.existingExpenses.get('tx_1')?.amount).toBe(1000);
    expect(context?.existingTransactions).toHaveLength(1);
    expect(context?.priorRefundsByTarget.get('tx:tx_1')).toBe(500);
  });

  it('replaces the fact set on a later snapshot instead of accumulating stale facts', () => {
    applyImportDraftSnapshot(
      'draft_session_facts',
      draftWithFacts(['tx_1', 'tx_2'])
    );
    applyImportDraftSnapshot('draft_session_facts', draftWithFacts(['tx_2']));

    const collection = getImportDraftRefundFactsCollection(
      'draft_session_facts'
    );
    expect(collection.get('tx_1')).toBeUndefined();
    expect(collection.get('tx_2')?.amount).toBe(1000);
  });

  it('returns no evaluation context before the first snapshot', () => {
    expect(getImportDraftEvaluationContext('draft_never_loaded')).toBeNull();
  });

  it('populates session collections when the rows collection preload fetches', async () => {
    const { getImportDraftRowsCollection } =
      await import('./getImportDraftRowsCollection');
    const draft = draftWithFacts(['tx_1']);
    vi.mocked(fetchImportDraft).mockResolvedValue(draft);

    const collection = getImportDraftRowsCollection(draft.id);
    await collection.preload();

    expect(collection.get('row_1')?.id).toBe('row_1');
    expect(
      getImportDraftMetaCollection(draft.id).get(draft.id)?.account.id
    ).toBe(draft.account.id);
    expect(
      getImportDraftEvaluationContext(draft.id)?.existingExpenses.size
    ).toBe(1);
  });
});
