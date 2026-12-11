import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagsSettingsSection } from '@/components/settings/TagsSettingsSection';

const mocks = vi.hoisted(() => ({
  tags: [] as Tag[],
  createMutate: vi.fn(),
  archiveMutate: vi.fn(),
  renameMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: mocks.tags, isLoading: false }),
  useCreateTag: () => ({ mutate: mocks.createMutate, isPending: false }),
  useArchiveTag: () => ({ mutate: mocks.archiveMutate }),
  useRenameTag: () => ({ mutateAsync: mocks.renameMutate }),
}));

const tag = (id: string, name: string): Tag => ({
  id,
  orgId: 'org_1',
  name,
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('TagsSettingsSection rename', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tags = [tag('tag_1', 'vacation'), tag('tag_2', 'food')];
    mocks.renameMutate.mockResolvedValue(tag('tag_1', 'holiday'));
  });

  it('opens the rename dialog from a tag Edit action and submits the new name', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    expect(editButtons).toHaveLength(2);

    await user.click(editButtons[0]);

    expect(screen.getByText('Rename tag')).toBeInTheDocument();
    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.clear(input);
    await user.type(input, 'holiday');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).toHaveBeenCalledWith({
      id: 'tag_1',
      name: 'holiday',
    });
  });
});
