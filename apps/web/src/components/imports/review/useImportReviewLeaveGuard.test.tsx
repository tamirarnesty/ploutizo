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
      useImportReviewLeaveGuard({ hasUnsavedWork: true, flush })
    );

    expect(routerMocks.useBlocker).not.toHaveBeenCalled();
  });

  it('best-effort flushes on tab hide when unsaved work remains', () => {
    const flush = vi.fn(() => Promise.resolve(true));

    renderHook(() =>
      useImportReviewLeaveGuard({ hasUnsavedWork: true, flush })
    );

    setVisibility('hidden');
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it('does not flush on tab hide when there is no unsaved work', () => {
    const flush = vi.fn(() => Promise.resolve(true));

    renderHook(() =>
      useImportReviewLeaveGuard({ hasUnsavedWork: false, flush })
    );

    setVisibility('hidden');
    expect(flush).not.toHaveBeenCalled();
  });

  it('does not flush while the tab stays visible', () => {
    const flush = vi.fn(() => Promise.resolve(true));

    renderHook(() =>
      useImportReviewLeaveGuard({ hasUnsavedWork: true, flush })
    );

    setVisibility('visible');
    expect(flush).not.toHaveBeenCalled();
  });
});
