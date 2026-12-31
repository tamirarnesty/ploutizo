import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { currentLocation, renderWithRouter } from '@/test/testRouter';
import { AccountSlotEmptyState } from './AccountSlotEmptyState';

describe('AccountSlotEmptyState', () => {
  it('explains the gap and hands off to Accounts asking for the missing type', async () => {
    const user = userEvent.setup();
    const { router } = await renderWithRouter(
      <AccountSlotEmptyState label="Source" createAccountType="chequing" />,
      { at: '/transactions' }
    );

    expect(screen.getByText('Source')).toBeInTheDocument();
    expect(
      screen.getByText(/no eligible account is available/i)
    ).toBeInTheDocument();

    const link = screen.getByRole('link', { name: /create one in accounts/i });
    expect(link).toHaveAttribute('href', '/accounts');

    await user.click(link);

    await waitFor(() =>
      expect(currentLocation(router)).toMatchObject({
        pathname: '/accounts',
        search: {},
        state: { createAccount: { type: 'chequing' } },
      })
    );
  });
});
