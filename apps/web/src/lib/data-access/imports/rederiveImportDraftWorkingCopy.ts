import {
  evaluateImportDraft,
  toImportDraftDurableRowFromDraftRow,
} from '@ploutizo/utils';
import type { ImportDraftRowEvaluation } from '@ploutizo/utils';
import type { ImportReviewRow } from '@ploutizo/types';
import { getImportDraftEvaluationContext } from './importDraftSessionCollections';
import { getEffectiveImportDraftRows } from './getImportDraftRowsCollection';
import { isImportRowSelectedForImport } from './importReviewSelection';
import { publishImportReviewEvaluations } from './importReviewEvaluations';

/** Shared evaluator over working-copy rows + session facts. */
export const evaluateImportDraftWorkingCopy = (
  draftId: string,
  rows?: readonly ImportReviewRow[]
): Map<string, ImportDraftRowEvaluation> | null => {
  const context = getImportDraftEvaluationContext(draftId);
  if (!context) return null;

  const workingRows = rows ?? getEffectiveImportDraftRows(draftId);
  if (workingRows.length === 0) return null;

  const durableRows = workingRows.map((row) =>
    toImportDraftDurableRowFromDraftRow(
      row,
      isImportRowSelectedForImport(row.selectedForImport)
    )
  );

  return evaluateImportDraft(durableRows, context);
};

/**
 * Re-run the shared draft evaluator and publish derived evaluations.
 * Status is never written into synced rows; session and per-row reads
 * merge evaluations at the boundary. Optimistic paced patches publish
 * single-row status inline, then call this for siblings.
 */
export const rederiveImportDraftWorkingCopy = (
  draftId: string,
  options?: {
    evaluations?: Map<string, ImportDraftRowEvaluation> | null;
  }
) => {
  const evaluations =
    options && 'evaluations' in options
      ? options.evaluations
      : evaluateImportDraftWorkingCopy(draftId);
  if (!evaluations) return;
  publishImportReviewEvaluations(draftId, evaluations);
};
