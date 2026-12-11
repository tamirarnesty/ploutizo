import { dataEnvelope, tagSchema } from '@ploutizo/validators';
import type { Tag } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import { useOptimisticListMutation } from '../optimisticListMutation';

export interface RenameTagVariables {
  id: string;
  name: string;
}

export const renameTag = async ({
  id,
  name,
}: RenameTagVariables): Promise<Tag> => {
  const r = await apiFetch(`/api/tags/${id}`, dataEnvelope(tagSchema), {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });
  return r.data;
};

export const useRenameTag = () => {
  return useOptimisticListMutation<Tag, RenameTagVariables, Tag>({
    queryKey: ['tags'],
    mutationFn: renameTag,
    updateCache: (items, { id, name }) =>
      items.map((tag) => (tag.id === id ? { ...tag, name } : tag)),
  });
};
