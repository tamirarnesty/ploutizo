import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagsSettingsSection } from '@/components/settings/TagsSettingsSection';

const mocks = vi.hoisted(() => ({
  updateMutate: vi.fn(),
  tags: [] as Tag[],
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: mocks.tags, isLoading: false }),
  useCreateTag: () => ({ mutate: vi.fn(), isPending: false }),
  useArchiveTag: () => ({ mutate: vi.fn() }),
  useUpdateTag: () => ({ mutateAsync: mocks.updateMutate }),
}));

const mockTag = (id: string, name: string): Tag => ({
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
    mocks.tags = [mockTag('tag_1', 'vacation'), mockTag('tag_2', 'work')];
    mocks.updateMutate.mockResolvedValue(mockTag('tag_1', 'renamed'));
  });

  it('shows an Edit action per tag and renames via the dialog', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    expect(editButtons).toHaveLength(2);

    await user.click(editButtons[0]);

    expect(screen.getByText('Rename tag')).toBeInTheDocument();
    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.clear(input);
    await user.type(input, 'renamed');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'renamed' });
  });
});
