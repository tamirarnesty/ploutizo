import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import {
  getActiveQueryClient,
  resetWorkingSetRegistryForTests,
} from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { useUpdateTag } from './useUpdateTag';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
}));

vi.mock('@/lib/access/access-context', async () => {
  const { householdAccessProviderMock } =
    await import('@/test/householdAccessMock');
  return householdAccessProviderMock;
});

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  apiFetch: mocks.apiFetch,
}));

const vacationTag: Tag = {
  id: 'tag-1',
  orgId: 'org-1',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const workTag: Tag = {
  id: 'tag-2',
  orgId: 'org-1',
  name: 'work',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('useUpdateTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getActiveQueryClient().setQueryData<Tag[]>(
      ['tags'],
      [vacationTag, workTag]
    );
  });

  afterEach(() => {
    resetWorkingSetRegistryForTests();
  });

  it('patches the tag and optimistically renames only that tag in the cache', async () => {
    const renamedTag = { ...vacationTag, name: 'holiday' };
    mocks.apiFetch.mockResolvedValue({ data: renamedTag });

    const { result } = renderHook(() => useUpdateTag('tag-1'), {
      wrapper: HouseholdHookWrapper,
    });

    let data: Tag | undefined;
    await act(async () => {
      data = await result.current.mutateAsync({ name: 'holiday' });
    });

    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag-1',
      expect.anything(),
      { method: 'PATCH', body: JSON.stringify({ name: 'holiday' }) }
    );
    expect(data).toEqual(renamedTag);
    expect(getActiveQueryClient().getQueryData<Tag[]>(['tags'])).toEqual([
      renamedTag,
      workTag,
    ]);
  });

  it('rolls back the optimistic rename when the patch fails', async () => {
    mocks.apiFetch.mockRejectedValue(new Error('offline'));

    const { result } = renderHook(() => useUpdateTag('tag-1'), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ name: 'holiday' })
      ).rejects.toThrow('offline');
    });

    expect(getActiveQueryClient().getQueryData<Tag[]>(['tags'])).toEqual([
      vacationTag,
      workTag,
    ]);
  });
});
