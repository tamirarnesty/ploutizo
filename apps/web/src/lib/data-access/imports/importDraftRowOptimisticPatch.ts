import {
  evaluateImportDraftRowStatus,
  toImportDraftDurableRowFromDraftRow,
} from '@ploutizo/utils';
import { updateImportDraftRowSchema } from '@ploutizo/validators';
import type { ImportReviewRow } from '@ploutizo/types';
import type {
  ImportDraft,
  UpdateImportDraftRowInput,
} from '@ploutizo/validators';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import { objectKeys } from '@/lib/object-keys';
import { getImportDraftRowsCollection } from './getImportDraftRowsCollection';
import { rederiveImportDraftWorkingCopy } from './rederiveImportDraftWorkingCopy';
import { importDraftQueryKey } from './queryKeys';

const REVIEW_PATCH_KEYS = objectKeys(updateImportDraftRowSchema.shape);

export const toValidatorPatch = (
  changes: Partial<ImportReviewRow>
): UpdateImportDraftRowInput => {
  const patch: Record<string, unknown> = {};
  for (const key of REVIEW_PATCH_KEYS) {
    if (Object.hasOwn(changes, key)) {
      patch[key] = changes[key];
    }
  }
  return patch as UpdateImportDraftRowInput;
};

export const patchFromLiveKeys = (
  live: ImportReviewRow,
  keys: readonly string[]
): UpdateImportDraftRowInput => {
  const changes: Record<string, unknown> = {};
  for (const key of keys) {
    changes[key] = live[key as keyof ImportReviewRow];
  }
  return toValidatorPatch(changes as Partial<ImportReviewRow>);
};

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

  const draft = getActiveQueryClient().getQueryData<ImportDraft>(
    importDraftQueryKey(draftId)
  );
  const editedStatus =
    live && draft?.account.id
      ? evaluateImportDraftRowStatus(
          toImportDraftDurableRowFromDraftRow(
            { ...live, ...patch },
            live.selectedForImport
          ),
          {
            targetAccountId: draft.account.id,
            existingExpenses: new Map(Object.entries(draft.refundTargetFacts)),
            existingTransactions: Object.values(draft.matchTargetFacts),
            draftRows: collection.toArray.map((row) =>
              toImportDraftDurableRowFromDraftRow(
                row.id === rowId ? { ...row, ...patch } : row,
                row.selectedForImport
              )
            ),
          }
        )
      : null;

  collection.update(rowId, (draftRow) => {
    Object.assign(draftRow, patch);
    if (!editedStatus) return;
    draftRow.status = editedStatus.status;
    draftRow.invalidReason = editedStatus.invalidReason;
  });

  scheduleImportDraftWorkingCopyRederive(draftId, () => {
    rederiveImportDraftWorkingCopy(draftId);
  });
};
