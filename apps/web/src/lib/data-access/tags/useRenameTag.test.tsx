import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { tagsQueryKey } from './useGetTags';
import { useRenameTag } from './useRenameTag';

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

const vacation: Tag = {
  id: 'tag_1',
  orgId: 'org_a',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const work: Tag = {
  id: 'tag_2',
  orgId: 'org_a',
  name: 'work',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('useRenameTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getActiveQueryClient().clear();
    getActiveQueryClient().setQueryData(tagsQueryKey, [vacation, work]);
  });

  it('patches the tag by id and updates the tags cache', async () => {
    mocks.apiFetch.mockResolvedValue({
      data: { ...vacation, name: 'trip' },
    });
    const { result } = renderHook(() => useRenameTag('tag_1'), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ name: 'trip' });
    });

    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      {
        method: 'PATCH',
        body: JSON.stringify({ name: 'trip' }),
      }
    );
    expect(getActiveQueryClient().getQueryData<Tag[]>(tagsQueryKey)).toEqual([
      { ...vacation, name: 'trip' },
      work,
    ]);
  });

  it('accepts the tag id in the variables when unbound', async () => {
    mocks.apiFetch.mockResolvedValue({
      data: { ...work, name: 'office' },
    });
    const { result } = renderHook(() => useRenameTag(), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ id: 'tag_2', name: 'office' });
    });

    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_2',
      expect.anything(),
      {
        method: 'PATCH',
        body: JSON.stringify({ name: 'office' }),
      }
    );
    expect(getActiveQueryClient().getQueryData<Tag[]>(tagsQueryKey)).toEqual([
      vacation,
      { ...work, name: 'office' },
    ]);
  });
});
