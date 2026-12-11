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

export const useRenameTag = (id?: string) => {
  return useOptimisticListMutation<Tag, RenameTagVariables, Tag>({
    queryKey: ['tags'],
    mutationFn: (variables) =>
      renameTag(variables.id ?? id ?? '', { name: variables.name }),
    updateCache: (items, variables) => {
      const targetId = variables.id ?? id;
      const trimmed = variables.name.trim();
      return items.map((t) =>
        t.id === targetId ? { ...t, name: trimmed } : t
      );
    },
  });
};
