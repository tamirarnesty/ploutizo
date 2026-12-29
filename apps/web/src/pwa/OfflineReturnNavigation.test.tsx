import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentLocation, renderWithRouter } from '@/test/testRouter';
import { OfflineReturnNavigation } from './OfflineReturnNavigation';

describe('OfflineReturnNavigation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('replaces the offline entry with the requested page', async () => {
    window.history.replaceState(
      {},
      '',
      '/offline.html?returnTo=%2Fdashboard%3Ftab%3D1'
    );

    const { router } = await renderWithRouter(<OfflineReturnNavigation />, {
      at: '/offline.html?returnTo=%2Fdashboard%3Ftab%3D1',
    });

    await waitFor(() =>
      expect(currentLocation(router)).toMatchObject({
        pathname: '/dashboard',
        search: { tab: 1 },
        state: { offlineReturn: true },
      })
    );
    expect(router.history.length).toBe(1);
  });

  it.each([
    ['the offline entry', 1, '/offline.html?returnTo=%2Fdashboard'],
    ['a page the server drew', 0, '/dashboard'],
  ])(
    'when the connection returns, %s reloads %i time(s)',
    async (_, times, path) => {
      const url = new URL(path, 'http://localhost');
      const reload = vi.fn();
      vi.stubGlobal('location', {
        origin: url.origin,
        pathname: url.pathname,
        search: url.search,
        reload,
      });
      await renderWithRouter(<OfflineReturnNavigation />, { at: path });

      window.dispatchEvent(new Event('online'));

      expect(reload).toHaveBeenCalledTimes(times);
    }
  );
});
