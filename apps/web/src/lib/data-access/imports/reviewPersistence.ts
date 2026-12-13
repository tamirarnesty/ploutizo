import { replaceEqualDeep } from '@tanstack/react-query';
import { createPacedMutations, deepEquals } from '@tanstack/db';
import type { ImportReviewRow } from '@ploutizo/types';
import type {
  ImportDraftPersistedRow,
  UpdateImportDraftRowInput,
  UpdateImportDraftRowResult,
} from '@ploutizo/validators';
import { beginWorkingSetScope } from '@/lib/access/working-set-registry';
import type { WorkingSetScope } from '@/lib/access/working-set-registry';
import { objectKeys } from '@/lib/object-keys';
import { fetchUpdateImportDraftRows } from './fetchUpdateImportDraftRows';
import { getImportDraftRowsCollection } from './getImportDraftRowsCollection';
import { sanitizeImportMatchPatch } from './importMatchTargetOnAccount';
import {
  applyOptimisticRowPatch,
  patchFromLiveKeys,
  toValidatorPatch,
} from './importDraftRowOptimisticPatch';
import {
  applyImportDraftRefundTargetFactDelta,
  mergeImportDraftRefundTargetFacts,
  resolveRefundTargetFactRemovals,
} from './mergeImportDraftRefundTargetFacts';
import { rederiveImportDraftWorkingCopy } from './rederiveImportDraftWorkingCopy';
import type { ImportDraftRowBatchUpdate } from './fetchUpdateImportDraftRows';
import type {
  DebounceStrategy,
  PendingMutation,
  Transaction,
} from '@tanstack/db';

export const REVIEW_PERSISTENCE_PACE_WAIT_MS = 3000;

export type ReviewPersistenceStatus = 'idle' | 'saving' | 'saved' | 'failed';

export interface ReviewPersistenceSnapshot {
  status: ReviewPersistenceStatus;
  failedFieldKeys: ReadonlyMap<string, string[]>;
}

/**
 * Review persistence (ADR 0005): saves reviewed import values for one
 * Review import. Callers edit, flush, retry and read status; pacing, batch
 * PATCH, server write-back, and per-row failure tracking stay behind it.
 */
export interface ReviewPersistence {
  /** Optimistically patch the working copy and queue it for a debounced save. */
  edit: (rowId: string, patch: UpdateImportDraftRowInput) => void;
  /** Commit queued edits now and wait until nothing is saving. `ok` is false if any row failed. */
  flush: () => Promise<{ ok: boolean }>;
  /** Re-send the current dirty diff of failed rows. */
  retry: () => Promise<void>;
  /** Drop queued work and state; subscribers are told once. */
  release: () => void;
  getSnapshot: () => ReviewPersistenceSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** Aborts the first time new work begins saving; used to drop obsolete requests. */
  signalUntilDirty: () => AbortSignal;
}

type FlushableDebounceStrategy = DebounceStrategy & { flush: () => void };

/**
 * Debounce with a flush escape hatch. The stock strategy owns commit timing
 * with no way to run it early, but leaving the review must persist queued
 * edits immediately instead of waiting out the pace.
 */
const flushableDebounceStrategy = (wait: number): FlushableDebounceStrategy => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pendingRun: (() => unknown) | null = null;

  const runPending = () => {
    const run = pendingRun;
    pendingRun = null;
    run?.();
  };

  return {
    _type: 'debounce',
    options: { wait },
    execute(fn, onAdmit) {
      onAdmit?.();
      pendingRun = fn;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        runPending();
      }, wait);
    },
    flush() {
      if (!timer) return;
      clearTimeout(timer);
      timer = undefined;
      runPending();
    },
    cleanup() {
      if (timer) clearTimeout(timer);
      timer = undefined;
      pendingRun = null;
    },
  };
};

