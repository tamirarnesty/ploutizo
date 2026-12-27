import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRouterMocks, routerMocks } from '@/test/mockTanstackRouter';
import { mockAccount } from '@/test/overlayFixtures';
import { fakeListApi } from '@/test/fakeListApi';
import type * as QueryClientModule from '@/lib/queryClient';
import { Transactions } from './Transactions';

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: (await import('@/test/fakeListApi')).fetchFakeList,
}));

vi.mock('./TransactionsTable', () => ({ TransactionsTable: () => null }));

const LISTS = [
  {
    path: '/api/accounts',
    label: 'accounts',
    all: 'All accounts',
    title: 'Account',
    option: 'Chequing',
  },
  {
    path: '/api/categories',
    label: 'categories',
    all: 'All categories',
    title: 'Category',
    option: 'Dining',
    fixed: 'Uncategorized',
  },
  {
    path: '/api/households/members',
    label: 'members',
    all: 'All assignees',
    title: 'Assignee',
    option: 'Tamir Arnesty',
    fixed: 'Shared',
  },
  {
    path: '/api/tags',
    label: 'tags',
    all: 'All tags',
    title: 'Tags',
    option: 'Holiday',
    fixed: 'No tags',
  },
];

const renderPage = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Transactions />
    </QueryClientProvider>
  );

