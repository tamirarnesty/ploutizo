import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { updateTag, useUpdateTag } from './useUpdateTag';

vi.mock('@/lib/access/access-context', async () => {
  const { householdAccessProviderMock } =
    await import('@/test/householdAccessMock');
  return householdAccessProviderMock;
});

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
}));

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  apiFetch: mocks.apiFetch,
}));

const tag = (name: string): Tag => ({
  id: 'tag_1',
  orgId: 'org_1',
  name,
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('updateTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PATCHes the tag and returns the updated row', async () => {
    const updated = tag('renamed');
    mocks.apiFetch.mockResolvedValue({ data: updated });

    const result = await updateTag('tag_1', { name: 'renamed' });

    expect(result).toBe(updated);
    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      { method: 'PATCH', body: JSON.stringify({ name: 'renamed' }) }
    );
  });
});

describe('useUpdateTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getActiveQueryClient().clear();
    getActiveQueryClient().setQueryData<Tag[]>(['tags'], [tag('before')]);
  });

  it('optimistically renames the tag in the tags cache', async () => {
    mocks.apiFetch.mockResolvedValue({ data: tag('after') });

    const { result } = renderHook(() => useUpdateTag('tag_1'), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ name: '  after  ' });
    });

    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      { method: 'PATCH', body: JSON.stringify({ name: '  after  ' }) }
    );
    expect(getActiveQueryClient().getQueryData<Tag[]>(['tags'])).toEqual([
      tag('after'),
    ]);
  });

  it('rolls back the optimistic rename when the request fails', async () => {
    mocks.apiFetch.mockRejectedValue(new Error('network down'));

    const { result } = renderHook(() => useUpdateTag('tag_1'), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ name: 'after' })
      ).rejects.toThrow('network down');
    });

    expect(getActiveQueryClient().getQueryData<Tag[]>(['tags'])).toEqual([
      tag('before'),
    ]);
  });
});
