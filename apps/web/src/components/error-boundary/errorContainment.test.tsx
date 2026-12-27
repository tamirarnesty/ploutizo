import { renderToReadableStream } from 'react-dom/server';
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccessState } from '@/lib/access/access-state';
import { getQueryClient } from '@/lib/queryClient';
import { getRouter } from '@/router';
import type { ReactNode } from 'react';

type Router = ReturnType<typeof getRouter>;

const { broken, area } = vi.hoisted(() => {
  const names = new Set<string>();
  return {
    broken: names,
    /** Stands in for the component that draws `name`, and throws while `name` is broken. */
    area: (name: string) => () => {
      if (names.has(name)) throw new Error(`${name} broke`);
      return <p>{`Drew ${name}`}</p>;
    },
  };
});

vi.mock('@/lib/access/resolve.server', () => ({
  getRequestSession: (): Promise<AccessState> =>
    broken.has('the session')
      ? Promise.reject(new Error('No session'))
      : Promise.resolve({
          status: 'signed-in-with-active-household',
          signedInMemberId: 'user_1',
          activeHouseholdId: 'org_1',
        }),
  getRequestBearer: () => Promise.resolve('test-household-bearer'),
}));

vi.mock('@clerk/tanstack-react-start', () => ({
  ClerkProvider: ({ children }: { children: ReactNode }) => children,
  useClerk: () => ({}),
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: true,
    userId: 'user_1',
    orgId: 'org_1',
    sessionClaims: {
      memberName: 'Ada Lovelace',
      memberImageUrl: '/ada.png',
      householdName: 'Lovelace home',
      householdImageUrl: '/home.png',
    },
  }),
}));

vi.mock('@/components/devtools/AppDevtools', () => ({
  AppDevtools: () => null,
}));

// Requests never answer here, so a loader must not wait for them.
vi.mock('@/lib/data-access/loadForPage', () => ({
  loadForPage: () => Promise.resolve(),
  loadInfiniteForPage: () => Promise.resolve(),
}));

vi.mock('@/components/imports/hub/ImportHistoryPage', () => ({
  ImportHistoryPage: area('this page'),
}));
vi.mock('@/components/dashboard/spend-trend/SpendTrendCard', () => ({
  SpendTrendCard: area('spend trend'),
}));
vi.mock('@/components/dashboard/spend-by-category/SpendByCategoryCard', () => ({
  SpendByCategoryCard: area('spend by category'),
}));
vi.mock('@/components/dashboard/card-balances/CardBalancesGrid', () => ({
  CardBalancesGrid: area('card balances'),
}));
vi.mock('@/components/dashboard/SettlementSummaryPane', () => ({
  SettlementSummaryPane: area('the settlement summary'),
}));
vi.mock(
  '@/components/dashboard/recent-transactions/RecentTransactionsCard',
  () => ({ RecentTransactionsCard: area('recent transactions') })
);
vi.mock('@/components/transactions/TransactionsTable', () => ({
  TransactionsTable: area('transactions'),
}));
vi.mock('@/components/accounts/AccountsTable', () => ({
  AccountsTable: area('accounts'),
}));
vi.mock('@/components/imports/hub/ImportUploadForm', () => ({
  ImportUploadForm: area('the upload form'),
}));
vi.mock('@/components/imports/hub/ImportDraftList', () => ({
  ImportDraftList: area('active drafts'),
}));
vi.mock('@/components/imports/hub/ImportHistoryList', () => ({
  ImportHistoryList: area('import history'),
}));
vi.mock('@/components/settings/CategoriesList', () => ({
  CategoriesList: area('categories'),
}));
vi.mock('@/components/settings/TagsSettingsSection', () => ({
  TagsSettingsSection: area('tags'),
}));
vi.mock('@/components/settings/MerchantRulesList', () => ({
  MerchantRulesList: area('merchant rules'),
}));
vi.mock('@/components/settings/HouseholdOverviewSection', () => ({
  HouseholdOverviewSection: area('the household'),
}));
vi.mock('@/components/settings/MembersSection', () => ({
  MembersSection: area('members'),
}));
vi.mock('@/components/settings/HouseholdSettingsForm', () => ({
  HouseholdSettingsForm: area('household settings'),
}));
vi.mock('@/components/transactions/TransactionForm', () => ({
  TransactionForm: area('this form'),
}));
vi.mock('@/components/accounts/AccountForm', () => ({
  AccountForm: area('this form'),
}));
vi.mock('@/components/settings/RuleForm', () => ({
  RuleForm: area('this form'),
}));
vi.mock(
  import('@/components/transactions/TransactionDateFilterControl'),
  async (importOriginal) => ({
    ...(await importOriginal()),
    TransactionDateEditor: area('filters'),
  })
);
vi.mock('@/lib/command/getCommandGroups', () => ({
  getCommandGroups: () => {
    area('commands')();
    return [];
  },
}));

const PAGE = '/import/history';

const failWhileLoading = (router: Router) => {
  router.routesById['/_layout/import/history'].options.loader =
    area('this page');
};

