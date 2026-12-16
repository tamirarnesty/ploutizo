import { describe, expect, it, vi } from 'vitest';
import type { RouterContext } from '@/router';
import {
  isClientHouseholdLoaderReady,
  whenHouseholdLoaderReady,
} from './household-loader-ready';
import type { AccessState } from './access-state';
import type * as ReactStart from '@tanstack/react-start';

// Vitest runs createIsomorphicFn's server branch without Start's compiler.
// Select .client so whenHouseholdLoaderReady is the real helper, not a copy.
vi.mock('@tanstack/react-start', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactStart>();
  return {
    ...actual,
    createIsomorphicFn: () => ({
      client: <TClient>(clientImpl: TClient) => ({
        server: () => clientImpl,
      }),
    }),
  };
});

const householdAccess: AccessState = {
  status: 'signed-in-with-active-household',
  signedInMemberId: 'user_a',
  activeHouseholdId: 'org_a',
};

const householdContext = (
  overrides: Partial<RouterContext> = {}
): RouterContext => ({
  queryClient: {} as RouterContext['queryClient'],
  access: householdAccess,
  identityLoaded: true,
  isReady: true,
  ...overrides,
});

describe('isClientHouseholdLoaderReady', () => {
  it('is true when bearer-ready active-household access is published', () => {
    expect(isClientHouseholdLoaderReady(householdContext())).toBe(true);
  });

  it('is false before bearer readiness', () => {
    expect(
      isClientHouseholdLoaderReady(householdContext({ isReady: false }))
    ).toBe(false);
  });

  it('is false for signed-in members without an active household', () => {
    expect(
      isClientHouseholdLoaderReady(
        householdContext({
          access: {
            status: 'signed-in-no-household',
            signedInMemberId: 'user_a',
          },
        })
      )
    ).toBe(false);
  });
});

describe('whenHouseholdLoaderReady', () => {
  it('does not run household loader work before bearer readiness', async () => {
    const run = vi.fn();
    await whenHouseholdLoaderReady(householdContext({ isReady: false }), run);
    expect(run).not.toHaveBeenCalled();
  });

  it('runs household loader work once the bearer is ready', async () => {
    let finished = false;
    const run = vi.fn(async () => {
      await Promise.resolve();
      finished = true;
    });
    await whenHouseholdLoaderReady(householdContext(), run);
    expect(run).toHaveBeenCalledOnce();
    expect(finished).toBe(true);
  });

  it('propagates errors from household loader work', async () => {
    const run = vi.fn(() => Promise.reject(new Error('loader failed')));
    await expect(
      whenHouseholdLoaderReady(householdContext(), run)
    ).rejects.toThrow('loader failed');
  });
});
