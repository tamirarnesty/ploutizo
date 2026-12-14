import { replaceEqualDeep } from '@tanstack/react-query';
import { createTransaction, deepEquals, safeRandomUUID } from '@tanstack/db';
import { IMPORT_DRAFT_BATCH_MAX_ROWS } from '@ploutizo/validators';
import type { ImportReviewRow } from '@ploutizo/types';
import type {
  ImportDraftPersistedRow,
  ImportDraftRowPatchDelta,
  UpdateImportDraftRowInput,
  UpdateImportDraftRowResult,
} from '@ploutizo/validators';
import { beginWorkingSetScope } from '@/lib/access/working-set-registry';
import { objectKeys } from '@/lib/object-keys';
import {
  ApiResponseContractError,
  getApiErrorMessage,
} from '@/lib/queryClient';
import { fetchUpdateImportDraftRows } from './fetchUpdateImportDraftRows';
import { getImportDraftRowsCollection } from './getImportDraftRowsCollection';
import { sanitizeImportMatchPatch } from './importMatchTargetOnAccount';
import { applyOptimisticRowPatch } from './importDraftRowOptimisticPatch';
import {
  applyImportDraftRefundTargetFactDelta,
  mergeImportDraftRefundTargetFacts,
  resolveRefundTargetFactRemovals,
} from './mergeImportDraftRefundTargetFacts';
import { getPendingImportDraftPatchStore } from './pendingImportDraftPatches';
import { rederiveImportDraftWorkingCopy } from './rederiveImportDraftWorkingCopy';
import type { PendingImportDraftPatch } from './pendingImportDraftPatches';
import type { ImportDraftRowBatchUpdate } from './fetchUpdateImportDraftRows';
import type { Transaction } from '@tanstack/db';

export const REVIEW_PERSISTENCE_PACE_WAIT_MS = 1500;

export type ReviewPersistenceStatus =
  'idle' | 'saving' | 'saved' | 'queued' | 'failed';

export interface ReviewPersistenceSnapshot {
  status: ReviewPersistenceStatus;
  failedFieldKeys: ReadonlyMap<string, string[]>;
  pendingCount: number;
  /** True only when pending edits persist in IndexedDB and survive reloads. */
  durable: boolean;
}

/**
 * Review persistence (ADR 0005): saves reviewed import values for one
 * Review import. Edits land in a durable pending store as coalesced
 * absolute patches, apply optimistically, and drain through one serial
 * batch PATCH. Replaying a patch converges to the same server state, so
 * retries, reloads, and release races all resume from the store.
 */
export interface ReviewPersistence {
  /** Optimistically patch the working copy, persist the edit durably, and queue it for a debounced save. */
  edit: (rowId: string, patch: UpdateImportDraftRowInput) => void;
  /** Drain pending edits now. `ok` is false if any entry remains afterwards. */
  flush: () => Promise<{ ok: boolean }>;
  /** Clear terminal failures and drain immediately. */
  retry: () => Promise<void>;
  /** Stop timers and pacing for this session. Pending entries stay durable. */
  release: () => void;
  getSnapshot: () => ReviewPersistenceSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** Aborts the first time new work begins saving; used to drop obsolete requests. */
  signalUntilDirty: () => AbortSignal;
}

const RETRY_BACKOFF_BASE_MS = 1000;
const RETRY_BACKOFF_MAX_MS = 30000;

const fieldValuesEqual = (left: unknown, right: unknown) =>
  deepEquals(left, right);

const isLiveNewerField = (
  live: ImportReviewRow,
  attempted: ImportReviewRow,
  original: ImportReviewRow,
  key: keyof UpdateImportDraftRowInput
) =>
  !fieldValuesEqual(live[key], attempted[key]) &&
  !fieldValuesEqual(live[key], original[key]);

