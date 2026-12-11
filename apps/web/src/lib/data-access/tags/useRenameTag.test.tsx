import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import { apiFetch } from '@/lib/queryClient';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { renameTag, useRenameTag } from './useRenameTag';

vi.mock('@/lib/access/access-context', async () => {
  const { householdAccessProviderMock } =
    await import('@/test/householdAccessMock');
  return householdAccessProviderMock;
});

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  apiFetch: vi.fn(),
}));

const tag: Tag = {
  id: 'tag_1',
  orgId: 'org_a',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const renamed: Tag = { ...tag, name: 'renamed' };

describe('renameTag', () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.mocked(apiFetch).mockResolvedValue({ data: renamed });
    getActiveQueryClient().setQueryData(['tags'], [tag]);
  });

  it('PATCHes the tag name and returns the updated tag', async () => {
    await expect(renameTag('tag_1', { name: 'renamed' })).resolves.toEqual(
      renamed
    );

    expect(apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      {
        method: 'PATCH',
        body: JSON.stringify({ name: 'renamed' }),
      }
    );
  });

  it('useRenameTag updates the tags cache', async () => {
    const { result } = renderHook(() => useRenameTag('tag_1'), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ name: 'renamed' });
    });

    expect(apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      {
        method: 'PATCH',
        body: JSON.stringify({ name: 'renamed' }),
      }
    );
    expect(getActiveQueryClient().getQueryData<Tag[]>(['tags'])).toEqual([
      renamed,
    ]);
  });
});
