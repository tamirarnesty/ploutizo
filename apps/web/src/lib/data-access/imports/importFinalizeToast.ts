import type { ImportOutcomeCounts } from '@ploutizo/types';

export const importFinalizeToastId = (draftId: string) =>
  `import-finalize:${draftId}`;

const transactionLabel = (count: number) =>
  count === 1 ? 'transaction' : 'transactions';

export const importFinalizePendingMessage = (
  counts: ImportOutcomeCounts
): string => {
  if (counts.created > 0) {
    return `Importing ${counts.created} ${transactionLabel(counts.created)}…`;
  }
  if (counts.matched > 0) {
    return `Linking ${counts.matched} matched ${transactionLabel(counts.matched)}…`;
  }
  return 'Finalizing import…';
};

/**
 * Sonner merges an update into the toast that already has the id, so options
 * the failure set stay unless the next state sets them again. Loading and
 * success pass these to drop what `showFailureToast` added.
 */
export const clearedFailureToastOptions = {
  duration: undefined,
  description: undefined,
  closeButton: undefined,
  action: undefined,
};
