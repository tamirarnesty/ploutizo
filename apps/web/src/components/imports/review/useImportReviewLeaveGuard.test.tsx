import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRouterMocks, routerMocks } from '@/test/mockTanstackRouter';
import { useImportReviewLeaveGuard } from './useImportReviewLeaveGuard';

const setVisibility = (state: string) => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('useImportReviewLeaveGuard', () => {
  beforeEach(() => {
    resetRouterMocks();
    routerMocks.useBlocker.mockImplementation(() => undefined);
  });

  it('never blocks in-app navigation because pending edits are durable', () => {
    const flush = vi.fn(() => Promise.resolve(true));

    renderHook(() =>
      useImportReviewLeaveGuard({ hasUnsavedWork: true, durable: true, flush })
    );

    expect(routerMocks.useBlocker).not.toHaveBeenCalled();
  });

  it('best-effort flushes on tab hide when unsaved work remains', () => {
    const flush = vi.fn(() => Promise.resolve(true));

    renderHook(() =>
      useImportReviewLeaveGuard({ hasUnsavedWork: true, durable: true, flush })
    );

    setVisibility('hidden');
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it('does not flush on tab hide when there is no unsaved work', () => {
    const flush = vi.fn(() => Promise.resolve(true));

    renderHook(() =>
      useImportReviewLeaveGuard({ hasUnsavedWork: false, durable: true, flush })
    );

    setVisibility('hidden');
    expect(flush).not.toHaveBeenCalled();
  });

  it('warns on tab close only when edits are not durable', () => {
    const flush = vi.fn(() => Promise.resolve(true));

    renderHook(() =>
      useImportReviewLeaveGuard({
        hasUnsavedWork: true,
        durable: false,
        flush,
      })
    );

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('does not warn on tab close when edits are durable', () => {
    const flush = vi.fn(() => Promise.resolve(true));

    renderHook(() =>
      useImportReviewLeaveGuard({
        hasUnsavedWork: true,
        durable: true,
        flush,
      })
    );

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('does not flush while the tab stays visible', () => {
    const flush = vi.fn(() => Promise.resolve(true));

    renderHook(() =>
      useImportReviewLeaveGuard({ hasUnsavedWork: true, durable: true, flush })
    );

    setVisibility('visible');
    expect(flush).not.toHaveBeenCalled();
  });
});
