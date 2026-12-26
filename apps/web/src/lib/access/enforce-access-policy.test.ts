import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { enforceAccessPolicy } from './enforce-access-policy';

vi.mock('./session', () => ({
  sessionQueryOptions: {
    queryKey: ['session'],
    queryFn: () => Promise.reject(new TypeError('Failed to fetch')),
    retry: false,
  },
}));

describe('enforceAccessPolicy', () => {
  it('lets the offline shell render when the session cannot be fetched', async () => {
    await expect(
      enforceAccessPolicy(
        { queryClient: new QueryClient() },
        'active-household',
        '/transactions'
      )
    ).resolves.toBeUndefined();
  });
});
