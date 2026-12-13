import type { ImportDraftRow } from '@ploutizo/types';
import type { RefundTargetFact } from '@ploutizo/validators';
import { mergeImportDraftRefundFacts } from './importDraftSessionCollections';

export interface MergeImportDraftRefundTargetFactsInput {
  merge?: Record<string, RefundTargetFact>;
  removeIds?: string[];
}

export const mergeImportDraftRefundTargetFacts = (
  draftId: string,
  update: MergeImportDraftRefundTargetFactsInput
) => {
  mergeImportDraftRefundFacts(draftId, update);
};

/**
 * Ids to drop from the facts collection when a refund link is cleared or retargeted.
 * `previousRefundOf === undefined` means the patch did not touch the link.
 */
export const resolveRefundTargetFactRemovals = (
  previousRefundOf: string | null | undefined,
  nextRefundOf: string | null | undefined,
  rows: readonly Pick<ImportDraftRow, 'reviewRefundOf'>[]
): string[] => {
  if (previousRefundOf === undefined) return [];
  if (previousRefundOf === null || previousRefundOf === nextRefundOf) {
    return [];
  }
  const stillReferenced = rows.some(
    (row) => row.reviewRefundOf === previousRefundOf
  );
  return stillReferenced ? [] : [previousRefundOf];
};

/** Merge PATCH fact deltas and sibling-safe GC for cleared/retargeted links. */
export const applyImportDraftRefundTargetFactDelta = (
  draftId: string,
  input: {
    merge?: Record<string, RefundTargetFact>;
    previousRefundOf?: string | null;
    nextRefundOf?: string | null;
    rows: readonly Pick<ImportDraftRow, 'reviewRefundOf'>[];
  }
) => {
  const removeIds = resolveRefundTargetFactRemovals(
    input.previousRefundOf,
    input.nextRefundOf,
    input.rows
  );
  if (!input.merge && removeIds.length === 0) return;
  mergeImportDraftRefundFacts(draftId, {
    merge: input.merge,
    removeIds,
  });
};
