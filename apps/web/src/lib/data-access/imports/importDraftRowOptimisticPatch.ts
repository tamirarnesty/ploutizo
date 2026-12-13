import { updateImportDraftRowSchema } from '@ploutizo/validators';
import type { ImportReviewRow } from '@ploutizo/types';
import type { UpdateImportDraftRowInput } from '@ploutizo/validators';
import { objectKeys } from '@/lib/object-keys';
import { getImportDraftRowsCollection } from './getImportDraftRowsCollection';
import {
  evaluateImportDraftWorkingCopy,
  rederiveImportDraftWorkingCopy,
} from './rederiveImportDraftWorkingCopy';
import { publishImportReviewEvaluations } from './importReviewEvaluations';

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
  const rowsForEval = collection.toArray.map((row) =>
    row.id === rowId ? { ...row, ...patch } : row
  );
  const evaluations = evaluateImportDraftWorkingCopy(draftId, rowsForEval);
  if (evaluations) {
    publishImportReviewEvaluations(draftId, evaluations);
  }

  collection.update(rowId, (draft) => {
    Object.assign(draft, patch);
    const evaluation = evaluations?.get(rowId);
    if (!evaluation) return;
    draft.status = evaluation.status;
    draft.invalidReason = evaluation.invalidReason;
  });

  scheduleImportDraftWorkingCopyRederive(draftId, () => {
    if (evaluations) {
      rederiveImportDraftWorkingCopy(draftId, {
        evaluations,
        skipIds: new Set([rowId]),
      });
    } else {
      rederiveImportDraftWorkingCopy(draftId);
    }
  });
};
