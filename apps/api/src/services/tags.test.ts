import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '@/lib/errors';
import { renameTag } from '@/lib/queries/tags';
import { renameTagById } from '@/services/tags';

vi.mock('@/lib/queries/tags', () => ({
  archiveTag: vi.fn(),
  insertTag: vi.fn(),
  listTags: vi.fn(),
  renameTag: vi.fn(),
}));

const renamedTag = {
  id: 'tag_1',
  orgId: 'org_1',
  name: 'renamed',
  colour: null,
  archivedAt: null,
  createdAt: new Date(),
};

describe('renameTagById', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renames the tag scoped to the caller household', async () => {
    vi.mocked(renameTag).mockResolvedValue(renamedTag);

    await expect(
      renameTagById('tag_1', 'org_1', { name: 'renamed' })
    ).resolves.toEqual(renamedTag);

    expect(renameTag).toHaveBeenCalledWith('tag_1', 'org_1', {
      name: 'renamed',
    });
  });

  it('throws NotFoundError when no tag matches id and household', async () => {
    vi.mocked(renameTag).mockResolvedValue(null);

    await expect(
      renameTagById('missing', 'org_1', { name: 'renamed' })
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      renameTagById('missing', 'org_1', { name: 'renamed' })
    ).rejects.toMatchObject({ message: 'Tag not found.' });
  });
});
