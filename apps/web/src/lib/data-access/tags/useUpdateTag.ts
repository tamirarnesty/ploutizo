import { useQueryClient } from '@tanstack/react-query';
import { dataEnvelope, tagSchema } from '@ploutizo/validators';
import type { Tag } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import { useOptimisticListMutation } from '../optimisticListMutation';
import { tagsQueryKey } from './useGetTags';

interface UpdateTagBody {
  name: string;
}

type UpdateTagVariables = UpdateTagBody & { id?: string };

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

export const renameTag = updateTag;

export const useUpdateTag = (id?: string) => {
  const qc = useQueryClient();
  return useOptimisticListMutation<Tag, UpdateTagVariables, Tag>({
    queryKey: tagsQueryKey,
    mutationFn: (variables) =>
      updateTag(variables.id ?? id ?? '', { name: variables.name }),
    updateCache: (items, variables) => {
      const targetId = variables.id ?? id;
      if (!targetId) return items;
      const name = variables.name.trim();
      return items.map((tag) => (tag.id === targetId ? { ...tag, name } : tag));
    },
    onSuccess: (updated) => {
      qc.setQueryData<Tag[]>(tagsQueryKey, (items = []) =>
        items.map((tag) => (tag.id === updated.id ? updated : tag))
      );
    },
  });
};

export const useRenameTag = useUpdateTag;
