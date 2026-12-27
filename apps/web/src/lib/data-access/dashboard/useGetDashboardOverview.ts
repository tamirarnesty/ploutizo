import {
  keepPreviousData,
  queryOptions,
  useQuery,
} from '@tanstack/react-query';
import { dashboardOverviewResponseSchema } from '@ploutizo/validators';
import type { ResolvedDashboardPeriod } from '@ploutizo/utils/dashboard-period';
import type { GetDashboardOverviewResponse } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import type { UseQueryResult } from '@tanstack/react-query';

export const dashboardOverviewQueryKey = ['dashboard-overview'] as const;

/** The API derives the prior window from the dates and shortcut, and the grain from the dates; All sends none. */
export const dashboardOverviewQueryOptions = (
  period: ResolvedDashboardPeriod
) => {
  const search =
    period.kind === 'all'
      ? ''
      : `?${new URLSearchParams({
          from: period.from,
          to: period.to,
          ...(period.shortcut ? { shortcut: period.shortcut } : {}),
        }).toString()}`;
  return queryOptions({
    queryKey:
      period.kind === 'all'
        ? [...dashboardOverviewQueryKey, 'all']
        : [
            ...dashboardOverviewQueryKey,
            period.from,
            period.to,
            period.shortcut,
          ],
    queryFn: ({ signal }) =>
      apiFetch(
        `/api/dashboard/overview${search}`,
        dashboardOverviewResponseSchema,
        { signal }
      ),
    placeholderData: keepPreviousData,
  });
};

export const useGetDashboardOverview = (
  period: ResolvedDashboardPeriod
): UseQueryResult<GetDashboardOverviewResponse> =>
  useQuery(dashboardOverviewQueryOptions(period));
