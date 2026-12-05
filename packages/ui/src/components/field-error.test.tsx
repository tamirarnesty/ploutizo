/** @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FieldError } from '@/components/field';

describe('FieldError', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders a single plain string error without a list', () => {
    render(<FieldError errors={['Amount is required.']} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Amount is required.');
    expect(alert.querySelector('ul')).toBeNull();
  });

  it('extracts message from issue objects and deduplicates mixed shapes', () => {
    const errors: readonly unknown[] = [
      'Must be positive.',
      { message: 'Must be positive.' },
      { message: 'At least 1 cent.' },
      undefined,
      null,
      42,
      { code: 'missing-message' },
    ];
    render(<FieldError errors={errors} />);
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['Must be positive.', 'At least 1 cent.']);
  });

  it('renders nothing when no entry carries a non-empty message', () => {
    const { container } = render(
      <FieldError errors={[undefined, null, '', { message: '' }, 123]} />
    );
    expect(container.firstChild).toBeNull();
  });
});
