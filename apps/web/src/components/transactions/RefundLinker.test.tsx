import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TransactionRow } from '@ploutizo/validators';
import { renderWithRouter } from '@/test/testRouter';
import { fakeApi, holdApi } from '@/test/fakeApi';
import type { ApiAnswer } from '@/test/fakeApi';
import { mockTransactionRow } from '@/test/overlayFixtures';
import { TransactionForm } from './TransactionForm';

const api = {
  failing: false,
  found: [] as TransactionRow[],
  refund: mockTransactionRow(),
  /** The `search` of each request for purchases; null asks for recent ones. */
  searches: [] as (string | null)[],
};

const respond: ApiAnswer = ({ url }) => {
  if (url.pathname === '/api/transactions/tx-refund') {
    return { data: api.refund };
  }
  if (url.pathname !== '/api/transactions') return { data: [] };
  api.searches.push(url.searchParams.get('search'));
  if (api.failing) throw new Error('failed');
  return { data: api.found, total: api.found.length, page: 1, limit: 10 };
};

const openRefundOf = async () => {
  const user = userEvent.setup();
  const refund = {
    ...mockTransactionRow(),
    id: 'tx-refund',
    type: 'refund' as const,
  };
  api.refund = refund;
  await renderWithRouter(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TransactionForm transaction={refund} onClose={vi.fn()} />
    </QueryClientProvider>
  );
  const input = await screen.findByPlaceholderText('Search transactions…');
  await user.click(input);
  return { user, input };
};

const retryOption = () => screen.findByRole('option', { name: 'Try again' });

describe('RefundLinker', () => {
  beforeEach(() => {
    api.failing = false;
    api.found = [{ ...mockTransactionRow(), description: 'Blender' }];
    api.searches = [];
    fakeApi.answer = respond;
  });

  it('says a search failed, and runs the same search again', async () => {
    const { user, input } = await openRefundOf();
    await screen.findByRole('option', { name: /Blender/ });
    api.failing = true;
    await user.type(input, 'blen');

    const message = await screen.findByText("Couldn't search transactions");
    expect(message.closest('[role="status"]')).toBeInTheDocument();
    expect(screen.queryByText(/No .*transactions found/)).toBeNull();

    api.failing = false;
    await user.keyboard('{ArrowDown}');
    expect(await retryOption()).toHaveAttribute('data-highlighted');
    await user.keyboard('{Enter}');

    expect(
      await screen.findByRole('option', { name: /Blender/ })
    ).toBeVisible();
    expect(input).toHaveValue('blen');
    expect(input).toHaveFocus();
    expect(api.searches).toEqual([null, 'blen', 'blen']);
    expect(screen.queryByText(/Couldn't/)).toBeNull();
  });

  it('keeps the message and the option in place while it tries again', async () => {
    const { user, input } = await openRefundOf();
    api.failing = true;
    await user.type(input, 'blen');
    await screen.findByText("Couldn't search transactions");

    fakeApi.requests = [];
    const release = holdApi();
    await user.click(await retryOption());

    await waitFor(() => expect(fakeApi.requests).toHaveLength(1));
    expect(screen.getByText("Couldn't search transactions")).toBeVisible();
    expect(screen.getByRole('option', { name: /Try again$/ })).toBeVisible();
    expect(input).toHaveValue('blen');
    release();
    await waitFor(() => expect(api.searches).toEqual([null, 'blen', 'blen']));
  });

  it('says the recent purchases failed, and loads them again', async () => {
    api.failing = true;
    const { user } = await openRefundOf();

    expect(
      await screen.findByText("Couldn't load recent transactions")
    ).toBeVisible();
    expect(screen.queryByText(/No .*transactions found/)).toBeNull();

    api.failing = false;
    await user.click(await retryOption());

    expect(
      await screen.findByRole('option', { name: /Blender/ })
    ).toBeVisible();
  });

  it('says nothing was found only when the request worked', async () => {
    api.found = [];
    const { user, input } = await openRefundOf();
    expect(
      await screen.findByText('No recent expense transactions found.')
    ).toBeVisible();

    await user.type(input, 'blen');

    expect(
      await screen.findByText('No matching transactions found.')
    ).toBeVisible();
    expect(screen.queryByRole('option', { name: 'Try again' })).toBeNull();
  });
});
