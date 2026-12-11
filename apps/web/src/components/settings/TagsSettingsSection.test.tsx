import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagsSettingsSection } from '@/components/settings/TagsSettingsSection';

const mocks = vi.hoisted(() => ({
  tags: [] as Tag[],
  renameMutate: vi.fn(),
  archiveMutate: vi.fn(),
  createMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: mocks.tags, isLoading: false }),
  useArchiveTag: () => ({ mutate: mocks.archiveMutate }),
  useCreateTag: () => ({ mutate: mocks.createMutate, isPending: false }),
  useRenameTag: () => ({ mutateAsync: mocks.renameMutate }),
  useUpdateTag: () => ({ mutateAsync: mocks.renameMutate }),
}));

const vacation: Tag = {
  id: 'tag_1',
  orgId: 'org_1',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('TagsSettingsSection tag rename', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tags = [vacation];
    mocks.renameMutate.mockResolvedValue({ ...vacation, name: 'trip' });
  });

  it('opens the rename dialog from the per-tag Edit action and saves', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    await user.click(screen.getByRole('button', { name: 'Edit tag vacation' }));

    expect(screen.getByText('Edit tag')).toBeInTheDocument();
    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.clear(input);
    await user.type(input, 'trip');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).toHaveBeenCalledWith({ name: 'trip' });
    expect(mocks.archiveMutate).not.toHaveBeenCalled();
  });
});
