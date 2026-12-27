import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { enforceAccessPolicy } from './enforce-access-policy';

vi.mock('./session', () => ({
  sessionQueryOptions: { queryKey: ['session'], queryFn: () => null },
}));

const openFromOfflineShell = (state: { offlineReturn?: true } = {}) =>
  enforceAccessPolicy({ queryClient: new QueryClient() }, 'active-household', {
    href: '/transactions',
    searchStr: '',
    state: { __TSR_index: 0, ...state },
  });

describe('enforceAccessPolicy in the offline shell', () => {
  afterEach(() => vi.restoreAllMocks());

  it('draws the page while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    await expect(openFromOfflineShell()).resolves.toBeUndefined();
  });

  it('loads the page from the server once online', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    await expect(openFromOfflineShell()).rejects.toMatchObject({
      options: { href: '/transactions', reloadDocument: true },
    });
  });

  it('does not load again the page that just failed to load', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    await expect(
      openFromOfflineShell({ offlineReturn: true })
    ).resolves.toBeUndefined();
  });
});
