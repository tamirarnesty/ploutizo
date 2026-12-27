import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '@ploutizo/ui/components/sonner';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { TooltipProvider } from '@ploutizo/ui/components/tooltip';
import { resetRouterMocks } from '@/test/mockTanstackRouter';
import { mockTransactionRow } from '@/test/overlayFixtures';
import { getQueryClient } from '@/lib/queryClient';
import type * as QueryClientModule from '@/lib/queryClient';
import { Transactions } from './Transactions';

const server = vi.hoisted(() => ({
  deleted: new Set<string>(),
  failing: new Set<string>(),
  calls: [] as string[],
  answer: () => Promise.resolve(),
}));

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: (path: string) => {
    if (!path.startsWith('/api/transactions')) {
      return Promise.resolve({ data: [] });
    }
    const data = ['Coffee', 'Lunch']
      .map((description) => ({
        ...mockTransactionRow(),
        id: `tx-${description}`,
        description,
      }))
      .filter((row) => !server.deleted.has(row.id));
    return Promise.resolve({ data, total: data.length, page: 1, limit: 25 });
  },
  apiSend: async (path: string, options: { method: string }) => {
    server.calls.push(`${options.method} ${path}`);
    await server.answer();
    if (server.failing.has(options.method)) throw new Error('made-up failure');
    const id = path.split('/')[3];
    if (options.method === 'DELETE') server.deleted.add(id);
    else server.deleted.delete(id);
  },
}));

const renderPage = () =>
  render(
    <QueryClientProvider client={getQueryClient()}>
      <TooltipProvider>
        <Transactions />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );

const user = userEvent.setup();

const openDeleteDialog = async (description: string) => {
  const row = (await screen.findByText(description)).closest('tr')!;
  await user.click(
    within(row).getByRole('button', { name: 'Transaction actions' })
  );
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
  return screen.findByRole('alertdialog');
};

const deleteFromTable = async (description: string) => {
  const dialog = await openDeleteDialog(description);
  await user.click(
    within(dialog).getByRole('button', { name: 'Delete transaction' })
  );
};

const DELETE_FAILED = "Couldn't delete this transaction. Try again.";
const RESTORE_FAILED = "Couldn't restore the transaction.";

describe('Deleting from the transactions table', () => {
  beforeEach(() => {
    resetRouterMocks();
    getQueryClient().clear();
    server.deleted.clear();
    server.failing.clear();
    server.calls = [];
    server.answer = () => Promise.resolve();
  });
  afterEach(() => {
    toast.dismiss();
  });

  it('says so and brings the row back when the delete fails', async () => {
    let answer!: () => void;
    server.answer = () => new Promise((resolve) => (answer = resolve));
    server.failing.add('DELETE');
    renderPage();

    await deleteFromTable('Coffee');
    await waitFor(() => {
      expect(screen.queryByText('Coffee')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Transaction deleted')).not.toBeInTheDocument();

    answer();
    expect(await screen.findByText(DELETE_FAILED)).toBeInTheDocument();
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    expect(screen.queryByText('Transaction deleted')).not.toBeInTheDocument();
  });

  it('says it was deleted once the server agrees, and Undo restores it', async () => {
    renderPage();

    await deleteFromTable('Coffee');
    expect(await screen.findByText('Transaction deleted')).toBeInTheDocument();
    expect(screen.queryByText('Coffee')).not.toBeInTheDocument();

    await user.dblClick(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    expect(server.calls).toEqual([
      'DELETE /api/transactions/tx-Coffee',
      'PATCH /api/transactions/tx-Coffee/restore',
    ]);
  });

  it('says so when an undo fails, and trying again restores it', async () => {
    server.failing.add('PATCH');
    renderPage();
    await deleteFromTable('Coffee');
    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    expect(await screen.findByText(RESTORE_FAILED)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(server.calls).toHaveLength(3));
    expect(screen.getAllByText(RESTORE_FAILED)).toHaveLength(1);

    server.failing.clear();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(RESTORE_FAILED)).not.toBeInTheDocument();
    });
  });

  it('still says so when the page was left before the delete failed', async () => {
    let answer!: () => void;
    server.answer = () => new Promise((resolve) => (answer = resolve));
    server.failing.add('DELETE');
    const page = renderPage();
    await deleteFromTable('Coffee');
    await waitFor(() => expect(server.calls).toHaveLength(1));

    page.rerender(<Toaster />);
    answer();
    expect(await screen.findByText(DELETE_FAILED)).toBeInTheDocument();
  });

  it('offers the undo in the dialog instead of saying there is none', async () => {
    renderPage();
    const dialog = await openDeleteDialog('Coffee');
    expect(dialog).not.toHaveTextContent(/cannot be undone|permanently/);
    expect(dialog).toHaveTextContent(/undo/);
  });
});
