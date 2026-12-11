import { dataEnvelope, tagSchema } from '@ploutizo/validators';
import type { Tag } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import { useOptimisticListMutation } from '../optimisticListMutation';

interface RenameTagBody {
  name: string;
}

interface RenameTagVariables extends RenameTagBody {
  id?: string;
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

export const updateTag = renameTag;

export const useRenameTag = (id?: string) => {
  return useOptimisticListMutation<Tag, RenameTagVariables, Tag>({
    queryKey: ['tags'],
    mutationFn: ({ id: variableId, ...body }) =>
      renameTag(variableId ?? id ?? '', body),
    updateCache: (items, variables) => {
      const targetId = variables.id ?? id;
      const name = variables.name.trim();
      return items.map((tag) => (tag.id === targetId ? { ...tag, name } : tag));
    },
  });
};

export const useUpdateTag = useRenameTag;
