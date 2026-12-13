import { useQueryClient } from '@tanstack/react-query';
import { categorySchema, dataEnvelope } from '@ploutizo/validators';
import type { ColourToken } from '@ploutizo/types';
import type { Category } from '@ploutizo/validators';
import { useOptimisticListMutation } from '@/lib/data-access/optimisticListMutation';
import { dashboardOverviewQueryKey } from '@/lib/data-access/dashboard/useGetDashboardOverview';
import { apiFetch } from '@/lib/queryClient';
import { categoriesQueryKey } from './useGetCategories';

interface UpdateCategoryBody {
  name?: string;
  icon?: string;
  colour?: ColourToken;
}

export const updateCategory = async (
  id: string,
  body: UpdateCategoryBody
): Promise<Category> => {
  const r = await apiFetch(
    `/api/categories/${id}`,
    dataEnvelope(categorySchema),
    { method: 'PATCH', body: JSON.stringify(body) }
  );
  return r.data;
};

export const useUpdateCategory = (id: string) => {
  const qc = useQueryClient();
  // The dashboard overview carries category names and colours, so a rename or recolour must refresh it too.
  return useOptimisticListMutation<Category, UpdateCategoryBody, Category>({
    queryKey: categoriesQueryKey,
    mutationFn: (body) => updateCategory(id, body),
    updateCache: (items, body) =>
      items.map((c) => (c.id === id ? { ...c, ...body } : c)),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: dashboardOverviewQueryKey });
    },
  });
};
