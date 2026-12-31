import { withOrgDb } from '@ploutizo/db/org';
import type { OrgContext } from '@ploutizo/db/org';
import type { ImportRequirementFailureDetails } from '@ploutizo/types';
import type { ImportFinalizePreview } from '@ploutizo/validators';
import type { ImportSetRequest } from '@/services/import-set';
import { DomainError } from '@/lib/errors';
import { verifyImportSetForDraft } from '@/services/import-set';
import { toImportFinalizePreview } from '@/services/import-preview';

/**
 * Lock-free preview: reads run in parallel on the pool with no transaction
 * and no draft lock. The preview may tear against a concurrent autosave;
 * Finalize always re-verifies under the lock, so correctness never rests
 * on this snapshot.
 */
export const continueImportDraft = async (
  ctx: OrgContext,
  request: ImportSetRequest
): Promise<ImportFinalizePreview> => {
  const verified = await verifyImportSetForDraft(withOrgDb(ctx), request);
  if (!verified.ready) {
    throw new DomainError<ImportRequirementFailureDetails>(
      400,
      'Some selected rows are not ready to import.',
      'IMPORT_CONTINUE_NOT_READY',
      { rows: verified.failures }
    );
  }

  return toImportFinalizePreview(
    request.batchId,
    verified.draft.rowCount,
    verified.projection
  );
};
