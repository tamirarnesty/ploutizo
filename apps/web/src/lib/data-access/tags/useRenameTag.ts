import { dataEnvelope, tagSchema } from '@ploutizo/validators';
import type { Tag } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import { useOptimisticListMutation } from '../optimisticListMutation';

interface RenameTagBody {
  name: string;
}

export const renameTag = async (
  id: string,
  body: RenameTagBody
): Promise<Tag> => {
  const r = await apiFetch(`/api/tags/${id}`, dataEnvelope(tagSchema), {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return r.data;
};

export const useRenameTag = (id: string) => {
  return useOptimisticListMutation<Tag, RenameTagBody, Tag>({
    queryKey: ['tags'],
    mutationFn: (body) => renameTag(id, body),
    updateCache: (items, { name }) =>
      items.map((t) => (t.id === id ? { ...t, name: name.trim() } : t)),
  });
};
