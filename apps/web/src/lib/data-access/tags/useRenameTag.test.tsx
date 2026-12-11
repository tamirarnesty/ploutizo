import '@/lib/access/working-set-cleanup';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import {
  getActiveQueryClient,
  resetWorkingSetRegistryForTests,
} from '@/lib/access/working-set-registry';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { renameTag, useRenameTag } from './useRenameTag';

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

const tag = (id: string, name: string): Tag => ({
  id,
  orgId: 'org_1',
  name,
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const renamedTag = tag('tag_1', 'holiday');

describe('renameTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.apiFetch.mockResolvedValue({ data: renamedTag });
  });

  afterEach(() => {
    resetWorkingSetRegistryForTests();
  });

  it('PATCHes the tag name through the tag response envelope', async () => {
    const result = await renameTag({ id: 'tag_1', name: 'holiday' });

    expect(result).toEqual(renamedTag);
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
    const [path, schema, options] = mocks.apiFetch.mock.calls[0] as [
      string,
      { safeParse: (value: unknown) => { success: boolean } },
      RequestInit,
    ];
    expect(path).toBe('/api/tags/tag_1');
    expect(options).toEqual({
      method: 'PATCH',
      body: JSON.stringify({ name: 'holiday' }),
    });
    expect(schema.safeParse({ data: renamedTag }).success).toBe(true);
    expect(schema.safeParse({ data: { id: 'tag_1' } }).success).toBe(false);
  });

  it('optimistically renames the tag in the tags cache', async () => {
    const client = getActiveQueryClient();
    client.setQueryData<Tag[]>(
      ['tags'],
      [tag('tag_1', 'vacation'), tag('tag_2', 'food')]
    );

    const { result } = renderHook(() => useRenameTag(), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ id: 'tag_1', name: 'holiday' });
    });

    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      { method: 'PATCH', body: JSON.stringify({ name: 'holiday' }) }
    );
    expect(
      client.getQueryData<Tag[]>(['tags'])?.map((item) => item.name)
    ).toEqual(['holiday', 'food']);
  });
});
