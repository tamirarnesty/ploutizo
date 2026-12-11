import { dataEnvelope, tagSchema } from '@ploutizo/validators';
import type { Tag } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import { useOptimisticListMutation } from '../optimisticListMutation';

export interface UpdateTagBody {
  name: string;
}

export interface RenameTagVariables extends UpdateTagBody {
  id?: string;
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

export const renameTag = async (
  idOrVariables: string | RenameTagVariables,
  body?: UpdateTagBody
): Promise<Tag> => {
  if (typeof idOrVariables === 'string') {
    return updateTag(idOrVariables, body ?? { name: '' });
  }
  return updateTag(idOrVariables.id ?? '', { name: idOrVariables.name });
};

export const useUpdateTag = (id?: string) => {
  return useOptimisticListMutation<Tag, RenameTagVariables, Tag>({
    queryKey: ['tags'],
    mutationFn: ({ id: variableId, name }) =>
      updateTag(variableId ?? id ?? '', { name }),
    updateCache: (items, { id: variableId, name }) => {
      const targetId = variableId ?? id;
      return items.map((t) =>
        t.id === targetId ? { ...t, name: name.trim() } : t
      );
    },
  });
};

export const useRenameTag = useUpdateTag;
