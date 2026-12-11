import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { renameTag, updateTag } from './useUpdateTag';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
}));

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  apiFetch: mocks.apiFetch,
}));

const updatedTag: Tag = {
  id: 'tag_1',
  orgId: 'org_1',
  name: 'holiday',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('updateTag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.apiFetch.mockResolvedValue({ data: updatedTag });
  });

  it('patches the tag name and unwraps the data envelope', async () => {
    await expect(updateTag('tag_1', { name: 'holiday' })).resolves.toEqual(
      updatedTag
    );

    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      {
        method: 'PATCH',
        body: JSON.stringify({ name: 'holiday' }),
      }
    );
  });

  it('renameTag accepts an id and name', async () => {
    await expect(renameTag('tag_1', { name: 'holiday' })).resolves.toEqual(
      updatedTag
    );
    expect(mocks.apiFetch).toHaveBeenCalledWith(
      '/api/tags/tag_1',
      expect.anything(),
      {
        method: 'PATCH',
        body: JSON.stringify({ name: 'holiday' }),
      }
    );
  });
});
