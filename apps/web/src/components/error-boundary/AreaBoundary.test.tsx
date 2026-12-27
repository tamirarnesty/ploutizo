import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AreaBoundary } from './AreaBoundary';

const retry = () =>
  userEvent.click(screen.getByRole('button', { name: 'Try again' }));

describe('AreaBoundary', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws the area again when its reset key changes', () => {
    const Total = ({ cents }: { cents: number | null }) => {
      if (cents === null) throw new Error('No total');
      return <p>{cents}</p>;
    };
    const page = (cents: number | null) => (
      <AreaBoundary label="the total" resetKey={cents}>
        <Total cents={cents} />
      </AreaBoundary>
    );
    const { rerender } = render(page(null));
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't show the total"
    );

    rerender(page(500));

    expect(screen.getByText('500')).toBeInTheDocument();
  });

  it('asks again for a failed request when retried', async () => {
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('Request failed'))
      .mockResolvedValue('Ada');
    const Name = () => {
      const { data, error } = useQuery({ queryKey: ['name'], queryFn });
      if (error) throw error;
      return <p>{data ?? 'Loading'}</p>;
    };
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <AreaBoundary label="the name">
          <Name />
        </AreaBoundary>
      </QueryClientProvider>
    );
    await screen.findByRole('alert');

    await retry();

    expect(await screen.findByText('Ada')).toBeInTheDocument();
  });
});
