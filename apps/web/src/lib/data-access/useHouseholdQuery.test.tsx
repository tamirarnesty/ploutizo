import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetWorkingSetRegistryForTests } from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';

import { useHouseholdMutation } from '@/lib/data-access/useHouseholdQuery';

vi.mock('@/lib/access/access-context', async () => {
  const { householdAccessProviderMock } =
    await import('@/test/householdAccessMock');
  return householdAccessProviderMock;
});

describe('useHouseholdMutation', () => {
  afterEach(() => {
    resetWorkingSetRegistryForTests();
  });

  it('runs mutationFn when the household bearer is ready', async () => {
    const mutationFn = vi.fn(async () => 'ok');

    const { result } = renderHook(
      () =>
        useHouseholdMutation({
          mutationFn,
        }),
      { wrapper: HouseholdHookWrapper }
    );

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(mutationFn).toHaveBeenCalledTimes(1);
  });
});
