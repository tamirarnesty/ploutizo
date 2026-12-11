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

describe('renameTagById', () => {
  beforeEach(() => {
    vi.mocked(renameTag).mockReset();
  });

  it('renames the tag scoped to the caller household', async () => {
    const updated = {
      id: 'tag_1',
      orgId: 'org_a',
      name: 'renamed',
      colour: null,
      archivedAt: null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
    };
    vi.mocked(renameTag).mockResolvedValue(updated);

    await expect(
      renameTagById('tag_1', 'org_a', { name: 'renamed' })
    ).resolves.toBe(updated);
    expect(renameTag).toHaveBeenCalledWith('tag_1', 'org_a', {
      name: 'renamed',
    });
  });

  it('throws NotFoundError when the tag is not in the household', async () => {
    vi.mocked(renameTag).mockResolvedValue(null);

    const error = await renameTagById('tag_missing', 'org_a', {
      name: 'renamed',
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as NotFoundError).message).toBe('Tag not found.');
    expect(renameTag).toHaveBeenCalledWith('tag_missing', 'org_a', {
      name: 'renamed',
    });
  });
});
