import '@/test/mockTanstackRouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeListApi } from '@/test/fakeListApi';
import { mockAccount } from '@/test/overlayFixtures';
import type * as QueryClientModule from '@/lib/queryClient';
import { TransactionForm } from './TransactionForm';

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: (await import('@/test/fakeListApi')).fetchFakeList,
}));

const member = (id: string, firstName: string) => ({
  id,
  firstName,
  lastName: null,
  email: `${firstName}@example.com`,
  imageUrl: null,
  externalId: `user_${id}`,
  orgId: 'org-1',
  role: 'member',
  joinedAt: '2026-01-01T00:00:00.000Z',
});

const submitEmpty = async () => {
  const user = userEvent.setup();
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TransactionForm transaction={null} onClose={vi.fn()} />
    </QueryClientProvider>
  );
  await user.click(
    await screen.findByRole('button', { name: 'Add transaction' })
  );
  return user;
};

describe('TransactionForm submitted empty', () => {
  beforeEach(() => {
    fakeListApi.failing.clear();
    Object.assign(fakeListApi.lists, {
      '/api/accounts': [mockAccount()],
      '/api/categories': [],
      '/api/households/members': [member('m-1', 'Ada'), member('m-2', 'Alan')],
    });
  });

  it('says what to do in each field and moves focus to the first', async () => {
    await submitEmpty();

    const category = await screen.findByRole('combobox', {
      name: 'Category',
      description: 'Choose a category.',
    });
    expect(category).toHaveFocus();
    screen.getByRole('combobox', {
      name: 'Account',
      description: 'Choose an account.',
    });
    screen.getByRole('textbox', {
      name: 'Amount',
      description: 'Enter an amount of at least $0.01.',
    });
    screen.getByRole('textbox', {
      name: 'Description',
      description: 'Enter a description.',
    });
    screen.getByRole('group', {
      name: 'Assignees',
      description: 'Choose at least one person.',
    });
  });

  it('keeps a message while the field is still wrong, and clears it once right', async () => {
    const user = await submitEmpty();
    const description = await screen.findByRole('textbox', {
      name: 'Description',
      description: 'Enter a description.',
    });

    await user.click(description);
    await user.tab();
    expect(description).toHaveAccessibleDescription('Enter a description.');

    await user.type(description, 'C');
    expect(description).toHaveAccessibleDescription('');
    expect(description).not.toHaveAttribute('aria-invalid', 'true');
  });
});
