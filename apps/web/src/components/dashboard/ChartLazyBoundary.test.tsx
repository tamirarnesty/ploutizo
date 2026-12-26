import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChartLazyBoundary } from './ChartLazyBoundary';

describe('ChartLazyBoundary', () => {
  it('renders the chart after a failed load is retried', async () => {
    const user = userEvent.setup();
    let loadAttempts = 0;
    const load = vi.fn(() => {
      loadAttempts += 1;
      if (loadAttempts === 1) {
        return Promise.reject(new Error('chunk failed'));
      }
      return Promise.resolve({
        default: () => <span>Chart loaded</span>,
      });
    });

    render(
      <ChartLazyBoundary label="test chart" load={load}>
        {(Chart) => <Chart />}
      </ChartLazyBoundary>
    );

    await waitFor(() => {
      expect(screen.getByText(/Couldn't load test chart/)).toBeInTheDocument();
    });
    expect(load).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => {
      expect(screen.getByText('Chart loaded')).toBeInTheDocument();
    });
    expect(load).toHaveBeenCalledTimes(2);
  });
});
