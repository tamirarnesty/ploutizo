import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import { Toaster } from '@ploutizo/ui/components/sonner';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { TooltipProvider } from '@ploutizo/ui/components/tooltip';
import {
  dashboardPriorRange,
  dashboardRangeGrain,
  isDashboardRangedShortcut,
} from '@ploutizo/utils/dashboard-period';
import type { MemberIdentity } from '@ploutizo/types';
import type {
  GetDashboardOverviewResponse,
  GetSettlementBalancesResponse,
  OrgMember,
  SettlementAccountRow,
  TransactionListResponse,
  TransactionRow,
} from '@ploutizo/validators';
import { mockTransactionRow } from '@/test/overlayFixtures';
import type { RouterContext } from '@/router';
// eslint-disable-next-line import/extensions -- .dashboard is part of the route file name, not an extension
import { Route as DashboardRoute } from '@/routes/_layout.dashboard';
import { settlementMember } from '@/test/settlementFixtures';
import { cookieValueFrom } from '@/lib/cookies/cookie-value';
import {
  calendarDateIn,
  visitorTimeZone,
} from '@/lib/time-zone/visitor-time-zone';

// Off stands for a page whose queries the browser still has to load.
const routeLoader = { runs: false };

vi.mock('@clerk/tanstack-react-start/server', () => ({
  auth: () =>
    Promise.resolve({
      getToken: () => Promise.resolve('test-household-bearer'),
    }),
}));

const SETTLEMENTS_PATH = '/api/settlements';
const MEMBERS_PATH = '/api/households/members';
const OVERVIEW_PATH = '/api/dashboard/overview';
const TRANSACTIONS_PATH = '/api/transactions';

/** Answers like the API: the prior window follows from the dates and shortcut, the grain from the dates. */
const overviewFor = (url: URL): GetDashboardOverviewResponse => {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (!from || !to) {
    return {
      meta: {
        kind: 'all',
        range: {
          from: '2026-01-15',
          to: '2026-03-10',
          priorFrom: null,
          priorTo: null,
          grain: 'month',
        },
      },
      trend: [],
      categories: [],
    };
  }
  const shortcut = url.searchParams.get('shortcut');
  const prior = dashboardPriorRange(
    { from, to },
    shortcut !== null && isDashboardRangedShortcut(shortcut) ? shortcut : null
  );
  return {
    meta: {
      kind: 'ranged',
      range: {
        from,
        to,
        priorFrom: prior.from,
        priorTo: prior.to,
        grain: dashboardRangeGrain({ from, to }),
      },
    },
    trend: [],
    categories: [],
  };
};

const orgMember = (identity: MemberIdentity): OrgMember => ({
  ...identity,
  orgId: 'org_a',
  role: 'admin',
  joinedAt: '2026-01-01T00:00:00.000Z',
  externalId: `user_${identity.id}`,
});

const adaIdentity = settlementMember('m_ada', 'Ada', 'ada@example.com');
const alanIdentity = settlementMember('m_alan', 'Alan', 'alan@example.com');
const members = [orgMember(adaIdentity), orgMember(alanIdentity)];

const visa: SettlementAccountRow = {
  account: {
    id: 'acct_visa',
    name: 'Visa',
    type: 'credit_card',
    institutionId: null,
    lastFour: '1234',
    statementDueDay: null,
    owners: [adaIdentity],
  },
  totalBalanceCents: 30000,
  sharedBalanceCents: 10000,
  sharedParticipantIds: [adaIdentity.id, alanIdentity.id],
  members: [
    { member: adaIdentity, personalBalanceCents: 20000 },
    { member: alanIdentity, personalBalanceCents: 0 },
  ],
  dueDate: null,
  status: null,
};

const amex: SettlementAccountRow = {
  account: {
    id: 'acct_amex',
    name: 'Amex',
    type: 'credit_card',
    institutionId: null,
    lastFour: '5678',
    statementDueDay: null,
    owners: [alanIdentity],
  },
  totalBalanceCents: -5000,
  sharedBalanceCents: 0,
  sharedParticipantIds: [],
  members: [
    { member: adaIdentity, personalBalanceCents: -5000 },
    { member: alanIdentity, personalBalanceCents: 0 },
  ],
  dueDate: null,
  status: null,
};

const settlements: GetSettlementBalancesResponse = { accounts: [visa, amex] };

/** $300.00 owed + $50.00 credit nets to the card balances total. */
const CARD_BALANCES_TOTAL = '$250.00';
/** Ada owes $200.00 personally on Visa, less $50.00 credit on Amex. */
const ADA_PERSONAL = '$150.00';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let settlementsBody = settlements;
let membersBody = members;
let transactionsBody: TransactionListResponse = {
  data: [],
  total: 0,
  page: 1,
  limit: 6,
};
let overviewFixture: ((url: URL) => GetDashboardOverviewResponse) | null = null;
const failingPaths = new Set<string>();
let requestGate: Promise<void> | null = null;

