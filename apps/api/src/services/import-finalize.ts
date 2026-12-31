import { countImportOutcomes } from '@ploutizo/types';
import { withOrgTx } from '@ploutizo/db/org';
import type { OrgContext, OrgTx } from '@ploutizo/db/org';
import type {
  ImportRowProjection,
  ImportSetFacts,
} from '@ploutizo/utils/import-set-verification';
import type { ImportRequirementFailureDetails } from '@ploutizo/types';
import type { ImportCompletedResult } from '@ploutizo/validators';
import type {
  ImportSetRequest,
  VerifiedImportDraft,
} from '@/services/import-set';
import type { PreloadedCreateFacts } from '@/services/transaction-create';
import { DomainError, NotFoundError } from '@/lib/errors';
import {
  completeImportBatch,
  fetchImportBatchSummaryById,
} from '@/data/imports';
import { lockImportDraftBatch } from '@/data/import-draft-rows';
import { verifyImportSetForDraft } from '@/services/import-set';
import { insertImportTransactionLinks } from '@/data/import-transaction-links';
import { prepareImportTransactionCreates } from '@/services/import-create-input';
import { toImportCompletedResult } from '@/services/import-history';
import { createTransactionsInTx } from '@/services/transaction-create';

const conflictError = () =>
  new DomainError(
    409,
    'This import draft cannot be finalized.',
    'IMPORT_FINALIZE_CONFLICT'
  );

const applyImportSetProjection = async (
  otx: OrgTx,
  draft: VerifiedImportDraft,
  projection: readonly ImportRowProjection[],
  facts: ImportSetFacts
): Promise<ImportCompletedResult> => {
  const prepared = prepareImportTransactionCreates({
    draft,
    projection,
  });
  const preloaded: PreloadedCreateFacts = {
    categoryIds: facts.validCategoryIds,
    tagIds: facts.validTagIds,
    memberIds: facts.validAssigneeMemberIds,
    refundTargetIds: new Set([
      ...facts.existingExpenses.keys(),
      ...prepared.items.map((item) => item.id),
      // Same-import refunds resolve to the target row's transaction: for a
      // matched target that is its pre-existing transaction, which neither
      // existingExpenses nor planned item ids contain.
      ...projection.flatMap((row) =>
        row.outcome === 'matched' && row.transactionId
          ? [row.transactionId]
          : []
      ),
    ]),
  };
  await createTransactionsInTx(otx, prepared.items, preloaded);
  await insertImportTransactionLinks(otx, prepared.links);

  const counts = countImportOutcomes(projection);
  const completed = await completeImportBatch(otx, {
    batchId: draft.id,
    completedAt: new Date(),
    createdCount: counts.created,
    matchedCount: counts.matched,
    skippedCount: counts.skipped,
    invalidCount: counts.invalid,
  });
  if (!completed) {
    throw conflictError();
  }

  const summary = await fetchImportBatchSummaryById(otx, draft.id);
  if (!summary) {
    throw new DomainError(500, 'Completed import is missing after finalize.');
  }

  return toImportCompletedResult(summary);
};

export const finalizeImportDraft = async (
  ctx: OrgContext,
  request: ImportSetRequest
): Promise<ImportCompletedResult> =>
  withOrgTx(ctx, async (otx) => {
    const { batchId } = request;
    await lockImportDraftBatch(otx, batchId);

    const batch = await fetchImportBatchSummaryById(otx, batchId, {
      forUpdate: true,
    });
    if (!batch) throw new NotFoundError('Import draft not found.');

    // Idempotent finalize: rowIds are ignored once the batch is completed.
    if (batch.status === 'completed') return toImportCompletedResult(batch);
    if (batch.status !== 'draft') throw conflictError();

    const verified = await verifyImportSetForDraft(otx, request, {
      summary: batch,
    });
    if (!verified.ready) {
      throw new DomainError<ImportRequirementFailureDetails>(
        400,
        'Some selected rows are not ready to import.',
        'IMPORT_FINALIZE_NOT_READY',
        { rows: verified.failures }
      );
    }

    return applyImportSetProjection(
      otx,
      verified.draft,
      verified.projection,
      verified.facts
    );
  });
