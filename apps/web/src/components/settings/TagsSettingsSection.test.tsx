import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagsSettingsSection } from '@/components/settings/TagsSettingsSection';

const mocks = vi.hoisted(() => ({
  updateMutate: vi.fn(),
  archiveMutate: vi.fn(),
  createMutate: vi.fn(),
  tags: [] as Tag[],
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: mocks.tags, isLoading: false }),
  useArchiveTag: () => ({ mutate: mocks.archiveMutate }),
  useCreateTag: () => ({ mutate: mocks.createMutate, isPending: false }),
  useUpdateTag: () => ({ mutateAsync: mocks.updateMutate }),
  useRenameTag: () => ({ mutateAsync: mocks.updateMutate }),
}));

const makeTag = (id: string, name: string): Tag => ({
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
    mocks.tags = [makeTag('tag_1', 'vacation'), makeTag('tag_2', 'work')];
    mocks.updateMutate.mockResolvedValue(makeTag('tag_1', 'holiday'));
  });

  it('opens the edit dialog for a tag and saves the new name', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    expect(editButtons).toHaveLength(2);

    await user.click(editButtons[0]);

    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.clear(input);
    await user.type(input, 'holiday');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'holiday' });
  });

  it('shows the next tag when reopened after closing', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });

    await user.click(editButtons[0]);
    expect(screen.getByLabelText('Name')).toHaveValue('vacation');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getAllByRole('button', { name: 'Edit' })[1]);
    expect(screen.getByLabelText('Name')).toHaveValue('work');
  });

  it('shows an inline validation error when the name is cleared', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    await user.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    await user.clear(screen.getByLabelText('Name'));

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();
  });
});
