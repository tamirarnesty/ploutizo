import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { renameTag, useRenameTag } from './useRenameTag';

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

const makeTag = (id: string, name: string): Tag => ({
  id,
  orgId: 'org_1',
  name,
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('renameTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PATCHes /api/tags/:id with the new name', async () => {
    const renamed = makeTag('tag_1', 'renamed');
    mocks.apiFetch.mockResolvedValue({ data: renamed });

    await expect(renameTag('tag_1', { name: 'renamed' })).resolves.toEqual(
      renamed
    );

    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      {
        method: 'PATCH',
        body: JSON.stringify({ name: 'renamed' }),
      }
    );
  });
});

describe('useRenameTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updates the cached tag name on success', async () => {
    mocks.apiFetch.mockResolvedValue({ data: makeTag('tag_1', 'renamed') });
    const qc = getActiveQueryClient();
    qc.setQueryData<Tag[]>(
      ['tags'],
      [makeTag('tag_1', 'old name'), makeTag('tag_2', 'other')]
    );

    const { result } = renderHook(() => useRenameTag('tag_1'), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ name: 'renamed' });
    });

    expect(qc.getQueryData<Tag[]>(['tags'])).toEqual([
      makeTag('tag_1', 'renamed'),
      makeTag('tag_2', 'other'),
    ]);
  });
});
