import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { FileUp, History, LayoutDashboard } from 'lucide-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SidebarProvider } from '@ploutizo/ui/components/sidebar';
import { fireModKey } from '@/test/keyboard';
import { AppSidebar } from './AppSidebar';

vi.mock('@/lib/command', () => ({
  CommandPaletteTrigger: () => (
    <button type="button" aria-label="Open command palette">
      Search
    </button>
  ),
}));

const createSidebarRouter = (pathname: string) => {
  const history = createMemoryHistory({ initialEntries: [pathname] });
  const navigationAttempts: string[] = [];
  history.subscribe(({ location }) => {
    navigationAttempts.push(location.pathname);
  });

  const rootRoute = createRootRoute({
    component: () => (
      <SidebarProvider>
        <AppSidebar />
      </SidebarProvider>
    ),
  });

  const dashboardRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'dashboard',
    staticData: {
      nav: {
        label: 'Dashboard',
        icon: LayoutDashboard,
        order: 0,
      },
    },
  });

  const importRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'import',
    staticData: {
      nav: {
        label: 'Import',
        icon: FileUp,
        order: 2,
      },
    },
  });

  const importHistoryRoute = createRoute({
    getParentRoute: () => importRoute,
    path: 'history',
    staticData: {
      nav: {
        label: 'Import History',
        icon: History,
        order: 0,
      },
    },
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      dashboardRoute,
      importRoute.addChildren([importHistoryRoute]),
    ]),
    history,
    defaultPendingMinMs: 0,
  });

  return { router, navigationAttempts };
};

type SidebarRouterHarness = ReturnType<typeof createSidebarRouter>;

const renderSidebar = async (pathname = '/dashboard') => {
  const harness = createSidebarRouter(pathname);
  render(<RouterProvider router={harness.router} />);
  await screen.findByRole('link', { name: 'Import' });
  return harness;
};

const routeSnapshot = ({
  router,
  navigationAttempts,
}: SidebarRouterHarness) => ({
  pathname: router.history.location.pathname,
  attempts: [...navigationAttempts],
});

const expectUnchangedRoute = (
  { router, navigationAttempts }: SidebarRouterHarness,
  snapshot: { pathname: string; attempts: readonly string[] }
) => {
  expect(router.history.location.pathname).toBe(snapshot.pathname);
  expect(navigationAttempts).toEqual(snapshot.attempts);
};

const goTo = async (
  { router }: SidebarRouterHarness,
  pathname: '/dashboard' | '/import' | '/import/history'
) => {
  await act(async () => {
    await router.navigate({ to: pathname });
  });
};

const expectImportHistoryHidden = async () =>
  waitFor(() => {
    expect(
      screen.queryByRole('link', { name: 'Import History' })
    ).not.toBeInTheDocument();
  });

describe('AppSidebar', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });
  });

  it('toggles Import History without navigating away from the hub landing', async () => {
    const user = userEvent.setup();
    const harness = await renderSidebar('/dashboard');
    const snapshot = routeSnapshot(harness);

    expect(
      screen.queryByRole('link', { name: 'Import History' })
    ).not.toBeInTheDocument();

    await user.click(
      await screen.findByRole('button', { name: 'Toggle Import submenu' })
    );

    expect(
      await screen.findByRole('link', { name: 'Import History' })
    ).toHaveAttribute('href', '/import/history');
    expect(await screen.findByRole('link', { name: 'Import' })).toHaveAttribute(
      'href',
      '/import'
    );
    expectUnchangedRoute(harness, snapshot);
  });

  it('opens the Import branch on an Import History deep link', async () => {
    await renderSidebar('/import/history');

    expect(
      await screen.findByRole('link', { name: 'Import History' })
    ).toHaveAttribute('href', '/import/history');
  });

  it('closes an expanded branch after navigating away from it', async () => {
    const harness = await renderSidebar('/import/history');

    expect(
      await screen.findByRole('link', { name: 'Import History' })
    ).toBeInTheDocument();

    await goTo(harness, '/dashboard');

    await expectImportHistoryHidden();
    expect(harness.router.history.location.pathname).toBe('/dashboard');
  });

  it('keeps a manually collapsed active submenu closed until leaving and re-entering its branch', async () => {
    const user = userEvent.setup();
    const harness = await renderSidebar('/import/history');

    expect(
      await screen.findByRole('link', { name: 'Import History' })
    ).toBeInTheDocument();

    const snapshot = routeSnapshot(harness);

    await user.click(
      await screen.findByRole('button', { name: 'Toggle Import submenu' })
    );

    expectUnchangedRoute(harness, snapshot);
    await expectImportHistoryHidden();

    await goTo(harness, '/import');
    await expectImportHistoryHidden();
    expect(harness.router.history.location.pathname).toBe('/import');

    await goTo(harness, '/dashboard');
    await expectImportHistoryHidden();
    expect(harness.router.history.location.pathname).toBe('/dashboard');

    await goTo(harness, '/import/history');
    expect(
      await screen.findByRole('link', { name: 'Import History' })
    ).toBeInTheDocument();
    expect(harness.router.history.location.pathname).toBe('/import/history');
  });

  it('toggles the Import submenu via keyboard without changing route', async () => {
    const user = userEvent.setup();
    const harness = await renderSidebar('/dashboard');

    const toggle = await screen.findByRole('button', {
      name: 'Toggle Import submenu',
    });

    for (
      let tabAttempts = 0;
      tabAttempts < 20 && document.activeElement !== toggle;
      tabAttempts++
    ) {
      await user.tab();
    }
    expect(toggle).toHaveFocus();

    const afterFocus = routeSnapshot(harness);

    await user.keyboard('{Enter}');
    expectUnchangedRoute(harness, afterFocus);
    expect(
      await screen.findByRole('link', { name: 'Import History' })
    ).toBeInTheDocument();

    const afterOpen = routeSnapshot(harness);

    await user.keyboard(' ');
    expectUnchangedRoute(harness, afterOpen);
    await expectImportHistoryHidden();
  });

  it('keeps the collapse trigger left of the theme control', async () => {
    await renderSidebar();

    const footer = document.querySelector('[data-sidebar="footer"]');
    expect(footer).not.toBeNull();

    const trigger = footer!.querySelector('[data-sidebar="trigger"]');
    const themeToggle = await screen.findByRole('button', {
      name: 'Switch to dark mode',
    });

    expect(trigger).not.toBeNull();
    expect(
      trigger!.compareDocumentPosition(themeToggle) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('toggles the sidebar from the keyboard shortcut', async () => {
    await renderSidebar();

    const sidebar = document.querySelector('[data-slot="sidebar"]');
    expect(sidebar).toHaveAttribute('data-state', 'expanded');

    fireModKey('b');

    expect(sidebar).toHaveAttribute('data-state', 'collapsed');
  });
});
