import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ImportCardList } from './ImportCardList';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

describe('an open import on its card', () => {
  it.each([
    [1, 35, '1 needs attention, 35 ready to add'],
    [4, 0, '4 need attention, 0 ready to add'],
    [0, 6, '6 ready to add'],
    [0, 0, 'All lines matched'],
  ])('counts %i and %i as "%s"', (needsAttentionCount, readyCount, summary) => {
    render(
      <ImportCardList
        cards={[
          {
            id: 'visa',
            name: 'Joint Visa',
            institutionId: null,
            lastFour: null,
            upTo: null,
            openImports: [
              { id: 'import', dates: null, needsAttentionCount, readyCount },
            ],
          },
        ]}
      />
    );

    expect(screen.getByText(summary)).toBeVisible();
  });
});
