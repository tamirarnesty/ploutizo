import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { apiFetch } from '@/lib/queryClient';
import { renameTag, useRenameTag, useUpdateTag } from './useUpdateTag';

vi.mock('@/lib/access/access-context', async () => {
  const { householdAccessProviderMock } =
    await import('@/test/householdAccessMock');
  return householdAccessProviderMock;
});

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  apiFetch: vi.fn(),
}));

const makeTag = (id: string, name: string): Tag => ({
  id,
  orgId: 'org_1',
  name,
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('useUpdateTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getActiveQueryClient().clear();
    vi.mocked(apiFetch).mockResolvedValue({
      data: makeTag('tag_1', 'holiday'),
    } as never);
  });

  it('PATCHes the tag name through the bound id', async () => {
    const { result } = renderHook(() => useUpdateTag('tag_1'), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ name: 'holiday' });
    });

    expect(apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      { method: 'PATCH', body: JSON.stringify({ name: 'holiday' }) }
    );
  });

  it('optimistically updates the tags cache', async () => {
    getActiveQueryClient().setQueryData(
      ['tags'],
      [makeTag('tag_1', 'vacation'), makeTag('tag_2', 'work')]
    );

    const { result } = renderHook(() => useUpdateTag('tag_1'), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ name: 'holiday' });
    });

    expect(getActiveQueryClient().getQueryData<Tag[]>(['tags'])).toEqual([
      makeTag('tag_1', 'holiday'),
      makeTag('tag_2', 'work'),
    ]);
  });

  it('supports the unbound rename hook with an id variable', async () => {
    const { result } = renderHook(() => useRenameTag(), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ id: 'tag_2', name: 'job' });
    });

    expect(apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_2',
      expect.anything(),
      { method: 'PATCH', body: JSON.stringify({ name: 'job' }) }
    );
  });

  it('renameTag PATCHes /api/tags/:id with { name }', async () => {
    await renameTag('tag_1', { name: 'holiday' });

    expect(apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      { method: 'PATCH', body: JSON.stringify({ name: 'holiday' }) }
    );
  });
});
