import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequestSession } from './resolve.server';

const fetchSession = createServerFn({ method: 'GET' }).handler(() =>
  getRequestSession()
);

/** Who the page was drawn for. It never refetches: a change loads a new page. */
export const sessionQueryOptions = queryOptions({
  queryKey: ['session'],
  queryFn: () => fetchSession(),
  staleTime: 'static',
});
