import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useCollapsibleNavItem } from './useCollapsibleNavItem';

describe('useCollapsibleNavItem', () => {
  it('mounts open when active and closed when inactive', () => {
    const active = renderHook(() => useCollapsibleNavItem(true));
    expect(active.result.current.open).toBe(true);

    const inactive = renderHook(() => useCollapsibleNavItem(false));
    expect(inactive.result.current.open).toBe(false);
  });

  it('opens when isActive flips false to true and closes when it flips true to false', () => {
    const { result, rerender } = renderHook(
      ({ isActive }) => useCollapsibleNavItem(isActive),
      { initialProps: { isActive: false } }
    );

    expect(result.current.open).toBe(false);

    rerender({ isActive: true });
    expect(result.current.open).toBe(true);

    rerender({ isActive: false });
    expect(result.current.open).toBe(false);
  });

  it('holds a manual toggle while active until isActive flips', () => {
    const { result, rerender } = renderHook(
      ({ isActive }) => useCollapsibleNavItem(isActive),
      { initialProps: { isActive: true } }
    );

    act(() => result.current.setOpen(false));
    expect(result.current.open).toBe(false);

    rerender({ isActive: true });
    expect(result.current.open).toBe(false);

    rerender({ isActive: false });
    expect(result.current.open).toBe(false);

    rerender({ isActive: true });
    expect(result.current.open).toBe(true);
  });

  it('holds a manual open while inactive until isActive flips', () => {
    const { result, rerender } = renderHook(
      ({ isActive }) => useCollapsibleNavItem(isActive),
      { initialProps: { isActive: false } }
    );

    act(() => result.current.setOpen(true));
    expect(result.current.open).toBe(true);

    rerender({ isActive: false });
    expect(result.current.open).toBe(true);

    rerender({ isActive: true });
    expect(result.current.open).toBe(true);

    rerender({ isActive: false });
    expect(result.current.open).toBe(false);
  });

  it('keeps two instances independent', () => {
    const first = renderHook(
      ({ isActive }) => useCollapsibleNavItem(isActive),
      { initialProps: { isActive: true } }
    );
    const second = renderHook(
      ({ isActive }) => useCollapsibleNavItem(isActive),
      { initialProps: { isActive: false } }
    );

    act(() => second.result.current.setOpen(true));
    expect(first.result.current.open).toBe(true);
    expect(second.result.current.open).toBe(true);

    first.rerender({ isActive: false });
    expect(first.result.current.open).toBe(false);
    expect(second.result.current.open).toBe(true);

    act(() => first.result.current.setOpen(true));
    act(() => second.result.current.setOpen(false));
    expect(first.result.current.open).toBe(true);
    expect(second.result.current.open).toBe(false);
  });
});