const openPage = async (path: string, change?: (router: Router) => void) => {
  window.history.pushState({}, '', path);
  const router = getRouter();
  change?.(router);
  await router.load();
  render(<RouterProvider router={router} />, { container: document });
  return router;
};

const serverHtml = async (path: string, change?: (router: Router) => void) => {
  const router = getRouter();
  router.update({
    ...router.options,
    isServer: true,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  change?.(router);
  await router.load();
  const stream = await renderToReadableStream(
    <RouterProvider router={router} />,
    { onError: () => {} }
  );
  await stream.allReady;
  return new Response(stream).text();
};

const retry = (alert: HTMLElement) =>
  userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

const expectFailedDialogToClose = async () => {
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('alert')).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  );
};

beforeEach(() => {
  broken.clear();
  getQueryClient().clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('fetch', () => new Promise(() => {}));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each([
  ['drawing', undefined],
  ['loading', failWhileLoading],
])('a page that fails while %s', (_, change) => {
  beforeEach(() => {
    broken.add('this page');
  });

  it('keeps the frame on a full load, and another page opens', async () => {
    await openPage(PAGE, change);
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't show this page"
    );

    await userEvent.click(screen.getByRole('link', { name: 'Accounts' }));

    expect(await screen.findByText('Drew accounts')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the frame when navigated to', async () => {
    const router = await openPage('/accounts', change);

    await act(() => router.navigate({ to: PAGE }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Accounts' })).toBeInTheDocument();
  });

  it('recovers on retry', async () => {
    await openPage(PAGE, change);

    broken.clear();
    await retry(screen.getByRole('alert'));

    expect(await screen.findByText('Drew this page')).toBeInTheDocument();
  });

  it('still gets its frame from the server', async () => {
    const html = await serverHtml(PAGE, change);

    expect(html).toContain('data-app-shell');
    expect(html).toContain('href="/accounts"');
  });
});

it.each(['/', '/onboarding', '/sign-in', '/sign-up'])(
  'takes the whole screen when %s fails, as it has no frame',
  async (path) => {
    broken.add('the session');
    await openPage(path);

    expect(
      screen.getByRole('heading', { name: 'Something went wrong' })
    ).toBeInTheDocument();
  }
);

it('takes the whole screen when the frame itself fails, until retried', async () => {
  broken.add('the session');
  await openPage('/accounts');
  expect(
    screen.getByRole('heading', { name: 'Something went wrong' })
  ).toBeInTheDocument();

  broken.clear();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByText('Drew accounts')).toBeInTheDocument();
});

const PAGE_AREAS: Record<string, string[]> = {
  '/dashboard': [
    'spend trend',
    'spend by category',
    'card balances',
    'the settlement summary',
    'recent transactions',
  ],
  '/transactions': ['transactions'],
  '/accounts': ['accounts'],
  '/import': ['the upload form', 'active drafts', 'import history'],
  '/settings/categories': ['categories', 'tags'],
  '/settings/merchant-rules': ['merchant rules'],
  '/settings/household': ['the household', 'members', 'household settings'],
};

describe.each(
  Object.entries(PAGE_AREAS).flatMap(([path, areas]) =>
    areas.map((name) => ({
      path,
      name,
      others: areas.filter((other) => other !== name),
    }))
  )
)('$name on $path', ({ path, name, others }) => {
  it('fails alone and recovers on retry', async () => {
    broken.add(name);
    await openPage(path);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(`Couldn't show ${name}`);
    for (const other of others) {
      expect(screen.getByText(`Drew ${other}`)).toBeInTheDocument();
    }

    broken.clear();
    await retry(alert);

    expect(screen.getByText(`Drew ${name}`)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

it('leaves only the failed area out of the page the server sends', async () => {
  broken.add('spend trend');

  const html = await serverHtml('/dashboard?range=mtd&trend=bucket');

  expect(html).toContain('data-app-shell');
  expect(html).not.toContain('Drew spend trend');
  expect(html).toContain('Drew spend by category');
});

describe.each([
  ['/transactions', 'Add transaction'],
  ['/accounts', 'Add account'],
  ['/settings/merchant-rules', 'Add rule'],
])('on %s, "%s"', (path, button) => {
  it('opens a dialog that closes when its form fails', async () => {
    broken.add('this form');
    await openPage(path);

    await userEvent.click(screen.getByRole('button', { name: button }));
    await expectFailedDialogToClose();
  });
});

it('closes the filters sheet when its content fails', async () => {
  broken.add('filters');
  await openPage('/transactions');

  await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
  const sheet = await screen.findByRole('dialog');
  await userEvent.click(within(sheet).getByRole('button', { name: /^Date/ }));
  await expectFailedDialogToClose();
});

it('closes the command palette when its commands fail', async () => {
  broken.add('commands');
  await openPage('/accounts');

  await userEvent.click(
    screen.getByRole('button', { name: /command palette/i })
  );
  await expectFailedDialogToClose();
});
