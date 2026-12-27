import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { TooltipProvider } from '@ploutizo/ui/components/tooltip';
import { readCookie, writeCookie } from '@/lib/cookies/persistent-cookie';
import {
  TRANSACTION_COLUMN_ORDER_COOKIE,
  TRANSACTION_COLUMN_WIDTHS_COOKIE,
} from '@/lib/prefs/transactionColumnLayout';
import { ResetTransactionColumnsButton } from './ResetTransactionColumnsButton';

describe('ResetTransactionColumnsButton', () => {
  beforeEach(() => {
    writeCookie(TRANSACTION_COLUMN_ORDER_COOKIE, '');
    writeCookie(TRANSACTION_COLUMN_WIDTHS_COOKIE, '');
  });

  it('stays hidden when the table is still on the default layout', () => {
    render(
      <TooltipProvider delay={0}>
        <ResetTransactionColumnsButton />
      </TooltipProvider>
    );
    expect(
      screen.queryByRole('button', { name: 'Reset columns' })
    ).not.toBeInTheDocument();
  });

  it('clears a customized sequence and widths', async () => {
    const user = userEvent.setup();
    writeCookie(TRANSACTION_COLUMN_ORDER_COOKIE, 'amount~date');
    writeCookie(TRANSACTION_COLUMN_WIDTHS_COOKIE, 'date:180');
    render(
      <TooltipProvider delay={0}>
        <ResetTransactionColumnsButton />
      </TooltipProvider>
    );

    await user.click(screen.getByRole('button', { name: 'Reset columns' }));

    expect(
      screen.queryByRole('button', { name: 'Reset columns' })
    ).not.toBeInTheDocument();
    expect(readCookie(TRANSACTION_COLUMN_ORDER_COOKIE)).toBe('');
    expect(readCookie(TRANSACTION_COLUMN_WIDTHS_COOKIE)).toBe('');
  });
});
