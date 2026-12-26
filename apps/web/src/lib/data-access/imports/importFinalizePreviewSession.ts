import type { ImportFinalizePreview } from '@ploutizo/validators';
import { getQueryClient } from '@/lib/queryClient';
import { readImportFinalizePreviewSession } from './importFinalizeRouteGuard';
import { importFinalizePreviewSessionQueryKey } from './queryKeys';

export interface ImportFinalizePreviewSession {
  rowIds: string[];
  preview: ImportFinalizePreview;
}

export const setImportFinalizePreviewSession = (
  draftId: string,
  session: ImportFinalizePreviewSession
) => {
  getQueryClient().setQueryData(
    importFinalizePreviewSessionQueryKey(draftId),
    session
  );
};

export const getImportFinalizePreviewSession = (
  draftId: string
): ImportFinalizePreviewSession | undefined =>
  readImportFinalizePreviewSession(getQueryClient(), draftId);

export const clearImportFinalizePreviewSession = (draftId: string) => {
  getQueryClient().removeQueries({
    queryKey: importFinalizePreviewSessionQueryKey(draftId),
  });
};
