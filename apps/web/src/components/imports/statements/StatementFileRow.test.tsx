import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImportCard } from '@ploutizo/validators';
import { openStatement } from '@/lib/data-access/imports';
import { StatementFileRow } from './StatementFileRow';

vi.mock('@/lib/data-access/imports', () => ({
  openStatement: vi.fn(),
  importCardsQueryOptions: { queryKey: ['imports', 'cards'] },
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

const send = vi.mocked(openStatement);
const onOpened = vi.fn();

const cards: ImportCard[] = [
  {
    id: 'visa',
    name: 'Joint Visa',
    institutionId: null,
    lastFour: null,
    upTo: null,
    openImports: [],
  },
];

const renderFile = (file: File, loaded: ImportCard[] | undefined = cards) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StatementFileRow
        file={file}
        cards={loaded}
        onOpened={onOpened}
        onRemove={vi.fn()}
      />
    </QueryClientProvider>
  );

const csv = (content = 'Date,Amount') =>
  new File([content], 'december.csv', { type: 'text/csv' });

beforeEach(() => {
  send.mockReset();
  onOpened.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a chosen statement file', () => {
  it('opens its import with nothing else to press', async () => {
    send.mockResolvedValue({ kind: 'opened', importId: 'new' });
    renderFile(csv());

    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('new'));
  });

  it('asks for the card, and sends the file to the one picked', async () => {
    send
      .mockResolvedValueOnce({ kind: 'card_needed', cardLastFours: [] })
      .mockResolvedValueOnce({ kind: 'opened', importId: 'new' });
    renderFile(csv());

    await userEvent.click(
      await screen.findByRole('combobox', {
        name: 'Which card is december.csv for?',
      })
    );
    await userEvent.click(
      await screen.findByRole('option', { name: 'Joint Visa' })
    );

    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('new'));
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ accountId: 'visa' })
    );
  });

  it('sends the same import again by itself when the connection drops', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    send
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ kind: 'opened', importId: 'new' });
    renderFile(csv());

    expect(
      await screen.findByText('The connection dropped. Trying again by itself.')
    ).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(1000));

    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('new'));
    const [first, second] = send.mock.calls;
    expect(second[0].importId).toBe(first[0].importId);
  });

  it('goes back to plain uploading once an answer has arrived', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    send
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ kind: 'card_needed', cardLastFours: [] });
    renderFile(csv());
    await screen.findByText('The connection dropped. Trying again by itself.');
    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(await screen.findByText('No card number in it')).toBeVisible();
    expect(screen.queryByText(/connection dropped/)).not.toBeInTheDocument();
  });

  it('links to the import already open on its card', async () => {
    send.mockResolvedValue({
      kind: 'card_busy',
      importId: 'open',
      cardName: 'Joint Visa',
    });
    renderFile(csv());

    expect(
      await screen.findByText(/Joint Visa already has an import open/)
    ).toBeVisible();
    expect(screen.getByText('Review')).toBeVisible();
    expect(onOpened).not.toHaveBeenCalled();
  });

  it('offers to try again when the server fails', async () => {
    send
      .mockRejectedValueOnce({ error: { code: 'INTERNAL' }, status: 500 })
      .mockResolvedValueOnce({ kind: 'opened', importId: 'new' });
    renderFile(csv());

    await userEvent.click(
      await screen.findByRole('button', { name: 'Try again' })
    );

    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('new'));
  });

  it.each([
    ['empty', csv(' '), /nothing in this file/],
    ['a PDF', new File(['%PDF'], 'december.pdf'), /This is a PDF/],
    ['a photo', new File(['x'], 'december.png'), /isn't a CSV/],
    ['too big', csv('a'.repeat(512 * 1024 + 1)), /512 KB or 1,000 lines/],
  ])(
    'says so when the file is %s, without sending it',
    async (_, file, text) => {
      renderFile(file);

      expect(await screen.findByRole('alert')).toHaveTextContent(text);
      expect(send).not.toHaveBeenCalled();
    }
  );
});
