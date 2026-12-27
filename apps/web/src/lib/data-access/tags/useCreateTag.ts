import { useQueryClient } from '@tanstack/react-query';
import { dataEnvelope, tagSchema } from '@ploutizo/validators';
import type { Tag } from '@ploutizo/validators';
import { useOptimisticListMutation } from '@/lib/data-access/optimisticListMutation';
import { apiFetch } from '@/lib/queryClient';
import { tagsQueryKey } from './useGetTags';

interface CreateTagBody {
  name: string;
  colour?: string;
}

export const createTag = async (body: CreateTagBody): Promise<Tag> => {
  const r = await apiFetch('/api/tags', dataEnvelope(tagSchema), {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return r.data;
};

export const useCreateTag = () => {
  const qc = useQueryClient();
  return useOptimisticListMutation<Tag, CreateTagBody, Tag>({
    queryKey: tagsQueryKey,
    mutationFn: createTag,
    failureMessage: "Couldn't create the tag. Try again.",
    onSuccess: (created) => {
      qc.setQueryData<Tag[]>(tagsQueryKey, (items) =>
        items === undefined || items.some((t) => t.id === created.id)
          ? items
          : [...items, created]
      );
    },
  });
};
