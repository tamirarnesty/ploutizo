import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeImportDraft,
  makeImportDraftRow,
} from '@/components/imports/test-fixtures/importDraft';
import { getQueryClient } from '@/lib/queryClient';
import {
  endImportDraftRowsCollections,
  getEffectiveImportDraftRows,
  getImportDraftRowsCollection,
  releaseImportDraftRowsCollection,
} from './getImportDraftRowsCollection';
import { importDraftQueryKey } from './queryKeys';
import { fetchImportDraft } from './fetchImportDraft';

vi.mock('./fetchImportDraft', () => ({
  fetchImportDraft: vi.fn(),
}));

const draft = makeImportDraft({
  id: 'draft_collection_1',
  rows: [makeImportDraftRow({ id: 'row_1' })],
});

describe('getImportDraftRowsCollection', () => {
  beforeEach(() => {
    getQueryClient().clear();
    getQueryClient().setQueryData(importDraftQueryKey(draft.id), draft);
    vi.mocked(fetchImportDraft).mockReset();
    vi.mocked(fetchImportDraft).mockResolvedValue(draft);
  });

  afterEach(async () => {
    await endImportDraftRowsCollections();
    getQueryClient().clear();
  });

  it('does not reuse a collection that is still being released', async () => {
    const first = getImportDraftRowsCollection(draft.id);
    const release = releaseImportDraftRowsCollection(draft.id);
    const next = getImportDraftRowsCollection(draft.id);

    expect(next).not.toBe(first);
    await release;
    expect(getImportDraftRowsCollection(draft.id)).toBe(next);
  });

  it('defers cleanup until live-query subscribers unsubscribe', async () => {
    const collection = getImportDraftRowsCollection(draft.id);
    const subscription = collection.subscribeChanges(() => undefined, {
      includeInitialState: false,
    });

    const release = releaseImportDraftRowsCollection(draft.id);
    await Promise.resolve();
    expect(collection.status).not.toBe('cleaned-up');

    subscription.unsubscribe();
    await vi.waitFor(() => {
      expect(collection.status).toBe('cleaned-up');
    });
    await release;
  });

  it('removes cached draft query data when no collection exists', async () => {
    const queryClient = getQueryClient();
    expect(queryClient.getQueryData(importDraftQueryKey(draft.id))).toEqual(
      draft
    );

    await releaseImportDraftRowsCollection(draft.id);

    expect(
      queryClient.getQueryData(importDraftQueryKey(draft.id))
    ).toBeUndefined();
  });

  it('reads rows in file order, as the server does, whatever order they load in', async () => {
    vi.mocked(fetchImportDraft).mockResolvedValue({
      ...draft,
      rows: [
        makeImportDraftRow({ id: 'row_a', rowNumber: 3 }),
        makeImportDraftRow({ id: 'row_b', rowNumber: 2 }),
      ],
    });
    getQueryClient().clear();
    await getImportDraftRowsCollection(draft.id).preload();

    expect(getEffectiveImportDraftRows(draft.id).map(({ id }) => id)).toEqual([
      'row_b',
      'row_a',
    ]);
  });
});
