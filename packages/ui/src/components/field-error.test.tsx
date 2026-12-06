/** @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FieldError } from '@/components/field';

describe('FieldError', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows one unique message as plain text', () => {
    render(<FieldError errors={['a', { message: 'a' }, 'a']} />);
    expect(screen.getByRole('alert').textContent).toBe('a');
  });

  it('shows distinct messages as list items in first-seen order', () => {
    render(<FieldError errors={['b', 'a', 'b']} />);
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent)
    ).toEqual(['b', 'a']);
  });

  it('shows no error when no entry carries a non-empty message', () => {
    render(<FieldError errors={[undefined, null, '', { message: '' }, 123]} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
