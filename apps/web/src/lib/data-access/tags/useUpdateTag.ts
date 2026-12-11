import { dataEnvelope, tagSchema } from '@ploutizo/validators';
import type { Tag } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import { useOptimisticListMutation } from '../optimisticListMutation';

interface UpdateTagBody {
  name: string;
}

export const updateTag = async (
  id: string,
  body: UpdateTagBody
): Promise<Tag> => {
  const r = await apiFetch(`/api/tags/${id}`, dataEnvelope(tagSchema), {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return r.data;
};

export const useUpdateTag = (id: string) => {
  return useOptimisticListMutation<Tag, UpdateTagBody, Tag>({
    queryKey: ['tags'],
    mutationFn: (body) => updateTag(id, body),
    updateCache: (items, { name }) => {
      const trimmed = name.trim();
      return items.map((t) => (t.id === id ? { ...t, name: trimmed } : t));
    },
  });
};
