import type { UseQueryResult } from '@tanstack/react-query';

/** Query slice shared by dashboard cards that show loading, error, or cached data. */
export type DashboardQueryLiveStateInput = Pick<
  UseQueryResult<unknown>,
  | 'data'
  | 'isFetchedAfterMount'
  | 'isFetching'
  | 'isLoadingError'
  | 'isPending'
  | 'isPlaceholderData'
>;

export type DashboardQueryLiveStateOptions = {
  /**
   * When true (default), any in-flight fetch marks the card busy — used for charts
   * that dim while refetching. When false, busy only when there is no cached data
   * yet (first load).
   */
  busyWhileRefetching?: boolean;
};

/**
 * Failed refetches keep cached data on screen; only a failed first load shows the
 * error. It stays, busy, while a refresh runs, so its Refresh keeps focus. The
 * query is pending again then, or shows the previous period as placeholder data.
 */
export const getDashboardQueryLiveState = (
  {
    data,
    isFetchedAfterMount,
    isFetching,
    isLoadingError,
    isPending,
    isPlaceholderData,
  }: DashboardQueryLiveStateInput,
  { busyWhileRefetching = true }: DashboardQueryLiveStateOptions = {}
) => {
  const showError =
    isLoadingError || (isFetchedAfterMount && (isPending || isPlaceholderData));
  const isBusy = showError
    ? isFetching
    : data === undefined || (busyWhileRefetching && isFetching);

  return { showError, isBusy };
};

export const getCombinedDashboardQueryLiveState = (
  queries: DashboardQueryLiveStateInput[],
  options?: DashboardQueryLiveStateOptions
) => {
  const states = queries.map((query) =>
    getDashboardQueryLiveState(query, options)
  );

  return {
    showError: states.some((state) => state.showError),
    isBusy: states.some((state) => state.isBusy),
  };
};
