import '@/lib/access/working-set-cleanup';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWorkingSetRegistryForTests } from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import {
  useHouseholdInfiniteQuery,
  useHouseholdMutation,
  useHouseholdQuery,
} from '@/lib/data-access/useHouseholdQuery';

const { accessReady } = vi.hoisted(() => ({
  accessReady: { current: true },
}));

vi.mock('@/lib/access/access-context', async () => {
  const { getActiveQueryClient } =
    await import('@/lib/access/working-set-registry');
  return {
    useAccess: () => ({
      isReady: accessReady.current,
      bearerError: false,
      retryBearer: vi.fn(),
      identityLoaded: true,
      access: {
        status: 'signed-in-with-active-household' as const,
        signedInMemberId: 'user_a',
        activeHouseholdId: 'org_a',
      },
      queryClient: getActiveQueryClient(),
    }),
  };
});

describe('useHouseholdQuery', () => {
  beforeEach(() => {
    accessReady.current = true;
  });

  afterEach(() => {
    resetWorkingSetRegistryForTests();
  });

  it('does not fetch and stays pending without data while the bearer is not ready', () => {
    accessReady.current = false;
    const queryFn = vi.fn(() => Promise.resolve('data'));

    const { result } = renderHook(
      () =>
        useHouseholdQuery({
          queryKey: ['household-query-pin', 'pending'],
          queryFn,
        }),
      { wrapper: HouseholdHookWrapper }
    );

    expect(queryFn).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
    expect(result.current.isLoading).toBe(false);
  });

  it('keeps cached data while the bearer is not ready', async () => {
    const queryFn = vi.fn(() => Promise.resolve('cached'));

    const { result, rerender } = renderHook(
      () =>
        useHouseholdQuery({
          queryKey: ['household-query-pin', 'cached'],
          queryFn,
        }),
      { wrapper: HouseholdHookWrapper }
    );

    await waitFor(() => {
      expect(result.current.data).toBe('cached');
    });

    accessReady.current = false;
    rerender();

    expect(result.current.data).toBe('cached');
    expect(result.current.isLoading).toBe(false);
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('fetches once after the household bearer becomes ready', async () => {
    accessReady.current = false;
    const queryFn = vi.fn(() => Promise.resolve('data'));

    const { result, rerender } = renderHook(
      () =>
        useHouseholdQuery({
          queryKey: ['household-query-pin', 'ready'],
          queryFn,
        }),
      { wrapper: HouseholdHookWrapper }
    );

    expect(queryFn).not.toHaveBeenCalled();

    accessReady.current = true;
    rerender();

    await waitFor(() => {
      expect(result.current.data).toBe('data');
    });
    expect(queryFn).toHaveBeenCalledTimes(1);
  });
});

describe('useHouseholdInfiniteQuery', () => {
  beforeEach(() => {
    accessReady.current = true;
  });

  afterEach(() => {
    resetWorkingSetRegistryForTests();
  });

  it('does not fetch and stays pending without data while the bearer is not ready', () => {
    accessReady.current = false;
    const queryFn = vi.fn(() => Promise.resolve('page'));

    const { result } = renderHook(
      () =>
        useHouseholdInfiniteQuery({
          queryKey: ['household-infinite-pin', 'pending'],
          queryFn,
          initialPageParam: 0,
          getNextPageParam: () => undefined,
        }),
      { wrapper: HouseholdHookWrapper }
    );

    expect(queryFn).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
    expect(result.current.isLoading).toBe(false);
  });

  it('keeps cached pages while the bearer is not ready', async () => {
    const queryFn = vi.fn(() => Promise.resolve('page'));

    const { result, rerender } = renderHook(
      () =>
        useHouseholdInfiniteQuery({
          queryKey: ['household-infinite-pin', 'cached'],
          queryFn,
          initialPageParam: 0,
          getNextPageParam: () => undefined,
        }),
      { wrapper: HouseholdHookWrapper }
    );

    await waitFor(() => {
      expect(result.current.data?.pages).toEqual(['page']);
    });

    accessReady.current = false;
    rerender();

    expect(result.current.data?.pages).toEqual(['page']);
    expect(result.current.isLoading).toBe(false);
    expect(queryFn).toHaveBeenCalledTimes(1);
  });
});

describe('useHouseholdMutation', () => {
  beforeEach(() => {
    accessReady.current = true;
  });

  afterEach(() => {
    resetWorkingSetRegistryForTests();
  });

  it('runs mutationFn when the household bearer is ready', async () => {
    const mutationFn = vi.fn(() => Promise.resolve('ok'));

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

  it('rejects mutate when the household bearer is not ready', async () => {
    accessReady.current = false;
    const mutationFn = vi.fn(() => Promise.resolve('ok'));

    const { result } = renderHook(
      () =>
        useHouseholdMutation({
          mutationFn,
        }),
      { wrapper: HouseholdHookWrapper }
    );

    await expect(result.current.mutateAsync()).rejects.toMatchObject({
      name: 'HouseholdBearerUnavailableError',
    });
    expect(mutationFn).not.toHaveBeenCalled();
  });
});
