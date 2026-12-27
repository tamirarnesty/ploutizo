import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetRouterMocks } from '@/test/mockTanstackRouter';
import { NotFound } from '@/components/not-found/NotFound';
import { ErrorBoundary } from './ErrorBoundary';

beforeEach(() => {
  resetRouterMocks();
});

describe.each([
  {
    page: 'the full-screen error',
    element: <ErrorBoundary error={new Error('boom')} reset={() => {}} />,
    heading: 'Something went wrong',
    text: "Ploutizo couldn't open this page. Try again, or go to the dashboard.",
    tryAgain: 1,
  },
  {
    page: 'the not-found page',
    element: <NotFound />,
    heading: 'Page not found',
    text: 'Check the address, or go to the dashboard.',
    tryAgain: 0,
  },
])('$page', ({ element, heading, text, tryAgain }) => {
  it('says what happened and what to do, without codes or paths', () => {
    const { container } = render(element);

    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/0x|STATUS|~\//);
    expect(screen.queryAllByRole('button', { name: 'Try again' })).toHaveLength(
      tryAgain
    );
    expect(screen.getByText('Go to Dashboard')).toHaveAttribute(
      'href',
      '/dashboard'
    );
  });

  it('hides the drawn letters from screen readers', () => {
    render(element);

    expect(screen.getByText(/█/)).toHaveAttribute('aria-hidden', 'true');
  });
});
