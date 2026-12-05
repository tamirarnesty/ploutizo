/** @vitest-environment jsdom */

import { useEffect } from 'react';
import { renderHook } from '@testing-library/react';
import { afterAll, describe, expect, it } from 'vitest';
import { useToday } from '@/hooks/use-today';

describe('packages/ui vitest auto-cleanup', () => {
  const originalRemove = document.removeEventListener.bind(document);
  let visibilityListenersRemoved = 0;
  let effectUnmounts = 0;

  document.removeEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions
  ) => {
    if (type === 'visibilitychange') {
      visibilityListenersRemoved += 1;
    }
    originalRemove(type, listener, options);
  }) as typeof document.removeEventListener;

  afterAll(() => {
    document.removeEventListener = originalRemove;
  });

  it('mounts useToday without manual cleanup()', () => {
    renderHook(() => {
      useToday();
      useEffect(
        () => () => {
          effectUnmounts += 1;
        },
        []
      );
    });
    expect(effectUnmounts).toBe(0);
    expect(visibilityListenersRemoved).toBe(0);
  });

  it('unmounts the previous test hook automatically between tests', () => {
    expect(effectUnmounts).toBe(1);
    expect(visibilityListenersRemoved).toBe(1);
    expect(document.body.children).toHaveLength(0);
  });
});
