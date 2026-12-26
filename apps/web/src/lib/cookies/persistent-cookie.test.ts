import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useCookie } from './persistent-cookie';

it('picks up a value another tab wrote once this tab gets focus', () => {
  document.cookie = 'rows=25';
  const { result } = renderHook(() => useCookie('rows'));
  expect(result.current).toBe('25');

  document.cookie = 'rows=50';
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });

  expect(result.current).toBe('50');
});
