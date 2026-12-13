import { useQueryClient } from '@tanstack/react-query';
import type { TransactionListResponse } from '@ploutizo/validators';
import { invalidateSpendQueries } from '@/lib/data-access/invalidateSpendQueries';
import { useHouseholdMutation } from '@/lib/data-access/useHouseholdQuery';
import { apiSend } from '@/lib/queryClient';

type Snapshot = [unknown[], TransactionListResponse | undefined][];

export const useDeleteTransaction = () => {
  const qc = useQueryClient();
  const transactionsQueryKey = ['transactions'];
  return useHouseholdMutation({
    mutationFn: (id: string) =>
      apiSend(`/api/transactions/${id}`, {
        method: 'DELETE',
      }),

    onMutate: async (id: string): Promise<{ snapshots: Snapshot }> => {
      await qc.cancelQueries({ queryKey: transactionsQueryKey });

      const snapshots = qc.getQueriesData<TransactionListResponse>({
        queryKey: transactionsQueryKey,
      }) as Snapshot;

      qc.setQueriesData<TransactionListResponse>(
        { queryKey: transactionsQueryKey },
        (old) => {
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
