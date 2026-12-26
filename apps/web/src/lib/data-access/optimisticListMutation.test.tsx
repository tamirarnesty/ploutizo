import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getActiveQueryClient,
  resetWorkingSetRegistryForTests,
} from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { useOptimisticListMutation } from './optimisticListMutation';

vi.mock('@/lib/access/access-context', async () => {
  const { householdAccessProviderMock } =
    await import('@/test/householdAccessMock');
  return householdAccessProviderMock;
});

type Item = { id: string; name: string };

const deferred = () => {
  let resolve!: (value: string) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('useOptimisticListMutation', () => {
  afterEach(() => {
    resetWorkingSetRegistryForTests();
  });

  it('updates every cache variant under the key prefix and rolls all of them back on error', async () => {
    const qc = getActiveQueryClient();
    const activeKey = ['items', { variant: 'active' }];
    const allKey = ['items', { variant: 'all' }];
    const activeBefore = [{ id: '1', name: 'Old' }];
    const allBefore = [
      { id: '1', name: 'Old' },
      { id: '2', name: 'Archived' },
    ];
    qc.setQueryData(activeKey, activeBefore);
    qc.setQueryData(allKey, allBefore);

    const pending = deferred();
    const { result } = renderHook(
      () =>
        useOptimisticListMutation<Item, string, string>({
          queryKey: ['items'],
          mutationFn: () => pending.promise,
          updateCache: (items, id) =>
            items.map((item) =>
              item.id === id ? { ...item, name: 'New' } : item
            ),
        }),
      { wrapper: HouseholdHookWrapper }
    );

    let mutationPromise!: Promise<string>;
    act(() => {
      mutationPromise = result.current.mutateAsync('1');
    });

    await vi.waitFor(() => {
      expect(qc.getQueryData<Item[]>(activeKey)).toEqual([
        { id: '1', name: 'New' },
      ]);
      expect(qc.getQueryData<Item[]>(allKey)).toEqual([
        { id: '1', name: 'New' },
        { id: '2', name: 'Archived' },
      ]);
    });

    pending.reject(new Error('boom'));
    await act(async () => {
      await expect(mutationPromise).rejects.toThrow('boom');
    });

    expect(qc.getQueryData(activeKey)).toEqual(activeBefore);
    expect(qc.getQueryData(allKey)).toEqual(allBefore);
  });

  it('still invalidates on settle when no cache entry exists to paint into', async () => {
    const qc = getActiveQueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(
      () =>
        useOptimisticListMutation<Item, string, string>({
          queryKey: ['items'],
          mutationFn: () => Promise.resolve('ok'),
          updateCache: (items, id) =>
            items.map((item) =>
              item.id === id ? { ...item, name: 'New' } : item
            ),
        }),
      { wrapper: HouseholdHookWrapper }
    );

    await act(async () => {
      await result.current.mutateAsync('1');
    });

    expect(qc.getQueriesData({ queryKey: ['items'] })).toEqual([]);
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['items'] })
    );
  });
});
