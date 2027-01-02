import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BatchUpdateImportDraftRowsResult } from '@ploutizo/validators';
import {
  makeImportDraft,
  makeImportDraftRow,
  toPersistedImportDraftRow,
} from '@/components/imports/test-fixtures/importDraft';
import { sessionQueryOptions } from '@/lib/access/session';
import { getQueryClient } from '@/lib/queryClient';
import { fetchUpdateImportDraftRows } from './fetchUpdateImportDraftRows';
import {
  getPendingImportDraftPatchStore,
  pendingImportDraftPatchesName,
  resetPendingImportDraftPatchStoresForTests,
} from './pendingImportDraftPatches';
import { getImportReviewRowEvaluation } from './importReviewEvaluations';
import {
  endImportDraftRowsCollections,
  getImportDraftRowsCollection,
} from './getImportDraftRowsCollection';
import { applyImportDraftSnapshot } from './importDraftSessionCollections';
import { importDraftQueryKey } from './queryKeys';
import {
  REVIEW_PERSISTENCE_PACE_WAIT_MS,
  getReviewPersistence,
  releaseAllReviewPersistence,
} from './reviewPersistence';
import { fetchImportDraft } from './fetchImportDraft';

vi.mock('./fetchImportDraft', () => ({
  fetchImportDraft: vi.fn(),
}));

vi.mock('./fetchUpdateImportDraftRows', () => ({
  fetchUpdateImportDraftRows: vi.fn(),
}));

const draft = makeImportDraft({
  id: 'draft_persistence_1',
  rows: [
    makeImportDraftRow({
      id: 'row_1',
      reviewDescription: 'Coffee',
      status: 'ready',
    }),
  ],
});
const draftId = draft.id;

const terminalError = {
  error: { code: 'VALIDATION', message: 'Rejected' },
  status: 400,
};

const savedRow = (
  fields: Parameters<typeof toPersistedImportDraftRow>[1],
  source = draft
) =>
  ({
    rows: [toPersistedImportDraftRow(source.rows[0], fields)],
  }) satisfies BatchUpdateImportDraftRowsResult;

const loadCollection = async (source = draft) => {
  getQueryClient().setQueryData(importDraftQueryKey(source.id), source);
  applyImportDraftSnapshot(source.id, source);
  vi.mocked(fetchImportDraft).mockResolvedValue(source);
  const collection = getImportDraftRowsCollection(source.id);
  await collection.preload();
  return collection;
};

const waitOutPace = async () => {
  await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS);
  await vi.runAllTimersAsync();
};

