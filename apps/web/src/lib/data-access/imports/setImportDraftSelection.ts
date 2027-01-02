import {
  getImportDraftEvaluationContext,
  upsertImportDraftSelectionEntry,
} from './importDraftSessionCollections';
import { rederiveImportDraftWorkingCopy } from './rederiveImportDraftWorkingCopy';

/** Session-only selection: writes overlay entries, never the API or synced rows. */
export const setImportDraftSelection = (
  draftId: string,
  rowIds: string[],
  selectedForImport: boolean
) => {
  if (rowIds.length === 0) return;
  if (!getImportDraftEvaluationContext(draftId)) return;

  for (const rowId of rowIds) {
    upsertImportDraftSelectionEntry(draftId, { id: rowId, selectedForImport });
  }
  rederiveImportDraftWorkingCopy(draftId);
};
