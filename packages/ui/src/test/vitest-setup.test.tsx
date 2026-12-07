/** @vitest-environment jsdom */

import { useEffect } from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, onTestFinished } from 'vitest';

describe('packages/ui vitest auto-cleanup', () => {
  it('unmounts a rendered tree after the test via the shared setup hook', () => {
    let effectUnmounts = 0;

    const Probe = () => {
      useEffect(
        () => () => {
          effectUnmounts += 1;
        },
        []
      );
      return null;
    };

    render(<Probe />);
    expect(effectUnmounts).toBe(0);
    onTestFinished(() => {
      expect(effectUnmounts).toBe(1);
    });
  });
});