/** Holds every request until the returned release is called. */
const holdRequests = () => {
  let release = () => {};
  requestGate = new Promise((resolve) => {
    release = resolve;
  });
  return () => {
    requestGate = null;
    release();
  };
};

const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const url = String(input);
  await requestGate;
  const path = [
    SETTLEMENTS_PATH,
    MEMBERS_PATH,
    OVERVIEW_PATH,
    TRANSACTIONS_PATH,
  ].find((p) => url.includes(p));
  if (!path) throw new Error(`Unexpected request: ${url}`);
  if (failingPaths.has(path)) {
    return jsonResponse(
      { error: { code: 'SERVER_ERROR', message: 'boom' } },
      500
    );
  }
  if (path === TRANSACTIONS_PATH) {
    return jsonResponse(transactionsBody);
  }
  return jsonResponse(
    path === SETTLEMENTS_PATH
      ? settlementsBody
      : path === MEMBERS_PATH
        ? { data: membersBody }
        : (overviewFixture ?? overviewFor)(new URL(url, 'http://localhost'))
  );
});

const requestCount = (path: string) =>
  fetchMock.mock.calls.filter((call) => String(call[0]).includes(path)).length;

const overviewRequests = () =>
  fetchMock.mock.calls
    .map((call) => String(call[0]))
    .filter((url) => url.includes(OVERVIEW_PATH))
    .map((url) => url.slice(url.indexOf(OVERVIEW_PATH)));

const transactionRequests = () =>
  fetchMock.mock.calls
    .map((call) => String(call[0]))
    .filter((url) => url.includes(TRANSACTIONS_PATH))
    .map((url) => url.slice(url.indexOf(TRANSACTIONS_PATH)));

const makeRecentTransaction = (
  id: string,
  description: string,
  overrides: Partial<TransactionRow> = {}
): TransactionRow => ({
  ...mockTransactionRow(),
  id,
  description,
  ...overrides,
});

const setPeriodCookie = (value: string) => {
  document.cookie = `dashboard_period=${value}; path=/`;
};

const setModeCookie = (value: string) => {
  document.cookie = `spend_trend_mode=${value}; path=/`;
};

const periodCookie = () => cookieValueFrom(document.cookie, 'dashboard_period');

const modeCookie = () => cookieValueFrom(document.cookie, 'spend_trend_mode');

