import { QueryClient } from '@tanstack/react-query';
import {
  RouterProvider,
  createBrowserHistory,
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import type { RouterContext } from '@/router';
import { validateTransactionSearch } from '@/components/transactions/transactionSearch';
import {
  calendarDateIn,
  visitorTimeZone,
} from '@/lib/time-zone/visitor-time-zone';
import type { ReactNode } from 'react';
import type { RenderOptions } from '@testing-library/react';
import type { AnyRoute } from '@tanstack/react-router';

/** Query cache for tests: no production retry backoff, no extra retries. */
export const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, retryDelay: 0 },
      mutations: { retry: false, retryDelay: 0 },
    },
  });

export interface TestRouterOptions {
  /** The address the app opens on, search included, e.g. `/transactions?page=2`. */
  at?: string;
  /**
   * History state on that first entry, as a previous page's navigate left it.
   * The browser keeps it across reloads and deploys, so it is as untyped here as it is there.
   */
  state?: Record<string, unknown>;
  /** Pages visited before `at`, so Back has somewhere to go. */
  previous?: string[];
  /**
   * Keep the address in jsdom's `window.history`, as the app does in a browser.
   * Only a browser's Back and Forward run the route blockers; the memory history skips them.
   */
  browserHistory?: boolean;
  /** More pages under the frame, for components that read route static data such as nav labels. */
  routes?: (layout: AnyRoute) => AnyRoute[];
  queryClient?: QueryClient;
}

const openBrowserHistory = ([first, ...rest]: string[]) => {
  window.history.replaceState(null, '', first);
  for (const entry of rest) window.history.pushState(null, '', entry);
  return createBrowserHistory();
};

/**
 * A real in-memory router shaped like the app: the `/_layout` frame and the
 * pages components read by route id, without the loaders and access checks.
 * `drawPage` draws on every page, so it stays mounted while the address changes.
 */
export const createTestRouter = (
  drawPage: () => ReactNode,
  {
    at = '/',
    state,
    previous = [],
    browserHistory = false,
    routes = () => [],
    queryClient = createTestQueryClient(),
  }: TestRouterOptions = {}
) => {
  const rootRoute = createRootRouteWithContext<RouterContext>()({
    component: () => drawPage(),
  });
  // Same context the real frame hands its pages.
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    beforeLoad: () => {
      const timeZone = visitorTimeZone();
      return { timeZone, today: calendarDateIn(timeZone) };
    },
  });
  const transactionsRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: 'transactions',
    validateSearch: validateTransactionSearch,
  });
  const anyPageRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '$',
  });

  const history = browserHistory
    ? openBrowserHistory([...previous, at])
    : createMemoryHistory({
        initialEntries: [...previous, at],
        initialIndex: previous.length,
      });
  if (state) history.replace(at, state);

  return createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([
        transactionsRoute,
        ...routes(layoutRoute),
        anyPageRoute,
      ]),
    ]),
    history,
    context: { queryClient },
    defaultPendingMinMs: 0,
  });
};

export type TestRouter = ReturnType<typeof createTestRouter>;

/** What the page draws; `rerender` swaps it without leaving the router. */
const createPageSlot = (initial: ReactNode) => {
  let ui = initial;
  const listeners = new Set<() => void>();
  return {
    set: (next: ReactNode) => {
      ui = next;
      for (const listener of listeners) listener();
    },
    Page: () =>
      useSyncExternalStore(
        (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        () => ui
      ),
  };
};

/** Renders `ui` inside a real router opened at `options.at`; returns the router to read where navigation landed. */
export const renderWithRouter = async (
  ui: ReactNode,
  options: TestRouterOptions & Pick<RenderOptions, 'wrapper'> = {}
) => {
  const slot = createPageSlot(ui);
  const router = createTestRouter(() => <slot.Page />, options);
  await act(() => router.load());
  const result = render(<RouterProvider router={router} />, {
    wrapper: options.wrapper,
  });
  return {
    ...result,
    router,
    rerender: (next: ReactNode) => act(() => slot.set(next)),
  };
};

/** Runs `hook` inside a real router; `result.current` is its latest return. */
export const renderHookWithRouter = async <TResult,>(
  hook: () => TResult,
  options: TestRouterOptions & Pick<RenderOptions, 'wrapper'> = {}
) => {
  const result: { current?: TResult } = {};
  const HookProbe = () => {
    result.current = hook();
    return null;
  };
  const rendered = await renderWithRouter(<HookProbe />, options);
  return { ...rendered, result: result as { current: TResult } };
};

/** Where the router is now: path, parsed search, and history state. */
export const currentLocation = (router: TestRouter) => {
  const { pathname, search, state } = router.state.location;
  return { pathname, search, state };
};
