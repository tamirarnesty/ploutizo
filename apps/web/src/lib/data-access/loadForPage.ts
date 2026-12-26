import { QueryObserver, noop } from '@tanstack/react-query';
import type {
  InfiniteQueryExecuteOptions,
  QueryClient,
  QueryExecuteOptions,
  QueryKey,
} from '@tanstack/react-query';

/**
 * Waits for a request a page's first paint needs. The loader watches the query
 * meanwhile, because TanStack Query cancels a request when its last watcher
 * leaves, such as a component unmounting. A failure is left to the section that
 * reads the query, so it never replaces the page.
 */
const waitForPage = async (
  queryClient: QueryClient,
  queryKey: QueryKey,
  request: () => Promise<unknown>
) => {
  const stopWatching = new QueryObserver(queryClient, {
    queryKey,
    enabled: false,
  }).subscribe(noop);
  await request().then(noop, noop);
  stopWatching();
};

/** Uses whatever is cached, unless `staleTime` is 0 and it has to be asked again. */
export const loadForPage = <
  TQueryFnData,
  TError,
  TData,
  TQueryKey extends QueryKey,
>(
  queryClient: QueryClient,
  options: QueryExecuteOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryFnData,
    TQueryKey
  >,
  staleTime: 'static' | 0 = 'static'
) =>
  waitForPage(queryClient, options.queryKey, () =>
    queryClient.query({ ...options, staleTime })
  );

export const loadInfiniteForPage = <
  TQueryFnData,
  TError,
  TData,
  TQueryKey extends QueryKey,
  TPageParam,
>(
  queryClient: QueryClient,
  options: InfiniteQueryExecuteOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryKey,
    TPageParam
  >
) =>
  waitForPage(queryClient, options.queryKey, () =>
    queryClient.infiniteQuery({ ...options, staleTime: 'static' })
  );
