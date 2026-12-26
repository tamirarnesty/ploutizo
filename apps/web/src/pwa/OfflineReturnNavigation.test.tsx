import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRouterMock } from '@/test/mockTanstackRouter';
import { OfflineReturnNavigation } from './OfflineReturnNavigation';

describe('OfflineReturnNavigation', () => {
  const navigate = vi.fn();

  beforeEach(() => {
    navigate.mockReset();
    useRouterMock.mockReset();
    useRouterMock.mockReturnValue({ navigate });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('replaces the offline entry with the requested page', () => {
    window.history.replaceState(
      {},
      '',
      '/offline.html?returnTo=%2Fdashboard%3Ftab%3D1'
    );

    render(<OfflineReturnNavigation />);

    expect(navigate).toHaveBeenCalledWith({
      href: '/dashboard?tab=1',
      replace: true,
      state: { offlineReturn: true },
    });
  });

  it.each([
    ['the offline entry', 1, '/offline.html?returnTo=%2Fdashboard'],
    ['a page the server drew', 0, '/dashboard'],
  ])('when the connection returns, %s reloads %i time(s)', (_, times, path) => {
    const url = new URL(path, 'http://localhost');
    const reload = vi.fn();
    vi.stubGlobal('location', {
      origin: url.origin,
      pathname: url.pathname,
      search: url.search,
      reload,
    });
    render(<OfflineReturnNavigation />);

    window.dispatchEvent(new Event('online'));

    expect(reload).toHaveBeenCalledTimes(times);
  });
});
