import '@/test/mockTanstackRouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAccount } from '@/test/overlayFixtures';
import type * as QueryClientModule from '@/lib/queryClient';
import { TransactionForm } from './TransactionForm';

const api = vi.hoisted(() => ({
  lists: {} as Record<string, unknown[]>,
  failing: new Set<string>(),
}));

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: async (path: string) => {
    const list = path.split('?')[0];
    // Long enough for the loading state to render, as it does for a member.
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (api.failing.has(list)) throw new Error(`${list} failed`);
    return { data: api.lists[list] ?? [] };
  },
}));

const renderForm = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TransactionForm transaction={null} onClose={vi.fn()} />
    </QueryClientProvider>
  );

describe('TransactionForm when a list fails to load', () => {
  beforeEach(() => {
    api.failing.clear();
    api.lists = {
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
      api.failing.add(path);
      renderForm();

      expect(
        await screen.findByText(`Couldn't load ${label}`)
      ).toBeInTheDocument();
      await user.type(screen.getByLabelText('Description'), 'Lunch');

      api.failing.delete(path);
      await user.click(
        screen.getByRole('button', { name: `Retry loading ${label}` })
      );

      expect(await control()).toBeEnabled();
      expect(screen.getByLabelText('Description')).toHaveValue('Lunch');
    }
  );
});
