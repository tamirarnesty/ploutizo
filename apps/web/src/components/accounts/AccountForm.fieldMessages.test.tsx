import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { fakeApi } from '@/test/fakeApi';
import { mockAccount, mockMember } from '@/test/overlayFixtures';
import { AccountForm } from './AccountForm';

const MEMBER_ID = '123e4567-e89b-12d3-a456-426614174000';

vi.mock('@clerk/tanstack-react-start', () => ({
  useUser: () => ({ user: { id: 'user_1' } }),
}));

/** Answers each save of the account, with the body the form sent. */
const sendAccount = vi.fn<(body: unknown) => unknown>();

beforeEach(() => {
  sendAccount.mockReset();
  fakeApi.lists = {
    '/api/households/members': [
      {
        ...mockMember(),
        id: MEMBER_ID,
        externalId: 'user_1',
        email: 'ada@example.com',
        firstName: 'Ada',
        lastName: null,
      },
    ],
    // Ada owns the account.
    '/api/accounts/acct-checking/members': [
      { id: 'am_1', accountId: 'acct-checking', memberId: MEMBER_ID },
    ],
  };
  fakeApi.answer = (request) =>
    request.method === 'GET'
      ? fakeApi.answerFromLists(request)
      : sendAccount(request.body);
});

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

it('describes the owners each time focus comes back, until one is chosen', async () => {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AccountForm account={mockAccount()} onClose={vi.fn()} />
    </QueryClientProvider>
  );
  // The fake list makes Ada an owner, so leave the account with nobody.
  const ada = await screen.findByRole('button', { name: /ada/i });
  await user.click(ada);
  await user.click(screen.getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(ada).toHaveFocus());
  const owners = screen.getByRole('group', { name: 'Owners' });
  expect(owners).toContainElement(ada);
  expect(owners).toHaveAccessibleDescription('Choose at least one owner.');

  await user.tab();
  expect(ada).not.toHaveFocus();
  await user.tab({ shift: true });
  expect(ada).toHaveFocus();
  expect(owners).toHaveAccessibleDescription('Choose at least one owner.');

  await user.keyboard(' ');
  expect(owners).toHaveAccessibleDescription('');
});