describe('Transactions filters when a list fails to load', () => {
  beforeEach(() => {
    resetRouterMocks();
    fakeListApi.failing.clear();
    fakeListApi.lists = {
      '/api/accounts': [mockAccount()],
      '/api/categories': [{ id: 'cat_1', name: 'Dining' }],
      '/api/households/members': [
        {
          id: 'member_1',
          email: 'tamir@example.com',
          firstName: 'Tamir',
          lastName: 'Arnesty',
          imageUrl: null,
        },
      ],
      '/api/tags': [{ id: 'tag_1', name: 'Holiday' }],
    };
  });

  it.each(LISTS)(
    'says the $label failed in their menu, and a retry loads them there',
    async ({ path, label, all, option, fixed }) => {
      const user = userEvent.setup();
      fakeListApi.failing.add(path);
      renderPage();

      await user.click(screen.getByRole('button', { name: all }));
      const menu = await screen.findByRole('menu');
      expect(
        await within(menu).findByText(`Couldn't load ${label}`)
      ).toBeInTheDocument();
      if (fixed) {
        expect(
          within(menu).getByRole('menuitemcheckbox', { name: fixed })
        ).toBeInTheDocument();
      }

      fakeListApi.failing.clear();
      await user.click(
        within(menu).getByRole('menuitem', {
          name: `Couldn't load ${label}. Try again`,
        })
      );

      expect(
        await within(menu).findByRole('menuitemcheckbox', {
          name: new RegExp(`${option}$`),
        })
      ).toBeInTheDocument();
      expect(within(menu).queryByText(/Couldn't load/)).not.toBeInTheDocument();
    }
  );

  it.each(LISTS)(
    'says the $label failed in the filter sheet, and a retry loads them there',
    async ({ path, label, title, option }) => {
      const user = userEvent.setup();
      fakeListApi.failing.add(path);
      renderPage();

      await user.click(screen.getByRole('button', { name: 'Filters' }));
      const sheet = await screen.findByRole('dialog');
      await user.click(
        within(sheet).getByRole('button', { name: new RegExp(`^${title}`) })
      );
      expect(
        await within(sheet).findByText(`Couldn't load ${label}`)
      ).toBeInTheDocument();

      fakeListApi.failing.clear();
      await user.click(
        within(sheet).getByRole('button', {
          name: `Try again to load ${label}`,
        })
      );

      expect(
        await within(sheet).findByRole('button', {
          name: new RegExp(`${option}$`),
        })
      ).toBeInTheDocument();
      expect(
        within(sheet).queryByText(/Couldn't load/)
      ).not.toBeInTheDocument();
    }
  );

  it('keeps the arrow keys working after a retry from the keyboard', async () => {
    const user = userEvent.setup();
    fakeListApi.failing.add('/api/categories');
    renderPage();

    await user.click(screen.getByRole('button', { name: 'All categories' }));
    const retry = await screen.findByRole('menuitem', {
      name: "Couldn't load categories. Try again",
    });
    await user.keyboard('{End}');
    expect(retry).toHaveFocus();

    fakeListApi.failing.clear();
    await user.keyboard('{Enter}');
    const dining = await screen.findByRole('menuitemcheckbox', {
      name: 'Dining',
    });
    await waitFor(() => expect(dining).toHaveFocus());

    await user.keyboard('{ArrowUp}');
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Uncategorized' })
    ).toHaveFocus();
  });

  it("keeps the menu's message and focus through a failed retry", async () => {
    const user = userEvent.setup();
    fakeListApi.failing.add('/api/categories');
    renderPage();

    await user.click(screen.getByRole('button', { name: 'All categories' }));
    const retry = await screen.findByRole('menuitem', {
      name: "Couldn't load categories. Try again",
    });
    await user.keyboard('{End}{Enter}');
    await waitFor(() => expect(retry).toHaveAttribute('aria-disabled', 'true'));
    expect(retry).toHaveTextContent("Couldn't load categories");
    expect(retry).toHaveFocus();

    await waitFor(() =>
      expect(retry).not.toHaveAttribute('aria-disabled', 'true')
    );
    expect(retry).toHaveFocus();
  });

  it.each(LISTS)(
    'focuses the first of the $label in the filter sheet, and drops a double tap',
    async ({ path, label, title, option }) => {
      const user = userEvent.setup();
      fakeListApi.failing.add(path);
      renderPage();

      await user.click(screen.getByRole('button', { name: 'Filters' }));
      const sheet = await screen.findByRole('dialog');
      await user.click(
        within(sheet).getByRole('button', { name: new RegExp(`^${title}`) })
      );
      const retry = await within(sheet).findByRole('button', {
        name: `Try again to load ${label}`,
      });
      vi.spyOn(retry.parentElement!, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 100, 300, 40)
      );

      fakeListApi.failing.clear();
      await user.click(retry);
      const first = await within(sheet).findByRole('button', {
        name: new RegExp(`${option}$`),
      });
      await waitFor(() => expect(first).toHaveFocus());

      fireEvent.click(first, { clientX: 150, clientY: 120, detail: 1 });
      expect(first).toHaveAttribute('aria-pressed', 'false');
      expect(routerMocks.navigate).not.toHaveBeenCalled();
    }
  );

  it.each([
    { path: '/api/categories', title: 'Category', fixed: 'Uncategorized' },
    { path: '/api/tags', title: 'Tags', fixed: 'No tags' },
  ])(
    'focuses $fixed in the filter sheet when a retry finds an empty list',
    async ({ path, title, fixed }) => {
      const user = userEvent.setup();
      fakeListApi.lists[path] = [];
      fakeListApi.failing.add(path);
      renderPage();

      await user.click(screen.getByRole('button', { name: 'Filters' }));
      const sheet = await screen.findByRole('dialog');
      await user.click(
        within(sheet).getByRole('button', { name: new RegExp(`^${title}`) })
      );
      fakeListApi.failing.clear();
      await user.click(
        await within(sheet).findByRole('button', { name: /^Try again/ })
      );

      await waitFor(() =>
        expect(within(sheet).getByRole('button', { name: fixed })).toHaveFocus()
      );
    }
  );

  it('names a set filter as failed, and leaves the other filters alone', async () => {
    routerMocks.search = { categoryId: 'cat_1', accountId: 'acct-checking' };
    fakeListApi.failing.add('/api/categories');
    renderPage();

    expect(
      await screen.findByRole('button', { name: "Couldn't load" })
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Chequing' })
      ).toBeInTheDocument()
    );
    expect(screen.queryByText(/Loading…/)).not.toBeInTheDocument();
  });

  it('keeps an empty list looking empty', async () => {
    const user = userEvent.setup();
    fakeListApi.lists = {};
    renderPage();

    await user.click(screen.getByRole('button', { name: 'All categories' }));
    const menu = await screen.findByRole('menu');
    await waitFor(() =>
      expect(within(menu).queryByText(/Loading/)).not.toBeInTheDocument()
    );
    expect(within(menu).getByText('Uncategorized')).toBeInTheDocument();
    expect(within(menu).queryByText(/Couldn't load/)).not.toBeInTheDocument();
  });
});
