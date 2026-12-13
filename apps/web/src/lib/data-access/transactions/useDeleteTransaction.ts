import { useQueryClient } from '@tanstack/react-query';
import type { TransactionListResponse } from '@ploutizo/validators';
import { invalidateSpendQueries } from '@/lib/data-access/invalidateSpendQueries';
import { useHouseholdMutation } from '@/lib/data-access/useHouseholdQuery';
import { apiSend } from '@/lib/queryClient';
import { transactionsQueryRootKey } from './useGetTransactions';
import type { QueryKey } from '@tanstack/react-query';

type Snapshot = [QueryKey, TransactionListResponse | undefined][];

export const useDeleteTransaction = () => {
  const qc = useQueryClient();
  return useHouseholdMutation({
    mutationFn: (id: string) =>
      apiSend(`/api/transactions/${id}`, {
        method: 'DELETE',
      }),

    onMutate: async (id: string): Promise<{ snapshots: Snapshot }> => {
      await qc.cancelQueries({ queryKey: transactionsQueryRootKey });

      const snapshots = qc.getQueriesData<TransactionListResponse>({
        queryKey: transactionsQueryRootKey,
      });

      qc.setQueriesData<TransactionListResponse>(
        { queryKey: transactionsQueryRootKey },
        (old) => {
          // Search queries cache TransactionRow[] under the same prefix. Skip those entries.
          if (!old || !Array.isArray(old.data)) return old;
          return {
            ...old,
            data: old.data.filter((t) => t.id !== id),
            total: Math.max(0, old.total - 1),
          };
        }
      );

      return { snapshots };
    },

    onError: (_err, _id, context) => {
      // Roll back every cache to its pre-mutation snapshot
      if (context?.snapshots) {
        for (const [queryKey, previousData] of context.snapshots) {
          qc.setQueryData(queryKey, previousData);
        }
      }
    },

    onSettled: () => {
      invalidateSpendQueries(qc);
    },
  });
};
