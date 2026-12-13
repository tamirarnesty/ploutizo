import {
  evaluateImportDraftRowStatus,
  toImportDraftDurableRowFromDraftRow,
} from '@ploutizo/utils';
import type { UpdateImportDraftRowInput } from '@ploutizo/validators';
import { getImportDraftEvaluationContext } from './importDraftSessionCollections';
import {
  getEffectiveImportDraftRows,
  getImportDraftRowsCollection,
} from './getImportDraftRowsCollection';
import { publishImportReviewRowStatus } from './importReviewEvaluations';
import { rederiveImportDraftWorkingCopy } from './rederiveImportDraftWorkingCopy';

const REDERIVE_DEBOUNCE_MS = 100;

const rederiveTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const scheduleImportDraftWorkingCopyRederive = (
  draftId: string,
  rederive: () => void
) => {
  const existing = rederiveTimers.get(draftId);
  if (existing) clearTimeout(existing);
  rederiveTimers.set(
    draftId,
    setTimeout(() => {
      rederiveTimers.delete(draftId);
      rederive();
    }, REDERIVE_DEBOUNCE_MS)
  );
};

export const cancelScheduledImportDraftWorkingCopyRederive = (
  draftId: string
) => {
  const existing = rederiveTimers.get(draftId);
  if (!existing) return;
  clearTimeout(existing);
  rederiveTimers.delete(draftId);
};

export const endImportDraftWorkingCopyRederive = () => {
  for (const timer of rederiveTimers.values()) {
    clearTimeout(timer);
  }
  rederiveTimers.clear();
};

export const applyOptimisticRowPatch = (
  draftId: string,
  rowId: string,
  patch: UpdateImportDraftRowInput
) => {
  const collection = getImportDraftRowsCollection(draftId);
  const live = collection.get(rowId);

  const context = getImportDraftEvaluationContext(draftId);
  const editedStatus =
    live && context
      ? evaluateImportDraftRowStatus(
          rowId,
          getEffectiveImportDraftRows(draftId).map((row) =>
            toImportDraftDurableRowFromDraftRow(
              row.id === rowId ? { ...row, ...patch } : row,
              row.selectedForImport
            )
          ),
          context
        )
      : null;

  collection.update(rowId, (draftRow) => {
    Object.assign(draftRow, patch);
  });
  if (editedStatus) {
    publishImportReviewRowStatus(
      draftId,
      rowId,
      editedStatus.status,
      editedStatus.invalidReason
    );
  }

  scheduleImportDraftWorkingCopyRederive(draftId, () => {
    rederiveImportDraftWorkingCopy(draftId);
  });
};
