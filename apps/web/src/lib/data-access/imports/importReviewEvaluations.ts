import { useCallback, useSyncExternalStore } from 'react';
import { replaceEqualDeep } from '@tanstack/react-query';
import type { ImportDraftRowEvaluation } from '@ploutizo/utils';
import type { ImportReviewRow, ImportRowStatus } from '@ploutizo/types';
import {
  eachImportDraftReviewRuntime,
  getImportDraftReviewRuntime,
} from './importDraftReviewRuntime';

export const publishImportReviewEvaluations = (
  draftId: string,
  evaluations: ReadonlyMap<string, ImportDraftRowEvaluation>
) => {
  const runtime = getImportDraftReviewRuntime(draftId);
  const previous = runtime.evaluations;
  const merged = new Map<string, ImportDraftRowEvaluation>();
  let changed = false;

  for (const [rowId, evaluation] of evaluations) {
    const prior = previous.get(rowId);
    const stable =
      prior !== undefined ? replaceEqualDeep(prior, evaluation) : evaluation;
    if (stable !== prior) changed = true;
    merged.set(rowId, stable);
  }

  if (previous.size !== merged.size) changed = true;
  for (const rowId of previous.keys()) {
    if (!merged.has(rowId)) {
      changed = true;
      break;
    }
  }

  if (!changed) return;
  runtime.evaluations = merged;
  for (const listener of runtime.evaluationListeners) listener();
};

/**
 * Instant single-row status publish from an optimistic edit. Other
 * evaluation fields keep their previous values until the debounced full
 * rederive republishes the row.
 */
export const publishImportReviewRowStatus = (
  draftId: string,
  rowId: string,
  status: ImportRowStatus,
  invalidReason: string | null
) => {
  const runtime = getImportDraftReviewRuntime(draftId);
  const previous = runtime.evaluations.get(rowId);
  if (
    previous &&
    previous.status === status &&
    previous.invalidReason === invalidReason
  ) {
    return;
  }
  const next: ImportDraftRowEvaluation = previous
    ? { ...previous, status, invalidReason }
    : {
        status,
        blockers: [],
        invalidReason,
        refundLink: null,
        refundSuggestion: null,
        match: null,
      };
  runtime.evaluations = new Map(runtime.evaluations).set(rowId, next);
  for (const listener of runtime.evaluationListeners) listener();
};

export const mergeImportReviewEvaluation = (
  row: ImportReviewRow,
  evaluation: ImportDraftRowEvaluation | null | undefined
): ImportReviewRow => {
  if (!evaluation) return row;
  if (
    evaluation.status === row.status &&
    evaluation.invalidReason === row.invalidReason
  ) {
    return row;
  }
  return {
    ...row,
    status: evaluation.status,
    invalidReason: evaluation.invalidReason,
  };
};

export const getImportReviewRowEvaluation = (
  draftId: string,
  rowId: string
): ImportDraftRowEvaluation | null =>
  getImportDraftReviewRuntime(draftId).evaluations.get(rowId) ?? null;

export const subscribeImportReviewEvaluations = (
  draftId: string,
  listener: () => void
) => {
  const runtime = getImportDraftReviewRuntime(draftId);
  runtime.evaluationListeners.add(listener);
  return () => {
    runtime.evaluationListeners.delete(listener);
  };
};

export const endImportReviewEvaluations = () => {
  eachImportDraftReviewRuntime((runtime) => {
    runtime.evaluations = new Map();
    runtime.evaluationListeners.clear();
  });
};

/** Per-row evaluation subscription shared by the review context and row cells. */
export const useImportReviewRowEvaluation = (
  draftId: string,
  rowId: string
): ImportDraftRowEvaluation | null => {
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      subscribeImportReviewEvaluations(draftId, onStoreChange),
    [draftId]
  );
  const getSnapshot = useCallback(
    () => getImportReviewRowEvaluation(draftId, rowId),
    [draftId, rowId]
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
};
