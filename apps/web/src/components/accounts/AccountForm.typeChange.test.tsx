import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { mockAccount } from '@/test/overlayFixtures';
import type * as QueryClientModule from '@/lib/queryClient';
import { AccountForm } from './AccountForm';

const MEMBER_ID = '123e4567-e89b-12d3-a456-426614174000';

const { sendAccount } = vi.hoisted(() => ({ sendAccount: vi.fn() }));

vi.mock('@clerk/tanstack-react-start', () => ({
  useUser: () => ({ user: { id: 'user_1' } }),
}));
vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: (path: string, _schema: unknown, options?: RequestInit) => {
    if (options?.method) return sendAccount(options.body);
    return Promise.resolve({
      data: path.endsWith('/members')
        ? [
            {
              id: MEMBER_ID,
              memberId: MEMBER_ID,
              externalId: 'user_1',
              email: 'ada@example.com',
              firstName: 'Ada',
              lastName: null,
              imageUrl: null,
            },
          ]
        : [],
    });
  },
}));

it('drops the messages that a new account type makes wrong, and saves', async () => {
  const user = userEvent.setup();
  sendAccount.mockResolvedValue({ data: mockAccount() });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AccountForm
        account={{
          ...mockAccount(),
          type: 'credit_card',
          institutionId: null,
          statementDueDay: 45,
        }}
        onClose={vi.fn()}
      />
    </QueryClientProvider>
  );
  const save = await screen.findByRole('button', { name: 'Save changes' });
  await user.click(save);
  expect(
    await screen.findByText('Choose a financial institution.')
  ).toBeInTheDocument();
  expect(screen.getByText('Enter a day from 1 to 31.')).toBeInTheDocument();

  await user.click(screen.getByRole('combobox', { name: 'Account type' }));
  await user.click(await screen.findByRole('option', { name: /cash/i }));
  expect(
    screen.queryByText('Choose a financial institution.')
  ).not.toBeInTheDocument();

  await user.click(save);
  await waitFor(() => expect(sendAccount).toHaveBeenCalledOnce());
});
