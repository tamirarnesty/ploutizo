import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { eq, useLiveQuery } from '@tanstack/react-db';
import type { ImportReviewRow } from '@ploutizo/types';
import { getImportDraftRowsCollection } from './getImportDraftRowsCollection';
import {
  getImportDraftSelectionCollection,
  resolveEffectiveSelectionFields,
} from './importDraftSessionCollections';
import {
  getImportReviewRowEvaluation,
  subscribeImportReviewEvaluations,
} from './importReviewEvaluations';

export const useImportReviewRow = (
  draftId: string,
  rowId: string
): ImportReviewRow | undefined => {
  const collection = useMemo(
    () => getImportDraftRowsCollection(draftId),
    [draftId]
  );
  const selectionCollection = useMemo(
    () => getImportDraftSelectionCollection(draftId),
    [draftId]
  );

  const liveRow = useLiveQuery({
    query: (q) => {
      if (!rowId) return undefined;
      return q
        .from({ row: collection })
        .where(({ row }) => eq(row.id, rowId))
        .findOne();
    },
  });
  const liveEntry = useLiveQuery({
    query: (q) => {
      if (!rowId) return undefined;
      return q
        .from({ entry: selectionCollection })
        .where(({ entry }) => eq(entry.id, rowId))
        .findOne();
    },
  });

  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      subscribeImportReviewEvaluations(draftId, onStoreChange),
    [draftId]
  );
  const getSnapshot = useCallback(
    () => getImportReviewRowEvaluation(draftId, rowId),
    [draftId, rowId]
  );
  const evaluation = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const row = liveRow.data;
  const entry = liveEntry.data;
  return useMemo(() => {
    if (!row) return undefined;
    const effective = {
      ...row,
      ...resolveEffectiveSelectionFields(row, entry),
    };
    if (
      !evaluation ||
      (evaluation.status === effective.status &&
        evaluation.invalidReason === effective.invalidReason)
    ) {
      return effective;
    }
    return {
      ...effective,
      status: evaluation.status,
      invalidReason: evaluation.invalidReason,
    };
  }, [row, entry, evaluation]);
};
