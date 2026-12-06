/** @vitest-environment jsdom */

import { useEffect } from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

describe('packages/ui vitest auto-cleanup', () => {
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

  it('mounts a component without manual cleanup()', () => {
    render(<Probe />);
    expect(effectUnmounts).toBe(0);
  });

  it('unmounts the previous test component automatically between tests', () => {
    expect(effectUnmounts).toBe(1);
  });
});
