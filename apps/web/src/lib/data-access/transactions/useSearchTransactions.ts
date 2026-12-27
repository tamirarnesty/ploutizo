import { useQuery } from '@tanstack/react-query';
import type { TransactionRow } from '@ploutizo/validators';
import { fetchSearchTransactions } from './queries';
import type { UseQueryResult } from '@tanstack/react-query';

export const useSearchTransactions = (
  search: string,
  type?: string
): UseQueryResult<TransactionRow[]> => {
  return useQuery({
    queryKey: ['transactions', 'search', search, type],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchSearchTransactions(search, type, signal),
    enabled: search.length >= 2,
  });
};
