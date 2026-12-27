import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRouterMocks, routerMocks } from '@/test/mockTanstackRouter';
import { fakeListApi } from '@/test/fakeListApi';
import { mockAccount } from '@/test/overlayFixtures';
import { apiFetch } from '@/lib/queryClient';
import type * as QueryClientModule from '@/lib/queryClient';
import { Accounts } from './accounts/Accounts';
import { CategoriesSettings } from './settings/CategoriesSettings';
import { HouseholdOverviewSection } from './settings/HouseholdOverviewSection';
import { HouseholdSettingsForm } from './settings/HouseholdSettingsForm';
import { MembersList } from './settings/MembersList';
import { MerchantRulesSettings } from './settings/MerchantRulesSettings';
import { TagsSettingsSection } from './settings/TagsSettingsSection';
import { LoadError } from './LoadError';
import { Transactions } from './transactions/Transactions';
import type { ReactNode } from 'react';

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: vi.fn((await import('@/test/fakeListApi')).fetchFakeList),
}));

vi.mock('@clerk/tanstack-react-start', () => ({
  useAuth: () => ({ userId: 'user_1' }),
}));

vi.mock('./transactions/TransactionsTable', () => ({
  TransactionsTable: ({ isLoading }: { isLoading: boolean }) =>
    isLoading ? null : <p>Transactions table</p>,
}));

const MEMBERS = '/api/households/members';
const INVITATIONS = '/api/households/invitations';

const AREAS: {
  label: string;
  path: string;
  area: ReactNode;
  loaded: () => HTMLElement;
}[] = [
  {
    label: 'transactions',
    path: '/api/transactions',
    area: <Transactions />,
    loaded: () => screen.getByText('Transactions table'),
  },
  {
    label: 'accounts',
    path: '/api/accounts',
    area: <Accounts />,
    loaded: () => screen.getByText('Everyday'),
  },
  {
    label: 'categories',
    path: '/api/categories',
    area: <CategoriesSettings />,
    loaded: () => screen.getByText('Dining'),
  },
  {
    label: 'tags',
    path: '/api/tags',
    area: <TagsSettingsSection />,
    loaded: () => screen.getByText('Holiday'),
  },
  {
    label: 'merchant rules',
    path: '/api/merchant-rules',
    area: <MerchantRulesSettings />,
    loaded: () => screen.getByText('LOBLAWS'),
  },
  {
    label: 'members',
    path: MEMBERS,
    area: <MembersList />,
    loaded: () => screen.getByText('Ada Lovelace'),
  },
  {
    label: 'the household',
    path: '/api/households',
    area: <HouseholdOverviewSection />,
    loaded: () => screen.getByText('The Lovelaces'),
  },
  {
    label: 'household settings',
    path: '/api/households/settings',
    area: <HouseholdSettingsForm />,
    loaded: () => screen.getByRole('button', { name: 'Save changes' }),
  },
];

const renderArea = (area: ReactNode) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const page = (children: ReactNode) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { rerender } = render(page(area));
  return {
    queryClient,
    rerender: (next: ReactNode) => rerender(page(next)),
  };
};

const requestedPaths = () =>
  vi.mocked(apiFetch).mock.calls.map(([path]) => path.split('?')[0]);

const message = (label: string) =>
  `Couldn't load ${label}. Check your connection and try again.`;

const tryAgainButton = (label: string) =>
  screen.getByRole('button', { name: `Try again to load ${label}` });

/** Waits for a retry to start, so a later check can't read the screen before it. */
const retryRunning = (button: HTMLElement) =>
  waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'));

const retrySettled = (button: HTMLElement) =>
  waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'));

beforeEach(() => {
  resetRouterMocks();
  vi.mocked(apiFetch).mockClear();
  fakeListApi.failing.clear();
  fakeListApi.lists = {
    '/api/accounts': [{ ...mockAccount(), name: 'Everyday' }],
    '/api/categories': [{ id: 'cat_1', name: 'Dining', colour: null }],
    '/api/tags': [{ id: 'tag_1', name: 'Holiday' }],
    '/api/merchant-rules': [
      { id: 'rule_1', pattern: 'LOBLAWS', matchType: 'contains' },
    ],
    '/api/households': { name: 'The Lovelaces', imageUrl: null },
    '/api/households/settings': {
      settlementThreshold: null,
      autoCheckImportRowWhenReady: true,
    },
    [MEMBERS]: [
      {
        id: 'member_1',
        externalId: 'user_1',
        email: 'ada@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        imageUrl: null,
        role: 'admin',
        joinedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  };
});

describe.each(AREAS)(
  'when $label fail to load',
  ({ label, path, area, loaded }) => {
    it('keeps the message and focus through a failed retry, then loads in place', async () => {
      const user = userEvent.setup();
      fakeListApi.failing.add(path);
      renderArea(area);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(message(label));
      const button = tryAgainButton(label);
      vi.mocked(apiFetch).mockClear();

      button.focus();
      await user.keyboard('{Enter}');
      await retryRunning(button);
      expect(alert).toBeInTheDocument();
      expect(button).toHaveFocus();

      await retrySettled(button);
      expect(alert).toBeInTheDocument();
      expect(button).toHaveFocus();
      expect(requestedPaths()).toEqual([path]);

      fakeListApi.failing.clear();
      await user.keyboard('{Enter}');

      await waitFor(() => expect(loaded()).toBeInTheDocument());
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(requestedPaths()).toEqual([path, path]);
    });
  }
);

describe('Transactions', () => {
  it('keeps the message while retrying a page that failed after another loaded', async () => {
    const user = userEvent.setup();
    const { rerender } = renderArea(<Transactions />);
    await screen.findByText('Transactions table');

    fakeListApi.failing.add('/api/transactions');
    routerMocks.search = { page: 2 };
    rerender(<Transactions />);
    const alert = await screen.findByRole('alert');
    const button = tryAgainButton('transactions');

    await user.click(button);
    await retryRunning(button);

    expect(alert).toBeInTheDocument();
    expect(screen.queryByText('Transactions table')).not.toBeInTheDocument();
    await retrySettled(button);
    expect(button).toHaveFocus();
  });
});

describe('MembersList', () => {
  it.each([
    { failing: [INVITATIONS] },
    { failing: [MEMBERS] },
    { failing: [MEMBERS, INVITATIONS] },
  ])('asks again only for what failed: $failing', async ({ failing }) => {
    const user = userEvent.setup();
    for (const path of failing) fakeListApi.failing.add(path);
    renderArea(<MembersList />);
    await screen.findByRole('alert');
    await waitFor(() => expect(requestedPaths()).toHaveLength(2));
    const button = tryAgainButton('members');
    await retrySettled(button);
    vi.mocked(apiFetch).mockClear();

    fakeListApi.failing.clear();
    await user.click(button);

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(requestedPaths()).toEqual(failing);
  });

  it('keeps the members on screen when a later refresh fails', async () => {
    const { queryClient } = renderArea(<MembersList />);
    await screen.findByText('Ada Lovelace');

    fakeListApi.failing.add(MEMBERS).add(INVITATIONS);
    await act(async () => {
      await queryClient.refetchQueries();
      // The query tells the screen on the next tick.
      await new Promise((resolve) => setTimeout(resolve));
    });

    expect(queryClient.getQueryState(['members'])?.status).toBe('error');
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('LoadError', () => {
  it('shows no button where there is nothing to press', () => {
    render(<LoadError label="import history" />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      message('import history')
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