const createDashboardRouter = (initialLocation: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rootRoute = createRootRouteWithContext<RouterContext>()({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delay={0}>
          <Outlet />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    ),
  });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <div>Home</div>,
  });
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    beforeLoad: () => ({ today: calendarDateIn(visitorTimeZone()) }),
    component: Outlet,
  });
  const { validateSearch, beforeLoad, loaderDeps, loader, component } =
    DashboardRoute.options;
  const dashboardRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: 'dashboard',
    validateSearch,
    beforeLoad,
    loaderDeps,
    loader: routeLoader.runs ? loader : undefined,
    component,
  } as never);

  return createRouter({
    routeTree: rootRoute.addChildren([
      indexRoute,
      layoutRoute.addChildren([dashboardRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: [initialLocation] }),
    context: { queryClient },
  });
};

/** Renders the real dashboard route, so its search validation, redirect, and period plumbing all run. */
const renderDashboard = async (initialLocation = '/dashboard') => {
  const router = createDashboardRouter(initialLocation);
  render(<RouterProvider router={router} />);
  await screen.findByText('Spend trend');
  return router;
};

/** The header's Refresh; a failed card's message has one too. */
const refreshButton = () => {
  const button = screen
    .getAllByRole('button', { name: 'Refresh' })
    .find((el) => !el.closest('[data-slot="card"]'));
  if (!button) throw new Error('No Refresh in the header');
  return button;
};

const cardRefreshButton = (title: string) =>
  within(cardFor(title)).getByRole('button', { name: 'Refresh' });

const refreshSettled = () =>
  waitFor(() =>
    expect(refreshButton()).toHaveAttribute('aria-disabled', 'false')
  );

const OUT_OF_DATE = "Couldn't refresh. The dashboard may be out of date.";

const cardFor = (title: string) => {
  const card = screen.getByText(title).closest('[data-slot="card"]');
  if (!card) throw new Error(`No card found for "${title}"`);
  return card as HTMLElement;
};

const cardHeaderFor = (title: string) => {
  const header = screen.getByText(title).closest('[data-slot="card-header"]');
  if (!header) throw new Error(`No card header found for "${title}"`);
  return header as HTMLElement;
};

const customPeriodTrigger = () =>
  screen.getByRole('button', { name: /^Custom period:/ });

const openCustomPeriodPicker = async () => {
  fireEvent.click(customPeriodTrigger());
  await waitFor(() => {
    expect(
      document.querySelector('[data-slot="date-range-picker-content"]')
    ).not.toBeNull();
  });
};

const customPeriodPicker = () => {
  const root = document.querySelector(
    '[data-slot="date-range-picker-content"]'
  );
  if (!root) {
    throw new Error('Custom period picker is not open');
  }
  return within(root as HTMLElement);
};

describe('Dashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-24T12:00:00'));
    document.cookie = 'dashboard_period=; path=/; max-age=0';
    document.cookie = 'spend_trend_mode=; path=/; max-age=0';
    routeLoader.runs = false;
    settlementsBody = settlements;
    membersBody = members;
    overviewFixture = null;
    transactionsBody = {
      data: [],
      total: 0,
      page: 1,
      limit: 6,
    };
    failingPaths.clear();
    requestGate = null;
    fetchMock.mockClear();
    toast.dismiss();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('period', () => {
    it('opens on month to date when neither the URL nor a past visit names a period', async () => {
      const router = await renderDashboard();

      expect(router.state.location.search).toEqual({
        range: 'mtd',
        trend: 'bucket',
      });
      await waitFor(() => {
        expect(overviewRequests()).toEqual([
          `${OVERVIEW_PATH}?from=2026-03-01&to=2026-03-24&shortcut=mtd`,
        ]);
      });
      expect(
        await screen.findByText('Spend per day vs Feb 1 – Feb 24, 2026')
      ).toBeInTheDocument();
    });

    it('restores the last visit’s period when the URL names none', async () => {
      setPeriodCookie('2026-01-01_2026-01-15');
      const router = await renderDashboard();

      expect(router.state.location.search).toEqual({
        from: '2026-01-01',
        to: '2026-01-15',
        trend: 'bucket',
      });
      await waitFor(() => {
        expect(overviewRequests()).toEqual([
          `${OVERVIEW_PATH}?from=2026-01-01&to=2026-01-15`,
        ]);
      });
      expect(
        screen.getByRole('button', {
          name: 'Custom period: Jan 1 – Jan 15, 2026',
        })
      ).toBeInTheDocument();
    });

    it('re-resolves a restored shortcut against today', async () => {
      setPeriodCookie('6m');
      await renderDashboard();

      await waitFor(() => {
        expect(overviewRequests()).toEqual([
          `${OVERVIEW_PATH}?from=2025-10-01&to=2026-03-24&shortcut=6m`,
        ]);
      });
    });

    it('moves on to the new day when a dashboard left open is looked at again', async () => {
      await renderDashboard('/dashboard?range=mtd');
      await waitFor(() => {
        expect(overviewRequests()).toEqual([
          `${OVERVIEW_PATH}?from=2026-03-01&to=2026-03-24&shortcut=mtd`,
        ]);
      });

      vi.setSystemTime(new Date(2026, 2, 25, 8));
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      await waitFor(() => {
        expect(overviewRequests()).toContain(
          `${OVERVIEW_PATH}?from=2026-03-01&to=2026-03-25&shortcut=mtd`
        );
      });
    });

    it('prefers the URL’s period over the last visit’s and remembers it', async () => {
      setPeriodCookie('6m');
      const router = await renderDashboard('/dashboard?range=30d');

      expect(router.state.location.search).toEqual({
        range: '30d',
        trend: 'bucket',
      });
      await waitFor(() => {
        expect(overviewRequests()).toEqual([
          `${OVERVIEW_PATH}?from=2026-02-23&to=2026-03-24&shortcut=30d`,
        ]);
      });
      expect(periodCookie()).toBe('30d');
    });

    it.each([
      [
        'mixes a shortcut with dates',
        '?range=ytd&from=2026-01-01&to=2026-01-31',
      ],
      ['names an unknown shortcut', '?range=nope'],
    ])(
      'restores the last visit’s period when the URL %s',
      async (_label, search) => {
        setPeriodCookie('6m');
        const router = await renderDashboard(`/dashboard${search}`);

        expect(router.state.location.search).toEqual({
          range: '6m',
          trend: 'bucket',
        });
      }
    );

    it('opens on month to date when the URL is invalid and there is no past visit', async () => {
      const router = await renderDashboard('/dashboard?range=nope');

      expect(router.state.location.search).toEqual({
        range: 'mtd',
        trend: 'bucket',
      });
    });

    it('refetches the overview for the new range when a shortcut is picked', async () => {
      const user = userEvent.setup();
      const router = await renderDashboard();
      await waitFor(() => {
        expect(overviewRequests()).toHaveLength(1);
      });

      await user.click(screen.getByRole('button', { name: 'YTD' }));

      await waitFor(() => {
        expect(overviewRequests()).toContain(
          `${OVERVIEW_PATH}?from=2026-01-01&to=2026-03-24&shortcut=ytd`
        );
      });
      expect(router.state.location.search).toEqual({
        range: 'ytd',
        trend: 'bucket',
      });
      expect(periodCookie()).toBe('ytd');
      expect(
        await screen.findByText('Spend per week vs Jan 1 – Mar 24, 2025')
      ).toBeInTheDocument();
    });

    it('charts a custom range only once it is applied', async () => {
      const router = await renderDashboard();
      await waitFor(() => {
        expect(overviewRequests()).toHaveLength(1);
      });
      const picker = () => customPeriodPicker();
      const day = (name: RegExp) => picker().getByRole('button', { name });
      const applyButton = () => picker().getByRole('button', { name: 'Apply' });

      await openCustomPeriodPicker();
      fireEvent.click(day(/March 10th, 2026/));

      expect(router.state.location.search).toEqual({
        range: 'mtd',
        trend: 'bucket',
      });
      expect(overviewRequests()).toHaveLength(1);
      await waitFor(() => expect(applyButton()).toBeEnabled());

      fireEvent.click(applyButton());

      await waitFor(() => {
        expect(router.state.location.search).toEqual({
          from: '2026-03-01',
          to: '2026-03-10',
          trend: 'bucket',
        });
      });
      await waitFor(() => {
        expect(overviewRequests()).toContain(
          `${OVERVIEW_PATH}?from=2026-03-01&to=2026-03-10`
        );
      });
    });

    it('charts All as spend per month over the whole history', async () => {
      const user = userEvent.setup();
      await renderDashboard();

      await user.click(screen.getByRole('button', { name: 'All' }));

      await waitFor(() => {
        expect(overviewRequests()).toContain(OVERVIEW_PATH);
      });
      expect(await screen.findByText('Spend per month')).toBeInTheDocument();
    });

    it('keeps the caption naming the data on screen while a new period loads', async () => {
      const user = userEvent.setup();
      await renderDashboard();
      expect(
        await screen.findByText('Spend per day vs Feb 1 – Feb 24, 2026')
      ).toBeInTheDocument();

      const release = holdRequests();
      await user.click(screen.getByRole('button', { name: '6m' }));

      await waitFor(() => {
        expect(cardFor('Spend trend')).toHaveAttribute('aria-busy', 'true');
      });
      expect(
        screen.getByText('Spend per day vs Feb 1 – Feb 24, 2026')
      ).toBeInTheDocument();

      release();
      expect(
        await screen.findByText('Spend per week vs Apr 1 – Sep 24, 2025')
      ).toBeInTheDocument();
    });

    it('preloads the overview for the remembered period when the dashboard link is hovered', async () => {
      routeLoader.runs = true;
      setPeriodCookie('ytd');
      const router = createDashboardRouter('/');
      render(<RouterProvider router={router} />);
      await screen.findByText('Home');

      // What a nav link's intent preload does: it names no period, like the link itself.
      await act(() => router.preloadRoute({ to: '/dashboard' }));

      expect(overviewRequests()).toEqual([
        `${OVERVIEW_PATH}?from=2026-01-01&to=2026-03-24&shortcut=ytd`,
      ]);
      expect(requestCount(SETTLEMENTS_PATH)).toBe(1);
      expect(transactionRequests()).toEqual([
        `${TRANSACTIONS_PATH}?page=1&limit=6&sort=date&order=desc`,
      ]);
    });
  });

  describe('spend trend mode', () => {
    const modeButton = (name: string) => screen.getByRole('button', { name });

    it('opens per bucket when neither the URL nor a past visit names a mode', async () => {
      await renderDashboard();

      expect(
        await screen.findByRole('button', { name: 'Per day' })
      ).toHaveAttribute('aria-pressed', 'true');
      expect(modeButton('Running total')).toHaveAttribute(
        'aria-pressed',
        'false'
      );
    });

    it('restores the last visit’s mode when the URL names none', async () => {
      setModeCookie('running');
      const router = await renderDashboard('/dashboard?range=mtd');

      expect(router.state.location.search).toEqual({
        range: 'mtd',
        trend: 'running',
      });
      expect(
        await screen.findByText('Running total vs Feb 1 – Feb 24, 2026')
      ).toBeInTheDocument();
    });

    it('prefers the URL’s mode over the last visit’s and remembers it', async () => {
      setModeCookie('bucket');
      await renderDashboard('/dashboard?range=mtd&trend=running');

      expect(
        await screen.findByText('Running total vs Feb 1 – Feb 24, 2026')
      ).toBeInTheDocument();
      expect(modeCookie()).toBe('running');
    });

    it('redraws the same data in the picked mode and remembers it', async () => {
      const user = userEvent.setup();
      const router = await renderDashboard();
      await waitFor(() => {
        expect(overviewRequests()).toHaveLength(1);
      });

      await user.click(
        await screen.findByRole('button', { name: 'Running total' })
      );

      expect(
        await screen.findByText('Running total vs Feb 1 – Feb 24, 2026')
      ).toBeInTheDocument();
      expect(router.state.location.search).toEqual({
        range: 'mtd',
        trend: 'running',
      });
      expect(modeCookie()).toBe('running');
      expect(overviewRequests()).toHaveLength(1);
    });

    it('keeps the mode when the active option is clicked again', async () => {
      const user = userEvent.setup();
      const router = await renderDashboard();

      await user.click(await screen.findByRole('button', { name: 'Per day' }));

      expect(router.state.location.search).toEqual({
        range: 'mtd',
        trend: 'bucket',
      });
      expect(modeButton('Per day')).toHaveAttribute('aria-pressed', 'true');
    });

    it('keeps the mode when the period changes', async () => {
      const user = userEvent.setup();
      const router = await renderDashboard(
        '/dashboard?from=2026-03-01&to=2026-03-10&trend=running'
      );

      await user.click(screen.getByRole('button', { name: 'YTD' }));

      await waitFor(() => {
        expect(router.state.location.search).toEqual({
          range: 'ytd',
          trend: 'running',
        });
      });
      expect(
        await screen.findByText('Running total vs Jan 1 – Mar 24, 2025')
      ).toBeInTheDocument();
    });

    it('keeps the URL’s mode when the URL names no period', async () => {
      setPeriodCookie('6m');
      const router = await renderDashboard('/dashboard?trend=running');

      expect(router.state.location.search).toEqual({
        range: '6m',
        trend: 'running',
      });
    });
  });

  describe('spend by category', () => {
    const findCategoryRow = (name: RegExp) =>
      within(cardFor('Spend by category')).findByRole('row', { name });

    it('shows category bars when the overview includes spend', async () => {
      overviewFixture = () => ({
        ...overviewFor(
          new URL(
            `${OVERVIEW_PATH}?from=2026-03-01&to=2026-03-24&shortcut=mtd`,
            'http://localhost'
          )
        ),
        categories: [
          {
            kind: 'category',
            categoryId: 'cat_groceries',
            name: 'Groceries',
            colour: 'green-500',
            amountCents: 4200,
            shareOfPeriod: 0.6,
            priorAmountCents: 3000,
          },
          {
            kind: 'other',
            categoryCount: 2,
            amountCents: 1800,
            shareOfPeriod: 0.3,
            priorAmountCents: 900,
          },
          {
            kind: 'uncategorised',
            amountCents: 700,
            shareOfPeriod: 0.1,
            priorAmountCents: 0,
          },
        ],
      });
      await renderDashboard();
      expect(
        await findCategoryRow(/^Groceries \$42\.00 \$30\.00/)
      ).toBeInTheDocument();
      expect(
        await findCategoryRow(/^All other categories/)
      ).toBeInTheDocument();
      expect(await findCategoryRow(/^Uncategorised/)).toBeInTheDocument();
    });

    it('charts spend that is all uncategorised', async () => {
      overviewFixture = () => ({
        ...overviewFor(new URL(OVERVIEW_PATH, 'http://localhost')),
        categories: [
          {
            kind: 'uncategorised',
            amountCents: 700,
            shareOfPeriod: 1,
            priorAmountCents: null,
          },
        ],
      });
      await renderDashboard();
      expect(
        await findCategoryRow(/^Uncategorised \$7\.00/)
      ).toBeInTheDocument();
    });

    it('charts categories that refunds exceed alongside spend', async () => {
      overviewFixture = () => ({
        ...overviewFor(new URL(OVERVIEW_PATH, 'http://localhost')),
        categories: [
          {
            kind: 'category',
            categoryId: 'cat_groceries',
            name: 'Groceries',
            colour: 'green-500',
            amountCents: 4200,
            shareOfPeriod: 1,
            priorAmountCents: null,
          },
          {
            kind: 'category',
            categoryId: 'cat_travel',
            name: 'Travel',
            colour: 'blue-500',
            amountCents: -1500,
            shareOfPeriod: null,
            priorAmountCents: null,
          },
        ],
      });
      await renderDashboard();
      expect(await findCategoryRow(/^Groceries \$42\.00/)).toBeInTheDocument();
      expect(await findCategoryRow(/^Travel -\$15\.00/)).toBeInTheDocument();
    });

    it('shows an empty state when the period has no category spend', async () => {
      await renderDashboard();
      expect(
        await within(cardFor('Spend by category')).findByText(
          'No spend in this period'
        )
      ).toBeInTheDocument();
    });

    it('shows a muted error when the overview fails to load', async () => {
      failingPaths.add(OVERVIEW_PATH);
      await renderDashboard();
      expect(
        await within(cardFor('Spend by category')).findByRole('alert')
      ).toHaveTextContent(/Couldn't load spend by category/);
    });

    it('marks the card busy while the overview loads', async () => {
      const release = holdRequests();
      void renderDashboard();
      expect(await screen.findByText('Spend by category')).toBeInTheDocument();
      expect(cardFor('Spend by category')).toHaveAttribute('aria-busy', 'true');
      release();
      await within(cardFor('Spend by category')).findByText(
        'No spend in this period'
      );
      expect(cardFor('Spend by category')).toHaveAttribute(
        'aria-busy',
        'false'
      );
    });
  });

  it('shows the card balances total in the section header', async () => {
    await renderDashboard();

    const header = await waitFor(() => cardHeaderFor('Card Balances'));
    await waitFor(() => {
      expect(within(header).getByText(CARD_BALANCES_TOTAL)).toBeInTheDocument();
    });
    expect(within(header).getByText('Total')).toBeInTheDocument();
  });

  it('renders the settlement summary as its own card', async () => {
    await renderDashboard();

    await screen.findByText('Visa');

    const settlementCard = cardFor('Settlement');
    expect(within(settlementCard).getByText('Personal')).toBeInTheDocument();
    expect(within(settlementCard).getByText('Shared')).toBeInTheDocument();
    expect(within(settlementCard).getByText(ADA_PERSONAL)).toBeInTheDocument();
  });

  it('marks both cards busy and disables Refresh while the data loads', async () => {
    const release = holdRequests();
    await renderDashboard();

    expect(refreshButton()).toHaveAttribute('aria-disabled', 'true');
    expect(cardFor('Card Balances')).toHaveAttribute('aria-busy', 'true');
    expect(cardFor('Settlement')).toHaveAttribute('aria-busy', 'true');

    release();

    expect(
      await within(cardFor('Card Balances')).findByText('Visa')
    ).toBeInTheDocument();
    expect(cardFor('Settlement')).toHaveAttribute('aria-busy', 'false');
    expect(refreshButton()).toHaveAttribute('aria-disabled', 'false');
  });

  it('shows the latest data for both cards after the header Refresh', async () => {
    const user = userEvent.setup();
    await renderDashboard();

    await screen.findByText('Visa');
    settlementsBody = {
      accounts: [{ ...visa, totalBalanceCents: 40000 }, amex],
    };
    membersBody = [
      ...members,
      orgMember(settlementMember('m_grace', 'Grace', 'grace@example.com')),
    ];

    await user.click(refreshButton());

    expect(requestCount(OVERVIEW_PATH)).toBeGreaterThanOrEqual(1);
    expect(
      await within(cardHeaderFor('Card Balances')).findByText('$350.00')
    ).toBeInTheDocument();
    expect(
      await within(cardFor('Settlement')).findByText('Grace')
    ).toBeInTheDocument();
  });

  it('keeps loaded data and flags it as out of date when a refresh fails', async () => {
    const user = userEvent.setup();
    await renderDashboard();

    await screen.findByText('Visa');
    failingPaths.add(SETTLEMENTS_PATH);
    failingPaths.add(MEMBERS_PATH);

    await user.click(refreshButton());
    await waitFor(() => {
      expect(requestCount(SETTLEMENTS_PATH)).toBe(2);
    });
    await waitFor(() => {
      expect(refreshButton()).toHaveAttribute('aria-disabled', 'false');
    });

    expect(within(cardFor('Card Balances')).getByText('Visa')).toBeVisible();
    expect(
      within(cardHeaderFor('Card Balances')).getByText(CARD_BALANCES_TOTAL)
    ).toBeVisible();
    expect(within(cardFor('Settlement')).getByText(ADA_PERSONAL)).toBeVisible();
    expect(await screen.findByText(OUT_OF_DATE)).toBeInTheDocument();
  });

  it('keeps one out-of-date message until a refresh works', async () => {
    const user = userEvent.setup();
    await renderDashboard();
    await screen.findByText('Visa');
    await refreshSettled();
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout'],
      shouldAdvanceTime: true,
    });

    failingPaths.add(SETTLEMENTS_PATH);
    await user.click(refreshButton());
    await screen.findByText(OUT_OF_DATE);
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000);
    });
    expect(screen.getByText(OUT_OF_DATE)).toBeInTheDocument();

    await refreshSettled();
    await user.click(refreshButton());
    await waitFor(() => expect(requestCount(SETTLEMENTS_PATH)).toBe(3));
    await refreshSettled();
    expect(screen.getAllByText(OUT_OF_DATE)).toHaveLength(1);

    failingPaths.clear();
    await user.click(refreshButton());
    await waitFor(() =>
      expect(screen.queryByText(OUT_OF_DATE)).not.toBeInTheDocument()
    );
  });

  it('closes the out-of-date message on leaving the dashboard', async () => {
    const user = userEvent.setup();
    const router = await renderDashboard();
    await screen.findByText('Visa');
    failingPaths.add(SETTLEMENTS_PATH);
    await user.click(refreshButton());
    await screen.findByText(OUT_OF_DATE);

    await act(() => router.navigate({ to: '/' }));

    await waitFor(() =>
      expect(screen.queryByText(OUT_OF_DATE)).not.toBeInTheDocument()
    );
  });

  it('shows no out-of-date message on another page when a refresh was still running', async () => {
    const showError = vi.spyOn(toast, 'error');
    onTestFinished(() => showError.mockRestore());
    const user = userEvent.setup();
    const router = await renderDashboard();
    await screen.findByText('Visa');
    await refreshSettled();
    failingPaths.add(SETTLEMENTS_PATH);
    // The settlements fail while the transactions are still loading.
    const answer = fetchMock.getMockImplementation()!;
    onTestFinished(() => void fetchMock.mockImplementation(answer));
    let release = () => {};
    fetchMock.mockImplementation(async (input) => {
      if (String(input).includes(TRANSACTIONS_PATH)) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return answer(input);
    });
    await user.click(refreshButton());
    await waitFor(() => expect(requestCount(SETTLEMENTS_PATH)).toBe(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    await act(() => router.navigate({ to: '/' }));
    release();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(screen.getByText('Home')).toBeInTheDocument();
    expect(showError).not.toHaveBeenCalled();
  });

  it('dismisses the out-of-date message, and shows it again after another failure', async () => {
    const user = userEvent.setup();
    await renderDashboard();
    await screen.findByText('Visa');
    failingPaths.add(SETTLEMENTS_PATH);
    await user.click(refreshButton());
    await screen.findByText(OUT_OF_DATE);

    fireEvent.click(screen.getByRole('button', { name: 'Close toast' }));
    await waitFor(() =>
      expect(screen.queryByText(OUT_OF_DATE)).not.toBeInTheDocument()
    );

    await user.click(refreshButton());
    expect(await screen.findByText(OUT_OF_DATE)).toBeInTheDocument();
  });

  describe.each([
    ['Spend trend', 'spend trend', OVERVIEW_PATH],
    ['Spend by category', 'spend by category', OVERVIEW_PATH],
    ['Card Balances', 'card balances', SETTLEMENTS_PATH],
    ['Settlement', 'settlement summary', SETTLEMENTS_PATH],
    ['Recent transactions', 'recent transactions', TRANSACTIONS_PATH],
  ])('when the %s card fails', (title, label, path) => {
    it('refreshes the whole page from its message, once, and keeps focus if that fails', async () => {
      const user = userEvent.setup();
      failingPaths.add(path);
      await renderDashboard();
      const alert = await within(cardFor(title)).findByRole('alert');
      expect(alert).toHaveTextContent(
        `Couldn't load ${label}. Refresh to try again.`
      );
      await refreshSettled();
      fetchMock.mockClear();

      const release = holdRequests();
      const button = cardRefreshButton(title);
      button.focus();
      await user.keyboard('{Enter}');
      await waitFor(() =>
        expect(button).toHaveAttribute('aria-disabled', 'true')
      );
      await user.click(button);
      expect(button).toHaveFocus();
      release();
      await refreshSettled();

      for (const each of [
        OVERVIEW_PATH,
        SETTLEMENTS_PATH,
        MEMBERS_PATH,
        TRANSACTIONS_PATH,
      ]) {
        expect(requestCount(each)).toBe(1);
      }
      expect(alert).toBeInTheDocument();
      expect(button).toHaveFocus();

      failingPaths.clear();
      await user.click(button);
      await waitFor(() =>
        expect(
          within(cardFor(title)).queryByRole('alert')
        ).not.toBeInTheDocument()
      );
    });
  });

  it('keeps the message while refreshing a period that failed after another loaded', async () => {
    const user = userEvent.setup();
    await renderDashboard();
    await screen.findByText('Spend per day vs Feb 1 – Feb 24, 2026');
    failingPaths.add(OVERVIEW_PATH);
    await user.click(screen.getByRole('button', { name: 'YTD' }));
    const alert = await within(cardFor('Spend trend')).findByRole('alert');
    await refreshSettled();

    const release = holdRequests();
    const button = cardRefreshButton('Spend trend');
    await user.click(button);
    await waitFor(() =>
      expect(button).toHaveAttribute('aria-disabled', 'true')
    );
    expect(alert).toBeInTheDocument();

    release();
    await refreshSettled();
    expect(button).toHaveFocus();
  });

  it.each([
    ['settlements', SETTLEMENTS_PATH],
    ['household members', MEMBERS_PATH],
  ])(
    'shows an error in each card when %s fail to load',
    async (_label, path) => {
      failingPaths.add(path);
      await renderDashboard();

      expect(
        await within(cardFor('Card Balances')).findByRole('alert')
      ).toHaveTextContent(/Couldn't load card balances/);
      expect(
        within(cardFor('Settlement')).getByRole('alert')
      ).toHaveTextContent(/Couldn't load settlement summary/);
    }
  );

  it('recovers failed cards from the header Refresh', async () => {
    const user = userEvent.setup();
    failingPaths.add(SETTLEMENTS_PATH);
    await renderDashboard();

    await screen.findByText(/Couldn't load card balances/);
    failingPaths.clear();
    const release = holdRequests();
    await user.click(refreshButton());

    await waitFor(() => {
      expect(cardFor('Card Balances')).toHaveAttribute('aria-busy', 'true');
    });
    expect(cardFor('Settlement')).toHaveAttribute('aria-busy', 'true');

    release();

    expect(
      await within(cardFor('Card Balances')).findByText('Visa')
    ).toBeInTheDocument();
    expect(
      within(cardFor('Settlement')).getByText('Personal')
    ).toBeInTheDocument();
  });

  it.each(['Card Balances', 'Settlement', 'Recent transactions'])(
    'explains that %s is all time when its hint is tapped',
    async (section) => {
      const user = userEvent.setup();
      await renderDashboard();

      await screen.findByText('Visa');
      await user.click(
        screen.getByRole('button', { name: `About ${section}` })
      );

      expect(await screen.findByText('All time')).toBeInTheDocument();
    }
  );

  describe('recent transactions', () => {
    it('renders the six newest transactions from the list endpoint', async () => {
      transactionsBody = {
        data: Array.from({ length: 6 }, (_, i) =>
          makeRecentTransaction(`tx_${i}`, `Purchase ${i}`)
        ),
        total: 12,
        page: 1,
        limit: 6,
      };
      await renderDashboard();

      await waitFor(() => {
        expect(transactionRequests()).toContain(
          `${TRANSACTIONS_PATH}?page=1&limit=6&sort=date&order=desc`
        );
      });
      const card = cardFor('Recent transactions');
      for (let i = 0; i < 6; i++) {
        expect(within(card).getByText(`Purchase ${i}`)).toBeInTheDocument();
      }
    });

    it('links View all to the transactions page and shows an empty state', async () => {
      await renderDashboard();
      const card = await waitFor(() => cardFor('Recent transactions'));

      expect(
        within(card).getByRole('button', { name: 'View all' })
      ).toHaveAttribute('href', '/transactions');
      expect(within(card).getByText('No transactions yet')).toBeInTheDocument();
    });

    it('shows a muted error when the transactions list fails to load', async () => {
      failingPaths.add(TRANSACTIONS_PATH);
      await renderDashboard();

      expect(
        await within(cardFor('Recent transactions')).findByRole('alert')
      ).toHaveTextContent(/Couldn't load recent transactions/);
    });

    it('still renders the dashboard when transactions fail on first load from the route loader', async () => {
      routeLoader.runs = true;
      failingPaths.add(TRANSACTIONS_PATH);
      await renderDashboard();

      expect(await screen.findByText('Spend trend')).toBeInTheDocument();
      expect(
        await within(cardFor('Recent transactions')).findByRole('alert')
      ).toHaveTextContent(/Couldn't load recent transactions/);
    });

    it('marks the card busy while recent transactions load', async () => {
      const release = holdRequests();
      void renderDashboard();
      expect(
        await screen.findByText('Recent transactions')
      ).toBeInTheDocument();
      expect(cardFor('Recent transactions')).toHaveAttribute(
        'aria-busy',
        'true'
      );
      release();
      await within(cardFor('Recent transactions')).findByText(
        'No transactions yet'
      );
      expect(cardFor('Recent transactions')).toHaveAttribute(
        'aria-busy',
        'false'
      );
    });

    it('refetches recent transactions from the header Refresh', async () => {
      const user = userEvent.setup();
      transactionsBody = {
        data: [makeRecentTransaction('tx_a', 'Groceries')],
        total: 1,
        page: 1,
        limit: 6,
      };
      await renderDashboard();
      await within(cardFor('Recent transactions')).findByText('Groceries');

      transactionsBody = {
        data: [makeRecentTransaction('tx_b', 'Updated purchase')],
        total: 1,
        page: 1,
        limit: 6,
      };
      await user.click(refreshButton());
      expect(
        await within(cardFor('Recent transactions')).findByText(
          'Updated purchase'
        )
      ).toBeInTheDocument();
      expect(requestCount(TRANSACTIONS_PATH)).toBeGreaterThanOrEqual(2);
    });

    it('does not refetch recent transactions when the dashboard period changes', async () => {
      const user = userEvent.setup();
      transactionsBody = {
        data: [makeRecentTransaction('tx_a', 'Stable row')],
        total: 1,
        page: 1,
        limit: 6,
      };
      await renderDashboard();
      await within(cardFor('Recent transactions')).findByText('Stable row');
      const countBefore = requestCount(TRANSACTIONS_PATH);

      await user.click(screen.getByRole('button', { name: 'YTD' }));

      await waitFor(() => {
        expect(overviewRequests().length).toBeGreaterThan(1);
      });
      expect(requestCount(TRANSACTIONS_PATH)).toBe(countBefore);
      expect(transactionRequests().every((q) => !q.includes('dateFrom'))).toBe(
        true
      );
    });
  });
});
