import { useQueryClient } from '@tanstack/react-query';
import { categorySchema, dataEnvelope } from '@ploutizo/validators';
import type { ColourToken } from '@ploutizo/types';
import type { Category } from '@ploutizo/validators';
import { useOptimisticListMutation } from '@/lib/data-access/optimisticListMutation';
import { apiFetch } from '@/lib/queryClient';
import { categoriesQueryKey } from './useGetCategories';

interface CreateCategoryBody {
  name: string;
  icon?: string;
  colour: ColourToken;
}

export const createCategory = async (
  body: CreateCategoryBody
): Promise<Category> => {
  const r = await apiFetch('/api/categories', dataEnvelope(categorySchema), {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return r.data;
};

export const useCreateCategory = () => {
  const qc = useQueryClient();
  return useOptimisticListMutation<Category, CreateCategoryBody, Category>({
    queryKey: categoriesQueryKey,
    mutationFn: createCategory,
    onSuccess: (created) => {
      qc.setQueryData<Category[]>(categoriesQueryKey, (items) =>
        items === undefined
          ? items
          : [...items.filter((c) => c.id !== created.id), created].sort(
              (a, b) => a.sortOrder - b.sortOrder
            )
      );
    },
  });
};
