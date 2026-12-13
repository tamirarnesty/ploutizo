import { matchDecisionsForSelectedRows } from '@ploutizo/utils';
import {
  getEffectiveImportDraftRows,
  getImportDraftRowsCollection,
} from './getImportDraftRowsCollection';
import {
  getImportDraftEvaluationContext,
  upsertImportDraftSelectionEntry,
} from './importDraftSessionCollections';
import { importMatchTransactionIdForDraft } from './importMatchTargetOnAccount';
import { rederiveImportDraftWorkingCopy } from './rederiveImportDraftWorkingCopy';

/** Session-only selection: writes overlay entries, never the API or synced rows. */
export const setImportDraftSelection = (
  draftId: string,
  rowIds: string[],
  selectedForImport: boolean
) => {
  if (rowIds.length === 0) return;
  const context = getImportDraftEvaluationContext(draftId);
  if (!context) return;

  const effectiveRows = getEffectiveImportDraftRows(draftId);
  const rowIdSet = new Set(rowIds);
  const nextRows = effectiveRows.map((row) =>
    rowIdSet.has(row.id) ? { ...row, selectedForImport } : row
  );
  const patches = matchDecisionsForSelectedRows(nextRows, {
    rowIds,
    selectedForImport,
    targetAccountId: context.targetAccountId,
    existingTransactions: context.existingTransactions,
  });
  const durableRows = getImportDraftRowsCollection(draftId);

  for (const rowId of rowIds) {
    const decided = patches.get(rowId) ?? null;
    upsertImportDraftSelectionEntry(draftId, {
      id: rowId,
      selectedForImport,
      matchedTransactionId: decided
        ? importMatchTransactionIdForDraft(draftId, decided)
        : null,
      baseMatchedTransactionId:
        durableRows.get(rowId)?.reviewMatchedTransactionId ?? null,
    });
  }
  rederiveImportDraftWorkingCopy(draftId);
};
