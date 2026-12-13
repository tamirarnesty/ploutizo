import { useQueryClient } from '@tanstack/react-query';
import { dataEnvelope, merchantRuleSchema } from '@ploutizo/validators';
import type { MerchantRule } from '@ploutizo/validators';
import { useOptimisticListMutation } from '@/lib/data-access/optimisticListMutation';
import { apiFetch } from '@/lib/queryClient';
import { merchantRulesQueryKey } from './useGetMerchantRules';

interface CreateMerchantRuleBody {
  pattern: string;
  matchType: string;
  renameTo?: string;
  categoryId?: string | null;
  priority?: number;
}

export const createMerchantRule = async (
  body: CreateMerchantRuleBody
): Promise<MerchantRule> => {
  const r = await apiFetch(
    '/api/merchant-rules',
    dataEnvelope(merchantRuleSchema),
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
  return r.data;
};

export const useCreateMerchantRule = () => {
  const qc = useQueryClient();
  return useOptimisticListMutation<
    MerchantRule,
    CreateMerchantRuleBody,
    MerchantRule
  >({
    queryKey: merchantRulesQueryKey,
    mutationFn: createMerchantRule,
    onSuccess: (created) => {
      qc.setQueryData<MerchantRule[]>(merchantRulesQueryKey, (items) =>
        items === undefined
          ? items
          : [...items.filter((r) => r.id !== created.id), created].sort(
              (a, b) => a.priority - b.priority
            )
      );
    },
  });
};
