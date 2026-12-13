import { dashboardOverviewQueryKey } from '@/lib/data-access/dashboard/useGetDashboardOverview';
import { settlementsQueryOptions } from '@/lib/data-access/settlements/useGetSettlements';
import { transactionsQueryRootKey } from '@/lib/data-access/transactions/useGetTransactions';
import type { QueryClient } from '@tanstack/react-query';

/** Every query derived from transactions: lists, settlement balances, and the spend trend. */
export const invalidateSpendQueries = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: transactionsQueryRootKey });
  void queryClient.invalidateQueries({
    queryKey: settlementsQueryOptions.queryKey,
  });
  void queryClient.invalidateQueries({ queryKey: dashboardOverviewQueryKey });
};
