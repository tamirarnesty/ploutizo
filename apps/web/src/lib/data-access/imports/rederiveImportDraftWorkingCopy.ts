import {
  evaluateImportDraft,
  toImportDraftDurableRowFromDraftRow,
} from '@ploutizo/utils';
import type { ImportDraftRowEvaluation } from '@ploutizo/utils';
import type { ImportReviewRow } from '@ploutizo/types';
import type { ImportDraft } from '@ploutizo/validators';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import { getImportDraftRowsCollection } from './getImportDraftRowsCollection';
import { isImportRowSelectedForImport } from './importReviewSelection';
import { importDraftQueryKey } from './queryKeys';
import { publishImportReviewEvaluations } from './importReviewEvaluations';

/** Shared evaluator over working-copy rows + session facts. */
export const evaluateImportDraftWorkingCopy = (
  draftId: string,
  rows?: readonly ImportReviewRow[]
): Map<string, ImportDraftRowEvaluation> | null => {
  const draft = getActiveQueryClient().getQueryData<ImportDraft>(
    importDraftQueryKey(draftId)
  );
  if (!draft?.account.id) return null;

  const workingRows = rows ?? getImportDraftRowsCollection(draftId).toArray;
  if (workingRows.length === 0) return null;

  const durableRows = workingRows.map((row) =>
    toImportDraftDurableRowFromDraftRow(
      row,
      isImportRowSelectedForImport(row.selectedForImport)
    )
  );

  return evaluateImportDraft(durableRows, {
    targetAccountId: draft.account.id,
    existingExpenses: new Map(Object.entries(draft.refundTargetFacts)),
    existingTransactions: Object.values(draft.matchTargetFacts),
  });
};

const applyEvaluationsToCollection = (
  draftId: string,
  evaluations: ReadonlyMap<string, ImportDraftRowEvaluation>,
  skipIds?: ReadonlySet<string>
) => {
  const collection = getImportDraftRowsCollection(draftId);
  void collection.utils.writeBatch(() => {
    for (const row of collection.toArray) {
      if (skipIds?.has(row.id)) continue;
      const evaluation = evaluations.get(row.id);
      if (!evaluation) continue;
      if (
        row.status === evaluation.status &&
        row.invalidReason === evaluation.invalidReason
      ) {
        continue;
      }
      void collection.utils.writeUpdate({
        ...row,
        status: evaluation.status,
        invalidReason: evaluation.invalidReason,
      });
    }
  });
};

/**
 * Re-run the shared draft evaluator and write derived `status` /
 * `invalidReason` onto collection rows.
 *
 * Sole client status writer for review icons and Continue
 * (`canContinueImportReview` reads collection `status` only). Optimistic
 * paced patches may set status inline, then call this for siblings.
 */
export const rederiveImportDraftWorkingCopy = (
  draftId: string,
  options?: {
    skipIds?: ReadonlySet<string>;
    evaluations?: Map<string, ImportDraftRowEvaluation> | null;
  }
) => {
  const evaluations =
    options && 'evaluations' in options
      ? options.evaluations
      : evaluateImportDraftWorkingCopy(draftId);
  if (!evaluations) return;
  publishImportReviewEvaluations(draftId, evaluations);
  applyEvaluationsToCollection(draftId, evaluations, options?.skipIds);
};
