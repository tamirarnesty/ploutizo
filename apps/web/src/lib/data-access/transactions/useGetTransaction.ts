import { useQuery } from '@tanstack/react-query';
import type { TransactionRow } from '@ploutizo/validators';
import { fetchTransaction } from './queries';
import type { UseQueryResult } from '@tanstack/react-query';

export const useGetTransaction = (
  id: string | null,
  options?: { initialData?: TransactionRow }
): UseQueryResult<TransactionRow> => {
  return useQuery({
    queryKey: ['transaction', id],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchTransaction(id!, signal),
    enabled: id !== null,
    initialData: options?.initialData,
  });
};
