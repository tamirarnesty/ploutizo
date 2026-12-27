import { getQueryClient } from '@/lib/queryClient';
import { importDraftQueryKey } from './queryKeys';

/** Stop in-flight draft GETs before collection cleanup or session release. */
export const cancelImportDraftQueryFetches = async (draftId: string) => {
  await getQueryClient().cancelQueries({
    queryKey: importDraftQueryKey(draftId),
  });
};
