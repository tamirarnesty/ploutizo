import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagsSettingsSection } from '@/components/settings/TagsSettingsSection';

const mocks = vi.hoisted(() => ({
  tags: [] as Tag[],
  updateMutate: vi.fn(),
  updateHookIds: [] as string[],
  createMutate: vi.fn(),
  archiveMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: mocks.tags, isLoading: false }),
  useCreateTag: () => ({ mutate: mocks.createMutate, isPending: false }),
  useArchiveTag: () => ({ mutate: mocks.archiveMutate }),
  useUpdateTag: (id: string) => {
    mocks.updateHookIds.push(id);
    return { mutateAsync: mocks.updateMutate };
  },
  useRenameTag: (id: string) => {
    mocks.updateHookIds.push(id);
    return { mutateAsync: mocks.updateMutate };
  },
}));

const tag = (id: string, name: string): Tag => ({
  id,
  orgId: 'org_1',
  name,
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('TagsSettingsSection tag rename', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateHookIds.length = 0;
    mocks.tags = [tag('tag_1', 'vacation'), tag('tag_2', 'pets')];
    mocks.updateMutate.mockResolvedValue(tag('tag_1', 'holiday'));
  });

  it('opens the rename dialog from a tag Edit action and saves the new name', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    expect(editButtons).toHaveLength(2);

    await user.click(editButtons[0]);

    expect(screen.getByText('Edit tag')).toBeInTheDocument();
    expect(mocks.updateHookIds).toContain('tag_1');
    expect(screen.getByLabelText('Name')).toHaveValue('vacation');

    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'holiday');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'holiday' });
  });

  it('shows an inline error when the renamed tag name is blank', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    await user.click(screen.getAllByRole('button', { name: 'Edit' })[1]);

    await user.clear(screen.getByLabelText('Name'));
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();
    expect(mocks.updateMutate).not.toHaveBeenCalled();
  });
});
