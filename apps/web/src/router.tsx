import { defaultShouldDehydrateQuery } from '@tanstack/react-query';
import { createRouter as createTanStackRouter } from '@tanstack/react-router';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import { getQueryClient } from './lib/queryClient';
import { routeTree } from './routeTree.gen';
import type { QueryClient } from '@tanstack/react-query';
import type { ImportReviewLocationState } from './lib/data-access/imports/importReviewLocationState';
import type { AccountCreateLocationState } from './lib/navigation/account-create-route';

export interface RouterContext {
  queryClient: QueryClient;
}

export const getRouter = () => {
  const queryClient = getQueryClient();

  const router = createTanStackRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: 'intent',
    // Let TanStack Query own freshness; don't let the router cache loader
    // results across preloads independently of Query staleTime.
    defaultPreloadStaleTime: 0,
  });

  setupRouterSsrQueryIntegration({
    router,
    queryClient,
    // The server draws a failed query as loading, so the browser has to start there too.
    dehydrateOptions: { shouldDehydrateQuery: defaultShouldDehydrateQuery },
  });

  return router;
};

declare module '@tanstack/history' {
  interface HistoryState {
    importReview?: ImportReviewLocationState;
    createAccount?: AccountCreateLocationState;
  }
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
