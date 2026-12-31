import type { MerchantRule } from '@ploutizo/validators';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import {
  useDeleteMerchantRule,
  useGetMerchantRules,
  useReorderMerchantRules,
} from '@/lib/data-access/merchant-rules';

export type MerchantRulesModel =
  | { status: 'loading' }
  | { status: 'failed'; retry: () => void; isRetrying: boolean }
  | {
      status: 'ready';
      rules: MerchantRule[];
      remove: (id: string) => void;
      reorder: (rules: MerchantRule[]) => void;
    };

export const useMerchantRulesModel = (): MerchantRulesModel => {
  const rulesQuery = useGetMerchantRules();
  const deleteRule = useDeleteMerchantRule();
  const reorderRules = useReorderMerchantRules();

  if (hasLoadFailed(rulesQuery)) {
    return {
      status: 'failed',
      retry: () => void rulesQuery.refetch(),
      isRetrying: rulesQuery.isFetching,
    };
  }
  if (!rulesQuery.data) return { status: 'loading' };
  return {
    status: 'ready',
    rules: rulesQuery.data,
    remove: (id) => deleteRule.mutate(id),
    reorder: (rules) => reorderRules.mutate(rules.map((rule) => rule.id)),
  };
};