const syncRefundTargetFacts = (
  draftId: string,
  patch: UpdateImportDraftRowInput,
  original: ImportReviewRow,
  refundTargetFacts?: UpdateImportDraftRowResult['refundTargetFacts']
) => {
  const touchedRefundOf = Object.hasOwn(patch, 'reviewRefundOf');
  const collection = getImportDraftRowsCollection(draftId);
  applyImportDraftRefundTargetFactDelta(draftId, {
    merge: refundTargetFacts,
    previousRefundOf: touchedRefundOf ? original.reviewRefundOf : undefined,
    nextRefundOf: touchedRefundOf ? patch.reviewRefundOf : undefined,
    rows: collection.toArray,
  });
};

export const confirmPersistIntoCollection = (
  collection: ReturnType<typeof getImportDraftRowsCollection>,
  server: UpdateImportDraftRowResult | null,
  attempted: ImportReviewRow,
  original: ImportReviewRow,
  patch: UpdateImportDraftRowInput,
  draftId: string,
  options?: { skipRederive?: boolean; skipRefundFacts?: boolean }
) => {
  const serverRow = server?.row ?? null;
  const live = collection.get(attempted.id);

  if (!serverRow) {
    void collection.utils.writeUpdate(live ?? attempted);
    if (!options?.skipRederive) {
      rederiveImportDraftWorkingCopy(draftId);
    }
    return;
  }

  const keys = objectKeys(patch);
  const liveNewerKeys = new Set(
    live === undefined
      ? []
      : keys.filter((key) => isLiveNewerField(live, attempted, original, key))
  );
  const preferLive = liveNewerKeys.size > 0;
  // Base the write on the live row so concurrent edits to fields outside
  // this patch survive a slower save landing afterwards.
  const next: ImportReviewRow = { ...(live ?? attempted) };

  for (const key of keys) {
    Object.assign(next, {
      [key]:
        live !== undefined && liveNewerKeys.has(key)
          ? live[key]
          : serverRow[key as keyof ImportDraftRowPatchDelta],
    });
  }

  if (!preferLive) {
    const timestampSource = live ?? attempted;
    if (serverRow.updatedAt >= timestampSource.updatedAt) {
      next.updatedAt = serverRow.updatedAt;
    }
  }

  if (live) next.selectedForImport = live.selectedForImport;
  if (!live || replaceEqualDeep(live, next) !== live) {
    void collection.utils.writeUpdate(next);
  }
  if (!options?.skipRefundFacts) {
    syncRefundTargetFacts(draftId, patch, original, server?.refundTargetFacts);
  }
  if (!options?.skipRederive) {
    rederiveImportDraftWorkingCopy(draftId);
  }
};

const errorStatus = (error: unknown): number | undefined => {
  if (error === null || typeof error !== 'object') return undefined;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : undefined;
};

/** Server rejections stay failed until manual retry. Network and 5xx waits retry with backoff. */
const isTerminalSaveError = (error: unknown): boolean => {
  if (error instanceof ApiResponseContractError) return true;
  const status = errorStatus(error);
  return (
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429
  );
};

interface DrainAttempt {
  entry: PendingImportDraftPatch;
  attempted: ImportReviewRow;
  original: ImportReviewRow;
}

/**
 * Field-level union of two pending entries for one row. Overlay fields win
 * per-field; prior values union so neither side loses its pre-edit baseline.
 */
const mergePendingEntries = (
  base: PendingImportDraftPatch,
  overlay: PendingImportDraftPatch
): PendingImportDraftPatch => ({
  rowId: base.rowId,
  patch: { ...base.patch, ...overlay.patch },
  originalValues: { ...base.originalValues, ...overlay.originalValues },
  rev: overlay.rev,
  updatedAt: overlay.updatedAt,
  error: overlay.error,
});

