import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { useLiveQuery } from '@tanstack/react-db';
import type { ImportReviewRow } from '@ploutizo/types';
import type { UpdateImportDraftRowInput } from '@ploutizo/validators';
import { useGetHouseholdSettings } from '@/lib/data-access/household/useGetHouseholdSettings';
import { releaseImportDraftReviewRuntime } from './releaseImportDraftReviewRuntime';
import {
  getEffectiveImportDraftRows,
  getImportDraftRowsCollection,
} from './getImportDraftRowsCollection';
import {
  getImportDraftSelectionCollection,
  resolveEffectiveSelectionFields,
} from './importDraftSessionCollections';
import { getImportDraftReviewRuntime } from './importDraftReviewRuntime';
import { subscribeImportReviewEvaluations } from './importReviewEvaluations';
import { useImportDraftMeta } from './useImportDraftMeta';
import {
  applyImportReviewEntrySelection,
  syncImportReviewSelectionOnStatusChange,
} from './importReviewSelectionSession';
import { setImportDraftSelection } from './setImportDraftSelection';
import { getReviewPersistence } from './reviewPersistence';
import type { ImportDraftMeta } from './toImportDraftMeta';

export interface ImportReviewSession {
  meta: ImportDraftMeta | undefined;
  rows: ImportReviewRow[];
  isLoading: boolean;
  isError: boolean;
  /** Single write surface for reviewed import values (ADR 0005). */
  updateRow: (rowId: string, patch: UpdateImportDraftRowInput) => void;
  /** Session-only import-set selection (match decisions in working copy; server re-verifies at Continue). */
  setSelection: (rowIds: string[], selectedForImport: boolean) => void;
  retryAutosave: () => void;
  /** Save queued edits now. Returns false when Failed remains. */
  flush: () => Promise<boolean>;
  /** Re-apply entry selection defaults (e.g. after Finalize → Review). */
  resetSelectionToEntryDefaults: () => void;
}

/**
 * Review-session working-copy façade (ADR 0005).
 * Hydrates rows collection + slim meta from one draft GET while the review route is mounted.
 */
export const useImportReviewSession = (
  draftId: string
): ImportReviewSession => {
  const rowsCollection = useMemo(
    () => getImportDraftRowsCollection(draftId),
    [draftId]
  );
  const selectionCollection = useMemo(
    () => getImportDraftSelectionCollection(draftId),
    [draftId]
  );
  const settingsQuery = useGetHouseholdSettings();
  const autoCheckImportRowWhenReady =
    settingsQuery.data?.autoCheckImportRowWhenReady ?? false;
  const previousStatusByIdRef = useRef<Map<string, ImportReviewRow['status']>>(
    new Map()
  );

  useEffect(() => {
    previousStatusByIdRef.current = new Map();
  }, [draftId]);

  useEffect(() => {
    return () => {
      releaseImportDraftReviewRuntime(draftId);
    };
  }, [draftId]);

  const meta = useImportDraftMeta(draftId);

  const liveRows = useLiveQuery({
    query: (q) =>
      q
        .from({ row: rowsCollection })
        .orderBy(({ row }) => row.rowNumber, 'asc'),
  });
  const liveSelection = useLiveQuery({
    query: (q) => q.from({ entry: selectionCollection }),
  });
  const selectionByRowId = useMemo(
    () => new Map(liveSelection.data.map((entry) => [entry.id, entry])),
    [liveSelection.data]
  );

  const subscribeEvaluations = useCallback(
    (onStoreChange: () => void) =>
      subscribeImportReviewEvaluations(draftId, onStoreChange),
    [draftId]
  );
  const getEvaluations = useCallback(
    () => getImportDraftReviewRuntime(draftId).evaluations,
    [draftId]
  );
  const evaluations = useSyncExternalStore(
    subscribeEvaluations,
    getEvaluations,
    getEvaluations
  );
  // Reuse merged objects for rows whose sources are unchanged so one-row
  // publishes do not invalidate the whole grid's row identities.
  const mergedRowCacheRef = useRef(
    new Map<
      string,
      {
        source: ImportReviewRow;
        entry: ReturnType<typeof selectionByRowId.get>;
        status: ImportReviewRow['status'] | undefined;
        invalidReason: string | null | undefined;
        merged: ImportReviewRow;
      }
    >()
  );
  const rows = useMemo(
    () =>
      liveRows.data.map((row) => {
        const entry = selectionByRowId.get(row.id);
        const evaluation = evaluations.get(row.id);
        const cached = mergedRowCacheRef.current.get(row.id);
        if (
          cached &&
          cached.source === row &&
          cached.entry === entry &&
          cached.status === evaluation?.status &&
          cached.invalidReason === evaluation?.invalidReason
        ) {
          return cached.merged;
        }
        const effective = {
          ...row,
          ...resolveEffectiveSelectionFields(row, entry),
        };
        const merged =
          !evaluation ||
          (evaluation.status === effective.status &&
            evaluation.invalidReason === effective.invalidReason)
            ? effective
            : {
                ...effective,
                status: evaluation.status,
                invalidReason: evaluation.invalidReason,
              };
        mergedRowCacheRef.current.set(row.id, {
          source: row,
          entry,
          status: evaluation?.status,
          invalidReason: evaluation?.invalidReason,
          merged,
        });
        return merged;
      }),
    [liveRows.data, evaluations, selectionByRowId]
  );

  useEffect(() => {
    syncImportReviewSelectionOnStatusChange({
      draftId,
      rows,
      previousStatusById: previousStatusByIdRef.current,
      autoCheckImportRowWhenReady,
    });
    previousStatusByIdRef.current = new Map(
      rows.map((row) => [row.id, row.status])
    );
  }, [draftId, rows, autoCheckImportRowWhenReady]);

  const updateRow = useCallback(
    (rowId: string, patch: UpdateImportDraftRowInput) => {
      getReviewPersistence(draftId).edit(rowId, patch);
    },
    [draftId]
  );

  const setSelection = useCallback(
    (rowIds: string[], selectedForImport: boolean) => {
      setImportDraftSelection(draftId, rowIds, selectedForImport);
    },
    [draftId]
  );

  const resetSelectionToEntryDefaults = useCallback(() => {
    applyImportReviewEntrySelection(
      draftId,
      getEffectiveImportDraftRows(draftId)
    );
  }, [draftId]);

  const retryAutosave = useCallback(() => {
    void getReviewPersistence(draftId).retry();
  }, [draftId]);

  const flush = useCallback(async () => {
    const { ok } = await getReviewPersistence(draftId).flush();
    return ok;
  }, [draftId]);

  const isError = liveRows.isLoadingError;
  return {
    meta,
    rows,
    isLoading:
      !isError &&
      (meta === undefined ||
        (rows.length === 0 && (liveRows.isLoading || !liveRows.isReady))),
    isError,
    updateRow,
    setSelection,
    retryAutosave,
    flush,
    resetSelectionToEntryDefaults,
  };
};
