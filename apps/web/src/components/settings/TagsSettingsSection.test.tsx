import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagsSettingsSection } from '@/components/settings/TagsSettingsSection';

const mocks = vi.hoisted(() => ({
  tags: [] as Tag[],
  createMutate: vi.fn(),
  archiveMutate: vi.fn(),
  updateMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: mocks.tags, isLoading: false }),
  useCreateTag: () => ({ mutate: mocks.createMutate, isPending: false }),
  useArchiveTag: () => ({ mutate: mocks.archiveMutate }),
  useUpdateTag: () => ({ mutateAsync: mocks.updateMutate }),
}));

const makeTag = (id: string, name: string): Tag => ({
  id,
  orgId: 'org-1',
  name,
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('TagsSettingsSection rename', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tags = [makeTag('tag-1', 'vacation'), makeTag('tag-2', 'work')];
    mocks.updateMutate.mockResolvedValue(makeTag('tag-1', 'holiday'));
  });

  it('opens the rename dialog from a per-tag Edit action without archiving', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    expect(editButtons).toHaveLength(2);

    await user.click(editButtons[0]);

    expect(screen.getByText('Edit tag')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('vacation');
    expect(mocks.archiveMutate).not.toHaveBeenCalled();

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'holiday');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    await waitFor(() => {
      expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'holiday' });
    });
    expect(mocks.archiveMutate).not.toHaveBeenCalled();
  });

  it('shows the next tag when Edit is used again after closing', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    await user.click(editButtons[0]);
    expect(screen.getByLabelText('Name')).toHaveValue('vacation');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getAllByRole('button', { name: 'Edit' })[1]);

    expect(screen.getByLabelText('Name')).toHaveValue('work');
  });
});