describe('Review persistence', () => {
  beforeEach(() => {
    getQueryClient().clear();
    vi.mocked(fetchImportDraft).mockReset();
    vi.mocked(fetchUpdateImportDraftRows).mockReset();
  });

  afterEach(async () => {
    vi.useRealTimers();
    releaseAllReviewPersistence();
    await endImportDraftRowsCollections();
    resetPendingImportDraftPatchStoresForTests();
    getQueryClient().clear();
  });

  describe('edit', () => {
    it('saves after the pace wait, merges durable fields and re-derives status without trusting server status', async () => {
      const collection = await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow({
          reviewCategoryId: null,
          updatedAt: '2026-05-20T12:00:05.000Z',
        })
      );

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewCategoryId: null });
      expect(persistence.getSnapshot().status).toBe('saving');
      expect(fetchUpdateImportDraftRows).not.toHaveBeenCalled();

      await waitOutPace();

      expect(fetchUpdateImportDraftRows).toHaveBeenCalledWith(
        draftId,
        [{ id: 'row_1', reviewCategoryId: null }],
        expect.any(String)
      );
      const live = collection.get('row_1');
      expect(live?.reviewCategoryId).toBeNull();
      expect(getImportReviewRowEvaluation(draftId, 'row_1')?.status).toBe(
        'needs_review'
      );
      expect(live?.updatedAt).toBe('2026-05-20T12:00:05.000Z');
      expect(persistence.getSnapshot().status).toBe('saved');
    });

    it('keeps newer live field values when a slower save resolves', async () => {
      const collection = await loadCollection();
      let resolveFirst:
        ((value: BatchUpdateImportDraftRowsResult) => void) | undefined;
      const firstSave = new Promise<BatchUpdateImportDraftRowsResult>(
        (resolve) => {
          resolveFirst = resolve;
        }
      );
      vi.mocked(fetchUpdateImportDraftRows).mockImplementationOnce(
        () => firstSave
      );

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Attempt A' });
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS);

      persistence.edit('row_1', { reviewDescription: 'Live wins' });
      expect(collection.get('row_1')?.reviewDescription).toBe('Live wins');

      resolveFirst?.(
        savedRow({
          reviewDescription: 'Attempt A',
          updatedAt: '2026-05-20T12:00:02.000Z',
        })
      );
      await firstSave;
      await vi.advanceTimersByTimeAsync(0);

      expect(collection.get('row_1')?.reviewDescription).toBe('Live wins');
    });

    it('keeps live working-copy values and reports failed rows when the save fails', async () => {
      const collection = await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockRejectedValue(terminalError);

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Kept locally' });
      await waitOutPace();

      expect(collection.get('row_1')?.reviewDescription).toBe('Kept locally');
      expect(persistence.getSnapshot()).toMatchObject({
        status: 'failed',
      });
      expect(persistence.getSnapshot().failedFieldKeys.get('row_1')).toEqual([
        'reviewDescription',
      ]);
    });

    it('does not apply or persist a cross-account match id', async () => {
      const guardedDraft = makeImportDraft({
        id: draftId,
        matchTargetFacts: {
          tx_other: {
            id: 'tx_other',
            accountId: 'acct_other',
            type: 'expense',
            date: '2026-05-02',
            amount: 4218,
            description: 'Other card',
            rawDescription: 'Other card',
            externalId: 'visa-9999',
            counterpartAccountId: null,
            importedLineDates: [],
            deleted: false,
          },
        },
        rows: draft.rows,
      });
      const collection = await loadCollection(guardedDraft);

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewMatchedTransactionId: 'tx_other' });
      await waitOutPace();

      expect(collection.get('row_1')?.reviewMatchedTransactionId).toBeNull();
      expect(fetchUpdateImportDraftRows).not.toHaveBeenCalled();
      expect(persistence.getSnapshot().status).toBe('idle');
    });

    it('persists a same-account match id', async () => {
      const guardedDraft = makeImportDraft({
        id: draftId,
        matchTargetFacts: {
          tx_same: {
            id: 'tx_same',
            accountId: 'acct_1',
            type: 'expense',
            date: '2026-05-02',
            amount: 4218,
            description: 'Coffee',
            rawDescription: 'Coffee',
            externalId: 'visa-1001',
            counterpartAccountId: null,
            importedLineDates: [],
            deleted: false,
          },
        },
        rows: draft.rows,
      });
      const collection = await loadCollection(guardedDraft);
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow(
          {
            reviewMatchedTransactionId: 'tx_same',
            updatedAt: '2026-05-20T12:00:05.000Z',
          },
          guardedDraft
        )
      );

      vi.useFakeTimers();
      getReviewPersistence(draftId).edit('row_1', {
        reviewMatchedTransactionId: 'tx_same',
      });
      await waitOutPace();

      expect(fetchUpdateImportDraftRows).toHaveBeenCalledWith(
        draftId,
        [{ id: 'row_1', reviewMatchedTransactionId: 'tx_same' }],
        expect.any(String)
      );
      expect(collection.get('row_1')?.reviewMatchedTransactionId).toBe(
        'tx_same'
      );
    });
  });

  describe('flush', () => {
    it('commits before the pace wait elapses and resolves ok', async () => {
      await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow({
          reviewDescription: 'Flushed',
          updatedAt: '2026-05-20T12:00:01.000Z',
        })
      );

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Flushed' });

      const flushed = persistence.flush();
      await vi.runAllTimersAsync();

      await expect(flushed).resolves.toEqual({ ok: true });
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(1);
      expect(persistence.getSnapshot()).toMatchObject({
        status: 'saved',
      });
    });

    it('resolves not ok when a row failed to save', async () => {
      await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockRejectedValue(terminalError);

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Will fail' });

      const flushed = persistence.flush();
      await vi.runAllTimersAsync();

      await expect(flushed).resolves.toEqual({ ok: false });
    });

    it('resolves not ok when the draft is released while edits are queued', async () => {
      await loadCollection();
      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Dropped' });

      const flushed = persistence.flush();
      persistence.release();
      await vi.runAllTimersAsync();

      await expect(flushed).resolves.toEqual({ ok: false });
    });

    it('waits for both overlapping saves when the newer save is queued behind the older one', async () => {
      const collection = await loadCollection();
      let resolveFirst!: (value: BatchUpdateImportDraftRowsResult) => void;
      let rejectFirst!: (error: Error) => void;
      const firstSave = new Promise<BatchUpdateImportDraftRowsResult>(
        (resolve, reject) => {
          resolveFirst = resolve;
          rejectFirst = reject;
        }
      );
      let resolveSecond!: (value: BatchUpdateImportDraftRowsResult) => void;
      const secondSave = new Promise<BatchUpdateImportDraftRowsResult>(
        (resolve) => {
          resolveSecond = resolve;
        }
      );
      vi.mocked(fetchUpdateImportDraftRows)
        .mockImplementationOnce(() => firstSave)
        .mockImplementationOnce(() => secondSave);

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'first field' });
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS);
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(1);

      persistence.edit('row_1', { reviewNotes: 'second field' });
      let flushSettled = false;
      const flushed = persistence.flush().then((result) => {
        flushSettled = true;
        return result;
      });

      // The newer save is committed but its persist is queued behind the older one.
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(1);
      expect(flushSettled).toBe(false);

      rejectFirst(new Error('network'));
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS);
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(2);
      expect(flushSettled).toBe(false);

      // The queued save resends the failed field alongside its own change.
      expect(fetchUpdateImportDraftRows).toHaveBeenLastCalledWith(
        draftId,
        [
          {
            id: 'row_1',
            reviewDescription: 'first field',
            reviewNotes: 'second field',
          },
        ],
        expect.any(String)
      );

      resolveSecond(
        savedRow({
          reviewDescription: 'first field',
          reviewNotes: 'second field',
          updatedAt: '2026-05-20T12:00:03.000Z',
        })
      );
      await expect(flushed).resolves.toEqual({ ok: true });

      expect(flushSettled).toBe(true);
      expect(persistence.getSnapshot()).toMatchObject({
        status: 'saved',
      });
      expect(
        persistence.getSnapshot().failedFieldKeys.get('row_1')
      ).toBeUndefined();
      expect(collection.get('row_1')?.reviewDescription).toBe('first field');
      expect(collection.get('row_1')?.reviewNotes).toBe('second field');
    });

    it('keeps a queued field when the older save succeeded before it, then drains on backoff', async () => {
      const collection = await loadCollection();
      let resolveFirst!: (value: BatchUpdateImportDraftRowsResult) => void;
      const firstSave = new Promise<BatchUpdateImportDraftRowsResult>(
        (resolve) => {
          resolveFirst = resolve;
        }
      );
      let rejectSecond!: (error: Error) => void;
      const secondSave = new Promise<BatchUpdateImportDraftRowsResult>(
        (_resolve, reject) => {
          rejectSecond = reject;
        }
      );
      vi.mocked(fetchUpdateImportDraftRows)
        .mockImplementationOnce(() => firstSave)
        .mockImplementationOnce(() => secondSave);

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'first field' });
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS);
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(1);

      persistence.edit('row_1', { reviewNotes: 'second field' });
      const flushed = persistence.flush();
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(1);

      resolveFirst(
        savedRow({
          reviewDescription: 'first field',
          updatedAt: '2026-05-20T12:00:04.000Z',
        })
      );
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS);
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(2);

      rejectSecond(new Error('network'));
      await expect(flushed).resolves.toEqual({ ok: false });

      // Network failure queues locally for backoff retry, not terminal failure.
      expect(persistence.getSnapshot()).toMatchObject({
        status: 'queued',
        pendingCount: 1,
      });
      expect(
        persistence.getSnapshot().failedFieldKeys.get('row_1')
      ).toBeUndefined();
      expect(collection.get('row_1')?.reviewDescription).toBe('first field');
      expect(collection.get('row_1')?.reviewNotes).toBe('second field');

      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow({
          reviewDescription: 'first field',
          reviewNotes: 'second field',
          updatedAt: '2026-05-20T12:00:07.000Z',
        })
      );
      await persistence.flush();

      expect(persistence.getSnapshot()).toMatchObject({
        status: 'saved',
        pendingCount: 0,
      });
    });

    it('resolves ok immediately when there is nothing to save', async () => {
      await loadCollection();
      await expect(getReviewPersistence(draftId).flush()).resolves.toEqual({
        ok: true,
      });
      expect(fetchUpdateImportDraftRows).not.toHaveBeenCalled();
    });
  });

  describe('retry', () => {
    it('re-sends only the current dirty diff of failed rows and clears the failure', async () => {
      await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockRejectedValueOnce(
        terminalError
      );

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Retry me' });
      await waitOutPace();
      expect(persistence.getSnapshot().status).toBe('failed');

      vi.mocked(fetchUpdateImportDraftRows).mockReset();
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow({
          reviewDescription: 'Retry me',
          updatedAt: '2026-05-20T12:00:09.000Z',
        })
      );
      await persistence.retry();

      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(1);
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledWith(
        draftId,
        [{ id: 'row_1', reviewDescription: 'Retry me' }],
        expect.any(String)
      );
      expect(persistence.getSnapshot()).toMatchObject({
        status: 'saved',
      });
    });

    it('does nothing when no row failed', async () => {
      await loadCollection();
      await getReviewPersistence(draftId).retry();
      expect(fetchUpdateImportDraftRows).not.toHaveBeenCalled();
    });
  });

  describe('durable drain', () => {
    it('queues after a network failure and drains on backoff retry', async () => {
      await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows)
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValue(
          savedRow({
            reviewDescription: 'Offline edit',
            updatedAt: '2026-05-20T12:00:13.000Z',
          })
        );

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Offline edit' });
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS + 1000);

      expect(persistence.getSnapshot()).toMatchObject({
        status: 'saved',
        pendingCount: 0,
      });
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(2);
      const firstKey = vi.mocked(fetchUpdateImportDraftRows).mock.calls[0]?.[2];
      const secondKey = vi.mocked(fetchUpdateImportDraftRows).mock
        .calls[1]?.[2];
      expect(firstKey).toEqual(expect.any(String));
      expect(secondKey).toEqual(expect.any(String));
      expect(secondKey).not.toBe(firstKey);
    });

    it('grows the retry delay across repeated transient failures', async () => {
      await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows)
        .mockRejectedValueOnce(new Error('network'))
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValue(
          savedRow({
            reviewDescription: 'Offline edit',
            updatedAt: '2026-05-20T12:00:13.000Z',
          })
        );

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Offline edit' });

      // Attempt 1 at pace expiry, attempt 2 after the 1s first backoff.
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS + 1000);
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(2);

      // Backoff doubled to 2s: no attempt 1s after the second failure.
      await vi.advanceTimersByTimeAsync(1000);
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(2);

      await vi.advanceTimersByTimeAsync(1000);
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(3);
      expect(persistence.getSnapshot()).toMatchObject({
        status: 'saved',
        pendingCount: 0,
      });
    });

    it('replays the identical absolute patch after a lost response', async () => {
      await loadCollection();
      const applied: Record<string, unknown>[] = [];
      vi.mocked(fetchUpdateImportDraftRows)
        .mockImplementationOnce((_draftId, rows) => {
          applied.push(...rows);
          return Promise.reject(new Error('response lost'));
        })
        .mockImplementation((_draftId, rows) => {
          applied.push(...rows);
          return Promise.resolve(
            savedRow({
              reviewDescription: 'Replayed',
              updatedAt: '2026-05-20T12:00:15.000Z',
            })
          );
        });

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Replayed' });
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS + 1000);

      expect(persistence.getSnapshot().status).toBe('saved');
      expect(applied).toEqual([
        { id: 'row_1', reviewDescription: 'Replayed' },
        { id: 'row_1', reviewDescription: 'Replayed' },
      ]);
    });
  });

  describe('recovery and cross-tab merge', () => {
    it('merges edits made during recovery with stored pending fields', async () => {
      await loadCollection();
      const store = await getPendingImportDraftPatchStore(draftId);
      await store.put({
        rowId: 'row_1',
        patch: { reviewDescription: 'Stored desc' },
        originalValues: { reviewDescription: 'Coffee' },
        rev: 'stored-rev',
        updatedAt: '2026-05-20T12:00:00.000Z',
        error: null,
      });
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow({
          reviewDescription: 'Stored desc',
          reviewNotes: 'Live notes',
          updatedAt: '2026-05-20T12:00:17.000Z',
        })
      );

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      // Edit in the same tick, before the stored list resolves.
      persistence.edit('row_1', { reviewNotes: 'Live notes' });
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS + 1000);

      expect(fetchUpdateImportDraftRows).toHaveBeenCalledWith(
        draftId,
        [
          {
            id: 'row_1',
            reviewDescription: 'Stored desc',
            reviewNotes: 'Live notes',
          },
        ],
        expect.any(String)
      );
      expect(persistence.getSnapshot()).toMatchObject({
        status: 'saved',
        pendingCount: 0,
      });
      expect(await store.list()).toEqual([]);
    });

    it('merges fields edited in another tab', async () => {
      if (typeof BroadcastChannel === 'undefined') return;
      await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow({
          reviewDescription: 'Tab A',
          reviewNotes: 'Tab B',
          updatedAt: '2026-05-20T12:00:19.000Z',
        })
      );

      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Tab A' });
      const otherTab = new BroadcastChannel(
        pendingImportDraftPatchesName(draftId)
      );
      otherTab.postMessage({
        rowId: 'row_1',
        patch: { reviewNotes: 'Tab B' },
        originalValues: { reviewNotes: null },
        rev: 'tab-b-rev',
        updatedAt: new Date().toISOString(),
        error: null,
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      otherTab.close();

      await persistence.flush();
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledWith(
        draftId,
        [{ id: 'row_1', reviewDescription: 'Tab A', reviewNotes: 'Tab B' }],
        expect.any(String)
      );
      expect(persistence.getSnapshot().pendingCount).toBe(0);
    });

    it('clears a stored terminal error when a newer edit supersedes it during recovery', async () => {
      await loadCollection();
      const store = await getPendingImportDraftPatchStore(draftId);
      await store.put({
        rowId: 'row_1',
        patch: { reviewDescription: 'Stored desc' },
        originalValues: { reviewDescription: 'Coffee' },
        rev: 'stored-rev',
        updatedAt: '2026-05-20T12:00:00.000Z',
        error: 'Rejected',
      });
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow({
          reviewDescription: 'Stored desc',
          reviewNotes: 'Live notes',
          updatedAt: '2026-05-20T12:00:21.000Z',
        })
      );

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewNotes: 'Live notes' });
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS + 1000);

      expect(fetchUpdateImportDraftRows).toHaveBeenCalledWith(
        draftId,
        [
          {
            id: 'row_1',
            reviewDescription: 'Stored desc',
            reviewNotes: 'Live notes',
          },
        ],
        expect.any(String)
      );
      expect(persistence.getSnapshot()).toMatchObject({
        status: 'saved',
        pendingCount: 0,
      });
    });

    it('keeps the entry failed when the server response omits its row', async () => {
      await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue({ rows: [] });

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Ghosted' });
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS);

      expect(persistence.getSnapshot()).toMatchObject({
        status: 'failed',
        pendingCount: 1,
      });
      const store = await getPendingImportDraftPatchStore(draftId);
      expect(await store.list()).toEqual([
        expect.objectContaining({
          rowId: 'row_1',
          error: expect.stringContaining('missing'),
        }),
      ]);
    });

    it('marks pending entries for unknown rows failed instead of stranding them', async () => {
      await loadCollection();
      const store = await getPendingImportDraftPatchStore(draftId);
      await store.put({
        rowId: 'row_ghost',
        patch: { reviewDescription: 'Ghost' },
        originalValues: {},
        rev: 'ghost-rev',
        updatedAt: '2026-05-20T12:00:00.000Z',
        error: null,
      });

      const persistence = getReviewPersistence(draftId);
      await persistence.flush();

      expect(persistence.getSnapshot()).toMatchObject({
        status: 'failed',
        pendingCount: 1,
      });
      expect(await store.list()).toEqual([
        expect.objectContaining({
          rowId: 'row_ghost',
          error: expect.stringContaining('not found'),
        }),
      ]);
    });

    describe('when the connection returns before the rows load', () => {
      const openWithStoredEdit = async () => {
        const store = await getPendingImportDraftPatchStore(draftId);
        await store.put({
          rowId: 'row_1',
          patch: { reviewDescription: 'Typed offline' },
          originalValues: { reviewDescription: 'Coffee' },
          rev: 'offline-rev',
          updatedAt: '2026-05-20T12:00:00.000Z',
          error: null,
        });
        const persistence = getReviewPersistence(draftId);
        await vi.waitFor(() =>
          expect(persistence.getSnapshot().pendingCount).toBe(1)
        );
        return { store, persistence };
      };

      it('sends stored edits once the rows arrive', async () => {
        let resolveDraft: ((value: typeof draft) => void) | undefined;
        vi.mocked(fetchImportDraft).mockReturnValue(
          new Promise((resolve) => {
            resolveDraft = resolve;
          })
        );
        vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
          savedRow({ reviewDescription: 'Typed offline' })
        );
        const { store, persistence } = await openWithStoredEdit();

        window.dispatchEvent(new Event('online'));
        await new Promise((resolve) => setTimeout(resolve));
        resolveDraft?.(draft);
        await persistence.flush();

        expect(fetchUpdateImportDraftRows).toHaveBeenCalledWith(
          draftId,
          [{ id: 'row_1', reviewDescription: 'Typed offline' }],
          expect.any(String)
        );
        expect(await store.list()).toEqual([]);
      });

      it('keeps stored edits pending when the draft fails to load', async () => {
        vi.mocked(fetchImportDraft).mockRejectedValue({ status: 404 });
        const { store, persistence } = await openWithStoredEdit();

        window.dispatchEvent(new Event('online'));
        await persistence.flush();

        expect(persistence.getSnapshot().failedFieldKeys.size).toBe(0);
        expect(await store.list()).toEqual([
          expect.objectContaining({ rowId: 'row_1', error: null }),
        ]);
      });
    });

    it('reports durable false when the store is memory-backed', async () => {
      await loadCollection();
      const persistence = getReviewPersistence(draftId);
      await persistence.flush();
      expect(persistence.getSnapshot().durable).toBe(false);
    });
  });

  describe('subscribe', () => {
    it('notifies subscribers when work is queued and stops after unsubscribe', async () => {
      await loadCollection();
      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      const listener = vi.fn();
      const unsubscribe = persistence.subscribe(listener);

      persistence.edit('row_1', { reviewDescription: 'One' });
      expect(listener).toHaveBeenCalledTimes(1);
      expect(persistence.getSnapshot().status).toBe('saving');

      unsubscribe();
      persistence.edit('row_1', { reviewDescription: 'Two' });
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('keeps the snapshot reference stable between changes', async () => {
      await loadCollection();
      const persistence = getReviewPersistence(draftId);
      expect(persistence.getSnapshot()).toBe(persistence.getSnapshot());
    });
  });

  describe('signalUntilDirty', () => {
    it('aborts the first time new work begins saving, and not before', async () => {
      await loadCollection();
      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);

      const signal = persistence.signalUntilDirty();
      expect(signal.aborted).toBe(false);

      persistence.edit('row_1', { reviewDescription: 'New work' });
      expect(signal.aborted).toBe(true);

      expect(persistence.signalUntilDirty().aborted).toBe(false);
    });

    it('aborts when the same pending row is edited again', async () => {
      await loadCollection();
      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);

      persistence.edit('row_1', { reviewDescription: 'First' });
      const signal = persistence.signalUntilDirty();
      expect(signal.aborted).toBe(false);

      persistence.edit('row_1', { reviewDescription: 'Second' });
      expect(signal.aborted).toBe(true);
    });

    it('does not abort when a pending save merely starts and finishes', async () => {
      await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow({
          reviewDescription: 'Queued',
          updatedAt: '2026-05-20T12:00:01.000Z',
        })
      );
      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Queued' });

      const signal = persistence.signalUntilDirty();
      await waitOutPace();

      expect(persistence.getSnapshot().status).toBe('saved');
      expect(signal.aborted).toBe(false);
    });
  });

  describe('release', () => {
    it('keeps queued edits durable, resets the snapshot and wakes a waiting flush', async () => {
      await loadCollection();
      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      const listener = vi.fn();
      persistence.subscribe(listener);
      persistence.edit('row_1', { reviewDescription: 'Never sent' });
      listener.mockClear();
      const signal = persistence.signalUntilDirty();
      expect(signal.aborted).toBe(false);
      const flushed = persistence.flush();

      persistence.release();
      await vi.runAllTimersAsync();

      expect(signal.aborted).toBe(true);
      expect(fetchUpdateImportDraftRows).not.toHaveBeenCalled();
      expect(listener).toHaveBeenCalledTimes(1);
      expect(persistence.getSnapshot().status).toBe('idle');
      await expect(flushed).resolves.toEqual({ ok: false });
      const store = await getPendingImportDraftPatchStore(draftId);
      expect(await store.list()).toEqual([
        expect.objectContaining({
          rowId: 'row_1',
          patch: { reviewDescription: 'Never sent' },
        }),
      ]);
      expect(getReviewPersistence(draftId)).not.toBe(persistence);
    });

    it('restores queued edits on the next session and drains them', async () => {
      const collection = await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockResolvedValue(
        savedRow({
          reviewDescription: 'Restored',
          updatedAt: '2026-05-20T12:00:11.000Z',
        })
      );

      vi.useFakeTimers();
      const first = getReviewPersistence(draftId);
      first.edit('row_1', { reviewDescription: 'Restored' });
      first.release();
      expect(fetchUpdateImportDraftRows).not.toHaveBeenCalled();

      const restored = getReviewPersistence(draftId);
      await restored.flush();

      expect(restored.getSnapshot()).toMatchObject({
        status: 'saved',
        pendingCount: 0,
      });
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledWith(
        draftId,
        [{ id: 'row_1', reviewDescription: 'Restored' }],
        expect.any(String)
      );
      expect(collection.get('row_1')?.reviewDescription).toBe('Restored');
      const store = await getPendingImportDraftPatchStore(draftId);
      expect(await store.list()).toEqual([]);
    });

    it('releaseAllReviewPersistence releases every draft', () => {
      const first = getReviewPersistence('draft_a');
      const second = getReviewPersistence('draft_b');

      releaseAllReviewPersistence();

      expect(getReviewPersistence('draft_a')).not.toBe(first);
      expect(getReviewPersistence('draft_b')).not.toBe(second);
    });
  });

  describe('leaving the household', () => {
    it('does not save an edit still pending when persistence is released', async () => {
      await loadCollection();
      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Never sent' });
      releaseAllReviewPersistence();
      await waitOutPace();

      expect(fetchUpdateImportDraftRows).not.toHaveBeenCalled();
      expect(persistence.getSnapshot()).toMatchObject({
        status: 'idle',
        pendingCount: 1,
      });
      expect(persistence.getSnapshot().failedFieldKeys.size).toBe(0);
    });

    it('does not confirm a row after a household switch while a save is in flight', async () => {
      await loadCollection();
      let resolveSave:
        ((value: BatchUpdateImportDraftRowsResult) => void) | undefined;
      const inFlightSave = new Promise<BatchUpdateImportDraftRowsResult>(
        (resolve) => {
          resolveSave = resolve;
        }
      );
      vi.mocked(fetchUpdateImportDraftRows).mockImplementationOnce(
        () => inFlightSave
      );

      vi.useFakeTimers();
      const persistence = getReviewPersistence(draftId);
      persistence.edit('row_1', { reviewDescription: 'Held across switch' });
      await vi.advanceTimersByTimeAsync(REVIEW_PERSISTENCE_PACE_WAIT_MS);
      expect(persistence.getSnapshot().status).toBe('saving');

      releaseAllReviewPersistence();
      resolveSave?.(
        savedRow({
          reviewDescription: 'Held across switch',
          updatedAt: '2026-05-20T12:00:05.000Z',
        })
      );
      await inFlightSave;
      await vi.advanceTimersByTimeAsync(0);

      // The stale save landing confirms nothing, so the edit stays stored.
      expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(1);
      const store = await getPendingImportDraftPatchStore(draftId);
      expect(await store.list()).toEqual([
        expect.objectContaining({
          rowId: 'row_1',
          patch: { reviewDescription: 'Held across switch' },
        }),
      ]);
    });

    it('keeps an edit for the member who typed it, out of reach of another', async () => {
      const openAs = async (signedInMemberId: string) => {
        getQueryClient().setQueryData(sessionQueryOptions.queryKey, {
          status: 'signed-in-with-active-household',
          signedInMemberId,
          activeHouseholdId: 'home',
        });
        const persistence = getReviewPersistence(draftId);
        await persistence.flush();
        return persistence;
      };
      const collection = await loadCollection();
      vi.mocked(fetchUpdateImportDraftRows).mockRejectedValue(
        new TypeError('Failed to fetch')
      );
      const ada = await openAs('ada');
      ada.edit('row_1', { reviewDescription: 'Typed by Ada' });
      await vi.waitFor(async () => {
        const store = await getPendingImportDraftPatchStore(draftId);
        expect(await store.list()).toHaveLength(1);
      });
      releaseAllReviewPersistence();

      const alan = await openAs('alan');

      expect(alan.getSnapshot().pendingCount).toBe(0);
      expect(fetchUpdateImportDraftRows).not.toHaveBeenCalled();
      expect(collection.get('row_1')?.reviewDescription).toBe('Coffee');
      releaseAllReviewPersistence();

      await openAs('ada');

      expect(fetchUpdateImportDraftRows).toHaveBeenCalledWith(
        draftId,
        [{ id: 'row_1', reviewDescription: 'Typed by Ada' }],
        expect.any(String)
      );
    });
  });

  describe('chunked drain', () => {
    // 501 real edits through the collection exceed the default timeout on
    // loaded CI runners; the chunk-boundary assertions are the point.
    it(
      'splits drains larger than the batch cap into serial chunks',
      { timeout: 30_000 },
      async () => {
        const manyRows = Array.from({ length: 501 }, (_, i) =>
          makeImportDraftRow({
            id: `chunk_row_${i}`,
            reviewDescription: 'Coffee',
            status: 'ready',
          })
        );
        const bigDraft = makeImportDraft({
          id: 'draft_persistence_chunks',
          rows: manyRows,
        });
        const collection = await loadCollection(bigDraft);
        expect(collection.toArray).toHaveLength(501);

        vi.mocked(fetchUpdateImportDraftRows).mockImplementation(
          (_draftId, rows) =>
            Promise.resolve({
              rows: rows.map((row) => ({
                id: row.id,
                updatedAt: '2026-05-20T12:00:05.000Z',
                reviewNotes: row.reviewNotes,
              })),
            })
        );

        vi.useFakeTimers();
        const persistence = getReviewPersistence(bigDraft.id);
        for (const row of manyRows) {
          persistence.edit(row.id, { reviewNotes: 'chunked' });
        }
        await waitOutPace();

        expect(fetchUpdateImportDraftRows).toHaveBeenCalledTimes(2);
        expect(
          vi.mocked(fetchUpdateImportDraftRows).mock.calls[0]?.[1]
        ).toHaveLength(500);
        expect(
          vi.mocked(fetchUpdateImportDraftRows).mock.calls[1]?.[1]
        ).toHaveLength(1);
        expect(persistence.getSnapshot()).toMatchObject({
          status: 'saved',
          pendingCount: 0,
        });
      }
    );
  });
});
