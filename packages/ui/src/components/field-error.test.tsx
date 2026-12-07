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

  it('shows a message from an issue object among unknown entries', () => {
    render(
      <FieldError
        errors={[{ message: 'x' }, { code: 'no-message' }, 42, undefined]}
      />
    );
    expect(screen.getByRole('alert').textContent).toBe('x');
  });

  it('shows distinct messages as list items in first-seen order', () => {
    render(<FieldError errors={['b', 'a', 'b']} />);
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent)
    ).toEqual(['b', 'a']);
  });

  it('shows distinct issue-object messages as list items in first-seen order', () => {
    render(<FieldError errors={[{ message: 'a' }, { message: 'b' }]} />);
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent)
    ).toEqual(['a', 'b']);
  });

  it('shows no error when no entry carries a non-empty message', () => {
    render(<FieldError errors={[undefined, null, '', { message: '' }, 123]} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
