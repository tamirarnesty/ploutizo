import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import {
  getActiveQueryClient,
  resetWorkingSetRegistryForTests,
} from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { apiFetch } from '@/lib/queryClient';
import { updateTag, useUpdateTag } from './useUpdateTag';

vi.mock('@/lib/access/access-context', async () => {
  const { householdAccessProviderMock } =
    await import('@/test/householdAccessMock');
  return householdAccessProviderMock;
});

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  apiFetch: vi.fn(),
}));

const tag = (id: string, name: string): Tag => ({
  id,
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

  it('PATCHes the tag name and returns the updated tag', async () => {
    const updated = tag('tag-1', 'travel');
    vi.mocked(apiFetch).mockResolvedValue({ data: updated } as never);

    await expect(updateTag('tag-1', { name: 'travel' })).resolves.toBe(updated);

    expect(apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag-1',
      expect.anything(),
      {
        method: 'PATCH',
        body: JSON.stringify({ name: 'travel' }),
      }
    );
  });
});

describe('useUpdateTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    resetWorkingSetRegistryForTests();
  });

  it('renames the tag in the tags cache on success', async () => {
    const updated = tag('tag-1', 'travel');
    vi.mocked(apiFetch).mockResolvedValue({ data: updated } as never);

    const queryClient = getActiveQueryClient();
    queryClient.setQueryData<Tag[]>(
      ['tags'],
      [tag('tag-1', 'vacation'), tag('tag-2', 'groceries')]
    );

    const { result } = renderHook(() => useUpdateTag('tag-1'), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ name: 'travel' });
    });

    expect(apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag-1',
      expect.anything(),
      {
        method: 'PATCH',
        body: JSON.stringify({ name: 'travel' }),
      }
    );
    expect(queryClient.getQueryData<Tag[]>(['tags'])).toEqual([
      updated,
      tag('tag-2', 'groceries'),
    ]);
  });
});
