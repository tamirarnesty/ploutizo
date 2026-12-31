import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '@/test/testRouter';
import { fakeApi, holdApi } from '@/test/fakeApi';
import {
  mockAccount,
  mockCategory,
  mockMember,
  mockMerchantRule,
  mockTag,
} from '@/test/overlayFixtures';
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

const renderArea = async (area: ReactNode, at = '/transactions') => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const page = (children: ReactNode) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { router } = await renderWithRouter(page(area), { at });
  return { queryClient, router };
};

const requestedPaths = () =>
  fakeApi.requests.map((request) => request.url.pathname);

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
  fakeApi.failing.clear();
  fakeApi.lists = {
    '/api/accounts': [{ ...mockAccount(), name: 'Everyday' }],
    '/api/categories': [mockCategory()],
    '/api/tags': [mockTag()],
    '/api/merchant-rules': [mockMerchantRule()],
    '/api/households': { name: 'The Lovelaces', imageUrl: null },
    '/api/households/settings': {
      settlementThreshold: null,
      autoCheckImportRowWhenReady: true,
    },
    [MEMBERS]: [mockMember()],
  };
});

describe.each(AREAS)(
  'when $label fail to load',
  ({ label, path, area, loaded }) => {
    it('keeps the message and focus through a failed retry, then loads in place', async () => {
      const user = userEvent.setup();
      fakeApi.failing.add(path);
      await renderArea(area);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(message(label));
      const button = tryAgainButton(label);
      fakeApi.requests = [];

      button.focus();
      const release = holdApi();
      await user.keyboard('{Enter}');
      await retryRunning(button);
      expect(alert).toBeInTheDocument();
      expect(button).toHaveFocus();
      release();

      await retrySettled(button);
      expect(alert).toBeInTheDocument();
      expect(button).toHaveFocus();
      expect(requestedPaths()).toEqual([path]);

      fakeApi.failing.clear();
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
    const { router } = await renderArea(<Transactions />);
    await screen.findByText('Transactions table');

    fakeApi.failing.add('/api/transactions');
    await act(() =>
      router.navigate({ to: '/transactions', search: { page: 2 } })
    );
    const alert = await screen.findByRole('alert');
    const button = tryAgainButton('transactions');

    const release = holdApi();
    await user.click(button);
    await retryRunning(button);

    expect(alert).toBeInTheDocument();
    expect(screen.queryByText('Transactions table')).not.toBeInTheDocument();
    release();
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
    for (const path of failing) fakeApi.failing.add(path);
    await renderArea(<MembersList />);
    await screen.findByRole('alert');
    await waitFor(() => expect(requestedPaths()).toHaveLength(2));
    const button = tryAgainButton('members');
    await retrySettled(button);
    fakeApi.requests = [];

    fakeApi.failing.clear();
    await user.click(button);

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(requestedPaths()).toEqual(failing);
  });

  it('keeps the members on screen when a later refresh fails', async () => {
    const { queryClient } = await renderArea(<MembersList />);
    await screen.findByText('Ada Lovelace');

    fakeApi.failing.add(MEMBERS).add(INVITATIONS);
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
