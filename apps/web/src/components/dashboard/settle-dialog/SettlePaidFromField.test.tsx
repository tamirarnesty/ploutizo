import '@/test/mockTanstackRouter';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { mockAccount } from '@/test/overlayFixtures';
import { SettlePaidFromField } from './SettlePaidFromField';

it('asks for an account once there is one to choose', () => {
  const errors = [{ message: 'Choose the account you paid from.' }];
  const field = (status: 'pending' | 'success') => (
    <SettlePaidFromField
      sourceAccountOptions={status === 'success' ? [mockAccount()] : []}
      accountsStatus={status}
      refetchAccounts={vi.fn()}
      value=""
      errors={errors}
      onValueChange={vi.fn()}
    />
  );

  const { rerender } = render(field('pending'));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();

  rerender(field('success'));
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Choose the account you paid from.'
  );
});
