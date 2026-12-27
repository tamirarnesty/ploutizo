import '@/test/mockTanstackRouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TransactionRow } from '@ploutizo/validators';
import { DEFAULT_SUBMIT_ERROR_MESSAGE } from '@/lib/forms/useEntityForm';
import { mockAccount, mockTransactionRow } from '@/test/overlayFixtures';
import { fakeListApi } from '@/test/fakeListApi';
import type * as QueryClientModule from '@/lib/queryClient';
import { TransactionForm } from './TransactionForm';

const ACCOUNT_ID = '123e4567-e89b-12d3-a456-426614174000';
const CATEGORY_ID = '123e4567-e89b-12d3-a456-426614174001';
const MEMBER_ID = '123e4567-e89b-12d3-a456-426614174002';

const { apiSend, toast } = vi.hoisted(() => ({
  apiSend: vi.fn<(path: string, options: RequestInit) => Promise<void>>(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: (await import('@/test/fakeListApi')).fetchFakeList,
  apiSend,
}));
vi.mock('@ploutizo/ui/components/sonner-api', () => ({ toast }));

const transaction: TransactionRow = {
  ...mockTransactionRow(),
  amount: 500,
  accountId: ACCOUNT_ID,
  categoryId: CATEGORY_ID,
  assignees: [
    {
      transactionId: 'tx-1',
      memberId: MEMBER_ID,
      amountCents: 500,
      percentage: 100,
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      imageUrl: null,
    },
  ],
};

const renderForm = (editing: TransactionRow | null) => {
  const onClose = vi.fn();
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TransactionForm transaction={editing} onClose={onClose} />
    </QueryClientProvider>
  );
  return { onClose };
};

const expectOneMessageBesideSave = async (save: HTMLElement, text: string) => {
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(text);
  expect(save.closest('[data-slot=sheet-footer]')).toContainElement(alert);
  expect(toast.error).not.toHaveBeenCalled();
};

const confirmDelete = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Delete transaction' }));
  const dialog = await screen.findByRole('alertdialog');
  await user.click(
    within(dialog).getByRole('button', { name: 'Delete transaction' })
  );
};

describe('TransactionForm when a request fails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiSend.mockReset();
    fakeListApi.failing.clear();
    fakeListApi.lists = {
      '/api/accounts': [{ ...mockAccount(), id: ACCOUNT_ID }],
      '/api/categories': [{ id: CATEGORY_ID, name: 'Dining' }],
      '/api/households/members': [
        {
          id: MEMBER_ID,
          email: 'ada@example.com',
          firstName: 'Ada',
          lastName: 'Lovelace',
          imageUrl: null,
        },
      ],
      '/api/transactions/tx-1': transaction,
    };
  });

  it('says once that a new transaction was not saved, and keeps it', async () => {
    const user = userEvent.setup();
    apiSend.mockRejectedValue(new Error('offline'));
    const { onClose } = renderForm(null);

    await user.type(await screen.findByLabelText('Description'), 'Lunch');
    await user.type(screen.getByLabelText('Amount'), '12.50');
    await user.click(screen.getByRole('combobox', { name: 'Account' }));
    await user.click(await screen.findByRole('option', { name: /Chequing/ }));
    await user.click(screen.getByRole('combobox', { name: 'Category' }));
    await user.click(await screen.findByRole('option', { name: 'Dining' }));
    const save = screen.getByRole('button', { name: 'Add transaction' });
    await user.click(save);

    await expectOneMessageBesideSave(save, DEFAULT_SUBMIT_ERROR_MESSAGE);
    expect(apiSend).toHaveBeenCalledExactlyOnceWith(
      '/api/transactions',
      expect.objectContaining({ method: 'POST' })
    );
    expect(screen.getByLabelText('Description')).toHaveValue('Lunch');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says a change was not saved, and clears it when the next save starts', async () => {
    const user = userEvent.setup();
    apiSend.mockRejectedValueOnce(new Error('offline'));
    const { onClose } = renderForm(transaction);

    await user.type(await screen.findByLabelText('Description'), ' beans');
    const save = screen.getByRole('button', { name: 'Save changes' });
    await user.click(save);

    await expectOneMessageBesideSave(save, DEFAULT_SUBMIT_ERROR_MESSAGE);
    expect(screen.getByLabelText('Description')).toHaveValue('Coffee beans');

    let finishSave = () => {};
    apiSend.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSave = resolve;
      })
    );
    await user.click(save);
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    finishSave();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it('says a delete failed, and clears it when the next delete starts', async () => {
    const user = userEvent.setup();
    apiSend.mockRejectedValueOnce(new Error('offline'));
    const { onClose } = renderForm(transaction);

    await screen.findByLabelText('Description');
    await confirmDelete(user);

    await expectOneMessageBesideSave(
      screen.getByRole('button', { name: 'Save changes' }),
      "Couldn't delete this transaction. Try again."
    );
    expect(onClose).not.toHaveBeenCalled();

    apiSend.mockResolvedValueOnce();
    await confirmDelete(user);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
