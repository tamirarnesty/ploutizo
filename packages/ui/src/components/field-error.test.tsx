/** @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FieldError } from '@/components/field';

describe('FieldError', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows a single plain string error', () => {
    render(<FieldError errors={['Amount is required.']} />);
    expect(screen.getByRole('alert').textContent).toBe('Amount is required.');
  });

  it('shows messages from mixed string and issue-object entries', () => {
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
    const text = screen.getByRole('alert').textContent;
    expect(text).toContain('Must be positive.');
    expect(text).toContain('At least 1 cent.');
    expect(text).not.toContain('missing-message');
    expect(text).not.toContain('42');
  });

  it('shows no error when no entry carries a non-empty message', () => {
    render(<FieldError errors={[undefined, null, '', { message: '' }, 123]} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
