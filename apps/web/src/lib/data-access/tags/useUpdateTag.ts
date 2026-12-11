import { dataEnvelope, tagSchema } from '@ploutizo/validators';
import type { Tag } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import { useOptimisticListMutation } from '../optimisticListMutation';

export interface UpdateTagBody {
  name: string;
}

export type RenameTagBody = UpdateTagBody;

export interface UpdateTagVariables {
  id?: string;
  name: string;
}

export type RenameTagVariables = UpdateTagVariables;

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

export const useUpdateTag = (boundId?: string) => {
  return useOptimisticListMutation<Tag, UpdateTagVariables, Tag>({
    queryKey: ['tags'],
    mutationFn: (variables) => {
      const id = variables.id ?? boundId;
      if (!id) {
        throw new Error('useUpdateTag: tag id is required.');
      }
      return updateTag(id, { name: variables.name.trim() });
    },
    updateCache: (items, variables) => {
      const id = variables.id ?? boundId;
      if (!id) return items;
      const name = variables.name.trim();
      return items.map((item) => (item.id === id ? { ...item, name } : item));
    },
  });
};

export const useRenameTag = useUpdateTag;
