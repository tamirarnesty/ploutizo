import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeImportDraft,
  makeImportDraftRow,
} from '@/components/imports/test-fixtures/importDraft';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import { importDraftQueryKey } from './queryKeys';
import { fetchImportDraft } from './fetchImportDraft';
import { releaseImportDraftSession } from './releaseImportDraftSession';
import { getImportDraftRowsCollection } from './getImportDraftRowsCollection';
import {
  getPendingImportDraftPatchStore,
  resetPendingImportDraftPatchStoresForTests,
} from './pendingImportDraftPatches';

vi.mock('./fetchImportDraft', () => ({
  fetchImportDraft: vi.fn(),
}));

const draft = makeImportDraft({
  id: 'draft_release_1',
  rows: [makeImportDraftRow({ id: 'row_1' })],
});

describe('releaseImportDraftSession', () => {
  beforeEach(() => {
    getActiveQueryClient().clear();
    vi.mocked(fetchImportDraft).mockReset();
    vi.mocked(fetchImportDraft).mockResolvedValue(draft);
  });

  it('cancels in-flight draft queries before releasing the working copy', async () => {
    const queryClient = getActiveQueryClient();
    const cancelSpy = vi.spyOn(queryClient, 'cancelQueries');
    getImportDraftRowsCollection(draft.id);

    await releaseImportDraftSession(draft.id);

    expect(cancelSpy).toHaveBeenCalledWith({
      queryKey: importDraftQueryKey(draft.id),
    });
    expect(
      queryClient.getQueryData(importDraftQueryKey(draft.id))
    ).toBeUndefined();
  });

  it('clears queued pending edits for the terminated draft', async () => {
    const store = await getPendingImportDraftPatchStore(draft.id);
    await store.put({
      rowId: 'row_1',
      patch: { reviewDescription: 'Unsaved' },
      originalValues: { reviewDescription: 'Coffee' },
      rev: 'rev_1',
      updatedAt: '2026-05-20T12:00:00.000Z',
      error: null,
    });

    await releaseImportDraftSession(draft.id);

    expect(await store.list()).toEqual([]);
    resetPendingImportDraftPatchStoresForTests();
  });
});