const createReviewPersistence = (draftId: string): ReviewPersistence => {
  let released = false;
  const isReleased = () => released;
  let everSaved = false;
  const entries = new Map<string, PendingImportDraftPatch>();
  let drainPromise: Promise<void> | null = null;
  let drainDirty = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let backoffMs = RETRY_BACKOFF_BASE_MS;
  let dirtyController: AbortController | undefined;
  const listeners = new Set<() => void>();

  let durableStored = false;

  const deriveSnapshot = (): ReviewPersistenceSnapshot => {
    const active = [...entries.values()];
    const failedEntries = active.filter((entry) => entry.error !== null);
    let status: ReviewPersistenceStatus = 'idle';
    if (active.length === 0) {
      status = everSaved ? 'saved' : 'idle';
    } else if (drainPromise) {
      status = 'saving';
    } else if (failedEntries.length > 0) {
      status = 'failed';
    } else if (retryTimer) {
      status = 'queued';
    } else {
      status = 'saving';
    }
    if (isReleased()) status = 'idle';
    return {
      status,
      failedFieldKeys: isReleased()
        ? new Map()
        : new Map(
            failedEntries.map((entry) => [
              entry.rowId,
              Object.keys(entry.patch),
            ])
          ),
      pendingCount: active.length,
      durable: durableStored,
    };
  };

  let snapshot: ReviewPersistenceSnapshot = deriveSnapshot();

  const refreshSnapshot = (): boolean => {
    const next = deriveSnapshot();
    if (deepEquals(next, snapshot)) return false;
    snapshot = next;
    return true;
  };

  const notify = () => {
    if (!refreshSnapshot()) return;
    for (const listener of listeners) listener();
  };

  const abortDirtySignal = () => {
    if (!dirtyController) return;
    const controller = dirtyController;
    dirtyController = undefined;
    controller.abort();
  };

  const cancelRetryTimer = () => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = undefined;
  };

  const channel =
    typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(`ploutizo-pending-import:${draftId}`)
      : null;

  const putEntry = (entry: PendingImportDraftPatch, broadcast: boolean) => {
    void rawStorePromise
      .then((resolvedStore) => resolvedStore.put(entry))
      .catch(() => undefined);
    if (!broadcast) return;
    try {
      channel?.postMessage(entry);
    } catch {
      // Another tab receiving is best effort; the shared store still merges on load.
    }
  };

  const persistEntry = (entry: PendingImportDraftPatch) =>
    putEntry(entry, true);
  const persistMergedSilently = (entry: PendingImportDraftPatch) =>
    putEntry(entry, false);

  if (channel) {
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (isReleased()) return;
      const data = event.data as {
        rowId?: unknown;
        patch?: unknown;
        rev?: unknown;
        originalValues?: unknown;
        error?: unknown;
        updatedAt?: unknown;
      } | null;
      if (
        !data ||
        typeof data.rowId !== 'string' ||
        typeof data.patch !== 'object' ||
        data.patch === null ||
        typeof data.rev !== 'string' ||
        typeof data.originalValues !== 'object' ||
        data.originalValues === null ||
        (data.error !== null &&
          data.error !== undefined &&
          typeof data.error !== 'string') ||
        typeof data.updatedAt !== 'string'
      ) {
        return;
      }
      const incoming = data as unknown as PendingImportDraftPatch;
      const existing = entries.get(incoming.rowId);
      const merged = existing
        ? mergePendingEntries(existing, incoming)
        : incoming;
      if (existing && merged.rev === existing.rev) return;
      entries.set(incoming.rowId, merged);
      persistMergedSilently(merged);
      notify();
      scheduleSave();
    };
  }

  const removeEntry = (rowId: string, rev: string) => {
    if (entries.get(rowId)?.rev !== rev) return;
    entries.delete(rowId);
    void rawStorePromise
      .then((resolvedStore) => resolvedStore.remove(rowId, rev))
      .catch(() => undefined);
  };

  const resetBackoff = () => {
    backoffMs = RETRY_BACKOFF_BASE_MS;
  };

  const scheduleRetry = () => {
    cancelRetryTimer();
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      void drainNow();
    }, backoffMs);
    backoffMs = Math.min(backoffMs * 2, RETRY_BACKOFF_MAX_MS);
  };

  const markEntryFailed = (entry: PendingImportDraftPatch, message: string) => {
    const current = entries.get(entry.rowId);
    if (!current || current.rev !== entry.rev) return;
    const failed: PendingImportDraftPatch = { ...current, error: message };
    entries.set(entry.rowId, failed);
    persistEntry(failed);
  };

  const drainOnce = async (): Promise<void> => {
    const scope = beginWorkingSetScope();
    const collection = getImportDraftRowsCollection(draftId);
    const batch = [...entries.values()].filter((entry) => entry.error === null);
    if (batch.length === 0) return;

    const attempts: DrainAttempt[] = [];
    for (const entry of batch) {
      const attempted = collection.get(entry.rowId);
      if (!attempted) {
        markEntryFailed(entry, 'Row not found in working copy');
        continue;
      }
      const original: ImportReviewRow = { ...attempted };
      Object.assign(original, entry.originalValues);
      attempts.push({ entry, attempted, original });
    }
    if (attempts.length === 0) return;
    if (!scope.isCurrent()) return;

    let allConfirmedOverall = true;
    for (
      let chunkStart = 0;
      chunkStart < attempts.length;
      chunkStart += IMPORT_DRAFT_BATCH_MAX_ROWS
    ) {
      const chunkAttempts = attempts.slice(
        chunkStart,
        chunkStart + IMPORT_DRAFT_BATCH_MAX_ROWS
      );
      const rows: ImportDraftRowBatchUpdate[] = chunkAttempts.map(
        ({ entry }) => ({
          id: entry.rowId,
          ...entry.patch,
        })
      );
      try {
        // eslint-disable-next-line react-doctor/async-await-in-loop -- chunks send serially to preserve per-chunk confirm, stop-on-failure, and single-in-flight drain pacing
        const result = await fetchUpdateImportDraftRows(
          draftId,
          rows,
          safeRandomUUID()
        );
        if (isReleased() || !scope.isCurrent()) return;

        const serverById = new Map(result.rows.map((row) => [row.id, row]));
        void collection.utils.writeBatch(() => {
          for (const { entry, attempted, original } of chunkAttempts) {
            const serverRow = serverById.get(entry.rowId);
            confirmPersistIntoCollection(
              collection,
              serverRow ? { row: serverRow } : null,
              attempted,
              original,
              entry.patch,
              draftId,
              { skipRederive: true, skipRefundFacts: true }
            );
          }
        });
        let allConfirmed = true;
        const rowsForRefundDelta = collection.toArray;
        for (const { entry, original } of chunkAttempts) {
          if (!serverById.has(entry.rowId)) {
            allConfirmed = false;
            markEntryFailed(entry, 'Row missing from server response');
            continue;
          }
          removeEntry(entry.rowId, entry.rev);
          if (Object.hasOwn(entry.patch, 'reviewRefundOf')) {
            applyImportDraftRefundTargetFactDelta(draftId, {
              merge: result.refundTargetFacts,
              previousRefundOf: original.reviewRefundOf,
              nextRefundOf: entry.patch.reviewRefundOf,
              rows: rowsForRefundDelta,
            });
          }
        }
        if (
          result.refundTargetFacts &&
          chunkAttempts.every(
            (a) => !Object.hasOwn(a.entry.patch, 'reviewRefundOf')
          )
        ) {
          applyImportDraftRefundTargetFactDelta(draftId, {
            merge: result.refundTargetFacts,
            rows: collection.toArray,
          });
        }
        allConfirmedOverall = allConfirmedOverall && allConfirmed;
        rederiveImportDraftWorkingCopy(draftId);
      } catch (error) {
        if (isReleased() || !scope.isCurrent()) return;
        allConfirmedOverall = false;
        void collection.utils.writeBatch(() => {
          for (const { entry, attempted, original } of chunkAttempts) {
            confirmPersistIntoCollection(
              collection,
              null,
              attempted,
              original,
              entry.patch,
              draftId,
              { skipRederive: true, skipRefundFacts: true }
            );
          }
        });
        const terminal = isTerminalSaveError(error);
        for (const { entry, original } of chunkAttempts) {
          const current = entries.get(entry.rowId);
          if (!current || current.rev !== entry.rev) continue;
          if (terminal) {
            markEntryFailed(entry, getApiErrorMessage(error, 'Save failed'));
          }
          if (Object.hasOwn(entry.patch, 'reviewRefundOf')) {
            const removeIds = resolveRefundTargetFactRemovals(
              original.reviewRefundOf,
              entry.patch.reviewRefundOf,
              collection.toArray
            );
            if (removeIds.length > 0) {
              mergeImportDraftRefundTargetFacts(draftId, { removeIds });
            }
          }
        }
        if (!terminal) scheduleRetry();
        rederiveImportDraftWorkingCopy(draftId);
        break;
      }
    }
    if (allConfirmedOverall) {
      everSaved = true;
      resetBackoff();
    }
  };

  const drainNow = (): Promise<void> => {
    if (isReleased()) return Promise.resolve();
    cancelRetryTimer();
    if (drainPromise) {
      drainDirty = true;
      return drainPromise;
    }
    drainPromise = (async () => {
      const takeDirty = () => {
        const wasDirty = drainDirty;
        drainDirty = false;
        return wasDirty;
      };
      do {
        drainDirty = false;

        await drainOnce();
      } while (takeDirty() && !isReleased());
    })()
      .catch(() => undefined)
      .finally(() => {
        drainPromise = null;
        notify();
      });
    notify();
    return drainPromise;
  };

  let pendingTx: Transaction<ImportReviewRow> | undefined;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;

  const clearDebounceTimer = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = undefined;
  };

  const commitPendingTx = () => {
    if (!pendingTx || pendingTx.state !== 'pending') return;
    pendingTx.commit().catch(() => undefined);
  };

  const scheduleSave = () => {
    clearDebounceTimer();
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined;
      if (pendingTx) commitPendingTx();
      else void drainNow();
    }, REVIEW_PERSISTENCE_PACE_WAIT_MS);
  };

  const ensurePendingTx = () => {
    if (pendingTx) return pendingTx;
    const tx = createTransaction<ImportReviewRow>({
      autoCommit: false,
      mutationFn: async () => {
        if (pendingTx === tx) pendingTx = undefined;
        await drainNow();
      },
    });
    pendingTx = tx;
    return tx;
  };

  const applyViaPendingTx = (apply: () => void) => {
    ensurePendingTx().mutate(apply);
    scheduleSave();
  };

  const rawStorePromise = getPendingImportDraftPatchStore(draftId);
  const storePromise = rawStorePromise.then(async (resolvedStore) => {
    durableStored = resolvedStore.kind === 'indexeddb';
    const loaded = await resolvedStore.list().catch(() => []);
    for (const entry of loaded) {
      const existing = entries.get(entry.rowId);
      if (!existing) {
        entries.set(entry.rowId, entry);
        continue;
      }
      // Edits accepted while the store was opening must not clobber the
      // stored entry for the same row. Union both field sets and write the
      // merged entry back so the on-disk copy converges too.
      const merged = mergePendingEntries(entry, existing);
      entries.set(entry.rowId, merged);
      persistMergedSilently(merged);
    }
    notify();
    return resolvedStore;
  });

  const restorePromise = (async () => {
    const scope = beginWorkingSetScope();
    await storePromise.catch(() => undefined);
    if (isReleased() || !scope.isCurrent() || entries.size === 0) return;
    const collection = getImportDraftRowsCollection(draftId);
    try {
      await collection.preload();
    } catch {
      return;
    }
    if (isReleased() || !scope.isCurrent()) return;
    const restoredEntries = [...entries.values()].filter((entry) =>
      collection.get(entry.rowId)
    );
    if (restoredEntries.length === 0) return;
    ensurePendingTx().mutate(() => {
      for (const entry of restoredEntries) {
        collection.update(entry.rowId, (draft) => {
          Object.assign(draft, entry.patch);
        });
      }
    });
    rederiveImportDraftWorkingCopy(draftId);
    scheduleSave();
    notify();
  })().catch(() => undefined);

  const onOnline = () => {
    if (entries.size > 0) {
      resetBackoff();
      void drainNow();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnline);
  }

  const edit: ReviewPersistence['edit'] = (rowId, rawPatch) => {
    if (isReleased()) return;
    const patch = sanitizeImportMatchPatch(draftId, rawPatch);
    if (Object.keys(patch).length === 0) return;
    abortDirtySignal();

    const collection = getImportDraftRowsCollection(draftId);
    const liveBefore = collection.get(rowId);
    const existing = entries.get(rowId);
    if (!liveBefore && !existing) return;
    const originalValues: Partial<UpdateImportDraftRowInput> = {
      ...(existing?.originalValues ?? {}),
      ...(existing || !liveBefore
        ? {}
        : Object.fromEntries(
            objectKeys(patch).map((key) => [key, liveBefore[key]])
          )),
    };
    const entry: PendingImportDraftPatch = {
      rowId,
      patch: { ...(existing?.patch ?? {}), ...patch },
      originalValues,
      rev: safeRandomUUID(),
      updatedAt: new Date().toISOString(),
      error: null,
    };
    entries.set(rowId, entry);
    persistEntry(entry);

    applyViaPendingTx(() => applyOptimisticRowPatch(draftId, rowId, patch));
    notify();
  };

  const flush: ReviewPersistence['flush'] = async () => {
    if (isReleased()) return { ok: false };
    await restorePromise.catch(() => undefined);
    if (isReleased()) return { ok: false };
    resetBackoff();
    clearDebounceTimer();
    commitPendingTx();
    await drainNow();
    notify();
    return { ok: !isReleased() && entries.size === 0 };
  };

  const retry: ReviewPersistence['retry'] = async () => {
    for (const entry of [...entries.values()]) {
      if (entry.error === null) continue;
      const cleared: PendingImportDraftPatch = { ...entry, error: null };
      entries.set(entry.rowId, cleared);
      persistEntry(cleared);
    }
    resetBackoff();
    clearDebounceTimer();
    commitPendingTx();
    await drainNow();
  };

  const release: ReviewPersistence['release'] = () => {
    released = true;
    clearDebounceTimer();
    cancelRetryTimer();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline);
    }
    channel?.close();
    if (pendingTx?.state === 'pending') pendingTx.rollback();
    pendingTx = undefined;
    abortDirtySignal();
    notify();
    listeners.clear();
    if (instances.get(draftId) === instance) instances.delete(draftId);
  };

  const subscribe: ReviewPersistence['subscribe'] = (listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const signalUntilDirty: ReviewPersistence['signalUntilDirty'] = () => {
    dirtyController ??= new AbortController();
    return dirtyController.signal;
  };

  const instance: ReviewPersistence = {
    edit,
    flush,
    retry,
    release,
    getSnapshot: () => snapshot,
    subscribe,
    signalUntilDirty,
  };
  return instance;
};

const instances = new Map<string, ReviewPersistence>();

export const getReviewPersistence = (draftId: string): ReviewPersistence => {
  const existing = instances.get(draftId);
  if (existing) return existing;
  const created = createReviewPersistence(draftId);
  instances.set(draftId, created);
  return created;
};

/** Household / working-set switch: release every draft's Review persistence. */
export const releaseAllReviewPersistence = () => {
  for (const instance of [...instances.values()]) instance.release();
};
