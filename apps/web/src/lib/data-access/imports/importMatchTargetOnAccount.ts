import { isImportMatchTargetOnAccount } from '@ploutizo/utils';
import type { UpdateImportDraftRowInput } from '@ploutizo/validators';
import {
  getImportDraftMatchFactsCollection,
  getImportDraftMetaCollection,
} from './importDraftSessionCollections';

/** Persist only match IDs that belong to the draft destination account. */
export const importMatchTransactionIdForDraft = (
  draftId: string,
  transactionId: string | null
): string | null => {
  if (!transactionId) return null;
  const meta = getImportDraftMetaCollection(draftId).get(draftId);
  if (!meta?.account.id) return null;
  const fact = getImportDraftMatchFactsCollection(draftId).get(transactionId);
  return isImportMatchTargetOnAccount(fact, meta.account.id)
    ? transactionId
    : null;
};

export const sanitizeImportMatchPatch = (
  draftId: string,
  patch: UpdateImportDraftRowInput
): UpdateImportDraftRowInput => {
  if (!Object.hasOwn(patch, 'reviewMatchedTransactionId')) {
    return patch;
  }
  const requested = patch.reviewMatchedTransactionId ?? null;
  const allowed = importMatchTransactionIdForDraft(draftId, requested);
  if (requested === allowed) return patch;
  const next = { ...patch };
  delete next.reviewMatchedTransactionId;
  return next;
};
