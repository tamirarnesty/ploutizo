import { dataEnvelope, tagSchema } from '@ploutizo/validators';
import type { Tag } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import { useOptimisticListMutation } from '@/lib/data-access/optimisticListMutation';
import { tagsQueryKey } from './useGetTags';

export const archiveTag = async (id: string): Promise<Tag> => {
  const r = await apiFetch(`/api/tags/${id}/archive`, dataEnvelope(tagSchema), {
    method: 'DELETE',
  });
  return r.data;
};

export const useArchiveTag = () => {
  return useOptimisticListMutation<Tag, string, Tag>({
    queryKey: tagsQueryKey,
    mutationFn: archiveTag,
    failureMessage: "Couldn't archive the tag. Try again.",
    updateCache: (items, id) => items.filter((t) => t.id !== id),
  });
};
