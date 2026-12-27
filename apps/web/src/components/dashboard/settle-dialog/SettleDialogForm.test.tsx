import '@/test/mockTanstackRouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Dialog, DialogContent } from '@ploutizo/ui/components/dialog';
import { toast } from '@ploutizo/ui/components/sonner-api';
import type { DatePickerProps } from '@ploutizo/ui/components/date-picker';
import { fakeListApi, fetchFakeList } from '@/test/fakeListApi';
import { mockAccount, mockSettlementAccount } from '@/test/overlayFixtures';
import type * as QueryClientModule from '@/lib/queryClient';
import { SettleDialogForm } from './SettleDialogForm';

const api = vi.hoisted(() => ({
  send: vi.fn<(path: string, init: { body: string }) => Promise<void>>(),
  /** Lists answer once this settles, so a test can keep them loading. */
  hold: Promise.resolve(),
}));

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: async (path: string) => {
    await api.hold;
    return fetchFakeList(path);
  },
  apiSend: api.send,
}));

// The calendar won't stay open over a dialog in jsdom. Choosing the chosen day
// again clears the date, which is all this needs.
vi.mock('@ploutizo/ui/components/date-picker', () => ({
  DatePicker: ({ id, onChange }: DatePickerProps) => (
    <button id={id} type="button" onClick={() => onChange('')} />
  ),
}));

const SAVE_FAILED = "Couldn't record the settlement. Try again.";

const MEMBER_ID = '123e4567-e89b-12d3-a456-426614174000';

/** A card with $50.00 owed by the member that the form opens on. */
const settlementAccount = () => {
  const account = mockSettlementAccount();
  account.members[0].member.id = MEMBER_ID;
  return account;
};

const renderForm = () => {
  const onClose = vi.fn();
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Dialog open>
        <DialogContent>
          <SettleDialogForm
            account={settlementAccount()}
            initialPayToward={MEMBER_ID}
            onClose={onClose}
          />
        </DialogContent>
      </Dialog>
    </QueryClientProvider>
  );
  return { user: userEvent.setup(), onClose };
};

type User = ReturnType<typeof renderForm>['user'];

const paidFrom = () => screen.getByRole('combobox', { name: 'Paid from' });
const settleButton = () => screen.getByRole('button', { name: /^Settle/ });

/** The field a control belongs to, with the message under it. */
const fieldOf = (control: HTMLElement) =>
  within(control.closest<HTMLElement>('[data-slot=field]')!);

const enterAmount = async (user: User, amount: string) => {
  await user.clear(screen.getByLabelText('Amount'));
  await user.type(screen.getByLabelText('Amount'), amount);
};

const waitForAccount = () =>
  waitFor(() => expect(paidFrom()).toHaveTextContent('Chequing'));

describe('SettleDialogForm', () => {
  beforeEach(() => {
    fakeListApi.failing.clear();
    fakeListApi.lists = { '/api/accounts': [mockAccount()] };
    api.send.mockReset().mockResolvedValue();
    api.hold = Promise.resolve();
    vi.spyOn(toast, 'error');
  });

  it('says accounts are loading, then chooses the first one', async () => {
    renderForm();

    expect(paidFrom()).toHaveTextContent('Loading accounts…');
    expect(paidFrom()).toBeDisabled();

    await waitForAccount();
    expect(paidFrom()).toBeEnabled();
  });

  it('refuses to settle when accounts failed, and settles once a retry loads them', async () => {
    fakeListApi.failing.add('/api/accounts');
    const { user, onClose } = renderForm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't load accounts"
    );
    await enterAmount(user, '12.50');
    await user.type(screen.getByLabelText('Notes'), 'Groceries');
    await user.click(settleButton());

    expect(api.send).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText(/Choose the account/)).not.toBeInTheDocument();

    fakeListApi.failing.clear();
    await user.click(
      screen.getByRole('button', { name: 'Try again to load accounts' })
    );

    await waitForAccount();
    expect(paidFrom()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Amount')).toHaveValue('12.50');
    expect(screen.getByLabelText('Notes')).toHaveValue('Groceries');

    await user.click(settleButton());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(JSON.parse(api.send.mock.calls[0][1].body)).toMatchObject({
      counterpartAccountId: 'acct-checking',
      notes: 'Groceries',
    });
  });

  it('refuses to settle while accounts load, without asking for one', async () => {
    let answer = () => {};
    api.hold = new Promise((resolve) => {
      answer = resolve;
    });
    const { user } = renderForm();
    await user.click(settleButton());

    expect(paidFrom()).toHaveTextContent('Loading accounts…');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    answer();
    await waitForAccount();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.send).not.toHaveBeenCalled();
  });

  it('says so when the household has no account to pay from', async () => {
    // The card being settled can't pay for itself.
    fakeListApi.lists['/api/accounts'] = [
      { ...mockAccount(), id: 'acct-1', type: 'credit_card' },
    ];
    const { user } = renderForm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No eligible account is available.'
    );
    expect(
      screen.getByRole('link', { name: 'Create one in Accounts' })
    ).toBeInTheDocument();

    await user.click(settleButton());

    expect(api.send).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('says once that a settlement failed, until the next try', async () => {
    api.send.mockRejectedValueOnce(new Error('offline'));
    const { user, onClose } = renderForm();
    await waitForAccount();
    await enterAmount(user, '12.50');
    await user.click(settleButton());

    const message = await screen.findByText(SAVE_FAILED);
    expect(message.closest('[aria-live=polite]')).not.toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Notes'), 'Groceries');
    await user.tab();
    expect(screen.getByText(SAVE_FAILED)).toBeInTheDocument();
    expect(screen.getByLabelText('Amount')).toHaveValue('12.50');

    await user.click(settleButton());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(SAVE_FAILED)).not.toBeInTheDocument();
  });

  it('asks for an amount under its own field', async () => {
    api.send.mockRejectedValueOnce(new Error('offline'));
    const { user } = renderForm();
    await waitForAccount();
    await user.click(settleButton());
    await screen.findByText(SAVE_FAILED);

    await user.clear(screen.getByLabelText('Amount'));
    await user.keyboard('{Enter}');

    const amount = screen.getByLabelText('Amount');
    expect(await fieldOf(amount).findByRole('alert')).toHaveTextContent(
      /^Enter an amount of at least \$0\.01\.$/
    );
    // What to fix replaces the save that failed before it.
    expect(screen.queryByText(SAVE_FAILED)).not.toBeInTheDocument();
    expect(api.send).toHaveBeenCalledTimes(1);

    await enterAmount(user, '5');
    await user.tab();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks for a date under its own field', async () => {
    const { user } = renderForm();
    await waitForAccount();
    await user.click(screen.getByLabelText('Date'));
    await user.click(settleButton());

    const date = screen.getByLabelText('Date');
    expect(await fieldOf(date).findByRole('alert')).toHaveTextContent(
      /^Choose a date\.$/
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(api.send).not.toHaveBeenCalled();
  });
});
