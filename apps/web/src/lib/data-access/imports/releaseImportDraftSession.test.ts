import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeImportDraft,
  makeImportDraftRow,
} from '@/components/imports/test-fixtures/importDraft';
import { sessionQueryOptions } from '@/lib/access/session';
import { getQueryClient } from '@/lib/queryClient';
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
    getQueryClient().clear();
    vi.mocked(fetchImportDraft).mockReset();
    vi.mocked(fetchImportDraft).mockResolvedValue(draft);
  });

  it('cancels in-flight draft queries before releasing the working copy', async () => {
    const queryClient = getQueryClient();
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

  it("clears another member's edits to the terminated draft", async () => {
    const openAs = (signedInMemberId: string) => {
      getQueryClient().setQueryData(sessionQueryOptions.queryKey, {
        status: 'signed-in-with-active-household',
        signedInMemberId,
        activeHouseholdId: 'org_1',
      });
      return getPendingImportDraftPatchStore(draft.id);
    };
    const adas = await openAs('ada');
    await adas.put({
      rowId: 'row_1',
      patch: { reviewDescription: 'Unsaved' },
      originalValues: { reviewDescription: 'Coffee' },
      rev: 'rev_1',
      updatedAt: '2026-05-20T12:00:00.000Z',
      error: null,
    });
    await openAs('alan');

    await releaseImportDraftSession(draft.id);

    expect(await adas.list()).toEqual([]);
    resetPendingImportDraftPatchStoresForTests();
  });

  it('clears edits kept in memory when the browser blocks IndexedDB', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('blocked');
      },
      databases: () => Promise.reject(new Error('blocked')),
    });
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
    vi.unstubAllGlobals();
  });
});
