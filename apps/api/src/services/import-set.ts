import { verifyImportSet } from '@ploutizo/utils/import-set-verification';
import type {
  ImportRowProjection,
  ImportSetFacts,
} from '@ploutizo/utils/import-set-verification';
import type { OrgDb } from '@ploutizo/db/org';
import type { ImportRequirementFailure } from '@ploutizo/types';
import type { ImportDraftSummaryRow } from '@/data/imports';
import { DomainError, NotFoundError } from '@/lib/errors';
import {
  fetchDraftSummaryById,
  listDraftRowsForVerification,
} from '@/data/imports';
import { loadImportSetFacts } from '@/services/import-set-facts';

/** Continue / Finalize request: the session import set on one import draft. */
export interface ImportSetRequest {
  batchId: string;
  rowIds: readonly string[];
}

export type VerifiedImportDraft = ImportDraftSummaryRow & { accountId: string };

export type VerifyImportSetForDraftResult =
  | {
      ready: true;
      draft: VerifiedImportDraft;
      projection: readonly ImportRowProjection[];
      facts: ImportSetFacts;
    }
  | { ready: false; failures: ImportRequirementFailure[] };

/**
 * Import set verification over current draft rows. The handle is an
 * `OrgDb` on the pool (Continue preview, lock-free) or the caller's `OrgTx`
 * (Finalize, under the draft lock); callers own that choice.
 */
export const verifyImportSetForDraft = async (
  o: OrgDb,
  { batchId, rowIds }: ImportSetRequest,
  options?: { summary?: ImportDraftSummaryRow | null }
): Promise<VerifyImportSetForDraftResult> => {
  const summary = options?.summary ?? (await fetchDraftSummaryById(o, batchId));
  if (!summary) throw new NotFoundError('Import draft not found.');
  const { accountId } = summary;
  if (!accountId) {
    throw new DomainError(500, 'Import draft is missing an account.');
  }
  const draft = { ...summary, accountId };

  const selectedRowIds = new Set(rowIds);
  const draftRows = await listDraftRowsForVerification(o, batchId);
  const draftRowIds = new Set(draftRows.map((row) => row.id));
  if ([...selectedRowIds].some((rowId) => !draftRowIds.has(rowId))) {
    throw new NotFoundError('Import draft row not found.');
  }

  const facts = await loadImportSetFacts(o, {
    accountId,
    rowCount: draft.rowCount,
    draftRows,
    selectedRowIds,
  });
  const verified = verifyImportSet(facts);
  if (!verified.ready) {
    return { ready: false, failures: verified.failures };
  }

  return { ready: true, draft, projection: verified.projection, facts };
};
