import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagsSettingsSection } from '@/components/settings/TagsSettingsSection';

const mocks = vi.hoisted(() => ({
  tags: [] as Tag[],
  renameMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: mocks.tags, isLoading: false }),
  useCreateTag: () => ({ mutate: vi.fn(), isPending: false }),
  useArchiveTag: () => ({ mutate: vi.fn() }),
  useRenameTag: () => ({ mutateAsync: mocks.renameMutate }),
}));

const makeTag = (id: string, name: string): Tag => ({
  id,
  orgId: 'org_1',
  name,
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('TagsSettingsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tags = [makeTag('tag_1', 'vacation')];
    mocks.renameMutate.mockResolvedValue(makeTag('tag_1', 'renamed'));
  });

  it('opens the rename dialog for a tag from its Edit action', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    await user.click(screen.getByRole('button', { name: 'Edit' }));

    expect(screen.getByText('Rename tag')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('vacation');
  });

  it('renames the tag from the dialog and closes it', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    await user.click(screen.getByRole('button', { name: 'Edit' }));

    const input = screen.getByLabelText('Name');
    await user.click(input);
    await user.clear(input);
    await user.type(input, 'renamed');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).toHaveBeenCalledWith({ name: 'renamed' });
  });
});
