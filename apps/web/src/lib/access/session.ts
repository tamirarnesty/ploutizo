import { queryOptions } from '@tanstack/react-query';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestSession } from './resolve.server';

// Only a document request can renew Clerk's cookie, so the browser never asks.
const readSession = createIsomorphicFn()
  .client(() => null)
  .server(() => getRequestSession());

/**
 * Who the page was drawn for, or null in the offline shell, which was drawn for
 * nobody. It never refetches: a change loads a new page.
 */
export const sessionQueryOptions = queryOptions({
  queryKey: ['session'],
  queryFn: () => readSession(),
  staleTime: 'static',
});
