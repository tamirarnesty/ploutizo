import { matchDecisionsForSelectedRows } from '@ploutizo/utils';
import { getImportDraftEvaluationContext } from './importDraftSessionCollections';
import { getImportDraftRowsCollection } from './getImportDraftRowsCollection';
import { importMatchTransactionIdForDraft } from './importMatchTargetOnAccount';
import { rederiveImportDraftWorkingCopy } from './rederiveImportDraftWorkingCopy';

/** Session-only selection: writes the working copy and match decisions, never the API. */
export const setImportDraftSelection = (
  draftId: string,
  rowIds: string[],
  selectedForImport: boolean
) => {
  if (rowIds.length === 0) return;
  const context = getImportDraftEvaluationContext(draftId);
  if (!context) return;

  const collection = getImportDraftRowsCollection(draftId);
  const rowIdSet = new Set(rowIds);
  const nextRows = collection.toArray.map((row) =>
    rowIdSet.has(row.id) ? { ...row, selectedForImport } : row
  );
  const patches = matchDecisionsForSelectedRows(nextRows, {
    rowIds,
    selectedForImport,
    targetAccountId: context.targetAccountId,
    existingTransactions: context.existingTransactions,
  });

  void collection.utils.writeBatch(() => {
    for (const row of nextRows) {
      if (!rowIdSet.has(row.id)) continue;
      const decided = patches.get(row.id) ?? null;
      void collection.utils.writeUpdate({
        ...row,
        reviewMatchedTransactionId: decided
          ? importMatchTransactionIdForDraft(draftId, decided)
          : null,
      });
    }
  });
  rederiveImportDraftWorkingCopy(draftId);
};