const fieldValuesEqual = (left: unknown, right: unknown) =>
  replaceEqualDeep(left, right) === left;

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
          : serverRow[key as keyof ImportDraftPersistedRow],
    });
  }

  if (!preferLive) {
    const timestampSource = live ?? next;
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

interface PersistAttempt {
  rowId: string;
  patch: UpdateImportDraftRowInput;
  attempted: ImportReviewRow;
  original: ImportReviewRow;
}

const isRowUpdateMutation = (
  mutation: PendingMutation<ImportReviewRow> | undefined
): mutation is PendingMutation<ImportReviewRow, 'update'> =>
  mutation?.type === 'update';

const createReviewPersistence = (draftId: string): ReviewPersistence => {
  let released = false;
  const isReleased = () => released;
  let persistRunning = false;
  // Saves for one draft run sequentially. Patches carry absolute field
  // values, so a slower older save must never land after a newer one.
  let persistChain: Promise<unknown> = Promise.resolve();
  let latestTx: Transaction<ImportReviewRow> | null = null;
  let persistScope: WorkingSetScope = beginWorkingSetScope();
  let dirtyController: AbortController | undefined;
  const failedFieldKeys = new Map<string, string[]>();
  const listeners = new Set<() => void>();

  const strategy = flushableDebounceStrategy(REVIEW_PERSISTENCE_PACE_WAIT_MS);

  const deriveSnapshot = (): ReviewPersistenceSnapshot => {
    const txActive =
      latestTx?.state === 'pending' || latestTx?.state === 'persisting';
    const saving = persistRunning || txActive;
    let status: ReviewPersistenceStatus = 'idle';
    if (saving) status = 'saving';
    else if (failedFieldKeys.size > 0) status = 'failed';
    // Scope staleness only arrives via working-set replacement, whose
    // cleanup releases this instance and nulls latestTx before any commit.
    else if (latestTx?.state === 'completed') status = 'saved';

    return {
      status,
      failedFieldKeys: new Map(
        [...failedFieldKeys].map(([rowId, keys]) => [rowId, [...keys]])
      ),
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

  const clearFailedKeys = (rowId: string, succeededKeys: readonly string[]) => {
    const existing = failedFieldKeys.get(rowId);
    if (!existing) return;
    const succeeded = new Set(succeededKeys);
    const remaining = existing.filter((key) => !succeeded.has(key));
    if (remaining.length === 0) failedFieldKeys.delete(rowId);
    else failedFieldKeys.set(rowId, remaining);
  };

  const recordFailedKeys = (
    entries: readonly { rowId: string; patch: UpdateImportDraftRowInput }[]
  ) => {
    for (const { rowId, patch } of entries) {
      const existing = failedFieldKeys.get(rowId) ?? [];
      failedFieldKeys.set(rowId, [
        ...new Set([...existing, ...Object.keys(patch)]),
      ]);
    }
  };

  const runPersist = (
    attempts: readonly PersistAttempt[],
    scope: WorkingSetScope
  ): Promise<boolean> => {
    const task = persistChain.then(() => runPersistNow(attempts, scope));
    persistChain = task.catch(() => undefined);
    return task;
  };

  const runPersistNow = async (
    attempts: readonly PersistAttempt[],
    scope: WorkingSetScope
  ): Promise<boolean> => {
    if (released) return false;
    const collection = getImportDraftRowsCollection(draftId);
    const nonEmpty = attempts.filter(
      (entry) => Object.keys(entry.patch).length > 0
    );

    if (!scope.isCurrent()) return false;

    if (nonEmpty.length === 0) {
      return true;
    }

    persistRunning = true;
    notify();
    try {
      const rows: ImportDraftRowBatchUpdate[] = nonEmpty.map(
        ({ rowId, patch }) => ({ id: rowId, ...patch })
      );
      const result = await fetchUpdateImportDraftRows(draftId, rows);
      if (!scope.isCurrent() || isReleased()) return false;

      const serverById = new Map(result.rows.map((row) => [row.id, row]));

      void collection.utils.writeBatch(() => {
        for (const entry of nonEmpty) {
          const serverRow = serverById.get(entry.rowId);
          confirmPersistIntoCollection(
            collection,
            serverRow ? { row: serverRow } : null,
            entry.attempted,
            entry.original,
            entry.patch,
            draftId,
            { skipRederive: true, skipRefundFacts: true }
          );
          if (serverRow) {
            clearFailedKeys(entry.rowId, Object.keys(entry.patch));
          }
        }
      });

      if (result.refundTargetFacts) {
        applyImportDraftRefundTargetFactDelta(draftId, {
          merge: result.refundTargetFacts,
          rows: collection.toArray,
        });
      }
      rederiveImportDraftWorkingCopy(draftId);
      return true;
    } catch {
      if (!scope.isCurrent() || isReleased()) return false;
      void collection.utils.writeBatch(() => {
        for (const entry of nonEmpty) {
          confirmPersistIntoCollection(
            collection,
            null,
            entry.attempted,
            entry.original,
            entry.patch,
            draftId,
            { skipRederive: true, skipRefundFacts: true }
          );
        }
      });
      recordFailedKeys(nonEmpty);
      const removeIds = nonEmpty.flatMap((entry) =>
        resolveRefundTargetFactRemovals(
          Object.hasOwn(entry.patch, 'reviewRefundOf')
            ? entry.original.reviewRefundOf
            : undefined,
          Object.hasOwn(entry.patch, 'reviewRefundOf')
            ? entry.patch.reviewRefundOf
            : undefined,
          collection.toArray
        )
      );
      if (removeIds.length > 0) {
        mergeImportDraftRefundTargetFacts(draftId, { removeIds });
      }
      rederiveImportDraftWorkingCopy(draftId);
      return false;
    } finally {
      persistRunning = false;
      notify();
    }
  };

  const pacedEdit = createPacedMutations<
    {
      rowId: string;
      patch: UpdateImportDraftRowInput;
    },
    ImportReviewRow
  >({
    onMutate: ({ rowId, patch }) => {
      applyOptimisticRowPatch(draftId, rowId, patch);
    },
    mutationFn: async ({ transaction }) => {
      const scope = persistScope;
      const collection = getImportDraftRowsCollection(draftId);
      const attempts = transaction.mutations
        .filter(isRowUpdateMutation)
        .map((mutation) => {
          const rowId = mutation.key;
          const attempted = mutation.modified;
          const live = collection.get(rowId) ?? attempted;
          const patch = sanitizeImportMatchPatch(draftId, {
            ...patchFromLiveKeys(live, failedFieldKeys.get(rowId) ?? []),
            ...toValidatorPatch(mutation.changes),
          });
          return { rowId, patch, attempted, original: mutation.original };
        });
      await runPersist(attempts, scope);
    },
    strategy,
  });

  const waitUntilNotSaving = () =>
    new Promise<void>((resolve) => {
      const check = () => {
        if (snapshot.status !== 'saving') {
          listeners.delete(check);
          resolve();
        }
      };
      listeners.add(check);
      check();
    });

  const edit: ReviewPersistence['edit'] = (rowId, rawPatch) => {
    if (released) return;
    const patch = sanitizeImportMatchPatch(draftId, rawPatch);
    if (Object.keys(patch).length === 0) return;
    persistScope = beginWorkingSetScope();
    abortDirtySignal();

    const tx = pacedEdit({ rowId, patch });
    latestTx = tx;
    const refreshOnSettle = () => {
      if (!released) notify();
    };
    void tx.when('settled').then(refreshOnSettle, refreshOnSettle);
    notify();
  };

  const flush: ReviewPersistence['flush'] = async () => {
    strategy.flush();
    const tx = latestTx;
    if (tx && (tx.state === 'pending' || tx.state === 'persisting')) {
      await tx.when('settled').catch(() => undefined);
    }
    notify();
    await waitUntilNotSaving();
    return { ok: !released && snapshot.status !== 'failed' };
  };

  const retry: ReviewPersistence['retry'] = async () => {
    const collection = getImportDraftRowsCollection(draftId);
    const attempts = [...failedFieldKeys].flatMap(([rowId, keys]) => {
      const live = collection.get(rowId);
      if (!live) return [];
      const patch = sanitizeImportMatchPatch(
        draftId,
        patchFromLiveKeys(live, keys)
      );
      if (Object.keys(patch).length === 0) return [];
      return [{ rowId, patch, attempted: live, original: live }];
    });
    if (attempts.length === 0) return;

    const scope = beginWorkingSetScope();
    if (!scope.isCurrent()) return;

    await runPersist(attempts, scope);
  };

  const release: ReviewPersistence['release'] = () => {
    released = true;
    strategy.cleanup();
    if (latestTx?.state === 'pending') latestTx.rollback();
    latestTx = null;
    failedFieldKeys.clear();
    persistRunning = false;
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
