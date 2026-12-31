import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { currentLocation, renderWithRouter } from '@/test/testRouter';
import { Accounts } from './Accounts';
import type { ReactNode } from 'react';

vi.mock('@/lib/data-access/accounts', () => ({
  useGetAccounts: () => ({ data: [], isLoading: false }),
}));

vi.mock('./AccountsTable', () => ({
  AccountsTable: () => <div>Accounts table</div>,
}));

vi.mock('./AccountSheet', () => ({
  AccountSheet: ({
    open,
    account,
    defaultType,
    trigger,
  }: {
    open: boolean;
    account: { id: string } | null;
    defaultType?: string;
    trigger?: ReactNode;
  }) => (
    <div>
      {trigger}
      <span data-testid="sheet-open">{open ? 'open' : 'closed'}</span>
      <span data-testid="sheet-mode">{account?.id ?? 'create'}</span>
      <span data-testid="sheet-default-type">{defaultType ?? ''}</span>
    </div>
  ),
}));

const openAccounts = (state?: Record<string, unknown>) =>
  renderWithRouter(<Accounts />, { at: '/accounts', state });

describe('Accounts router-state create handoff', () => {
  it('stays closed when there is no create intent', async () => {
    const { router } = await openAccounts();

    expect(screen.getByTestId('sheet-open')).toHaveTextContent('closed');
    expect(screen.getByTestId('sheet-default-type')).toHaveTextContent('');
    expect(currentLocation(router).pathname).toBe('/accounts');
  });

  it('opens create with the requested type and clears it from history', async () => {
    const { router } = await openAccounts({
      createAccount: { type: 'credit_card' },
    });

    await waitFor(() => {
      expect(screen.getByTestId('sheet-open')).toHaveTextContent('open');
    });
    expect(screen.getByTestId('sheet-mode')).toHaveTextContent('create');
    expect(screen.getByTestId('sheet-default-type')).toHaveTextContent(
      'credit_card'
    );
    // Back or a reload must not open the sheet again.
    await waitFor(() =>
      expect(currentLocation(router).state.createAccount).toBeUndefined()
    );
    expect(currentLocation(router).pathname).toBe('/accounts');
    expect(router.history.length).toBe(1);
  });

  it('keeps the create sheet open once the intent is cleared', async () => {
    const { router } = await openAccounts({
      createAccount: { type: 'investment' },
    });

    await waitFor(() =>
      expect(currentLocation(router).state.createAccount).toBeUndefined()
    );

    expect(screen.getByTestId('sheet-open')).toHaveTextContent('open');
    expect(screen.getByTestId('sheet-default-type')).toHaveTextContent(
      'investment'
    );
  });

  it('does not open from a create intent naming no account type it knows', async () => {
    const { router } = await openAccounts({
      createAccount: { type: 'other' },
    });

    expect(screen.getByTestId('sheet-open')).toHaveTextContent('closed');
    expect(currentLocation(router).state.createAccount).toEqual({
      type: 'other',
    });
  });
});
