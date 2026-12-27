import type { UseQueryResult } from '@tanstack/react-query';

/**
 * True once a query's first load fails, until it succeeds. `isLoadingError`
 * alone turns false while a retry runs, when the query is pending again or
 * shows the previous page's rows as placeholder data. Once loaded, a failed
 * refresh keeps the data and doesn't count.
 */
export const hasLoadFailed = ({
  isLoadingError,
  isFetchedAfterMount,
  isPending,
  isPlaceholderData,
}: Pick<
  UseQueryResult,
  'isLoadingError' | 'isFetchedAfterMount' | 'isPending' | 'isPlaceholderData'
>): boolean =>
  isLoadingError || (isFetchedAfterMount && (isPending || isPlaceholderData));
