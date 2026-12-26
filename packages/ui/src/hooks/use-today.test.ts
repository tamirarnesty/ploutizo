/** @vitest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToday } from './use-today';

describe('useToday', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 9, 23, 59, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns local midnight of the current day', () => {
    const { result } = renderHook(() => useToday());
    expect(result.current).toEqual(new Date(2026, 10, 9));
  });

  it('keeps a stable reference within a day', () => {
    const { result, rerender } = renderHook(() => useToday());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it('rolls over at local midnight', () => {
    const { result } = renderHook(() => useToday());
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    expect(result.current).toEqual(new Date(2026, 10, 10));
  });

  it('hydrates on the server’s day, then follows the browser’s clock', () => {
    const days: number[] = [];
    const Day = () => {
      const day = useToday('2026-11-10').getDate();
      days.push(day);
      return day;
    };
    const container = document.createElement('div');
    container.innerHTML = renderToString(createElement(Day));
    expect(container.textContent).toBe('10');
    days.length = 0;
    const onRecoverableError = vi.fn();

    act(() => {
      hydrateRoot(container, createElement(Day), { onRecoverableError });
    });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(days[0]).toBe(10);
    expect(container.textContent).toBe('9');
  });

  it('re-checks when the tab becomes visible again', () => {
    const { result } = renderHook(() => useToday());
    vi.setSystemTime(new Date(2026, 10, 12, 8, 0, 0));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toEqual(new Date(2026, 10, 12));
  });
});
