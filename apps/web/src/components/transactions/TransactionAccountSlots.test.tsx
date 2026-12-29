import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useAppForm } from '@ploutizo/ui/components/form';
import type { TransactionType } from '@ploutizo/types';
import type { Account } from '@ploutizo/validators';
import { currentLocation, renderWithRouter } from '@/test/testRouter';
import { buildDefaultValues } from './hooks/useTransactionForm';
import { TransactionAccountSlots } from './TransactionAccountSlots';
import type { TransactionFormInstance } from './hooks/useTransactionForm';

const account = (
  overrides: Partial<Account> & Pick<Account, 'id' | 'name' | 'type'>
): Account =>
  ({
    orgId: 'org-1',
    institutionId: null,
    lastFour: null,
    statementDueDay: null,
    archivedAt: null,
    createdAt: '',
    updatedAt: '',
    owners: [],
    ...overrides,
  }) as Account;

const SlotsHarness = ({
  type,
  accounts,
}: {
  type: TransactionType;
  accounts: Account[];
}) => {
  const form = useAppForm({
    defaultValues: { ...buildDefaultValues(null), type },
  });

  return (
    <TransactionAccountSlots
      form={form as unknown as TransactionFormInstance}
      accounts={accounts}
      accountsStatus="success"
      refetchAccounts={() => {}}
    />
  );
};

/** Follows a "Create one in Accounts" link; returns the account type Accounts is asked to create. */
const followCreateLink = async (
  link: HTMLElement,
  router: Awaited<ReturnType<typeof renderWithRouter>>['router']
) => {
  await userEvent.setup().click(link);
  await waitFor(() =>
    expect(currentLocation(router).pathname).toBe('/accounts')
  );
  return currentLocation(router).state.createAccount?.type;
};

describe('TransactionAccountSlots empty state', () => {
  it('shows a recoverable empty state for a required expense account slot', async () => {
    const { router } = await renderWithRouter(
      <SlotsHarness type="expense" accounts={[]} />
    );

    expect(screen.getByTestId('account-slot-empty-state')).toBeInTheDocument();
    expect(screen.getByText('Account')).toBeInTheDocument();
    expect(
      await followCreateLink(
        screen.getByRole('link', { name: /create one in accounts/i }),
        router
      )
    ).toBe('credit_card');
  });

  it.each([
    { slot: 0, type: 'chequing' },
    { slot: 1, type: 'credit_card' },
  ])(
    'settlement slot $slot asks Accounts for a $type account',
    async ({ slot, type }) => {
      const { router } = await renderWithRouter(
        <SlotsHarness type="settlement" accounts={[]} />
      );

      expect(screen.getAllByTestId('account-slot-empty-state')).toHaveLength(2);
      expect(screen.getByText('Source')).toBeInTheDocument();
      expect(screen.getByText('Destination')).toBeInTheDocument();

      const link = screen.getAllByRole('link', {
        name: /create one in accounts/i,
      })[slot];
      expect(link).toHaveAttribute('href', '/accounts');
      expect(await followCreateLink(link, router)).toBe(type);
    }
  );

  it('shows an empty destination when contribution has no investment account', async () => {
    const { router } = await renderWithRouter(
      <SlotsHarness
        type="contribution"
        accounts={[
          account({ id: 'cheq-1', name: 'Chequing', type: 'chequing' }),
        ]}
      />
    );

    expect(screen.getAllByTestId('account-slot-empty-state')).toHaveLength(1);
    expect(screen.getByText('Destination')).toBeInTheDocument();
    expect(screen.getByText('Source')).toBeInTheDocument();
    expect(document.getElementById('tx-accountId')).toBeInTheDocument();
    expect(document.getElementById('tx-counterpartAccountId')).toBeNull();
    expect(
      await followCreateLink(
        screen.getByRole('link', { name: /create one in accounts/i }),
        router
      )
    ).toBe('investment');
  });
});
