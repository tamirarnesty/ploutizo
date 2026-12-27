import { QueryClient, QueryObserver, noop } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { loadForPage } from './loadForPage';

describe('loadForPage', () => {
  it('keeps its request when a component stops watching the query', async () => {
    const queryClient = new QueryClient();
    let respond = noop as (value: string) => void;
    const options = {
      queryKey: ['accounts'],
      // Reading the signal is what makes TanStack Query cancel on unmount.
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        new Promise<string>((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
          respond = resolve;
        }),
    };

    const loading = loadForPage(queryClient, options);
    new QueryObserver(queryClient, options).subscribe(noop)();
    respond('loaded');
    await loading;

    expect(queryClient.getQueryData(options.queryKey)).toBe('loaded');
  });
});
