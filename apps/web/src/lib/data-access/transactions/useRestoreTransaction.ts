import { useMutation, useQueryClient } from '@tanstack/react-query';
import { invalidateSpendQueries } from '@/lib/data-access/invalidateSpendQueries';
import { apiSend } from '@/lib/queryClient';

export const useRestoreTransaction = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiSend(`/api/transactions/${id}/restore`, {
        method: 'PATCH',
      }),
    onSettled: () => {
      invalidateSpendQueries(qc);
    },
  });
};
