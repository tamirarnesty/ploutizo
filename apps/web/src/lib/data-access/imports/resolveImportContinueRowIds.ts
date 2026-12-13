import type { ImportReviewRow } from '@ploutizo/types';
import { getImportDraftRowsCollection } from './getImportDraftRowsCollection';
import { isImportRowSelectedForImport } from './importReviewSelection';

/** Collection rows carry RC virtual props ($key and friends); Continue consumes plain rows. */
const VIRTUAL_PROP_KEYS = [
  '$hasPendingWrites',
  '$origin',
  '$key',
  '$collectionId',
] as const;

const toPlainRow = (row: ImportReviewRow): ImportReviewRow => {
  const plain: Record<string, unknown> = {
    ...(row as unknown as Record<string, unknown>),
  };
  for (const key of VIRTUAL_PROP_KEYS) {
    delete plain[key];
  }
  return plain as unknown as ImportReviewRow;
};

/** Prefer the working copy after flush; fall back to rendered rows in isolated tests. */
export const resolveImportContinueRows = (
  draftId: string,
  fallbackRows: readonly ImportReviewRow[]
): ImportReviewRow[] => {
  const fromCollection = getImportDraftRowsCollection(draftId).toArray;
  return fromCollection.length > 0
    ? fromCollection.map(toPlainRow)
    : [...fallbackRows];
};

export const resolveImportContinueRowIds = (
  draftId: string,
  fallbackRows: readonly ImportReviewRow[]
): string[] =>
  resolveImportContinueRows(draftId, fallbackRows)
    .filter((row) => isImportRowSelectedForImport(row.selectedForImport))
    .map((row) => row.id);
