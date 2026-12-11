import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagsSettingsSection } from '@/components/settings/TagsSettingsSection';

const mocks = vi.hoisted(() => ({
  updateMutate: vi.fn().mockResolvedValue(undefined),
  tags: [] as Tag[],
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: mocks.tags, isLoading: false }),
  useArchiveTag: () => ({ mutate: vi.fn() }),
  useCreateTag: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateTag: () => ({ mutateAsync: mocks.updateMutate }),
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
    mocks.updateMutate.mockResolvedValue(undefined);
    mocks.tags = [tag('tag-1', 'vacation'), tag('tag-2', 'groceries')];
  });

  it('shows an Edit action per tag and opens the rename dialog for that tag', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    expect(editButtons).toHaveLength(2);

    await user.click(editButtons[0]);

    expect(screen.getByText('Edit tag')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('vacation');
  });

  it('resets the dialog entity on the next open rather than during close', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    await user.click(editButtons[0]);
    expect(screen.getByLabelText('Name')).toHaveValue('vacation');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(editButtons[1]);
    expect(screen.getByLabelText('Name')).toHaveValue('groceries');
  });

  it('renames a tag through the dialog', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    await user.click(editButtons[1]);

    const input = screen.getByLabelText('Name');
    await user.clear(input);
    await user.type(input, 'food');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'food' });
  });
});
