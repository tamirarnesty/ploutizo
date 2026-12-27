import '@/test/mockTanstackRouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TransactionRow } from '@ploutizo/validators';
import { mockAccount, mockTransactionRow } from '@/test/overlayFixtures';
import { fakeListApi } from '@/test/fakeListApi';
import type * as QueryClientModule from '@/lib/queryClient';
import { TransactionForm } from './TransactionForm';

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: (await import('@/test/fakeListApi')).fetchFakeList,
}));

const renderForm = (transaction: TransactionRow | null = null) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TransactionForm transaction={transaction} onClose={vi.fn()} />
    </QueryClientProvider>
  );

describe('TransactionForm when a list fails to load', () => {
  beforeEach(() => {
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
    };
  });

  it.each([
    {
      path: '/api/accounts',
      label: 'accounts',
      control: () => screen.findByRole('combobox', { name: 'Account' }),
    },
    {
      path: '/api/categories',
      label: 'categories',
      control: () => screen.findByRole('combobox', { name: 'Category' }),
    },
    {
      path: '/api/households/members',
      label: 'members',
      control: () => screen.findByRole('button', { name: 'Tamir Arnesty' }),
    },
  ])(
    'says the $label failed, and a retry loads them and keeps what was typed',
    async ({ path, label, control }) => {
      const user = userEvent.setup();
      fakeListApi.failing.add(path);
      renderForm();

      expect(
        await screen.findByText(`Couldn't load ${label}`)
      ).toBeInTheDocument();
      await user.type(screen.getByLabelText('Description'), 'Lunch');

      fakeListApi.failing.delete(path);
      await user.click(
        screen.getByRole('button', { name: `Try again to load ${label}` })
      );

      await waitFor(async () => expect(await control()).toBeEnabled());
      expect(screen.getByLabelText('Description')).toHaveValue('Lunch');
    }
  );

  it('does not say the household has no account when the accounts failed', async () => {
    fakeListApi.failing.add('/api/accounts');
    renderForm();

    await screen.findByLabelText('Description');
    expect(screen.queryByText(/No eligible account/)).not.toBeInTheDocument();
  });

  it('keeps the empty state for a household with no accounts', async () => {
    fakeListApi.lists['/api/accounts'] = [];
    renderForm();

    expect(await screen.findByText(/No eligible account/)).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument();
  });

  it("shows a saved transaction's account once a retry loads it", async () => {
    const user = userEvent.setup();
    const transaction = {
      ...mockTransactionRow(),
      accountId: 'acct-checking',
    };
    fakeListApi.lists['/api/transactions/tx-1'] = transaction;
    fakeListApi.failing.add('/api/accounts');
    renderForm(transaction);

    const description = await screen.findByLabelText('Description');
    await user.clear(description);
    await user.type(description, 'Lunch');
    // Switching type drops an account that the new type can't use, and until
    // the accounts load that would be every account.
    expect(screen.getByRole('combobox', { name: 'Type' })).toBeDisabled();

    fakeListApi.failing.clear();
    await user.click(
      screen.getByRole('button', { name: 'Try again to load accounts' })
    );

    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: 'Account' })
      ).toHaveTextContent('Chequing')
    );
    expect(screen.getByLabelText('Description')).toHaveValue('Lunch');
    expect(screen.getByRole('combobox', { name: 'Type' })).toBeEnabled();
  });
});
